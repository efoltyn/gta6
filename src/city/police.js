/* ============================================================
   city/police.js — the POLICE, now a real force that polices the whole
   city, not just you.

   • An ambient patrol roams even at 0 player-stars, so the streets are
     actually policed: they chase NPC offenders (muggers, brawlers,
     rampaging "infinite-power" peds, carjackers), conduct traffic STOPS
     on red-light runners, and arrest or shoot suspects.
   • Player wanted (city/wanted.js) layers MORE cops on top, who hunt you
     toward your last-known position and cuff you (→ jail) or open fire.
   • Cops can be DISARMED: a downed officer drops their gun, which the
     player — or a bold enough ped — can snatch.
   • 0★ PROCEDURE LAYER: beats walk in PAIRS with the sidearm ON THE BELT,
     escalations get CALLED IN on the shoulder mic before the response rolls,
     and street nuisances (a corpse, a brawl, a rough sleeper) draw a
     move-along that waves the block off. WHY: the wanted ramp only lands if
     the baseline cop reads as a working officer — then 5★ feels like the
     SAME force turning on you, not drones spawning.
   • 3★+ ROADBLOCKS: the city starts closing roads AHEAD of a fast-moving
     suspect — two cruisers nose-to-nose across the lane, officers posted
     behind the engine blocks. WHY: stars used to just mean MORE cops chasing
     the same way; real escalation changes the SHAPE of the pressure (and
     makes rooftops/lifts matter as escape routes when the streets shut).

   Targets are chosen by threat: each cop locks the nearest high-priority
   offender (you or an NPC). cop.npcTarget points at the ped it's hunting
   (city/peds.js reads it so the suspect flees or fights back).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const { makeCharacter, animChar, lerpAngle } = CBZ;
  const g = CBZ.game;
  const tmp = new THREE.Vector3();

  const COP_R = 0.5, ANIM_D2 = 70 * 70, COP_VIS_ANIM_D2 = 220 * 220;
  function copAnim(c, camx, camz) {
    if (!c || !c.pos) return false;
    const dx = c.pos.x - camx, dz = c.pos.z - camz, d2 = dx * dx + dz * dz;
    c._camD2 = d2;
    if (c._outN > 8 && d2 > 20 * 20 && !c.sees) return false;             // (out of the picture for eight steps: peds.js hiddenPose)
    return d2 < ANIM_D2 || (!!(c.group && c.group.visible !== false) && d2 < COP_VIS_ANIM_D2);
  }
  // (far off a plain walk is borrowed, as everybody's is: entities/gait.js share. Whoever holds a gun up or fights has his own.)
  function walkPose(c, speed, dt) {
    if (CBZ.gait && CBZ.gait.share) CBZ.gait.share(c.char, speed, dt, c._camD2 > 484); else animChar(c.char, speed, dt);
  }
  /* THE WORLD THE FORCE POLICES. Gang City's arena, or the island in force
     presented as a town (world/island_town.js): the same department, its
     bodies hung on that world's root and walking that world's streets. The
     one gate is the economy's (CBZ.economyMode: the city and the islands). */
  function econ() { return CBZ.economyMode(); }
  function arenaW() {
    if (g.mode === "city") return (CBZ.city && CBZ.city.arena) || null;
    return CBZ.econArena ? CBZ.econArena() : null;
  }
  function onIsles() { return g.mode === "archipelago"; }
  // how close a blind cop must be before it'll SHOOT OUT a glass wall between it
  // and the target (matches combat.js BREACH_REACH; a cop only breaches glass it
  // could plausibly reach, so it never plinks distant storefronts).
  const BREACH_REACH = 16;
  // what an officer's frame hands the tactics module and the law, one of each: they read it there and then, and keep none of it
  const _losO = { range: 48, breachReach: BREACH_REACH, painted: false, targetY: 0, rng: null, target: null };
  const _decO = { roe: null, dist: 0, sees: false, reason: "" };
  const PEEK_O = { sideAmt: 4, peek: 0.15 };
  const ROUTE_O = { canBreach: true, canRouteDoors: true, breachReach: BREACH_REACH, doorRange: 34, rng: null };
  const BLIND_O = { period: 1.2, periodJitter: 0.8, sideAmt: 5, closeBias: 0.35, rng: null };
  const SWEEP_O = { sweepRadMin: 6, sweepRadMax: 16, reachR: 3, rng: null };
  let frame = 0, maintainT = 0;
  let _s = 314159;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  // SHARED TACTICAL PRIMITIVES (systems/aitactics.js): LOS-memory/search-sweep,
  // flank-lane assignment, cover-peek cycling, glass-breach/door-routing-when-
  // blind. Loaded ahead of this file in every build (index.html and the
  // disaster slice); the hand-copied "no AT" fallbacks that used to sit beside
  // every call were a second copy of the same maths and are deleted.
  const AT = CBZ.aiTactics;
  // THE LAW (city/law.js): perception, hearing, the authority ladder, witness
  // reports and the "city-law" executor all live there, over CBZ.brain. This
  // file keeps the police's BODIES (spawn, dispatch, cars, the chopper, the
  // tactical movement math) and asks law.js every question about what an
  // officer SEES or DECIDES. law.js loads before this file (index.html).
  const LAW = CBZ.cityLaw;
  // COMPETENCE (systems/combat_iq.js): reaction time, aim settle, burst rhythm,
  // accuracy and the DERIVED per-hit damage that holds a shooter's output on the
  // one DPS ladder every armed NPC in the game is now measured against. A cop
  // reads as tier "pro" and a SWAT officer as tier "swat" off fields this file
  // already writes (c.swat, and the police rank ladder in city/factions.js), so
  // no spawner changed. Looked up at CALL time, never cached at load: the module
  // is a flag away from being off and this file must degrade to its old rolls.
  function IQ() { return (CBZ.CONFIG && CBZ.CONFIG.NPC_COMBAT_IQ !== false) ? CBZ.combatIQ : null; }
  (function () {
    const ids = ["police:fire-at", "police:hunt-cover"];
    if (CBZ.combatIQ && CBZ.combatIQ.adopt) { for (let i = 0; i < ids.length; i++) CBZ.combatIQ.adopt(ids[i]); }
    else { CBZ._combatIQAdopted = (CBZ._combatIQAdopted || []).concat(ids); }
  })();

  // ---- IN-MODULE TUNING (owner rule: never edit config.js — a parallel agent
  //      owns it; self-default flags here + nudge CBZ.CITY at load) ------------
  // Self-defaults so a partial/older config never throws.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_PATROL_CARS == null) CBZ.CONFIG.CITY_PATROL_CARS = true;
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_PATROL_DISTRICT_WEIGHT == null) CBZ.CONFIG.CITY_PATROL_DISTRICT_WEIGHT = true;
  // ARREST-FIRST (city-arrest-first): cops try to TAKE YOU IN by default —
  // lethal force needs a reason (4★+, being fired upon, or SWAT out of
  // patience at 3★+). false = the legacy shoot-from-2★ logic, kept intact.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_ARREST_FIRST == null) CBZ.CONFIG.CITY_ARREST_FIRST = true;
  // GUN-STOP WALK-OFF (2026-08-04): the stand-off card lost its REFUSE row —
  // refusing is walking away — so breaking contact with the gun still out is
  // now what carries the refusal's consequences. false = the legacy behaviour,
  // where turning your back ended the stop free of charge.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_GUNSTOP_WALKOFF_REFUSES == null) CBZ.CONFIG.CITY_GUNSTOP_WALKOFF_REFUSES = true;
  // SWAT REDESIGN (city-swat-redesign): olive/graphite silhouette with the
  // helmet/carrier kit owned by armor.js.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_SWAT_REDESIGN == null) CBZ.CONFIG.CITY_SWAT_REDESIGN = true;
  // SWAT VAN (city-swat-van): at 4★+ the heavy units arrive AS a unit — a dark
  // liveried van parks a block out and an entry team deploys around its doors.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_SWAT_VAN == null) CBZ.CONFIG.CITY_SWAT_VAN = true;
  // POLICE HELI SLOW RESPONSE (owner: "police helicopters are responding way
  // too fast"): Air-1 now gets a real dispatch beat — a runtime spin-up DELAY
  // between the wanted level tripping 3★ and the airframe ever leaving the pad,
  // then an inbound leg launched from a point pushed out toward the map edge —
  // instead of popping in overhead a couple of seconds after the star hits.
  // false restores the exact old instant-response behavior (immediate spool,
  // launch from the real precinct distance, no dispatch hold).
  if (CBZ.CONFIG && CBZ.CONFIG.POLICE_HELI_SLOW_RESPONSE == null) CBZ.CONFIG.POLICE_HELI_SLOW_RESPONSE = true;
  // POLICE HELI ALTITUDE (owner: "helicopters fly too low now — first they were
  // too high, I asked to lower them, now they're too low"). Air-1's orbit height
  // swung from an absolute y≈49 cruise (too high) to 26 m AGL (too low), and the
  // "middle ground" this line used to pin was 38 m AGL = 125 ft.
  //
  // SUPERSEDED 2026-07-27 (owner: "correct speed and height"). 125 ft is still
  // not a police helicopter — real air support patrols 500-1000 ft. The height
  // is no longer a lone number here; it comes from CBZ.heliSpec("police") in
  // city/aircraft.js, which declares a SEARCH posture and an ENGAGED posture
  // and derives the orbit radius from the airspeed at a coordinated bank, so
  // altitude/speed/radius can no longer drift apart. DEFAULT 0 = "use the
  // spec". Setting it to any positive number still PINS the AGL exactly as
  // before (?cfg_POLICE_HELI_ALTITUDE=38 restores the old height), so the
  // owner's existing dial is intact; ?cfg_AIR_HELI_REALISM=0 reverts every
  // rotorcraft in the game in one line.
  if (CBZ.CONFIG && CBZ.CONFIG.POLICE_HELI_ALTITUDE == null) CBZ.CONFIG.POLICE_HELI_ALTITUDE = 0;
  // POLICE_RANKS — the department stops being ONE boolean (`swat`) and becomes
  // an org with six rungs, each of which opens an ORDER the rung below cannot
  // give. Off -> no rank is stamped, no order is gated, and every dispatch path
  // below behaves exactly as it did (each gate is written `!ranksOn() || …`).
  if (CBZ.CONFIG && CBZ.CONFIG.POLICE_RANKS == null) CBZ.CONFIG.POLICE_RANKS = true;
  // POLICE_COMMAND — the three rungs that give orders (Lieutenant, Captain,
  // Chief) stand a watch at the precinct instead of being a lucky roll on a
  // street body. Off -> no watch is posted; the gated orders then fall back to
  // "whoever is on the street", which is the POLICE_RANKS behaviour minus the
  // findable brass.
  if (CBZ.CONFIG && CBZ.CONFIG.POLICE_COMMAND == null) CBZ.CONFIG.POLICE_COMMAND = true;
  function ranksOn() { return !CBZ.CONFIG || CBZ.CONFIG.POLICE_RANKS !== false; }
  function swatRedesign() { return !CBZ.CONFIG || CBZ.CONFIG.CITY_SWAT_REDESIGN !== false; }
  function heliSlowResponse() { return !!(CBZ.CONFIG && CBZ.CONFIG.POLICE_HELI_SLOW_RESPONSE); }
  // MORE BOOTS ON THE BEAT: a city this big read EMPTY of police with only 3
  // ambient cops. Raise the standing foot patrol to ~7 (the streets are policed
  // everywhere, not just where you stand) — comfortably under POLICE_FORCE_MAX
  // (40) so the finite-force massacre mechanic still bites. WHY: the wanted ramp
  // only lands when the 0★ baseline already reads as a working force.
  if (CBZ.CITY) CBZ.CITY.ambientCops = Math.max(CBZ.CITY.ambientCops || 0, 7);
  // how many PATROL CRUISERS cruise the streets (a separate, capped pool — these
  // are DRIVING cop cars, not the foot beat). Mutable so config can override.
  if (CBZ.CITY && CBZ.CITY.patrolCars == null) CBZ.CITY.patrolCars = 4;

  // ============================================================
  //  §THE DEPARTMENT IS AN ORG WITH RUNGS
  //
  //  OWNER (2026-07-27): "different levels in orgs etc etc — roles can be
  //  greatly expanded."
  //
  //  This file ran a whole police force off ONE boolean, `swat`, in 3300 lines.
  //  level.js already had the receiving end — COP_NAME/COP_LVL, a six-rung
  //  table with a comment saying, correctly, that shipping it with no producer
  //  would be the vanity ladder CLAUDE.md forbids. This is the producer, and it
  //  arrives with the verbs, because the rule is binding: **every rung must
  //  unlock a VERB, not just a bigger number.**
  //
  //  Each rung below opens an order the rung below it cannot give, and every
  //  one of those orders is a dispatch path THIS FILE ALREADY HAD and nobody
  //  had to authorise:
  //
  //    Officer     stop · arrest · pursue      — the baseline: the gun stop and
  //                                              the cuff (updateGunStop/ARREST)
  //    Corporal    moveon · partner · vouch    — may issue the move-along
  //                                              (scanDuty/disperse) and take a
  //                                              partner (pairUp); knows the
  //                                              roster: clocks a stolen
  //                                              uniform up close quicker
  //                                              than a patrolman (outfits.js
  //                                              the close look)
  //    Sergeant    roadblock                   — may close a road (rbMaintain)
  //    Lieutenant  swat                        — may commit the tactical unit
  //                                              (the SWAT ramp + the van)
  //    Captain     air                         — may put Air-1 up
  //    Chief       standdown                   — holds the arrest-first order
  //                                              for the whole department
  //
  //  The Chief's rung is the one worth reading twice. ARREST-FIRST used to be a
  //  config flag with no author: the force simply had that posture. It is a
  //  STANDING ORDER now, and somebody has to be alive to hold it — kill the
  //  Chief at the precinct and the department stops trying to take you in.
  //  That is a rank consequence you can play, not a number that went up.
  // ============================================================
  const POLICE_ID = "police";
  const COP_LADDER = [
    { key: "patrol",     pip: "Officer",    lvl: 20, grants: ["stop", "arrest", "pursue"] },
    { key: "corporal",   pip: "Corporal",   lvl: 24, grants: ["moveon", "partner", "vouch"] },
    { key: "sergeant",   pip: "Sergeant",   lvl: 29, grants: ["roadblock"] },
    { key: "lieutenant", pip: "Lieutenant", lvl: 37, grants: ["swat"] },
    { key: "captain",    pip: "Captain",    lvl: 46, grants: ["air"] },
    // locked: a Chief is APPOINTED, never promoted on merit — the same rule
    // gangs.js's Boss rung uses (only succession makes one).
    // ONE verb, not two. "amnesty" was in this list for a draft and nothing in
    // the game enforced it — which is the stat fiction this whole change exists
    // to delete, so it is deleted.
    { key: "chief",      pip: "Chief",      lvl: 62, grants: ["standdown"], locked: true },
  ];
  if (CBZ.factions && CBZ.factions.declare && !CBZ.factions.exists(POLICE_ID)) {
    CBZ.factions.declare({
      id: POLICE_ID, name: "Metro Police Department", short: "MPD",
      kind: "law", color: 0x2d6bff,
      ranks: COP_LADDER, wage: 200,
      // NO PARALLEL BOOKKEEPING: the rank stays on the cop record, in the field
      // level.js and outfits.js were already reading.
      rankField: "copRank",
      // `kind === "cop"` is the marker EVERY police body in this game already
      // carries, so CBZ.factions.of(officer) -> ["police"] with no tagging pass.
      npcTag: { field: "kind", value: "cop" },
      heat: 0.55,
      hostileTo: ["gang", "cell", "pirates"],
      friendlyTo: ["army", "agency"],
      // THE DOOR IN IS THE PRECINCT STEP (THE CAREER below): a clean record,
      // no colours, no file. Rank is seniority on the job (240 s a rung), the
      // same needScale the army's garrison uses; the Chief is appointed.
      needScale: { served: 240, orders: 0, bodies: 0, contrib: 0 },
      admission: {
        cleanRecord: true,
        test: function (F) {
          if (g.cityMembership && g.cityMembership.gangId) return "You can't join while you're in a gang.";
          if (g.playerGang && g.playerGang.founded) return "You can't join while you're in a gang.";
          if (F && F.isMember && F.isMember("cell")) return "You can't join with your record.";
          return true;
        },
      },
      lore: "There are six ranks. Every rank can give orders the one below it can't.",
    });
  }
  // may THIS officer do this? Degrade-safe both ways: flag off, or the rank
  // layer absent, and every officer can do everything — exactly as before.
  // `rankKnows` is the degrade-safe guard: if the ladder does not declare this
  // verb (flag off, factions.js absent, declare() inert) the answer is the old
  // ungated YES. Without it, flipping FACTION_V1 off would CLOSE every gate
  // below instead of removing it — a one-line revert that makes things worse.
  function copCan(c, verb) {
    if (!ranksOn() || !CBZ.rankCan || !CBZ.rankKnows || !CBZ.rankKnows(POLICE_ID, verb)) return true;
    return CBZ.rankCan(c, POLICE_ID, verb);
  }
  // is there ANYBODY on the force who may? This is what turns a rung into a
  // consequence: an order with nobody left alive to give it does not happen.
  //
  // NO PRECINCT, NO CHAIN OF COMMAND TO GATE. `cityPoliceStation()` needs the
  // arena to have built a city-hall/bank/door lot, and a world that never did
  // cannot post a watch — so a force that silently lost its roadblocks, its
  // SWAT and its helicopter would be a regression wearing a feature's clothes.
  // Every gate therefore degrades OPEN until the department has actually stood
  // its command up at least once, which is also true for the first second or
  // two of every run.
  function forceHas(verb) {
    if (!ranksOn() || !CBZ.rankHolder || !commandPosted) return true;
    if (!CBZ.rankKnows || !CBZ.rankKnows(POLICE_ID, verb)) return true;
    return !!CBZ.rankHolder(POLICE_ID, verb, { pool: CBZ.cityCops });
  }

  // A FORCE IS A PYRAMID, AND A PYRAMID IS A ROSTER, NOT A DICE ROLL.
  // peds.js rolled military stripes off a probability per body, which is why
  // its top rung was unreachable on most seeds. A shift is not staffed that
  // way: a department assigns ONE supervisor per squad, so rank comes off the
  // badge number and the pyramid is exact at any force size (5 patrol : 2
  // corporals : 1 sergeant, repeating).
  //
  // `null` means a plain patrol officer who carries NO `copRank` at all, and
  // that is deliberate: outfits.js's close look has anyone with `a.copRank`
  // clock a stolen uniform faster than a patrolman does, so stamping a word on
  // every beat cop would have made a rookie as sharp as a watch commander.
  // "patrol" is the implicit bottom rung (factions.js's tierOf() reads an
  // unstamped marked member as tier 0).
  const COP_SLOTS = [null, null, "corporal", null, null, "sergeant", null, "corporal"];
  let _badge = 0;
  function rosterRank() { return COP_SLOTS[(_badge++) % COP_SLOTS.length]; }

  // ---- THE COMMAND WATCH -----------------------------------------------
  // The three rungs that give orders stand at the precinct door. WHY they are
  // posted bodies and not a flag: a rank whose holder can never be found is the
  // stat fiction this repo bans by name, and "Lieutenant" drawn as a 3% roll on
  // a street cop is one — you could play for hours and the department would
  // have no one who could authorise SWAT. Posted, they are three people you can
  // walk up to, talk past, or shoot; and shooting the Chief has a consequence
  // the whole city feels (see arrestFirst below).
  //
  // They ride police.js's OWN standing-officer brain (`_post`, `relaxed:true` —
  // holstered until you actually have stars), which is the same primitive
  // checkpoints.js and power.js already stand officers on. No new AI.
  const COMMAND = [
    { key: "lieutenant", pip: "Lieutenant", off: -2.7 },
    { key: "captain",    pip: "Captain",    off: 0 },
    { key: "chief",      pip: "Chief",      off: 2.7 },
  ];
  const watch = [];
  const vacancy = Object.create(null);   // rung -> seconds the chair stays empty
  let watchStood = false;                // a CHIEF has been appointed at least once
  let commandPosted = false;             // ANY watch body has stood — the gates arm
  function watchAlive(key) {
    for (let i = 0; i < watch.length; i++) {
      const c = watch[i];
      if (c && !c.dead && c.copRank === key) return c;
    }
    return null;
  }
  function commandOn() { return ranksOn() && (!CBZ.CONFIG || CBZ.CONFIG.POLICE_COMMAND !== false); }
  // ARREST-FIRST IS A STANDING ORDER SOMEBODY HOLDS.
  // Degrade-safe in the strongest sense available: until the watch has actually
  // been posted (no precinct in this world, flag off, spawn still deferred by
  // the never-spawn-in-view guard) the answer is the old unconditional one, so
  // nothing can silently turn the whole force lethal because a spawn failed.
  function arrestFirst() {
    if (!(CBZ.CONFIG && CBZ.CONFIG.CITY_ARREST_FIRST)) return false;
    if (!commandOn() || !watchStood) return true;
    // the chair may be yours (THE CAREER below): you hold the order then
    const F = CBZ.factions;
    try { if (F && F.rank && F.rank(POLICE_ID) === "chief") return true; } catch (e) {}
    return !!watchAlive("chief");
  }

  // ============================================================
  //  THE TACKLE (CBZ.CONFIG.ARREST_TACKLE) — predator grammar, adopter #9.
  //
  //  OWNER: "when you get arrested in game, you dont actually get handcuffed by
  //  the cop or tackled or anything real." Running from a challenging officer
  //  who is already inside arm's reach now gets you put on the pavement, and it
  //  authors NO combat code: systems/predator.js's seize is the one answer this
  //  game has to "a thing grabs you and takes you", and it grew exactly one new
  //  option to serve this — `nonLethal`, which rewrites its lethal resolve to
  //  "taken" BEFORE killVictim is in reach. A police tackle that could kill you
  //  would be a bug the day somebody tuned a number; this one cannot, by
  //  construction rather than by tuning.
  //
  //  2026-09-28: the tackle on the player is a COMMITTED LUNGE (verbs.js +
  //  systems/arrest.js): he only goes from arm's reach, he picks where you'll
  //  be and dives, and a cut, a stop or simply more pace than the gap makes
  //  him MISS — he goes full length on the pavement and that is your head
  //  start. Landed: you are pinned under him (you can still buck him), then
  //  hauled up for the cuffs, which are a struggle of their own.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.ARREST_TACKLE == null) CBZ.CONFIG.ARREST_TACKLE = true;
  function tackleOn() {
    return !!(CBZ.CONFIG && CBZ.CONFIG.ARREST_TACKLE) && !!(CBZ.verbs && CBZ.verbs.tackle);
  }

  // THE TACKLE IS A VERB NOW: brain.authority's "force" rung asks for
  // act.verb("tackle"); city/law.js's executor lands here (reach + the
  // force-wide cooldown are law.js's). Nothing in this file triggers it.
  function startTackle(c) {
    if (!tackleOn() || !c || c.dead || !c.group || c._seizing) return false;
    const victim = (CBZ.city && CBZ.city.playerActor) || CBZ.player;
    if (!victim) return false;
    // THE TACKLE (CBZ.verbs.tackle): he runs in low, shoulder into your waist,
    // arms round your thighs, drives you down and ends kneeling on you. Down
    // or pinned to a wall = he has you (the arrest arc takes it from here, and
    // a violent collar is the expensive one: city/wanted.js's 50% forfeit).
    // It not connecting (you slipped it, he was hit off you) = you are loose,
    // and that is resisting.
    const V = CBZ.verbs;
    if (!V || !V.tackle) return false;
    const h = V.tackle(c, victim, {
      far: true,
      onEnd: function (S) {
        c._seizing = null;
        const k = S.result && S.result.outcome;
        if (k === "open" || k === "wall") {
          // PINNED: he is on you. Up onto your feet with his hands on you, and
          // the cuffs (CBZ.arrest.take: you can still fight them, winded)
          const AR = CBZ.arrest;
          if (AR && AR.subdue) AR.subdue(2.2, "pinned");
          // he stays on you: cuffed where you lie (verbs.js's ground cuff),
          // hauled up only once both wrists are closed
          if (!V.cuffDown && V.getUp) { try { V.getUp(victim); } catch (e) {} }
          if (CBZ.cityArrestTake) { try { CBZ.cityArrestTake(c, { pinned: true, violent: true }); } catch (e) {} }
          else if (CBZ.cityBust) { try { CBZ.cityBust({ cop: c, peaceful: false, _tackled: true }); } catch (e) {} }
          return;
        }
        if (k === "missed" || k === "shrugged") {
          // he dove and got pavement (STRIKE's knockdown has him for a beat):
          // running from him was already resisting, the ladder carries on
          c.arrestT = 0;
          return;
        }
        // anything but a takedown (you broke his grip, or he never got his arms
        // round you) is resisting, and the report is the one the world has
        copSay(c, "SUSPECT IS RESISTING!", 2.0);
        if (CBZ.cityCrime) { try { CBZ.cityCrime(60, { instant: true, law: true, x: c.pos.x, z: c.pos.z, type: "resisting" }); } catch (e) {} }
        if (LAW && LAW.release) LAW.release(c);
        c.arrestT = 0;
        c.curTarget = (CBZ.city && CBZ.city.playerActor) || null; c.sees = true; c.retarget = 0.6;
      },
    });
    c._seizing = h || null;
    if (!h) return false;
    copSay(c, "STOP RIGHT THERE!", 1.4);
    if (CBZ.arrestCount) CBZ.arrestCount("tackles");
    c.arrestT = 0; c.speed = 0; c.curTarget = null; c.npcTarget = null;
    return true;
  }

  const carSuspects = [];     // fleeing cars the police are after
  const pursuers = [];        // traffic cars drafted into PIT pursuit of the player car

  // ============================================================
  //  FINITE POLICE FORCE (mirrors the peds.js finite-headcount model).
  //  The city EMPLOYS a bounded roster of officers. Dispatch/spawn can only
  //  field officers it still has; every cop the player KILLS permanently
  //  depletes the force for the run. The academy replenishes it SLOWLY (one
  //  graduate every REPLENISH_INT seconds, only when the heat is low), at a
  //  rate a determined player can OUTPACE — so a sustained massacre genuinely
  //  THINS or temporarily WIPES the police (the streets go quiet, even at 5★,
  //  with no one left to answer) rather than facing infinite waves. Killing a
  //  cop does NOT touch the civilian headcount — police are a separate pool.
  //  CITY-only state; reset on every fresh city run via cityPoliceForceReset().
  // ============================================================
  // total officers the city can field this run (its full roster, killable to 0).
  function POLICE_FORCE_MAX() {
    const v = CBZ.CITY && CBZ.CITY.policeForce;
    return (typeof v === "number" && v > 0) ? v : 40;
  }
  let forcePool = POLICE_FORCE_MAX();   // officers still available to deploy
  let replenishT = 0;                   // academy trickle timer
  const REPLENISH_INT = 26;             // seconds between academy graduates (slow; player out-kills this)
  // how many of cityCops are STILL the force's officers (alive + on duty). Posted
  // roadblock cops count — they came from the same roster — and so do dead ones
  // that haven't culled yet are EXCLUDED (their slot is already returned/depleted).
  function deployedCops() { let n = 0; for (const c of CBZ.cityCops) if (!c.dead && c.kind === "cop") n++; return n; }
  // reset the roster for a fresh city run (called from clearCityCops + spawn).
  function cityPoliceForceReset() { forcePool = POLICE_FORCE_MAX(); replenishT = 0; }
  CBZ.cityPoliceForceReset = cityPoliceForceReset;
  // P6: anarchist collapse zeroes the reserve outright (city/regimes.js calls
  // this once on the transition — the force isn't "reset", it's GONE; the
  // cops themselves were converted to former-cop peds, not despawned).
  CBZ.cityPoliceForceZero = function () { forcePool = 0; };
  // P7: communist nationalization folds a disbanded militia's headcount into
  // the force's reserve (city/militia.js calls this once on nationalization —
  // these bodies are absorbed personnel, not a config-level force bump).
  CBZ.cityPoliceForceAdd = function (n) { forcePool = Math.max(0, forcePool + (n | 0)); };
  // {alive,deployed,max} for the HUD / map: alive = officers still on the books
  // (the pool you can still field + the ones currently deployed). Falls only as
  // cops are killed; crawls back via the academy trickle.
  CBZ.cityPoliceForce = function () {
    const deployed = deployedCops();
    return { reserve: forcePool, deployed, alive: forcePool + deployed, max: POLICE_FORCE_MAX() };
  };
  // expose for empire.js RAID / debug: did the player wipe the force?
  CBZ.cityPoliceWiped = function () { return forcePool <= 0 && deployedCops() <= 0; };

  function playerArmed() {
    return !!(CBZ.cityHasGun && CBZ.cityHasGun());
  }
  // OPENLY carrying = the shared engine loadout is currently drawn.
  // COMPLY snapshots and empties that loadout, so every city system sees fists.
  function openCarry() { return playerArmed() && !g.cityStowedWeapon; }

  // ============================================================
  //  0★ PROCEDURE LAYER — paired beats, holstered sidearms, radio discipline,
  //  move-alongs. All cheap + bounded: one global bark cooldown, one citywide
  //  move-along at a time, one dispatch caller per escalation step.
  // ============================================================
  let copClock = 0;            // module clock for cheap cooldown stamps (vagrant shoo timers)
  let barkCD = 0;              // ONE global small-talk cooldown → barks stay rare, never spam
  let dutyScanT = 0, dutyIdx = 0, dutyCop = null;          // single move-along assignment
  let dispatchHoldT = 0, responseDeployT = 0, lastStars = 0, lastWant = 0;   // radio-beat + real precinct deployment cadence
  let convictHailed = false;   // one-shot "escaped convict" all-points bulletin per run

  // No patrol small-talk: cops narrating their own beat was filler. A cop
  // speaks when he is doing something to someone (move-along, stop, arrest).
  function copBark(c, lines) {
    if (barkCD > 0 || !lines || !lines.length) return;
    const P = CBZ.player; if (!P || P.dead) return;
    if (Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z) > 13) return;   // overheard, not broadcast
    barkCD = 26 + rng() * 20;
    copSay(c, lines[(rng() * lines.length) | 0], 1.8);   // overheard or not at all
  }

  // A COP'S WORDS GO OVER THE COP (citySay -> CBZ.speech). Never the phone,
  // never a HUD line: out of earshot means not heard.
  function copSay(c, text, secs) {
    if (!c || c.dead || !CBZ.citySay) return false;
    try { return !!CBZ.citySay(c, text, "#9fc3ff", secs || 2.2); } catch (e) { return false; }
  }

  // ---- POLICE GRACE: a fresh life, a hospital discharge or a release from the
  // precinct gets a short window where no beat cop opens a gun-stop on you.
  // Waking up at the ER with your piece in hand and being challenged before you
  // can see the street is not a stop, it is an ambush. death.js / wanted.js /
  // a fresh city reset call CBZ.cityPoliceGrace(sec).
  let copGraceT = 0;
  CBZ.cityPoliceGrace = function (sec) { copGraceT = Math.max(copGraceT, +sec || 0); };
  CBZ.cityPoliceGraceLeft = function () { return copGraceT; };

  // ---- HOLSTER / DRAW -------------------------------------------------------
  // WHY: a beat cop with the pistol perpetually out reads as a drone — the belt
  // is the 0★ baseline, so the DRAW itself becomes the escalation cue. actor
  // .armed is THE flag the shared rig reads: with it false, actorweapons.js
  // syncActorWeapon hides the prop AND poseList @36 skips the gun-ready arm
  // pose, so the whole body relaxes. The prop object is KEPT on the socket so a
  // re-draw is a visibility flip, not a geometry rebuild (we're draw-call bound).
  // THE BELT WAITS FOR THE DISCIPLINE (systems/actorweapons.js
  // CBZ.gunDiscipline): once a gun is out it stays out its hold time past the
  // last real trigger. This is called every calm frame, so it simply lands
  // the frame the discipline stands down; a fresh cop (no record) holsters now.
  // (`now`: he needs the hand, whatever is going on round him)
  function holsterGun(c, now) {
    if (c.dead || !c.armed) return;
    if (!now && CBZ.gunDiscipline && !CBZ.gunDiscipline.mayHolster(c)) return;
    c._beltGun = c.weapon || (c.swat ? "SMG" : "Pistol");   // remember what rides the belt
    c.armed = false;
    // (the hand puts it there: actorweapons.js toHip. At once if he needs the hand)
    if (c._weaponProp && (now || !(c._gd && (c._gd.wasOut || c._gd.stowT != null)))) { c._weaponProp.visible = false; c._weaponPropId = null; }
  }
  // why: the discipline's reason (order = the call is in, post = a roadblock
  // wall, target = a seen suspect). police.js's .armed stays its "drawn" flag;
  // the discipline owns when that shows and how it is carried.
  function drawGun(c, why) {
    if (c.dead || c._noGun) return;                          // (they took it off him: city/mob.js takeDown)
    if (CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(c, why || "order");
    if (c.armed) return;
    c.armed = true; c.weapon = c.weapon || c._beltGun || (c.swat ? "SMG" : "Pistol");
    if (c._weaponProp && c._weaponProp.userData && c._weaponProp.userData.weaponId) {
      c._weaponPropId = c._weaponProp.userData.weaponId;    // same gun → no rebuild
    }                                                        // (his hand takes it: actorweapons.js poseList, once it is made: up to 200 ms made here)
    c._calmT = 0;
  }

  // left hand up to the shoulder mic — set AFTER animChar so the idle damp
  // doesn't fight it; when the call ends animChar eases the arm back down.
  function radioPose(ch) {
    if (!ch || !ch.parts || !ch.parts.la) return;
    // real mic-key gesture: upper arm raises partway, the ELBOW folds the
    // hand up to the shoulder mic (a straight arm to the ear read as a salute)
    ch.parts.la.rotation.set(-0.85, 0.35, -0.30);
    ch.parts.la.position.z = 0.12;
    const low = ch.low && ch.low.la || ch.parts.la.userData.low;
    if (low) low.rotation.set(-1.9, 0, 0);
  }

  /* AN OFFICER STOPS AND TURNS LIKE A MAN (CBZ.moves). standIdle brakes
     whatever walk he had through the motor (a few tenths of a second, never a
     freeze inside a frame) and turns him to `faceY` at the motor's bounded
     rate; stepTo (below) gives the walk a velocity and a turn-in-place. The
     rig is fed the MEASURED ground speed, so a cop pinned on a wall stands. */
  const _copIdle = { speed: 0, stop: 0.3, face: null, lod: 1 };
  // the police's own "stand here facing faceY": a decision, so it goes through
  // holdFace (CBZ.brain.act -> the "city-law" executor -> motorIdle below)
  function standIdle(c, faceY, dt, near) {
    holdFace(c, Math.sin(faceY), Math.cos(faceY), dt, near);
    // he comes down the step he stopped on (a deputy hung sixteen centimetres over the road beside the boardwalk): asked while he moves, then twice a second
    if (CBZ.moves && CBZ.moves.feet && (c._stT = (c._stT || 0) - dt) <= 0) { const y = c.pos.y; CBZ.moves.feet(c, c.pos, dt); c._stT = Math.abs(c.pos.y - y) > 0.002 ? 0 : 0.5; }
  }
  // THE EXECUTION: brake through the motor and hold faceY at its bounded turn
  function motorIdle(c, faceY, dt, near) {
    const Mv = CBZ.moves, m = Mv.motor(c);
    _copIdle.face = faceY;
    Mv.step(m, c.pos, c.group.rotation.y, c.pos.x + m.vx, c.pos.z + m.vz, _copIdle, dt);
    c.group.rotation.y = m.yaw;
    c.speed = m.speed;
    finalizeMove(c);
    if (near) walkPose(c, m.gs, dt);
  }

  // beats walk in TWOS: a mate-less ambient cop claims the nearest free single.
  // Pure refs over existing patrollers — never a new spawn. The lead picks the
  // route; the partner holds the right-shoulder slot.
  function pairUp(c) {
    let best = null, bd = 80 * 80;            // don't cross the whole map to meet up
    for (const o of CBZ.cityCops) {
      if (o === c || o.dead || !o.ambient || o._mate || o.giveUp || o.gunstop || o.swat) continue;
      const dd = (o.pos.x - c.pos.x) * (o.pos.x - c.pos.x) + (o.pos.z - c.pos.z) * (o.pos.z - c.pos.z);
      if (dd < bd) { bd = dd; best = o; }
    }
    if (!best) return;
    c._mate = best; best._mate = c;
    c._lead = true; best._lead = false;
  }

  // ---- MOVE-ALONG (0★ only): a beat cop spots a corpse, a street brawl, or a
  // vagrant camped on the block, walks the scene, and waves the block off.
  // Vagrants get SHOOED (peds.js:482 flags them for exactly this) — never shot;
  // an offender with real heat is chooseTarget's hunt, never a shoo.
  function findIssueNear(c) {
    let best = null, bd = 26;
    const _pNear = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    for (const p of _pNear) {
      const d = Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z);
      if (d >= bd) continue;
      if (p.dead) { if (!p._copSecured && (!CBZ.theDead || CBZ.theDead.lies(p))) { best = { kind: "corpse", ped: p }; bd = d; } continue; }
      if ((p.npcWanted | 0) >= 1 || p.rampage || p.ko > 0) continue;   // a hunt / already down — not a shoo
      if (p.state === "fight" || p.rage) { best = { kind: "brawl", ped: p }; bd = d; continue; }
      if (p.vagrant && !(p._shooUntil > copClock) && p.state !== "flee") { best = { kind: "vagrant", ped: p }; bd = d; }
    }
    return best;
  }
  function scanDuty(dt) {
    if (dutyCop && (dutyCop.dead || dutyCop.giveUp || !dutyCop._duty)) dutyCop = null;
    dutyScanT -= dt;
    if (dutyScanT > 0 || dutyCop || (g.wanted | 0) !== 0 || g.state !== "playing") return;
    dutyScanT = 1.7;
    const cops = CBZ.cityCops; if (!cops.length) return;
    const c = cops[dutyIdx++ % cops.length];   // ONE candidate per tick — bounded
    if (!c || c.dead || !c.ambient || c.gunstop || c.giveUp || c.curTarget || c.npcTarget || c.chaseCar || c.searchT > 0 || c._radioT > 0 || c._duty) return;
    // "MOVE ALONG" IS AN ORDER, NOT A REFLEX. Rousting a doorway or breaking up
    // a street scrap is a CORPORAL's call (COP_LADDER) — a rookie on his first
    // beat walks past. It is also why the streets feel different when the whole
    // NCO layer is dead: nobody is moving anybody on.
    if (!copCan(c, "moveon")) return;
    if (CBZ.body && CBZ.body.busy && CBZ.body.busy(c)) return;
    const issue = findIssueNear(c);
    if (issue) { c._duty = issue; dutyCop = c; }
  }
  // wave the block off: bystanders near the scene get the documented flee/fear
  // fields (peds.js owns the actual movement via cityFleeFrom's vetted heading).
  // fear is capped LOW — shooed, not terrorized (screams only fire at fear≥8).
  function disperse(cop, atX, atZ, kind) {
    const _pNear = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    for (const p of _pNear) {
      if (p.dead || p.vendor || p.companion || p.controlled) continue;
      const dx = p.pos.x - atX, dz = p.pos.z - atZ;
      if (dx * dx + dz * dz > 56) continue;                      // ~7.5m scene radius
      if ((p.npcWanted | 0) >= 1 || p.rampage) continue;         // real offenders are a HUNT
      if (kind === "brawl" && p.rage) p.rage = null;             // the uniform cools a street scrap
      if (p.vagrant) p._shooUntil = copClock + 55;               // rousted — not again this shift
      p.alarmed = Math.max(p.alarmed || 0, 3);
      p.fear = Math.min(6, (p.fear || 0) + 2);
      if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, cop.pos.x, cop.pos.z);
    }
  }

  // ============================================================
  //  GUN STOP — a cop spots an openly-carried firearm on a CLEAN record and
  //  walks up to CHALLENGE you (GTA: drawing on the law spikes heat; brandishing
  //  draws a stop). NO SCREEN UI (owner, 2026-10-09: "random pop-up"). The stop
  //  used to hijack the #interact card as a wide iPad strip with one HOLSTER
  //  button, and that card's name line ("CHIEF") floated on the right edge.
  //  Holstering is what you do with your normal weapon controls (hotbar, gun
  //  cell, wheel); compliance is read off your actual state (openCarry()).
  //  The officer speaks over his own head. The rest is done with the world:
  //  holster (released), walk off (the refusal, see stopWalkOff), stand there
  //  armed and let him lose patience, or shoot him.
  // ============================================================
  const STOP = { cop: null, case: null, susp: 0, asked: 0 };

  function stopActive() { return !!(STOP.cop && !STOP.cop.dead); }

  // THE CLOCK IS THE BRAIN'S. The stop is a CBZ.brain.authority case in
  // gun-stop mode (comply "disarm", outcome "release"): STOP_LIMIT is its
  // patience, a re-challenge of the same man inside a minute is shorter, and
  // running out of it armed is the brain's escalate — here, the honest charge,
  // brandishing, 1 star. The officer still voices it himself (silent case).
  const STOP_LIMIT = 14;
  const _stopSt = { speed: 0, armed: true, aiming: false, attacking: false, fled: false, seen: true, dist: 0 };
  // THE GUN STOP IS THE COP RUNG OF THE DEMAND LADDER (CBZ.brain.demand
  // "cop" = brain.authority): demand -> warn -> show, then the call-in. The
  // words ask the voice book first (systems/voice.js, feature-detected).
  const STOP_WARN = [
    { t: 5, step: "warn", line: "Put the gun down! Now!" },
    { t: 9.5, step: "show", line: "Last warning! Put the gun down!" },
  ];
  function ladderLine(c, step, fallback) {
    const VO = CBZ.voice;
    if (VO && typeof VO.line === "function") {
      let s = null;
      try { s = VO.line(c, step, { ladder: { kind: "cop", step: step, armed: true, targetArmed: true }, target: CBZ.city && CBZ.city.playerActor }); } catch (e) { s = null; }
      if (s) return s;
    }
    return fallback;
  }
  function beginStop(cop) {
    STOP.cop = cop; STOP.asked = 1; STOP.warnI = 0; STOP.case = null;
    if (cop._law && cop._law.suspect) LAW.release(cop);     // one case per officer: the stop is it
    const BA = CBZ.brain && CBZ.brain.authority;
    if (BA) {
      // hold: this file walks him in (stepTo / holdFace below); the brain only
      // keeps the clock and decides. complyHold 0: the holster IS compliance.
      try {
        STOP.case = BA.begin(cop, CBZ.city.playerActor, "open carry", {
          comply: "disarm", outcome: "release", rechallenge: true, patience: STOP_LIMIT,
          hold: true, silent: true, skipWarn: true, warnRange: 16, complyHold: 0, roe: "nonlethal",
        });
      } catch (e) { STOP.case = null; }
      STOP.caseN = STOP.case ? STOP.case.n : 0;       // the record is the officer's and reused: n says it is still OURS
    }
    // THE OFFICER REMEMBERS. The REFUSE row's real weight was that it could be
    // pressed twice and the third one got you arrested. With refusal moved onto
    // walking away, that repetition lives ACROSS stops instead of inside one:
    // every walk-off you owe this officer seeds the next stop's suspicion, so
    // the second contact opens already impatient and the third gets called in
    // (see stopWalkOff for the arithmetic — it is the old row's, unchanged).
    // The ladder the player HEARS from him (the opening line below): first
    // contact asks, the second is "you again", the third tells you walking
    // off gets it called in, and walking off then does exactly that. Capped below 3 so re-contact alone can never
    // open a stop that is already over; only the refusal itself crosses.
    STOP.susp = Math.min(2.4, (cop._stopRefused || 0) * 1.25);
    cop.state = "gunstop"; cop.gunstop = true; cop.npcTarget = null; cop.curTarget = null;
    cop.searchT = 0; cop.giveUp = false; cop.arrestT = 0;
    cop._duty = null;            // the open carry outranks a move-along
    drawGun(cop, "order");       // challenge stance: gun OUT but lowered (_gunLowered)
    copSay(cop, ladderLine(cop, "demand", STOP.susp >= 2.2 ? "You again? This is your last warning."
      : STOP.susp >= 1.2 ? "You again? Put that away."
      : "Hey! Put the gun away!"), 2.4);
    if (CBZ.sfx) CBZ.sfx("whoosh");
  }
  function endStop(calm) {
    const c = STOP.cop;
    if (c) {
      c.gunstop = false; c._gunLowered = false;   // free the gun rig for normal hunt/patrol logic
      if (c.state === "gunstop") c.state = "patrol";
      c.arrestT = 0; c.retarget = calm ? 2.5 : 0;
      const BA = CBZ.brain && CBZ.brain.authority;
      if (BA && STOP.case && BA.caseOf(c) === STOP.case && STOP.case.n === STOP.caseN) BA.cancel(c);
    }
    STOP.cop = null; STOP.case = null; STOP.susp = 0; STOP.asked = 0;
  }
  // COMPLIANCE IS YOUR STATE: the gun went away by your own controls.
  function stopComplied() {
    const c = STOP.cop;
    if (c) { c._stopRefused = 0; c._gunLowered = true; copSay(c, ladderLine(c, "comply", "Okay, good. Keep it put away."), 2.2); }
    endStop(true);
  }

  // REFUSING IS WALKING AWAY. The REFUSE row is gone, but the refusal it stood
  // for was never a cosmetic close button — the officer remembered it and a
  // hard enough one became a real armed arrest. Those exact teeth now hang off
  // the ACT: break contact (d > 16) with the gun still out and this runs, with
  // the same ratchet and the same >= 3 threshold the row used. The strikes
  // count on the OFFICER (`_stopRefused`, seeded back into STOP.susp by
  // beginStop), so the ladder is walk off → he shouts → walk off → he shouts
  // harder → walk off → HANDS. Standing there instead is a different ending:
  // the brain case running out of patience already has him force it. Before this, walking off was
  // FREE, which is the other half of why the row existed at all.
  function stopWalkOff() {
    const c = STOP.cop;
    if (!c || CBZ.CONFIG.CITY_GUNSTOP_WALKOFF_REFUSES === false) { endStop(true); return; }
    c._stopRefused = (c._stopRefused || 0) + 1;      // he will open harder next time
    STOP.susp += STOP.susp >= 1.2 ? 1.25 : 1.05;
    if (STOP.susp >= 3) {
      copSay(c, "I said hands up! Now!", 1.8);
      if (CBZ.cityCrime) CBZ.cityCrime(45, { instant: true, law: true, x: c.pos.x, z: c.pos.z, type: "armed-refusal" });
      c.curTarget = CBZ.city.playerActor; c.sees = true; c.retarget = 1.5;
      endStop(false);
      return;
    }
    copSay(c, "I know what you look like now. Get out of here.", 1.7);
    endStop(true);
  }

  CBZ.cityStowedWeapon = function () { return g.cityStowedWeapon || null; };
  // re-draw a stowed loadout. Nothing stows any more (the gun-stop button that
  // did is gone); this only hands back a snapshot carried by an older save.
  CBZ.cityRedrawWeapon = function () {
    const snap = g._copStow;
    if (!snap && !g.cityStowedWeapon) return false;
    if (snap) {
      if (CBZ.weaponInventory && snap.inv) { CBZ.weaponInventory.length = 0; for (const id of snap.inv) CBZ.weaponInventory.push(id); }
      CBZ.currentWeaponId = snap.cur || CBZ.currentWeaponId;
      if (CBZ.onWeaponInventoryChanged && CBZ.currentWeaponId) CBZ.onWeaponInventoryChanged(CBZ.currentWeaponId, false);
    }
    g.cityStowedWeapon = null; g._copStow = null;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    // (no "Weapon out." note — the gun filling your hands says it)
    return true;
  };

  // pick a cop to run the stop, drive the approach, and bail on the right cues.
  // Only ONE stop runs at a time; an ambient beat cop nearest you is chosen.
  function updateGunStop(dt) {
    if (copGraceT > 0) copGraceT = Math.max(0, copGraceT - dt);
    // the stow is only "live" while the gun is actually away. If anything re-arms
    // you (buy/loot a gun → unlockWeapon refills weaponInventory), drop the stale stow snapshot so it reads
    // as open carry again — otherwise a fresh draw would never get stopped.
    if ((g.cityStowedWeapon || g._copStow) && CBZ.weaponInventory && CBZ.weaponInventory.length) { g.cityStowedWeapon = null; g._copStow = null; }
    // SAFETY: never carry a stow across a death/bust (the next life would start
    // unarmed with a stale snapshot). Hand the loadout back so the run resets clean.
    if (g._copStow && (CBZ.player.dead || g.busted)) CBZ.cityRedrawWeapon();

    if (stopActive()) {
      const c = STOP.cop, P = CBZ.player;
      // the stop dies if you are the sitting President, get wanted some OTHER way, holster, drive off, die, or
      // simply walk away far enough that he gives up the contact.
      const dx = c.pos.x - P.pos.x, dz = c.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if ((CBZ.isSittingPresident && CBZ.isSittingPresident()) || (g.wanted | 0) >= 1 || P.driving || P.dead || c.dead) { endStop((g.wanted | 0) >= 1 ? false : true); return; }
      // THE BRAIN'S LADDER: holstered = released; patience out while still
      // armed = escalate, which in a gun-stop is the brandishing call-in.
      // Distance is capped for it: breaking contact is this file's refusal
      // (stopWalkOff at 16 m), not the brain's lost-contact.
      const BA = CBZ.brain && CBZ.brain.authority;
      const K = STOP.case && BA && BA.caseOf(c) === STOP.case && STOP.case.n === STOP.caseN ? STOP.case : null;
      if (K) {
        _stopSt.armed = openCarry(); _stopSt.dist = Math.min(d, 14);
        const r = BA.step(c, dt, _stopSt);
        if (K.outcome === "released") { if (openCarry()) endStop(true); else stopComplied(); return; }
        if (r && (r.phase === "escalate" || r.phase === "force" || r.phase === "lethal")) {
          copSay(c, "He's armed and he's not listening! Send backup!", 2.0);
          if (CBZ.cityCrime) CBZ.cityCrime(40, { instant: true, law: true, x: c.pos.x, z: c.pos.z, type: "brandishing" });
          c.curTarget = CBZ.city.playerActor; c.sees = true; endStop(false);
          return;
        }
      } else if (!openCarry()) { stopComplied(); return; }
      else if (STOP.case) { endStop(true); return; }   // the case ended some other way (he went down, got pulled off it)
      // BREAKING CONTACT IS THE REFUSAL — the only one the card offers now.
      // It lands after the checks above on purpose: holstering, dying or
      // getting wanted some other way are their own endings, not a snub.
      if (d > 16) { stopWalkOff(); return; }
      // approach to challenge distance and square up on you (gun lowered, not aimed)
      c._gunLowered = true;                     // muzzle DOWN — he's challenging, not firing
      if (d > 3.0) stepTo(c, -dx, -dz, c.baseSpeed * 0.85, dt, true);
      else holdFace(c, -dx, -dz, dt, true);
      // suspicion creeps up the longer you stand there openly armed and ignore him
      STOP.susp = Math.min(2.6, STOP.susp + dt * 0.10);
      // he SAYS it, louder each time, over his head, on the case's clock
      // (scaled to its patience, so a shorter re-challenge warns sooner)
      const w = STOP_WARN[STOP.warnI | 0];
      if (w && K && K.t >= w.t * (K.patience / STOP_LIMIT)) { STOP.warnI = (STOP.warnI | 0) + 1; copSay(c, ladderLine(c, w.step, w.line), 2.4); }
      return;
    }

    // ---- look for a stop to start ----
    if (g.state !== "playing") return;
    if (CBZ.isSittingPresident && CBZ.isSittingPresident()) return;   // police do not gun-stop the sitting President
    const P = CBZ.player;
    if (!openCarry() || (g.wanted | 0) >= 1 || P.driving || P.dead || g.busted) return;
    if (CBZ.cityThief && CBZ.cityThief.holding && CBZ.cityThief.holding()) return;      // (his gun is on the man they are looking for: they come for that one)
    if (g.cityMenuOpen) return;
    if (copGraceT > 0 || (g.invuln || 0) > 0) return;   // fresh off a respawn / release
    gunStopScanT -= dt;
    if (gunStopScanT > 0) return;
    gunStopScanT = 0.5;
    // THE UNIFORM READS (outfits.js): a "cop" carrying iron is just a cop —
    // beat officers don't gun-stop their own. Up close one may still clock the
    // face under the cap; that is outfits.js's close look, not this scan.
    const trusted = !!(CBZ.cityOutfitCopTrust && CBZ.cityOutfitCopTrust());
    // nearest free ambient beat cop who can SEE the gun and isn't busy/hunting
    let best = null, bd = 13;
    for (const c of CBZ.cityCops) {
      if (c.dead || c.gunstop || c.swat || c.giveUp || c.npcTarget) continue;
      if (c._office != null && CBZ.frontier && CBZ.frontier.beat) continue;      // (a town's own men: frontier/beat.js)
      if (c._radioT > 0 || c._duty) continue;   // mid-call / working a scene — not free for a stop
      if (c.curTarget && c.curTarget !== CBZ.city.playerActor) continue;
      if (CBZ.body && CBZ.body.busy && CBZ.body.busy(c)) continue;
      const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z);
      if (d > bd) continue;
      if (!LAW.sight(c, CBZ.city.playerActor, 13, false)) continue;   // he has to be LOOKING, and no wall between
      if (trusted) continue;                    // waved past: one of ours
      bd = d; best = c;
    }
    if (best) beginStop(best);
  }
  let gunStopScanT = 0;

  // PIT chasers are real traffic cars borrowed from vehicles.js (only flagged
  // here). The chopper is a cheap mesh w/ a sweeping spotlight. ROADBLOCK
  // cruisers are the force's OWN pooled units — see the ROADBLOCK section.
  let chopper = null, pitCD = 0;
  // seconds before a DESTROYED airframe is replaced on the precinct pad — a
  // shot-down Air-1 must not pop back into existence the same frame (the
  // dispatch-hold beat then stacks on top for the actual relaunch).
  let chopperRebuildT = 0;

  // (one shape for every officer's record, as for people: entities/character.js Rig says why)
  function Cop() {
    this.char = this.group = this.pos = this.name = this.kind = this.swat = this.sniper = this.ambient = this.hp = this.dead = this.deadT =
    this.baseSpeed = this.speed = this.state = this.sees = this.shootCD = this.arrestT = this.slice = this.tag = this.isPlayer = this.npcTarget =
    this.patrolGoal = this.retarget = this.armed = this.weapon = this._bnF = this._bnX = this._bnZ = this._castFit = this._fallV = this._fitSeed =
    this._mv = this._roleSeedX = this._roleSeedZ = this.job = this.ko = this._armor = this._beatT = this._beltGun = this._blindToPlayer =
    this._calmT = this._dispatchOrigin = this._dispatched = this._dropPending = this._exitPt = this._force = this._lead = this._losCD =
    this._losClear = this._mate = this._morgueKeep = this._morgueSeen = this._pairT = this._pauseT = this._post = this._reacqCD = this._stT =
    this._stagDt = this._steerX = this._steerZ = this._swatDriver = this._swatPassenger = this._sweepGoal = this._watch = this._weaponPropId =
    this.chaseCar = this.controlled = this.copRank = this.curTarget = this.inCar = this.npcSearch = this.searchGoal = this.searchT = this._awBank =
    this._bcAt = this._bcCon = this._bcConT = this._bcDown = this._bcFresh = this._bcGoing = this._bcMass = this._bcSess = this._bcSkip = this._bcT =
    this._bcVx = this._bcVz = this._bcWith = this._bcX = this._bcX0 = this._bcZ = this._bcZ0 = this._bf = this._contactGrudge = this._contactIndex =
    this._deathSeed = this._downBy = this._downT = this._fallSeen = this._gd = this._lastContact = this._phys = this._vb = this._weaponProp =
    this._sheet = this._file = this._fileAt = this._lead2 = this._drill = this._drillAt = this._outN = this._armorKit = this._armorKitMap = this._armorMax = this._armorMeshes = this._sweepAt = this._bnTp = this._rankShown = this._mass =
    this._checkpoint = this._aimElevCur = this._office = this._carHitUntil = this._morgueDeathAt = this._fell = this._morgueInScene = this._morgueD2 =
    this._askT = this._vipDetail = this._approachT = this._arrT = this._beat = this._bnHitF = this._bnNx = this._bnNz = this._castNight =
    this._combatFace = this._deathPush = this._dripKey = this._dtBank = this._faceHold = this._faceYaw = this._feetT = this._feetX = this._feetY =
    this._feetZ = this._firedAt = this._firedT = this._fleeTill = this._gangFearT = this._gi = this._groupT = this._handLod = this._heldT =
    this._hidT = this._home = this._in = this._inCorpseList = this._iqAimOn = this._iqAimT = this._iqBear = this._iqBrainF = this._iqBurst =
    this._iqCov = this._iqCovT = this._iqCovering = this._iqFiredT = this._iqHold = this._iqHpLast = this._iqKey = this._iqLaneT = this._iqM =
    this._iqP = this._iqPA = this._iqPT = this._iqPlant = this._iqPos = this._iqPosDry = this._iqPosF = this._iqPosTickF = this._iqReact =
    this._iqRepoT = this._iqSupp = this._iqTgt = this._iqTickF = this._iqW = this._leanAt = this._leanNext = this._longHair = this._memT =
    this._microT = this._named = this._nav = this._noGrabT = this._notedT = this._on = this._pedLand = this._prevSteerX = this._prevSteerZ =
    this._probeT = this._refugeT = this._revT = this._rigSeed = this._role = this._screamT = this._seenT = this._sfCD = this._shadowOn =
    this._snapAt = this._spawnHidden = this._stage = this._stormer = this._stuck = this._swap = this._thinkBank = this._thinkDue = this._tick =
    this._traversal = this._traverseProbeT = this._traverseStyle = this._traverseSurface = this._vt = this._windup = this._squareUp = this._squareUpT = this._work =
    this._wornOutfit = this.affluent = this.ageYears = this.aggr = this.alarmed = this.ammo = this.approach = this.archetype = this.attackCD =
    this.band = this.behavior = this.bodies = this.bounty = this.bountyTag = this.callT = this.cash = this.chatT = this.child = this.deadLoot =
    this.drugUser = this.enterT = this.erratic = this.faction = this.family = this.fear = this.finalGoal = this.gang = this.gender = this.guard =
    this.isFamily = this.loot = this.looted = this.maxHp = this.mem = this.milRank = this.npcHeat = this.npcWanted = this.offenseT = this.outfit =
    this.partner = this.path = this.pause = this.phoneSprite = this.poseAimBack = this.protectGang = this.protectedBy = this.rage = this.reactCD =
    this.reactivity = this.reportState = this.reportT = this.reportTarget = this.robbed = this.skin = this.snitch = this.surrender = this.target =
    this.tweakT = this.valuables = this.vendor = this.vy = this.wealth = this.witnessSev = this._armorLoot = this._armorTaken = this._call =
    this._callAt = this._callBest = this._callStuck = this._callTry = this._callWay = this._clothesTaken = this._cornerT = this._coverT =
    this._crewIn = this._cside = this._deathDropped = this._gunDrop = this._duty = this._exitingCar = this._eyeT = this._firedUponT = this._gunHidden =
    this._gunLowered = this._holdFireT = this._hootT = this._inUnitSeat = this._iqSlot = this._lawMv = this._leaveT = this._lockSeek = this._lostYou =
    this._morgueClaimed = this._occCar = this._occSeat = this._patrolCar = this._postWas = this._pursuit = this._radioT = this._rbBar =
    this._rbForce = this._rbLeave = this._returned = this._roadblock = this._routeDrive = this._seizing = this._smoking = this._standByAt =
    this._standByT = this._stopRefused = this._thread = this._unitCar = this._watchLost = this.abandoned = this.collected = this.culled = this.fallT =
    this.giveUp = this.gunstop = this.lostT = this.needsPickup = this.seated = this.v = this.vx = this.vz = this._aimIntentT = this._bcCap =
    this._bcStepAt = this._bcTight = this._bumpCount = this._grNear = this._markTill = this._markYaw = this._mcond = this._offMarkAt =
    this._offMarkLast = this._pivotAt = this._pk = this._preAim = this.chin = this.moveOrder = this._challenged = this._flank = this._airPilot =
    this._airPilotPrev = this._airCrewPrevJob = this._seatHold = this._npcAttached = this._parked = this._seatSlumped = this._raid = this._raidBack =
    this._doorCD = this._doorGoal = this.lkx = this.lkz = this._aimTgt = this._aimTgtT = this._lawShotT = this._flankT = this._flankSide =
    this._blobSlot = this._vLad =
    this._blastSeq = this._cbRec = this._agRec =
    this._made = this._law = this._tagName = this._brain = this._lawReg = this._camD2 = this._bcS = this._lawOrigin = this._bcK = this._gunJ =
    this._taught = this._mobShield = this._mobLod = this.staffPost = this._mob = this._mobAgent = this._rankWord = this._bcSaw = this._presPublic =
    this._isCop = this._iOnly = this.nameKnown = this._protRole = this._iopts = this._turning = this._atBack = this._stormN = this._quietT =
    this._hipJ = this._powerOf = this._powerCop = this._hang = undefined;
  }
  Cop.prototype = Object.prototype;
  function copRecord(o) { const c = new Cop(); for (const k in o) c[k] = o[k]; return c; }
  /* WHO SERVES (entities/heritage.js somebody). One skin and one hair were typed in here, and the whole force was one man. */
  let served = 0;
  const recruit = (swat) => CBZ.somebody ? CBZ.somebody("officer|" + (CBZ.WORLD_SEED | 0) + "|" + served++, { fem: swat ? 4 : 22, age: swat ? [24, 44] : [22, 57], duty: true }) : { skin: 0xba8b6f, hair: 0x2a2018 };
  // SWAT silhouette (city-swat-redesign): dark-OLIVE carrier over graphite
  // fatigues — distinct from police navy at a glance, and consistent with
  // clothes.js PAINT.swat + the outfits.js catalog (the redress sweep paints
  // the same two-tone over these flat colors within a beat).
  function lookOf(swat, who) {
    return Object.assign(swat && swatRedesign() ? {
      legs: 0x2e332b, torso: 0x3a4034, collar: 0x22261f, arms: 0x33382e, shoes: 0x101216,
    } : {
      legs: swat ? 0x23262c : 0x1b2a44, torso: swat ? 0x2b2f36 : 0x24407a,
      collar: swat ? 0x14161a : 0x16264a, arms: swat ? 0x2b2f36 : 0x24407a, shoes: 0x101216,
    }, who);
  }
  /* THE NEXT MAN IS READY BEFORE HE IS CALLED FOR. An officer was cast, cut, dressed and armoured in the one step he was sent for, 170
     to 330 ms on a phone, and he is sent for when things go wrong. Now the next one, and once they look for you in earnest the next of
     the tactical unit too, is made a piece at a time while nothing happens, whole and in uniform, and stands on the bench. Whoever can
     wait for him (a post to be filled, a detail) asks ready(); whoever cannot takes who is there, or has one made whole as ever. */
  const BENCH = [null, null], MUSTER = [null, null]; let musterBad = 0;
  function* muster(swat) {
    const who = recruit(swat), look = lookOf(swat, who); let ch = null;
    for (let i = 0; i < 60 && !ch; i++) {
      const q = CBZ.characterTry(look);
      if (typeof q !== "function") { ch = q; break; }
      yield; if (q.steps) yield* q.steps(); else q(); yield;
    }
    if (!ch) ch = makeCharacter(look);
    yield;
    const seed = Math.imul(served, 2654435761) | 0, man = { char: ch, group: ch.group, kind: "cop", swat: !!swat, gender: who.build || "m", _fitSeed: seed };
    const fit = CBZ.cityFitNow ? CBZ.cityFitNow(man) : null;
    if (fit && fit.colors && CBZ.cityDressSteps) { yield* CBZ.cityDressSteps(ch, fit.colors, fit); yield; }
    if (CBZ.cityArmorSteps) yield* CBZ.cityArmorSteps(ch, swat ? ["swatVest", "helmet"] : ["softVest"]);
    return { who, look, ch, seed, fit: fit && fit.id };
  }
  function ready(swat) {
    const k = swat ? 1 : 0;
    if (BENCH[k] || !CBZ.inPieces || !CBZ.characterTry || CBZ.cardUp || g.state !== "playing" || musterBad > 2) return true;
    if (!MUSTER[k]) MUSTER[k] = CBZ.inPieces((function* () { musterBad++; try { BENCH[k] = yield* muster(swat); musterBad = 0; } finally { MUSTER[k] = null; } })(), { name: "the next officer", near: true });
    return false;
  }
  function makeCop(x, z, swat, ambient) {
    const next = BENCH[swat ? 1 : 0]; BENCH[swat ? 1 : 0] = null;
    const who = next ? next.who : recruit(swat), look = next ? next.look : lookOf(swat, who), ch = next ? next.ch : makeCharacter(look);
    ch.group.position.set(x, 0, z);
    // Uniforms identify officers. The dossier carries exact identity/level;
    // there is never a world-space board hovering over a person's head.
    const tag = null;
    const isSwatSniper = !!(swat && CBZ.cityPlayerHostage && CBZ.cityPlayerHostage() &&
      !(CBZ.cityCops || []).some((x) => x && !x.dead && x.sniper));
    const cop = copRecord({
      char: ch, group: ch.group, pos: ch.group.position, name: isSwatSniper ? "SWAT Sniper" : (swat ? "SWAT" : "Officer"),
      // hp TRIMMED (swat 160→120, cop 110→90): durability now has a VISIBLE
      // cause — the body armor mounted below (armor.js) soaks the first hits —
      // instead of mystery hp. The armor pool + raw hp together restore the old
      // effective toughness, but the WHY is on the ped's chest, lootable on death.
      kind: "cop", swat: !!swat, sniper: isSwatSniper, ambient: !!ambient, hp: swat ? 120 : 90, dead: false, deadT: 0,
      baseSpeed: swat ? 5.2 : 4.6, speed: 0, state: "patrol", sees: false,
      shootCD: 0.6 + rng() * 0.6, arrestT: 0, slice: (rng() * 6) | 0, tag, isPlayer: false,
      npcTarget: null, patrolGoal: null, retarget: 0, armed: true, weapon: isSwatSniper ? "Sniper" : (swat ? "SMG" : "Pistol"),
    });
    cop._made = { look: look, seed: null };          // (the same officer on another player's machine: net/networld.js)
    cop.gender = who.build || "m"; cop.skin = who.skin;
    if (next) { cop._fitSeed = next.seed; cop._castFit = next.fit; }
    // THE STRIPES. One line, off the roster slot — see §THE DEPARTMENT IS AN
    // ORG WITH RUNGS. A SWAT operator gets a rung too (a tactical team has
    // NCOs); his TITLE still reads "SWAT", because that is the louder read on
    // the street and level.js resolves it first.
    // no squad-wide same-frame retarget: each officer's first look is his own
    cop.retarget = LAW.jitter(cop, 1) * 0.6;
    if (ranksOn()) { const rk = rosterRank(); if (rk) cop.copRank = rk; }
    if (next && (!cop.copRank || cop.copRank === "officer")) cop._rankShown = (cop.copRank || "") + "|";      // (in his own uniform already: outfits.js fellOnHardTimes)
    if (CBZ.cityBadgeName) cop.name = CBZ.cityBadgeName(cop);      // "Officer Walsh", for whoever prints the bare name
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(cop);
    // BODY ARMOR (armor.js, feature-detected): SWAT wear a full plate carrier +
    // helmet; a regular beat cop sometimes wears a concealable soft vest. The API
    // mounts the visible 3D meshes on the ped, sets cop._armor (a damage pool) and
    // cop._armorKit (the piece ids) — which become the lootable drop on death.
    // The clothes.js PAINT.swat painted plate-vest stays underneath; this is the
    // real 3D armor layer on top.
    if (CBZ.cityArmorDressPed) {
      if (swat) CBZ.cityArmorDressPed(cop, ["swatVest", "helmet"]);
      else if (rng() < 0.5) CBZ.cityArmorDressPed(cop, ["softVest"]);
    }
    if (swat && !isSwatSniper && !(CBZ.cityCops || []).some((q) => q && q.swat && !q.dead && q._sheet && !q.giveUp && Math.hypot(q.pos.x - x, q.pos.z - z) < 60 && (q._file || 0).length !== FILE)) giveSheet(cop);
    // cops ride blob shadows (city/blobshadows.js) — swept AFTER the weapon
    // sync so the holstered gun mesh leaves the sun shadow pass too.
    ch.group.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
    ready(swat);                                     // (and the next one takes his place)
    if (CBZ.gunSoon) CBZ.gunSoon(cop);
    return cop;
  }

  let spawnSeen = false;      // the last refusal was only that somebody was looking at the spot
  function spawnCop(swat, ambient, boards) {
    spawnSeen = false;
    const A = arenaW(); if (!A) return;
    // FINITE FORCE: dispatch can only field an officer the city still has on its
    // books. When the reserve is exhausted (player wiped the force), no patrol or
    // response unit rolls — the streets stay quiet even at 5★ until the academy
    // slowly graduates replacements (see the replenish tick in maintain()).
    if (forcePool <= 0) return null;
    const P = CBZ.player;
    let x, z, tries = 0;
    // Ambient officers are already out walking their beats.  A NEW response
    // officer, however, must leave the physical precinct and cross the city;
    // never roll a random road point around the suspect.  The outward nudge
    // places the body just beyond the door collider rather than inside City Hall.
    // (on the islands the beat starts there too: every officer of an island
    // town walks out of its station's door)
    let station = (!ambient || onIsles()) && CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
    // IN FRONTIER THE TOWN'S OWN SHERIFF ANSWERS (src/frontier/law.js): out of the office nearest to
    // you, as many as it has. Everybody used to walk there from the one precinct, two kilometres off.
    const local = !ambient && CBZ.frontier && CBZ.frontier.lawStation ? CBZ.frontier.lawStation(P.pos, g.wanted | 0) : null;
    if (local) { if (local.full) return null; station = local; swat = false; }
    if (!ambient && station && g.mode==="city" && g.wanted>0 && CBZ.responseFleet?.exists() &&
        Math.hypot(station.x-P.pos.x, station.z-P.pos.z)>120) return null;
    if (station && station.inside) {
      // a station with a hall: he comes from inside and walks out of the door
      x = station.inside.x + (rng() - 0.5) * 1.0;
      z = station.inside.z + (rng() - 0.5) * 1.0;
    } else if (station) {
      const lot = station.lot || {}, ox = station.x - (lot.cx == null ? station.x : lot.cx), oz = station.z - (lot.cz == null ? station.z : lot.cz);
      const ol = Math.hypot(ox, oz) || 1;
      x = station.x + ox / ol * 1.8 + (rng() - 0.5) * 1.2;
      z = station.z + oz / ol * 1.8 + (rng() - 0.5) * 1.2;
    } else {
      do { const p = A.randomRoadPoint(); x = p.x; z = p.z; tries++; } while (tries < 8 && !ambient && Math.hypot(x - P.pos.x, z - P.pos.z) < 90);
    }
    // NOBODY SEES HIM COME TO BE (config.js npcMintSafe); the caller asks again.
    // `boards`: he goes into the aircraft, hidden, in this same step.
    // (a sheriff's office has picked an unseen door already, from 14 m: asked here at 16 it would never send one)
    if (!boards && !CBZ.cardUp && CBZ.npcMintSafe && !CBZ.npcMintSafe(x, z, local ? 13 : 16)) { spawnSeen = true; return null; }
    const c = makeCop(x, z, swat, ambient);
    if (local) CBZ.frontier.deputize(c, local);
    if (station && station.inside && station.inside.y != null) c.pos.y = station.inside.y;   // on the station's floor
    // OUT OF THE DOOR FIRST. He starts in the hall; walked straight at a beat
    // point down the street he met the front wall and stood there, and every
    // officer the station fielded joined the clump at the desk. The front step
    // is on the door's axis from the hall, so that leg is a clear line.
    if (station && station.inside && station.out) c._exitPt = { x: station.out.x, z: station.out.z, ix: station.inside.x, iz: station.inside.z, t: 0 };
    if (!ambient) { c._dispatched = true; c._dispatchOrigin = station ? { x: station.x, z: station.z, name: "precinct" } : { x, z, name: "remote post" }; }
    c._force = true;            // drawn from the finite roster (vs scripted guards)
    forcePool--;               // one officer moves from reserve → deployed
    // 0★ baseline: a fresh beat cop hits the street with the sidearm ON THE BELT
    // (response units at 1★+ arrive already drawn — the city is hunting someone)
    if (ambient && !swat && (g.wanted | 0) === 0) holsterGun(c);
    A.root.add(c.group);
    CBZ.cityCops.push(c);
    return c;
  }

  // ---- stand the COMMAND WATCH at the precinct door ---------------------
  // Called on maintain's 1.1 s beat; a rung whose body is missing (never
  // posted, or killed) is re-posted, so the department repairs its own chain of
  // command exactly the way the academy replenishes the ranks. Deliberately NOT
  // drawn from `forcePool`: brass is not a response unit, and `_post` already
  // keeps them out of liveCops(), so posting them can never starve a chase.
  function standWatch() {
    if (!commandOn() || g.state !== "playing") return;
    // an island station is a desk sergeant's (world/island_police.js posts
    // him at the counter), not the city's chain of command on the step
    if (onIsles()) return;
    const A = arenaW(); if (!A || !A.root) return;
    const st = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
    if (!st) return;                                   // no precinct, no watch
    // prune bodies the world has reaped
    for (let i = watch.length - 1; i >= 0; i--) {
      const c = watch[i];
      if (!c || c.culled || CBZ.cityCops.indexOf(c) < 0) watch.splice(i, 1);
    }
    const lot = st.lot || {};
    let ox = st.x - (lot.cx == null ? st.x : lot.cx), oz = st.z - (lot.cz == null ? st.z : lot.cz);
    let ol = Math.hypot(ox, oz);
    if (!(ol > 0.01)) { ox = 0; oz = 1; ol = 1; }      // door dead-centre on the lot — face +z
    ox /= ol; oz /= ol;
    const lx = -oz, lz = ox;                           // across the forecourt
    for (let i = 0; i < COMMAND.length; i++) {
      const spec = COMMAND[i];
      if (watchAlive(spec.key)) continue;
      // A VACANCY IS THE POINT. Without this, killing the Chief cost you 1.1
      // seconds — the next maintain beat would post a fresh one and the
      // stand-down order would never actually lapse. A dead commander leaves
      // the chair EMPTY for a real window, and that window is the consequence.
      if (vacancy[spec.key] == null) vacancy[spec.key] = 0;
      if (vacancy[spec.key] > 0) { vacancy[spec.key] -= 1.1; continue; }
      const px = st.x + ox * 3.0 + lx * spec.off;
      const pz = st.z + oz * 3.0 + lz * spec.off;
      // NEVER LET THE PLAYER SEE A SPAWN — config.js's shared padded-screen
      // contract, the same one crowd.js promotion honours. A refused slot is
      // retried on the next beat; an empty patch of forecourt for a second is
      // the correct trade.
      if (CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(px, pz, { minDistance: 24, maxDistance: 1e6 })) continue;
      if (!ready(false)) return;
      const c = makeCop(px, pz, false, false);
      if (!c) continue;
      c.copRank = spec.key;                            // the roster slot does not decide brass
      if (CBZ.cityBadgeName) c.name = CBZ.cityBadgeName(Object.assign(c, { name: "" }));      // the killfeed says who you dropped
      c._watch = true;
      // THE SHARED POST RECORD (city/garrison.js) — see the roadblock site for
      // why. The watch names NO {org, verb}: the brass ARE the authority, and
      // gating the Chief's own post on a rung he holds would tear the chain of
      // command down the instant its first link died. The vacancy below is the
      // consequence; a cascade would be a bug.
      c._post = CBZ.cityPostStand
        ? CBZ.cityPostStand(c, { x: px, z: pz, fx: ox, fz: oz, relaxed: true, kind: "watch", tag: "police:watch:" + spec.key, job: "police officer" })
        : { x: px, z: pz, fx: ox, fz: oz, mount: null, mountT: 0, relaxed: true };
      holsterGun(c);                                   // a watch commander is not gunned up
      A.root.add(c.group);
      CBZ.cityCops.push(c);
      watch.push(c);
      commandPosted = true;              // the department has a command post — arm the gates
      // the standing order only EXISTS once a Chief has actually been appointed
      // — a lieutenant posting first must never make arrestFirst() start
      // answering "no chief, go lethal".
      if (spec.key === "chief") watchStood = true;
    }
  }
  /* ---- THE CAREER: ENLIST ON THE STEP, RISE BY SERVICE, AND THE CHAIR ------
     The watch on the precinct step (the Lieutenant, the Captain, the Chief)
     swears you in: "Enlist" on any of them. You are a patrol officer of the
     department (factions "police"): the uniform, a service pistol, and rank
     that comes with time on the job (factions.js credits seniority every
     second; 240 s a rung) up to Captain. The Chief is APPOINTED, never
     promoted on merit (the ladder's locked rung), and there are two ways to
     the chair:
       · it is empty (the Chief is dead: the vacancy above) and you hold
         Captain: the department appoints you instead of posting a new one;
       · you have served as Captain as long again as it took to make it: the
         Chief retires (walks off the step, CBZ.leave) and hands it to you.
     As Chief the department's officers take your Kill and Detain
     (city/orders.js commandsPolice). Leaving the department, or a record
     (two stars), ends it. ---- */
  const CAREER = { retireAt: null, t: 0 };
  function F_() { return CBZ.factions || null; }
  function copMember() { const F = F_(); try { return !!(F && F.isMember && F.isMember(POLICE_ID)); } catch (e) { return false; } }
  function copRankKey() { const F = F_(); try { return F && F.rank ? F.rank(POLICE_ID) : null; } catch (e) { return null; } }
  function enlist(c) {
    const F = F_();
    if (!F || !F.canJoin || !F.join) return;
    const can = F.canJoin(POLICE_ID);
    if (!can.ok) { copSay(c, can.why || "No.", 2.4); return; }
    if (!F.join(POLICE_ID, "enlisted")) return;
    const deputy = c.kind === "cop" ? c._rankWord === "Deputy" : !!(CBZ.cityLawOffice && c.vendor && (CBZ.cityLawOffice(c.vendor) || {}).rank === "Deputy");
    // A resignation and immediate return cannot refill a duty belt.
    const alreadyIssued = !!g.cityOutfitsOwned?.police;
    try {
      const own = g.cityOutfitsOwned || (g.cityOutfitsOwned = {});
      own.police = true;
      if (deputy) own.sheriff = true;
      if (CBZ.cityWearOutfit) CBZ.cityWearOutfit(deputy ? "sheriff" : "police", { silent: true });
      if (!alreadyIssued && CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (!alreadyIssued && CBZ.cityAddAmmo) CBZ.cityAddAmmo(36);
      const inv = g.cityInv || (g.cityInv = {});
      if (!(inv.Handcuffs > 0)) inv.Handcuffs = 1;          // the duty belt's cuffs
    } catch (e) {}
    copSay(c, deputy ? "You're a deputy now. Congratulations." : "Welcome to the department, officer.", 3);
  }
  // the nearest call on the radio, marked; or nothing doing
  function sendMe(c) {
    const q = dispatchFor(c);
    if (!q) { copSay(c, "It's quiet right now. Keep patrolling.", 2.4); return; }
    const what = q.crash ? "Traffic collision" : q.alarm ? "Alarm" : q.body ? "Body reported" : "Police call";
    if (CAREER.call !== q) { clearDutyCall(); CAREER.call = q; }
    CAREER.route = CBZ.fullMap?.setWaypoint?.(q.x, q.z, what, { exact: true });
    copSay(c, what + ". It's on your map.", 2.6);
  }
  // the same from behind the desk of a law office (city/civic.js)
  CBZ.cityPoliceDesk = { member: copMember, enlist, work: sendMe };
  function appointChief(why) {
    const F = F_();
    if (!F || !F.promote) return false;
    let ok = false;
    try { ok = !!F.promote(POLICE_ID, "chief"); } catch (e) { ok = false; }
    if (ok) {
      // the chair is filled: the standing order is held again (by you)
      vacancy.chief = 1e9;
      watchStood = true;
      CAREER.retireAt = null;
      if (CBZ.news && CBZ.news.push) { try { CBZ.news.push("New Police Chief sworn in", { cat: "SECURITY", sub: why || "", phone: true }); } catch (e) {} }
    }
    return ok;
  }
  // the player's own record of time on the job (factions credits)
  function copServed() {
    const F = F_();
    let m = null;
    try { m = F && F.membership ? F.membership(POLICE_ID) : null; } catch (e) { m = null; }
    return m && m.credits ? +m.credits.served || 0 : 0;
  }
  function careerTick(dt) {
    CAREER.t -= dt;
    if (CAREER.t > 0) return;
    CAREER.t = 1;
    if (!copMember()) { if(CAREER.call) clearDutyCall(); CAREER.retireAt = null; if (vacancy.chief >= 1e8) vacancy.chief = 0; return; }
    const rk = copRankKey();
    if ((g.wanted | 0) >= 2) {
      clearDutyCall();
      F_().expel(POLICE_ID, "You're fired. Turn in your badge.");
      if (rk === "chief") vacancy.chief = 60;
      return;
    }
    serviceCall();
    if (rk !== "captain") return;
    const chief = watchAlive("chief");
    if (!chief) { if (watchStood || commandPosted) appointChief("appointed to the empty chair"); return; }
    // the old man retires once you have served as Captain as long again
    if (CAREER.retireAt == null) CAREER.retireAt = copServed() + 5 * 240;
    if (copServed() >= CAREER.retireAt) {
      copBark(chief, ["It's yours now."]);
      chief._watch = false; chief._watchLost = true;
      const i = watch.indexOf(chief); if (i >= 0) watch.splice(i, 1);
      if (CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(chief, { tag: "chief-retires" }); } catch (e) {} }
      else chief.giveUp = true;
      appointChief("the Chief retires");
    }
  }
  let careerWired = false;
  function wireCareer() {
    const I = CBZ.interactions;
    if (careerWired || !I || !I.register) return;
    careerWired = true;
    // Officers on the precinct step and at the town sheriff's office can
    // swear people in. A patrol can relay the same calls its radio receives.
    const free = c => !!(c && !c.dead && !(c.ko > 0) && !c.restraint && !c.curTarget && !c.npcTarget &&
      !c._marinePolice && !c.swat && F_() && (g.wanted | 0) === 0);
    const station = c => c._watch || c._office != null;
    I.register("ped:cop", { id:"cop-enlist", prio:30, campaignSafe:true, forceYes:true,
      canShow:c=>free(c) && (copMember() || station(c)),
      label:()=>copMember() ? "Ask for work" : "Enlist", onSelect(c) {
        if (!free(c)) return;
        if (copMember()) sendMe(c); else if (station(c)) enlist(c);
      } });
    I.register("ped:cop", { id:"cop-resign", prio:29, campaignSafe:true, forceYes:true,
      canShow:c=>free(c) && station(c) && copMember(), label:"Quit",
      onSelect(c) { if (free(c) && station(c) && copMember()) { clearDutyCall(); F_().leave(POLICE_ID); } } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(35.2, function (dt) {
    if (!econ() || g.state !== "playing") return;
    if (!careerWired) wireCareer();
    careerTick(Math.min(0.1, dt || 0));
  });

  // a commander went down: start the vacancy clock ONCE, and let the city hear
  // it. cityHurtCop already routes the kill through the shared death bus; this
  // only records that the chair is empty.
  function watchLost(c) {
    if (!c || !c._watch || c._watchLost) return;
    c._watchLost = true;
    const key = c.copRank;
    vacancy[key] = (key === "chief") ? 150 : 60;       // seconds without a holder
    if (key === "chief" && CBZ.city && CBZ.city.big) CBZ.city.big("Police chief killed");
    else if (CBZ.cityFeed) CBZ.cityFeed("Officer down: " + (CBZ.cityBadgeName && CBZ.cityBadgeName(c) || c.name || "an officer") + ".", "#ff9e6b");
  }

  // spawn a cop at a specific spot (used by the car-biz police RAID in empire.js)
  CBZ.citySpawnCop = function (x, z, swat) {
    const A = arenaW(); if (!A) return null;
    const c = makeCop(x + (rng() - 0.5) * 5, z + (rng() - 0.5) * 5, !!swat, false);
    A.root.add(c.group); CBZ.cityCops.push(c);
    return c;
  };
  // is there somebody to be had without cutting a man whole in this step? (no: he is being made ready, ask again in a while)
  CBZ.citySpawnCop.ready = ready;

  CBZ.clearCityCops = function () {
    if (STOP.cop) STOP.cop = null;   // tear down any live gun stop first
    for (const c of CBZ.cityCops) {
      CBZ.cityFreeBody(c);
      c.culled = true;      // (who counted on him, somebody's escort, lets him go)
    }
    for (const c of CBZ.cityCops) LAW.discharge(c);
    LAW.reset();
    CBZ.cityCops.length = 0;
    carSuspects.length = 0;
    for (const c of pursuers) if (c && !c.dead && !c.player) { c._pursuit = false; c.ai = true; c.reckless = false; }
    pursuers.length = 0;
    rbReset();    // dispose pooled cruiser/officer rigs (posted cops were in cityCops → already disposed above)
    patrolCarsReset();   // clear patrol-cruiser handles (the cars are disposed by vehicles.js clearCars)
    unitsReset();        // units on a call (the cars are vehicles.js's)
    swatVanReset();      // drop the SWAT-van handle (the van itself is a cityCars record — clearCars owns it)
    if (typeof despawnChopper === "function") despawnChopper();
    pitCD = 0;
    chopperRebuildT = 0;   // full teardown (city rebuild) — never delay the fresh city's bird
    dutyCop = null; dutyScanT = 0; dispatchHoldT = 0; responseDeployT = 0; lastStars = 0; lastWant = 0; barkCD = 0;
    convictHailed = false;   // re-arm the escaped-convict APB for the next run
    // the department's own chain of command resets with the city: badge numbers
    // start at zero again (so the same seed builds the same pyramid) and the
    // command watch is re-posted from scratch on the next maintain beat.
    watch.length = 0; watchStood = false; commandPosted = false; _badge = 0;
    for (const k in vacancy) delete vacancy[k];
  };

  /* ONE OFFICER OFF THE BOARD, not the whole force: an island officer whose
     island is no longer the one in force (world/island_town.js) goes home
     where nobody sees him go. He was never killed, so he goes back on the
     books (the finite force counts the living). */
  CBZ.cityDismissCop = function (c) {
    const cops = CBZ.cityCops;
    const i = cops.indexOf(c);
    if (i < 0) return false;
    if (STOP.cop === c) { STOP.cop = null; STOP.case = null; }
    if (dutyCop === c) dutyCop = null;
    const w = watch.indexOf(c); if (w >= 0) watch.splice(w, 1);
    const r = RB.cops.indexOf(c); if (r >= 0) RB.cops.splice(r, 1);
    cops.splice(i, 1);
    LAW.discharge(c);
    if (c._force && !c.dead) forcePool = Math.min(POLICE_FORCE_MAX(), forcePool + 1);
    c.culled = true;
    CBZ.cityFreeBody(c);
    return true;
  };
  // the islands: the last island's officers stand down out of sight; Air-1
  // (the one unit that can cross the water) follows a chase to the next
  // island, and otherwise goes home with its own
  function isleSweep() {
    if (!onIsles() || !CBZ.islandTownForeign) return;
    const A = arenaW();
    const seenAt = function (p) { return !!(p && CBZ.unseen && !CBZ.unseen({ x: p.x, y: p.y || 0, z: p.z, r: 3 })); };
    const cops = CBZ.cityCops;
    for (let i = cops.length - 1; i >= 0; i--) {
      const c = cops[i];
      if (!c || c._airPilot || c._swatPassenger || c._arrestingPlayer || c._arresting || c._custodyJob) continue;
      if (!CBZ.islandTownForeign(c)) continue;
      if (!seenAt(c.pos)) CBZ.cityDismissCop(c);
    }
    if (chopper && chopper.group && A && A.root && CBZ.islandTownForeign(chopper)) {
      const flying = chopper.phase !== "idle" && chopper.phase !== "down";
      if (flying && (g.wanted | 0) >= 3) {
        A.root.add(chopper.group);
        if (chopper.searchlight) chopper.searchlight.reparent(A.root);
        else if (chopper.pool) A.root.add(chopper.pool);
      } else if (!seenAt(chopper.pos)) { despawnChopper(); chopperRebuildT = 0; }
    }
  }

  /* AN ISLAND DROPPED BEHIND YOU (world/island_town.js islandTownDrop): its
     helicopter goes with it, unless it is up and after you, in which case it
     comes along under whatever is in force (the next island, or the open sea:
     world/archipelago.js toSea). Left under the dropped root, it kept that
     whole island alive (memscope --isles --travel --in-jet). */
  CBZ.cityPoliceChopperLeave = function (root) {
    if (!chopper || !chopper.group || !root) return false;
    let mine = false;
    for (let p = chopper.group.parent; p; p = p.parent) if (p === root) { mine = true; break; }
    if (!mine) return false;
    const flying = chopper.phase !== "idle" && chopper.phase !== "down";
    const A = CBZ.surv && CBZ.surv.arena;
    if (flying && (g.wanted | 0) >= 3 && A && A.root && A.root !== root) {
      A.root.add(chopper.group);
      if (chopper.searchlight) chopper.searchlight.reparent(A.root);
      else if (chopper.pool) A.root.add(chopper.pool);
    } else { despawnChopper(); chopperRebuildT = 0; }
    return true;
  };

  // posted roadblock officers don't count toward the response total: the wall is
  // pressure AHEAD of you, layered ON TOP of the chase — it must never starve it.
  function liveCops() { let n = 0; for (const c of CBZ.cityCops) if (!c.dead && !c._post) n++; return n; }
  function liveAmbient() { let n = 0; for (const c of CBZ.cityCops) if (!c.dead && c.ambient) n++; return n; }
  function liveSwat() { let n = 0; for (const c of CBZ.cityCops) if (!c.dead && c.swat) n++; return n; }

  // ---- POLICE HELICOPTER (3+ stars): a maverick that orbits your last-known and
  //      paints you with a searchlight, keeping cops fed your position. Dispatch
  //      now takes a real spin-up beat + a pushed-out launch distance (config:
  //      POLICE_HELI_SLOW_RESPONSE) before it ever reaches "orbit". -------------
  function makeChopper() {
    const A = arenaW(); if (!A) return null;
    // THE AIRFRAME is city/airframes.js's light twin in the police fit:
    // white over near-black (the cruisers' palette), belly searchlight, chin
    // camera ball, loudspeaker, real window holes you see the crew through.
    const grp = CBZ.airframes.build("heli", { variant: "police", livery: { body: 0xe9edf2, belly: 0x161a24, accent: 0x161a24 } });
    const rig = CBZ.airframes.rig(grp);
    const rotor = rig.rotors[0];
    // the roof light bar flips red/blue like the cruiser bar
    const beadG = new THREE.BoxGeometry(0.16, 0.12, 0.16);
    const flashR = new THREE.Mesh(beadG, new THREE.MeshBasicMaterial({ color: 0xff2d3e })); flashR.position.set(0.16, 1.0, -2.3); grp.add(flashR);
    const flashB = new THREE.Mesh(beadG, new THREE.MeshBasicMaterial({ color: 0x2d6bff })); flashB.position.set(-0.16, 1.0, -2.3); grp.add(flashB);
    // updateChopper spins only `rotor`; one per-render hook on the always-drawn
    // hull gears the second bar, the tail rotor, the blur disc, the airframe's
    // nav/strobe/beacon lights and the flashers to it.
    let body = null;
    grp.traverse(function (o) { if (!body && o.isMesh && o.userData.lod === "all" && o.userData.mk === "paint") body = o; });
    let lastT = null;
    const AFS = { rotor: false, power: 1, lights: "on", running: true };
    body.onBeforeRender = function () {
      const now = CBZ.now || 0, dt = lastT == null ? 0 : Math.max(0, Math.min(0.1, now - lastT)); lastT = now;
      const r = rotor.rotation.y;
      if (rig.rotors[1]) rig.rotors[1].rotation.y = r + Math.PI / 2;
      for (let i = 0; i < rig.trotors.length; i++) rig.trotors[i].rotation.x = r * 5.6 + i * Math.PI / 2;
      if (rig.disc) rig.disc.material.opacity = 0.26;
      CBZ.airframes.animate(grp, AFS, dt);
      const on = ((((CBZ.now || 0) * 3) | 0) % 2) === 0;
      flashR.visible = on; flashB.visible = !on;
    };
    // World-space volumetric searchlight anchored to Air-1's belly gimbal
    // (0, -0.94, 0.10) — aims directly at the raycasted ground/wall/roof hit
    // point instead of hanging straight down under the tilted hull.
    let searchlight = null, cone = null, pool = null;
    if (CBZ.heliSearchlight && CBZ.heliSearchlight.create) {
      searchlight = CBZ.heliSearchlight.create(A.root, {
        coreColor: 0xf9fcff, haloColor: 0xc8dfff, poolColor: 0xecf4ff, glareColor: 0xf4f9ff, lightColor: 0xe6f0ff,
      });
      cone = searchlight.cone;
      pool = searchlight.pool;
    } else {
      cone = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 4.5, 1, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xecf4ff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
      A.root.add(cone);
      pool = new THREE.Mesh(new THREE.CircleGeometry(5, 22),
        new THREE.MeshBasicMaterial({ color: 0xecf4ff, transparent: true, opacity: 0.16, depthWrite: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.y = 0.07;
      cone.visible = false; pool.visible = false;
      A.root.add(pool);
    }
    A.root.add(grp);
    // NO floating "AIR-1" billboard over the police chopper — a role label on an
    // aircraft breaks the fourth wall (same rule as the cop/vehicle labels). The
    // searchlight + rotor already read it as a police helicopter.
    const tag = null;
    const P = CBZ.player;
    const station = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
    const lot = station && station.lot;
    const building = lot && lot.building;
    const homeX = lot && lot.cx != null ? lot.cx : (station ? station.x : ((A.minX + A.maxX) * 0.5));
    const homeZ = lot && lot.cz != null ? lot.cz : (station ? station.z : A.minZ + 20);
    const homeY = Math.max(1.2, ((building && +building.h) || groundYForChopper(homeX, homeZ)) + 1.15);
    let fx = 0, fz = -1;
    if (station && lot) {
      fx = station.x - (lot.cx == null ? homeX : lot.cx); fz = station.z - (lot.cz == null ? homeZ : lot.cz);
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    }
    const cruiseY = chopperCruiseY(homeX, homeZ, homeY);
    grp.position.set(homeX, homeY, homeZ);
    grp.rotation.y = Math.atan2(fx, fz);
    // A visible rooftop landing mark makes the aircraft's home legible even
    // when it is airborne.  It is presentation only; the building roof remains
    // the real physical support/collider.
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xe8eef5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(homeX, homeY - 1.1 + 0.025, homeZ); A.root.add(pad);
    const px = P && P.pos ? P.pos.x : homeX, pz = P && P.pos ? P.pos.z : homeZ;
    return {
      group: grp, body, rotor, cone, pool, searchlight, tag, pad,
      pos: grp.position, target: new THREE.Vector3(px, cruiseY, pz),
      heading: Math.atan2(fx, fz), orbit: rng() * 6.28, shootCD: 1.2, leaveT: 0, spotR: 5,
      phase: "idle", cruiseY: cruiseY, homeX, homeY, homeZ, launchT: 0, pilot: null,
      exitX: homeX, exitZ: homeZ,
      dispatchT: 0, launchCeilY: null,   // POLICE_HELI_SLOW_RESPONSE: dispatch-hold timer + pushed-out launch ceiling
      // POLICE_AIR_DAMAGE model: a LIGHT police bird, not the armoured 140hp
      // military gunship — hp sits under the detonation fan-out's 90-point
      // splash so one clean rocket/homing hit downs it; only glancing blasts
      // leave it wounded (streaming the damage-tier smoke). `downed` flips the
      // record into the ballistic fall arc and out of every dispatch phase.
      hp: 85, maxHp: 85, downed: false, vy: 0, yawRate: 0, spinT: 0, smokeCD: 0, hurtSmokeCD: 0,
      crew: [],   // [{actor, job, seated}] — pilot / TFO / (4★) door gunner
    };
  }

  // ============================================================
  //  AIR-1 IS A CREW, NOT A DRIVER (owner: "helicopters should have more than
  //  one officer in them"). A US police helicopter is flown by a PILOT and a
  //  TACTICAL FLIGHT OFFICER — the TFO runs the searchlight and the optics and
  //  is the one who actually spots you; a gunned-up ship adds a door gunner.
  //  Before this, Air-1 carried exactly one officer whose rig was hidden
  //  (group.visible=false) and parked at the home pad, so the aircraft you
  //  looked at was empty.
  //
  //  No bespoke occupant system: the seats are npclife ANCHORS and the bodies
  //  go in via CBZ.npcLife.attach — the same call the airliner cabin uses — so
  //  syncAttached() holds each body in its seat every frame, the V2 chair pose
  //  solves feet-on-the-deck from the declared cushion, fpsmode's
  //  CHAR_SEATED_HITTABLE path makes them shootable through the canopy, and
  //  aim_dossier's Lv.N pill reads the truthful `job` string with no HUD edit.
  //  Each seat has a CONSEQUENCE: no pilot and the ship falls; no TFO and the
  //  searchlight stops tracking; no gunner and the potshots stop.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.POLICE_HELI_CREW == null) CBZ.CONFIG.POLICE_HELI_CREW = true;
  function heliCrewOn() { return !CBZ.CONFIG || CBZ.CONFIG.POLICE_HELI_CREW !== false; }
  // Seat anchors in metres, aircraft-local, +Z is the nose — the airframe's
  // own crew seats (city/airframes.js heli: cabin floor 0.50 below the origin,
  // cushion 0.42 above it). The pilot flies from the right-hand seat, the TFO
  // sits left with the optics, the gunner on the cabin bench by the sliding
  // door (port), facing out of it. Their heads sit inside the real glazing.
  const CHOP_SEATS = [
    { job: "Pilot",                    x: -0.42, y: -0.08, z: 1.55, yaw: 0,           cushionH: 0.42, floorBelow: 0.42 },
    { job: "Tactical Flight Officer",  x:  0.42, y: -0.08, z: 1.55, yaw: 0,           cushionH: 0.42, floorBelow: 0.42 },
    { job: "Door Gunner",              x:  0.50, y: -0.08, z: -0.75, yaw: Math.PI / 2, cushionH: 0.42, floorBelow: 0.42 },
  ];
  function chopCrewNode() {
    if (!chopper || !chopper.group) return null;
    const grp = chopper.group;
    if (grp.userData._crewNode && grp.userData._crewNode.parent === grp) return grp.userData._crewNode;
    const n = new THREE.Group();
    const s = (grp.scale && grp.scale.x) || 1;
    n.scale.setScalar(s > 0.001 ? 1 / s : 1);     // author in metres whatever the hull scale
    n.name = "crew";
    n.userData.dynamic = true;                    // live rigs live here — never batch/freeze it
    grp.add(n);
    grp.userData._crewNode = n;
    return n;
  }
  function pickBeatOfficer() {
    let pick = null, bd = Infinity;
    for (const c of CBZ.cityCops) {
      if (!c || c.dead || c.swat || c._post || c._airPilot || c.gunstop || (CBZ.body && CBZ.body.busy && CBZ.body.busy(c))) continue;
      // he is lifted off the street to the pad: only a man nobody is watching
      // (systems/leave.js's rule), never one blinking out on your screen
      if (CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen(c.pos)) continue;
      const d = Math.hypot(c.pos.x - chopper.homeX, c.pos.z - chopper.homeZ);
      if (d < bd) { bd = d; pick = c; }
    }
    // If every beat officer is occupied, dispatch one real roster officer from
    // the same precinct and seat that person — still no anonymous vehicle AI.
    if (!pick && forcePool > 0) pick = spawnCop(false, false, true);
    return pick;
  }
  function seatChopCrew() {
    if (!chopper || !heliCrewOn() || !CBZ.npcLife || !CBZ.npcLife.attach) return;
    const node = chopCrewNode(); if (!node) return;
    for (let i = 0; i < chopper.crew.length; i++) {
      const c = chopper.crew[i], s = CHOP_SEATS[i] || CHOP_SEATS[0];
      if (!c || !c.actor || c.actor.dead || c.seated) continue;
      c.actor.group.visible = true;
      // RE-ARM THE HOLD. cityUnseat drops `_seatHold` to false to get a body
      // OUT of a chair (syncAttached re-asserts the transform otherwise, so
      // that is the only way out); a body seated again later must have it back
      // or nothing defends its facing — the exact bug the seat hold exists for.
      c.actor._seatHold = true;
      const ok = CBZ.npcLife.attach(c.actor, node, {
        x: s.x, y: s.y, z: s.z, yaw: s.yaw, pose: "sit", state: "sit",
        cushionH: s.cushionH, floorBelow: s.floorBelow,
      });
      if (ok) c.seated = true;
    }
  }
  function assignChopperPilot() {
    if (!chopper) return;
    chopper.crew = chopper.crew || [];
    // A door gunner only rides when the force has actually gunned up (4 stars);
    // the pilot + TFO pair is the standing crew of every police helicopter.
    const want = heliCrewOn() ? ((g.wanted | 0) >= 4 ? 3 : 2) : 1;
    for (let i = chopper.crew.length; i < want; i++) {
      const p = pickBeatOfficer();
      if (!p) break;
      p._airPilot = true; p._airPilotPrev = { ambient: !!p.ambient, state: p.state };
      p.curTarget = null; p.npcTarget = null; p.sees = false; p.speed = 0;
      p.pos.set(chopper.homeX, 0, chopper.homeZ); if (CBZ.bodyTeleported) CBZ.bodyTeleported(p);
      p.group.visible = false;
      // TRUTHFUL JOB — cityTitle() reads a.job, so the overhead pill and the
      // dossier say what this officer actually does aboard the aircraft.
      p._airCrewPrevJob = p.job;
      p.job = (CHOP_SEATS[i] || CHOP_SEATS[0]).job;
      chopper.crew.push({ actor: p, job: p.job, seated: false });
    }
    chopper.pilot = chopper.crew.length ? chopper.crew[0].actor : null;
    seatChopCrew();
  }
  // TWO predicates on purpose, because one cannot be degrade-safe in both
  // directions. `crewLost` answers "this seat was MANNED and that officer is
  // now dead" — the only thing that may ever take a capability away, so a build
  // with POLICE_HELI_CREW off, or a precinct with nobody spare, can never
  // accidentally ground or disarm Air-1. `crewHasAlive` answers the opposite
  // question for a capability that must have a live body behind it.
  function crewSeat(job) {
    const list = chopper && chopper.crew;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].job === job) return list[i];
    return null;
  }
  function crewLost(job) { const c = crewSeat(job); return !!(c && (c.dead || !c.actor || c.actor.dead)); }
  function crewHasAlive(job) { const c = crewSeat(job); return !!(c && !c.dead && c.actor && !c.actor.dead); }
  // Take a body out of a seat without killing it — island_airport.js owns the
  // shared form (CBZ.cityUnseat); this is the degrade-safe fallback.
  function unseatCop(a) {
    if (!a) return;
    if (CBZ.cityUnseat) { try { CBZ.cityUnseat(a, { state: a.dead ? "dead" : "walk" }); return; } catch (e) {} }
    a._seatHold = false;
    if (CBZ.npcLife && CBZ.npcLife.detach) { try { CBZ.npcLife.detach(a, { state: a.dead ? "dead" : "walk" }); } catch (e) {} }
  }
  function releaseChopperPilot() {
    if (!chopper) return;
    const list = chopper.crew || (chopper.pilot ? [{ actor: chopper.pilot }] : []);
    chopper.crew = []; chopper.pilot = null;
    for (let i = 0; i < list.length; i++) {
      const p = list[i] && list[i].actor;
      if (!p) continue;
      unseatCop(p);
      p._airPilot = false; p.state = "patrol"; p.curTarget = null; p.npcTarget = null; p.sees = false;
      if (p._airCrewPrevJob != null) { p.job = p._airCrewPrevJob; p._airCrewPrevJob = null; }
      p.pos.set(chopper.homeX + 3.2 + i * 1.5, 0, chopper.homeZ + 1.5); if (CBZ.bodyTeleported) CBZ.bodyTeleported(p);
      if (p.group) { p.group.position.copy(p.pos); p.group.visible = true; }
      if ((g.wanted | 0) === 0 && !p.swat) holsterGun(p);
    }
  }
  // Orbit/search altitude ABOVE LOCAL GROUND (not above the tallest object
  // anywhere — the old global skyline scan made Air-1 effectively unshootable
  // whenever an unrelated city held a super-tall). Tunable via the numeric flag
  // CBZ.CONFIG.POLICE_HELI_ALTITUDE (defaulted to 38 up top — the middle ground
  // between the old y≈49 cruise "too high" and 26 AGL "too low"); the fallback
  // stays 38 if config is stripped.
  //
  // SUPERSEDED (2026-07-27, owner: "they should move around at correct speed
  // and height"): 38 m AGL is 125 ft and the orbit radius under it was
  // 18 - 1.5*stars — 13.5 m at 3 stars, 10.5 m at 5. That is not an orbit, it
  // is a hover directly over the suspect's head at rooftop height. Air-1 now
  // reads its envelope from CBZ.heliSpec("police") (city/aircraft.js), the ONE
  // place a rotorcraft's altitude / orbit / cruise / bank is declared, shared
  // with the military gunship and the ambient fleet. POLICE_HELI_ALTITUDE is
  // still honoured as an explicit override so the owner's existing dial keeps
  // working; leave it unset and the spec's 150 m search / 85 m engaged
  // postures apply. AIR_HELI_REALISM=false takes every rotorcraft in the game
  // back to its old numbers in one line.
  function chopSpec() {
    return CBZ.heliSpec ? CBZ.heliSpec("police")
      : { aglSearch: 68, agl: 42, vSearch: 16.5, v: 13.5, cruise: 46, climb: 11, roofClear: 10, gunRange: 95, maxFireDy: 56, maxFireDepDeg: 62, orbitR: 51, orbitRSearch: 76 };
  }
  const CHOP_AGL_OVERRIDE = (CBZ.CONFIG && +CBZ.CONFIG.POLICE_HELI_ALTITUDE > 0) ? +CBZ.CONFIG.POLICE_HELI_ALTITUDE : 0;
  function chopAgl(engagedMix) {
    if (CHOP_AGL_OVERRIDE) return CHOP_AGL_OVERRIDE;
    const s = chopSpec();
    return s.aglSearch + (s.agl - s.aglSearch) * (engagedMix || 0);
  }
  function chopRoofClear() { return chopSpec().roofClear; }
  // PER-BULLET hull damage = w.damage × this (owner: "they also can't be shot").
  // Air-1 hp is 85, so a rifle (~34 dmg) needs a sustained burst (~10 rounds) and
  // a sniper (130) a few shots — never a one-tap. Missile splash stays the fast
  // kill; plain gunfire is the slower, committed option.
  const POLICE_AIR_BULLET_MULT = 0.25;
  function groundYForChopper(x, z) {
    const y = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0;
    return isFinite(y) ? y : 0;
  }
  function roofYForChopper(x, z, pad) {
    pad = pad == null ? 5 : pad;
    let top = groundYForChopper(x, z);
    if (CBZ.surfaceTopAt) {
      const s = +CBZ.surfaceTopAt(x, z, 1e6, pad);
      if (isFinite(s) && s > top && s < 310) top = s;
    } else {
      const cols = CBZ.colliders || [];
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i]; if (!c) continue;
        if (x + pad < c.minX || x - pad > c.maxX || z + pad < c.minZ || z - pad > c.maxZ) continue;
        const h = +c.y1;
        if (isFinite(h) && h > top && h < 310) top = h;
      }
    }
    return top;
  }
  function chopperCruiseY(x, z, homeY) {
    const ground = groundYForChopper(x, z);
    return Math.max(ground + chopAgl(0), (homeY || ground) + 8);
  }
  // POLICE_HELI_SLOW_RESPONSE (b): push the dispatch OFF the actual precinct
  // distance and out toward the map edge, so the inbound leg is a real, visible
  // flight instead of however close the nearest station happens to be. Reuses
  // the SAME station bearing makeChopper() already anchors on (Air-1 still
  // "comes from" its real precinct, direction-wise) — it just refuses to launch
  // any closer than a big cross-city span. Also returns a safe local ground/
  // cruise altitude for the pushed point (groundYForChopper/chopperCruiseY, both
  // above) so a hilly launch point can't leave the takeoff climb clipping terrain.
  function policeHeliLaunchPoint(P) {
    const A = arenaW();
    const px = P.pos.x, pz = P.pos.z;
    let dx = chopper.homeX - px, dz = chopper.homeZ - pz;
    let d = Math.hypot(dx, dz);
    if (d < 1) { const a = rng() * Math.PI * 2; dx = Math.sin(a); dz = Math.cos(a); d = 1; }
    dx /= d; dz /= d;
    let span = 260;                     // floor: always a real cross-map flight
    if (A && A.minX != null) span = Math.max(span, Math.max(A.maxX - A.minX, A.maxZ - A.minZ) * 0.42);
    const dist = Math.max(d, span);
    let lx = px + dx * dist, lz = pz + dz * dist;
    if (A && A.minX != null) {
      lx = Math.max(A.minX + 15, Math.min(A.maxX - 15, lx));
      lz = Math.max(A.minZ + 15, Math.min(A.maxZ - 15, lz));
    }
    const ly = groundYForChopper(lx, lz) + 1.2;
    return { x: lx, y: ly, z: lz, cruiseY: chopperCruiseY(lx, lz, ly) };
  }
  // a target this far BELOW the chopper is a plausible down/level shot; a player
  // higher than the chopper can't be hit (a door gunner can't fire straight up).
  const CHOP_FIRE_MARGIN = 3;
  // Does the chopper have a realistic shot / true sighting of the player? Requires
  // the player to be meaningfully BELOW the aircraft AND a clear line of fire from
  // the belly to the player. If false, the chopper can't paint or hit them — it
  // must climb/orbit back overhead first (the cruise altitude does the climbing).
  function chopperEngage(P) {
    if (!chopper || chopper.phase !== "orbit" || !P || P.dead) return false;
    const ay = chopper.pos.y - 0.5;                    // door-gun height (just below belly)
    const py = (P.pos.y || 0) + 1.4;                   // ~chest height
    if (py > ay - CHOP_FIRE_MARGIN) return false;      // player at/above us → no down-angle
    // (every officer who wants to know whether the lamp has you asks this: one look a step, for as long as neither has moved)
    const E = _engage, t = CBZ._matrixOwnStamp || 0, x = P.pos.x, z = P.pos.z, cx = chopper.pos.x, cz = chopper.pos.z;
    if (t > 0 && E.t === t && E.x === x && E.y === py && E.z === z && E.cx === cx && E.cy === ay && E.cz === cz) return E.ok;
    E.ok = !(CBZ.clearLineOfFire && !CBZ.clearLineOfFire(cx, ay, cz, x, py, z));
    E.t = t; E.x = x; E.y = py; E.z = z; E.cx = cx; E.cy = ay; E.cz = cz;
    return E.ok;
  }
  const _engage = { t: -1, x: 0, y: 0, z: 0, cx: 0, cy: 0, cz: 0, ok: false };
  const _chopLampOrigin = new THREE.Vector3();
  const _chopDoorMuzzle = new THREE.Vector3();
  const _chopRight = new THREE.Vector3();
  function chopLampOrigin() {
    if (!chopper || !chopper.group) return _chopLampOrigin.set(0, 0, 0);
    chopper.group.updateMatrixWorld();
    // Exact belly searchlight lens modeled in city/airframes.js:1916
    return _chopLampOrigin.set(0, -0.94, 0.10).applyMatrix4(chopper.group.matrixWorld);
  }
  function chopDoorMuzzle(P) {
    if (!chopper || !chopper.group) return _chopDoorMuzzle.set(0, 0, 0);
    chopper.group.updateMatrixWorld();
    // Pick the open cabin door facing the target (port +X or starboard -X)
    _chopRight.set(1, 0, 0).transformDirection(chopper.group.matrixWorld);
    const side = P && ((P.pos.x - chopper.pos.x) * _chopRight.x + (P.pos.z - chopper.pos.z) * _chopRight.z) >= 0 ? 0.96 : -0.96;
    return _chopDoorMuzzle.set(side, -0.06, -0.75).applyMatrix4(chopper.group.matrixWorld);
  }
  function chopperCanFire(P, muzzle) {
    if (!chopper || chopper.phase !== "orbit" || !P || P.dead) return false;
    const S = chopSpec();
    const maxDy = CHOP_AGL_OVERRIDE ? Math.max(S.maxFireDy || 56, CHOP_AGL_OVERRIDE + 14) : (S.maxFireDy || 56);
    const maxR = S.gunRange || 95;
    const maxDep = S.maxFireDepDeg || 62;
    const fx = muzzle ? muzzle.x : chopper.pos.x;
    const fy = muzzle ? muzzle.y : chopper.pos.y - 0.5;
    const fz = muzzle ? muzzle.z : chopper.pos.z;
    if (CBZ.heliCanFire) return CBZ.heliCanFire(fx, fy, fz, P, maxDy, maxR, maxDep);
    const py = (P.pos.y || 0) + 1.4;
    const dy = fy - py;
    if (dy < CHOP_FIRE_MARGIN || dy > maxDy) return false;
    const horiz = Math.hypot(P.pos.x - fx, P.pos.z - fz);
    if (Math.hypot(horiz, dy) > maxR) return false;
    if (dy > Math.max(1.5, horiz) * Math.tan(maxDep * Math.PI / 180)) return false;
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(fx, fy, fz, P.pos.x, py, P.pos.z)) return false;
    return true;
  }
  // is the player currently painted by the chopper spotlight? cops + wanted.js
  // (and aircraft.js) treat that as a live sighting. A paint only counts when the
  // beam pool actually lands on you (not blocked on a wall or roof overhead) AND
  // the chopper has altitude + clear LOS.
  CBZ.cityChopperPaints = function () {
    if (!chopper || chopper.phase !== "orbit") return false;
    if (chopper._beamOccluded) return false;
    const P = CBZ.player; if (!P || P.dead) return false;
    // A police searchlight helicopter cannot paint a fast jet/bomber streaking
    // overhead out of its ground-search envelope.
    if (P._aircraft && P._aircraft.kind !== "heli" && ((P._aircraft.speed || 0) > 58 || (P.pos.y || 0) > chopper.pos.y - 6)) return false;
    const dx = P.pos.x - chopper.pool.position.x, dz = P.pos.z - chopper.pool.position.z;
    const r = chopper.spotR * (P.crouch ? 0.7 : 1);
    if (dx * dx + dz * dz >= r * r) return false;       // beam pool isn't on you
    if (Math.abs((P.pos.y || 0) - chopper.pool.position.y) > 6) return false; // beam stopped on a roof above/below you
    return chopperEngage(P);                            // ...and we have altitude + LOS
  };
  // expose the police chopper's ground position so the minimap / full map can
  // show the air threat with a bearing (answers "why a helipad" on the map).
  CBZ.cityChopperPos = function () {
    if (!chopper || !chopper.pos) return null;
    return { x: chopper.pos.x, z: chopper.pos.z, y: chopper.pos.y };
  };
  // CBZ.heliAudit() census provider (aircraft.js owns the audit; every
  // rotorcraft owner pushes ONE of these, so a new fleet costs no edit there).
  // Declared with || because this file parses BEFORE aircraft.js.
  CBZ.heliFleet = CBZ.heliFleet || [];
  CBZ.heliFleet.push(function () {
    if (!chopper || !chopper.pos || !chopper.group || !chopper.group.parent) return null;
    if (chopper.phase === "idle" || chopper.phase === "dispatch") return null;   // still on the pad
    const S = chopSpec(), post = chopper._eng || 0;
    let crew = 0;
    for (let i = 0; i < (chopper.crew || []).length; i++) {
      if (chopper.crew[i].actor && !chopper.crew[i].actor.dead) crew++;
    }
    const orbiting = chopper.phase === "orbit";
    const gnd = groundYForChopper(chopper.pos.x, chopper.pos.z);
    const roof = roofYForChopper(chopper.pos.x, chopper.pos.z, 1);
    return [{
      role: "police", x: chopper.pos.x, y: chopper.pos.y, z: chopper.pos.z,
      agl: chopper.pos.y - gnd,
      speed: orbiting ? (S.vSearch + (S.v - S.vSearch) * post) : S.cruise,
      orbitR: orbiting ? (S.orbitRSearch + (S.orbitR - S.orbitRSearch) * post) : 0,
      crew: crew, roofTop: roof > gnd + 0.5 ? roof : 0, downed: !!chopper.downed,
    }];
  });
  // systems/lockon.js UNIVERSAL-acquisition seam (owner: "homing doesn't work
  // for police helicopters"): expose Air-1 as a lockable craft — parked on its
  // precinct pad or flying. LIST/ACQUIRE SEAM ONLY: damage and flight behavior
  // stay with this module's owner. The seek getter is cached on the chopper
  // record (zero per-frame allocation) and goes null the moment the record is
  // despawned/replaced, which breaks any live lock/homing that frame.
  CBZ.cityPoliceAirEnumTargets = function (cb) {
    const c = chopper;
    if (!c || !c.pos || !c.group || !c.group.parent) return;
    if (!c._lockSeek) {
      c._lockSeek = function () {
        return chopper === c && c.pos && c.group && c.group.parent
          ? { x: c.pos.x, y: c.pos.y, z: c.pos.z }
          : null;
      };
    }
    cb(c, c._lockSeek, c.pos.x, c.pos.y, c.pos.z, 3.4, "police-air");
  };
  // ---- SHOOT-DOWN (POLICE_AIR_DAMAGE): Air-1 is killable like the military
  //      gunship (aircraft.js damageHeli → downHeli → fallHeli — the same arc,
  //      re-owned here because the chopper record is private to this module).
  //      WHY: the lock-on seam above made Air-1 ACQUIRABLE, so a homing
  //      missile would proximity-detonate on an invulnerable prop — a power
  //      fantasy that fizzled on contact. Splash from the fpsmode detonation
  //      fan-out is the damage source (same call shape as cityAircraftSplash);
  //      death FX are runtime-only, so Math.random is sanctioned (never the
  //      shared rng() stream — no build-path draws may move).
  CBZ.cityPoliceAirSplash = function (x, y, z, radius, dmg) {
    if (CBZ.CONFIG && CBZ.CONFIG.POLICE_AIR_DAMAGE === false) return false;
    const c = chopper;
    if (!c || c.downed || !c.pos || !c.group || !c.group.parent) return false;
    // blast reaches the hull surface, not just the origin point (island_airport
    // grammar; 3.4 is the same hull radius the lock seam quotes) — and damage
    // FALLS OFF with distance so a direct hit kills while a near miss only
    // wounds into the tier-smoke state. (aircraft.js applies its 90 flat; the
    // falloff here is what makes Air-1's wounded tier actually reachable.)
    const d = Math.hypot(c.pos.x - x, c.pos.y - y, c.pos.z - z);
    const hullD = Math.max(0, d - 3.4);
    if (hullD > radius) return false;
    let hit = dmg * Math.max(0.3, 1 - hullD / radius);
    // NO SINGLE BLAST DOWNS A HELICOPTER (owner: "helicopters need two rpg
    // hits to come down"): rotorcraft cap any ONE explosive splash at 62% of
    // max hp — the first direct rocket wounds Air-1 into its tier-smoke state
    // (85hp vs the RPG's 90 used to one-shot it), the second kills. This
    // entry IS the blast seam, so bullets (damageChopper via the ray path)
    // are untouched. The military gunship needs no cap — its 140hp already
    // rides two 90s — so the behaviour is uniform across every rotorcraft.
    if (!CBZ.CONFIG || CBZ.CONFIG.AIR_HELI_TWO_BLAST !== false) hit = Math.min(hit, (c.maxHp || 85) * 0.62);
    damageChopper(hit);
    return true;
  };
  function damageChopper(dmg, quiet) {
    if (CBZ.armyEyes && CBZ.armyEyes.air) CBZ.armyEyes.air.shot("police");       // (you fired at it: no more warnings)
    if (!chopper || chopper.downed || !(dmg > 0)) return;
    chopper.hp -= dmg;
    // quiet = the caller already stamped the impact at the exact hull point
    // (fpsmode's bullet path), so skip this center-of-mass spark to avoid doubling.
    if (!quiet && CBZ.bulletImpact) { try { CBZ.bulletImpact({ x: chopper.pos.x, y: chopper.pos.y, z: chopper.pos.z }, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 1.2 }); } catch (e) {} }
    if (CBZ.airBreak && chopper.group) { try { CBZ.airBreak.hit(chopper.group, { frac: dmg / (chopper.maxHp || 120) }); } catch (e) {} }
    if (chopper.hp <= 0) downChopper();
  }
  // ---- PLAIN-GUNFIRE HULL HIT (owner: "they also can't be shot") -------------
  // The splash seam above only caught the missile/blast fan-out; ordinary bullets
  // whiffed straight through Air-1 because fpsmode's resolveShot never ray-tested
  // this record (it only knew the military gunship + parked civil planes). Mirror
  // aircraft.js's cityAircraftRayTest — a cheap ray-vs-sphere on the live airframe
  // so the hitscan can strike it — then route the hit into the SAME damageChopper
  // hp pool the splash uses, so the wounded-tier smoke and the shoot-down arc are
  // shared and stay idempotent behind the `downed` guard. The returned record
  // carries the per-bullet damage callback fpsmode invokes.
  CBZ.cityPoliceAirRayTest = function (ox, oy, oz, dx, dy, dz, range) {
    if (CBZ.CONFIG && CBZ.CONFIG.POLICE_AIR_DAMAGE === false) return null;
    const c = chopper;
    if (!c || c.downed || !c.pos || !c.group || !c.group.parent) return null;
    const rad = 3.4;                                     // same generous hull radius the lock/splash seams quote
    const cx = c.pos.x - ox, cy = c.pos.y - oy, cz = c.pos.z - oz;
    const t = cx * dx + cy * dy + cz * dz;               // projection of the hull onto the ray
    if (t < 0 || t > range) return null;
    const ex = ox + dx * t - c.pos.x, ey = oy + dy * t - c.pos.y, ez = oz + dz * t - c.pos.z;
    if (ex * ex + ey * ey + ez * ez > rad * rad) return null;
    return { rec: c, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, dist: t, hitBullet: policeAirBullet };
  };
  // per-bullet chip into the shared pool (quiet: fpsmode stamped the hull impact).
  function policeAirBullet(dmg, fromX, fromZ, rec) {
    if (CBZ.CONFIG && CBZ.CONFIG.POLICE_AIR_DAMAGE === false) return;
    damageChopper(Math.max(1.5, (dmg || 0) * POLICE_AIR_BULLET_MULT), true);
  }
  function downChopper() {
    if (!chopper || chopper.downed) return;                 // idempotent — one death per airframe
    chopper.downed = true;
    // a phase no gate recognises: the paint/engage/door-gun logic is all
    // orbit-only, so the beam dies and the potshots stop the same frame.
    chopper.phase = "down";
    chopper.vy = 1.6;                                       // sick upward lurch before gravity wins
    // Carry real horizontal flight velocity into the spiral dive (clamped so it arcs
    // visibly across the street instead of dropping straight vertically like a brick)
    const hSpd = Math.hypot(chopper.vx || 0, chopper.vz || 0);
    if (hSpd > 14) { chopper.vx = chopper.vx / hSpd * 14; chopper.vz = chopper.vz / hSpd * 14; }
    else if (hSpd < 3.5) {
      const hd = chopper.heading || 0;
      chopper.vx = Math.sin(hd) * 6.5; chopper.vz = Math.cos(hd) * 6.5;
    }
    chopper.yawRate = (Math.random() < 0.5 ? -1 : 1) * (3.8 + Math.random() * 2.6);   // tail-rotor-loss death spin
    chopper.rollDir = Math.random() < 0.5 ? -1 : 1;
    chopper.fallT = 0;
    if (CBZ.airBreak && chopper.group) { try { CBZ.airBreak.shed(chopper.group, "tail", { x: chopper.vx, y: chopper.vy, z: chopper.vz }); } catch (e) {} }
    if (chopper.searchlight) chopper.searchlight.setVisible(false);
    else { if (chopper.cone) chopper.cone.visible = false; if (chopper.pool) chopper.pool.visible = false; }
    // Visible mid-air engine / tail-rotor kill detonation + sparks & flying metal bits
    if (chopper.pos && CBZ.heliShootDownBurst) {
      try { CBZ.heliShootDownBurst(chopper.pos.x, chopper.pos.y, chopper.pos.z, { scale: 1.0 }); } catch (e) {}
    }
    if (CBZ.sfx) CBZ.sfx("explosion");
    if (CBZ.shake && chopper && chopper.pos) {
      const cam = CBZ.camera && CBZ.camera.position;
      const cd = cam ? Math.hypot(chopper.pos.x - cam.x, chopper.pos.y - cam.y, chopper.pos.z - cam.z) : 0;
      const att = 1 / (1 + (cd / 90) * (cd / 90));
      if (att > 0.04) CBZ.shake(0.45 * att);
    }
    // (no banner — the falling fireball IS the message; same rule as aircraft.js)
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(40);
    if (CBZ.cityFlavor) CBZ.cityFlavor("You shot down Air-1!", "#ff8b6b");
  }
  // The officer flying Air-1 dies where the airframe does. Surface the hidden
  // foot rig at the wreck and route the death through cityHurtCop, so EVERY
  // existing cop-kill consequence fires exactly as if you'd shot him on the
  // street — the _copkill heat spike (cityCopKilled → wanted.js), the
  // arrest-posture flip, kill/respect/bounty ledgers, weapon + armor drops,
  // gore/ragdoll — no parallel scoring path. The feed line is ours to log:
  // cityHurtCop predates the kill bus and never logs deaths itself.
  // ...and so does the WHOLE crew, not just the man at the controls (this
  // used to reach exactly one officer because Air-1 only ever had one).
  function crashKillPilot(ix, surfY, iz) {
    const list = (chopper && chopper.crew && chopper.crew.length)
      ? chopper.crew.slice()
      : (chopper && chopper.pilot ? [{ actor: chopper.pilot }] : []);
    // detach FIRST — despawn's releaseChopperPilot must never resurrect them
    if (chopper) { chopper.pilot = null; chopper.crew = []; }
    for (let i = 0; i < list.length; i++) {
      const p = list[i] && list[i].actor;
      if (!p) continue;
      // EVERY body comes out of the airframe, including one already dead in his
      // seat: the wreck's group is about to be removed and its geometry
      // disposed, and a rig still parented under it would be walked by that
      // disposer. Detaching first is not tidiness, it is the difference between
      // a corpse on the ground and a destroyed character rig.
      unseatCop(p);                      // a body only ever leaves a seat by detaching
      // EVERY BODY COMES DOWN WITH THE AIRFRAME, including one already dead in
      // his seat. This block used to `continue` on p.dead BEFORE the placement,
      // so a crewman shot through the glass at 150 m was detached and left at
      // the coordinates of a seat that no longer existed — invisible, still
      // flagged _airPilot, and (since city/morgue.js) holding a drop that could
      // never be paid because the body never reached a resting place. The
      // placement and the flag clearing are unconditional now; only the KILLING
      // is skipped for a man who is already dead. (aircraft.js's releaseMilitary
      // already had this ordering — this is police.js catching up to it.)
      p._airPilot = false;               // corpse takes the normal dead-cop path (deadT tick + cull)
      if (p._airCrewPrevJob != null) { p.job = p._airCrewPrevJob; p._airCrewPrevJob = null; }
      p.pos.set(ix + 1.6 + i * 1.3, surfY, iz + 1.1 - i * 0.9);   // thrown clear of the fireball
      if (CBZ.bodyTeleported) CBZ.bodyTeleported(p);
      if (p.group) { p.group.position.copy(p.pos); p.group.visible = true; }
      if (p.dead) continue;
      if (CBZ.cityHurtCop) CBZ.cityHurtCop(p, 99999, { byPlayer: true, fromX: ix, fromZ: iz, force: 13 });
      else { p.dead = true; p.deadT = 0; }
      // the ONE sanctioned death popup is the killfeed — cityHurtCop predates
      // the kill bus and never logs deaths itself, so the line is ours to file.
      if (CBZ.cityLogDeath) CBZ.cityLogDeath(CBZ.cityBadgeName && CBZ.cityBadgeName(p) || p.name || "Officer", "helicopter crash", { by: "You" });
      else if (CBZ.cityKillFeed) CBZ.cityKillFeed("You", CBZ.cityBadgeName && CBZ.cityBadgeName(p) || p.name || "Officer", "helicopter crash");
    }
  }
  // ballistic wreck ride-down: carries forward momentum into a burning
  // tail-rotor-loss spiral, slams into any facade in its path or detonates in
  // a full aviation-fuel fireball on impact, leaving a charred burning wreck.
  const _chopPrev = { x: 0, y: 0, z: 0 }, _chopNext = { x: 0, y: 0, z: 0 };
  function fallChopper(dt) {
    const c = chopper;
    c.fallT = (c.fallT || 0) + dt;
    _chopPrev.x = c.pos.x; _chopPrev.y = c.pos.y; _chopPrev.z = c.pos.z;
    // Autorotation drag & aerodynamic descent (realistic ~2.5-3.5 s burning spiral)
    c.vy = Math.max(-28, c.vy - 13.5 * dt);
    const drag = Math.max(0, 1 - 0.32 * dt);
    c.vx = (c.vx || 0) * drag + Math.cos(c.fallT * 2.7) * 2.2 * dt;
    c.vz = (c.vz || 0) * drag + Math.sin(c.fallT * 2.7) * 2.2 * dt;
    c.pos.x += c.vx * dt;
    c.pos.z += c.vz * dt;
    c.pos.y += c.vy * dt;
    // Accelerating yaw spin + nose-down dive + heavy turbulent banking (never flat robotic belly-up!)
    c.group.rotation.y += c.yawRate * (1 + Math.min(0.75, c.fallT * 0.25)) * dt;
    c.group.rotation.x = 0.34 + Math.min(0.42, c.fallT * 0.14) + Math.sin((c.spinT += dt * 5.2)) * 0.16;
    c.group.rotation.z = (c.rollDir || 1) * (0.48 + Math.min(0.55, c.fallT * 0.16) + Math.sin(c.fallT * 3.6) * 0.24);
    if (c.rotor) c.rotor.rotation.y += dt * Math.max(8, 24 - c.fallT * 4);
    c.smokeCD -= dt;
    if (c.smokeCD <= 0) {
      c.smokeCD = 0.055;
      if (CBZ.heliFallTrail) { try { CBZ.heliFallTrail(c.pos.x, c.pos.y + 0.3, c.pos.z, c.vx, c.vy, c.vz, { scale: 1.0 }); } catch (e) {} }
      else if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(c.pos.x, c.pos.y, c.pos.z, { flame: true }); } catch (e) {} }
    }
    // Check building facade collisions along the spiral trajectory so a falling chopper
    // explodes on the wall it hits rather than clipping inside a skyscraper
    let wallHit = null;
    if (CBZ.airspace && CBZ.airspace.sweepAirframe) {
      _chopNext.x = c.pos.x; _chopNext.y = c.pos.y; _chopNext.z = c.pos.z;
      try { wallHit = CBZ.airspace.sweepAirframe(_chopPrev, _chopNext, { span: 4.5, fuselage: 2.2 }); } catch (e) { wallHit = null; }
    }
    const ground = groundYForChopper(c.pos.x, c.pos.z);
    let roof = roofYForChopper(c.pos.x, c.pos.z, 1);
    if (roof > _chopPrev.y + 1.5) roof = 0; // never teleport up onto a roof we are already below
    const surf = Math.max(ground, roof);
    if (!wallHit && c.pos.y > surf + 1.3) return;

    const ix = wallHit ? wallHit.x : c.pos.x;
    const iz = wallHit ? wallHit.z : c.pos.z;
    const iy = wallHit ? wallHit.y : (surf + 1.0);
    const onRoof = !wallHit && surf > ground + 0.5;
    const hitBld = !!wallHit || onRoof;
    const nrm = wallHit && (wallHit.nx || wallHit.nz) ? { x: wallHit.nx || 0, y: 0, z: wallHit.nz || 0 } : null;
    if (CBZ.cityExplosion) {
      try {
        CBZ.cityExplosion(ix, iz, {
          power: hitBld ? 2.3 : 2.05, radius: hitBld ? 10.5 : 9.2,
          byPlayer: false, y: iy, kind: "aircraft", charge: 16,
          normal: nrm, surfNormal: nrm,
        });
      } catch (e) {}
    }
    // Secondary asymmetric fuel lobe slightly forward along crash momentum for authentic fireball chaos
    if (CBZ.volfx && CBZ.volfx.blast) {
      const spd = Math.hypot(c.vx || 0, c.vz || 0) || 1;
      const fx = ix + (c.vx || 0) / spd * 2.0, fz = iz + (c.vz || 0) / spd * 2.0;
      try {
        CBZ.volfx.blast(fx, iy + 0.5, fz, {
          P: 1.75, style: "aircraft", kg: 9, heavy: true, merge: false,
          floorY: wallHit ? iy - 0.5 : surf, soot: [0.036, 0.033, 0.032], dustOn: false,
        });
      } catch (e) {}
    }
    if (hitBld && CBZ.cityDamageBuilding) { try { CBZ.cityDamageBuilding(ix, iy, iz, 2.4); } catch (e) {} }
    if (CBZ.cityShatter) { try { CBZ.cityShatter(ix, iz, hitBld ? 14 : 10); } catch (e) {} }
    if (!hitBld && CBZ.cityScorch) { try { CBZ.cityScorch(ix, iz, 5.5); } catch (e) {} }
    if (CBZ.shake) {
      const shP = CBZ.player && CBZ.player.pos;
      const shD = shP ? Math.hypot(ix - shP.x, iy - (shP.y || 0), iz - shP.z) : 0;
      const shS = Math.max(0, 1 - shD / 160);
      if (shS > 0.04) CBZ.shake(1.1 * shS * shS);
    }
    crashKillPilot(ix, wallHit ? ground : surf, iz);
    // Preserve the charred broken helicopter fuselage on the ground/roof instead of vanishing!
    const wreckGrp = c.group;
    if (wreckGrp && (wallHit ? CBZ.airBreak : CBZ.spawnHeliWreck)) {
      const cn = wreckGrp.userData && wreckGrp.userData._crewNode;
      if (cn) {
        for (let i = cn.children.length - 1; i >= 0; i--) {
          const kid = cn.children[i]; cn.remove(kid);
          const AW = arenaW(); if (AW && AW.root) AW.root.add(kid);
        }
        if (cn.parent) cn.parent.remove(cn);
        wreckGrp.userData._crewNode = null;
      }
      const AW = arenaW();
      c.group = null; // hand ownership to crashfx wreck pool before despawnChopper()
      try {
        // (on a wall it breaks up and comes down in pieces: it was gone in its fireball)
        if (wallHit) { if (!CBZ.airBreak.crash(wreckGrp, { x: ix, y: iy, z: iz, vx: (c.vx || 0) * 0.2, vy: c.vy || 0, vz: (c.vz || 0) * 0.2 })) c.group = wreckGrp; }
        else CBZ.spawnHeliWreck(wreckGrp, ix, surf, iz, { heading: wreckGrp.rotation.y, parent: AW && AW.root });
      } catch (e) {}
    }
    chopperRebuildT = 45 + Math.random() * 30;   // the force takes a while to field a replacement airframe
    despawnChopper();                            // pilot already detached/dead → release no-ops
  }
  function despawnChopper() {
    if (!chopper) return;
    releaseChopperPilot();
    // BELT AND BRACES: the disposer below traverses the whole airframe, and the
    // crew node carries LIVE character rigs. releaseChopperPilot has already
    // detached every body it knows about; strip the node itself so no rig a
    // future caller parented here can ever be reached by dispose().
    const cn = chopper.group && chopper.group.userData && chopper.group.userData._crewNode;
    if (cn) {
      for (let i = cn.children.length - 1; i >= 0; i--) {
        const kid = cn.children[i];
        cn.remove(kid);
        { const AW = arenaW(); if (AW && AW.root) AW.root.add(kid); }
      }
      if (cn.parent) cn.parent.remove(cn);
      chopper.group.userData._crewNode = null;
    }
    if (chopper.group && chopper.group.parent) chopper.group.parent.remove(chopper.group);
    const hadSL = !!chopper.searchlight;
    if (hadSL) {
      chopper.searchlight.dispose();
      chopper.searchlight = null;
    } else {
      if (chopper.pool && chopper.pool.parent) chopper.pool.parent.remove(chopper.pool);
      if (chopper.cone && chopper.cone.parent) chopper.cone.parent.remove(chopper.cone);
    }
    // free the chopper's own (non-shared) geometry + materials — sprites share an
    // r128 geometry singleton, so leave those alone (same rule as clearCityCops).
    const disp = function (o) {
      if (!o || o.isSprite) return;
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      const m = o.material; if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
    };
    if (chopper.group) chopper.group.traverse(disp);
    if (!hadSL) { disp(chopper.pool); disp(chopper.cone); }
    // the ring painted on the roof goes when nobody is looking at the roof
    const pad = chopper.pad;
    if (pad) {
      const gone = function () { if (pad.parent) pad.parent.remove(pad); disp(pad); };
      if (CBZ.unseen) CBZ.unseen(pad, gone); else gone();
    }
    chopper = null;
  }
  function updateChopper(dt) {
    const stars = CBZ.jurisdiction?.canDeploy() === false ? 0 : g.wanted | 0;
    // Air-1 exists at its precinct pad before a chase begins.  Dispatch changes
    // its state; it never pops into existence relative to the player.
    if (!chopper && g.state !== "playing") return;
    if (!chopper && chopperRebuildT > 0) { chopperRebuildT -= dt; return; }   // destroyed airframe: the pad stays empty for a beat
    // an island station keeps a bird only where it has a roof to stand it on
    // (a flat roof the stair reaches); a pitched one has no pad
    if (!chopper && onIsles()) {
      const st = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
      if (!st || !st.lot || !st.lot.building || !st.lot.building.flatRoof) return;
    }
    if (!chopper && CBZ.unseen) {
      // (no airframe, and no landing ring, grows on a roof somebody is looking at)
      const st = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null, lot = st && st.lot;
      if (st && !CBZ.unseen({ x: lot && lot.cx != null ? lot.cx : st.x, y: (lot && lot.building && +lot.building.h) || 0,
          z: lot && lot.cz != null ? lot.cz : st.z, r: 5, h: 3 })) { chopperRebuildT = 0.5; return; }
    }
    if (!chopper) { chopper = makeChopper(); if (!chopper) return; }
    // a dying bird ignores ALL dispatch/orbit AI — it's a ballistic wreck now
    // (this also runs playerless, so the fall always finishes).
    if (chopper.downed) { fallChopper(dt); return; }
    // NOBODY IS FLYING IT. Killing the officer in the right-hand seat is not a
    // cosmetic kill: Air-1 enters the same ballistic fall arc a dead engine
    // does. This is the reason the crew are real bodies in real seats instead
    // of a hidden bookkeeping entry, and it is the counter-play the owner asked
    // for ("if you shoot the pilot the helicopter should be in trouble").
    if (crewLost("Pilot") &&
        chopper.phase !== "idle" && chopper.phase !== "dispatch" && chopper.phase !== "spool") {
      if (CBZ.cityFlavor) CBZ.cityFlavor("Air-1's pilot is hit, she's going down!", "#ff8b6b");
      downChopper();
      fallChopper(dt);
      return;
    }
    // A DEAD CREWMAN IS NOT REPLACED IN FLIGHT. His entry stays in the manifest
    // — the corpse is slumped in its seat (CHAR_SEATED_HITTABLE keeps an
    // attached body there rather than detaching it into the sky) — so the seat
    // reads as FILLED and nobody is teleported aboard a flying helicopter to
    // take it. crewLost() answers off `dead`, not off the roster length, which
    // is what makes the consequence stick. Only a body the world genuinely
    // deleted (corpse cull) leaves the list.
    // The top-up therefore only ever fills a seat that was NEVER manned — which
    // is exactly the door gunner joining when the heat reaches 4 stars, and
    // only while the aircraft is still on its pad.
    // The entry is never spliced out: a corpse that the 75 s cull eventually
    // removes from CBZ.cityCops must not quietly restore the capability it took
    // with it, so the LOSS is latched on the manifest rather than inferred from
    // whether the body still exists.
    if (chopper.crew && chopper.crew.length) {
      // ...and the same pass carries the crew's render LOD. The cop tick skips
      // `_airPilot` officers before its own visibility recompute, so without
      // this three character rigs would draw at any distance forever. 120 m is
      // a touch past peds.js's 95 m street cutoff because these bodies are 85 m
      // UP — the slant range to a ship overhead is most of that budget.
      // (read CBZ.player directly — the function's own `const P` is declared
      // BELOW this point and would be in its temporal dead zone here)
      const PL = CBZ.player;
      const near = !PL || !PL.pos ? true
        : ((chopper.pos.x - PL.pos.x) * (chopper.pos.x - PL.pos.x) +
           (chopper.pos.y - (PL.pos.y || 0)) * (chopper.pos.y - (PL.pos.y || 0)) +
           (chopper.pos.z - PL.pos.z) * (chopper.pos.z - PL.pos.z)) < 260 * 260;
      for (let i = 0; i < chopper.crew.length; i++) {
        const c = chopper.crew[i];
        if (!c.actor || c.actor.dead || c.actor.culled || c.actor._npcLifeDestroyed ||
            (CBZ.cityCops && CBZ.cityCops.indexOf(c.actor) < 0)) c.dead = true;
        if (c.actor && c.seated && c.actor.group) c.actor.group.visible = near;
      }
    }
    if (chopper.phase === "idle" || chopper.phase === "dispatch" || chopper.phase === "spool") {
      chopper._crewT = (chopper._crewT || 0) - dt;
      if (chopper._crewT <= 0) { chopper._crewT = 2.5; if (chopper.crew && chopper.crew.length) assignChopperPilot(); }
    }
    // damage-tier smoke & sparks: a wounded airframe visibly trails engine smoke
    // and sputters hot sparks after taking a rocket or sustained gunfire
    if (chopper.hp < chopper.maxHp * 0.65 && chopper.phase !== "idle" && chopper.phase !== "dispatch") {
      chopper.hurtSmokeCD -= dt;
      if (chopper.hurtSmokeCD <= 0) {
        const crit = chopper.hp < chopper.maxHp * 0.35;
        chopper.hurtSmokeCD = crit ? (0.14 + Math.random() * 0.12) : (0.28 + Math.random() * 0.22);
        if (CBZ.cityCrashSmoke) {
          try { CBZ.cityCrashSmoke(chopper.pos.x + (Math.random() - 0.5) * 0.6, chopper.pos.y + 0.55, chopper.pos.z - 0.3 + (Math.random() - 0.5) * 0.6, { count: 2, scale: crit ? 0.85 : 0.6, flame: crit }); } catch (e) {}
        }
        if (crit && CBZ.volfx && CBZ.volfx.sparks) {
          try { CBZ.volfx.sparks(chopper.pos.x, chopper.pos.y + 0.4, chopper.pos.z, 4, { speed: 7, life: 0.35 }); } catch (e) {}
        }
      }
    }
    const P = CBZ.player;
    if (!P || !P.pos) return;
    if (chopper.phase === "idle") {
      chopper.pos.set(chopper.homeX, chopper.homeY, chopper.homeZ);
      chopper.group.rotation.z = 0; chopper.rotor.rotation.y += dt * 1.5;
      if (chopper.searchlight) chopper.searchlight.setVisible(false);
      else { chopper.pool.visible = false; chopper.cone.visible = false; }
      chopper.launchCeilY = null;
      // (down again: the crew sit in it until nobody looks)
      if (stars < 3 && chopper.crew && chopper.crew.length && (!CBZ.unseen || CBZ.unseen(chopper.group))) releaseChopperPilot();
      // AIR SUPPORT IS A CAPTAIN'S CALL (COP_LADDER). No captain alive, no bird
      // — the airframe sits on its pad through the whole chase. Once she IS up
      // the flight is hers to finish: the phases below are deliberately NOT
      // re-gated, because a helicopter does not fall out of the sky because an
      // officer at a desk was shot.
      if (stars >= 3 && g.state === "playing" && forceHas("air")) {
        if (heliSlowResponse()) {
          // DISPATCH (a): the call just came in — Air-1 sits on the pad, rotor
          // idle, for a real dispatch beat before anyone even boards it. This is
          // a runtime-only timer (not a world-build draw), independently rolled
          // per dispatch so a shot-down/re-escalation redispatch never lands on
          // a fixed, predictable cadence — (c)'s "stagger" for this single-unit
          // system. The +stars jitter widens the spread specifically at 4-5★,
          // where the separate 5★ military escalation (aircraft.js) may also be
          // inbound on its own independent timer.
          chopper.phase = "dispatch";
          chopper.dispatchT = 25 + rng() * 20 + (stars >= 4 ? rng() * 10 : 0);
        } else {
          assignChopperPilot();
          chopper.phase = "spool"; chopper.launchT = 4.5;
        }
      }
      return;
    }
    if (chopper.phase === "dispatch") {
      chopper.pos.set(chopper.homeX, chopper.homeY, chopper.homeZ);
      chopper.group.rotation.z = 0; chopper.rotor.rotation.y += dt * 1.5;
      if (chopper.searchlight) chopper.searchlight.setVisible(false);
      else { chopper.pool.visible = false; chopper.cone.visible = false; }
      if (stars < 3 || g.state !== "playing") { chopper.phase = "idle"; return; }
      chopper.dispatchT -= dt;
      if (chopper.dispatchT > 0) return;
      // (b) push the launch point out toward the map edge along Air-1's real
      // precinct bearing, so the inbound leg below is a genuine cross-city
      // flight instead of however close the nearest station happens to sit.
      const launch = policeHeliLaunchPoint(P);
      // moved out there only if nobody sees it leave the pad or arrive; else it lifts off from the pad
      if (!CBZ.unseen || (CBZ.unseen(chopper.group) && CBZ.unseen({ x: launch.x, y: launch.y, z: launch.z, r: 6, h: 3 }))) {
        chopper.pos.set(launch.x, launch.y, launch.z);
        chopper.launchCeilY = launch.cruiseY;
      }
      assignChopperPilot();
      chopper.phase = "spool"; chopper.launchT = 4.5;
      return;
    }
    if (chopper.phase === "spool") {
      if (stars < 3 || g.state !== "playing") { chopper.phase = "idle"; return; }
      chopper.launchT -= dt;
      const k = 1 - Math.max(0, chopper.launchT) / 4.5;
      chopper.rotor.rotation.y += dt * (3 + k * 37);
      if (chopper.launchT <= 0) chopper.phase = "takeoff";
      return;
    }
    if (chopper.phase === "takeoff") {
      if (stars < 3 || g.state !== "playing") { chopper.phase = "return"; return; }
      chopper.rotor.rotation.y += dt * 40;
      // launchCeilY (set above when POLICE_HELI_SLOW_RESPONSE pushed the launch
      // out) climbs relative to THAT point's own local terrain; the plain
      // home-relative cap is the original formula, unchanged for the flag-off
      // instant-response path where pos.x/z never moved off the home pad.
      // DEPARTURE HEIGHT, NOT CRUISE HEIGHT. The orbit ceiling is now 150 m, and
      // riding a lift straight up to it on the spot is neither a departure nor
      // watchable — a real ship gets airborne and climbs EN ROUTE. So the pad
      // beat ends at ~45 m above home and the inbound leg (which already climbs
      // at the spec's rate toward its own ty) does the rest.
      const ceil = chopper.launchCeilY != null ? chopper.launchCeilY : Math.min(chopper.cruiseY, chopper.homeY + 28);
      const liftY = Math.min(ceil, chopper.homeY + 32);
      chopper.pos.y += Math.min(chopSpec().climb * dt, liftY - chopper.pos.y);
      if (chopper.pos.y >= liftY - 0.5) chopper.phase = "inbound";
      return;
    }
    // Heat lost: Air-1 flies all the way back, descends onto its visible pad,
    // and returns the specific pilot to foot duty.
    if ((stars < 3 || g.state !== "playing") && chopper.phase !== "return") {
      chopper.phase = "return";
      if (chopper.searchlight) chopper.searchlight.setVisible(false);
      else { chopper.pool.visible = false; chopper.cone.visible = false; }
    }
    if (chopper.phase === "return") {
      if (stars >= 3 && g.state === "playing") { chopper.phase = "inbound"; }
      else {
        const rx = chopper.homeX - chopper.pos.x, rz = chopper.homeZ - chopper.pos.z;
        const rd = Math.hypot(rx, rz) || 1;
        const safeY = chopper.homeY + 18;
        if (rd > 3.5) {
          const step = Math.min(rd, chopSpec().cruise * dt); chopper.pos.x += rx / rd * step; chopper.pos.z += rz / rd * step;
          chopper.pos.y += (Math.max(safeY, chopper.pos.y) - chopper.pos.y) * Math.min(1, dt * 1.2);
        } else {
          chopper.pos.x += rx * Math.min(1, dt * 2); chopper.pos.z += rz * Math.min(1, dt * 2);
          chopper.pos.y += (chopper.homeY - chopper.pos.y) * Math.min(1, dt * 0.65);
        }
        chopper.heading = Math.atan2(rx, rz);
        chopper.group.rotation.y = lerpAngle(chopper.group.rotation.y, chopper.heading, 1 - Math.pow(0.01, dt));
        chopper.group.rotation.z += (0 - chopper.group.rotation.z) * Math.min(1, dt * 2.5);
        chopper.rotor.rotation.y += dt * 40;
        if (rd < 0.8 && Math.abs(chopper.pos.y - chopper.homeY) < 0.35) chopper.phase = "idle";
        return;
      }
    }
    chopper.leaveT = 0;
    const lk = g.cityLastKnown;
    const SPEC = chopSpec();
    // ---- FIXED-WING DOCTRINE: helicopters can NEVER catch a jet or bomber! ---
    // If the player is airborne in a fast fixed-wing plane (>58 m/s or >125 m
    // AGL), Air-1 holds urban overwatch at realistic rotorcraft speed/ceiling
    // rather than climbing into flight levels or rubber-banding at Mach 1.
    const pGnd = groundYForChopper(P.pos.x, P.pos.z);
    const playerFastAir = !!(P._aircraft && P._aircraft.kind !== "heli" &&
      ((P._aircraft.speed || 0) > 58 || ((P.pos.y || 0) - pGnd) > 125));
    if (playerFastAir) {
      if (!chopper._holdPt) chopper._holdPt = { x: lk ? lk.x : chopper.pos.x, z: lk ? lk.z : chopper.pos.z };
    } else {
      chopper._holdPt = null;
    }
    const cx = playerFastAir ? chopper._holdPt.x : (lk ? lk.x : P.pos.x);
    const cz = playerFastAir ? chopper._holdPt.z : (lk ? lk.z : P.pos.z);
    // ...and it only comes DOWN when the suspect is actually under the ring it
    // would descend onto. A clear line of sight from 150 m is nearly always
    // true, so LOS alone would collapse the search posture the moment Air-1
    // arrived; if you have run clear of your last-known position it stays high
    // and keeps searching, which is the whole point of the high orbit.
    const nearOrbit = !playerFastAir && Math.hypot(P.pos.x - cx, P.pos.z - cz) < SPEC.orbitRSearch * 1.35;
    const engaged = nearOrbit && (chopperEngage(P) || (stars >= 4 && CBZ.cityChopperPaints && CBZ.cityChopperPaints()));
    chopper._eng = (chopper._eng || 0) + ((engaged ? 1 : 0) - (chopper._eng || 0)) * Math.min(1, dt * 0.75);
    const post = chopper._eng;
    // RADIUS AND RATE BOTH COME FROM THE AIRSPEED. heliSpec derives the radius
    // from the speed at a 20 deg coordinated bank, and omega = v/R closes it —
    // so Air-1 flies a circle an actual helicopter could fly instead of three
    // independently-guessed numbers. Heat tightens it slightly rather than
    // collapsing it to a 10 m hover.
    const heat = Math.max(0, Math.min(1, (stars - 3) / 2));
    const R = (SPEC.orbitRSearch + (SPEC.orbitR - SPEC.orbitRSearch) * post) * (1 - 0.10 * heat);
    const vOrb = SPEC.vSearch + (SPEC.v - SPEC.vSearch) * post;
    chopper.orbit += dt * (vOrb / Math.max(8, R));
    const tx = cx + Math.cos(chopper.orbit) * R, tz = cz + Math.sin(chopper.orbit) * R;
    // Hold the posture's height and climb only for rooftops or a player on a
    // tall roof — strictly bounded by realistic helicopter tactical ceiling
    // (~165 m AGL) so Air-1 never climbs to bomber altitudes.
    const localGround = groundYForChopper(tx, tz);
    const localRoof = roofYForChopper(tx, tz, 5);
    const maxCeilY = Math.max(localGround + 165, localRoof + 52);
    const needY = playerFastAir ? 0 : Math.min(maxCeilY, (P.pos.y || 0) + 1.4 + CHOP_FIRE_MARGIN + 18);
    const ty = Math.min(maxCeilY, Math.max(localGround + chopAgl(post), localRoof + chopRoofClear(), needY));
    const mdx = tx - chopper.pos.x, mdz = tz - chopper.pos.z;
    const md = Math.hypot(mdx, mdz);
    if (chopper.phase === "inbound") {
      const step = Math.min(md, SPEC.cruise * dt);
      if (md > 0.01) {
        const dxS = mdx / md * step, dzS = mdz / md * step;
        chopper.pos.x += dxS; chopper.pos.z += dzS;
        if (dt > 1e-4) { chopper.vx = dxS / dt; chopper.vz = dzS / dt; }
      }
      const vy = Math.max(-SPEC.climb * dt, Math.min(SPEC.climb * dt, ty - chopper.pos.y));
      chopper.pos.y += vy;
      if (md < 44 && Math.abs(chopper.pos.y - ty) < 22) {
        chopper.phase = "orbit";
        if (chopper.searchlight) { chopper.searchlight.setAim(cx, cz); chopper.searchlight.setVisible(true); }
        else { chopper.pool.position.set(cx, groundYForChopper(cx, cz) + 0.07, cz); chopper.pool.visible = true; chopper.cone.visible = true; }
      }
    } else {
      // HARD AIRSPEED CAP (<= SPEC.cruise): previously `(tx - pos) * lat` had
      // zero velocity ceiling, letting Air-1 rubber-band at 240-420 m/s beside
      // a B-2 or fighter jet. Now a helicopter can NEVER exceed real Vne.
      const lat = Math.min(1, dt * (vOrb / Math.max(R, 8)) * 1.6);
      let sx = mdx * lat, sz = mdz * lat;
      const sl = Math.hypot(sx, sz), maxStep = SPEC.cruise * dt;
      if (sl > maxStep && sl > 1e-4) { sx = sx / sl * maxStep; sz = sz / sl * maxStep; }
      chopper.pos.x += sx;
      chopper.pos.z += sz;
      if (dt > 1e-4) { chopper.vx = sx / dt; chopper.vz = sz / dt; }
      const dy = ty - chopper.pos.y;
      chopper.pos.y += Math.max(-SPEC.climb * dt, Math.min(SPEC.climb * dt, dy));
    }
    chopper.heading = Math.atan2(mdx, mdz);
    let yd = chopper.heading - chopper.group.rotation.y;
    while (yd > Math.PI) yd -= Math.PI * 2; while (yd < -Math.PI) yd += Math.PI * 2;
    chopper.group.rotation.y += yd * Math.min(1, dt * 2.8);
    // BANK IS THE TURN. heliOrbitBank is the coordinated angle for THIS speed and radius.
    const bank = chopper.phase === "orbit"
      ? -(CBZ.heliOrbitBank ? CBZ.heliOrbitBank(vOrb, R) : Math.atan((vOrb * vOrb) / (Math.max(1, R) * 9.81)))
      : Math.max(-0.16, Math.min(0.16, yd * 0.16));
    chopper.group.rotation.z += (bank - chopper.group.rotation.z) * Math.min(1, dt * 3);
    chopper.rotor.rotation.y += dt * 40;
    // NO FLY-THROUGH, kept explicit: the roof clamp above is a target, this is
    // the guarantee.
    {
      const bodyTop = roofYForChopper(chopper.pos.x, chopper.pos.z, 1);
      const gnd = groundYForChopper(chopper.pos.x, chopper.pos.z);
      if (bodyTop > gnd + 0.5 && chopper.pos.y < bodyTop + chopRoofClear()) chopper.pos.y = bodyTop + chopRoofClear();
    }
    if (chopper.phase !== "orbit") return;
    // Volumetric searchlight tracks from Air-1's belly gimbal toward the player
    // with real building/wall/roof occlusion. Kill the TFO and it stops tracking.
    const optics = !crewLost("Tactical Flight Officer");
    if (chopper.searchlight) {
      const originW = chopLampOrigin();
      const btx = optics ? P.pos.x : chopper.searchlight.aimX;
      const btz = optics ? P.pos.z : chopper.searchlight.aimZ;
      chopper.searchlight.update(originW, btx, btz, optics ? (0.8 + stars * 0.18) : 0, dt, chopper.group, stars * 0.2);
      chopper.spotR = chopper.searchlight.spotR;
      chopper._beamY = chopper.searchlight.hitY;
      chopper._beamOccluded = chopper.searchlight.occluded;
    }
    // PAINTED: the chopper relays your position → feeds last-known + lets cops see.
    // Door gunner ONLY opens fire when descended into realistic close-support
    // firing envelope (chopperCanFire enforces maxFireDy, slant gunRange, depression).
    if (CBZ.cityChopperPaints && CBZ.cityChopperPaints() && !P.dead) {
      g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now };
      // (a voice first, a burst beside you, then short ones; and it leaves you to the
      // army's gunship when that is there: one rule, city/armyhunt.js air)
      const ROE = CBZ.armyEyes && CBZ.armyEyes.air; if (ROE && stars >= 4) ROE.spot("police", chopper.pos);
      if (stars >= 4 && (!heliCrewOn() || crewHasAlive("Door Gunner"))) {
        chopper.shootCD -= dt;
        if (chopper.shootCD <= 0) {
          const muzzle = chopDoorMuzzle(P);
          if (chopperCanFire(P, muzzle) && (!ROE || ROE.may("gun", "police"))) {
            chopperFire(muzzle);
            if (!(chopper._burst > 0)) chopper._burst = 2 + ((rng() * 2) | 0);
            chopper._burst--;
            chopper.shootCD = chopper._burst > 0 ? 0.22 : ROE ? ROE.gap("gun", "police") : 0.9 + rng() * 0.6;
          } else {
            chopper.shootCD = 0.25; // wait to descend into firing envelope
          }
        }
      }
    } else if (chopper.shootCD > 0) chopper.shootCD -= dt;
  }
  function chopperFire(muzzle) {
    const P = CBZ.player; if (!P || P.dead || !chopper) return;
    // Do not fire from a helicopter while the suspect holds a live hostage
    if (CBZ.cityHostageDeters && CBZ.cityHostageDeters(chopper, (CBZ.city && CBZ.city.playerActor) || P, { chopper: true })) return;
    const m = muzzle || chopDoorMuzzle(P);
    if (!chopperCanFire(P, m)) return;
    const from = { x: m.x, y: m.y, z: m.z };
    const py = (P.pos.y || 0) + 1.3;
    const rng3 = Math.hypot(from.x - P.pos.x, from.y - py, from.z - P.pos.z);
    const spread = Math.max(1.8, rng3 * 0.014);
    const ox = (rng() - 0.5) * spread, oz = (rng() - 0.5) * spread;
    const hitP = Math.max(0.08, Math.min(0.42, 0.42 * (55 / Math.max(55, rng3)))) * (CBZ.armyEyes && CBZ.armyEyes.air ? CBZ.armyEyes.air.aim("police") : 1);
    const hitRoll = rng() < hitP;
    if (CBZ.tracer) CBZ.tracer(from, hitRoll ? { x: P.pos.x, y: py, z: P.pos.z } : { x: P.pos.x + ox, y: py, z: P.pos.z + oz },
      { muzzleScale: 1.2, hit: hitRoll, shooter: chopper, weapon: "carbine", targetActor: P });
    if (CBZ.gunVoice) CBZ.gunVoice("carbine", Math.hypot(from.x - P.pos.x, from.z - P.pos.z), from.x, from.z);
    else if (CBZ.sfx) CBZ.sfx("report");
    CBZ.cityGunshot(chopper.pos.x, chopper.pos.z, chopper, 70);
    if (hitRoll && CBZ.cityHurtPlayer) {
      // (the man at the door did it, or whoever else is aboard: he has a name, and his round a way to you)
      const c = chopper.crew.find((q) => /gunner/i.test(q.job) && q.actor && !q.actor.dead) || chopper.crew.find((q) => q.actor && !q.actor.dead);
      CBZ.cityHurtPlayer(8 + rng() * 6, chopper.pos.x, chopper.pos.z, "shot from a police chopper", rng() < 0.02, c ? c.actor : "a police helicopter", false, { kind: "bullet", origin: from, wkey: "carbine", car: chopper });
    }
  }
  CBZ.cityClearChopper = despawnChopper;

  // ---- NPC offender registry (the city polices its own) -------------------
  CBZ.cityNpcOffense = function (ped, heat, type) {
    if (!ped || ped.dead || ped.isPlayer) return;
    // At sea the incident must reach a dispatcher first.
    if (ped._pirCrew?.raid && !ped._pirCrew.reported || ped._marinePolice) return;
    // (one of the state's own is not a wanted man to an officer: peds.js stateMan)
    if (CBZ.cityStateMan && CBZ.cityStateMan(ped)) return;
    ped.npcHeat = (ped.npcHeat || 0) + (heat || 10);
    ped.npcWanted = ped.npcHeat > 130 ? 3 : ped.npcHeat > 60 ? 2 : ped.npcHeat > 22 ? 1 : 0;
  };
  CBZ.cityRegisterCarSuspect = function (car) { if (car && carSuspects.indexOf(car) < 0) carSuspects.push(car); };
  // cop (optional): the officer making it. THE ONE ARREST PIPELINE
  // (city/custody.js): his hands cuff him (CBZ.verbs.cuff, on the ground if he
  // is down), the gun is bagged, he is patted down, walked to a cruiser that
  // pulls up, put in the back, and driven off; a detainee from the cuffs on.
  // This used to cuff him, knock him down for a count and let him walk on.
  CBZ.cityNpcArrest = function (ped, cop) {
    if (!ped || ped.dead) return false;
    const CU = CBZ.custody;
    if (!CU || !CU.take) return false;
    const j = CU.take(ped, { by: "police", verb: "arrest", officers: cop && !cop.dead ? [cop] : null, subdued: true });
    if (!j) return false;
    // the street ledger's heat is settled by the collar (the record keeps the charges)
    ped.npcHeat = 0; ped.npcWanted = 0; ped.rage = null; ped.alarmed = 0;
    return true;
  };

  // ---- the PRECINCT DESK (city/restrain.js's citizen-collar pipeline) -------
  // The station is Precinct 13 (games/police.js CBZ.cityPrecinct) when it is
  // standing; without it the law's intake desk fronts City Hall (falls back to
  // the bank, then any shop door). Revalidated against
  // the LIVE arena so a rebuilt world can't leave a stale point behind.
  let _station = null;
  CBZ.cityPoliceStation = function () {
    // on the islands the law has a building: the island's police station
    // (world/island_police.js), its front door on the street
    if (onIsles()) return CBZ.islandPolice && CBZ.islandPolice.station ? CBZ.islandPolice.station() : null;
    // THE PRECINCT (games/police.js, Precinct 13) is the city's police station
    // whenever it stands, wherever the world plan sited it: one record (its
    // kerb, door, walk-in path, booking desk, release step) for every reader
    const pc = CBZ.cityPrecinct ? CBZ.cityPrecinct() : null;
    if (pc) return pc;
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.shopLots || !A.shopLots.length) return null;
    // Before the streamed interior exists, the lot's actual door is still
    // a station. Never use the bank itself as a fallback dispatch point.
    const site = CBZ.cityPrecinctSite?.();
    if (site?.door) return site.door;
    if (_station && A.shopLots.indexOf(_station.lot) >= 0) return _station;
    const lot = A.shopLots.find((l) => l.kind === "cityhall")
      || A.shopLots.find((l) => l.kind === "bank")
      || A.shopLots.find((l) => l.building && l.building.door);
    const d = lot && lot.building && lot.building.door;
    if (!d) return null;
    _station = { x: d.x, z: d.z, lot };
    return _station;
  };
  // a turned-in suspect gets WALKED INSIDE: charges cleared off the street
  // ledger (same wipe as cityNpcArrest), then the body leaves play through the
  // door — the crowd pool's _parked off-board state, not a death (the city's
  // headcount only falls for corpses).
  CBZ.cityStationIntake = function (ped) {
    if (!ped || ped.dead) return false;
    // a body in custody goes through the door only when custody says so
    if (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(ped)) { if (CBZ.custody.blocked) CBZ.custody.blocked(ped, "intake"); return false; }
    ped.npcHeat = 0; ped.npcWanted = 0; ped.rage = null; ped.rampage = null;
    ped.armed = false; ped.weapon = null;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped);
    ped.controlled = false; ped.companion = false; ped.hostage = false;
    ped.surrender = false; ped.surrenderT = 0;
    ped._parked = true; ped.group.visible = false;
    ped.pos.set(-9999, 0, -9999); ped.target.set(-9999, 0, -9999); if (CBZ.bodyTeleported) CBZ.bodyTeleported(ped);
    ped.speed = 0; ped.state = "walk"; ped.path = null; ped.finalGoal = null; ped.mem = null;
    return true;
  };

  /* SOMEBODY RANG THE POLICE (city/keepers.js, a shop robbed by another man). It was a word to the ledger and nothing
     else: the man was wanted, and unless an officer stood within sixty metres of him nobody ever came to the shop.
     A call is somebody sent: the nearest car with its crew and nothing on, bar and siren, to the door; whoever of
     the beat is near enough, at a run; and with neither, a man out of the station. They ask which way he went and go
     and look; he is on the radio, so whoever meets him knows him.
       CBZ.cityPoliceCall({ x, z, ped, lot, last: () => ({x, z}) }) -> the call | null */
  const CALLS = [];
  function clearDutyCall() {
    if (CAREER.route && CBZ.fullMap?.waypoint?.() === CAREER.route)
      CBZ.fullMap.clearWaypoint?.();
    CAREER.call = CAREER.route = null;
    CAREER.onScene = 0;
  }
  function serviceCall() {
    const q = CAREER.call;
    if (!q) return;
    if (!CALLS.includes(q) || q.serviced || CBZ.player.dead) { clearDutyCall(); return; }
    // Only credit a response on foot to a live incident. Standing by
    // one's own phone call, repeated requests and flyovers earn nothing.
    const P=CBZ.player;
    if (P.driving || P._aircraft || g.wanted || Math.hypot(P.pos.x-q.x,P.pos.z-q.z)>12) {
      CAREER.onScene=0;
      return;
    }
    if (++CAREER.onScene < 5) return;
    q.serviced=true;
    if (q.crash || q.body || q.alarm || q.suspectId!=null) {
      F_().credit(POLICE_ID,"orders",1);
      F_().credit(POLICE_ID,"served",30);
    }
    clearDutyCall();
  }
  function dispatchFor(c) {
    const p = CBZ.player.pos, district = CBZ.landAt?.(c.pos.x,c.pos.z);
    let best=null, d=Infinity;
    for (const q of CALLS) {
      if (q.serviced || q.actor?.isPlayer || q.actor === CBZ.player || (district && CBZ.landAt(q.x,q.z) !== district)) continue;
      const x = q.x-p.x, z = q.z-p.z, r = x*x + z*z;
      if (r < d) { best=q; d=r; }
    }
    return best;
  }
  CBZ.cityPoliceCall = function (o) {
    if (!o || !econ() || !(o.x === o.x) || CBZ.net && CBZ.net.noSim && CBZ.net.noSim() || CBZ.regimes && CBZ.regimes.policeAllowed && !CBZ.regimes.policeAllowed()) return null;
    if (o.ped && LAW.radio) LAW.radio(o.ped);
    for (const q of CALLS) if (q.suspectId === (o.suspectId ?? null) && Math.hypot(q.x - o.x, q.z - o.z) < 25) return q;
    if (CALLS.length >= (o.suspectId != null ? 8 : 2)) return null;
    const call = { x: o.x, z: o.z, ped: o.ped || null, lot: o.lot || null, body: o.body || null, last: o.last || null, alarm: !!o.alarm, crash: o.crash || null, t: 0, men: [], unit: null, asked: false };
    call.suspectId = o.suspectId ?? null;
    call.actor = o.actor || null;
    const country = CBZ.landAt?.(o.x, o.z);
    const local = c => !country || !c.pos || (c._lawOrigin || CBZ.landAt?.(c.pos.x,c.pos.z)) === country;
    const assign = c => {
      if (call.suspectId != null) { c._fugitiveId = call.suspectId; c._fugitive = call.actor; }
      c._call = call; c._callWay = null; call.men.push(c);
    };
    let unit = null, ud = 420;
    for (const c of _patrolCars) { if (!c || c.dead || c.player || c._unitResp || c._pursuit || !local(c) || crewIn(c) <= 0) continue; const d = Math.hypot(c.pos.x - o.x, c.pos.z - o.z); if (d < ud) { ud = d; unit = c; } }
    if (!unit && o.dispatch && forcePool >= 2) unit = CBZ.responseFleet?.take(false,o.x,o.z);
    const L = [];
    if (!((g.wanted | 0) >= 2)) for (const c of CBZ.cityCops) { if (!c || c.dead || !c.ambient || c.swat || c.giveUp || c.npcTarget || c.curTarget || c.gunstop || c._call || c._duty || c._post || c._custodyJob || c.searchT > 0 || !local(c)) continue; const d = Math.hypot(c.pos.x - o.x, c.pos.z - o.z); if (d < 150) L.push([d, c]); }
    L.sort(function (a, b) { return a[0] - b[0]; });
    for (const q of L.slice(0, unit ? 1 : 2)) { assign(q[1]); }
    /* OUT IN THE TOWNS (src/frontier/law.js) it is the sheriff's office of that town: its car when that is a drive, one
       of the two on its step when it is not. He goes back to his post after. */
    const FR = CBZ.frontier;
    if (!unit && FR && FR.lawSend && FR.lawSend(call)) call.car = true;
    if (!unit && !call.car && !L.length) {
      let best = null, bd = o.dispatch ? 100 : 400;
      for (const c of CBZ.cityCops) { if (!c || c.dead || c._office == null || !c._post || c.npcTarget || c.curTarget || c._call || c._custodyJob || !local(c)) continue; const d = Math.hypot(c.pos.x - o.x, c.pos.z - o.z); if (d < bd) { bd = d; best = c; } }
      if (best) { best._postWas = best._post; best._post = null; assign(best); L.push([bd, best]); }
    }
    if (unit) { call.unit = unit; unitCall(unit, call); }
    else if (!o.dispatch && !L.length && !call.car) sendNewOfficer(call);
    if (!call.unit && !call.men.length && !call.car && !call.want) return null;
    CALLS.push(call);
    return call;
  };
  function sendNewOfficer(call) {
    const c = spawnCop(false, false);
    if (c && c.pos) { c._call = call; c._callWay = null; call.men.push(c); }
    call.want = spawnSeen;      // (seen at the door: tickCalls asks again)
  }
  function tickCalls(dt) {
    for (let i = CALLS.length - 1; i >= 0; i--) {
      const q = CALLS[i]; q.t += dt;
      if (q.want && (q.askT = (q.askT || 0) - dt) <= 0) { q.askT = 0.5; sendNewOfficer(q); }
      const on = q.men.some(function (c) { return !c.dead && c._call === q; }) || !!(q.unit && q.unit._unitResp && q.unit._unitResp.call === q) || (q.car || q.want) && q.t < 110;
      if (!on && !(q.crash && q.crash.unit && !q.crash.home) || q.t > (q.crash ? 700 : 240)) { for (const c of q.men) if (c._call === q) callDone(c); CALLS.splice(i, 1); }
    }
  }
  // a car somebody else drove there (frontier/law.js) has arrived: its crew gets out, and the call is theirs
  CBZ.cityPoliceArrive = function (car, call) {
    if (!car || car._unitResp || crewIn(car) <= 0) return false;
    car._unitResp = { phase: "stop", call: call, t: 0, flashT: 0, seen: false, at: { x: call.x, z: call.z }, crew: [], lane: false, shotHit: false, reactT: 0.2, unbuckleT: 0, exitQ: null, exiting: 0 };
    car.ai = false; _responding.push(car); call.unit = car; call.car = false;
    return true;
  };
  // somebody has given himself up at a desk: whoever is nearest and free comes and takes him. The man on the step only when there
  // is nobody else; he goes back to it when it is over (the loop below).
  CBZ.cityPoliceFetch = function (at, r) {
    let c = null, bd = 1e9;
    for (const q of CBZ.cityCops) {
      if (!q || q.dead || q.ko > 0 || !q.pos || q._call || q._custodyJob || q._airPilot || q._swatPassenger) continue;
      const d = Math.hypot(q.pos.x - at.x, q.pos.z - at.z); if (d > r) continue;
      const w = d + (q._post ? 1000 : 0); if (w < bd) { bd = w; c = q; }
    }
    if (!c) return null;
    if (c._post) { c._postWas = c._post; c._post = null; }
    c.curTarget = CBZ.city.playerActor; c.sees = true;
    return c;
  };
  function callDone(c) { c._call = null; c._callAt = 0; c._callWay = null; c._callBest = null; c._callStuck = 0; c._callTry = 0; if (c._postWas) { c._post = c._postWas; c._postWas = null; } }
  // an officer on his way to it, and at it. -> true: that is what he does this frame
  /* A CRASH (city/crashscene.js): the two of a car stay as long as the wreck does, one at the tail of his car waving the
     street past, one with the drivers, and get back in when the lane is clear. */
  const _csH = { c: null, dt: 0, near: false, go: function (x, z, v) { const c = _csH.c; stepTo(c, x - c.pos.x, z - c.pos.z, v, _csH.dt, _csH.near); }, stand: function (y) { standIdle(_csH.c, y, _csH.dt, _csH.near); },
    // a step back with his eyes on you: he walks one way and looks the other
    back: function (x, z, v, y) { const c = _csH.c; _copStep.face = y; _copStep.strafe = true; try { rawStep(c, x - c.pos.x, z - c.pos.z, v, _csH.dt, _csH.near); } finally { _copStep.face = null; _copStep.strafe = false; } }, draw: function (why) { drawGun(_csH.c, why); }, holster: function (now) { holsterGun(_csH.c, now); } };
  CBZ.cityCopBoard = function (car, slot, cop) {
    if (!car || !cop || cop.dead) return false; cop._call = null; const i = CBZ.cityCops.indexOf(cop); if (i >= 0) CBZ.cityCops.splice(i, 1); if (cop._force) forcePool++; if (cop.group && cop.group.parent) cop.group.parent.remove(cop.group);
    // (the figure at the wheel again, as before they got out)
    if (car.occ) for (const st of car.occ.seats) if (st.slot === slot) { st.gone = false; st.ped = null; st.spawned = false; if (st.blob) st.blob.visible = true; } if (slot === "driver" && car._occDriver) car._occDriver.visible = true; if (slot === "shotgun" && car._occPass) car._occPass.visible = true; car._crewIn = true; return true;
  };
  CBZ.cityPoliceResume = function (car, men) {
    for (const c of men || []) if (c && !c.dead && CBZ.cityCops.indexOf(c) >= 0) { callDone(c); c.giveUp = true; c._returned = true; }          // (who did not make it back walks to the station)
    if (!car || car.dead || car.player || CBZ.cityCars.indexOf(car) < 0) return false; if (crewIn(car) <= 0) return false;
    if (car._unitResp) { car._unitResp.phase = "home"; unitStandDown(car); } car.abandoned = false; car.ai = true; car.reckless = false; car._pursuit = false; car.road = null; car._patrolCar = true; car.baseV = (TRP().cruise ? TRP().cruise[0] : 7) + 2.5; if (_patrolCars.indexOf(car) < 0) _patrolCars.push(car); if (CBZ.cityClearRouteDrive) CBZ.cityClearRouteDrive(car, true); return true;
  };
  function onCall(c, dt, near) {
    if (c._call.crash && CBZ.crashScene) { if (c._csCall !== c._call) { c._csCall = c._call; forceHolster(c); } _csH.c = c; _csH.dt = dt; _csH.near = near; if (CBZ.crashScene.officer(c, c._call.crash, dt, _csH)) return true; callDone(c); return true; }
    const q = c._call, dx = q.x - c.pos.x, dz = q.z - c.pos.z, d = Math.hypot(dx, dz);
    if (d > 3.2 && !c._callAt) {
      // (by the streets, as anybody walks: a straight line went through the houses in between)
      let W = c._callWay;
      if (!W && c._office != null && CBZ.frontier && CBZ.frontier.streetWay && d > 30) { try { W = CBZ.frontier.streetWay(c._office, c.pos.x, c.pos.z, q.x, q.z); } catch (e) { W = null; } if (W) { W.push({ x: q.x, z: q.z }); c._callWay = W; } }
      if (!W) { const A = arenaW(); W = c._callWay = A && CBZ.cityByCorners && d > 14 ? CBZ.cityByCorners(c.pos.x, c.pos.z, { x: q.x, z: q.z }, A) : [{ x: q.x, z: q.z }]; }
      while (W.length > 1 && Math.hypot(W[0].x - c.pos.x, W[0].z - c.pos.z) < (W[0].tight ? 0.7 : 2.4)) W.shift();
      // four seconds and he is where he was: a wall. Round it by the grid from where he stands; the third time he leaves it
      if ((c._callStuck = (c._callStuck || 0) + dt) > 4) {
        const w0 = c._callBest, stood = w0 && Math.hypot(c.pos.x - w0.x, c.pos.z - w0.z) < 4.5; c._callStuck = 0; c._callBest = { x: c.pos.x, z: c.pos.z };
        if (stood) c._callTry = (c._callTry | 0) + 1;
        if (c._callTry > 2) { callDone(c); return true; }
        if (stood) {
          const A = arenaW(), G = CBZ.navGrid, near0 = W[0]; W = null;
          if (G && G.plan && G.ready() && G.inWindow(c.pos.x, c.pos.z) && G.inWindow(near0.x, near0.z)) { try { const r = G.plan({ x: c.pos.x, y: c.pos.y || 0, z: c.pos.z }, { x: near0.x, y: 0, z: near0.z }, { actor: c }); if (r && r.length) W = r.map((w) => ({ x: w.x, z: w.z, tight: true })).concat(c._callWay.slice(1)); } catch (e) { W = null; } }
          c._callWay = W = W || (A && CBZ.cityByCorners && d > 5 ? CBZ.cityByCorners(c.pos.x, c.pos.z, { x: q.x, z: q.z }, A) : [{ x: q.x, z: q.z }]);
        }
      }
      stepTo(c, W[0].x - c.pos.x, W[0].z - c.pos.z, Math.min(5, c.baseSpeed * 1.05), dt, near);
      return true;
    }
    c._callAt = (c._callAt || 0) + dt;
    const v = q.lot && q.lot.building && q.lot.building.vendor;
    if (v && !v.dead) standIdle(c, Math.atan2(v.pos.x - c.pos.x, v.pos.z - c.pos.z), dt, near); else standIdle(c, c.group.rotation.y, dt, near);
    if (!q.asked && c._callAt > 0.8) {
      q.asked = true; copBark(c, q.alarm ? ["Police! Is anybody in here?", "Come out with your hands up!", "The alarm went off. Who's in here?"] : q.body ? (CBZ.theDead && CBZ.theDead.lies(q.body) && Math.hypot(q.body.pos.x - c.pos.x, q.body.pos.z - c.pos.z) < 9 ? ["We've got a body. Stay back, please.", "He's dead. Did anybody see what happened?", "Don't touch anything. The ambulance is on its way."] : ["Somebody called about a body, but there's nothing here.", "There's nothing here. Who called this in?"]) : q.lot ? ["Which way did he go?", "What did he look like? Which way?", "Is everybody okay in here?"] : ["Are you okay? Which way did they go?", "You're okay, they're gone. Which way did they go?"]);
      if (v && !v.dead && !v.surrender && CBZ.citySay) { const l = q.last && q.last(); setTimeoutCall(v, l); }
    }
    if (c._callAt > 5) {
      const l = q.last && q.last(), p = q.ped; callDone(c);
      if (l && p && !p.dead && !p.restraint && (p.npcWanted | 0) >= 1 && Math.hypot(l.x - c.pos.x, l.z - c.pos.z) < 220) goSearch(c, { x: l.x, z: l.z });
    }
    return true;
  }
  function setTimeoutCall(v, l) {
    if (l && l.x != null) { v.posePoint = 1.6; v._pointAt = { x: l.x, z: l.z }; if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(v, l.x, l.z, 1.6); }
    try { CBZ.citySay(v, l ? "That way! He's got my money!" : "He's gone. You missed him.", null, { secs: 2.6, force: true }); } catch (e) {}
  }

  function offenderCount() {
    let n = 0;
    const peds = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    if (peds) for (const p of peds) if (!p.dead && (p.npcWanted | 0) >= 1) n++;
    return n;
  }

  /* A GUNMAN'S ROUND THAT RUNS HIM OUT puts an officer on the floor, awake and
     bleeding, the same as anybody else on the street (systems/vitals.js),
     unless it found the head or the heart or he has taken too many. Yours kill
     him: that is the crime you are booked for. True = he is down and alive. */
  const _sdO = { kind: "bullet", zone: "", point: null, by: null, critical: true, cal: 1, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, noKill: true };
  function shotDown(cop, imp) {
    const V = CBZ.vitals, by = imp && imp.attacker;
    if (!V || !by || !by.pos || !imp.shot || imp.cause || imp.headshot || imp.byPlayer !== false || by === CBZ.city.playerActor) return false;
    if (cop._airPilot || cop._milPilot || cop._swatPassenger || cop._npcAttached || cop.inCar || cop._inUnitSeat) return false;   // (nobody drops out of a seat: he dies in it)
    _sdO.point = imp.point || null; _sdO.by = by; _sdO.cal = imp.cal || 1; _sdO.fromX = by.pos.x; _sdO.fromZ = by.pos.z;
    _sdO.dirX = cop.pos.x - by.pos.x; _sdO.dirZ = cop.pos.z - by.pos.z;
    cop.hp = 1;
    if (V.wound(cop, _sdO).outcome !== "dead") return true;
    cop.hp = 0; return false;
  }

  // damage a cop; killing one spikes player heat + drops the cop's gun
  CBZ.cityHurtCop = function (cop, dmg, imp) {
    if (!cop || cop.dead) return;
    if (imp && !imp.sheet && dmg > 0 && CBZ.riotShield) { const k = CBZ.riotShield.against(cop, imp.fromX, imp.fromZ, imp.shot ? "shot" : imp.cause, imp.attacker, imp); if (!(k > 0)) return; dmg *= k; }
    // ---- ARREST-FIRST SIGNALS (city-arrest-first): the player striking an
    // officer — bullet OR melee, even one the armor stops — marks THIS cop and
    // the whole force as FIRED UPON, which is what flips the arrest posture
    // lethal (see the hunt branch). Wounding an officer is also a reported
    // crime in its own right (a modest heat bump via the wanted.js report API,
    // throttled so an auto burst doesn't stack a report per pellet). Same
    // attribution rules as the kill branch below: an NPC attacker or an
    // explicit byPlayer:false never charges the player.
    {
      const attHit = imp && imp.attacker && imp.attacker.pos ? imp.attacker : null;
      const hitByPlayer = (imp ? imp.byPlayer !== false : true) && (!attHit || attHit === (CBZ.city && CBZ.city.playerActor));
      if (hitByPlayer && dmg > 0) {
        cop._firedUponT = copClock;
        g._copsFiredUponT = CBZ.now;
        // he felt it and saw who did it, so it is reported, unless this is the
        // blow that kills him (the killing below goes to whoever saw it)
        const lives = cop.hp - Math.max(0, dmg - Math.max(0, cop._armor | 0)) > 0;
        if (lives && CBZ.cityCrime && (CBZ.now - (g._copWoundT || 0)) > 1500) {
          g._copWoundT = CBZ.now;
          CBZ.cityCrime(25, { instant: true, law: true, x: cop.pos.x, z: cop.pos.z, type: "assault-officer" });
        }
      }
    }
    // ARMOR SOAK: a vest/plate carrier eats the first hits before flesh — this is
    // WHY a plated SWAT survives the opening burst. Drain the pool, then bleed any
    // overflow into hp. (No-op when the cop has no armor pool / armor.js absent.)
    if ((cop._armor | 0) > 0 && dmg > 0) {
      const soak = Math.min(cop._armor, dmg);
      cop._armor -= soak; dmg -= soak;
      if (dmg <= 0) {
        // shot stopped by armor — still react to the impact, but no flesh damage:
        // the plate takes it, the man still rocks back off it (a third of the round)
        if (imp && imp.point && shotOnRig(cop, imp, 0.35)) { /* CBZ.verbs.shot has him */ }
        else if (CBZ.body && imp) CBZ.body.hit(cop, { fromX: imp.fromX, fromZ: imp.fromZ, dir: imp.dir, force: Math.min(3, (imp.force || 2) * 0.35) });
        return;
      }
    }
    cop.hp -= dmg;
    if (cop.hp <= 0) {
      if (shotDown(cop, imp)) return;
      cop.dead = true; cop.deadT = 0;
      // A COMMANDER'S CHAIR STAYS EMPTY. Killing the Chief lapses the whole
      // department's stand-down order until a successor is appointed — see
      // §THE DEPARTMENT IS AN ORG WITH RUNGS. No-op for the other 99% of cops.
      if (cop._watch) watchLost(cop);
      // WHAT AN OFFICER LEAVES BEHIND — one call, city/morgue.js. These four
      // lines were the ONLY place in the game that stamped `_armorLoot`, which
      // is why a SWAT plate carrier was strippable off a cop shot by
      // cityHurtCop and unstrippable off the identical vest on a power.js
      // bodyguard or a militia soldier. The shared routine reads the officer's
      // OWN weapon field instead of re-deriving swat?SMG:Pistol (they are set
      // together at makeCop, and two constants describing one object drift),
      // and DEFERS the drop for a body with no resting place — an Air-1
      // crewman killed in his seat drops at the wreck, not in the sky.
      // Degrade-safe: no morgue.js and this is exactly what it always was.
      if (CBZ.cityDeathDrop) CBZ.cityDeathDrop(cop);
      else {
        if (cop._armorKit && cop._armorKit.length) cop._armorLoot = cop._armorKit.slice();
        if (CBZ.cityDropWeapon) {
          CBZ.cityDropWeapon(cop.pos.x, cop.pos.z, cop.weapon || (cop.swat ? "SMG" : "Pistol"), cop.ammo ?? 30, { y: cop.pos.y });
        }   // disarmed
        cop.armed = false; cop.weapon = null;
        if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(cop);
      }
      if (CBZ.gore) {
        let dir = imp && imp.dir ? { x: imp.dir.x || 0, z: imp.dir.z || 0 }
          : (imp && imp.fromX != null ? { x: cop.pos.x - imp.fromX, z: cop.pos.z - imp.fromZ } : null);
        const cCause = (imp && imp.cause) || (imp && imp.headshot ? "headshot" : "");
        const cLow = ("" + cCause).toLowerCase();
        const cBoom = cLow === "explosion";
        const cBled = cLow === "bled out";
        CBZ.gore(cop.pos.x, cop.pos.y + 1.0, cop.pos.z, {
          dir, amount: cBoom ? 1.8 : (imp && imp.headshot ? 1.3 : 1.0),
          head: !cBoom && !!(imp && imp.headshot), explosion: cBoom,
          actor: cop, imp: imp || null, cause: cCause,
          melee: imp && imp.melee ? imp.melee : undefined,
          exit: imp && imp.exit !== undefined ? imp.exit : undefined,
          player: false, lens: !cBled,
        });
      }
      let copRagged = cop._ragSlot != null && !(cop._bf && cop._bf.on);      // (in the solver's hands already: he dies in that fall)
      if (copRagged && CBZ.body && CBZ.body.phys) CBZ.body.phys(cop).down = 9999;
      // ONLY WHAT THROWS A BODY GETS THE LIMP VERLET ONE (a car, a blast: the
      // callers that pass a fling). A shot officer collapses in the one fall
      // (systems/bodyfall.js via the knockdown below), legs first, no spin.
      // (a round carries a fling too, for the old tumble)
      const copShot = !!(imp && (imp.wkey || imp.shot || imp.cal || imp.point));
      const copLaunch = !!(imp && imp.fling != null && imp.fling > 0 && !copShot);
      if (CBZ.cityRagdoll && imp && copLaunch) {
        let rx, ry, rz;
        if (imp.dir) { rx = imp.dir.x || 0; ry = imp.dir.y || 0; rz = imp.dir.z || 0; }
        else if (imp.fromX != null) { rx = cop.pos.x - imp.fromX; ry = 0; rz = cop.pos.z - imp.fromZ; }
        else { const ra = rng() * 6.28; rx = Math.cos(ra); ry = 0; rz = Math.sin(ra); }
        const rl = Math.hypot(rx, ry, rz) || 1;
        const rawForce = imp.force != null ? imp.force : 7;
        const mag = imp.cause === "explosion" ? 20 + Math.min(14, rawForce * 0.8) : Math.max(4.5, Math.min(18, rawForce * (imp.headshot ? 1.18 : 1)));   // (a blast throws an officer like anybody)
        copRagged = CBZ.cityRagdoll(cop, imp.point || null, { x: rx / rl, y: ry / rl, z: rz / rl }, mag);
      }
      if (CBZ.body && !copRagged && !copLaunch && CBZ.body.knockdown) {
        let kx = 0, kz = 0;
        if (imp && imp.dir) { kx = imp.dir.x || 0; kz = imp.dir.z || 0; }
        else if (imp && imp.fromX != null) { kx = cop.pos.x - imp.fromX; kz = cop.pos.z - imp.fromZ; }
        if (kx * kx + kz * kz < 1e-8) { const yw = cop.group ? cop.group.rotation.y : 0; kx = -Math.sin(yw); kz = -Math.cos(yw); }
        CBZ.body.knockdown(cop, { dir: { x: kx, z: kz }, force: imp && imp.force != null ? imp.force : 6, t: 9999,
          fall: CBZ.bodyFall && CBZ.bodyFall.roundOf(cop, imp, (imp && imp.cause) || (copShot ? "shot" : "")) });
      } else if (CBZ.body && !copRagged) {
        if (imp) CBZ.body.hit(cop, { fromX: imp.fromX, fromZ: imp.fromZ,
          dir: imp.dir, force: imp.force != null ? imp.force : 7,
          // An explicit zero is nuclear horizontal drag, not a request for the
          // generic explosion's four-unit vertical launch.
          fling: imp.fling != null ? imp.fling : 4 });
        else CBZ.body.hit(cop, { dir: { x: rng() - 0.5, z: rng() - 0.5 }, force: 4, fling: 5 });
      }
      // who killed the officer? the player → charged if anybody saw it; another
      // NPC → that NPC's offense; a cop / driverless car → nobody is charged.
      const att = imp && imp.attacker && imp.attacker.pos ? imp.attacker : null;
      const byPlayer = imp ? imp.byPlayer !== false : true;
      if (att && att !== CBZ.city.playerActor) { if (att.kind !== "cop" && CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, 140, "cop-killer"); }
      else if (byPlayer) {
        g._cityKillDetail = { cop: true, armed: true, victim: CBZ.cityBadgeName && CBZ.cityBadgeName(cop) || cop.name || "officer" };
        CBZ.city && CBZ.city.addKill();
        CBZ.city && CBZ.city.addRespect(8);
        // A DEAD OFFICER CALLS NOTHING IN. The killing is charged the way every
        // other killing is: whoever saw it (his partner, a passer-by, a cop down
        // the street) reports it, and wanted.js scores it as a cop-killing (caps
        // at 4★ for a lone act). A gunshot is heard on its own ("shots-fired").
        // Done where nobody saw, it is not on you, which is what lets his
        // uniform be worn at all. (It used to go straight to the stars.)
        const PP = CBZ.player;
        if (CBZ.cityCrime && PP && PP.pos) CBZ.cityCrime(9999, { x: PP.pos.x, z: PP.pos.z, type: "_copkill", victim: cop });
      }
    } else if (imp && (imp.point || imp.shot) && shotOnRig(cop, imp, 1)) {
      // a round into a living officer: zone, caliber and steps on his rig
    } else if (CBZ.body && imp) CBZ.body.hit(cop, { fromX: imp.fromX, fromZ: imp.fromZ, dir: imp.dir, force: imp.force || 3 });
  };
  // CBZ.verbs.shot for an officer (false = no rig: the caller's body impulse)
  const _copShot = { point: null, dir: null, fromX: 0, fromZ: 0, cal: 1, wkey: "", dist: 0, share: 1, head: false, power: 1 };
  function shotOnRig(cop, imp, power) {
    const V = CBZ.verbs;
    if (!V || !V.shot) return false;
    _copShot.point = imp.point || null; _copShot.dir = imp.dir || null;
    _copShot.fromX = imp.fromX; _copShot.fromZ = imp.fromZ;
    _copShot.cal = imp.cal || 1; _copShot.wkey = imp.wkey || ""; _copShot.dist = imp.dist || 0;
    _copShot.share = imp.share || 1; _copShot.head = !!imp.headshot; _copShot.power = power;
    return V.shot(cop, _copShot);
  }

  // GTA wanted-tier ramp: how many of the responders to you should be SWAT/NOOSE.
  // 0-1★ none, 2★ a token, 3★ a chunk, 4★ most, 5★ nearly the whole heavy column —
  // the rare top star drowns you in armoured units (a brutal crescendo).
  const SWAT_FRAC = [0, 0, 0.12, 0.45, 0.7, 0.95];

  // ============================================================
  //  PATROL CRUISERS (police-patrol-cars) — a small, capped pool of black-and-
  //  white units that CRUISE the streets on the normal lane AI, marked
  //  _patrolCar so they ride vehicles.js order-37 like any car (no bespoke
  //  driving). They are CARS in CBZ.cityCars, never cop peds in CBZ.cityCops, so
  //  they NEVER touch liveCops()/the finite-force pool — they're pure visible
  //  presence on top of the foot beat. They reuse the EXACT cruiser look the
  //  roadblock uses (cruiserModel() + rbDecorate over cityMakeCar). Seeded toward
  //  UNDER-COVERED districts so the police presence spreads across the whole map
  //  (cops-weighted via the arena's copBeatPoint), not just downtown.
  //  WHY: you should SEE the police rolling the city, lights cresting a block,
  //  not just teleporting in when you offend. A patrolling cruiser is the
  //  baseline that makes a chase read as the same force turning on you.
  // ============================================================
  const _patrolCars = [];
  function patrolCap() {
    if (!(CBZ.CONFIG && CBZ.CONFIG.CITY_PATROL_CARS)) return 0;
    let cap = (CBZ.CITY && CBZ.CITY.patrolCars != null) ? (CBZ.CITY.patrolCars | 0) : 4;
    if (onIsles()) cap = Math.min(cap, 2);          // an island town runs a unit or two
    // weak-GPU governor: fewer driving cruisers (same discipline as traffic.js)
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    if (q <= 1) cap = Math.min(cap, 1);
    else if (q === 2) cap = Math.min(cap, 3);
    return Math.max(0, cap);
  }
  // a cruiser is still a presentable patrol unit (drop wrecks/burners from the
  // pool so a smoking hulk never counts as "on patrol").
  function patrolUsable(c) {
    return !!(c && !c.dead && !c.player && !c._exploded && !c._onFire && !c._smoking &&
      !c.abandoned && (c.crumple || 0) < 0.4);
  }
  // how MANY of our live patrol cars are currently near a point — used so we seed
  // the NEXT cruiser into an UNDER-covered spot, not on top of one already there.
  function patrolNear(x, z, rad2) {
    let n = 0;
    for (const c of _patrolCars) { if (!patrolUsable(c)) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz < rad2) n++; }
    return n;
  }
  // choose a seed road point biased to cops-heavy districts (copBeatPoint follows
  // the money) AND away from where a cruiser already patrols (under-covered). Min
  // FLOOR: every district can still be picked even if its cops weight is low, so
  // the outskirts aren't left wholly unpatrolled. Falls back to randomRoadPoint.
  function patrolSeedPoint(A) {
    const beat = CBZ.frontier && CBZ.frontier.lawBeat ? CBZ.frontier.lawBeat(patrolNear) : null;    // (the town you are in has none on its rounds)
    if (beat) return beat;
    let best = null, bestCover = 1e9;
    for (let t = 0; t < 6; t++) {
      const p = (A.copBeatPoint ? A.copBeatPoint() : (A.randomRoadPoint ? A.randomRoadPoint() : null));
      if (!p) continue;
      const cover = patrolNear(p.x, p.z, 90 * 90);          // how covered this spot already is
      if (cover < bestCover) { bestCover = cover; best = p; }
      if (cover === 0) break;                                // an empty district — take it
    }
    return best || (A.randomRoadPoint ? A.randomRoadPoint() : null);
  }
  // snap a seed point onto the nearest drivable road segment so the cruiser binds
  // to lane AI immediately (vehicles.js order-37 needs c.road/lane/dirSign set).
  function nearestRoadSeg(A, x, z) {
    if (!A.roads || !A.roads.length) return null;
    let best = null, bd = 1e9;
    for (const r of A.roads) {
      // full 2D distance to the nearest point ON the segment: clamp the ALONG
      // coordinate to ±len/2 so a parallel road across town isn't picked just
      // because it shares the cross-coordinate.
      const half = (r.len || 0) / 2;
      let dx, dz;
      if (r.vertical) { dx = x - r.x; dz = z - Math.max(r.z - half, Math.min(r.z + half, z)); }
      else { dz = z - r.z; dx = x - Math.max(r.x - half, Math.min(r.x + half, x)); }
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  function spawnPatrolCar(A) {
    if (!CBZ.cityMakeCar) return null;
    // ON THE ISLANDS A UNIT PULLS OUT OF THE STATION YARD: one of the cruisers
    // parked at the island's police station (world/island_police.js) is put
    // on the street it fronts and drives off on the lane AI
    if (onIsles() && CBZ.islandPolice && CBZ.islandPolice.takeCruiser) {
      const yc = CBZ.islandPolice.takeCruiser();
      if (yc) {
        const yr = nearestRoadSeg(A, yc.pos.x, yc.pos.z);
        if (!yr) return null;
        const dir = rng() < 0.5 ? 1 : -1;
        yc.road = yr; yc.lane = laneCenterP(yr, dir, 0); yc.dirSign = dir; yc.laneIdx = 0; yc.vertical = yr.vertical;
        yc.baseV = (TRP().cruise ? TRP().cruise[0] : 7) + 2.5;
        yc.v = 1.5; yc.reckless = false; yc.ai = true; yc.owned = false;
        yc._propParked = false; yc._parkX = yc._parkZ = yc._parkH = null;
        yc._patrolCar = true; yc._crewIn = true;
        _patrolCars.push(yc);
        return yc;
      }
      return null;                                         // no unit in the yard: none on the street
    }
    const p = patrolSeedPoint(A); if (!p) return null;
    const r = nearestRoadSeg(A, p.x, p.z); if (!r) return null;
    const dir = (p.vertical != null ? p.vertical : r.vertical) ? (rng() < 0.5 ? 1 : -1)
                                                               : (rng() < 0.5 ? 1 : -1);
    const laneIdx = (rng() * lanesPerDirP(r)) | 0;
    const lane = laneCenterP(r, dir, laneIdx);
    // (a highway out there is three kilometres long, and its middle is not where he was asked for)
    const along = p.beat ? (r.vertical ? p.z - r.z : p.x - r.x) : (rng() - 0.5) * Math.min(r.len * 0.8, 120);
    const x = r.vertical ? r.x + lane : r.x + along;
    const z = r.vertical ? r.z + along : r.z + lane;
    const heading = r.vertical ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    // never put on a street somebody is looking at: the next beat tries another
    if (CBZ.unseen && !CBZ.unseen({ x: x, z: z, r: 2.6, h: 1.8 })) return null;
    const c = CBZ.cityMakeCar(x, z, heading, r.vertical, cruiserModel(), 0.28);
    if (!c) return null;
    // dress it as a black-and-white (guarded — rbDecorate no-ops on a box rig)
    try { if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(c, rbDecorate); else rbDecorate(c); } catch (e) { /* box rig / headless — skip livery, still drives */ }
    // routine patrol = lightbar DARK (not responding). The flash is reserved for
    // an active roadblock/response, so a cruising unit reads as on-the-beat, not
    // mid-call. (rbUpdate only flashes RB.cars, never our patrol pool, so these
    // stay dark unless we ever wire a response.)
    if (c._rbBar) { if (c._rbBar.red) c._rbBar.red.visible = false; if (c._rbBar.blue) c._rbBar.blue.visible = false; if (c._rbBar.mid) c._rbBar.mid.visible = false; }
    // bind to lane AI exactly like an ambient car
    c.road = r; c.lane = lane; c.dirSign = dir; c.laneIdx = laneIdx;
    c.baseV = (TRP().cruise ? TRP().cruise[0] : 7) + 2.5;   // a steady patrol pace
    c.v = c.baseV * 0.6; c.reckless = false; c.ai = true;
    c._patrolCar = true;                                    // tag (excluded from any cop accounting)
    c._crewIn = true;                                       // its officers are the figures in the seats (A CRUISER IS ITS CREW)
    CBZ.responseFleet?.patrolCar(c);
    _patrolCars.push(c);
    return c;
  }
  // Fill vacant beat positions while calm and prune wrecked/dead units from the
  // registry (the CAR itself is reaped by vehicles.js; we only drop our handle).
  function maintainPatrolCars(A) {
    if (!A) return;
    // prune
    for (let i = _patrolCars.length - 1; i >= 0; i--) {
      const c = _patrolCars[i];
      if (!c || c.dead || c._reap || c._exploded || CBZ.cityCars.indexOf(c) < 0) { _patrolCars.splice(i, 1); continue; }
      // a badly crumpled/burning cruiser stops being "on patrol" — release the
      // handle so a fresh one tops the pool back up (the wreck lives on as traffic
      // debris until vehicles.js reaps it).
      if (!patrolUsable(c)) { c._patrolCar = false; _patrolCars.splice(i, 1); }
    }
    // (Frontier's towns are two kilometres apart: the car that goes round this one is not one of the city's)
    const cap = patrolCap() + (CBZ.frontier && CBZ.frontier.lawBeat && patrolCap() && CBZ.frontier.lawBeat(patrolNear) ? 1 : 0);
    // a unit's crew are officers (they get out as the force's own when it is
    // called): a department with nobody left in reserve puts no new car out
    if (!(g.wanted>0) && !CBZ.netFugitives?.().length && _patrolCars.length < cap && forcePool > 0 && CBZ.responseFleet?.patrolRoom(cap) !== false) spawnPatrolCar(A);   // one per maintain beat (1.1s) — eases them in
  }
  // local lane geometry mirrors (vehicles.js/traffic.js use the same CBZ.CITY.traf).
  // ROAD-AWARE: lanesPerDirP(r) / laneCenterP(r,dir,idx) read the road's real
  // cross-section (3+3 + median) via CBZ.roadLanes; guard-called fallback keeps
  // the old global-2-lane math for roads with no per-road data.
  function TRP() { return (CBZ.CITY && CBZ.CITY.traf) || {}; }
  function lanesPerDirP(r) { return CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(r) : Math.max(1, (TRP().lanesPerDir != null ? TRP().lanesPerDir : 2) | 0); }
  function laneCenterP(r, dir, idx) { return CBZ.roadLaneCenter(r, dir, idx); }
  // reset hook: clear the registry on a fresh run (the cars themselves are
  // disposed by vehicles.js clearCars). Called from clearCityCops.
  function patrolCarsReset() { CBZ.responseFleet?.reset(); for (const c of _patrolCars) if (c) c._patrolCar = false; _patrolCars.length = 0; }

  // ============================================================
  //  SWAT VAN (city-swat-van) — at 4★+ the heavy units leave the physical
  //  precinct AS A UNIT.  A named driver and up to three named passengers are
  //  seated in a real cityCars van, the normal lane AI drives it across town,
  //  and the team deploys only after that same van reaches the suspect.  No
  //  vehicle or officer is created around the player.  Destroying the van on
  //  the way forces its living occupants out at the wreck; stealing it does
  //  the same.  The finite-force pool therefore remains literal at every stage.
  // ============================================================
  /* The vehicle is the armoured rescue truck (city/emergencykit.js
     "bearcat": 6.6 m of plate steel on a heavy chassis, POLICE / SWAT, its
     own light rig). The old one was the cargo van with five black slabs and
     a placard glued to it (dressSwatVan); that is deleted. The bar is found
     by name like every unit's (rbDecorate). */
  const SWAT_VAN_FALLBACK = { name: "SWAT Armored Truck", value: 12000, rarity: 0.55, color: 0x15181b, body: "truck", detailStyle: "bearcat", s: 1 };
  function swatVanModel() {
    const EK = CBZ.emergencyKit;
    return (EK && EK.models && EK.models.bearcat) || SWAT_VAN_FALLBACK;
  }
  CBZ.citySwatModel = swatVanModel;
  let swatVan = null, swatVanCD = 0, svFlashT = 0;
  function seatSwat(cop, van, driver) {
    cop._swatPassenger = van;
    cop._swatDriver = !!driver;
    cop.inCar = true; cop.speed = 0; cop.sees = false;
    cop.curTarget = null; cop.npcTarget = null;
    cop.group.visible = false;
    if (driver) van.npcDriver = cop;
  }

  function deployOneSwat(van, i) {
    const team = van && van._swatTeam;
    if (!team || i < 0 || i >= team.length) return false;
    const cop = team[i];
    if (!cop || cop.dead || cop._swatPassenger !== van) return false;
    const h = van.heading || 0;
    const bx = -Math.sin(h), bz = -Math.cos(h);             // rear of van
    const px = Math.cos(h), pz = -Math.sin(h);              // right side
    const L = ((van.dims && van.dims.length) || 6.6) * 0.5;
    const back = L + 1.0 + (i >> 1) * 1.15;
    const side = (i & 1 ? 1 : -1) * (0.85 + (i >> 1) * 0.35);
    const gx = van.pos.x + bx * back + px * side;
    const gz = van.pos.z + bz * back + pz * side;
    const gy = CBZ.floorAt ? (+CBZ.floorAt(gx, gz, (van.pos.y || 0) + 0.5) || 0) : (van.pos.y || 0);
    cop._swatPassenger = null; cop._swatDriver = false; cop.inCar = false;
    cop.state = "fight"; cop.pause = 0.18;
    // out by a door of the cab; set down behind the van only where the door has nobody near enough to watch it
    const S = CBZ.carSeats && CBZ.carSeats.of(van), s = S && S.seats[i % S.seats.length], out = function () { cop._exitingCar = false; };
    let door = false; if (s && CBZ.boardingAlight) { cop.pos.copy(van.pos); cop.group.visible = true; cop._exitingCar = true; try { door = !!CBZ.boardingAlight(cop, van, s.id, { hurry: true, leaveOpen: true, onDone: out, onAbort: out }); } catch (e) { door = false; } }
    if (!door) { out(); cop.pos.set(gx, gy, gz); if (CBZ.bodyTeleported) CBZ.bodyTeleported(cop); cop.group.visible = true; }
    cop.shootCD = Math.max(cop.shootCD || 0, 0.30 + rng() * 0.25);
    cop.curTarget = cop._fugitiveId!=null ? cop._fugitive : CBZ.city && CBZ.city.playerActor; cop.sees = false;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(cop);
    return true;
  }

  function deploySwatTeam(van, forced) {
    if (!van || van._swatDeployed) return 0;
    van._swatDeployed = true; van.ai = false; van.v = 0;
    const team = van._swatTeam || [];
    let n = 0;
    for (let i = 0; i < team.length; i++) if (deployOneSwat(van, i)) n++;
    van.npcDriver = null;
    if (n && !forced && CBZ.city && CBZ.city.note && CBZ.player &&
        Math.hypot(van.pos.x - CBZ.player.pos.x, van.pos.z - CBZ.player.pos.z) < 90) {
      CBZ.city.note("A SWAT van just pulled up.", 2.2);
    }
    return n;
  }

  // One van at a time, on the maintain beat (1.1s). It starts at the nearest
  // drivable lane to the precinct door and carries the real roster officers.
  function maintainSwatVan(stars) {
    if (!(CBZ.CONFIG && CBZ.CONFIG.CITY_SWAT_VAN)) return;
    if (!forceHas("swat")) return;      // no lieutenant, no entry team (see COP_LADDER)
    if (swatVanCD > 0) swatVanCD -= 1.1;
    if (swatVan && (swatVan.dead || swatVan._exploded || swatVan.player || CBZ.cityCars.indexOf(swatVan) < 0)) {
      deploySwatTeam(swatVan, true); swatVan = null;
    }
    if (g.state !== "playing" || swatVan || swatVanCD > 0) return;
    const guest = stars>=4 && CBZ.jurisdiction?.canDeploy()!==false ? null :
      CBZ.netFugitives?.().find(q=>q.wanted>=4 && (CBZ.landAt?.(q.x,q.z)||"republic")==="republic");
    if (guest) stars=guest.wanted;
    else if (stars < 4 || CBZ.jurisdiction?.canDeploy() === false) return;
    if (!CBZ.cityMakeCar || forcePool < 2) return;
    const A = arenaW(); if (!A || !A.randomRoadPoint) return;
    const swatTarget = Math.round((g.cityCopTarget || 0) * (SWAT_FRAC[Math.min(5, stars)] || 0));
    if (!guest && liveSwat() >= swatTarget) return;
    const P = guest?.actor || CBZ.player;
    const station = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
    if (!station) return;                                  // no precinct, no magic van
    const r = nearestRoadSeg(A, station.x, station.z); if (!r) return;
    // Face whichever lane direction initially reduces distance to the suspect.
    const posAlong = r.vertical ? station.z - r.z : station.x - r.x;
    const targetAlong = r.vertical ? P.pos.z - r.z : P.pos.x - r.x;
    const dir = targetAlong >= posAlong ? 1 : -1;
    const lane = laneCenterP(r, dir, lanesPerDirP(r) - 1);   // curb (outer) lane
    const half = (r.len || 0) / 2;
    const along = Math.max(-half * 0.8, Math.min(half * 0.8, posAlong));
    const x = r.vertical ? r.x + lane : r.x + along;
    const z = r.vertical ? r.z + along : r.z + lane;
    const heading = r.vertical ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const reserve = CBZ.responseFleet?.exists();
    // a new van is not made in anybody's sight (the next beat asks again)
    if (!reserve && CBZ.unseen && !CBZ.unseen({ x: x, z: z, r: 3.4, h: 3 })) return;
    const van = reserve ? CBZ.responseFleet.take(true,P.pos.x,P.pos.z) : CBZ.cityMakeCar(x, z, heading, r.vertical, swatVanModel(), 0.2);
    if (!van) return;
    if (!reserve) try { if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(van, rbDecorate); else rbDecorate(van); } catch (e) { /* the bar is cosmetic — never lose the van */ }
    van.road = r; van.lane = lane; van.dirSign = dir;
    van.laneIdx = lanesPerDirP(r) - 1; van.vertical = !!r.vertical;
    van.baseV = Math.max(13, ((TRP().cruise && TRP().cruise[1]) || 12) + 2);
    van.v = 0; van.ai = true; van.reckless = false; van._swatVan = true;
    van._swatPhase = "enroute"; van._swatAge = 0;
    // Keep immutable dispatch evidence on the record.  Apart from making the
    // response easy to audit, this prevents later systems from treating a van
    // that happened to pass the player as if it had magically spawned there.
    van._swatOrigin = { x: van.pos.x, z: van.pos.z, stationX: station.x, stationZ: station.z };
    van._fugitiveId = guest?.id;
    van.destX = P.pos.x; van.destZ = P.pos.z;
    swatVan = van; swatVanCD = 42 + rng() * 26;
    van._swatTeam = [];
    if (reserve) {
      van.road=null;van._fugitive=guest?.actor;
    }
    // One officer boards at a time, and none before the next one is ready
    // (muster above): four made in the van's step were half a second.
    van._swatPhase="boarding";van._nextSeat=.18;van.ai=false;
  }
  function addSwatOfficer(v,A) {
    const cop=makeCop(v.pos.x,v.pos.z,true,false);
    cop._force=true;forcePool--;
    A.root.add(cop.group);
    CBZ.cityCops.push(cop);
    if(v._fugitiveId!=null){cop._fugitiveId=v._fugitiveId;cop._fugitive=v._fugitive;}
    seatSwat(cop,v,!v._swatTeam.length);
    v._swatTeam.push(cop);
  }
  // Per-frame: flash the bar, keep its destination current at a sane cadence,
  // and open the rear doors only after the vehicle physically gets close.
  function updateSwatVan(dt) {
    const v = swatVan;
    if (!v) return;
    if (v.dead || v._exploded || v.player || CBZ.cityCars.indexOf(v) < 0) {
      deploySwatTeam(v, true); swatVan = null; return;
    }
    if (v._rbBar) {
      svFlashT += dt;
      if (CBZ.emergencyKit) CBZ.emergencyKit.flash(v._rbBar, svFlashT);
      else { const on = ((svFlashT * 5) | 0) & 1; if (v._rbBar.red) v._rbBar.red.visible = !!on; if (v._rbBar.blue) v._rbBar.blue.visible = !on; }
    }
    if (v._swatPhase === "boarding") {
      if ((v._nextSeat-=dt)>0) return;
      const A=arenaW();
      if(!A)return;
      if (forcePool>0 && v._swatTeam.length<4 && !ready(true)) return;
      v._nextSeat=.28;
      if (forcePool>0 && v._swatTeam.length<4) addSwatOfficer(v,A);
      if (v._swatTeam.length<4 && forcePool>0) return;
      if (!v.npcDriver || v.npcDriver.dead) {deploySwatTeam(v,true);swatVan=null;return;}
      v.ai=true;v._swatPhase="enroute";
      if (v._fleetId) CBZ.responseFleet.route(v,v.destX,v.destZ);
      return;
    }
    if (v._swatPhase === "enroute") {
      v._swatAge = (v._swatAge || 0) + dt;
      v._swatRetarget = (v._swatRetarget || 0) - dt;
      if (v._swatRetarget <= 0) {
        v._swatRetarget = 1.2;
        const p = v._fugitiveId!=null ? CBZ.netRemoteActor?.(v._fugitiveId) : CBZ.player;
        const stars = v._fugitiveId!=null ? CBZ.netWanted?.(v._fugitiveId) : g.wanted;
        if (p?.pos && !p.dead && stars>0 && (CBZ.landAt?.(p.pos.x,p.pos.z)||"republic")==="republic" &&
            Math.hypot(p.pos.x-v.destX,p.pos.z-v.destZ)>20) {
          v.destX=p.pos.x; v.destZ=p.pos.z;
          if (v._fleetId && v._yardExit==null) CBZ.responseFleet?.route(v,v.destX,v.destZ);
        }
      }
      const d = Math.hypot(v.pos.x-v.destX,v.pos.z-v.destZ);
      if (d < 28) { v._swatPhase = "braking"; v.ai = false; }
    } else if (v._swatPhase === "braking") {
      if (CBZ.carSetBrake) CBZ.carSetBrake(v, true);
      v.v = Math.max(0, (v.v || 0) - 16 * dt);
      if (v.v <= 0.4) {
        v.v = 0;
        v._swatPhase = "deploying";
        v._swatDeployIdx = 0;
        v._swatDeployT = 0.36;    // rear doors unlatch before the entry team files out
        if (CBZ.city && CBZ.city.note && CBZ.player &&
            Math.hypot(v.pos.x - CBZ.player.pos.x, v.pos.z - CBZ.player.pos.z) < 90) {
          CBZ.city.note("A SWAT van just pulled up.", 2.2);
        }
      }
    } else if (v._swatPhase === "deploying") {
      v.v = 0; v.ai = false;
      v._swatDeployT = (v._swatDeployT || 0) - dt;
      if (v._swatDeployT <= 0) {
        const team = v._swatTeam || [];
        let exited = false;
        while (v._swatDeployIdx < team.length) {
          const first = Math.max(0, team.findIndex((q) => q && q._sheet)), n = v._swatDeployIdx, idx = n === 0 ? first : n <= first ? n - 1 : n;      // (the shield goes first)
          // (that door has a man in it still)
          if (team.some((q, k) => q && q._exitingCar && !q.dead && (k & 1) === (idx & 1)) && (v._swatDoorT = (v._swatDoorT || 0) + 0.15) < 4) { v._swatDeployT = 0.15; return; }
          v._swatDoorT = 0; v._swatDeployIdx++;
          if (deployOneSwat(v, idx)) {
            if (n === 0 && CBZ.sfxAt) CBZ.sfxAt("door_open", v.pos.x, v.pos.z);
            exited = true;
            break;
          }
        }
        if (v._swatDeployIdx >= team.length) {
          v._swatDeployed = true;
          v.npcDriver = null;
          v._swatPhase = "deployed";
          if (CBZ.carSetBrake) CBZ.carSetBrake(v, false);
        } else {
          v._swatDeployT = exited ? (0.30 + rng() * 0.10) : 0.08;
        }
      }
    }
  }
  function swatVanReset() { swatVan = null; swatVanCD = 0; svFlashT = 0; }

  // Read-only dispatch telemetry used by the gameplay contract harness and by
  // debug overlays.  The actual actors/vehicle remain private and authoritative.
  CBZ.citySwatResponse = function () {
    const v = swatVan;
    if (!v) return null;
    const o = v._swatOrigin || {};
    return {
      phase: v._swatPhase, x: v.pos.x, z: v.pos.z,
      originX: o.x, originZ: o.z, stationX: o.stationX, stationZ: o.stationZ,
      distanceDriven: o.x == null ? 0 : Math.hypot(v.pos.x - o.x, v.pos.z - o.z),
      driver: v.npcDriver && v.npcDriver.name,
      seated: (v._swatTeam || []).filter(function (c) { return c && c._swatPassenger === v; }).length,
      deployed: !!v._swatDeployed,
    };
  };

  // ---- maintain the right number of cops --------------------------------
  function maintain(dt) {
    maintainT -= dt;
    if (maintainT > 0) return;
    maintainT = 1.1;
    // P6: anarchist collapse — no spawn, no replenish, no roadblocks/patrol
    // top-ups while it holds (city/regimes.js already zeroed forcePool).
    if (CBZ.regimes && CBZ.regimes.policeAllowed && !CBZ.regimes.policeAllowed()) return;
    standWatch();               // the chain of command repairs itself, like the roster
    isleSweep();
    const stars = g.wanted | 0;
    ready(false); if (stars >= 2) ready(true);
    // ESCAPED CONVICT all-points bulletin: the first maintain tick after you hit
    // the street as a jailbreaker, dispatch puts your description out — sells WHY
    // the streets are already crawling with cops hunting you. One-shot per run
    // (convictHailed reset in cityPoliceForceReset). chooseTarget() does the rest.
    if (g.escapedConvict && !convictHailed && g.state === "playing") {
      convictHailed = true;
      if (CBZ.city && CBZ.city.big) CBZ.city.big("Prisoner escapes, police searching");
    }
    // an island town's beat is a pair or two, not the city's seven
    const ambientWant = onIsles() ? (CBZ.deviceClass === "phone" ? 2 : 3) : (CBZ.CITY.ambientCops || 0);
    const playerWant = g.cityCopTarget || 0;

    // ---- RADIO BEAT: escalation gets CALLED IN before the response rolls.
    // Each time the heat steps up a tier, the nearest free street cop stops,
    // keys the shoulder mic (~1.5s), and only THEN do new RESPONSE units arrive
    // — one breath of procedure that sells dispatch as a system, not a spawner.
    // Bounded: one caller per step, the hold spans ≤2 maintain ticks, and with
    // no cop nearby there's no hold at all (dispatch heard the shots itself).
    if (dispatchHoldT > 0) dispatchHoldT -= 1.1;
    if (responseDeployT > 0) responseDeployT -= 1.1;
    const escalated = stars > lastStars || (playerWant | 0) > (lastWant | 0);
    lastStars = stars; lastWant = playerWant;
    if (escalated && stars >= 1 && g.state === "playing" && dispatchHoldT <= 0) {
      const Pp = CBZ.player;
      const report = g.cityLastKnown || Pp?.pos;
      if (report && CBZ.responseFleet?.exists()) CBZ.cityPoliceDispatch(report.x,report.z,{stars});
      let caller = null, cd = 55;
      for (const c of CBZ.cityCops) {
        if (c.dead || c.gunstop || c.giveUp || c.swat || c._radioT > 0 || c._post) continue;
        if (CBZ.body && CBZ.body.busy && CBZ.body.busy(c)) continue;
        const d = Math.hypot(c.pos.x - Pp.pos.x, c.pos.z - Pp.pos.z);
        if (d < cd) { cd = d; caller = c; }
      }
      if (caller) {
        caller._radioT = 1.5; caller._duty = null;
        dispatchHoldT = 1.5;
        // (CUT: the 📻 "requesting backup" subtitle — you're not on the police
        // net. The call-in still HAPPENS: the cop visibly stops and keys his
        // shoulder mic (_radioT drives the pose), and the response that rolls
        // in after the hold IS the message.)
      }
    }

    const offenders = offenderCount() + carSuspects.length;
    const total = ambientWant + playerWant + Math.min(6, offenders);
    let have = 0, wantSwat = 0, ambHave = 0;
    for (let _ci = 0; _ci < CBZ.cityCops.length; _ci++) {
      const c = CBZ.cityCops[_ci];
      if (!c || c.dead) continue;
      if (!c._post) have++;
      if (c.swat) wantSwat++;
      if (c.ambient) ambHave++;
    }
    if (have < total) {
      // escalation ramp: at higher stars, fill the new slot with a SWAT unit so
      // the force gets tougher AND bigger as your stars climb.
      const swatTarget = Math.round(playerWant * (SWAT_FRAC[Math.min(5, stars)] || 0));
      const fillAmbient = ambHave < ambientWant;          // patrol slot open?
      // patrol fills are always regular beat cops; only player-response slots are
      // SWAT — and RESPONSE units wait out the call-in beat (patrol fills never do).
      if (fillAmbient) {
        // Vacant beat positions are staffed at startup/calm time; they are not
        // part of the wanted response and remain ordinary random patrol origins.
        if (!stars && !CBZ.netFugitives?.().length && ready(false)) spawnCop(false, true);
      } else if (dispatchHoldT <= 0 && responseDeployT <= 0) {
        // COMMITTING THE TACTICAL UNIT IS A LIEUTENANT'S CALL. With no
        // lieutenant alive to make it, dispatch fills the slot with an ordinary
        // response officer — the force still comes, it just comes lighter.
        const newIsSwat = !fillAmbient && stars >= 2 && wantSwat < swatTarget && forceHas("swat");
        if (ready(newIsSwat) && spawnCop(newIsSwat, false)) {
          // One real body leaves the precinct at a time.  Higher tiers dispatch
          // faster, but even 5★ cannot manufacture two officers every 1.1 sec.
          const cadence = [9, 8, 7, 6, 5, 4][Math.max(0, Math.min(5, stars))];
          responseDeployT = cadence + rng() * 2.5;
        }
      }
    } else if (have > total) {
      // retire surplus non-ambient cops when the heat is gone (never a cop who's
      // mid gun-stop or posted at a wall — let those resolve/tear down first)
      for (const c of CBZ.cityCops) if (!c.dead && !c.ambient && !c.npcTarget && !c.gunstop && !c._post && !c._call && !(c.searchT > 0) && stars === 0) { c.giveUp = true; break; }
    }

    // ---- vehicle responses to a DRIVING suspect (3★ PIT + 3★ roadblocks) ----
    const P = CBZ.player;
    if (pitCD > 0) pitCD -= 1.1;
    if (P && P.driving && P._vehicle && stars >= 3 && g.state === "playing") {
      if (pitCD <= 0) { pitCD = 4 + rng() * 3; tryPIT(P._vehicle, stars); }
    }
    rbMaintain(stars, P);
    maintainSwatVan(stars);   // 4★+: the heavy column arrives as a van-load
    // patrol cruisers cruise the city on lane AI — top the pool up here (1.1s
    // beat). Skipped while you're driving with heat up so we never pop a fresh
    // cruiser into a tense chase (the chase units are spawned by the ramp above).
    if (!(P && P.driving && stars >= 2)) { const A = arenaW(); if (A) maintainPatrolCars(A); }
  }

  // PIT: draft a real traffic car into a pursuit cruiser that rams a fleeing
  // player car off the road. We take the car off vehicles.js's lane AI (ai=false)
  // and steer it ourselves toward the player's rear quarter; the car-car
  // collision pass (vehicles.js order 37.6) does the crumple — a faster rammer
  // wrecks the slower car, exactly a PIT.
  function tryPIT(targetCar, stars) {
    if (!CBZ.cityNearestCar || !targetCar) return;
    if (pursuers.length >= (stars >= 5 ? 4 : 3)) return;     // cap the chaos
    // a crewed police unit in range is the one that comes (its crew sees you,
    // its bar lights): the nearest one within 120 m, before any borrowed car
    let unit = null, ud = 120 * 120;
    for (let i = 0; i < _patrolCars.length; i++) {
      const c = _patrolCars[i];
      if (!c || c._unitResp || c._pursuit || crewIn(c) <= 0) continue;
      const dx = c.pos.x - targetCar.pos.x, dz = c.pos.z - targetCar.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < ud) { ud = d2; unit = c; }
    }
    if (unit) { unitRespond(unit, true); return; }
    if (g.mode === "city") return; // Never recruit a passing civilian car to perform a PIT.
    const sp = CBZ.cityNearestCar(targetCar.pos.x, targetCar.pos.z, 55);
    if (!sp || sp.player || sp.dead || sp._pursuit || sp._roadblock || sp._unitResp) return;
    sp._pursuit = true; sp.reckless = true; sp.ai = false; sp.npcDriver = null; sp.abandoned = false;
    sp.baseV = (targetCar.baseV || 12) * 1.18 + stars * 0.8;   // a touch faster so it can catch up
    pursuers.push(sp);
    // (CUT: "🚓 Pursuit unit moving to intercept!" — radio chatter you can't
    // hear, about a cruiser you're about to SEE in your mirror.)
  }
  /* A CHASE IS WHAT TWO CARS CAN DO. A unit was given a pace once, from your car's traffic cruise and
     your stars: 34 to 54 mph, whatever you did. Now it goes as fast as you do and a little more, up to what
     its own car can (CBZ.cityCarPerf: a patrol car about 130). A Furia leaves it on a straight, a Kanzler
     hardly, a van never. It keeps to the streets while it is far and drives AT you only from close by, so
     it is by corners that you lose it; four hundred metres behind, it has lost you. */
  const CHASE_NEAR = 26, CHASE_LOST = 400, CHASE_LAT = 7.4;
  function chasePerf(c) { return CBZ.cityCarPerf ? CBZ.cityCarPerf(c) : { top: 40, brake: 9, pull: function (v) { return Math.max(0, 7 * (1 - v / 46)); } }; }
  function chasePace(tv, d, F) { return Math.min(F.top, Math.max(9, tv + 4 + Math.max(0, d - 12) * 0.16)); }
  // the streets, to where you will be: city/vehicles.js stepRouteDrive drives it. -> false: no street to take
  function chaseByStreet(c, tgt, tv, d, F) {
    if (!CBZ.cityRouteDrive || !CBZ.roadGraph) return false; const lead = tv > 4 ? 2.2 + 26 / tv : 0, lx = (tgt.vx || 0) * lead, lz = (tgt.vz || 0) * lead, x = tgt.pos.x + lx, z = tgt.pos.z + lz; let rd = c._routeDrive;
    if (!rd || !rd._chase) { rd = CBZ.cityRouteDrive(c, { mode: "pursuit", target: CBZ.city && CBZ.city.playerActor, goalX: x, goalZ: z, topV: F.top, capTop: F.top, latA: CHASE_LAT, brakeA: Math.min(8.5, F.brake), allowOffRoad: true, offRoadTopV: 13, dirty: true }); if (!rd) return false; rd._chase = 1; c.ai = true; c.reckless = true; c.turning = null; }
    rd.leadX = lx; rd.leadZ = lz; rd.topV = chasePace(tv, d, F); rd.pull = F.pull(Math.abs(c.v || 0)); return true;
  }
  function chaseOffStreet(c) { if (c._routeDrive && c._routeDrive._chase) { c._routeDrive = null; c.ai = false; c._thread = null; } }
  // whoever is after somebody with the bar on: the traffic draws aside for them too (city/roadsense.js)
  CBZ.cityPursuers = function () { return pursuers; };
  function updatePursuers(dt) {
    const P = CBZ.player, stars = g.wanted | 0;
    const pc = (P && P.driving && P._vehicle && !P._vehicle.dead) ? P._vehicle : null;
    for (let i = pursuers.length - 1; i >= 0; i--) {
      const c = pursuers[i];
      // a drafted PIT car joins at 3★; a police unit that saw you or was hit
      // by you (A CRUISER IS ITS CREW, below) runs you down from the first star
      const tgt = pc && CBZ.jurisdiction?.mayPursue(c) !== false && (stars >= 3 || (c && c._unitResp && stars >= 1)) ? pc : null;
      if (!c || c.dead || c.player || c._roadblock || c.wreckT > 0 || !tgt) {
        // a unit is let go to updateUnits (it stops and its crew gets out, or it stands down)
        if (c) chaseOffStreet(c);
        if (c && !c.dead && !c.player && !c._unitResp) { c._pursuit = false; c.ai = true; c.reckless = false; c.abandoned = false; }
        pursuers.splice(i, 1); continue;
      }
      // steer toward the suspect's rear quarter (the PIT contact point): aim a bit
      // behind + to one side of the target so contact is on the back corner.
      const side = (i % 2) ? 1 : -1;
      const px = -Math.cos(tgt.heading || 0), pz = Math.sin(tgt.heading || 0);   // perpendicular to target heading
      const behX = -Math.sin(tgt.heading || 0), behZ = -Math.cos(tgt.heading || 0);
      // (from three stars on it means to put you off the road; before that it sits on your tail, the bar in your mirror)
      const ram = stars >= 3, back = ram ? 1.2 : 8.5, off = ram ? 1.1 : 0;
      const aimX = tgt.pos.x + behX * back + px * side * off;
      const aimZ = tgt.pos.z + behZ * back + pz * side * off;
      const dx = aimX - c.pos.x, dz = aimZ - c.pos.z, d = Math.hypot(dx, dz) || 1;
      const F = chasePerf(c), tv = Math.hypot(tgt.vx || 0, tgt.vz || 0), street = !!(c._routeDrive && c._routeDrive._chase);
      if (d > CHASE_LOST) { chaseOffStreet(c); if (c._unitResp) c._lostYou = true; else { c._pursuit = false; c.ai = true; c.reckless = false; c.road = null; } pursuers.splice(i, 1); continue; }
      if ((d > (street ? CHASE_NEAR : CHASE_NEAR + 12) || (CBZ.cityDriveClear && !CBZ.cityDriveClear(c, tgt.pos.x, tgt.pos.z))) && chaseByStreet(c, tgt, tv, d, F)) continue;
      chaseOffStreet(c);
      let want = Math.atan2(dx / d, dz / d), cap = 1e9;
      // people on foot are not what it is after: it swerves past them, and brakes when it cannot (city/roadsense.js)
      if (CBZ.road && CBZ.road.swerve) { const S = CBZ.road.swerve(c, want, null); want = S.h; cap = S.cap; if (cap < 1.5 && Math.abs(c.v || 0) < 1) { if ((c._hootT = (c._hootT || 0) + dt) > 0.6) { c._hootT = -1.2; if (CBZ.road.horn) CBZ.road.horn(c); if (CBZ.sfx) try { CBZ.sfx("horn", { dist: Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z) }); } catch (e) {} } } }
      { const h0 = c.heading || 0, h1 = lerpAngle(h0, want, 1 - Math.pow(0.0006, dt)), most = 9 / Math.max(4, Math.abs(c.v || 0)) * dt; let dh = h1 - h0; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; c.heading = h0 + Math.max(-most, Math.min(most, dh)); }          // (its tyres hold no more than yours)
      // accelerate up to pursuit speed; ease near contact so it nudges, not teleports
      const cruise = Math.min(ram ? chasePace(tv, d, F) : Math.min(F.top, Math.max(0, tv + (dx * Math.sin(c.heading || 0) + dz * Math.cos(c.heading || 0)) * 0.7)), cap);
      c.v = c.v + Math.max(-22 * dt, Math.min((F.pull(Math.abs(c.v || 0)) + 1) * dt, cruise - (c.v || 0)));
      c.v = Math.max(ram ? Math.min(2, cap) : 0, c.v);
      c.pos.x += Math.sin(c.heading) * c.v * dt;
      c.pos.z += Math.cos(c.heading) * c.v * dt;
      // full oriented hull (body circle + front probe) — these are real cars
      // steered off vehicles.js's lane AI, so they keep its exact wall contract
      // (the bare 1.0 circle let a long cruiser nose clip through corners)
      if (CBZ.cityCollideVehicle) CBZ.cityCollideVehicle(c);
      else if (CBZ.collide) CBZ.collide(c.pos, 1.0);
      { const AW = arenaW(); if (AW) AW.clampToCity(c.pos, 1.0); }
      c.group.position.set(c.pos.x, 0, c.pos.z);
      c.group.rotation.y = c.heading;
    }
  }

  // ============================================================
  //  A CRUISER IS ITS CREW. A patrol unit carries its officers as the seated
  //  figures (vehicles.js occupancy, police role): cheap, and right until
  //  something happens to the car. Then they are the police:
  //   • their eyes count: law.js copWitness asks cityPoliceUnits, so a crime
  //     in front of a passing cruiser is seen first-hand (wanted.js floor);
  //   • an attack on the car is an attack on them (cityPoliceUnitHit, called
  //     by vehicles.js for the player's bullet, blast or ram): reported by
  //     them on the spot, never through a witness's phone call. Before this
  //     a cruiser was a car like any other to the law: shooting one or
  //     ramming one charged nothing at all, and its crew could see nothing,
  //     because they were never in cityCops for copWitness to ask;
  //   • the unit answers: bar and siren, then it runs a driving suspect down
  //     (the pursuit steer above) or stops, and the crew gets out as real
  //     officers drawn from the force (the figures in the seats leave them).
  // ============================================================
  const _unitList = [];          // reused answer for cityPoliceUnits
  const _responding = [];        // units on a call (bar lit), stepped by updateUnits
  function isPoliceCar(car) {
    if (!car || car.player || car.dead) return false;
    if (car._patrolCar || car._swatVan || car._roadblock || car._unitResp || car.police) return true;
    const role = CBZ.carServiceRole ? CBZ.carServiceRole(car) : null;
    return role === "police" || role === "swat";
  }
  // officers still sitting in it. 0 = an empty car: a roadblock unit's men are
  // posted on foot (cityCops, copWitness already asks them), and a unit whose
  // crew got out is a parked car.
  function forceHolster(c) {
    if (!c) return;
    c._beltGun = c.weapon || c._beltGun || (c.swat ? "SMG" : "Pistol");
    c.armed = false;
    if (c._weaponProp) c._weaponProp.visible = false;
    c._weaponPropId = null;
  }
  function crewIn(car) {
    if (!car || car.dead || car.player) return 0;
    if (car._swatVan) {
      const t = car._swatTeam || []; let n = 0;
      for (let i = 0; i < t.length; i++) if (t[i] && !t[i].dead && t[i]._swatPassenger === car) n++;
      return n;
    }
    if (!car._crewIn) return 0;
    if (!car.occ || !CBZ.carOccupantCount) return 1;     // no seat record: the driver the car implies
    return CBZ.carOccupantCount(car) | 0;
  }
  // Promote a patrolling cruiser's seated silhouette into a real police officer
  // rig inside that exact seat (called when bullets pierce the windshield/side
  // glass and strike an occupant inside the car).
  CBZ.cityPoliceSeatPromote = function (car, st) {
    if (!car || !st || !isPoliceCar(car) || car._swatVan || !CBZ.carSeats || !CBZ.carSeats.there(car, st)) return null;
    if (st.ped) return st.ped;
    const A = arenaW();
    if (!A || !CBZ.carOccupancySeat) return null;
    const cop = makeCop(car.pos.x, car.pos.z, false, false);
    cop._force = true; if (forcePool > 0) forcePool--;
    cop._unitCar = car;
    cop._inUnitSeat = car;
    forceHolster(cop);
    A.root.add(cop.group);
    CBZ.cityCops.push(cop);
    if (!CBZ.carOccupancySeat(car, st.slot, cop, { armed: false })) {
      const ci = CBZ.cityCops.indexOf(cop); if (ci >= 0) CBZ.cityCops.splice(ci, 1);
      if (cop.group && cop.group.parent) cop.group.parent.remove(cop.group);
      return null;
    }
    return cop;
  };
  CBZ.cityPoliceUnits = function () {
    _unitList.length = 0;
    for (let i = 0; i < _patrolCars.length; i++) { const c = _patrolCars[i]; if (crewIn(c) > 0) _unitList.push(c); }
    for (let i = 0; i < _responding.length; i++) { const c = _responding[i]; if (_unitList.indexOf(c) < 0 && crewIn(c) > 0) _unitList.push(c); }
    if (swatVan && _unitList.indexOf(swatVan) < 0 && crewIn(swatVan) > 0) _unitList.push(swatVan);
    return _unitList;
  };
  CBZ.cityPoliceUnitCrew = crewIn;
  // the crew saw a crime (wanted.js crime() -> copWitness found this car)
  CBZ.cityPoliceUnitSaw = function (car) { if (econ()) unitRespond(car, true); };

  // THE PLAYER HIT A POLICE CAR. kind: "ram" (amount = the crash severity,
  // the closing speed between two like cars that would have bent it this much, vehicles.js crashCars) | "shot" | "blast".
  // Returns true when the car was a police car (vehicles.js then charges no
  // civilian crime for the same contact).
  CBZ.cityPoliceUnitHit = function (car, kind, amount) {
    if (!econ() || !isPoliceCar(car)) return false;
    const P = CBZ.player;
    if (!P || P.dead || !CBZ.cityCrime) return true;
    // the sitting President's crimes go to the scandal ladder (wanted.js
    // report), and his police do not turn out on him
    const pres = !!(CBZ.isSittingPresident && CBZ.isSittingPresident(P.pos.x, P.pos.z));
    const crew = crewIn(car), now = CBZ.now || 0;
    if (kind === "ram") {
      const CR = CBZ.cityCrashTune || { carHard: 14, carCatastrophic: 30 };
      const sev = +amount || 0;
      // under ~10 mph closing it is paint on a bumper, not a crime (the sim's
      // speed unit is ~2.4 mph; carHard is real body damage)
      if (sev < 4) return true;
      const tier = sev >= CR.carCatastrophic ? 3 : sev >= CR.carHard ? 2 : 1;
      // one contact can fire the crash pass on consecutive frames: one report,
      // unless the next hit is the harder one
      if (now - (car._unitRamT || -1e9) < 1500 && tier <= (car._unitRamTier | 0)) return true;
      car._unitRamT = now; car._unitRamTier = tier;
      const type = tier === 3 ? "assault-officer" : tier === 2 ? "ramming-police" : "police-vehicle";
      const amt = tier === 3 ? 90 : tier === 2 ? 70 : 40;
      if (crew > 0) {
        // they felt it and they are looking at the car that did it
        CBZ.cityCrime(amt, { instant: true, law: true, type: type, x: P.pos.x, z: P.pos.z });
        if (!pres) unitRespond(car, true);
      } else {
        // an empty unit: whoever saw it says so (an officer posted by it, a passer-by)
        CBZ.cityCrime(amt, { type: type, x: P.pos.x, z: P.pos.z });
      }
      return true;
    }
    // a round or a blast into an EMPTY police car is the gunfire's own crime
    // ("shots-fired", or the ordnance's report): nobody in it to be assaulted
    if (crew <= 0) return true;
    if (!pres) g._copsFiredUponT = now;         // fired on: the response comes in hot (hunt branch)
    car._unitFiredT = now;
    // A round tells them where it came from. Close enough to put a face on the
    // shooter, with nothing solid between: it is a shooting at police, reported
    // by the men shot at. Out of sight (a roof two blocks off), they stop, get
    // out and look for him; the gunfire itself went out as "shots-fired".
    const L = CBZ.cityLaw;
    const seen = !!(L && L.unitSees && L.unitSees(car, P.pos.x, P.pos.z, kind === "blast" ? 60 : 90, true));
    if (seen && now - (car._unitShotT || -1e9) > 1200) {
      car._unitShotT = now;                     // a burst is one report
      CBZ.cityCrime(70, { instant: true, law: true, type: "assault-officer", x: P.pos.x, z: P.pos.z });
    }
    if (!pres) unitRespond(car, seen, { kind: kind });
    return true;
  };

  function unitRespond(car, seen, info) {
    if (!car || car.dead || car.player) return;
    if (car._swatVan) return;                   // the van is already coming for you (maintainSwatVan)
    let r = car._unitResp;
    if (r?.call?.suspectId != null && CBZ.netWanted?.(r.call.suspectId)>0) return;
    if (!r) {
      r = car._unitResp = {
        phase: "", t: 0, flashT: (car._rbBar && car._rbBar.phase) ? 0.12 : 0,
        seen: false, at: null, crew: [], lane: false, shotHit: false,
        reactT: 0, unbuckleT: 0, exitQ: null, exiting: 0,
      };
      _responding.push(car);
      if (CBZ.cityWakeCar) { try { CBZ.cityWakeCar(car); } catch (e) {} }
      if (CBZ.sfxAt && !armyThere()) CBZ.sfxAt("siren", car.pos.x, car.pos.z);
    }
    if (info && (info.kind === "shot" || info.kind === "blast")) r.shotHit = true;
    r.seen = r.seen || !!seen;
    const P = CBZ.player;
    if (P && P.pos) r.at = { x: P.pos.x, z: P.pos.z };   // where it came from
    if (r.phase === "out" || r.phase === "alighting" || r.phase === "unbuckle" || crewIn(car) <= 0) return;
    const pc = P && P.driving && P._vehicle && !P._vehicle.dead ? P._vehicle : null;
    if (pc && r.seen && (g.wanted | 0) >= 1) { if (r.phase !== "pursue") unitPursue(car, pc); }
    else if (r.phase !== "stop") unitStop(car);
  }
  // to a place somebody rang from: by the streets, bar and siren, and the crew gets out at the door
  function unitCall(car, call) {
    if (car._unitResp) return;
    car._unitResp = { phase: "call", call: call, t: 0, flashT: (car._rbBar && car._rbBar.phase) ? 0.12 : 0, seen: false, at: { x: call.x, z: call.z }, crew: [], lane: false, shotHit: false, reactT: 0, unbuckleT: 0, exitQ: null, exiting: 0 };
    _responding.push(car);
    if (car._fleetId && CBZ.cityDispatchCar) CBZ.cityDispatchCar(car);
    else if (CBZ.cityWakeCar) { try { CBZ.cityWakeCar(car); } catch (e) {} }
    if (CBZ.sfxAt) CBZ.sfxAt("siren", car.pos.x, car.pos.z);
    if (car._fleetId && CBZ.responseFleet) CBZ.responseFleet.route(car,call.x,call.z);
    else if (CBZ.cityRouteDrive) CBZ.cityRouteDrive(car, { mode: "goto", goalX: call.x, goalZ: call.z, topV: 19, offRoadTopV: 6, stopDist: 5, allowOffRoad: false });
  }
  function unitPursue(car, tgt) {
    const r = car._unitResp;
    if (pursuers.indexOf(car) < 0) {
      if (pursuers.length >= 4) { unitStop(car); return; }   // the chase's own cap
      pursuers.push(car);
    }
    r.phase = "pursue"; r.t = 0;
    car._pursuit = true; car.ai = false; car.reckless = true; car.abandoned = false; car._pullHoldT = 0;
    car.baseV = Math.max(car.baseV || 0, 15, (tgt.baseV || 12) * 1.18 + (g.wanted | 0) * 0.8);
  }
  function unitStop(car) {
    const r = car._unitResp;
    const pi = pursuers.indexOf(car); if (pi >= 0) pursuers.splice(pi, 1); chaseOffStreet(car);
    r.phase = "stop"; r.t = 0;
    // Human reaction beat before the brakes lock and officers reach for latches
    r.reactT = (r.shotHit ? 0.22 : 0.34) + rng() * 0.12;
    car._pursuit = false; car.reckless = false;
    // on its lane the lane AI brakes it like any driver with his foot down
    // (the hold pullout.js uses); off the road after a chase it brakes where
    // it is, straight on
    r.lane = !!(car.ai && car.road);
  }
  function unitStandDown(car) {
    const i = _responding.indexOf(car); if (i >= 0) _responding.splice(i, 1);
    const pi = pursuers.indexOf(car); if (pi >= 0) pursuers.splice(pi, 1); chaseOffStreet(car);
    if (car._rbBar && CBZ.emergencyKit) CBZ.emergencyKit.dark(car._rbBar);
    if (CBZ.carSetBrake) CBZ.carSetBrake(car, false);
    const r = car._unitResp; car._unitResp = null;
    if (r && r.crew && (car.dead || car._exploded || car.player)) {
      for (let k = 0; k < r.crew.length; k++) {
        const c = r.crew[k];
        if (!c) continue;
        if (c._exitingCar) {
          c._exitingCar = false;
          if (CBZ.moves && CBZ.moves.carAbort) { try { CBZ.moves.carAbort(c); } catch (e) {} }
        }
        if (c._inUnitSeat === car) c._inUnitSeat = null;
      }
    }
    if (!car.dead && !car.player && r && r.phase !== "out" && r.phase !== "alighting") {
      // never got out: back on the beat at the patrol pace, from wherever the chase left it
      car._pursuit = false; car.reckless = false; car.ai = true; car.abandoned = false;
      if (r.phase === "pursue" || !r.lane) car.road = null;     // the lane keeper re-snaps it
      car.baseV = (TRP().cruise ? TRP().cruise[0] : 7) + 2.5;
    }
  }
  // THE CREW GETS OUT LIKE PEOPLE, NOT TELEPORTERS:
  // After the car reacts, brakes to a halt, and officers unbuckle, each
  // surviving officer opens his own real door (staggered ~0.28 s apart),
  // climbs out over the sill via CBZ.boardingAlight, draws his sidearm once
  // clear of the doorframe, and leaves the cruiser door swung open behind him.
  function startCrewExit(car) {
    const r = car._unitResp;
    if (!r) return;
    car.v = 0; car.vx = 0; car.vz = 0; car.ai = false; car._pullHoldT = 0; car._pursuit = false;
    // still the department's (taking it is the 3★ cruiser theft), off the
    // patrol roster so the beat refills; marked abandoned once the last
    // officer leaves his seat in stepCrewExit below
    car.police = true;
    const pi = _patrolCars.indexOf(car); if (pi >= 0) _patrolCars.splice(pi, 1);
    car._patrolCar = false;
    r.crew = r.crew || [];
    r.exitQ = [];
    r.exiting = 0;
    r.phase = "alighting";
    r.t = 0;
    if (car.occ && car.occ.seats && car.occ.seats.length) {
      let idx = 0;
      for (let i = 0; i < car.occ.seats.length; i++) {
        const st = car.occ.seats[i];
        if (!st || st.gone) continue;
        if (st.ped ? st.ped.dead : (st.harm || 0) >= 100) continue;           // dead in his seat: he stays in it
        const delay = idx === 0 ? 0 : (0.26 * idx + rng() * 0.14);
        r.exitQ.push({ slot: st.slot, st: st, side: st.side, row: st.row, delay: delay });
        idx++;
      }
    } else {
      const n = Math.max(1, Math.min(2, crewIn(car)));
      const slots = ["driver", "shotgun"];
      for (let k = 0; k < n; k++) {
        r.exitQ.push({
          slot: slots[k], st: null,
          side: k === 0 ? 1 : -1, row: 0,
          delay: k === 0 ? 0 : (0.26 + rng() * 0.14),
        });
      }
    }
    if (!r.exitQ.length) {
      car._crewIn = false;
      if (CBZ.carSetBrake) CBZ.carSetBrake(car, false);
      r.phase = "out"; r.t = 0;
    }
  }
  function deployUnitCop(car, r, item) {
    const A = arenaW();
    if (!A || !item) return;
    const st = item.st;
    // Officer may have been killed through the windshield while waiting his turn
    if (st && st.ped && st.ped.dead) return;
    const h = car.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    const hw = ((car.dims && car.dims.width) || 2) * 0.5 + 0.62;
    const side = item.side != null ? item.side : (item.slot === "driver" ? 1 : -1);
    const back = (item.row || 0) * 0.95;
    const x = car.pos.x + rx * side * hw + fx * (0.25 - back);
    const z = car.pos.z + rz * side * hw + fz * (0.25 - back);
    const gy = CBZ.floorAt ? (+CBZ.floorAt(x, z, (car.pos.y || 0) + 0.5) || 0) : (car.pos.y || 0);
    let cop = null;
    if (st && st.ped && !st.ped.dead) {
      cop = st.ped;
      if (CBZ.carSeats && CBZ.carSeats.release) { try { CBZ.carSeats.release(car, item.slot); } catch (e) {} }
      if (cop._npcAttached && CBZ.cityUnseat) {
        try { CBZ.cityUnseat(cop, { x: x, z: z, y: gy, door: true, state: "walk" }); } catch (e) {}
      }
      cop._inUnitSeat = null; CBZ.carSeatLeft(car, st, cop);
    } else {
      if (st) {
        st.gone = true;
        if (st.blob) st.blob.visible = false;
      } else {
        if (item.slot === "driver" && car._occDriver) car._occDriver.visible = false;
        if (item.slot === "shotgun" && car._occPass) car._occPass.visible = false;
      }
      cop = makeCop(x, z, false, false);
      cop._force = true; if (forcePool > 0) forcePool--;
      cop._unitCar = car;
      if (gy) cop.pos.y = gy;
      A.root.add(cop.group);
      CBZ.cityCops.push(cop);
    }
    if (r.crew.indexOf(cop) < 0) r.crew.push(cop);
    forceHolster(cop);
    cop._exitingCar = true;
    cop._inUnitSeat = null;
    cop.sees = false; cop.speed = 0; cop.curTarget = null; cop.npcTarget = null; cop.rage = null;
    r.exiting = (r.exiting || 0) + 1;
    let finished = false;
    function finishExit() {
      if (finished) return;
      finished = true;
      r.exiting = Math.max(0, (r.exiting || 0) - 1);
      cop._exitingCar = false;
      if (cop.dead) return;
      if (!(r.call && r.call.beat)) drawGun(cop, "unit");            // (a speeder is not a shoot-out: frontier/beat.js)
      cop.shootCD = Math.max(cop.shootCD || 0, 0.28 + rng() * 0.26);
      if (r.call?.suspectId != null) {
        cop._fugitiveId = r.call.suspectId; cop._fugitive = r.call.actor;
      }
      const hunt = r.call?.suspectId == null && r.seen && (g.wanted | 0) >= 1;
      if (hunt && CBZ.cityCopSawCrime) CBZ.cityCopSawCrime(cop);
      else if (r.call) { cop._call = r.call; cop._callWay = null; if (r.call.men.indexOf(cop) < 0) r.call.men.push(cop); }
      else if (r.at) goSearch(cop, r.at);
    }
    let alighted = false;
    if (CBZ.boardingAlight) {
      try {
        alighted = !!CBZ.boardingAlight(cop, car, item.slot, {
          fast: !!item.pulled, victim: !!item.pulled, leaveOpen: true,
          exit: { x: x, z: z, y: gy },
          onDone: finishExit,
          onAbort: finishExit,
        });
      } catch (e) { alighted = false; }
    }
    if (!alighted) {
      cop.pos.set(x, gy, z);
      if (cop.group) { cop.group.position.copy(cop.pos); cop.group.visible = true; }
      if (CBZ.bodyTeleported) CBZ.bodyTeleported(cop);
      finishExit();
    }
  }
  /* PULLED OUT OF THEIR OWN CAR (city/vehicles.js, the jack and the pull): somebody has opened the door of a manned unit and has the man at the wheel
     by the collar. He comes out by it, his partner by his own, and they are two officers somebody has laid hands on: guns out, and it is reported
     by the men themselves. -> true: they have answered, all who were in it. */
  CBZ.cityPoliceCrewPulled = function (car, by, victims) {
    if (!isPoliceCar(car) || crewIn(car) <= 0) return false;
    const P = CBZ.player, me = !!(P && by && (by === P || by.isPlayer && by === (CBZ.city && CBZ.city.playerActor))), at = (me ? P.pos : by && by.pos) || car.pos;
    const pres = me && !!(CBZ.isSittingPresident && CBZ.isSittingPresident(P.pos.x, P.pos.z)), seats = (car.occ && car.occ.seats) || [];
    const old = car._unitResp, i = _responding.indexOf(car), k = pursuers.indexOf(car), n = _patrolCars.indexOf(car);
    if (i >= 0) _responding.splice(i, 1); if (k >= 0) pursuers.splice(k, 1); if (n >= 0) _patrolCars.splice(n, 1); chaseOffStreet(car);
    if (car._rbBar && CBZ.emergencyKit && old) CBZ.emergencyKit.dark(car._rbBar);
    car._unitResp = null; car._pursuit = false; car.reckless = false; car.police = true;
    const r = { phase: "out", t: 0, call: null, seen: me && !pres, at: { x: at.x, z: at.z }, crew: [], exiting: 0 };
    const note = function (c) { c._occLastReact = "fight"; if (victims && victims.indexOf(c) < 0) victims.push(c); };
    if (car._swatVan) {
      const d = car.npcDriver; if (d && !d.dead) { CBZ.cityNpcLeaveCar(car, true); note(d); d.state = "fight"; if (me && !pres && CBZ.cityCopSawCrime) CBZ.cityCopSawCrime(d); }
      deploySwatTeam(car, true); car._swatPhase = "deployed";
    } else for (const st of seats.slice()) {
      const p = st.ped; if (!p || p.dead || p.ko > 0) continue;
      const pulled = st.slot === "driver"; if (pulled) note(p);
      deployUnitCop(car, r, { slot: st.slot, st: st, side: st.side, row: st.row, pulled: pulled });
    }
    car._crewIn = false; car.abandoned = true; if (CBZ.carSetBrake) CBZ.carSetBrake(car, false);
    if (me && CBZ.cityCrime) CBZ.cityCrime(90, { instant: true, law: true, type: "assault-officer", x: P.pos.x, z: P.pos.z });
    return true;
  };
  function stepCrewExit(car, dt) {
    const r = car._unitResp;
    if (!r) return;
    car.v = 0; car.vx = 0; car.vz = 0; car.ai = false; car._pullHoldT = 0;
    const q = r.exitQ || [];
    for (let i = 0; i < q.length; i++) q[i].delay -= dt;
    for (let i = 0; i < q.length; ) {
      if (q[i].delay <= 0) {
        if (q[i].delay > -1.5 && !(q[i].st && q[i].st.ped) && !ready(false)) { i++; continue; }      // (he is being made: a second and a half at the most)
        const item = q.splice(i, 1)[0];
        deployUnitCop(car, r, item);
      } else i++;
    }
    if (!q.length) {
      car._crewIn = false;
      car.abandoned = true;
      // Clear any leftover unpromoted blobs if all slots processed
      if (!car.occ) {
        if (car._occDriver) car._occDriver.visible = false;
        if (car._occPass) car._occPass.visible = false;
      }
      if ((r.exiting || 0) <= 0) {
        if (CBZ.carSetBrake) CBZ.carSetBrake(car, false);
        r.phase = "out"; r.t = 0;
      }
    }
  }
  // a unit off the lane AI rolling to a stop along its heading, against the
  // same wall contract the pursuit steer uses
  function coast(car, dt, decel) {
    car.v = Math.max(0, (car.v || 0) - decel * dt);
    if (car.v <= 0) return;
    car.pos.x += Math.sin(car.heading || 0) * car.v * dt;
    car.pos.z += Math.cos(car.heading || 0) * car.v * dt;
    if (CBZ.cityCollideVehicle) CBZ.cityCollideVehicle(car);
    if (car.group) { car.group.position.x = car.pos.x; car.group.position.z = car.pos.z; }
  }
  function updateUnits(dt) {
    for (let i = _responding.length - 1; i >= 0; i--) {
      const car = _responding[i], r = car && car._unitResp;
      if (!r || car.dead || car._exploded || car.player || CBZ.cityCars.indexOf(car) < 0) { if (car) unitStandDown(car); else _responding.splice(i, 1); continue; }
      r.t += dt;
      if (car._rbBar && CBZ.emergencyKit) { r.flashT += dt; CBZ.emergencyKit.flash(car._rbBar, r.flashT); }
      if (r.phase === "call") {
        if (r.call?.suspectId != null && car._yardExit == null && (r.retarget = (r.retarget || 0)-dt) <= 0) {
          r.retarget=1.5;
          const p = r.call.last?.();
          if (p && !r.call.actor?.dead && CBZ.netWanted?.(r.call.suspectId)>0 &&
              Math.hypot(p.x-r.at.x,p.z-r.at.z)>25 && CBZ.landAt?.(p.x,p.z)===CBZ.landAt?.(r.at.x,r.at.z)) {
            r.at = {x:p.x,z:p.z}; r.call.x=p.x;r.call.z=p.z;
            CBZ.responseFleet?.route(car,p.x,p.z);
          }
        }
        const d = Math.hypot(car.pos.x - r.at.x, car.pos.z - r.at.z), w = r.was;
        if (!w || Math.hypot(car.pos.x - w.x, car.pos.z - w.z) > 5) { r.was = { x: car.pos.x, z: car.pos.z }; r.stood = 0; } else r.stood = (r.stood || 0) + dt;
        // there, or as near as the street lets it (or held up on the way: they get out and run the rest)
        if (d < (r.call && r.call.crash ? 5.5 : 17) || d < 60 && r.stood > 4 || r.t > 90) { car._routeDrive = null; if (d > 90) { unitStandDown(car); continue; } unitStop(car); r.lane = false; }
        continue;
      }
      if (r.phase === "pursue") {
        if (pursuers.indexOf(car) >= 0) continue;
        if (car._lostYou || CBZ.jurisdiction?.mayPursue(car) === false) { car._lostYou = false; unitStandDown(car); continue; }          // (four hundred metres behind: it has lost you)
        // updatePursuers let it go: it hit something (a PIT is a crash too),
        // you left your car, or the stars went
        if (car._crash && car._crash.on) continue;      // still sliding from the hit: vehicles.js slideCar has it
        if (car.wreckT > 0) {                           // shaken by it: a moment before they are after you again
          car.wreckT = Math.max(0, car.wreckT - dt);
          coast(car, dt, 9);
          continue;
        }
        const P = CBZ.player, live = (g.wanted | 0) >= 1 && P && !P.dead;
        const pc = live && P.driving && P._vehicle && !P._vehicle.dead ? P._vehicle : null;
        if (pc && (car.crumple || 0) < 0.6 && !car._smoking && !car._onFire && crewIn(car) > 0) { unitPursue(car, pc); continue; }
        if (live) { car.ai = false; unitStop(car); r.lane = false; }
        else { unitStandDown(car); continue; }
      }
      if (r.phase === "stop") {
        // (a crash: he draws across the lane as he stops, so that nobody runs into those behind him)
        if (r.call && r.call.crash && (car.v || 0) > 0.5 && (r.slew || 0) < 0.62) { const L = r.call.crash.L, s = L ? Math.sign(Math.sin(car.heading || 0) * L.mz * -1 + Math.cos(car.heading || 0) * L.mx) || 1 : 1, k = Math.min(0.62 - (r.slew || 0), 0.9 * dt); car.heading = (car.heading || 0) + s * k; r.slew = (r.slew || 0) + k; if (car.group) car.group.rotation.y = car.heading; }
        // Brief reaction delay before slamming the brakes / reaching for the latch
        if (r.reactT > 0) {
          r.reactT = Math.max(0, r.reactT - dt);
          if (!r.lane && (car.v || 0) > 0.1) coast(car, dt, 2.5);
          continue;
        }
        if (CBZ.carSetBrake) CBZ.carSetBrake(car, true);
        if (r.lane && r.t > 5) r.lane = false;          // a lane that will not let it stop: brake where it is
        if (r.lane && car.ai && car.road) car._pullHoldT = 0.5;
        else { car.ai = false; coast(car, dt, 8.5); }   // ~0.85 g on the brakes
        if ((car.v || 0) <= 0.35) {
          car.v = 0; car.vx = 0; car.vz = 0; car.ai = false; car._pullHoldT = 0;
          r.phase = "unbuckle";
          r.t = 0;
          r.unbuckleT = (r.shotHit ? 0.28 : 0.42) + rng() * 0.14;
        }
        continue;
      }
      if (r.phase === "unbuckle") {
        car.v = 0; car.vx = 0; car.vz = 0; car.ai = false; car._pullHoldT = 0;
        if (CBZ.carSetBrake) CBZ.carSetBrake(car, true);
        r.unbuckleT -= dt;
        if (r.unbuckleT <= 0) {
          if (crewIn(car) <= 0) {
            car._crewIn = false; car.police = true; car.abandoned = true;
            if (CBZ.carSetBrake) CBZ.carSetBrake(car, false);
            r.phase = "out"; r.t = 0;
          } else {
            startCrewExit(car);
          }
        }
        continue;
      }
      if (r.phase === "alighting") {
        stepCrewExit(car, dt);
        continue;
      }
      if (r.phase === "out") {
        // the bar runs while its officers are on the job; then it goes dark
        let busy = false;
        for (let k = 0; k < r.crew.length; k++) { const c = r.crew[k]; if (c && !c.dead && !c.giveUp && CBZ.cityCops.indexOf(c) >= 0) { busy = true; break; } }
        if (r.call && r.call.crash && !r.call.crash.home && r.t < 700) continue;                 // (its bar runs as long as the wreck lies there)
        if (!busy || ((g.wanted | 0) === 0 && r.t > 30)) unitStandDown(car);
      }
    }
  }
  function unitsReset() {
    CALLS.length = 0;
    for (let i = 0; i < _responding.length; i++) if (_responding[i]) _responding[i]._unitResp = null;
    _responding.length = 0; _unitList.length = 0;
  }

  // ============================================================
  //  ROADBLOCK (3★+) — the city closes the road AHEAD of you.
  //  WHY: more stars used to just mean MORE cops chasing the same way. Real
  //  escalation changes the SHAPE of the pressure: at 3★ the force starts
  //  staging walls down your travel line — the iconic moment of cresting a
  //  hill into two cruisers nosed together with officers behind the hoods.
  //  It also makes rooftops/lifts matter: when the streets close, going UP
  //  becomes the smart escape.
  //
  //  Mechanics, all pooled (we're draw-call bound):
  //  • While you're DRIVING fast at 3★+, every 45-80s ONE wall is staged
  //    120-200u ahead on the road you're running: 2 police cruisers (the
  //    force's OWN cars, built once and reused) angled nose-to-nose across
  //    the lane, light bars flashing, + 3-4 officers posted standing-aim
  //    behind the engine blocks (no crouch pose exists in the rig).
  //  • Each parked cruiser registers a TEMPORARY collider (markCollidersDirty)
  //    so nobody ghosts the wall on foot. The collider dies with the parking
  //    spot: rammed aside / stolen / wrecked → dropped immediately — and when
  //    the suspect comes in HOT we drop them up front and let the car-car
  //    crash pass own the contact (cruisers are real cars: ramming through at
  //    speed works, but those are engine blocks — your front end pays).
  //  • Officers at the wall fire only inside ~40u with a true sightline —
  //    it's a WALL, not a turret nest.
  //  • Stars <3, suspect on foot/far/past the wall → cruisers light out and
  //    drive off, cops mount up, and every record returns to the pool.
  const RB = {
    state: 0,                 // 0 idle · 1 staged · 2 leaving
    armed: false, cd: 0,      // cadence (ticks down in maintain's 1.1s beat)
    x: 0, z: 0, ux: 0, uz: 1, // wall centre + road direction (unit, pointing DOWNSTREAM of the suspect's travel)
    cars: [], cops: [],
    carPool: [], copPool: [], // detached, reusable records — never rebuilt per staging
    flashT: 0, leaveT: 0, age: 0,
  };
  /* THE FLEET. A unit is a Police Interceptor Utility or a Charger Pursuit
     (city/emergencykit.js: real proportions, the black-and-white, the LED
     bar, push bumper, spotlight, unit numbers). The old record put a
     "police" livery on the tesla-3 saloon; this is the fallback only if that
     file is not loaded. */
  const CRUISER_FALLBACK = { name: "Police Interceptor", value: 4200, rarity: 0.6, color: 0x111317, body: "suv", detailStyle: "interceptor", livery: "police", unit: "12" };
  function cruiserModel() {
    const EK = CBZ.emergencyKit;
    return (EK && EK.cruiserModel) ? EK.cruiserModel() : CRUISER_FALLBACK;
  }
  let rbM = null;             // shared light-bar/livery mats + ONE unit cube (built once, never disposed)
  function rbMats() {
    if (rbM) return rbM;
    function bm(color) { const m = new THREE.MeshBasicMaterial({ color }); m._shared = true; return m; }
    const white = new THREE.MeshLambertMaterial({ color: 0xe9edf2 }); white._shared = true;
    rbM = { red: bm(0xff2d3e), blue: bm(0x2d6bff), dark: bm(0x101216), lamp: bm(0xdfe9f4), white, geo: new THREE.BoxGeometry(1, 1, 1) };
    rbM.geo._shared = true;
    return rbM;
  }
  /* THE BLACK-AND-WHITE IS BUILT, NOT GLUED. The cruiser models carry
     livery:"police", so the car builder (emergencykit.js policeLivery) paints
     the doors and roof white over the black body, fits a shaped roof bar,
     a push bar and a spotlight — all ON the body's own surfaces. The old
     version here bolted flat white slabs to the flanks and matte boxes on
     the hood, which on a curved body float off the paint. What stays here
     is what the POLICE LOGIC needs: the red/blue halves of the bar, found
     by name, as the visibility-flip handles rbUpdate / patrol / checkpoints
     drive (c._rbBar). A car that was not built as a cruiser (cityMarkCruiser
     on any other car) gets a bar of the same shape and nothing else. */
  function rbDecorate(c) {
    if (c._rbBar) return;
    let bar = null;
    c.group.traverse(function (o) { if (!bar && o.name === "police_lightbar") bar = o; });
    if (!bar) {
      const M = rbMats();
      const h = (c.dims && c.dims.height) || 1.55;
      bar = new THREE.Group();
      bar.name = "police_lightbar";
      const base = new THREE.Mesh(M.geo, M.dark); base.name = "lb_base"; base.scale.set(1.12, 0.05, 0.28); base.position.y = 0.025; bar.add(base);
      const red = new THREE.Mesh(M.geo, M.red); red.name = "lb_red"; red.scale.set(0.44, 0.08, 0.22); red.position.set(0.3, 0.09, 0); bar.add(red);
      const blue = new THREE.Mesh(M.geo, M.blue); blue.name = "lb_blue"; blue.scale.set(0.44, 0.08, 0.22); blue.position.set(-0.3, 0.09, 0); bar.add(blue);
      const mid = new THREE.Mesh(M.geo, M.lamp); mid.name = "lb_mid"; mid.scale.set(0.14, 0.07, 0.2); mid.position.set(0, 0.085, 0); bar.add(mid);
      bar.position.set(0, h + 0.005, 0);
      c.group.add(bar);
    }
    const find = (n) => { let r = null; bar.traverse(function (o) { if (!r && o.name === n) r = o; }); return r; };
    c._rbBar = { red: find("lb_red"), blue: find("lb_blue"), mid: find("lb_mid"), phase: (rng() * 2) | 0 };
  }
  function rbDispose(grp) {   // same dispose discipline as clearCityCops/clearCars
    if (!grp) return;
    if (grp.parent) grp.parent.remove(grp);
    grp.traverse(function (o) {
      if (o.isSprite) return;   // sprites share an r128 geometry singleton — never dispose
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => { if (x && !x._shared && x.dispose) x.dispose(); });
      else if (m && !m._shared && m.dispose) m.dispose();
    });
  }
  // a cruiser is only worth re-pooling if it's still a presentable police unit
  function rbCarUsable(c) {
    return !!(c && !c.dead && !c.player && !c._exploded && !c._onFire &&
      (c.crumple || 0) < 0.55 && (c.engineHp == null || c.engineHp > 35));
  }
  // fresh unit next staging: back out the crumple/engine state a survivable
  // block picked up (same fields crumpleCar/damageEngine wrote).
  function rbRestoreCar(c) {
    c.crumple = 0; c._cside = null; c.group.scale.set(1, 1, 1);
    if (CBZ.cityCarImpactReset) CBZ.cityCarImpactReset(c);   // back out vertex craters / hung panels / dead lamps
    const ud = c.group.userData, base = ud && ud.crashBase;
    if (base) {
      if (ud.body) { ud.body.rotation.set(0, 0, 0); ud.body.position.y = base.bodyY; ud.body.position.z = base.bodyZ; ud.body.scale.set(1, 1, 1); }
      if (ud.cabin) { ud.cabin.rotation.set(0, 0, 0); ud.cabin.position.y = base.cabinY; ud.cabin.position.z = base.cabinZ; ud.cabin.scale.set(1, 1, 1); }
    }
    c.engineHp = null; c._smoking = false; c.wreckT = 0; c.spin = 0;
    c.v = 0; c.vx = 0; c.vz = 0; c.group.rotation.set(0, c.heading || 0, 0);
  }
  // pull an officer for the wall: pooled rig first (reposition + reset), else a
  // fresh makeCop. Always a real record in CBZ.cityCops so damage/death/disarm
  // and the corpse flow all just work.
  function rbCop(x, z, swat) {
    const A = arenaW(); if (!A) return null;
    let c = null;
    while (RB.copPool.length && !c) { const r = RB.copPool.pop(); if (r && !r.dead && !r.culled) c = r; }
    if (c) {
      c.pos.set(x, 0, z);
      c.hp = c.swat ? 120 : 90; c.dead = false; c.deadT = 0; c.culled = false;   // trimmed: armor (below) carries the rest of the toughness
      c.state = "patrol"; c.giveUp = false; c.searchT = 0; c.curTarget = null; c.npcTarget = null;
      c.arrestT = 0; c._radioT = 0; c._duty = null; c.sees = false; c.retarget = 0; c.lostT = 0;
      c._gunLowered = false; c._gunHidden = false; c.chaseCar = null; c._coverT = 0;
      LAW.release(c); c._firedUponT = null;   // fresh arrest slate
      if (CBZ.carry) CBZ.carry.clear(c.char);
      // re-issue armor on a recycled officer (refills the soak pool, re-mounts the
      // vest/helmet if the kill stripped them, clears the prior corpse loot stamp)
      c._armorLoot = null;
      // ...and the rest of the corpse state, for the same reason. The pool only
      // ever hands back a LIVING officer (see the guard above), so none of these
      // can be set today — but `_deathDropped` is a one-way latch, and a single
      // future path that recycles a dead record would silently produce an armed
      // officer who can never drop his weapon again. Clear it where the other
      // corpse stamps are cleared, not in a comment somewhere.
      c._stopRefused = 0;        // a recycled record must not inherit a grudge
      c._deathDropped = false; c._gunDrop = null; c._dropPending = false; c._morgueSeen = false;
      c._morgueKeep = false; c._morgueClaimed = false; c._armorTaken = false;
      c._clothesTaken = false; c.collected = false; c.needsPickup = false;
      if (CBZ.cityArmorDressPed) {
        if (c.swat) CBZ.cityArmorDressPed(c, ["swatVest", "helmet"]);
        else if (!c._armorKit && rng() < 0.5) CBZ.cityArmorDressPed(c, ["softVest"]);
        else if (c._armorKit) CBZ.cityArmorDressPed(c, c._armorKit.slice());
      }
      if (c.tag) c.tag.visible = false;
    } else c = makeCop(x, z, swat, false);
    A.root.add(c.group);
    if (CBZ.cityCops.indexOf(c) < 0) CBZ.cityCops.push(c);
    return c;
  }
  // release a posted officer: alive + settled → detach into the pool; dead or
  // mid-ragdoll → leave him to the world (corpse flow / normal response logic).
  function rbDetachCop(c) {
    c._post = null; c.sees = false; c.curTarget = null;
    if (c._rbForce) { c._rbForce = false; if (!c.dead) forcePool = Math.min(POLICE_FORCE_MAX(), forcePool + 1); }   // back in the reserve; a dead man is not
    if (c.dead || (CBZ.body && CBZ.body.busy && CBZ.body.busy(c))) { c.retarget = 0.5; return; }
    LAW.discharge(c);                        // pooled off the street = out of the brain
    const i = CBZ.cityCops.indexOf(c); if (i >= 0) CBZ.cityCops.splice(i, 1);
    if (c.group.parent) c.group.parent.remove(c.group);
    if (RB.copPool.length < 4) RB.copPool.push(c);
    else rbDispose(c.group);
  }

  // stage the wall 120-200u DOWN THE ROAD the suspect is actually running —
  // snapped to the street's centre-line and kept out of the intersection box so
  // it reads as a deliberate wall, not parked cross-traffic.
  /* IT COMES FROM SOMEWHERE. Two cruisers and four officers used to stand up out
     of nothing 120 to 200 m ahead of you, thirty seconds into any chase, and the
     reserve never missed them. Now they are officers of the finite force (a wall
     needs that many left, and gives back who lives), they need the time the drive
     from the station takes, and nobody sees them arrive: where the near spot is in
     front of your eyes the wall stands further down the road. */
  // where the army is, the police turn their sirens off (city/armyhunt.js hush)
  function armyThere() { return !!(CBZ.armyHunt && CBZ.armyHunt.hush && CBZ.armyHunt.hush()); }
  function rbCanBe(x, z, stars, near) {
    if (forcePool < (stars >= 4 ? 4 : 3)) return false;
    // (in Frontier the office that answers for this town: src/frontier/law.js)
    let st = null; try { st = CBZ.frontier && CBZ.frontier.lawStation ? CBZ.frontier.lawStation(CBZ.player.pos, stars) : null; } catch (e) {}
    if (!st) st = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
    if (st && Math.hypot(st.x - x, st.z - z) * 1.25 > (RB.run || 0) * 19) return false;      // still on the way
    if (near && CBZ.leave && CBZ.leave.unseen) { try { return !!CBZ.leave.unseen({ x: x, y: 0, z: z }, { minDistance: 90 }); } catch (e) {} }
    return true;
  }
  function rbStage(stars, D, near) {
    const A = arenaW(), P = CBZ.player;
    if (!A || !P || !P.driving || !P._vehicle || P._vehicle.dead || !A.xLines) return false;
    const car = P._vehicle;
    const dx = car.vx || 0, dz = car.vz || 0;
    if (Math.hypot(dx, dz) < 9) return false;          // only a suspect RUNNING gets a wall
    const ROAD = A.ROAD || 9;
    let bx, bz, ux, uz;
    if (Math.abs(dx) >= Math.abs(dz)) {
      // running a cross-street (along x): same street, projected ahead
      let zl = A.zLines[0]; for (const v of A.zLines) if (Math.abs(v - P.pos.z) < Math.abs(zl - P.pos.z)) zl = v;
      if (Math.abs(zl - P.pos.z) > ROAD) return false; // off-grid (bridge/island/lot) — no street to close
      const s = dx > 0 ? 1 : -1;
      bx = Math.max(A.minX + 14, Math.min(A.maxX - 14, P.pos.x + s * D));
      let xl = A.xLines[0]; for (const v of A.xLines) if (Math.abs(v - bx) < Math.abs(xl - bx)) xl = v;
      if (Math.abs(bx - xl) < ROAD / 2 + 6) bx = xl + s * (ROAD / 2 + 6);
      if (bx < A.minX + 10 || bx > A.maxX - 10) bx = xl - s * (ROAD / 2 + 6);   // last intersection: set up on the NEAR side, not in the perimeter wall
      if ((bx - P.pos.x) * s < 80) return false;       // map edge clamped it too close — no crest, no drama
      bz = zl; ux = s; uz = 0;
    } else {
      // running an avenue (along z)
      let xl = A.xLines[0]; for (const v of A.xLines) if (Math.abs(v - P.pos.x) < Math.abs(xl - P.pos.x)) xl = v;
      if (Math.abs(xl - P.pos.x) > ROAD) return false;
      const s = dz > 0 ? 1 : -1;
      bz = Math.max(A.minZ + 14, Math.min(A.maxZ - 14, P.pos.z + s * D));
      let zl = A.zLines[0]; for (const v of A.zLines) if (Math.abs(v - bz) < Math.abs(zl - bz)) zl = v;
      if (Math.abs(bz - zl) < ROAD / 2 + 6) bz = zl + s * (ROAD / 2 + 6);
      if (bz < A.minZ + 10 || bz > A.maxZ - 10) bz = zl - s * (ROAD / 2 + 6);   // last intersection: near side, never in the perimeter wall
      if ((bz - P.pos.z) * s < 80) return false;
      bx = xl; ux = 0; uz = s;
    }
    if (!rbCanBe(bx, bz, stars, near)) return false;
    const lx = -uz, lz = ux;                            // lateral, across the lane
    const finite=CBZ.responseFleet?.exists();
    const pair=finite && _patrolCars.filter(c=>patrolUsable(c)&&c._fleetId&&c.ai&&!c._unitResp&&
      !c._roadblock&&!c._pursuit&&crewIn(c)>0&&Math.hypot(c.pos.x-bx,c.pos.z-bz)<12&&
      Math.abs((c.pos.x-bx)*lx+(c.pos.z-bz)*lz)<ROAD*.5);
    if (finite && pair.length<2) return false;
    // Both cars must already be on the block. They brake there and officers
    // take cover behind them. The island mode retains its own pooled units.
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const cx = bx + lx * side * 2.5 + ux * 0.8, cz = bz + lz * side * 2.5 + uz * 0.8;
      const heading = Math.atan2(-ux * 0.8 - lx * side, -uz * 0.8 - lz * side);
      if (finite) {
        const c=pair[k];
        CBZ.cityWakeCar?.(c);
        c.ai=false;c._roadblock=CBZ.now||1;c._rbLeave=0;c._crewIn=false;
        c.v=c.vx=c.vz=0;
        RB.cars.push(c);
        continue;
      }
      let c = null;
      while (RB.carPool.length && !c) { const r = RB.carPool.pop(); if (rbCarUsable(r)) c = r; else rbDispose(r.group); }
      if (c) { CBZ.cityCars.push(c); A.root.add(c.group); }
      else { c = CBZ.cityMakeCar ? CBZ.cityMakeCar(cx, cz, heading, uz !== 0, cruiserModel(), 0) : null; if (c) { if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(c, rbDecorate); else rbDecorate(c); } }
      if (!c) { rbAbort(); return false; }
      c.pos.set(cx, 0, cz); c.heading = heading;
      c.group.position.set(cx, 0, cz); c.group.rotation.set(0, heading, 0);
      c.ai = false; c.player = false; c.stolen = false; c.npcDriver = null; c.road = null;
      c.v = 0; c.vx = 0; c.vz = 0; c.baseV = 0; c.reckless = false; c._pursuit = false;
      c._roadblock = CBZ.now; c._rbLeave = 0;
      RB.cars.push(c);
    }
    // (no box over the hulls: the cruisers are cityCars, solid to people
    // through physics.js carSolid at their real rotated shape; the old 4x4 m
    // square round each angled car was an invisible wall past its paint)
    // ---- 3-4 officers posted behind the engine blocks (5★ posts NOOSE bodies
    //      behind the same cruisers — heavier line, same pooled cars) ----
    const lanes = stars >= 4 ? [-3.2, -1.1, 1.1, 3.2] : [-2.6, 0, 2.6];
    for (let k = 0; k < lanes.length; k++) {
      const c = rbCop(bx + ux * 3.6 + lx * lanes[k], bz + uz * 3.6 + lz * lanes[k], stars >= 5);
      if (!c) continue;
      // THE SHARED POST RECORD (city/garrison.js). Same field, same shape, same
      // meaning — the branch at §POSTED reads `c._post` exactly as it always
      // did — but the record is now the ONE the whole game stands bodies on,
      // so a roadblock officer shows up in cityPostAudit() alongside a
      // checkpoint, a VIP detail and a garrison sentry. Degrade-safe: no
      // garrison.js, the literal this replaced.
      c._post = CBZ.cityPostStand
        ? CBZ.cityPostStand(c, { x: c.pos.x, z: c.pos.z, fx: -ux, fz: -uz, kind: "roadblock", org: "police", verb: "roadblock", tag: "police:roadblock" })
        : { x: c.pos.x, z: c.pos.z, fx: -ux, fz: -uz, mount: null, mountT: 0 };
      drawGun(c, "post");
      c._rbForce = true; forcePool--;                   // one of the finite force, on this road
      RB.cops.push(c);
    }
    RB.x = bx; RB.z = bz; RB.ux = ux; RB.uz = uz;
    RB.state = 1; RB.age = 0; RB.flashT = 0; RB.d0 = Math.hypot(P.pos.x - bx, P.pos.z - bz);
    // (CUT: the 📻 "wall it off" subtitle — police-net traffic the suspect
    // can't hear. The wall sells itself: the siren below, then a row of
    // light-bars strobing across the lane ahead of you.)
    if (CBZ.sfxAt && !armyThere()) CBZ.sfxAt("siren", RB.x, RB.z);
    return true;
  }
  function rbAbort() {        // a half-staged wall is torn straight back down
    for (const c of RB.cops.splice(0)) if (c) rbDetachCop(c);
    for (const c of RB.cars.splice(0)) rbParkCar(c);
    RB.state = 0;
  }
  function rbParkCar(c) {     // pull a cruiser record out of the live world, into the pool
    if (!c) return;
    c._roadblock = 0;
    if (!rbCarUsable(c)) return;                        // stolen/wrecked unit stays in the world as-is
    if (c._fleetId) {
      c.ai=true; c._crewIn=true;
      if(c._rbBar)CBZ.emergencyKit?.dark?.(c._rbBar);
      CBZ.cityRouteDrive?.(c,{mode:"rejoin",topV:11,allowOffRoad:true});
      return;
    }
    const i = CBZ.cityCars.indexOf(c); if (i >= 0) CBZ.cityCars.splice(i, 1);
    if (c.group.parent) c.group.parent.remove(c.group);
    rbRestoreCar(c);
    if (RB.carPool.length < 2) RB.carPool.push(c);
    else rbDispose(c.group);
  }
  // wall comes down: cruisers
  // light out down the closed road, officers jog to mount up.
  function rbTeardown() {
    if (RB.state !== 1) return;
    RB.state = 2; RB.leaveT = 5;
    for (const c of RB.cops) if (c && !c.dead && c._post) { c._post.mount = RB.cars.find(rbCarUsable) || null; c._post.mountT = 0; }
    for (const c of RB.cars) if (rbCarUsable(c)) c._rbLeave = 0.9 + rng() * 0.8;   // a beat to load up, then roll
  }
  function rbLeaveTick(dt) {
    RB.leaveT -= dt;
    let rolling = false;
    for (const c of RB.cars) {
      if (!rbCarUsable(c)) continue;
      if (c._rbLeave > 0) { c._rbLeave -= dt; rolling = true; continue; }
      let want = Math.atan2(RB.ux, RB.uz), cap = 13;    // off DOWN the road they closed, lights still going
      if (CBZ.road && CBZ.road.swerve) { const S = CBZ.road.swerve(c, want, null); want = S.h; cap = Math.min(13, S.cap); }
      c.heading = lerpAngle(c.heading || 0, want, 1 - Math.pow(0.02, dt));
      c.v = Math.max(Math.min(cap, (c.v || 0) + 9 * dt), (c.v || 0) - 20 * dt);
      c.pos.x += Math.sin(c.heading) * c.v * dt;
      c.pos.z += Math.cos(c.heading) * c.v * dt;
      // same wall contract as every driven car (oriented hull + front probe)
      if (CBZ.cityCollideVehicle) CBZ.cityCollideVehicle(c);
      else if (CBZ.collide) CBZ.collide(c.pos, 1.2);
      { const AW = arenaW(); if (AW) AW.clampToCity(c.pos, 1.2); }
      c.group.position.set(c.pos.x, 0, c.pos.z);
      c.group.rotation.y = c.heading;
      // keep rolling until nobody sees it (past 80 m it used to go in plain view)
      if (RB.leaveT > 0 || (CBZ.unseen && !CBZ.unseen({ x: c.pos.x, y: c.pos.y || 0, z: c.pos.z, r: 2.6, h: 1.8, waited: Math.min(20, -RB.leaveT) }))) rolling = true;
    }
    if (!rolling) rbPark();
  }
  // A STRAGGLER WALKS OFF DUTY. He used to "mount up instantly": deleted
  // where he stood, in view, when the wall's cars had gone. Now he is an
  // ordinary stood-down officer (the giveUp leave: to the precinct, off the
  // world only under CBZ.bodyMayLeave).
  function rbStraggler(c) {
    if (!c) return;
    if (c.dead || !CBZ.leave || CBZ.leave.unseen(c.pos)) { if (c._post) rbDetachCop(c); return; }
    c._post = null; c.sees = false; c.curTarget = null;
    c.giveUp = true; c._returned = true;             // a roadblock's man: nothing banks back to the pool twice
  }
  function rbPark() {
    for (const c of RB.cops.splice(0)) if (c && c._post) rbStraggler(c);
    for (const c of RB.cars.splice(0)) rbParkCar(c);
    RB.state = 0;
    RB.cd = 38 + rng() * 30;    // next wall lands ~45-80s after this one went up
  }
  // cadence — runs on maintain's 1.1s beat. ONE wall citywide, ever.
  function rbMaintain(stars, P) {
    if (RB.state) return;
    if (stars < 3) { RB.armed = false; RB.run = 0; return; }
    RB.run = (RB.run || 0) + 1.1;                       // how long they have been on the road for this
    if (!RB.armed) { RB.armed = true; RB.cd = 26 + rng() * 14; }   // first wall ~30s into a sustained chase
    if (!P || !P.driving || !P._vehicle || g.state !== "playing") return;
    // A WALL IS AN ORDER, AND SOMEBODY HAS TO GIVE IT. Closing a public road is
    // a SERGEANT's call (COP_LADDER). Kill every sergeant on the force and the
    // walls stop going up — not because a counter fell, because there is nobody
    // left who can authorise one. The cadence keeps ticking, so a wall lands the
    // moment the next NCO reaches the street.
    if (!forceHas("roadblock")) return;
    RB.cd -= 1.1;
    if (RB.cd <= 0 && !rbStage(stars, 120 + rng() * 80, true) && !rbStage(stars, 250 + rng() * 50, false)) RB.cd = 7;       // bad geometry (off-grid/edge) — retry shortly
  }
  // per-frame while a wall exists: flash the bars, keep colliders honest,
  // hand a hot ram to the crash pass, and pull the trigger on teardown.
  function rbUpdate(dt) {
    if (!RB.state) return;
    const P = CBZ.player, stars = g.wanted | 0;
    RB.flashT += dt;
    const ph = (RB.flashT * 6) | 0;
    for (const c of RB.cars) if (c && c._rbBar && !c.player) {
      const on = ((ph + c._rbBar.phase) & 1) === 0;
      c._rbBar.red.visible = on; c._rbBar.blue.visible = !on;
    }
    if (RB.state === 2) { rbLeaveTick(dt); return; }
    RB.age += dt;
    // (a cruiser you ram slides on its own tyres like every other car: vehicles.js slideCar)
    // teardown: heat broke, suspect bailed on foot / got far / blew past the
    // wall, or the wall went stale — pack up and roll out
    const pdx = P.pos.x - RB.x, pdz = P.pos.z - RB.z, pd = Math.hypot(pdx, pdz);
    const past = (pdx * RB.ux + pdz * RB.uz) > 26;
    if (stars < 3 || P.dead || pd > Math.max(230, (RB.d0 || 0) + 45) || past || (!P.driving && pd > 60) || RB.age > 60 || g.state !== "playing") rbTeardown();
  }
  // full reset (mode teardown): pooled rigs disposed. Posted
  // officers live in CBZ.cityCops, so clearCityCops' own loop disposes them.
  function rbReset() {
    for (const c of RB.cops) if (c) c._post = null;
    RB.cops.length = 0;
    for (const c of RB.cars) {
      if (!c) continue;
      c._roadblock = 0;
      const i = CBZ.cityCars.indexOf(c);
      if (i >= 0 && !c.player) { CBZ.cityCars.splice(i, 1); rbDispose(c.group); }
      else if (i < 0) rbDispose(c.group);
      // a player-driven cruiser stays: it's just a stolen car now
    }
    RB.cars.length = 0;
    for (const c of RB.copPool) if (c) rbDispose(c.group);
    RB.copPool.length = 0;
    for (const c of RB.carPool) if (c) rbDispose(c.group);
    RB.carPool.length = 0;
    RB.state = 0; RB.armed = false; RB.cd = 0;
  }
  // the minimap/full map can flag the closed street ahead (a 🚧 with a bearing)
  CBZ.cityRoadblockPos = function () { return RB.state === 1 ? { x: RB.x, z: RB.z } : null; };

  // PAINT A CAR AS A CRUISER. This was rbDecorate, private, and the ONLY place
  // in the game that knew what a marked police unit looks like — light bar,
  // white door panels, matte hood and trunk. Anything else that wanted a
  // cruiser (a checkpoint, a station forecourt, a motorcade) had exactly two
  // options: import a second copy of these twenty lines, or park an unmarked
  // black sedan and call it police. Exporting it is what stops the second
  // copy from being written. Idempotent (it no-ops on an already-marked car),
  // so it is safe to call on a unit that came out of the roadblock pool.
  CBZ.cityMarkCruiser = function (car) { if (car && car.group) rbDecorate(car); return car; };
  // and the model those units are built from, so a caller does not have to
  // retype the literal to get the same vehicle.
  CBZ.cityCruiserModel = cruiserModel;

  // pick the best target for a cop: the player (if wanted) or an NPC offender.
  //
  // NO OMNISCIENT COPS, AND NOW NO PRIVATE EYES EITHER. An officer only hunts
  // somebody he KNOWS about: he is already on him, the brain's perception says
  // he noticed him (city/law.js: a sight cone + occlusion + light + the
  // awareness meter, so a cop looking the other way down a lit street does not
  // clock you at 40 m through the back of his head), the chopper beam has him,
  // or a witness's call about him has come over the radio. Otherwise he works
  // the last place anyone SAW you (g.cityLastKnown, stamped by sightings and by
  // dispatched witness reports at the witness's last sighting) — the caller
  // turns _blindToPlayer into a search of that spot. Ambient beat cops far
  // from that spot at low heat keep their beat.
  //
  // STICKY: the target he already has scores a bonus, so two offenders of
  // equal weight can never make him flip between them every retarget beat.
  const STICKY = 14;
  // the player's police uniform still believed (outfits.js), read once a frame
  let _uniformTrust = false;
  function chooseTarget(cop) {
    let best = null, bestScore = -1, bestPed = null;
    const cp = cop.pos, pa = CBZ.city.playerActor, cur = cop.curTarget;
    cop._blindToPlayer = false;
    let playerKnown = false;
    // a stolen uniform the force still believes (under 2★) is not picked out
    // of a crowd: only an officer already on him keeps him
    if ((g.wanted | 0) >= 1 && !cop.giveUp && CBZ.jurisdiction?.mayPursue(cop) !== false && !CBZ.player.dead && !(_uniformTrust && !(cop.sees && cur === pa))) {
      playerKnown = (cop.sees && cur === pa) ||
        !!(CBZ.cityChopperPaints && CBZ.cityChopperPaints()) ||
        LAW.acquire(cop, pa, 48);
      if (!playerKnown) {
        const lk = g.cityLastKnown, stars = g.wanted | 0;
        const reach = cop.ambient && stars < 3 ? (stars <= 1 ? 110 : 170) : 1e9;
        if (lk && Math.hypot(cp.x - lk.x, cp.z - lk.z) < reach) cop._blindToPlayer = true;
      }
    }
    if (playerKnown) {
      const d = Math.hypot(cp.x - CBZ.player.pos.x, cp.z - CBZ.player.pos.z);
      // ESCAPED CONVICT: the manhunt is personal — a fleeing felon outranks a
      // random armed NPC offender, so cops lock onto YOU over an equal-stars ped.
      const convictBias = g.escapedConvict ? 40 + d * 0.4 : 0;   // also blunts the distance falloff
      const sc = (g.wanted | 0) * 30 - d * 0.5 + convictBias + (cur === pa ? STICKY : 0);
      if (sc > bestScore) { bestScore = sc; best = pa; bestPed = null; }
    }
    const _pNear = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    for (const p of _pNear) {
      // already in restraints (the player's collar) = already in custody — a cop
      // hunting a zip-tied suspect would shoot the body you're delivering.
      if (p.dead || p.restraint || (p.npcWanted | 0) < 1) continue;
      const d = Math.hypot(cp.x - p.pos.x, cp.z - p.pos.z);
      if (d > 60 || (CBZ.cityStateMan && CBZ.cityStateMan(p))) continue;
      // he has to KNOW about this one: already on him, a witness called it in,
      // or he sees him himself.
      // (or HEARD him: a man firing within earshot in the last few seconds —
      // the shots are where he is, peds.js shotsFired stamps it)
      const firing = p._firedT != null && CBZ.now - p._firedT < 5000;
      if (p !== cur && !(firing && d < 70) && !LAW.reportedRecently(p, 30) && !LAW.sight(cop, p, 45, false)) continue;
      // A MAN SHOOTING AT YOU: the officer is there for the citizen being
      // shot at. Outranks the rest of the street (not a wanted player: then
      // the force is busy with you, and the score above already weighs you).
      const onYou = firing && p._firedAt === pa && (g.wanted | 0) === 0 ? 40 : 0;
      const sc = (p.npcWanted | 0) * 24 + (p.armed ? 12 : 0) + onYou - d * 0.6 + (p === cur ? STICKY : 0);
      if (sc > bestScore) { bestScore = sc; best = p; bestPed = p; }
    }
    // A remote suspect can be on different soil from the local player.
    if(CBZ.net?.isHost?.()&&!cop.giveUp){
      for(const f of CBZ.netFugitives?.()||[]){
        const r=f.actor,d=Math.hypot(cp.x-r.pos.x,cp.z-r.pos.z);
        if(d>64||CBZ.jurisdiction?.mayPursue(cop,r)===false)continue;
        if(cur!==r&&cop._fugitive!==r&&!LAW.sight(cop,r,48,false))continue;
        const score=f.wanted*30-d*.5+(r===cur?STICKY:0);
        if(score>bestScore){bestScore=score;best=r;bestPed=null;}
      }
    }
    cop.npcTarget = bestPed;
    return best;
  }

  // A CRIME AN OFFICER SAW WITH HIS OWN EYES (wanted.js crime() -> law.js
  // copWitness): he doesn't wait for the retarget beat or the heat maths —
  // he's on you now, and the authority ladder opens with his warning.
  CBZ.cityCopSawCrime = function (c) {
    if (!c || c.dead || c._post || c.gunstop || c._airPilot || c._swatPassenger) return;
    c.curTarget = CBZ.city.playerActor; c.sees = true; c.lostT = 0;
    c.searchT = 0; c.searchGoal = null; c._duty = null; c.giveUp = false;
    c.retarget = 1.2 + LAW.jitter(c, 2) * 0.4;
  };

  /* ---- OFFICER DOWN ---------------------------------------------------------
     The nearest of the others who can be spared goes to him, bent low, takes
     him by the collar, pulls him behind the nearest thing that stops a round
     and wraps the wound there (peds.js CBZ.cityAid: the same hands as anybody's
     on the street); the rest go on shooting meanwhile. While somebody shoots
     and there is nobody left to keep his head down, nobody goes. */
  const _bentLow = { stance: "rush", down: true };
  let _mateT = 0;
  function spared(c) {
    return !c.dead && !(c.ko > 0) && !c._aidTo && !c._post && !c._airPilot && !c._swatPassenger && !c._seizing && !c._arresting && !c._custodyJob &&
      !c._pulling && !c._inUnitSeat && !c._exitingCar && !c.gunstop && !c.giveUp && !c.restraint;
  }
  function matesDown(dt) {
    if ((_mateT -= dt) > 0) return;
    _mateT = 0.5;
    const V = CBZ.vitals, L = CBZ.cityCops, AID = CBZ.cityAid; if (!V || !AID) return;
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (q.dead || !(q.ko > 0) || !q._vt || V.state(q) !== "down" || !(V.unbandaged(q) > 0) || AID.helped(q)) continue;
      let best = null, bd = 24, up = 0;
      for (let j = 0; j < L.length; j++) {
        const c = L[j]; if (c === q || !spared(c)) continue;
        const d = Math.hypot(c.pos.x - q.pos.x, c.pos.z - q.pos.z);
        if (d < 40) up++;
        if (d < bd && Math.abs(c.pos.y - q.pos.y) < 1.4) { bd = d; best = c; }
      }
      if (best && (up > 1 || !(best.npcTarget || best.curTarget))) { best._aidTo = q; q._aidBy = best; best._aidWait = 0.35 + rng() * 0.5; }
    }
  }
  /* WHERE TO WITH HIM: a body's length past the thing between him and the gun,
     round the nearer end of it, else straight away from the gun; null = nothing
     can hit him where he lies. */
  function outOfTheLine(c, q) {
    const foe = c.npcTarget || c.curTarget, M = IQ();
    if (!foe || foe.dead || !foe.pos) return undefined;
    const fx = foe.pos.x, fz = foe.pos.z, y = q.pos.y || 0;
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(q.pos.x, y + 0.45, q.pos.z, fx, (foe.pos.y || 0) + 1.4, fz)) return null;
    const h = M && M.cover ? M.cover(c, fx, fz, { force: true, range: 12 }) : null, x = h ? h.x : q.pos.x, z = h ? h.z : q.pos.z;
    const d = Math.hypot(x - fx, z - fz) || 1, ux = (x - fx) / d, uz = (z - fz) / d, on = h ? 1.3 : 7, tx = x + ux * on, tz = z + uz * on;
    let via = null;
    if (h && M.geom.walkBlocked(q.pos.x, q.pos.z, tx, tz, c, y)) {
      const b = h.ref, mx = (b.minX + b.maxX) / 2, mz = (b.minZ + b.maxZ) / 2, half = (Math.abs(uz) * (b.maxX - b.minX) + Math.abs(ux) * (b.maxZ - b.minZ)) / 2 + 0.95; let bd = 1e9;
      for (let s = -1; s <= 1; s += 2) { const vx = mx - uz * half * s, vz = mz + ux * half * s, l = Math.hypot(vx - q.pos.x, vz - q.pos.z); if (l < bd && !M.geom.pointBlocked(vx, vz, c, y)) { bd = l; via = { x: vx, z: vz }; } }
    }
    return { x: tx, z: tz, via: via, v: 1.35 };
  }
  function helpMate(c, dt, near) {
    const q = c._aidTo, M = IQ();
    if (c._aidWait > 0) { c._aidWait -= dt; return false; }
    const r = CBZ.cityAid.tend(c, q, outOfTheLine);
    if (M && M.drill) M.drill(c, r === "go" ? _bentLow : null);
    if (!r) return false;
    c.sees = false;
    const dx = q.pos.x - c.pos.x, dz = q.pos.z - c.pos.z;
    if (r === "go") { stepTo(c, dx, dz, c.baseSpeed * 1.1, dt, near); return true; }
    if (c.armed) holsterGun(c, true);
    c.state = "patrol";
    if (c.controlled) {                                      // he has him by the collar: the verb walks them, the legs go at that pace
      const v = c._aidX == null || !(dt > 0) ? 0 : Math.min(3, Math.hypot(c.pos.x - c._aidX, c.pos.z - c._aidZ) / dt);
      c._aidX = c.pos.x; c._aidZ = c.pos.z; c.speed = v;
      if (near) animChar(c.char, v, dt);
    } else { c._aidX = null; holdFace(c, dx, dz, dt, near); }
    return true;
  }

  // ---- per-frame update --------------------------------------------------
  CBZ.onUpdate(35, function (frameDt) {
    if (!econ()) return;
    if (CBZ.net && CBZ.net.noSim()) return;   // multiplayer guest: cops are host-synced puppets
    if (g.state === "playing") maintain(frameDt);
    frame++;
    // prune dead/lost car suspects
    for (let i = carSuspects.length - 1; i >= 0; i--) { const c = carSuspects[i]; if (!c || c.dead || c.pullover !== 4) carSuspects.splice(i, 1); }

    const P = CBZ.player, camx = CBZ.camera.position.x, camz = CBZ.camera.position.z;
    const stars = g.wanted | 0;
    _uniformTrust = !!(CBZ.cityOutfitCopTrust && CBZ.cityOutfitCopTrust());
    const A = arenaW();
    const cops = CBZ.cityCops;
    matesDown(frameDt);
    for (let i = cops.length - 1; i >= 0; i--) {
      const c = cops[i];
      let dt = frameDt;
      if (c.dead) {
        if (c._lawReg) LAW.discharge(c);
        if (c.tag) c.tag.visible = false;
        c.deadT += dt;
        // A DEAD OFFICER USED TO LAST EIGHT SECONDS. That number is the owner's
        // "even those cops" in one constant: interact.js's corpse verbs scan
        // CBZ.cityCops, so a uniform and a plate carrier were lootable in
        // principle and unreachable in practice — you could not cross the
        // street before the body deleted itself. city/morgue.js's persistence
        // law replaces the timer (nearest-N never reap; nothing reaps inside
        // the padded screen), and an ambulance is what actually clears him.
        // Every loop in this file already guards `c.dead`, so a held corpse
        // costs the roster nothing — liveCops()/liveSwat()/liveAmbient() all
        // skip it and the finite-force pool is untouched.
        // Degrade-safe: no morgue.js → the exact 8 s cull it always had.
        const mayCull = CBZ.corpseMayReap ? CBZ.corpseMayReap(c) : c.deadT > 8;
        if (mayCull && !c.culled) CBZ.cityDismissCop(c);
        // hold the render LOD on a persisted body exactly like a live one, so
        // a corpse across the map costs no draw call while it waits for EMS.
        else if (!c.culled && c.group) {
          const cdx = c.pos.x - camx, cdz = c.pos.z - camz;
          c.group.visible = cdx * cdx + cdz * cdz < 300 * 300;   // a body you shot at range stays drawn
        }
        continue;
      }
      // The helicopter's pilot is still this exact roster NPC, seated in Air-1.
      // Keep the hidden foot rig out of patrol/targeting until the aircraft has
      // physically landed and releaseChopperPilot returns them to the precinct.
      if (!c._lawReg) LAW.enlist(c);
      _dt = dt; _near = copAnim(c, camx, camz);
      if (c._airPilot) { c.sees = false; c.curTarget = null; c.speed = 0; continue; }
      // Same contract for the SWAT van: these are real, named roster actors,
      // but the van owns their transform until its rear doors open.
      if (c._swatPassenger) { c.sees = false; c.curTarget = null; c.npcTarget = null; c.speed = 0; continue; }
      // ---- TAKING SOMEBODY DOWN: systems/predator.js owns this officer's body
      // for the length of the hold (it drives the pose and anchors the victim to
      // him). Patrol logic must not walk him out from under his own tackle.
      if (c._seizing) { c.sees = true; c.curTarget = null; c.npcTarget = null; c.speed = 0; c.rage = null; continue; }
      // ---- HANDS ON THE PLAYER (systems/arrest.js's take: the cuffs, the
      // escort): the verb has his body; the beat must not walk him off it
      if (c._arresting) { c.sees = true; c.curTarget = null; c.npcTarget = null; c.speed = 0; c.rage = null; continue; }
      // ---- COME FOR WHO RULES (city/insiders.js): the court's officers go where city/errand.js sends them, at its pace, up the
      // steps and in at the door. The beat had their legs, and they walked up and down before the house
      if (c._insider && c.controlled && !c.rage) {
        c.sees = false; c.curTarget = null; c.npcTarget = null;
        if (CBZ.boardingHolds && CBZ.boardingHolds(c)) { c.speed = 0; continue; }
        const o = c.moveOrder, L = !o && c.path && c.path.length ? c.path : null, q = o || (c.state === "idle" ? null : L ? L[0] : c._errandTo), d = q ? Math.hypot(q.x - c.pos.x, q.z - c.pos.z) : 0;
        if (q && d > (o ? 0.3 : 0.5)) { stepTo(c, q.x - c.pos.x, q.z - c.pos.z, o ? o.speed : c._errandTo && c._errandTo.run ? 3.4 : 1.8, dt, true); }
        else { c.speed = 0; animChar(c.char, 0, dt); }
        if (L && d < 1.2) L.shift();
        continue;
      }
      // ---- TAKING SOMEBODY IN (city/custody.js): the cuffs, the pat-down, the
      // walk to the unit. Custody walks and animates him until it hands him back
      // His own detail can also take him into custody. Leave him free
      // to resist until he surrenders or the arrest team has control.
      if (c._custodyJob || c.restraint || (c._custody && (c.surrender || c.controlled || c._custody.state !== "taken"))) { c.sees = false; c.curTarget = null; c.npcTarget = null; c.rage = null; continue; }
      // ---- AT A CAR DOOR (city/pullout.js): the door beats have his body
      // until whoever was in that seat is out on the pavement
      if (c._pulling) { c.sees = true; c.speed = 0; c.rage = null; continue; }
      // ---- SEATED IN A CRUISER OR CLIMBING OUT THROUGH ITS DOOR:
      // vehicles.js / moves_posture.js owns his body until his feet clear the door
      if (c._inUnitSeat || c._exitingCar || (CBZ.moves && CBZ.moves.carBeat && CBZ.moves.carBeat(c))) {
        c.sees = false; c.curTarget = null; c.npcTarget = null; c.speed = 0; c.rage = null; continue;
      }
      // A foreign bulletin is for the receiving agency. The original
      // pursuit returns to its own station, even if local stars remain.
      const local = CBZ.jurisdiction?.mayPursue(c) !== false;
      if (c._postWas && !c._call && !((g.wanted | 0) >= 1) && !g._citySurrender) { c._post = c._postWas; c._postWas = null; }      // (cityPoliceFetch)
      const suspect=c._fugitive||c.curTarget;
      const remoteCase=suspect?.netKind==="player"&&CBZ.netWanted?.(suspect.netId)>0&&CBZ.jurisdiction?.mayPursue(c,suspect)!==false;
      if (!local && !remoteCase && !c.npcTarget && !c._call && !c._arrestingPlayer) {
        c.sees = false; c.curTarget = null; c.searchT = 0; c.arrestT = 0;
        if (!c.ambient && !c._post && !c._watch) c.giveUp = true;
      }
      if (!c.sees && !c.gunstop && !c._post && !c._exitPt && !(c._radioT > 0) &&
          !c._seizing && !c._arresting && !c._custodyJob && !c._pulling && !c.curTarget) {
        const cdx = c.pos.x - camx, cdz = c.pos.z - camz;
        if (cdx * cdx + cdz * cdz > 65 * 65 && ((frame + i) % 3) !== 0) {
          c._stagDt = (c._stagDt || 0) + dt;
          continue;
        }
      }
      if (c._stagDt) { dt = Math.min(0.15, dt + c._stagDt); c._stagDt = 0; }
      // ---- ON THE PAVEMENT (a lunge that missed, a blow that dropped him):
      // STRIKE's fall has the rig and gets him up in its own time
      // A cop uses the same KO clock as civilians. The fall solver already
      // animates a grounded rig and must never be advanced twice in a frame.
      const rising = c.char?.fall?.on && c.char.fall.phase === "getup";
      if (c.ko > 0 || rising) {
        c.ko = Math.max(c.char?._searchTake ? 0.05 : 0, (c.ko || 0) - dt);
        c.speed = 0; c.sees = false;
        if ((rising || _near) && !CBZ.body?.busy?.(c)) animChar(c.char, 0, dt);
        continue;
      }
      // wrapping his own wound once it is quiet (systems/vitals.js)
      if (c._vt && CBZ.vitals && CBZ.vitals.busy(c)) { c.speed = 0; c.sees = false; if (_near) animChar(c.char, 0, dt); continue; }
      if (CBZ.body && CBZ.body.busy && CBZ.body.busy(c)) { c.sees = false; continue; }
      if (c._aidTo && helpMate(c, dt, _near)) continue;      // a partner on the ground (§OFFICER DOWN)
      // OUT IN THE TOWNS (src/frontier/beat.js): the round, the stop, the word at a car window. He walks and stands by the same
      // legs as every officer here; what for is that file's
      if (c._beatMan) { _csH.c = c; _csH.dt = dt; _csH.near = _near; c.sees = false; if (c._beatMan.step(c, dt, _csH)) continue; }
      // a cop running a GUN STOP is driven by updateGunStop() — keep him out of the
      // normal hunt/arrest logic so he just stands you down over the weapon.
      if (c.gunstop) { c.sees = false; continue; }
      // SIZING UP A UNIFORM (outfits.js's close look): he has stopped to ask a
      // stranger in a police uniform who he is, and stands facing him
      if (c._lookAt && c._lookAt.pos && CBZ.now < (c._lookUntil || 0)) {
        c.sees = false;
        standIdle(c, Math.atan2(c._lookAt.pos.x - c.pos.x, c._lookAt.pos.z - c.pos.z), dt, _near);
        continue;
      }
      // ---- LEAVING THE STATION (see spawnCop): to the front step, then the
      // beat or the hunt. Not while the man he is after is in the hall with
      // him; a leg that cannot be walked in 12 s is given up.
      if (c._exitPt) {
        const X = c._exitPt, ex = X.x - c.pos.x, ez = X.z - c.pos.z;
        X.t += dt;
        const inHall = P && P.pos && stars > 0 && Math.hypot(P.pos.x - X.ix, P.pos.z - X.iz) < 10;
        if (Math.hypot(ex, ez) < 1.0 || X.t > 12 || inHall) c._exitPt = null;
        else { c.sees = false; exitStep(c, X.x, X.z, c.baseSpeed * (stars > 0 ? 1.2 : 0.75), dt, _near); continue; }
      }
      // ---- RADIO BEAT: stopped, eyes toward the trouble, hand on the shoulder
      // mic. He is briefly NOT advancing — visible (exploitable) procedure; the
      // reinforcement hold in maintain() releases as this call ends.
      if (c._radioT > 0) {
        c._radioT -= dt;
        c.sees = false;
        const lk = g.cityLastKnown;
        const nearR = copAnim(c, camx, camz);
        standIdle(c, lk ? Math.atan2(lk.x - c.pos.x, lk.z - c.pos.z) : c.group.rotation.y, dt, nearR);
        if (nearR) radioPose(c.char);
        continue;
      }
      // ---- POSTED AT A ROADBLOCK: hold the slot behind the engine block, gun
      //      up the street. A WALL, not a turret nest — fire only on a suspect
      //      inside ~40u with a true sightline. On teardown each officer jogs
      //      to the cruiser before the unit rolls (then returns to the pool).
      if (c._post) {
        const post = c._post;
        const nearB = copAnim(c, camx, camz);
        // A ROADBLOCK is staged against a live pursuit, so its officers are
        // always gunned up. A STANDING post (a highway checkpoint) is not: an
        // officer waving traffic through with a rifle out reads as martial
        // law, and it also destroys the moment a checkpoint DOES draw down.
        // post.relaxed opts a post into "holstered while nothing is wrong";
        // the instant you have stars or he can see you, the same code below
        // arms him. Absent the flag every existing post is byte-identical.
        if (post.relaxed && !post.foe && (stars | 0) === 0 && !c.sees) { if (c.armed) holsterGun(c); }
        else if (!c.armed) drawGun(c, "post");
        if (c.shootCD > 0) c.shootCD -= dt;
        // MOUNTING UP is THIS roadblock's officers only. `_post` began life
        // private to the pursuit roadblock, so "the wall is leaving" could
        // safely mean "everyone holding a post walks to the cruiser". It is
        // not private any more — city/checkpoints.js and city/power.js both
        // stand officers on `_post` now — and without this membership test a
        // citywide roadblock standing down MARCHES EVERY POSTED OFFICER IN THE
        // WORLD to its cruiser and rbDetachCop's them out of CBZ.cityCops. A
        // highway checkpoint 800 m away silently loses its crew to a chase it
        // was never part of.
        if (RB.state === 2 && RB.cops.indexOf(c) >= 0) {        // mounting up — the wall is leaving
          post.mountT += dt;
          const m = post.mount;
          const mx = m && m.pos ? m.pos.x : RB.x, mz = m && m.pos ? m.pos.z : RB.z;
          const mdx = mx - c.pos.x, mdz = mz - c.pos.z;
          // at the cruiser's door he gets in; one who never reached it goes
          // only where nobody sees him, else he walks off duty on his feet
          if (Math.hypot(mdx, mdz) < 2.0 || (post.mountT > 2.2 && (!CBZ.leave || CBZ.leave.unseen(c.pos)))) { rbDetachCop(c); continue; }
          if (post.mountT > 8) { rbStraggler(c); continue; }
          stepTo(c, mdx, mdz, c.baseSpeed * 1.15, dt, nearB);
          continue;
        }
        const hdx = post.x - c.pos.x, hdz = post.z - c.pos.z;
        if (Math.hypot(hdx, hdz) > (post.tol || 0.8)) { stepTo(c, hdx, hdz, post.v || c.baseSpeed, dt, nearB); continue; }      // (tol, v: a line before a crowd, city/mob.js)
        // (one of the crowd before his line has a gun and shoots: city/mob.js names him to the two who are nearest. He stays where he stands)
        if (post.foe) {
          const q = post.foe;
          if (CBZ.now > post.foeT || q.dead || !q.pos || q.ko > 0 || q.surrendered || !q.armed || c._noGun) { post.foe = null; c.curTarget = null; }
          else {
            const fx = q.pos.x - c.pos.x, fz = q.pos.z - c.pos.z;
            if (!c.armed) drawGun(c, "target");
            c.curTarget = q; if (c.shootCD > 0) c.shootCD -= dt; else if (c.armed) { c.shootCD = 0.5 + rng() * 0.35; fireAt(c, q, Math.hypot(fx, fz), dt); }
            standIdle(c, Math.atan2(fx, fz), dt, nearB); continue;
          }
        }
        const pdx = P.pos.x - c.pos.x, pdz = P.pos.z - c.pos.z, pd = Math.hypot(pdx, pdz);
        if (c._losCD == null) c._losCD = rng() * 0.25;
        c._losCD -= dt;
        if (c._losCD <= 0) { c._losCD = 0.22 + rng() * 0.12; c._losClear = pd < 40 && !P.dead && LAW.sight(c, CBZ.city.playerActor, 40, !!c.sees); }
        c.sees = local && pd < 40 && !P.dead && stars >= 1 && !!c._losClear && !_uniformTrust;
        c.curTarget = c.sees ? CBZ.city.playerActor : null;    // feeds the aim pose + gun visibility
        // arrest-first: the wall is PRESSURE, not an execution squad — posted
        // officers hold fire until deep heat (4★+) or the force has been fired
        // upon. Flag off = the old fire-on-sight wall.
        const postLethal = !arrestFirst() || stars >= 4 || (CBZ.now - (g._copsFiredUponT || -1e9)) < 15000;
        // the reaction/settle beat has to advance EVERY frame, not only on the
        // frames the cooldown happens to be up — otherwise a posted officer's
        // reaction timer ticks once per shot cycle and never elapses at all.
        { const _M = IQ(); if (_M && _M.aimTick && c.sees) _M.aimTick(c, CBZ.city.playerActor, dt); }
        if (c.sees && postLethal && c.shootCD <= 0) {
          c.shootCD = (c.swat ? 0.2 : 0.55) + rng() * 0.3;
          fireAt(c, CBZ.city.playerActor, pd, dt);
        }
        standIdle(c, c.sees ? Math.atan2(pdx, pdz) : Math.atan2(post.fx, post.fz), dt, nearB);
        continue;
      }
      // stars out = guns out: the call is in, leather clears. (The 0★ holstering
      // lives in the patrol branch below, behind a calm-hysteresis, so the belt
      // can never flap mid-fight.)
      if ((stars >= 1 || c.swat) && !c.armed) drawGun(c);
      if (c.retarget > 0) c.retarget -= dt;
      if (c.shootCD > 0) c.shootCD -= dt;

      // (re)choose a target periodically — but DON'T re-lock onto the player while
      // we're mid-SEARCH (we lost sight; go investigate the last-known spot, not
      // beeline to their live position). We only re-acquire when we can see again.
      if (c.retarget <= 0 && !(c.searchT > 0)) {
        c.retarget = 0.6; c.curTarget = chooseTarget(c);
        // lost you and nobody else to chase → go work the last sighting
        if (!c.curTarget && c._blindToPlayer && g.cityLastKnown) goSearch(c, g.cityLastKnown);
      }
      let tgt = c.searchT > 0 ? null : c.curTarget;
      if(tgt?.netKind==="player"&&(!CBZ.netWanted?.(tgt.netId)||tgt.dead||CBZ.jurisdiction?.mayPursue(c,tgt)===false)){
        c.curTarget=tgt=null;c.sees=false;c._remoteCuff=0;c._fugitive=null;
      }
      // a car suspect overrides if one is near + this cop is free
      if (!c.npcTarget && (!tgt || tgt === CBZ.city.playerActor && stars === 0)) {
        const cs = nearestCarSuspect(c.pos);
        if (cs) c.chaseCar = cs; else c.chaseCar = null;
      } else c.chaseCar = null;
      // HEARD IT (brain.perception.noise, fed by CBZ.cityGunshot): a free
      // officer who hears gunfire goes to LOOK, after his own reaction beat —
      // never the whole precinct on the same frame, never omniscient homing.
      if (!tgt && !c.chaseCar && !(c.searchT > 0) && !c.giveUp && !c._duty) {
        const h = LAW.heard(c);
        if (h) {
          goSearch(c, h);
          copBark(c, h.kind === "gunshot" ? ["Shots fired! I'm on my way!", "Those were gunshots!", "Shots fired! I need backup!"] : ["What was that?", "Hey! What's going on over there?"]);
        }
      }

      const near = copAnim(c, camx, camz);

      // ---- behaviour ----
      if (c.giveUp) {
        c.state = "leave";
        // de-escalation, NOT a casualty: an officer who stands down walks off
        // duty and returns to the reserve (the force is unchanged — only a KILL
        // depletes it). Guard with _returned so the same body can't bank twice.
        // He walks back toward the precinct and clocks off once he is out of
        // the player's world (70 m from the lens) or has walked for 25 s. The
        // old version marched every stood-down officer to the WEST EDGE OF THE
        // MAP and deleted him on a coin flip every 240 frames, so a finished
        // chase left a conga line of cops trudging across the whole city.
        c._leaveT = (c._leaveT || 0) + dt;
        const lcx = c.pos.x - camx, lcz = c.pos.z - camz;
        // ...and only a body free to leave does (CBZ.bodyMayLeave): never one
        // you shot and put on the floor, never one still on your screen.
        if ((c._leaveT > 25 || lcx * lcx + lcz * lcz > 70 * 70) && (!CBZ.bodyMayLeave || CBZ.bodyMayLeave(c))) { if (c.group.parent) c.group.parent.remove(c.group); if (!c._returned && c.kind === "cop") { c._returned = true; forcePool = Math.min(POLICE_FORCE_MAX(), forcePool + 1); } LAW.discharge(c); cops.splice(i, 1); continue; }
        const home = (c._office != null && CBZ.frontier?.lawPlan?.(c._office)) ||
          (CBZ.cityPoliceStation && CBZ.cityPoliceStation());
        let gx, gz;
        if (home && Math.hypot(home.x - c.pos.x, home.z - c.pos.z) > 6) { gx = home.x - c.pos.x; gz = home.z - c.pos.z; }
        else { gx = c.pos.x - P.pos.x; gz = c.pos.z - P.pos.z; }       // no precinct: just away from you
        stepTo(c, gx, gz, c.baseSpeed * 0.7, dt, near); continue;
      }

      // chase a fleeing car
      if (c.chaseCar && !tgt) {
        const car = c.chaseCar;
        const gx = car.pos.x - c.pos.x, gz = car.pos.z - c.pos.z, gd = Math.hypot(gx, gz);
        // stopped (boxed in, crashed): he goes to the driver's door and
        // pulls him out (city/pullout.js), which files the arrest
        if (CBZ.pullOut && CBZ.pullOut.copTry(c, car, gd)) continue;
        stepTo(c, gx, gz, c.baseSpeed, dt, near);
        continue;
      }

      // hunting an offender (player or NPC)
      if (tgt && !tgt.dead) {
        const isPlayer = tgt === CBZ.city.playerActor;
        const tx = tgt.pos.x, tz = tgt.pos.z;
        let dx = tx - c.pos.x, dz = tz - c.pos.z, dist = Math.hypot(dx, dz);

        // LINE OF SIGHT + lost-sight memory through the shared tactics module
        // (systems/aitactics.js), whose raycast is the brain's perception
        // occlusion: re-tested on a throttled per-cop cadence, glass-breach
        // re-confirm, the chopper beam as a "painted" sighting, and the brain's
        // memory.see() stamped on every confirmed look.
        const painted = isPlayer && CBZ.cityChopperPaints && CBZ.cityChopperPaints();
        _losO.painted = painted; _losO.targetY = CBZ.chestY(tgt); _losO.rng = rng; _losO.target = tgt;
        const losRes = AT.updateLOS(c, tx, tz, dt, _losO);
        if (isPlayer && losRes.sees) g.cityLastKnown = { x: tx, z: tz, t: CBZ.now };
        if (losRes.justLost) {
          c.curTarget = null; c.retarget = 0.4;
          LAW.release(c);
          goSearch(c, isPlayer ? (g.cityLastKnown || { x: c.lkx, z: c.lkz }) : { x: c.lkx, z: c.lkz });
          continue;
        }
        // BLIND, HE WORKS WHERE HE LAST SAW YOU. Between losing the line and
        // the search kicking in, every step below (flank, approach, corner
        // work) aims at his last sighting (updateLOS's lkx/lkz), never at your
        // live position through the wall.
        if (!c.sees && c.lkx != null) { dx = c.lkx - c.pos.x; dz = c.lkz - c.pos.z; dist = Math.hypot(dx, dz); }

        // ---- THE AUTHORITY LADDER (city/law.js over CBZ.brain.authority) ----
        // warn -> order -> (comply) approach -> cuff, running escalates to a
        // takedown, a gun out and aimed escalates to lethal when the ROE says
        // so. The wanted level sets the ROE; being FIRED UPON (cityHurtCop
        // stamps a 15 s force-wide window and a per-cop memory) or 4+ stars
        // skip the ladder. The Chief holding the stand-down order is still the
        // gate: arrestFirst() false = the ladder may end in a bullet from the first star.
        const firedUpon = isPlayer && ((CBZ.now - (g._copsFiredUponT || -1e9)) < 15000 ||
          (c._firedUponT != null && (copClock - c._firedUponT) < 25));
        const roe = LAW.roe(c, tgt, isPlayer, stars, firedUpon, arrestFirst());
        let wantShoot = false, law = null;
        const collar = isPlayer ? collarIsAnothers(c) : false;
        if(tgt.netKind==="player"){
          // The host steers this officer. The suspect's own client does
          // intake, so another player cannot be caught in their place.
          const level=CBZ.netWanted(tgt.netId);
          wantShoot=level>=4||level>=3&&tgt.armed;
          LAW.release(c);
          if(!wantShoot){
            if(!tgt.driving&&c.sees&&dist<1.55&&Math.abs(c.pos.y-tgt.pos.y)<1.4){
              c._remoteCuff=(c._remoteCuff||0)+dt;
              if(c._remoteCuff>=.68){CBZ.netCuff?.(c,tgt);c._remoteCuff=0;}
            }else c._remoteCuff=0;
            lawMove(c,"chase",dx,dz,dist,dt,near);continue;
          }
        }else if (collar) {
          // A COLLAR IN PROGRESS IS NOT A FIREFIGHT, AND IT IS ONE OFFICER'S.
          // The man with his hands on you (arrest.js's take) or the arc's
          // officer (wanted.js) finishes it; every other unit stands down.
          // They used to keep their approach and close to 1.5 m, every one of
          // them, a ring of bodies the escort could not walk through: the
          // owner's "they all surround me and don't finish the job".
          LAW.release(c); c.arrestT = 0;
          standBy(c, dx, dz, dist, dt, near, collar === "cover");
          continue;
        } else if (isPlayer && g.busted) {
          // the arc's own officer between its beats: the scene places him
          LAW.release(c); c.arrestT = 0;
          holdFace(c, dx, dz, dt, near);
          continue;
        } else if (isPlayer && P.driving) {
          // a driving suspect is pursued; the cuffs only go on a man on foot.
          // Once the car is STOPPED (boxed in, crashed, parked) one officer
          // goes to your door and pulls you out (city/pullout.js), the rest
          // cover him; on the pavement the ordinary arrest takes over.
          wantShoot = roe === "shoot"; LAW.release(c);
          if (!wantShoot && P._vehicle && CBZ.pullOut && CBZ.pullOut.copTry(c, P._vehicle, dist)) continue;
        } else if (!isPlayer && CBZ.pullOut && CBZ.pullOut.carOf(tgt)) {
          // an NPC suspect in a car: the same door, the same pull
          wantShoot = roe === "shoot"; LAW.release(c);
          if (!wantShoot && CBZ.pullOut.copTry(c, CBZ.pullOut.carOf(tgt), dist)) continue;
        } else if (isPlayer && CBZ.cityHostageDeters && CBZ.cityHostageDeters(c, tgt)) {
          // HOSTAGE STANDOFF: non-sniper officers hold fire, keep their weapon
          // trained on the hostage-taker, maintain a safe perimeter (7.5-14 m),
          // and shout demands to let the hostage go.
          LAW.release(c); c.arrestT = 0;
          drawGun(c, "target");
          c._gunLowered = false;
          c._calmT = 0;
          if (c.sees && CBZ.actorAimAt) CBZ.actorAimAt(c, tgt);
          if (c.sees && dist < 28 && CBZ.cityHostageBark) CBZ.cityHostageBark(c, "cop");
          if (!c.sees) {
            stepTo(c, dx, dz, c.baseSpeed * 0.75, dt, near);
          } else if (dist < 7.0 && dist > 0.1) {
            // back up slightly while keeping eyes on the suspect
            stepTo(c, -dx, -dz, c.baseSpeed * 0.45, dt, near);
            c.group.rotation.y = Math.atan2(dx, dz);
          } else if (dist > 14.5) {
            stepTo(c, dx, dz, c.baseSpeed * 0.65, dt, near);
          } else {
            holdFace(c, dx, dz, dt, near);
          }
          continue;
        } else if (c.sees || (c.lostT || 0) < 1.5) {
          // (losing him is the LOS/search code's call, never "fled" into the ladder)
          const st = isPlayer ? LAW.playerState(c, false) : LAW.pedState(tgt, c, false);
          _decO.roe = roe; _decO.dist = dist; _decO.sees = c.sees; _decO.reason = isPlayer ? (g.cityCrimeLabel || "wanted") : "offender";
          law = LAW.decide(c, tgt, dt, st, _decO);
          wantShoot = law.lethal || !!(isPlayer && CBZ.cityIsSniper && CBZ.cityIsSniper(c) && CBZ.cityPlayerHostage && CBZ.cityPlayerHostage());
        }
        // PROCEDURE: the gun leaves the belt when the stop calls for it — an
        // armed suspect, lethal authority, or the player under challenge (drawn
        // but LOWERED: the challenge stance; fireAt clears it when it's live).
        // A plain collar of an unarmed NPC brawler stays hands-on.
        if (wantShoot || tgt.armed || (isPlayer && law)) drawGun(c, wantShoot ? "target" : tgt.armed ? "armed-threat" : "order");
        c._gunLowered = !!(law && !wantShoot && c.armed);
        c._calmT = 0;

        // assign each cop a FLANK lane so they don't bunch up — left/right/center
        // by index so a squad surrounds you instead of conga-lining single file.
        AT.flankLane(c, i, 3);

        // the ladder's footwork: brain.authority already walked/stopped the
        // primary this frame when it had something to do; everything else
        // (the cover ring, the chase beyond taser range, holding a stance)
        // is police.js's.
        if (law && !wantShoot) { if (!LAW.acted(c)) lawMove(c, law.mode, dx, dz, dist, dt, near); continue; }

        // ---- SHOOT (only with a REAL line of fire) — and DUCK FOR COVER between
        //      bursts. The c.sees flag already proves a torso-height sightline; here
        //      we re-check from the actual MUZZLE so a barrel poking past a corner
        //      can't squeeze a shot through a wall the body can't see through.
        const M = IQ();
        // KEEP THE REACTION BEAT TICKING BETWEEN SHOTS. fireAt only runs when
        // shootCD has elapsed, so without this the settle/reaction timers would
        // only advance on trigger frames and a cop would appear to "snap" onto
        // a target he had actually been tracking for a second.
        if (M && M.aimTick && c.sees) M.aimTick(c, tgt, dt);
        if (isPlayer) c._eyeT = c.sees ? (c._eyeT || 0) + dt : 0;      // how long he has had you, without a break (clean)
        if (c.swat && wantShoot && shieldDrill(c, tgt, isPlayer, dx, dz, dist, dt, near)) continue;
        // THE SHOOTER TOKEN — the anti-chaos, applied to the police too. Six
        // responding units used to unload simultaneously the instant they had a
        // line; at most two (three for a SWAT stack) hold fire authority on one
        // mark now, and the rest work angles or hold cover. NOBODY got weaker:
        // the same officers put out the same rounds, they take turns doing it.
        let mayShoot = true;
        /* POSITIONS FOR THE POLICE (combat_iq 3b, NPC_IQ_COP_POSITIONS). An officer
           with lethal authority, in the firing envelope and with eyes on (or in his
           place behind something, where he may lose them for a moment), fights the
           way every other gun in the city does: posture() says where he stands, when
           he is down behind it and when it is his turn to come up. Beyond 28 m, or
           with no sight, the hunt below closes first (breach, doors, corners). */
        const posOn = !!(M && M.posture && CBZ.CONFIG.NPC_IQ_POSITIONS !== false && CBZ.CONFIG.NPC_IQ_COP_POSITIONS !== false);
        let placed = null;
        if (posOn && wantShoot && dist > 3 && dist < 28 && (c.sees || (M.dug && M.dug(c)))) {
          // posture() steers a .target the cop rig never had (a plain vector with the one method it calls)
          if (!c.target) c.target = { x: c.pos.x, y: 0, z: c.pos.z, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } };
          placed = c._iqSlot = M.posture(c, tgt, dt) || "fire";
          mayShoot = placed === "fire" || placed === "peek" || dist < 6;
        } else if (M && M.slot && wantShoot && c.sees) {
          const sl = M.slot(c, tgt, dt);
          mayShoot = (sl === "fire");
          c._iqSlot = sl;
        }
        const fireReach = (CBZ.cityIsSniper && CBZ.cityIsSniper(c)) ? 55 : 30;
        if (wantShoot && c.sees && dist < fireReach && mayShoot) {
          // SET FEET, THEN FIRE (combat_iq 3c, cop half). With the position
          // doctrine live an officer does not pull the trigger at a full
          // stride — the measured before/after showed every round leaving at
          // 3.9 m/s because the plant only ever happened AFTER the shot. He
          // fires standing (or nearly), at point blank, or — the escape valve
          // — after holding his trigger through 2.5 s of movement with a live
          // line, so a dry position pocket can never mute the police.
          const setFeet = !posOn || (c.speed || 0) < 1.2 || dist < 6 || (c._holdFireT || 0) > 2.5;
          if (c.shootCD <= 0 && setFeet) {
            c._holdFireT = 0;
            c.shootCD = (c.swat ? 0.16 : 0.5) + rng() * 0.3;   // fireAt overwrites this when the tier layer is live
            fireAt(c, tgt, dist, dt);   // fireAt does the final muzzle→target clearLineOfFire gate
            // after a burst, an armed target may make a cop break to cover briefly
            if (!placed && isPlayer && stars >= 2 && playerArmed() && rng() < (c.swat ? 0.12 : 0.28)) AT.coverArm(c, { dur: 1.0 + rng(), rng });
          } else if (c.shootCD <= 0) {
            c._holdFireT = (c._holdFireT || 0) + dt;           // withholding on the move
          }
        }

        // ---- STOP TO SHOOT (systems/combat_iq.js 3c). An officer does not
        //      fire on the run: with the fire token, eyes on, and the range
        //      his weapon wants he PLANTS — feet still, spine squared on the
        //      mark — and moves again when the token passes or the mark
        //      breaks the band. Mid-burst (he just pulled the trigger) the
        //      halt applies to every officer, token or not. The old code let
        //      a cop jog to 4–9 m while fireAt snapped his spine at you every
        //      shot and the mover lerped it back — the exact run-and-gun
        //      twitch the position wave removes from the gangs. Skips: close
        //      quarters (arrest footwork), active cover-peek beats, wounded
        //      officers (the cover-hold branch below owns them), flag-off.
        if (M && M.moveGate && wantShoot && (c.sees || placed) && dist > 2.6 && (placed || !(c._coverT > 0) &&
            !(c.hp != null && c.maxHp && c.hp < c.maxHp * 0.34))) {
          const mg = M.moveGate(c, tgt, dist, placed || (mayShoot ? "fire" : (c._iqSlot || "")));
          if (mg && mg.halt) { holdFace(c, dx, dz, dt, near); continue; }
        }

        // ---- HOLD A POSITION SOMEBODY IS PAID TO HOLD. An officer without the
        //      fire token, or one below his nerve, gets a REAL wall between him
        //      and the gun instead of shuffling sideways in the open. The cover
        //      point comes from combat_iq's collider query — the same boxes the
        //      player collides with, so anything solid enough to stop a body is
        //      solid enough to stop a round. Falls straight through to the
        //      perpendicular sidestep below when there is nothing to hide behind.
        if (!placed && M && M.cover && wantShoot && (c._iqSlot === "cover" || (c.hp != null && c.maxHp && c.hp < c.maxHp * 0.34))) {
          const cv = M.cover(c, tx, tz);
          if (cv) {
            const cdx = cv.x - c.pos.x, cdz = cv.z - c.pos.z;
            if (Math.hypot(cdx, cdz) > 1.1) { stepTo(c, cdx, cdz, c.baseSpeed * 1.15, dt, near); continue; }
            holdFace(c, dx, dz, dt, near);
            continue;
          }
        }

        // the army is coming: he closes the street and waits for it (ring)
        if (isPlayer && wantShoot && ring(c, dx, dz, dist, dt, near)) continue;

        if (placed) {
          const gx = c.target.x - c.pos.x, gz = c.target.z - c.pos.z;
          if (Math.hypot(gx, gz) < M.arrive(c)) holdFace(c, dx, dz, dt, near);
          else stepTo(c, gx, gz, c.baseSpeed * (c.sees ? 1 : 1.12), dt, near);
          continue;
        }

        // taking cover: sidestep perpendicular to the target, then peek back out
        // (shared cover-peek cycle — systems/aitactics.js)
        if (c._coverT > 0) {
          const step = AT.coverPeek(c, dx, dz, dist, dt, PEEK_O);
          if (step) { stepTo(c, step.x, step.z, c.baseSpeed * 1.1, dt, near); continue; }
        }

        // ---- NO LINE OF FIRE → BREACH THE GLASS, else ROUTE TO THE DOOR, else
        //      FLANK. A wanted shooter who can't see the target because a
        //      STOREFRONT WINDOW (and its wall) sits between them now SHOOTS THE
        //      GLASS OUT instead of milling — the broken pane reads as open air
        //      (cityShotHole), so next frame c.sees flips clear and the chase
        //      below closes straight through the hole. cityNpcBreachGlass only
        //      fires when there's genuinely breakable glass on the firing lane
        //      within reach, so cops never plink random windows. No glass + the
        //      target is INSIDE a building we're walled out of → make for that
        //      building's DOOR instead of grinding on the facade. Both routed
        //      through the shared breachOrRoute (systems/aitactics.js); cops opt
        //      into BOTH capabilities (canBreach + canRouteDoors) — other armed
        //      NPCs via squadai.js currently opt into neither (street fighters,
        //      not building-clearing officers).
        if (wantShoot) {
          ROUTE_O.rng = rng;
          const detour = AT.breachOrRoute(c, tgt, tx, tz, dist, dt, ROUTE_O);
          if (detour) {
            if (detour.kind === "breach") c.shootCD = Math.max(c.shootCD, 0.18);   // the breach round IS this beat's shot
            const spd = detour.kind === "breach" ? c.baseSpeed : c.baseSpeed * 1.05;
            stepTo(c, detour.x, detour.z, spd, dt, near);
            continue;
          }
        }

        // BLIND FLANK: "can't see them, work the corner" perpendicular dodge
        // (shared — systems/aitactics.js), flipping side every ~1.2-2.0s.
        if (wantShoot && !c.sees && dist < 42) {
          BLIND_O.rng = rng;
          const step = AT.blindFlank(c, dx, dz, dist, dt, BLIND_O);
          stepTo(c, step.x, step.z, c.baseSpeed * 1.05, dt, near);
          continue;
        }

        // approach with a FLANK offset so the squad encircles, and hold a
        // firing-line distance once we're a threat-range shooter.
        const flankAmt = isPlayer && stars >= 3 ? 7 : 4;
        const appr = AT.flankApproach(c, dx, dz, dist, flankAmt);
        const stop = (wantShoot && dist < (isPlayer ? (stars >= 3 ? 9 : 4) : 8)) ? (isPlayer && stars >= 3 ? 8 : 5) : 1.5;
        const spd = c.baseSpeed * (c.sees ? 1 : 1.12);     // sprint a touch when chasing blind
        if (dist > stop) stepTo(c, appr.x, appr.z, spd, dt, near);
        else holdFace(c, dx, dz, dt, near);
        continue;
      }

      // ---- SEARCH: go to last-known, then sweep nearby before giving up ----
      // (shared sweep state machine — systems/aitactics.js searchTick; the
      // player RE-ACQUIRE shout stays cop-specific procedure, inline below)
      if (c.searchT > 0 && (stars >= 1 || c.npcSearch)) {
        // RE-ACQUIRE: if we catch sight of the wanted player again mid-sweep, drop
        // the search and resume the hunt (GTA: spotted you again → back to chase).
        if (stars >= 1 && !CBZ.player.dead) {
          c._reacqCD = (c._reacqCD || 0) - dt;
          const painted = CBZ.cityChopperPaints && CBZ.cityChopperPaints();
          if (painted || c._reacqCD <= 0) {
            c._reacqCD = 0.18 + LAW.jitter(c, 3) * 0.1;
            if (painted || LAW.sight(c, CBZ.city.playerActor, 30, false)) {
              c.searchT = 0; c.searchGoal = null; c._sweepGoal = null; c.curTarget = CBZ.city.playerActor; c.retarget = 0.5; c.sees = true; c.lostT = 0;
              // a SHOUT, not radio-speak — he's within 30u, you'd genuinely hear it
              if (rng() < 0.5) copSay(c, "There he is!", 1.2);
              continue;
            }
          }
        }
        c.sees = false;
        if (!c.npcSearch && g.cityLastKnown) { const rx = g.cityLastKnown.x - c.pos.x, rz = g.cityLastKnown.z - c.pos.z; if (ring(c, rx, rz, Math.hypot(rx, rz), dt, near)) continue; }
        if (!c.searchGoal && g.cityLastKnown && !c.npcSearch) c.searchGoal = { x: g.cityLastKnown.x, z: g.cityLastKnown.z };
        SWEEP_O.rng = rng;
        const step = AT.searchTick(c, dt, SWEEP_O);
        if (step) stepTo(c, step.x, step.z, c.baseSpeed * (step.sweeping ? 0.7 : 1), dt, near);
        if (c.searchT <= 0) { c.searchGoal = null; c._sweepGoal = null; c.npcSearch = false; if (stars === 0 && !c.ambient) c.giveUp = true; }
        continue;
      }

      // ---- patrol (ambient, no target) — BEAT PROCEDURE, not wandering drones --
      c.sees = false; c.npcTarget = null;
      // de-escalation: back on the beat the challenge state clears (a future
      // hunt starts with a fresh FREEZE and full patience, gun un-lowered)
      if (c._challenged || (c._law && c._law.suspect)) { LAW.release(c); c._gunLowered = false; }
      // calm streets: after a few quiet seconds the sidearm goes back on the belt
      if (c._sheet && CBZ.riotShield.held(c)) CBZ.riotShield.sling(c, true);
      if (stars === 0 && !c.swat && c.armed) { c._calmT = (c._calmT || 0) + dt; if (c._calmT > 2.5) holsterGun(c); }

      if (c._call) { if (stars >= 2) callDone(c); else { onCall(c, dt, near); continue; } }

      // MOVE-ALONG duty: walk the scene (corpse / brawl / rough sleeper), say the
      // line, wave the block off, hold it a beat. Assigned by scanDuty — one
      // citywide at a time, 0★ only. Vagrants are shooed, never targeted.
      if (c._duty) {
        const D = c._duty, p = D.ped;
        const stale = stars !== 0 || !p || (D.kind === "corpse" ? p._copSecured : (p.dead || (p.npcWanted | 0) >= 1));
        if (stale) { c._duty = null; if (dutyCop === c) dutyCop = null; }
        else {
          const ddx = p.pos.x - c.pos.x, ddz = p.pos.z - c.pos.z, dd = Math.hypot(ddx, ddz);
          if (dd > 2.4 && D.hold == null) { stepTo(c, ddx, ddz, c.baseSpeed * 0.85, dt, near); continue; }
          if (D.hold == null) {
            D.hold = 2.6;
            copBark(c, D.kind === "corpse" ? ["Step back, please. This is a crime scene.", "Back up! Get behind the car!", "Nobody touch anything!"]
              : D.kind === "brawl" ? ["HEY! Break it up! NOW!", "Get off each other and walk away!", "Keep it up and you're both going to jail!"]
                : ["You can't sleep here. You've got to move.", "Come on, get up. Let's go.", "Don't make me come back here."]);
            disperse(c, p.pos.x, p.pos.z, D.kind);
          }
          D.hold -= dt;
          standIdle(c, Math.atan2(ddx, ddz), dt, near);
          if (D.hold <= 0) {
            if (D.kind === "corpse") p._copSecured = true;   // scene secured — one visit per body
            c._duty = null; if (dutyCop === c) dutyCop = null;
          }
          continue;
        }
      }

      // PAIR UP: foot beats walk in twos (real procedure). Lead strolls the
      // route; the partner holds the right-shoulder slot and stops when he stops.
      // THE PAIRING IS THE CORPORAL'S: `pairUp` makes the caller the LEAD and
      // the other body his partner, which is a field-training relationship, not
      // two rookies deciding to walk together. Gating the INITIATOR (COP_LADDER
      // "partner") is what makes a two-officer beat read as somebody's squad.
      if (c.ambient && !c.swat) {
        if (c._mate && (c._mate.dead || c._mate.giveUp || c._mate.culled)) { c._mate = null; c._lead = false; }
        c._pairT = (c._pairT || 0) - dt;
        if (!c._mate && c._pairT <= 0) { c._pairT = 3; if (copCan(c, "partner")) pairUp(c); }
      }
      const M = c._mate;
      const mateBusy = M && (M.curTarget || M.npcTarget || M.chaseCar || M.searchT > 0 || M.gunstop || M._radioT > 0 || M._duty || (CBZ.body && CBZ.body.busy && CBZ.body.busy(M)));
      if (M && !c._lead && !mateBusy) {
        // FOLLOWER: formation just off the lead's right shoulder
        c._pauseT = 0;                                   // the lead owns the pauses
        if (M._pauseT > 0) { standIdle(c, M.group.rotation.y, dt, near); continue; }
        const h = M.group.rotation.y;
        const gx = M.pos.x + Math.cos(h) * 1.2 - Math.sin(h) * 0.5 - c.pos.x;
        const gz = M.pos.z - Math.sin(h) * 1.2 - Math.cos(h) * 0.5 - c.pos.z;
        const gd = Math.hypot(gx, gz);
        if (gd > 0.8) stepTo(c, gx, gz, gd > 6 ? c.baseSpeed : Math.min(c.baseSpeed, Math.max(1.6, (M.speed || 0) * 1.25)), dt, near);
        else standIdle(c, h, dt, near);
        continue;
      }

      // LEAD (or solo): stroll the beat with an occasional stop-and-look pause —
      // a cop looking around his block.
      if (c._pauseT > 0) { c._pauseT -= dt; standIdle(c, c.group.rotation.y, dt, near); continue; }
      if (c.ambient) {
        c._beatT = (c._beatT == null ? 8 + rng() * 14 : c._beatT - dt);
        if (c._beatT <= 0) { c._beatT = 16 + rng() * 20; c._pauseT = 2.2 + rng() * 2.4; continue; }
      }
      // DISTRICT-WEIGHTED BEAT (police-district-weight): an idle patrol cop picks
      // its next goal via copBeatPoint — a road point bordering a cops-WEIGHTED
      // lot, so police presence follows the district's cops value (busy cores
      // draw more beats than the quiet docks/outskirts). lotCum gives EVERY lot a
      // min weight of 1, so even a zero-cops district can still be picked (the
      // min floor — nowhere is left wholly unpatrolled). Falls back to a plain
      // road point if the arena lacks the weighted picker (stripped/headless).
      if (!c.patrolGoal || Math.hypot(c.pos.x - c.patrolGoal.x, c.pos.z - c.patrolGoal.z) < 4) {
        // an island town walks its beat ALONG its pavements, corner to corner
        // (world/island_town.js beatNext): a point anywhere on the island,
        // walked in a straight line, went through the houses in between
        const weighted = (CBZ.CONFIG && CBZ.CONFIG.CITY_PATROL_DISTRICT_WEIGHT !== false) && A.copBeatPoint;
        const rp = A.beatNext ? A.beatNext(c.pos, c) : weighted ? A.copBeatPoint() : A.randomRoadPoint();
        c.patrolGoal = { x: rp.x, z: rp.z };
      }
      stepTo(c, c.patrolGoal.x - c.pos.x, c.patrolGoal.z - c.pos.z, c.baseSpeed * 0.6, dt, near);
    }

    updateChopper(frameDt);
    updatePursuers(frameDt);
    updateUnits(frameDt);
    tickCalls(frameDt);
    rbUpdate(frameDt);
    updateSwatVan(frameDt);
    updateGunStop(frameDt);
    copClock += frameDt;
    if (barkCD > 0) barkCD -= frameDt;
    scanDuty(frameDt);
  });

  // enter SEARCH mode aimed at the last-known position (GTA "?" investigate).
  // (shared arm — systems/aitactics.js searchStart; falls back inline if the
  // module didn't load so a cop can still search, just without sharing it.)
  function goSearch(c, last) {
    if (!last || last.x == null) { c.giveUp = (g.wanted | 0) === 0 && !c.ambient; return; }
    AT.searchStart(c, last, { dur: 6 + rng() * 4, rng });
    c.npcSearch = !((g.wanted | 0) >= 1);   // searching for an NPC offender, not you
  }

  function nearestCarSuspect(pos) {
    let best = null, bd = 70 * 70;
    for (const c of carSuspects) { const dd = (c.pos.x - pos.x) * (c.pos.x - pos.x) + (c.pos.z - pos.z) * (c.pos.z - pos.z); if (dd < bd) { bd = dd; best = c; } }
    return best;
  }

  // EVERY COP STEP GOES THROUGH CBZ.brain.act. The brain tries CBZ.moves
  // (the MOVES lead's one locomotion layer) first and falls back to the
  // "city-law" executor city/law.js registered over rawStep/rawHold/rawFace
  // below — i.e. exactly this file's old movement, until moves exists.
  // _dt/_near are set per officer at the top of the behaviour loop so the
  // executor (which the brain may also call from inside authority.step)
  // animates with the right frame.
  let _dt = 0.016, _near = false;
  const _mv = { speed: 0, arrive: 0.05 };
  function brainAct() { const b = CBZ.brain; return b && b.act && b.act.moveTo ? b.act : null; }
  // (dx, dz) is a DIRECTION to walk at `spd` (callers pass a full delta, a
  // navigator's next step or a flight vector alike), so it is a waypoint leg:
  // the motor carries the speed, and motorIdle is where he brakes.
  const _copStep = { speed: 0, leg: true, stop: 0.3, accel: 3.6, face: null, lod: 1 };
  function stepTo(c, dx, dz, spd, dt, near) {
    _dt = dt; _near = near;
    const A = c._lawReg ? brainAct() : null;
    if (A) { _mv.speed = spd; if (A.moveTo(c, c.pos.x + dx, c.pos.z + dz, _mv)) return; }
    rawStep(c, dx, dz, spd, dt, near);
  }
  /* WHOSE COLLAR. The player is in somebody's hands (arrest.js's live take),
     in the cuffs under the arc (g.busted), or walking off in cuffs nobody
     holds yet: an officer who is not the one doing it is a perimeter. */
  function collarIsAnothers(c) {
    if (c._arrestingPlayer) return false;              // the arc's own officer: wanted.js has him
    if (g.busted) return "walk";
    const AR = CBZ.arrest, h = AR && AR.active ? AR.active() : null;
    if (!(h && h.officer && h.officer !== c && !h.done)) return false;
    // while the cuffs are still going on, backup COVERS him close (arrest.js
    // counts it against your struggle); once they are on, the ring opens out
    return h.phase === "reach" || h.phase === "cuffing" ? "cover" : "walk";
  }
  /* THE PERIMETER, THEN THE BEAT. A loose ring 5-9 m out, facing the
     collar (in case it goes wrong), for a few seconds; then he goes back to
     work the way a stood-down officer does (giveUp: back toward the precinct
     and his unit, off the street once he is out of your world). A man who
     tears loose and runs is the hunt again: _standByT clears the moment the
     collar is not another man's. */
  const STANDBY_T = 7, RING_IN = 5, RING_OUT = 9, COVER_IN = 1.8, COVER_OUT = 2.5;
  function standBy(c, dx, dz, dist, dt, near, cover) {
    if (c._standByAt == null || copClock - c._standByAt > 1) c._standByT = 0;   // a fresh collar, a fresh wait
    c._standByAt = copClock;
    if (cover) {
      // the cuffs are going on: close cover, not a second pair of hands
      if (dist < COVER_IN) stepTo(c, -dx, -dz, c.baseSpeed * 0.5, dt, near);
      else if (dist > COVER_OUT) stepTo(c, dx, dz, c.baseSpeed, dt, near);
      else holdFace(c, dx, dz, dt, near);
      return;
    }
    c._standByT += dt;
    if (c._standByT > STANDBY_T && !c.swat) {
      c._standByT = 0; c.curTarget = null; c.sees = false; c.giveUp = true;
      if (c.armed) holsterGun(c);
      return;
    }
    if (dist < RING_IN) stepTo(c, -dx, -dz, c.baseSpeed * 0.55, dt, near);
    else if (dist > RING_OUT) stepTo(c, dx, dz, c.baseSpeed * 0.8, dt, near);
    else holdFace(c, dx, dz, dt, near);
  }
  // stand still, squared up on (dx,dz)
  function holdFace(c, dx, dz, dt, near) {
    _dt = dt; _near = near;
    const A = c._lawReg ? brainAct() : null;
    if (A && A.stop && A.face) { A.face(c, c.pos.x + dx, c.pos.z + dz); A.stop(c); return; }
    rawFace(c, c.pos.x + dx, c.pos.z + dz); rawHold(c);
  }
  const _copSteer = { x: 0, z: 0 };
  function rawStep(c, dx, dz, spd, dt, near) {
    const gd = Math.hypot(dx, dz) || 1;
    const Mv = CBZ.moves, m = Mv.motor(c);
    _copStep.speed = spd; _copStep.accel = spd > 3 ? 5.5 : 3.6;
    let hx = dx / gd, hz = dz / gd;
    // WALLS: the crowd's own context kernel (city/citynav.js, the same one
    // peds.js walks with), its last choice fed back so the side it picked
    // round a building is KEPT. A straight-line step into a facade was the
    // stood-down officer's dance: the motor's stuck detour turned him 83
    // degrees off the wall, straight again, into it again (police.js:3776
    // was the third-largest yaw writer flipping sign in the trace).
    const CN = CBZ.cityNav;
    // (the last metres straight, and round when the goal is behind him: cityNav.lastLeg, shared with the street's own people)
    const leg = CN && CN.lastLeg ? CN.lastLeg(c.pos.x, c.pos.y || 0, c.pos.z, hx, hz, gd, c._steerX || 0, c._steerZ || 0) : 0;
    if (leg === 2) { c._steerX = 0; c._steerZ = 0; }
    if (CN && CN.contextSteer && gd > 1.2 && leg !== 1) {
      const psx = c._steerX || 0, psz = c._steerZ || 0;
      const out = CN.contextSteer(c.pos.x, c.pos.z, hx, hz, null, 0, psx, psz, _copSteer, 1, c.pos.y || 0);   // the walls of HIS storey
      if (out && (out.x || out.z)) { c._steerX = out.x; c._steerZ = out.z; hx = out.x; hz = out.z; }
    } else { c._steerX = 0; c._steerZ = 0; }
    // (at a walk he goes round people as they go round him; whoever he is after, and anybody right where he is going, is no obstacle)
    _copStep.nbrs = null; _copStep.nbrN = 0; _copStep.lod = near ? 0 : 1;
    if (near && spd < 3 && gd > 1.8 && CBZ.cityNbrs) { const n = CBZ.cityNbrs(c, !c.curTarget, c.curTarget); if (n) { _copStep.nbrs = CBZ.cityNbrs.list; _copStep.nbrN = n; } }
    Mv.step(m, c.pos, c.group.rotation.y, c.pos.x + hx * 4, c.pos.z + hz * 4, _copStep, dt);
    _copStep.nbrs = null; _copStep.nbrN = 0;
    c.group.rotation.y = m.yaw;
    c.speed = m.speed;
    finalizeMove(c);
    if (near) walkPose(c, m.gs, dt);
  }
  // the leg out of a station's hall: straight down the door's axis on the
  // motor alone. The brain's walk and the city's context kernel steered him
  // round the hall instead (the kernel reads Gang City's blocks, not an
  // island building's walls), and three officers circled the desk all day.
  function exitStep(c, x, z, spd, dt, near) {
    const Mv = CBZ.moves, m = Mv.motor(c);
    _copStep.speed = spd; _copStep.accel = 3.6;
    Mv.step(m, c.pos, c.group.rotation.y, x, z, _copStep, dt);
    c.group.rotation.y = m.yaw;
    c.speed = m.speed;
    finalizeMove(c);
    if (near) walkPose(c, m.gs, dt);
  }
  // stop: the motor brakes him (a few tenths of a second, never a freeze in a
  // frame) holding the heading rawFace has been turning him to
  function rawHold(c) {
    if (!c.group) { c.speed = 0; finalizeMove(c); return; }
    motorIdle(c, c.group.rotation.y, _dt, _near);
  }
  // face: the motor's bounded turn (CBZ.moves.face), never a snap
  function rawFace(c, x, z) {
    const dx = x - c.pos.x, dz = z - c.pos.z;
    if (dx * dx + dz * dz < 1e-6 || !c.group) return;
    const Mv = CBZ.moves;
    c.group.rotation.y = Mv.face(Mv.motor(c), c.group.rotation.y, Math.atan2(dx, dz), _dt);
  }
  // THE LAW'S FOOTWORK for one ladder mode (city/law.js decide()). Every
  // move/stop decision has a start/stop BAND so an officer on the edge of a
  // radius doesn't step-stop-step every other frame while you shuffle.
  function band(c, dist, startR, stopR) {
    if (c._lawMv) { if (dist < stopR) c._lawMv = false; }
    else if (dist > startR) c._lawMv = true;
    return c._lawMv;
  }
  function lawMove(c, mode, dx, dz, dist, dt, near) {
    const sp = c.baseSpeed;
    switch (mode) {
      case "chase":                                       // he ran: close hard
        c._lawMv = true;
        if (dist > 1.1) stepTo(c, dx, dz, sp * 1.05, dt, near); else holdFace(c, dx, dz, dt, near);
        return;
      case "approach":                                    // hands shown: walk up, cuffs out
        if (band(c, dist, 1.9, 1.35)) stepTo(c, dx, dz, sp * 0.42, dt, near); else holdFace(c, dx, dz, dt, near);
        return;
      case "cover": {                                     // partner holds the ring, gun lowered
        if (band(c, dist, 11, 8.5)) {
          const a = AT.flankApproach(c, dx, dz, dist, 5);
          stepTo(c, a.x, a.z, sp * 0.8, dt, near);
        } else holdFace(c, dx, dz, dt, near);
        return;
      }
      case "hold":                                        // orders are given from ~9 m, squared up
        if (band(c, dist, 10.5, 8.0)) stepTo(c, dx, dz, sp * 0.75, dt, near); else holdFace(c, dx, dz, dt, near);
        return;
      default:
        c._lawMv = false; holdFace(c, dx, dz, dt, near);
    }
  }
  // bind this file's bodies into the law's executor (act.use "city-law")
  LAW.bindPolice({
    step: function (c, dx, dz, spd) { rawStep(c, dx, dz, spd, _dt, _near); },
    hold: function (c) { rawHold(c); },
    face: function (c, x, z) { rawFace(c, x, z); },
    say: function (c, line, secs) { return copSay(c, line, secs); },
    drawGun: drawGun,
    tackle: startTackle,
    openCarry: openCarry,
  });
  function finalizeMove(c) {
    // a crossing taken back by the net before the push-out (systems/bodymove.js)
    if (CBZ.bodyNet) CBZ.bodyNet.settle(c);
    // feet clearance is the player's and every ped's (CBZ.moves.FEET_CLEAR):
    // a kerb, a stylobate or a lobby slab is stepped onto, not a wall
    const clr = (CBZ.moves && CBZ.moves.FEET_CLEAR) || 0.42;
    if (CBZ.collideWalk) CBZ.collideWalk(c.pos, COP_R, c.pos.y + clr, c.pos.y + 1.7);
    { const AW = arenaW(); if (AW) AW.clampToCity(c.pos, COP_R); }
    /* AN OFFICER STANDS ON THE FLOOR UNDER HIM, in every mode (CBZ.moves'
       feet, the player's own rule). Gang City used to pin every officer to
       y = 0 ("the street is its datum"), but Gang City has kerbs, lobby slabs
       and storeys: an officer who followed a suspect indoors stood in the
       ground-floor slab to the shins, and one sent up a floor was dragged
       back to street level under it. */
    if (!(CBZ.moves && CBZ.moves.feet && CBZ.moves.feet(c, c.pos, _dt) != null)) c.pos.y = 0;
  }

  // (GUN-PROP VISIBILITY used to live here: hideOccludedGuns flipped every
  // armed cop's gun in and out of his hand every 0.12 s on c.sees, a LOS probe
  // that itself flickers. That blink WAS the "pulls guns out randomly" on a
  // hunt. A drawn officer who cannot see his man now carries at LOW READY,
  // muzzle down, and only aims on a mark: systems/actorweapons.js
  // CBZ.gunDiscipline.)

  /* THE SHIELD MAN AND THE FILE BEHIND HIM (entities/shieldarm.js). One of a SWAT team has the ballistic shield and a pistol: he
     walks at his man with it up, shooting past its edge, and up to three of the others come along behind him, one hand's breadth off;
     from six metres they spread out to both sides and he goes in and puts it in his face. */
  const FILE = 3, IN = 6, BACK = [0.92, 1.85, 2.85], SIDE = [0.34, -0.32, 0.12], SHOVES = ["shieldFace", "shieldEdge", "shieldSweep"];
  function giveSheet(c) { const RS = CBZ.riotShield; if (!RS || !RS.take || !RS.take(c, "ballistic", { word: "POLICE", seed: served * 7 + 3 })) return; c._sheet = true; c.weapon = "Pistol"; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(c); }
  function shieldDrill(c, tgt, isPlayer, dx, dz, dist, dt, near) {
    const RS = CBZ.riotShield; if (!RS || (isPlayer && (CBZ.player.driving || ringed()))) return false;
    if (c._sheet) c._sheet = !!RS.of(c); if (c._sheet) {
      if (RS.of(c).slung) RS.sling(c, false);
      RS.guard(c, c.sees || dist < 30); if (!c.sees || dist > 26) return false;
      c._drill = tgt; c._drillAt = copClock; const F = c._file; if (F) for (let i = F.length - 1; i >= 0; i--) if (F[i].dead || F[i].ko > 0 || copClock - F[i]._fileAt > 0.6) F.splice(i, 1);
      if (c.shootCD <= 0 && dist > 2) fireAt(c, tgt, dist, dt);
      if (dist < 2.1 && !(c._shoveT > copClock) && CBZ.verbs && CBZ.verbs.strike) { c._shoveT = copClock + 1.9 + rng() * 1.2; c._shoveN = (c._shoveN | 0) + 1; CBZ.verbs.strike(c, isPlayer && CBZ.verbs.playerActor ? CBZ.verbs.playerActor() : tgt, { kind: SHOVES[c._shoveN % 3], heavy: true, rng, onLand: shoveLand }); }
      if (dist > 1.5) stepTo(c, dx, dz, dist > 14 ? 3.0 : dist > IN ? 1.9 : 2.6, dt, near); else holdFace(c, dx, dz, dt, near);
      return true;
    }
    if (dist < IN + (c._fileAt === copClock - dt ? -0.6 : 0.6)) return false;
    let L = c._lead2; if (!(L && L._drill === tgt && copClock - L._drillAt < 0.5 && !L.dead && RS.held(L))) { L = null; for (const q of CBZ.cityCops) if (q._sheet && q !== c && q._drill === tgt && copClock - q._drillAt < 0.5 && !q.dead && RS.held(q) && Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) < 14 && (q._file || (q._file = [])).length < FILE) { L = q; break; } c._lead2 = L; if (!L) return false; }
    const F = L._file || (L._file = []); let n = F.indexOf(c); if (n < 0) { if (F.length >= FILE) { c._lead2 = null; return false; } n = F.push(c) - 1; } c._fileAt = copClock;
    const lx = tgt.pos.x - L.pos.x, lz = tgt.pos.z - L.pos.z, l = Math.hypot(lx, lz) || 1, fx = lx / l, fz = lz / l, gx = L.pos.x - fx * BACK[n] - fz * SIDE[n] - c.pos.x, gz = L.pos.z - fz * BACK[n] + fx * SIDE[n] - c.pos.z, d = Math.hypot(gx, gz);
    if (n < 2 && c.sees && c.shootCD <= 0 && d < 1 && dist < 28) fireAt(c, tgt, dist, dt);
    if (d > 0.22) stepTo(c, gx, gz, Math.min(c.baseSpeed, 1.2 + d * 2.4), dt, near); else holdFace(c, dx, dz, dt, near);
    return true;
  }
  function shoveLand(res) {
    const c = res.attacker, t = res.target; if (!t || t.dead) return; const at = c ? c.pos : res.from || t.pos, dmg = (9 + rng() * 6) * (res.dmgMul || 1);
    if (CBZ.worldSfx) CBZ.worldSfx("thud", t.pos.x, t.pos.z, { volume: 0.9, pitch: 0.8 });
    if (t.isPlayer && !t.netHurt) CBZ.cityHurtPlayer && CBZ.cityHurtPlayer(dmg, at.x, at.z, "beaten by police", false, c || null); else if (t.netHurt) t.netHurt(dmg, at.x, at.z, "beaten by police", c ? { by: c } : null); else if (res.shield) return; else if (CBZ.cityHurtPed) CBZ.cityHurtPed(t, dmg, { fromX: at.x, fromZ: at.z, cause: "beaten", attacker: c, sheet: true, force: 0 });
  }

  const _copWP = { x: 0, y: 0, z: 0 };   // where an officer's round lands on a ped (reused)
  // fireAt(c, tgt, dist, dt) — dt is optional and only used by the competence
  // layer (systems/combat_iq.js). Returns true if a round actually left the gun.
  /* TWENTY GUNS ROUND ONE MAN. Every one of them hit: 280 health a second at five
     stars, a man on foot had less than a second once they were all there, and no
     care in the world helped him. They all shoot, and it is loud round him; but a
     clean shot past the others is had by two or three at a time, and they take
     turns at it (a turn is a few seconds, then he lets somebody else). From four
     stars on; a car is a bigger thing to hit. Below that there are few enough. */
  const TURN = [], TURN_T = 3000, IDLE_T = 900, REST_T = 9000;      // ms
  let turnEnd = -1e9;                   // when the last turn was over: from the ring nobody takes the next one for GAP_T (your moment to run)
  const GAP_T = 1100;
  let turnAsked = -1e9;                 // when somebody was last told "not now" (two lone officers do not wait for anybody)
  function fireTurn(c) {
    const stars = g.wanted | 0, P = CBZ.player; if (stars < 4) return true;
    // (the police's own clock, in ms: CBZ.now is the wall's, and wherever it jumps back
    // every turn was over at once and two of them had him in the same second)
    const now = copClock * 1000, wait = ringed();
    // (the army has it: from the ring one at a time; and where its soldiers are, nobody, unless you come at them)
    if (wait && CBZ.armyHunt.near() > 0 && P && P.pos && c.pos && Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z) > 10) return false;
    // (he has had you for four seconds and you do not move: they have the range, and nobody waits for anybody)
    const still = wait && (c._eyeT || 0) > 4 && (P.speed || 0) < 0.6;
    const cap = wait ? (still ? 2 : 1) : (stars >= 5 ? 2 : 3) * (P && P.driving ? 2 : 1);
    for (let i = TURN.length - 1; i >= 0; i--) { const q = TURN[i]; if (q.c.dead || now - q.t > IDLE_T || now < q.t || now - q.from > TURN_T) { q.c._turnRest = now - turnAsked < 1500 && now >= turnAsked ? now + REST_T : 0; turnEnd = now; TURN.splice(i, 1); } }
    for (let i = 0; i < TURN.length; i++) if (TURN[i].c === c) { TURN[i].t = now; return true; }
    if (wait && now - turnEnd < (still ? GAP_T / 2 : GAP_T) && now >= turnEnd) return false;
    if ((c._turnRest || 0) > now && now - turnAsked < 1500) return false;
    if (TURN.length >= cap) { turnAsked = now; return false; }
    TURN.push({ c: c, t: now, from: now }); return true;
  }
  CBZ.cityFireTurn = fireTurn;
  /* AND A CLEAN SHOT IS NOT EVERY SHOT. The skill table (systems/combat_iq.js)
     knows how far off you are and whether you run; it does not know that you came
     round the corner this very moment, that half of you is behind it, or that it is
     dark. From four stars on, on foot, that counts: the first rounds go past you
     and are the warning. 1 = you stand in the open in daylight. */
  const BREATH = 1.4;                   // s he must have had you before one can hit (half of it at arm's length)
  function clean(c, dist) {
    const P = CBZ.player; if ((g.wanted | 0) < 4 || !P || P.driving) return 1;
    if (c._eyeT != null && c._eyeT < (dist > 5 ? BREATH : BREATH / 2)) return 0;
    let k = 1; const L = CBZ.clearLineOfFire;
    if (L && dist > 1.6) {
      const nx = (P.pos.z - c.pos.z) / dist * 0.42, nz = -(P.pos.x - c.pos.x) / dist * 0.42, ey = (c.pos.y || 0) + 1.4, py = P.pos.y || 0; let hid = 0;
      if (!L(c.pos.x, ey, c.pos.z, P.pos.x + nx, py + 1.25, P.pos.z + nz)) hid++;
      if (!L(c.pos.x, ey, c.pos.z, P.pos.x - nx, py + 1.25, P.pos.z - nz)) hid++;
      if (!L(c.pos.x, ey, c.pos.z, P.pos.x, py + 0.45, P.pos.z)) hid++;
      k = [1, 0.5, 0.28, 0.15][hid];
    }
    if ((P.speed || 0) > 3.4) k *= 0.45;                                  // (a man running, at twenty metres, off the shoulder)
    else if (P.crouch && dist > 10) k *= 0.75;
    if (!(CBZ.cityChopperPaints && CBZ.cityChopperPaints()) && !(CBZ.armyEyes && CBZ.armyEyes.light && CBZ.armyEyes.light()) && CBZ.lightAt) { const l = +CBZ.lightAt(P.pos.x, P.pos.z); if (l >= 0) k *= 0.4 + 0.6 * Math.min(1, l); }
    return k;
  }
  /* THE RING. When the army is on its way for you the police stop storming: they
     shut the streets round the place you were last seen, keep their guns on it and
     wait. Two of them follow you, one corner at a time, so that you are never alone;
     the others stand where they are, twenty to forty metres off, and shoot when you
     show yourself. They used to come round every corner at once, and a man who did
     everything right was dead after a minute, before a single soldier was there. */
  const SHUT_IN = 20, SHUT_OUT = 40, PAIR = [], CORNER_T = 5, PAIR_IN = 13, REACH = 27;      // (a rifleman among them reaches 30 m)
  function ringed() { const P = CBZ.player, A = CBZ.armyHunt; return (g.wanted | 0) >= 5 && !!P && !P.driving && !!(A && A.coming && A.coming()); }
  let pairAt = -1;
  function pairOf(c) {
    if (copClock - pairAt > 0.5 || copClock < pairAt) {
      pairAt = copClock; const K = g.cityLastKnown || CBZ.player.pos, L = CBZ.cityCops, d = (q) => Math.hypot(q.pos.x - K.x, q.pos.z - K.z);
      for (let i = PAIR.length - 1; i >= 0; i--) { const q = PAIR[i]; if (q.dead || q.ko > 0 || L.indexOf(q) < 0 || d(q) > 60) PAIR.splice(i, 1); }
      while (PAIR.length < 2) { let best = null, bd = 60; for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || q.dead || q.ko > 0 || q.ambient || q._rbForce || q.inCar || PAIR.indexOf(q) >= 0) continue; const e = d(q); if (e < bd) { bd = e; best = q; } } if (!best) break; PAIR.push(best); }
    }
    return PAIR.indexOf(c);
  }
  function ring(c, dx, dz, dist, dt, near) {
    if (!ringed()) return false;
    const n = pairOf(c);
    if (n >= 0) {
      // (the two who follow: the first goes round the corner, the second when he is there)
      // and they keep their distance: they are there to see where you are, not to take
      // you at arm's length (most of what he lost he lost between five and twelve metres)
      if (c.sees) { c._cornerT = 0; if (dist < PAIR_IN) stepTo(c, -dx, -dz, c.baseSpeed * 0.5, dt, near); else if (dist > REACH) stepTo(c, dx, dz, c.baseSpeed, dt, near); else holdFace(c, dx, dz, dt, near); return true; }
      c._cornerT = (c._cornerT || 0) + dt;
      if (c._cornerT > CORNER_T * (1 + n)) return false;
      holdFace(c, dx, dz, dt, near); return true;
    }
    if (dist > SHUT_OUT) stepTo(c, dx, dz, c.baseSpeed, dt, near);
    else if (dist < SHUT_IN && !c.sees) stepTo(c, -dx, -dz, c.baseSpeed * 0.7, dt, near);
    else holdFace(c, dx, dz, dt, near);
    return true;
  }
  function fireAt(c, tgt, dist, dt) {
    // A MAN IN CUFFS IS NOT SHOT (systems/cuffedplayer.js): his hands are
    // behind his back. Officers hold fire and walk him; if he runs, the lone
    // escort's chase (systems/arrest.js) takes him down, not a round.
    if (tgt && tgt.isPlayer && !tgt.netKind && CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) { c.shootCD = Math.max(c.shootCD || 0, 0.5); return false; }
    // NOR ONE WITH HIS HANDS UP (city/wayout.js): the gun stays on him, silent
    if (tgt && tgt.isPlayer && !tgt.netKind && CBZ.cityHandsUp && CBZ.cityHandsUp()) { c.shootCD = Math.max(c.shootCD || 0, 0.3); if (CBZ.actorAimAt) CBZ.actorAimAt(c, tgt); return false; }
    // HOSTAGE DETERRENCE: regular officers & SWAT hold fire when the player
    // holds a live hostage; only a sniper can take the precision shot.
    if (CBZ.cityHostageDeters && CBZ.cityHostageDeters(c, tgt)) {
      c.shootCD = Math.max(c.shootCD || 0, 0.45);
      c._gunLowered = false;
      drawGun(c, "target");
      if (CBZ.actorAimAt) CBZ.actorAimAt(c, tgt);
      if (CBZ.cityHostageBark) CBZ.cityHostageBark(c, "cop");
      return false;
    }
    const isSniperCop = !!(CBZ.cityIsSniper && CBZ.cityIsSniper(c));
    // COMPETENCE FIRST, before any of the visual commitment below: a shooter who
    // has just swung onto a new mark has not finished REACTING yet, and a cop
    // who fires on the frame he sees you is the "they're really bad at shooting"
    // bug wearing the opposite mask. shot() also hands back the cooldown, so the
    // burst rhythm lives in ONE place instead of being retyped at both call
    // sites — and the damage it returns is scaled to hold this officer's DPS on
    // the shared ladder (a beat cop 9.5 HP/s, a SWAT officer 25).
    const M = IQ();
    let _shot = null;
    if (M && M.shot) {
      const base = isSniperCop ? (42 + rng() * 14) : ((c.swat ? 10 : 7) + rng() * 5);
      _shot = M.shot(c, tgt, dist, dt || 0, base);
      if (_shot && !_shot.fire) { c.shootCD = Math.max(c.shootCD || 0, _shot.cd); return false; }
    }
    // the gun is OUT and aimed now (clear any challenge/occlusion lowering;
    // a still-holstered cop forced into a fire path ALWAYS clears leather first)
    c._gunLowered = false; c._gunHidden = false;
    drawGun(c, "fired");
    if (c.armed && CBZ.gunReach && !CBZ.gunReach(c, dt)) { c.shootCD = Math.max(c.shootCD || 0, 0.05); return false; }      // (it is being made)
    if (c.armed && CBZ.syncActorWeapon) CBZ.syncActorWeapon(c);
    if (CBZ.actorAimAt) CBZ.actorAimAt(c, tgt);
    // the gun comes onto him before the trigger breaks (actorweapons.js)
    if (CBZ.actorOnMark && !CBZ.actorOnMark(c, tgt, dt)) { c.shootCD = Math.max(c.shootCD || 0, 0.05); return false; }
    const from = CBZ.actorMuzzle ? CBZ.actorMuzzle(c, tmp) : { x: c.pos.x, y: (c.pos.y || 0) + 1.4, z: c.pos.z };
    // FINAL line-of-fire gate from the CHEST, not the muzzle tip: a cop pressed
    // against a facade can poke the barrel INSIDE/THROUGH the 0.4 wall box, and a
    // ray born inside a FrontSide box sees no faces (the filmed shot-through-wall
    // bug). The chest centre is collider-guaranteed outside walls; the muzzle
    // stays the tracer/flash origin only.
    const aimPoint = { x: tgt.pos.x, y: (tgt.pos.y || 0) + 1.3, z: tgt.pos.z };
    if (tgt.isPlayer && !tgt.netHurt) CBZ.playerTorsoPoint?.(aimPoint);
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(c.pos.x, (c.pos.y || 0) + 1.4, c.pos.z, aimPoint.x, aimPoint.y, aimPoint.z)) {
      c.sees = false; c.lostT = (c.lostT || 0) + 0.25;   // treat as a momentary loss → flank/reposition
      return false;
    }
    // the roll first, so the round drawn does what it did (gunfx.js: it stops
    // in the target, or goes past and lands behind it)
    const hitP = _shot ? _shot.hit
      : Math.max(0.18, 0.85 - dist * 0.02 - (tgt.isPlayer && CBZ.player.sprint ? 0.18 : 0));
    const hitRoll = rng() < hitP * (tgt.isPlayer && !tgt.netKind ? clean(c, dist) : 1) && (!tgt.isPlayer || !!tgt.netKind || fireTurn(c));
    const cw = c.weapon || (c.swat ? "smg" : "sidearm");
    if (CBZ.tracer) CBZ.tracer(from, aimPoint, { muzzleScale: c.swat ? 1.15 : 0.95, hit: hitRoll, shooter: c, weapon: cw, targetActor: tgt.isPlayer ? CBZ.player : tgt });
    // distance to the LISTENER (the player), not to the cop's target
    if (CBZ.gunVoice) CBZ.gunVoice(cw, CBZ.player ? Math.hypot(c.pos.x - CBZ.player.pos.x, c.pos.z - CBZ.player.pos.z) : 0, c.pos.x, c.pos.z);
    else if (CBZ.sfx) CBZ.sfx("report");
    CBZ.cityGunshot(c.pos.x, c.pos.z, c, 48);
    // the burst rhythm is the shooter's, not this call site's
    if (_shot) c.shootCD = _shot.cd;
    // A ROUND THAT GOES PAST YOUR EAR MAKES YOU SHOOT WORSE. One line, and it
    // is what turns two units trading fire into one pinning while the other
    // moves — the officer's own posture already reads _iqSupp.
    if (M && M.suppress && !tgt.isPlayer && tgt.armed) M.suppress(tgt, 1.4);
    if (!hitRoll) return true;
    let dmg = _shot ? _shot.dmg : ((c.swat ? 10 : 7) + rng() * 5);
    if (tgt.isPlayer) {
      // a REMOTE player (multiplayer): the wound travels over the wire and is
      // applied by the victim's own client
      if (tgt.netHurt) { tgt.netHurt(dmg, c.pos.x, c.pos.z, "gunned down by police", {by:c,origin:from,at:aimPoint,wkey:cw}); return true; }
      // pass the cop ACTOR so death.js can spectate them; cityHurtPlayer derives
      // the "a SWAT officer" / "the police" display name from it (killfeed + title).
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(dmg, c.pos.x, c.pos.z, "gunned down by police", rng() < 0.012, c, false, {kind:"bullet",origin:from,point:aimPoint,wkey:cw});
    } else {
      tgt.hp -= dmg;
      _copWP.x = tgt.pos.x; _copWP.y = (tgt.pos.y || 0) + 1.0 + rng() * 0.6; _copWP.z = tgt.pos.z;
      if (CBZ.bodyWound) CBZ.bodyWound(tgt, _copWP, { cal: c.swat ? 1.1 : 0.85, fromX: c.pos.x, fromZ: c.pos.z });
      if (tgt.hp <= 0) CBZ.cityKillPed && CBZ.cityKillPed(tgt, { fromX: c.pos.x, fromZ: c.pos.z, attacker: c, byPlayer: false, force: 5, fling: 4 }, "shot by police");
      // alive: the round lands on his rig (CBZ.verbs.shot via peds.js); the
      // old slide only for a body with no rig
      else if (!(CBZ.cityStreetShot && CBZ.cityStreetShot(tgt, c.pos.x, c.pos.z, _copWP, c.swat ? 1.1 : 0.85)) && CBZ.body) CBZ.body.hit(tgt, { fromX: c.pos.x, fromZ: c.pos.z, force: 3 });
    }
    return true;
  }

  // NOTE: CBZ.citySpawnCop intentionally stays the POSITIONAL (x, z, swat) spawner
  // defined above — empire.js raids + the roadblock both need a cop AT a spot.
  // (The old trailing `= spawnCop` clobbered it with a (swat, ambient) signature,
  // which silently spawned raid/roadblock cops at random road points.) Internal
  // ambient/wanted spawns call the local spawnCop() directly, so nothing relies
  // on the public name carrying the (swat, ambient) form.
})();
