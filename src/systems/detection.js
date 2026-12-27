/* ============================================================
   systems/detection.js — the WANTED / HEAT system.

   You are NOT hunted by default. In the yard you're just another
   inmate; guards glance at you and move on. Heat only builds when the
   word actually gets out: a witness reports a brawl or a theft, a
   camera locks on, or a guard who caught you somewhere restricted
   (armory, staff lounge, the exit corridor) gets his radio call off —
   see THE RADIO WINDOW below. Lay low and the heat cools right back
   down.

   Only when heat is up AND a guard can see you do they switch to a
   HUNT and chase you down (capture is handled in systems/capture.js).
============================================================ */
(function () {
  "use strict";
  // SHOW DON'T TELL (JAIL_SHOW_DONT_TELL, declared in entities/ai.js, gated by
  // systems/capture.js). Returns true when the line was suppressed.
  function tellToast(m) { if (CBZ.jailTell) return CBZ.jailTell.toast(m); if (CBZ.flashToast) try { CBZ.flashToast(m); } catch (e) {} return false; }
  function tellHint(m, s) { if (CBZ.jailTell) return CBZ.jailTell.hint(m, s); if (CBZ.flashHint) try { CBZ.flashHint(m, s); } catch (e) {} return false; }

  const CBZ = window.CBZ;
  const { player, el } = CBZ;
  // entities/guards.js publishes this when the prison is built (lazily).
  const guardSees = function (gd) { return CBZ.guardSees(gd); };
  const g = CBZ.game;

  // jail feature flag (self-defaulting): tower searchlights feed REAL
  // detection pressure — being in a beam builds heat fast and radios your
  // position to nearby guards (entities/searchlight.js owns the beam +
  // CBZ.litBySearchlight; the visual red-flush lives there too).
  if (CBZ.CONFIG && CBZ.CONFIG.JAIL_SEARCHLIGHT_DETECT == null) CBZ.CONFIG.JAIL_SEARCHLIGHT_DETECT = true;

  /* ---- THE RADIO WINDOW (JAIL_WITNESS_REPORT) -----------------------------
     OWNER, 2026-08-18, on being seen in the armory: a guard "should lose his
     mind" — but the WANTED level should only rise off the people (and lenses)
     that actually get the word out. Kill him, knock him out, hold him up,
     tie him, before the call lands: no heat. It's only the ones who report.

     So a zone sighting stopped being heat and became a MAN MAKING A CALL:

       SIGHTING   he shouts (prisonSay, in the world), turns and comes for
                  you (hunt — capture.js's ladder is his personal answer),
                  and his radioT window opens. NOTHING global has happened.
       THE CALL   radioT runs out: ONE radio click from where he stands
                  (worldSfx), his call line, RADIO_HEAT dumped, and the
                  search machinery (dispatchSearch) gets your last known
                  spot. From here he radios live — seeing you again is heat.
       SILENCED   dead / ko / tied / bribed while the window is open: the
                  call dies with him. A muzzle in his face (intimidate.js's
                  hold-up, guard half) HOLDS the window — he has not
                  forgotten, he just can't talk right now.

     CAMERAS ARE THE CHANNEL YOU CANNOT INTIMIDATE — their lens-lock heat
     (systems/interactions.js) is untouched; smashing the lens or cutting
     the breaker stays their only silencer. Corrupt screws never open a
     window (they were already priced separately, in cigarettes).

     Flag false = the shipped behavior: sight of you in a zone pours heat
     directly and the HUD names the zone the whole time you stand in it. */
  if (CBZ.CONFIG && CBZ.CONFIG.JAIL_WITNESS_REPORT == null) CBZ.CONFIG.JAIL_WITNESS_REPORT = true;
  const witnessReportOn = () => !!(CBZ.CONFIG && CBZ.CONFIG.JAIL_WITNESS_REPORT);
  const RADIO_CALL_T = 4.0;   // seconds from the sighting to the call landing
  const RADIO_HEAT = 35;      // what a landed call is worth
  // Spoken in the world (prisonSay: 16 m, ranked, silent when he is down) —
  // the window is audible, never printed on the HUD.
  const SPOT_LINES = {
    "the armory": ["Out of there! Now!", "Gun room! Stand still!"],
    "the staff lounge": ["Hey! Out!", "Staff only! Move!"],
    "the exit corridor": ["Stop! Right there!", "He's at the gate!"],
    "the sterile zone": ["On the fence! Stop!", "Get off the road!"],
    "the admin wing": ["Stand still!", "Hands where I can see them!"],
  };
  const CALL_LINES = [
    "Control, inmate out of bounds.",
    "Control, need bodies here.",
  ];

  /* ---- THE WARNING (staff areas, seen from a distance) ---------------------
     A screw who sees an inmate somewhere he should not be, from across the
     room, tells him first. `warnT` holds the man where he stands, facing you,
     for WARN_T seconds (entities/guards.js reads it as the "warn" state). Walk
     out of the zone and it is over: no call, no chase. Stay, or come back
     within WARN_MEMORY seconds, and it is the sighting above. The armory never
     gets a warning, and neither does a man who walks up on a guard (inside
     WARN_DIST * 0.6). */
  const WARN_T = 3.5, WARN_DIST = 7, WARN_MEMORY = 30;
  const WARN_LINES = {
    "the staff lounge": ["Staff only. Out.", "You lost? Out."],
    "the exit corridor": ["Turn around.", "Back to your block."],
    "the sterile zone": ["Off the road. Now.", "Get back inside."],
    "the admin wing": ["Wrong wing. Out.", "Turn around. Now."],
  };

  /* ---- BACKUP (the radio of the screw dealing with you) --------------------
     Owner, 2026-11: "after I fight an officer they keep saying 'Runner!
     Anybody close?' long after I stopped resisting, a whole mob rings me,
     and men with rifles show up for a fist fight." Every guard who saw a
     wanted man keyed his radio, the line was picked by his id, and each call
     added heat that kept the next one coming.

     Now ONE call per incident, by the screw dealing with you, and only while
     you are running or swinging when it lands. The line is what you are
     doing: running, fighting, armed. Stopped, down, cuffed: no call. It adds
     no heat. It sends only as many officers as the response has room for
     (LAW.CAP for a fist fight or a runner). Silence him inside the window and
     it never lands (another man can call it then). */
  const BACKUP_CALL_T = 2.0, BACKUP_CD = 9;
  const BACKUP_RUN = ["Runner! Anybody close?", "He's running!", "Got a runner, need a hand."];
  const BACKUP_FIGHT = ["He's fighting! Need help here.", "Need help here, he's swinging!", "Inmate fighting staff, need a hand."];
  const BACKUP_ARMED = ["He's armed! Need backup!", "Weapon! Need bodies here!"];

  /* ---- WHAT HE IS DOING NOW, AND WHO HAS HIM --------------------------------
     The hunt, the radio and the case file used to read the heat NUMBER, and a
     fight pins that high for a minute after it is over. They read the man:
       act        "run" | "fight" | "walk" | "stopped" | "gaveup" | "down" | "held"
       standDown  he stopped resisting (gave up, down, cuffed, or an arrest is
                  on him and he is not running or swinging): the screw dealing
                  with him finishes it, every other one stops hunting and goes
                  back to his round. The offense stays on file (g.offense).
                  Swing or run again and it flares straight back up.
       serious    a weapon, an escape, a riot, a lockdown, a dead screw: the
                  only things that bring the whole block. A fist fight or a
                  runner gets the two nearest; the rest watch from their posts.
     CBZ.lawPlayerAct / lawStandDown / lawSerious / lawMayHunt are what
     guards.js, towerwatch.js, reinforcements.js and lockdown.js ask. */
  const LAW = { FIGHT_S: 1.6, RUN_SPD: 2.4, STILL_SPD: 0.7, CALM_S: 8, CAP: 2, SERIOUS_EVERY: 0.5, KILL_S: 180, RIOT_N: 4, LOST_S: 3 };
  let actSpd = 0, actPX = null, actPZ = null, actNow = "walk";
  let standDownNow = false, wasStandDown = false, seriousNow = null, seriousT = 0, lastStaffDeathT = -1e9;
  let huntN = 0, unseenT = 0, leadNow = null;
  const riotAt = { x: 0, z: 0 };
  const inc = { open: false, n: 0, caller: null, called: false, calmT: 0 };
  const _hG = [], _hD = [];   // this frame's hunters and their distances (reused)

  function readAct(dt) {
    const px = player.pos.x, pz = player.pos.z;
    if (actPX != null && dt > 0) {
      const v = Math.min(12, Math.hypot(px - actPX, pz - actPZ) / dt);
      actSpd += (v - actSpd) * Math.min(1, dt * 8);
    }
    actPX = px; actPZ = pz;
    const A = CBZ.arrest, pc = CBZ.playerChar;
    if (player.dead) return "down";
    if ((pc && pc.cuffed) || (player.captureState && player.captureState !== "normal")) return "held";
    if (A && A.active && A.active()) return "held";
    if (A && A.downState && A.downState(player)) return "down";
    const swung = A && A.playerFighting ? A.playerFighting()
      : (g._lawSwingT != null && (g.elapsed || 0) - g._lawSwingT < LAW.FIGHT_S);
    if (swung) return "fight";
    if (pc && (pc.handsUp || pc.surrender)) return "gaveup";
    if (player.crouch && actSpd < LAW.STILL_SPD) return "gaveup";
    if (actSpd > LAW.RUN_SPD) return "run";
    return actSpd < LAW.STILL_SPD ? "stopped" : "walk";
  }
  /* IN CUSTODY: cuffed, taken, tased and being cuffed, carried or walked off
     by an officer (capture.js, arrest.js, a verb's hands on him). A man the
     screws already have is not out anywhere to be sighted: nobody reports
     him and no zone sees him. `full` also asks capture.js's haul, which
     builds a record, so the per-frame read leaves it out (the hauled man is
     cuffed anyway). */
  function inCustody(full) {
    if (player.dead || g.mode !== "escape") return false;
    const A = CBZ.arrest, pc = CBZ.playerChar, V = CBZ.verbs;
    if ((pc && pc.cuffed) || (player.captureState && player.captureState !== "normal")) return true;
    if (A && A.active && A.active()) return true;
    if (CBZ.jailEscortPhase && CBZ.jailEscortPhase()) return true;
    const ph = CBZ.prisonArrestPhase ? CBZ.prisonArrestPhase() : null;
    if (ph === "take" || ph === "tackle" || ph === "tased") return true;
    if (V && V.playerHeld && V.playerHeld()) return true;
    return !!(full && CBZ.prisonHaul && CBZ.prisonHaul());
  }
  CBZ.playerInCustody = function () { return inCustody(true); };
  function readStandDown(act) {
    if (act === "run" || act === "fight") return false;
    if (act === "held" || act === "down" || act === "gaveup") return true;
    const ph = CBZ.prisonArrestPhase ? CBZ.prisonArrestPhase() : null;
    return ph != null && ph !== "chase";
  }
  function readSerious() {
    // a riot going on (systems/prisonriot.js) outranks the lockdown it brought down, unless it is your gun or your run they are after
    const RZ = CBZ.prisonRiot && CBZ.prisonRiot.at && CBZ.prisonRiot.at(), bad = g.offense && g.offense.t > 0 && (g.offense.kind === "escape" || g.offense.severity >= 4);
    if (RZ && !bad) { riotAt.x = RZ.x; riotAt.z = RZ.z; return "riot"; }
    if (CBZ.lockdownActive && CBZ.lockdownActive()) return "lockdown";
    const PB = CBZ.prisonBrain;
    if (PB && PB.shooter) { try { const S = PB.shooter(); if (S && S.weapon && S.weapon !== "none") return "weapon"; } catch (e) {} }
    const off = g.offense && g.offense.t > 0 ? g.offense : null;
    if (off && off.kind === "escape") return "escape";
    if (CBZ.prisonEscapeCapture && CBZ.prisonEscapeCapture()) return "escape";
    if (off && off.severity >= 4) return "weapon";       // steel or rounds on file
    if ((g.elapsed || 0) - lastStaffDeathT < LAW.KILL_S) return "killing";
    const b = brawl();
    if (b.n >= LAW.RIOT_N) { riotAt.x = b.x; riotAt.z = b.z; return "riot"; }
    return null;
  }
  // a riot: several men fighting at once (their middle is where it is)
  const brawlAt = { n: 0, x: 0, z: 0, riot: LAW.RIOT_N };
  function brawl() {
    let n = 0, sx = 0, sz = 0;
    const npcs = CBZ.npcs || [];
    for (let i = 0; i < npcs.length; i++) {
      const a = npcs[i];
      if (!a || a.dead || a.ko > 0 || a.aiState !== "fight" || !a.foe || !a.group) continue;
      n++; sx += a.group.position.x; sz += a.group.position.z;
    }
    brawlAt.n = n; if (n) { brawlAt.x = sx / n; brawlAt.z = sz / n; }
    return brawlAt;
  }
  // the one screw dealing with you: capture.js's (the order, the cuffs, the
  // walk, the man coming to your body), else the nearest hunter
  function readLead() {
    const L = CBZ.prisonLawLead ? CBZ.prisonLawLead() : null;
    if (L && !L.dead) return L;
    let best = null, bd = Infinity;
    for (let i = 0; i < _hG.length; i++) if (_hD[i] < bd && _hG[i].kind !== "warden") { bd = _hD[i]; best = _hG[i]; }
    return best;
  }
  // a cause that is about HIM (a riot among inmates is not: it does not put
  // more screws on a man in a fist fight)
  function againstHim() { return !!seriousNow && seriousNow !== "riot"; }
  // he walks off the job: no hunt, no search for you, a look, then his round
  function standBack(gd) {
    gd.hunt = 0; gd._chase = null; gd._huntRanOut = false;
    const inv = gd.investigate;
    if (inv && (inv.looking || inv.type === "search" || inv.type === "visual" || inv.player)) gd.investigate = null;
    if (gd.radioKind === "backup") { gd.radioT = null; gd.radioKind = null; if (inc.caller === gd) inc.caller = null; }
    gd.alert = Math.max(gd.alert || 0, 1.5);
    gd._returning = true;
  }
  // may this screw join a hunt on the player right now?
  function mayHunt(gd) {
    if (!gd || gd.dead || gd.ko > 0) return false;
    if (gd === leadNow) return true;
    if (gd._yardCase || gd._escort) return false;          // he has a man of his own
    if (standDownNow) return false;
    if (gd.hunt > 0 || againstHim()) return true;
    if (huntN < LAW.CAP) { huntN++; return true; }
    return false;
  }
  CBZ.lawMayHunt = function (gd) { return !prisonSim() || g.role === "cop" ? true : mayHunt(gd); };
  CBZ.lawPlayerAct = function () { return actNow; };
  CBZ.lawStandDown = function () { return prisonSim() && standDownNow; };
  CBZ.lawSerious = function (fresh) {
    if (!prisonSim()) return null;
    if (fresh) { seriousNow = readSerious(); seriousT = LAW.SERIOUS_EVERY; }
    return seriousNow;
  };
  // the same fight, whatever else is going on (a lockdown on top of it does not end it)
  CBZ.lawBrawl = function () { return prisonSim() ? brawl() : null; };
  CBZ.lawRiotAt = function () { return seriousNow === "riot" ? riotAt : null; };

  /* One pass a frame: what he is doing, who is dealing with him, and every
     hunter past what the act is worth stood back (nearest kept). */
  function lawPass(dt) {
    actNow = readAct(dt);
    standDownNow = readStandDown(actNow);
    seriousT -= dt;
    if (seriousT <= 0) { seriousT = LAW.SERIOUS_EVERY; seriousNow = readSerious(); }
    if (lastStaffDeathT > (g.elapsed || 0)) lastStaffDeathT = -1e9;   // a new run
    _hG.length = 0; _hD.length = 0;
    const px = player.pos.x, pz = player.pos.z;
    for (const gd of CBZ.guards) {
      if (gd.dead) {
        if (!gd._lawDeadSeen) { gd._lawDeadSeen = true; if ((g.elapsed || 0) > 2) lastStaffDeathT = g.elapsed || 0; }
        continue;
      }
      if (gd._lawDeadSeen) gd._lawDeadSeen = false;
      if (!(gd.hunt > 0) || gd.ko > 0 || gd._escort) continue;
      _hG.push(gd); _hD.push(Math.hypot(px - gd.group.position.x, pz - gd.group.position.z));
    }
    leadNow = readLead();
    // the incident: opens when he runs or swings, closes when he stops for good
    const resisting = actNow === "run" || actNow === "fight";
    if (resisting) {
      if (!inc.open) { inc.open = true; inc.n++; inc.called = false; inc.caller = null; }
      inc.calmT = 0;
      // FLARE: up and fighting (or off) again after giving up, with it on file
      if (wasStandDown && CBZ.prisonOffenseNow && CBZ.prisonOffenseNow()) g.detection = Math.max(g.detection || 0, 30);
    } else {
      inc.calmT += dt;
      if (standDownNow || inc.calmT > LAW.CALM_S) inc.open = false;
    }
    wasStandDown = standDownNow;
    if (standDownNow) {
      // the one man finishes it; nobody else is hunting, searching or radioing
      for (const gd of CBZ.guards) {
        if (gd === leadNow || gd.dead || gd._escort) continue;
        const inv = gd.investigate;
        if (gd.hunt > 0 || gd.radioKind === "backup" || (inv && (inv.looking || inv.type === "search" || inv.type === "visual"))) standBack(gd);
      }
      // a man who gave up with it on file: his screw keeps coming for him
      if (leadNow && !leadNow._escort && CBZ.prisonOffenseNow && CBZ.prisonOffenseNow()) leadNow.hunt = Math.max(leadNow.hunt || 0, 2);
      g.witnessReportT = 0;
      if (g.lastKnown) g.lastKnown = null;
      g.caseSearchCD = Math.max(g.caseSearchCD || 0, 4);
      huntN = leadNow ? 1 : 0;
      return;
    }
    if (againstHim() || _hG.length <= LAW.CAP) { huntN = _hG.length; return; }
    // more men on him than a fist fight or a runner is worth: the nearest stay
    for (let i = 1; i < _hG.length; i++) {
      const gd = _hG[i], d = _hD[i];
      let k = i - 1;
      while (k >= 0 && _hD[k] > d) { _hG[k + 1] = _hG[k]; _hD[k + 1] = _hD[k]; k--; }
      _hG[k + 1] = gd; _hD[k + 1] = d;
    }
    let kept = 0;
    if (leadNow && _hG.indexOf(leadNow) >= 0) kept = 1;
    for (let i = 0; i < _hG.length; i++) {
      const gd = _hG[i];
      if (gd === leadNow) continue;
      if (kept < LAW.CAP) { kept++; continue; }
      standBack(gd);
    }
    huntN = kept;
  }

  /* ---- NOISE ---------------------------------------------------------------
     What a crime SOUNDS like, and how far. entities/guards.js's guardHear
     sends the nearest officers to the spot. A lift is silent. */
  const NOISE_R = { gunfire: 40, taser: 16, melee: 13 };

  // the wanted meter only exists while it has a reading — see the long note at
  // the `wantedShown(...)` call at the foot of updateDetection. The class (not a
  // style write) so css/hud.css owns the transition and city.css's
  // display:none!important can still out-rank us in the city.
  if (CBZ.CONFIG && CBZ.CONFIG.JAIL_WANTED_HUD_LIVE == null) CBZ.CONFIG.JAIL_WANTED_HUD_LIVE = true;
  const detectWrap = typeof document !== "undefined" ? document.getElementById("detectWrap") : null;
  let wantedOn = null;
  function wantedShown(on) {
    if (!detectWrap) return;
    if (!(CBZ.CONFIG && CBZ.CONFIG.JAIL_WANTED_HUD_LIVE)) on = true;
    on = !!on;
    if (on === wantedOn) return;                     // one class write per change
    wantedOn = on;
    detectWrap.classList.toggle("quiet", !on);
  }

  // restricted zones — being seen here is itself a crime
  function zoneOf(p) {
    if (CBZ.jailHost && CBZ.jailHost.on && CBZ.jailHost.stranger()) return "the prison";      // (he was not brought here: frontier/jail_visit.js)
    if (CBZ.prisonUniform && CBZ.prisonUniform.trusted()) return null;          // (an officer may be anywhere)
    if (p.x > 18.5 && p.x < 29.5 && p.z > -6.5 && p.z < 8.5) return "the armory";
    if (p.x > 18.5 && p.x < 29.5 && p.z > 29.5 && p.z < 44.5) return "the staff lounge";
    // the admin wing behind the staff door — corridor, records, the warden's
    // office and his quarters (world/adminwing.js, x ±20, z -64..-44). An
    // inmate had free run of the warden's own rooms (owner, 2026-08-19:
    // "I legit followed the warden into his quarters... he acted like an
    // inmate [was allowed there]"). Catch him on his ROUNDS in the wing —
    // that part of his day was always the legitimate audience.
    if (p.x > -19.5 && p.x < 19.5 && p.z > -63.5 && p.z < -44.1 &&
        !(CBZ.warden && CBZ.warden.pass && CBZ.warden.pass())) return "the admin wing";   // unless he sent for you
    /* THE EXIT RUN, NOT THE SOUTH BLOCK. This read `z > 47` from when the
       compound ended there; world/southblock.js then built the lower yard,
       the chapel, the laundry and the INFIRMARY on z 52..110, so walking to
       the doctor was trespass. The run is the sally port approach below them
       (pillars z 118, guard hut z 116..124, gate z 128) and the sterile zone
       between the inner fence and the wall (systems/prisonlaw.js). */
    if (CBZ.prisonSterileAt && CBZ.prisonSterileAt(p.x, p.z)) return "the sterile zone";
    if (p.z > 108 && Math.abs(p.x) < 44) return "the exit corridor";
    return null;
  }
  // entities/guards.js prices its suspicion meter off the same map
  CBZ.restrictedZoneAt = zoneOf;

  /* ---- THE PRISON IS A SCENARIO, NOT A MAP --------------------------------
     modes/gungame.js plays a DEATHMATCH on the prison's geometry
     (CBZ.prisonRoot), and this whole file kept running underneath it: every
     shot fired in a Gun Game match called CBZ.reportCrime, which asked the
     hidden guards whether they saw it, poured heat into g.detection, and —
     when no guard had eyes on you — walked CBZ.npcs looking for a snitch and
     printed "<match bot> saw that." over the man you were shooting. Measured
     mid-match: heat 31/100 in 45 s, 1608 guard-flashlight ticks, seventeen
     reported crimes. None of it is part of a deathmatch, and one of its
     symptoms is a popup, which is how it got noticed.

     The wanted system belongs to the ESCAPE scenario alone. Not "not
     survival" — that read as a list of exceptions and every mode added since
     has silently joined the wrong side of it. City owns its own wanted ladder
     (city/police.js) and nothing outside this file's own prison callers reads
     g.detection, so escape is the whole of it.

     Deliberately a LOCAL predicate and not a new CBZ.* export: this is a
     scenario question, the same one-liner lockdown.js, capture.js,
     intimidate.js and prisonshanks.js already ask for themselves, and
     systems/modecaps.js is explicit that the capability bus is for shared
     engine verbs (its own revert path answers `mode === "city"`, which would
     be exactly wrong here). systems/interactions.js and systems/killstreaks.js
     ask it the same way, in their own files. ------------------------------ */
  function prisonSim() { return g.mode === "escape"; }

  // anyone can pour heat on (combat, theft, escape attempts call this).
  // After strike two (systems/capture.js three-strikes arc) the block never
  // fully relaxes: g.strikeHeatFloor keeps a minimum simmer under the heat
  // bar. Jail-only — the floor is ignored outside escape mode and cleared by
  // state.js resetGame().
  CBZ.addHeat = function (n) {
    if (!prisonSim()) return;             // no ledger outside the scenario that reads it
    // THE OFFICER HAS NO WANTED LEDGER. His is g.complaints (addComplaint,
    // the Badge bar). Every heat source in the jail (cameras, doors, contraband,
    // schedule) calls this; refusing it here is one rule instead of forty.
    if (g.role === "cop") { if (g.detection) g.detection = 0; return; }
    const floor = g.strikeHeatFloor || 0;
    g.detection = Math.max(floor, Math.min(100, g.detection + n));
  };
  CBZ.addComplaint = function (n) { g.complaints = Math.max(0, Math.min(100, (g.complaints || 0) + n)); };

  let litNow = false, litPingT = 0;   // searchlight exposure state (see below)

  function metaWithPlayerPos(meta) {
    const m = Object.assign({}, meta || {});
    if (!m.lastKnown) {
      m.lastKnown = {
        x: player.pos.x,
        z: player.pos.z,
        type: m.type || "crime",
        heardOnly: !!m.heardOnly,
      };
    }
    return m;
  }

  function reporterName(reporter) {
    return reporter && reporter.data ? reporter.data.name.replace(/^the |^a |^an /, "") : "witness";
  }

  function caseFile() {
    if (!g.caseFile) g.caseFile = { heat: 0, reports: [], lastSource: "", lastType: "", corrupt: 0 };
    if (!Array.isArray(g.caseFile.reports)) g.caseFile.reports = [];
    return g.caseFile;
  }

  function caseKind(meta) {
    const type = (meta && (meta.type || (meta.lastKnown && meta.lastKnown.type))) || "crime";
    if (type === "gunfire") return "shots";
    if (type === "melee") return "fight";
    if (type === "steal") return "theft";
    if (type === "taser") return "taser";
    if (type === "questioned") return "tip";
    if (type === "visual") return "sighting";
    return String(type).slice(0, 18);
  }

  function witnessCredibility(reporter, meta, opts) {
    opts = opts || {};
    meta = meta || {};
    if (opts.credibility != null) return Math.max(0.12, Math.min(1, opts.credibility));
    if (meta.credibility != null) return Math.max(0.12, Math.min(1, meta.credibility));
    if (!reporter || !reporter.personality) return opts.guardSeen ? 0.92 : (meta.heardOnly ? 0.52 : 0.76);
    const p = reporter.personality || {};
    let c = meta.heardOnly ? 0.42 : 0.68;
    c += (p.snitch || 0.5) * 0.18;
    c += (p.nerve || 0.5) * 0.12;
    c += Math.min(0.16, Math.max(0, reporter.playerGrudge || 0) * 0.018);
    c -= Math.min(0.14, Math.max(0, reporter.playerTrust || 0) * 0.014);
    c -= Math.min(0.12, Math.max(0, reporter.playerFear || 0) * 0.012);
    if (opts.corruptHold) c -= 0.10;
    return Math.max(0.18, Math.min(0.96, c));
  }

  function cleanLastKnown(meta, kind) {
    const lk = meta && meta.lastKnown;
    if (!lk || !Number.isFinite(lk.x) || !Number.isFinite(lk.z)) return null;
    return {
      x: lk.x,
      z: lk.z,
      type: lk.type || kind || meta.type || "crime",
      heardOnly: !!(lk.heardOnly || meta.heardOnly),
    };
  }

  function reportCredibility(r) {
    if (!r) return 0.5;
    return r.credibility == null ? (r.heardOnly ? 0.55 : 0.78) : Math.max(0.12, Math.min(1, r.credibility));
  }

  function reportScore(r) {
    if (!r) return -Infinity;
    const credibility = reportCredibility(r);
    const weak = r.heardOnly || credibility < 0.52;
    return (r.amount || 0) * (0.55 + credibility) + Math.min(22, r.t || 0) * 0.16 - (weak ? 2.4 : 0);
  }

  function strongestReport(cf) {
    let best = null, bestScore = -Infinity;
    for (const r of cf.reports || []) {
      const score = reportScore(r);
      if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
  }

  function syncCaseFile(cf) {
    if (!cf) return null;
    cf.reports = (cf.reports || []).filter((r) => (r.t || 0) > 0 && (r.amount || 0) > 0.5);
    cf.reports.sort((a, b) => reportScore(b) - reportScore(a));
    const top = cf.reports[0];
    if (top) {
      cf.lastSource = top.source || cf.lastSource || "";
      cf.lastType = top.type || cf.lastType || "";
    } else if ((cf.heat || 0) <= 4) {
      cf.lastSource = "";
      cf.lastType = "";
    }
    return top || null;
  }

  CBZ.addCasePressure = function (amount, meta, reporter, opts) {
    opts = opts || {};
    meta = meta || {};
    if (meta.copCrime || meta.actorRole === "cop" || g.role === "cop") return null;
    meta = metaWithPlayerPos(meta);
    const cf = caseFile();
    const source = opts.source || reporterName(reporter);
    const kind = caseKind(meta);
    const lastKnown = cleanLastKnown(meta, kind);
    const credibility = witnessCredibility(reporter, meta, opts);
    const weight = opts.corruptHold ? 0.38 : (meta.heardOnly ? 0.48 : 0.74);
    const pressure = Math.max(1, (amount || 8) * weight * (0.62 + credibility * 0.50));
    cf.heat = Math.max(0, Math.min(100, (cf.heat || 0) + pressure));
    cf.lastSource = source;
    cf.lastType = kind;
    cf.corrupt = Math.max(0, (cf.corrupt || 0) + (opts.corruptHold ? pressure : 0));
    const existing = cf.reports.find((r) => r.source === source && r.type === kind);
    if (existing) {
      existing.amount = Math.min(40, (existing.amount || 0) + pressure);
      existing.t = Math.max(existing.t || 0, opts.corruptHold ? 24 : 34);
      existing.heardOnly = !!(existing.heardOnly && meta.heardOnly);
      existing.corrupt = !!(existing.corrupt || opts.corruptHold);
      existing.credibility = Math.max(existing.credibility || 0, credibility);
      if (lastKnown) existing.lastKnown = lastKnown;
    } else {
      cf.reports.unshift({
        source,
        type: kind,
        amount: pressure,
        t: opts.corruptHold ? 24 : 34,
        heardOnly: !!meta.heardOnly,
        corrupt: !!opts.corruptHold,
        credibility,
        lastKnown,
      });
      cf.reports.length = Math.min(cf.reports.length, 6);
    }
    syncCaseFile(cf);
    return cf;
  };

  CBZ.reduceCasePressure = function (amount, source) {
    const cf = caseFile();
    const drop = Math.max(0, amount || 0);
    cf.heat = Math.max(0, (cf.heat || 0) - drop);
    cf.corrupt = Math.max(0, (cf.corrupt || 0) - drop * 0.45);
    for (const r of cf.reports) {
      const match = !source || r.source === source || (source && r.source && source.indexOf(r.source) >= 0);
      if (match) {
        r.amount = Math.max(0, (r.amount || 0) - drop * 0.7);
        r.t = Math.min(r.t || 0, 5);
      } else {
        r.amount = Math.max(0, (r.amount || 0) - drop * 0.14);
      }
    }
    syncCaseFile(cf);
    return cf;
  };

  CBZ.challengeCaseSource = function (source, strength, opts) {
    opts = opts || {};
    const cf = caseFile();
    const s = source || "";
    let drop = 0, touched = 0, weakest = 1;
    for (const r of cf.reports) {
      const match = !s || r.source === s || (r.source && s.indexOf(r.source) >= 0) || (s && r.source && r.source.indexOf(s) >= 0);
      if (!match) continue;
      const credibility = r.credibility == null ? (r.heardOnly ? 0.55 : 0.78) : r.credibility;
      weakest = Math.min(weakest, credibility);
      const doubt = Math.max(0.24, 1.18 - credibility);
      const d = Math.max(0.5, (strength || 4) * doubt * (opts.force ? 1.2 : 1));
      r.amount = Math.max(0, (r.amount || 0) - d);
      r.t = Math.max(0, (r.t || 0) - d * 0.38);
      r.credibility = Math.max(0.12, credibility - d * 0.012);
      drop += d;
      touched++;
    }
    if (drop > 0) {
      cf.heat = Math.max(0, (cf.heat || 0) - drop * 0.72);
      syncCaseFile(cf);
    }
    return { ok: drop > 0.75, drop, touched, credibility: weakest };
  };

  CBZ.caseSummary = function () {
    const cf = caseFile();
    if ((cf.heat || 0) <= 4 && !cf.reports.length) return null;
    const top = strongestReport(cf) || {};
    const credibility = top.source ? reportCredibility(top) : null;
    const heardOnly = !!top.heardOnly;
    const weak = !!top.source && (heardOnly || (credibility != null && credibility < 0.52) || (top.amount || 0) < 4);
    return {
      heat: cf.heat || 0,
      source: top.source || cf.lastSource || "",
      type: top.type || cf.lastType || "case",
      corrupt: cf.corrupt || 0,
      credibility,
      count: cf.reports.length,
      ttl: top.t || 0,
      heardOnly,
      weak,
      reports: caseSourceList(3),
      lastKnown: top.lastKnown ? {
        x: top.lastKnown.x,
        z: top.lastKnown.z,
        type: top.lastKnown.type || top.type || "case",
        heardOnly: !!top.lastKnown.heardOnly,
      } : null,
    };
  };

  function caseSourceList(limit) {
    const cf = caseFile();
    syncCaseFile(cf);
    return (cf.reports || []).slice(0, limit || 4).map((r) => {
      const credibility = reportCredibility(r);
      const weak = !!(r.heardOnly || credibility < 0.52 || (r.amount || 0) < 4);
      return {
        source: r.source || "witness",
        type: r.type || "case",
        amount: r.amount || 0,
        ttl: r.t || 0,
        heardOnly: !!r.heardOnly,
        corrupt: !!r.corrupt,
        credibility,
        weak,
        lastKnown: r.lastKnown ? {
          x: r.lastKnown.x,
          z: r.lastKnown.z,
          type: r.lastKnown.type || r.type || "case",
          heardOnly: !!r.lastKnown.heardOnly,
        } : null,
      };
    });
  }

  CBZ.caseSources = function (limit) {
    return caseSourceList(limit || 4);
  };

  function liveReporter() {
    let best = null, bestScore = -Infinity;
    for (const n of CBZ.npcs || []) {
      if (!n || !n.data || n.dead || n.ko > 0 || n.escaped || !(n.reportedPlayerT > 0)) continue;
      const cred = n.reportedPlayerCred == null ? (n.reportedPlayerKind === "noise report" ? 0.45 : 0.68) : n.reportedPlayerCred;
      const score = (n.reportedPlayerT || 0) * 0.42 + (n.reportedPlayerAmount || 0) * 0.85 + cred * 8 + (n.reportedPlayerSpread || 0) * 1.4;
      if (score > bestScore) { bestScore = score; best = n; }
    }
    return best;
  }

  function sourceName(v) {
    return String(v || "lead").replace(/^the |^a |^an /, "").slice(0, 18);
  }

  function credibilityWord(cred, weak, heardOnly) {
    if (heardOnly) return "heard";
    if (weak || (cred != null && cred < 0.52)) return "shaky";
    if (cred != null && cred > 0.78) return "solid";
    return "lead";
  }

  CBZ.wantedBreakdown = function () {
    const csum = CBZ.caseSummary && CBZ.caseSummary();
    const reporter = liveReporter();
    const lk = g.lastKnown && g.lastKnown.t > 0 ? g.lastKnown : null;
    const zone = zoneOf(player.pos);
    const heat = g.detection || 0;
    if (g.role === "cop") {
      const complaints = g.complaints || 0;
      return {
        mode: "badge",
        label: complaints >= 65 ? "Complaints building" : complaints > 18 ? "Reported by inmates" : "On Duty",
        chip: complaints >= 65 ? `Complaints ${Math.round(complaints)}` : complaints > 18 ? `Badge heat ${Math.round(complaints)}` : "On duty",
        strength: complaints,
      };
    }
    if (lk) {
      const source = sourceName(lk.source || (csum && csum.source) || (reporter && reporter.data && reporter.data.name));
      const corrupt = !!(csum && csum.corrupt > 6 && csum.corrupt >= (csum.heat || 0) * 0.28);
      const ttl = Math.ceil(lk.t || 0);
      return {
        mode: corrupt ? "corrupt" : "search",
        label: `${corrupt ? "Bent file" : "Searching"}: ${source}`,
        chip: `${corrupt ? "Bent file" : "Search"} ${source}${ttl ? " " + ttl + "s" : ""}`,
        source,
        type: lk.type || (csum && csum.type) || "search",
        ttl: lk.t || 0,
        strength: Math.max(heat, lk.amount || 0, csum ? csum.heat : 0),
        credibility: lk.credibility != null ? lk.credibility : (csum && csum.credibility),
        heardOnly: !!lk.heardOnly,
        corrupt,
        lastKnown: lk,
      };
    }
    if (csum && csum.heat > 8) {
      const source = sourceName(csum.source || (reporter && reporter.data && reporter.data.name) || csum.type || "case");
      const corrupt = csum.corrupt > 6 && csum.corrupt >= csum.heat * 0.28;
      const word = credibilityWord(csum.credibility, csum.weak, csum.heardOnly);
      const ttl = Math.ceil(csum.ttl || 0);
      return {
        mode: corrupt ? "corrupt" : "case",
        label: `${corrupt ? "Bent file" : (csum.weak ? "Weak tip" : "Case")}: ${source}`,
        chip: `${corrupt ? "Bent file" : "Case"} ${source} ${word}${ttl ? " " + ttl + "s" : ""}`,
        source,
        type: csum.type || "case",
        ttl: csum.ttl || 0,
        strength: Math.max(heat, csum.heat || 0),
        credibility: csum.credibility,
        heardOnly: !!csum.heardOnly,
        weak: !!csum.weak,
        corrupt,
        count: csum.count || 0,
        lastKnown: csum.lastKnown || null,
      };
    }
    if (reporter) {
      const source = sourceName(reporter.data.name);
      const cred = reporter.reportedPlayerCred == null ? (reporter.reportedPlayerKind === "noise report" ? 0.45 : 0.68) : reporter.reportedPlayerCred;
      const word = credibilityWord(cred, cred < 0.52, reporter.reportedPlayerKind === "noise report");
      const ttl = Math.ceil(reporter.reportedPlayerT || 0);
      return {
        mode: "witness",
        label: `Witness: ${source}`,
        chip: `Witness ${source} ${word}${ttl ? " " + ttl + "s" : ""}`,
        source,
        type: reporter.reportedPlayerKind || "witness",
        ttl: reporter.reportedPlayerT || 0,
        strength: reporter.reportedPlayerAmount || heat || 0,
        credibility: cred,
        heardOnly: reporter.reportedPlayerKind === "noise report",
      };
    }
    if (zone) {
      return {
        mode: "zone",
        label: `Trespass: ${zone}`,
        chip: `Trespass ${sourceName(zone)}`,
        source: zone,
        type: "trespass",
        strength: Math.max(heat, 8),
      };
    }
    if (heat > 5) {
      return {
        mode: "heat",
        label: "Watched",
        chip: `Heat ${Math.round(heat)}`,
        strength: heat,
      };
    }
    return { mode: "clear", label: "Clear", chip: "Clear", strength: 0 };
  };

  function decayCase(dt) {
    const cf = caseFile();
    // the file is "active" (cools slowly) only while they are out LOOKING for
    // you; a man in hand, or one who gave up, is not being searched for
    const active = !standDownNow && !!(g.lastKnown && g.lastKnown.t > 0);
    const rate = active ? 0.16 : 0.34;
    cf.corrupt = Math.max(0, (cf.corrupt || 0) - 0.28 * dt);
    let liveTotal = 0;
    for (const r of cf.reports) {
      const credibility = reportCredibility(r);
      const weak = r.heardOnly || credibility < 0.52;
      const tDecay = (active ? 0.72 : 1.0) * (weak ? 1.45 : 0.95);
      const amountDecay = (active ? 0.035 : 0.075) * (weak ? 1.65 : 1.0);
      r.t = Math.max(0, (r.t || 0) - dt * tDecay);
      r.amount = Math.max(0, (r.amount || 0) - amountDecay * dt);
      liveTotal += (r.amount || 0) * (0.72 + credibility * 0.34);
    }
    syncCaseFile(cf);
    const cap = cf.reports.length ? Math.min(100, liveTotal + Math.min(14, (cf.corrupt || 0) * 0.42)) : 0;
    if ((cf.heat || 0) > cap) {
      cf.heat += (cap - cf.heat) * Math.min(1, dt * (cf.reports.length ? 0.42 : 0.7));
    } else {
      cf.heat = Math.max(0, (cf.heat || 0) - rate * dt);
    }
  }

  function storeLastKnown(amount, meta, reporter) {
    meta = metaWithPlayerPos(meta);
    const lk = meta.lastKnown || {};
    g.lastKnown = {
      x: lk.x,
      z: lk.z,
      t: 13,
      amount: amount || 12,
      type: lk.type || meta.type || "crime",
      heardOnly: !!(lk.heardOnly || meta.heardOnly),
      source: reporter && reporter.data ? reporter.data.name.replace(/^the |^a |^an /, "") : "witness",
      credibility: meta.credibility != null ? meta.credibility : (reporter && reporter.reportedPlayerCred != null ? reporter.reportedPlayerCred : null),
      corrupt: !!(reporter && reporter.corrupt),
      // when the fix was taken: a blind pursuer adopts only a NEWER one
      at: g.elapsed || 0,
    };
    return g.lastKnown;
  }

  function dispatchSearch(amount, meta, reporter, focusGuard, maxSend) {
    const lk = storeLastKnown(amount, meta, reporter);
    const guards = [];
    for (const gd of CBZ.guards) {
      // a man asleep, on escort, tied or staring down a muzzle cannot answer a
      // radio: sending him burned one of the two slots on nobody. Nor can a
      // man with an inmate of his own on the floor (brain_prison.js's case).
      if (!gd || gd.dead || gd.ko > 0 || gd.corrupt || gd.bribed > 0 || gd.asleep || gd._escort || gd.tied || gd.intimidMode === "scared" || gd._yardCase || (gd._job && !gd._job.soft)) continue;
      const dx = lk.x - gd.group.position.x, dz = lk.z - gd.group.position.z;
      guards.push({ gd, d2: dx * dx + dz * dz });
    }
    guards.sort((a, b) => a.d2 - b.d2);
    const count = Math.min(guards.length, (focusGuard ? 1 : 0) + (maxSend != null ? maxSend : (focusGuard ? 2 : 2)));
    // `looking`: they are out looking for YOU (guards.js: suspicion fills even
    // with no other reason, and sighting you there is a chase)
    if (focusGuard && !focusGuard.dead && !(focusGuard.ko > 0) && !focusGuard.corrupt) {
      focusGuard.investigate = { x: lk.x, z: lk.z, t: 7.5, scan: 0, type: lk.type, looking: !lk.heardOnly };
      focusGuard.alert = Math.max(focusGuard.alert || 0, 0.9);
    }
    for (let i = 0, sent = focusGuard ? 1 : 0; i < guards.length && sent < count; i++) {
      const gd = guards[i].gd;
      if (gd === focusGuard || gd.hunt > 0) continue;
      gd.investigate = { x: lk.x, z: lk.z, t: 6.5 + sent * 1.2, scan: 0, type: lk.type, looking: !lk.heardOnly };
      gd.alert = Math.max(gd.alert || 0, 0.75);
      if ((reporter || focusGuard) && CBZ.officerCalled) CBZ.officerCalled(gd, focusGuard, sent);      // (he answers the call on his own mic)
      sent++;
    }
    return lk;
  }

  CBZ.recordWitnessReport = function (amount, meta, reporter, guard) {
    meta = metaWithPlayerPos(meta || {});
    if (meta.copCrime || meta.actorRole === "cop" || g.role === "cop") {
      CBZ.addComplaint(amount * 0.55);
      return storeLastKnown(amount, meta, reporter);
    }
    // he is already in custody: a report of where he was is news to nobody
    if (inCustody(true)) return null;
    if (guard && guard.corrupt) {
      const lk = storeLastKnown(amount, meta, reporter || guard);
      CBZ.addCasePressure(amount, meta, reporter || guard, { corruptHold: true, credibility: witnessCredibility(reporter, meta, { corruptHold: true }) });
      CBZ.addHeat(amount * 0.22);
      g.witnessReportT = Math.max(g.witnessReportT || 0, 6);
      guard.alert = Math.max(guard.alert || 0, 0.65);
      guard.investigate = null;
      return lk;
    }
    CBZ.addCasePressure(amount, meta, reporter, { credibility: witnessCredibility(reporter, meta) });
    CBZ.addHeat(amount * 0.78);
    g.witnessReportT = Math.max(g.witnessReportT || 0, 12);
    g.snitchReports = (g.snitchReports || 0) + 1;
    return dispatchSearch(amount, meta, reporter, guard);
  };

  function witnessRange(meta) {
    const type = meta && meta.type;
    if (type === "gunfire") return 18;
    if (type === "taser") return 13;
    if (type === "melee") return 10.5;
    if (type === "steal") return 7.5;
    return 10.5;
  }

  // is the player's crime witnessed? returns the witnessing guard, or null
  CBZ.witnessGuard = function () {
    for (const gd of CBZ.guards) if (!gd.corrupt && guardSees(gd)) return gd;
    return null;
  };

  /* A crime only matters if seen. Nearby inmates may SNITCH: run to a guard
     and rat you out even if no guard saw it directly.

     WHO SAW IT is CBZ.brain.social.crime now (systems/brain_prison.js): the
     one sight + hearing test every game uses, the brain's witness answer per
     man (look away, clear out, cheer, go and tell), and the yard's code as a
     veto over who really talks (crew, standing, trust, fear). This file used
     to carry its own witness cone and raycast for this; both are gone. A man
     who decides to talk walks to a screw (ai.js's snitch run, which a crew can
     intercept or a threat can stop) and the report lands through the brain's
     onReport — the one place a witness report becomes heat. */
  const CRIME_KIND = { gunfire: "gunshot", melee: "assault", taser: "assault", steal: "theft" };
  function snitchRun(n, amount, m) {
    const ok = CBZ.npcWitnessCrime ? CBZ.npcWitnessCrime(n, amount, m)
      : !!(CBZ.sendNpcToSnitch && CBZ.sendNpcToSnitch(n, amount, m));
    // A WITNESS IS A PERSON REACTING, NOT A LINE OF TEXT: over HIS head
    if (ok) {
      const line = m && m.heardOnly ? "The hell was that?" : "Hey!";
      try { if (CBZ.prisonSay) CBZ.prisonSay(n, line, { secs: 1.6, force: true }); else if (CBZ.citySay) CBZ.citySay(n, line, "#ffd27b", 1.6); } catch (e) {}
    }
    return ok;
  }
  function trySnitch(amount, copCrime, meta) {
    const PB = CBZ.prisonBrain;
    if (!PB || !PB.crime) return false;
    const type = meta && meta.type;
    const witnessMeta = metaWithPlayerPos(Object.assign({}, meta || {}, { copCrime }));
    const talkers = PB.crime(CRIME_KIND[type] || "assault", player.pos.x, player.pos.z, player,
      Math.min(1, (amount || 10) / 30), {
        amount, meta: witnessMeta, sightRange: witnessRange(meta), maxTalkers: 1, reportSnitch: snitchRun,
      });
    return talkers > 0;
  }

  CBZ.reportCrime = function (amount, meta) {
    // THE ONE CHOKE POINT for "somebody may have seen that" — fpsmode's every
    // shot, combat.js's every punch, economy.js's every lift. Outside the
    // escape scenario there is no block to hear about it, so the whole chain
    // (guard witness → case pressure → snitch line → heat) stops here rather
    // than at four call sites that would each have to remember.
    // a shot in the disaster crowd: the survivors scatter AWAY from it
    // (entities/survivorbot.js, CBZ.brain.threat — nobody unarmed walks at gunfire)
    if (g.mode === "survival" && meta && meta.type === "gunfire" && CBZ.survivorsHearShot) {
      try { CBZ.survivorsHearShot(player.pos.x, player.pos.z, null); } catch (e) {}
    }
    if (!prisonSim()) return;
    meta = metaWithPlayerPos(meta || {});
    const copCrime = meta.actorRole === "cop" || g.role === "cop";
    // THE SOUND OF IT, whether or not anybody saw it
    if (!copCrime && CBZ.guardHear && NOISE_R[meta.type]) {
      try { CBZ.guardHear(player.pos.x, player.pos.z, NOISE_R[meta.type], { type: meta.type, player: true }); } catch (e) {}
    }
    if (copCrime) {
      if (meta.type === "gunfire" && CBZ.prisonShiftMen) CBZ.prisonShiftMen.shot();
      if (!trySnitch(amount, true, meta)) CBZ.addComplaint(amount * 0.05);
      return;
    }
    const gd = CBZ.witnessGuard();
    // in a guard's clothes: seen at it, they know; unseen, it was an officer doing his work
    if (CBZ.prisonUniform && CBZ.prisonUniform.trusted()) { if (!gd) return; CBZ.prisonUniform.blow(gd); }
    // SELF-DEFENCE (systems/combat.js marks it): a man swinging back at the
    // one who came for him. The screw who sees it breaks it up
    // (systems/prisonlaw.js); it is not a case and it is not heat.
    if (meta.selfDefense) { if (!gd) CBZ.addHeat(amount * 0.05); return; }
    if (gd) {
      storeLastKnown(amount, meta, gd);
      CBZ.addCasePressure(amount, meta, gd, { guardSeen: true, credibility: 0.94 });
      CBZ.addHeat(amount);
      // he comes for you if the response has room for him; else he watches
      if (mayHunt(gd)) { gd.hunt = Math.max(gd.hunt || 0, 3.5); gd.alert = 1.0; }
      else if (!gd._yardCase) gd.alert = Math.max(gd.alert || 0, 1.5);
      // gunfire in front of a screw is an assault on file
      if (meta.type === "gunfire" && CBZ.prisonOffense) CBZ.prisonOffense("assault", { seenBy: gd, severity: 4 });
      return;
    }
    // unseen by guards: maybe a snitch inmate is watching
    if (trySnitch(amount, false, meta)) return;
    CBZ.addHeat(amount * 0.12);                   // got away clean, mostly
  };

  function updateDetection(dt) {
    // ESCAPE ONLY (see THE PRISON IS A SCENARIO, NOT A MAP above). This used
    // to read `if (g.mode === "survival") return;` — an exception list, so
    // Gun Game inherited the entire wanted machine the day it was written.
    // (the bar itself is written direct, not through wantedShown — that helper
    // FORCES itself visible when JAIL_WANTED_HUD_LIVE is off, which is right
    // inside the scenario and exactly wrong outside it.)
    if (!prisonSim()) {
      if (detectWrap && !detectWrap.classList.contains("quiet")) { wantedOn = false; detectWrap.classList.add("quiet"); }
      return;
    }
    decayCase(dt);
    if (g.invuln > 0) g.invuln -= dt;
    if ((g.racketProtectionT || 0) > 0) {
      g.racketProtectionT = Math.max(0, g.racketProtectionT - dt);
      CBZ.addHeat(-2 * dt);
    }
    if (g.witnessReportT > 0) g.witnessReportT = Math.max(0, g.witnessReportT - dt);
    if ((g.caseSearchCD || 0) > 0) g.caseSearchCD = Math.max(0, g.caseSearchCD - dt);
    if (g.lastKnown && g.lastKnown.t > 0) {
      g.lastKnown.t = Math.max(0, g.lastKnown.t - dt);
      if (g.lastKnown.t <= 0) g.lastKnown = null;
    }

    if (g.role === "cop") {
      CBZ.addComplaint(-6 * dt);
      for (const gd of CBZ.guards) {
        if (!gd.dead) { gd.hunt = 0; gd.alert = Math.max(0, (gd.alert || 0) - dt); }
        if (CBZ.updateGuardFlashlight) CBZ.updateGuardFlashlight(gd, dt);
      }
      const complaints = g.complaints || 0;
      wantedShown(complaints > 1);
      el.detectLabel.textContent = "Badge";
      el.bar.style.width = complaints.toFixed(1) + "%";
      el.bar.style.background = complaints >= 65 ? "#ffb020" : complaints > 18 ? "#ffe14d" : "#3ad17a";
      el.dstate.textContent = complaints >= 65 ? "Complaints" : complaints > 18 ? "Reported" : "On Duty";
      return;
    }
    el.detectLabel.textContent = "Wanted";

    lawPass(dt);
    const resisting = actNow === "run" || actNow === "fight";
    // a man in custody is where his officer is walking him, not trespassing
    const zone = inCustody(false) ? null : zoneOf(player.pos);
    let nearestSeer = Infinity, seenByAnyone = false;

    for (const gd of CBZ.guards) {
      if (gd.dead) continue;
      // CONFIRMED sight (entities/guards.js's suspicion meter ran full, or he
      // is already on you), never a one-frame glimpse at the edge of a cone.
      const sees = g.invuln <= 0 && (gd.spotted != null ? !!gd.spotted : guardSees(gd));
      const d = Math.hypot(player.pos.x - gd.group.position.x, player.pos.z - gd.group.position.z);
      // a warning he gave: walked out = complied; stood there = it runs out
      if (gd.warnT != null) {
        if (!zone || gd.ko > 0 || gd.bribed > 0) {
          gd.warnT = null;
          gd.sus = Math.min(gd.sus || 0, 0.5);
        } else {
          gd.warnT -= dt;
          if (gd.warnT <= 0 && !sees) {
            // he lost you inside the zone: he goes and looks
            gd.warnT = null;
            if (gd.lkX != null) gd.investigate = { x: gd.lkX, z: gd.lkZ, t: 5, scan: 0, type: "trespass", looking: true };
          }
        }
      }
      if (sees) {
        seenByAnyone = true;
        nearestSeer = Math.min(nearestSeer, d);
        if (zone) {
          if (!witnessReportOn()) {
            CBZ.addHeat((gd.corrupt ? 8 : 18) * dt);   // legacy: sight itself is heat
          } else if (!gd.corrupt) {
            if (gd._radioed || g.detection > 18 || (g.witnessReportT || 0) > 0) {
              // the block already knows — he radios your position live
              // (not a man on his knees or in hand: that is the arrest)
              if (!standDownNow) CBZ.addHeat(18 * dt);
            } else if (gd.radioT == null && zone !== "the armory" && d > WARN_DIST * 0.6 &&
                (gd.warnT == null ? !(gd._warnedZone === zone && (g.elapsed || 0) - (gd._warnedAt || -1e9) < WARN_MEMORY) : gd.warnT > 0)) {
              // THE WARNING: first time, at a distance. He stands and tells you.
              if (gd.warnT == null) {
                gd.warnT = WARN_T;
                gd._warnedZone = zone; gd._warnedAt = g.elapsed || 0;
                gd.alert = Math.max(gd.alert || 0, 0.5);
                if (CBZ.prisonLawCount) CBZ.prisonLawCount("warnings");
                const wl = WARN_LINES[zone] || ["Back to your block."];
                if (CBZ.prisonSay) { try { CBZ.prisonSay(gd, wl[(gd.id || 0) % wl.length]); } catch (e) {} }
              }
            } else if (gd.radioT == null) {
              // THE SIGHTING: he shouts, comes for you, reaches for the radio.
              // Nothing global yet — the window is yours to close.
              gd.warnT = null;
              gd.radioT = RADIO_CALL_T;
              gd.radioKind = "zone";
              gd.radioZone = zone;
              gd.alert = 1.0;
              gd.hunt = Math.max(gd.hunt || 0, 3.0);
              gd.investigate = null;
              const lines = SPOT_LINES[zone];
              if (lines && CBZ.prisonSay) { try { CBZ.prisonSay(gd, lines[(gd.id || 0) % lines.length]); } catch (e) {} }
              // ON FILE: past a warning (or straight into the gun room). The
              // wire and the gate run are an escape; anywhere else trespass.
              if (CBZ.prisonOffense) {
                const run = zone === "the exit corridor" || zone === "the sterile zone";
                CBZ.prisonOffense(run ? "escape" : "restricted",
                  { seenBy: gd, severity: run ? 4 : zone === "the armory" ? 3 : 2 });
              }
            } else if (mayHunt(gd)) {
              gd.hunt = Math.max(gd.hunt || 0, 2.2);   // still coming while he has eyes on you
            }
          }
        }
        // a sighting while the word is out is heat only while he is still at it
        if ((g.witnessReportT || 0) > 0 && !gd.corrupt && resisting) CBZ.addHeat(8 * dt);
        // already wanted + spotted → this guard joins the hunt, if the act is
        // worth one more man (mayHunt); else he stops and watches
        if ((g.detection > 18 || (g.witnessReportT || 0) > 0) && !gd.corrupt && !(CBZ.prisonLawGrace && CBZ.prisonLawGrace())) {
          if (mayHunt(gd)) {
            storeLastKnown(10, { type: "visual" }, gd);
            gd.hunt = Math.max(gd.hunt || 0, 3.0); gd.alert = 1.0; gd.investigate = null; gd.warnT = null;
            // ...and the man dealing with you calls it in, once, while you run or swing
            if (witnessReportOn() && resisting && inc.open && !inc.called && !inc.caller &&
                (!leadNow || leadNow === gd) && gd.radioT == null && !((gd._backupCD || 0) > 0)) {
              gd.radioT = BACKUP_CALL_T; gd.radioKind = "backup"; inc.caller = gd;
            }
          } else if (!gd._yardCase && !gd._escort && !(gd.hunt > 0)) {
            gd.alert = Math.max(gd.alert || 0, 1.0);
          }
        }
      }
      if (CBZ.updateGuardFlashlight) CBZ.updateGuardFlashlight(gd, dt);
    }

    // ---- pending calls tick whether or not he still has eyes on you: he SAW
    // you, and the window is how long silencing him stays on the table.
    if (witnessReportOn() && g.mode === "escape") {
      let calm = g.detection <= 0.5 && (g.witnessReportT || 0) <= 0 && !(g.lastKnown && g.lastKnown.t > 0);
      for (const gd of CBZ.guards) {
        if (calm && gd._radioed && !(gd.hunt > 0)) gd._radioed = false;   // old calls go stale once the block cools
        if ((gd._backupCD || 0) > 0) gd._backupCD -= dt;
        if (gd.radioT == null) continue;
        if (gd.dead || gd.ko > 0 || gd.tied || gd.bribed > 0) {   // silenced — the call never lands
          if (gd.radioKind === "backup" && inc.caller === gd) inc.caller = null;
          gd.radioT = null; gd.radioKind = null; continue;
        }
        if (gd.intimidMode === "scared") continue;   // a muzzle HOLDS the call; it does not erase it
        gd.radioT -= dt;
        if (gd.radioT > 0) continue;
        if (gd.radioKind === "backup") {
          gd.radioT = null; gd.radioKind = null; gd._backupCD = BACKUP_CD;
          if (inc.caller === gd) inc.caller = null;
          // he stopped before the mic keyed: there is nothing to call in
          if (actNow !== "run" && actNow !== "fight") continue;
          // BACKUP LANDS: as many free officers as the act is worth go to where
          // HE last had you. No heat: a call is not a new crime.
          inc.called = true;
          const bx = gd.lkX != null ? gd.lkX : player.pos.x, bz = gd.lkZ != null ? gd.lkZ : player.pos.z;
          const room = againstHim() ? 3 : Math.max(0, LAW.CAP - huntN);
          if (room > 0) dispatchSearch(10, { type: "visual", lastKnown: { x: bx, z: bz, type: "visual" } }, { data: { name: "a sighting" } }, null, room);
          if (CBZ.worldSfx) { try { CBZ.worldSfx("switch", gd.group.position.x, gd.group.position.z, { y: 1.6, ref: 6, volume: 0.5, gap: 0.4 }); } catch (e) {} }
          const lines = seriousNow === "weapon" ? BACKUP_ARMED : actNow === "run" ? BACKUP_RUN : BACKUP_FIGHT;
          if (CBZ.prisonSay) { try { CBZ.prisonSay(gd, lines[inc.n % lines.length]); } catch (e) {} }
          continue;
        }
        gd.radioKind = null;
        // THE CALL LANDS. The search is named for the PLACE he called in
        // ("Searching: armory"), not for him — the guards he summons are
        // literally sent to it, and "Searching: Officer #1" read as a hunt
        // FOR the officer.
        gd.radioT = null; gd._radioed = true;
        CBZ.addHeat(RADIO_HEAT);
        g.witnessReportT = Math.max(g.witnessReportT || 0, 5);
        dispatchSearch(14, { type: "trespass", lastKnown: { x: player.pos.x, z: player.pos.z, type: "trespass" } },
          { data: { name: gd.radioZone || "the block" } }, gd);
        if (CBZ.worldSfx) { try { CBZ.worldSfx("switch", gd.group.position.x, gd.group.position.z, { y: 1.6, ref: 6, volume: 0.5, gap: 0.4 }); } catch (e) {} }
        if (CBZ.prisonSay) { try { CBZ.prisonSay(gd, CALL_LINES[(gd.id || 0) % CALL_LINES.length]); } catch (e) {} }
      }
    }

    // ---- SEARCHLIGHTS ARE SENSORS (JAIL_SEARCHLIGHT_DETECT) ----
    // standing in a sweeping beam pours on heat and radios your position to
    // the nearest guards — the same investigate plumbing witness reports use.
    // Crouching shrinks the catch radius (litBySearchlight) AND halves the
    // burn if you're still caught. No pressure while hauled/cuffed/spawning.
    if (CBZ.CONFIG && CBZ.CONFIG.JAIL_SEARCHLIGHT_DETECT && g.mode === "escape" &&
        g.invuln <= 0 && !player.dead &&
        (!player.captureState || player.captureState === "normal") &&
        // a beam only means something when you should be INSIDE: in open-yard
        // hours the yard is where a man is supposed to be standing
        !(CBZ.prisonSchedule && CBZ.prisonSchedule.enabled && CBZ.prisonSchedule.enabled() && !CBZ.prisonSchedule.indoors() && !(CBZ.prisonSterileAt && CBZ.prisonSterileAt(player.pos.x, player.pos.z))) &&
        !(CBZ.prisonLawGrace && CBZ.prisonLawGrace()) &&
        CBZ.litBySearchlight && CBZ.litBySearchlight(player.pos, player.crouch)) {
      CBZ.addHeat((player.crouch ? 16 : 30) * dt);
      // the beam is ON you and your shadow is thirty feet long. Saying so is
      // the definition of telling.
      litNow = true;
      if (litPingT <= 0) {
        litPingT = 3.0;
        dispatchSearch(10, { type: "searchlight" }, { data: { name: "the tower" } }, null);
      }
    } else litNow = false;
    if (litPingT > 0) litPingT -= dt;

    // THE CASE FILE SENDS A SEARCH ONLY WHEN THEY HAVE LOST YOU: nobody has had
    // eyes on you for LOST_S, and you are not in hand or on your knees. It used
    // to re-send one every 6-9 s while a screw stood looking at you, and each
    // one re-armed witnessReportT, which kept every screw who saw you hunting.
    unseenT = seenByAnyone ? 0 : unseenT + dt;
    const csum = CBZ.caseSummary && CBZ.caseSummary();
    if (csum && csum.heat > 18 && csum.lastKnown && !standDownNow && unseenT > LAW.LOST_S &&
        (!g.lastKnown || g.lastKnown.t <= 0) && (g.caseSearchCD || 0) <= 0 && !(CBZ.prisonLawGrace && CBZ.prisonLawGrace())) {
      g.caseSearchCD = csum.weak ? 9.0 : 6.0;
      dispatchSearch(
        Math.max(8, Math.min(18, csum.heat * (csum.weak ? 0.26 : 0.36))),
        { type: csum.type, heardOnly: csum.heardOnly, lastKnown: csum.lastKnown },
        { data: { name: csum.source || "case file" } },
        null
      );
      g.witnessReportT = Math.max(g.witnessReportT || 0, csum.weak ? 2.5 : 4.0);
    }

    // heat slowly cools whenever you're not actively making it worse
    const caseHeat = csum ? csum.heat : ((g.caseFile && g.caseFile.heat) || 0);
    const cooling = (!zone && g.detection <= 60) ? Math.max(4.5, 10 - Math.min(4.5, caseHeat / 18)) : 4;
    CBZ.addHeat(-cooling * (CBZ.difficulty ? CBZ.difficulty.cooling : 1) * dt);   // (slower the longer you have been loose)

    // ---- HUD: relabel as WANTED ----
    // CITY: #detectWrap is display:none!important (css/city.css) —
    // the city runs its own wanted HUD. All the state decay above still ran;
    // skip only the dead DOM writes + the wantedBreakdown()/label string
    // building (measured: fresh boxShadow string every frame for a hidden el).
    if (g.mode === "city") return;
    el.bar.style.width = g.detection.toFixed(1) + "%";
    const trace = CBZ.wantedBreakdown ? CBZ.wantedBreakdown() : null;
    const caseWho = trace && trace.source ? trace.source : (csum && csum.source ? csum.source : "");
    const caseLabel = trace && trace.mode === "corrupt" ? "Bent file" : (csum && csum.weak ? "Weak tip" : "Case");
    let col = "#3ad17a", label = "Clear";
    if (g.detection >= 70) { col = "#ff3b3b"; label = caseWho ? `HUNTED: ${caseWho}` : "HUNTED!"; }
    else if (g.detection >= 35) { col = "#ffb020"; label = (trace && trace.mode !== "clear") ? trace.label : ((g.witnessReportT || 0) > 0 || (csum && csum.heat > 18) ? `${caseLabel}: ${caseWho || "witness"}` : "Wanted"); }
    else if ((g.lastKnown && g.lastKnown.t > 0) || ((g.witnessReportT || 0) > 0 && g.detection > 5)) {
      col = "#ffb020";
      label = (trace && trace.mode !== "clear") ? trace.label : (g.lastKnown && g.lastKnown.source ? `Searching: ${g.lastKnown.source}` : "Searching");
    }
    else if (csum && csum.heat > 10) { col = "#ffe14d"; label = (trace && trace.mode !== "clear") ? trace.label : `${caseLabel}: ${caseWho || csum.type}`; }
    else if (g.detection > 5) { col = "#ffe14d"; label = (trace && trace.mode !== "clear") ? trace.label : "Watched"; }
    // JAIL_WITNESS_REPORT: standing somewhere restricted is not a reading.
    // The player who stole the keycard knows where he is; the panel comes up
    // when something is actually HAPPENING (a call landed, heat is climbing),
    // and wantedBreakdown() still names the zone on it then. Flag off = the
    // shipped always-on "Trespassing" wallpaper.
    else if (zone && !witnessReportOn()) { col = "#ffe14d"; label = (trace && trace.mode !== "clear") ? trace.label : "Trespassing"; }
    el.bar.style.background = col;
    el.dstate.textContent = label;
    // ============================================================
    //  A CLEAR METER IS NOT NEWS (JAIL_WANTED_HUD_LIVE).
    //
    //  OWNER: "hud is being completely disrespected with dumb shit wasted
    //  inputting in it." The single biggest block on the prison HUD is this
    //  panel — 40vw across the top of the screen — and in his screenshot it
    //  reads WANTED · CLEAR over an empty green bar. That is a 300-pixel-wide
    //  announcement that nothing is happening, made of a word that is the
    //  panel's own name and a word that means "ignore me", and it is on screen
    //  for the entire quiet half of a stealth game.
    //
    //  The meter's whole job is the moment it is NOT clear, so that is when it
    //  exists. Nothing about detection, heat or cases changes —
    //  only whether a panel with no reading in it takes up the top of the
    //  screen. `label !== "Clear"` is the condition already computed above, so
    //  there is no second opinion about what "clear" means. The instant a guard
    //  glances at you it is back, which makes it read as an ALARM instead of
    //  wallpaper. Flag false = always on, exactly as it shipped.
    // ============================================================
    wantedShown(label !== "Clear" || g.detection > 5);
    // (no red screen when they are onto you: the screws coming ARE the read)
  }

  CBZ.updateDetection = updateDetection;
  CBZ.onUpdate(30, updateDetection);
})();
