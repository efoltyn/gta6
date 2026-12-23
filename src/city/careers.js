/* ============================================================
   city/careers.js — the many ways to make money.

   • Freelance work, asked of the person behind a counter ("Ask about
     work"): he tells you one job and you take it or ask what else. A bar,
     a trap, a pawnbroker, a chop shop and a casino have the dirt (HIT,
     store HEIST, SMUGGLING run, GETAWAY-DRIVER, PROTECTION, DEAD DROP);
     any other counter has a DELIVERY of its own. Pay & danger scale with
     your NOTORIETY rank (Nobody → Kingpin). There is no board.
   • Drug dealing: a real loop — buy WHOLESALE at the trap house
     ([U] when near a dealer / trap lot), build a CUSTOMER BASE that
     re-ups from you, sell on the street where TERRITORY (your gang's
     turf vs. a rival's) shapes price and bust-risk. Get greedy and a
     narc tips off the cops (a real BUST, scaled by heat + load).
   • Crew / workers: recruit peds (gangster crew that defends you;
     pimp/entrepreneur workers that pay you passive income).
   • Legal: a Security Guard salary that pays while your record stays
     clean (and fires you the moment you go wanted).

   An active gig lives on g.cityJob with a world beacon; city/hud.js
   shows the objective + distance.

   Researched against GTA San Andreas crack-dealing / turf, GTA Online
   heist & getaway roles, and dealer-sim buy-low/sell-high + heat loops.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  let beacon = null, payT = 0;
  let _s = 8675309;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  function pick(a) { return a[(rng() * a.length) | 0]; }

  // ---- NOTORIETY: a criminal CV that rises with every gig you finish.
  // Pay and the calibre of jobs offered scale with your rank (GTA: prove
  // yourself, get bigger scores). Persisted on g so it survives a new life.
  const RANKS = [
    { xp: 0,    name: "Nobody",    cut: 1.00 },
    { xp: 600,  name: "Hustler",   cut: 1.15 },
    { xp: 1800, name: "Earner",    cut: 1.35 },
    { xp: 4200, name: "Shot-Caller", cut: 1.6 },
    { xp: 9000, name: "Boss",      cut: 1.95 },
    { xp: 20000, name: "Kingpin",  cut: 2.4 },
  ];
  function notoriety() { return g.cityNotoriety || 0; }
  function rankIdx() { const xp = notoriety(); let i = 0; for (let k = 0; k < RANKS.length; k++) if (xp >= RANKS[k].xp) i = k; return i; }
  function rankInfo() { return RANKS[rankIdx()]; }
  CBZ.cityNotoriety = function () { const r = rankInfo(); return { xp: notoriety(), idx: rankIdx(), name: r.name, cut: r.cut, max: rankIdx() >= RANKS.length - 1 }; };
  // Notoriety is now a QUIET flavor stat (kept for HUD / leaderboard + as a job
  // pay multiplier) — NOT a parallel auto-promote ladder. Real progression comes
  // from gang membership + contracts (see finishGangContract). No rank-up jingle,
  // no loud RANK UP banner: when your name carries a touch further, it's a quiet note.
  function gainNotoriety(amt) {
    const before = rankIdx();
    g.cityNotoriety = notoriety() + Math.max(0, amt | 0);
    const after = rankIdx();
    if (after > before && CBZ.city) {
      // opts.from is not decoration: mode.js's phoneWorthy() (mode.js:101-115)
      // DELETES any note that neither matches its keyword list nor names a
      // sender, and this line matched nothing — the one moment the game tells
      // you your record just opened heavier work never reached the player.
      CBZ.city.note("Word's getting around. People have heavier work for you now.", 2.2, { from: "Dispatch", app: "missions" });
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  CBZ.cityGainNotoriety = gainNotoriety;

  // ============================================================
  //  LEGIT RANK LADDER — the player's own "Security Guard" career gets a
  //  minimal promotion ladder, a small mirror of gangs.js's Prospect→Boss
  //  pyramid (RANK_BY_KEY/cityRankLadder/cityRankName) for the one straight
  //  job careers.js actually runs end-to-end on the player. A clean shift
  //  (no stars) on the books is SENIORITY currency, exactly like gangs.js's
  //  memStats.served; enough clean shifts earns the next tier's better wage.
  //  This is the "legit" half of the manager-promotion concept officejobs.js
  //  implements for the NPC office floors (CBZ.cityPromoteOfficeManager /
  //  CBZ.citySucceedOfficeManager) — same shape, different roster of one.
  // ============================================================
  //  MIGRATED to city/factions.js (2026-07-26). This was ladder #4 of 6 — its
  //  own header above admits it is "a small mirror of gangs.js's Prospect→Boss
  //  pyramid… same shape, different roster of one." It is now DECLARED, not
  //  re-implemented: factions.js owns the tier order, the thresholds, the
  //  promotion check and the announcement. The array below is the literal
  //  rank DATA (three names and two numbers — the only genuinely new thing);
  //  every function that used to walk it now asks factions.js.
  //
  //  `bind` is what keeps this a migration instead of a second bookkeeping
  //  system: the shift counter stays exactly where it was, g.citySecurityShifts,
  //  owned by this file. factions.js reads and writes THAT number as the
  //  "served" credit. Nothing is mirrored, so nothing can desync.
  //  EVERY RUNG NOW OPENS A VERB (2026-07-27). CLAUDE.md named this ladder by
  //  name as one of two that failed the law outright: "careers.js's `secco`
  //  (Guard → Senior Guard → Shift Manager) is three rungs of `wageMul` and
  //  nothing else". It was true — the ONLY difference between the top and the
  //  bottom of this career was a number multiplying the same paycheque. Two
  //  real differences now, both cheap because the engines already existed:
  //
  //    Senior Guard  `carry`  — the company issues you a SIDEARM. Not a stat: a
  //                  real pistol, through CBZ.cityGiveWeapon, the same call the
  //                  gun store uses. A Guard walks the shift empty-handed.
  //    Shift Manager `cover`  — one star no longer costs you the job. A Guard is
  //                  fired the instant he goes wanted; a Shift Manager is put ON
  //                  NOTICE (no shift pay that tick, career intact) and only
  //                  loses the badge at 2★. Seniority buying the benefit of the
  //                  doubt is the whole content of being senior.
  //
  //  The wage multipliers stay — they were never the problem; being the ONLY
  //  thing was.
  const SECURITY_RANKS = [
    { key: "guard",   pip: "Guard",         shifts: 0,  wageMul: 1.0, grants: ["shift"] },
    { key: "senior",  pip: "Senior Guard",  shifts: 6,  wageMul: 1.4, grants: ["carry"] },
    { key: "shiftmgr",pip: "Shift Manager", shifts: 16, wageMul: 1.9, grants: ["cover"] },
  ];
  if (CBZ.factions && CBZ.factions.declare) {
    CBZ.factions.declare({
      id: "secco",
      name: "Bayfront Security",
      short: "Bayfront",
      kind: "job",
      color: 0x5a7fb0,
      ranks: SECURITY_RANKS.map((r) => ({ key: r.key, pip: r.pip, needServed: r.shifts, cut: r.wageMul, grants: r.grants, lvl: 12 + r.shifts })),
      needScale: { served: 0, orders: 0, bodies: 0, contrib: 0 },
      heat: 0.85,                    // a guard's uniform is a quiet one
      lore: "Straight work. Clean shifts bank toward the next tier's wage.",
      bind: {
        // ONE store: this file's own g.citySecurityShifts, as "served".
        get: function () {
          // membership IS the job: this file sets g.career="security" when hired
          // (:626) and nulls it when the badge is pulled (:1077). One field.
          if (g.career !== "security") return null;
          return {
            org: "secco", rank: SECURITY_RANKS[securityRankIdx()].key,
            standing: 0.5, served: g.citySecurityShifts || 0, orders: 0, bodies: 0, contrib: 0,
            how: "hired",
          };
        },
        // rank is DERIVED from the shift count — there is nothing to set.
        setRank: function () {},
        // DELIBERATELY INERT. factions.js's upkeep tick credits "served" in
        // SECONDS once a second; this counter is in SHIFTS. Letting that
        // through made Shift Manager arrive after 16 seconds of standing
        // still. The shift counter has exactly one writer — securityClockShift()
        // below, on a completed clean shift — and rank is DERIVED from it, so
        // there is nothing for the role layer to add here. factions.js reads
        // the number; it does not get to move it.
        addCredit: function () {},
        addStanding: function () {},
      },
    });
    if (CBZ.factionMigrated) CBZ.factionMigrated("ladder:careers-security");
  }
  CBZ.citySecurityRankLadder = function () {
    if (CBZ.factions && CBZ.factions.ladder) {
      const L = CBZ.factions.ladder("secco");
      if (L && L.length) return L.map((r) => ({ key: r.key, pip: r.pip, shifts: r.need.served }));
    }
    return SECURITY_RANKS.map((r) => ({ key: r.key, pip: r.pip, shifts: r.shifts }));
  };
  CBZ.citySecurityRankName = function (key) {
    if (CBZ.factions && CBZ.factions.rankName && CBZ.factions.exists("secco")) return CBZ.factions.rankName("secco", key);
    const r = SECURITY_RANKS.find((x) => x.key === key); return r ? r.pip : "Guard";
  };
  // ONE tier table. The walk below reads whichever ladder is authoritative —
  // factions.js's when it is loaded, the literal above when it is not — so the
  // thresholds can never disagree between this file and the role layer.
  function rungs() {
    if (CBZ.factions && CBZ.factions.ladder && CBZ.factions.exists("secco")) {
      const L = CBZ.factions.ladder("secco");
      if (L && L.length) return L.map((r) => ({ key: r.key, pip: r.pip, shifts: r.need.served, wageMul: r.cut }));
    }
    return SECURITY_RANKS;
  }
  function securityRankIdx() {
    const shifts = g.citySecurityShifts || 0, R = rungs();
    let i = 0; for (let k = 0; k < R.length; k++) if (shifts >= R[k].shifts) i = k;
    return i;
  }
  function securityRankInfo() { return rungs()[securityRankIdx()]; }
  CBZ.citySecurityRank = function () { const r = securityRankInfo(); return { key: r.key, pip: r.pip, shifts: g.citySecurityShifts || 0, wageMul: r.wageMul }; };
  // a clean paid shift banks toward the next rank; firing (going wanted) resets
  // the streak — a real consequence for blowing a clean-record job, same spirit
  // as gangs.js's disciplineHit on a loss.
  function securityClockShift() {
    const before = securityRankIdx();
    g.citySecurityShifts = (g.citySecurityShifts || 0) + 1;
    const after = securityRankIdx();
    if (after > before) {
      const r = rungs()[after];
      // THE PROMOTION HANDS YOU SOMETHING. factions.js's promote() normally
      // issues a rung's weapon, but this ladder is DERIVED from a shift count
      // and its setRank is deliberately inert, so promote() never fires here —
      // the issue happens where the rank actually changes. One sidearm, once,
      // through the same call the gun store uses.
      // No "already issued" flag: `after > before` is true on the CROSSING tick
      // and no other, and being fired resets the shift count to zero, so a
      // re-hire has to earn the rung again before it earns the gun again.
      if (secCan("carry") && CBZ.cityGiveWeapon) {
        try { CBZ.cityGiveWeapon("Pistol"); } catch (e) {}
        CBZ.city.note("Promoted to " + r.pip + ". You get a sidearm, and the new wage starts today.", 3, { from: "Payroll", app: "bank" });
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
        return;
      }
      CBZ.city.note("Promoted to " + r.pip + ". The new wage starts today.", 2.4, { from: "Payroll", app: "bank" });
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    }
  }
  // may the player, at their current guard rung, do this? Degrade-safe: with no
  // role layer nothing is granted, which is the pre-change behaviour (no
  // sidearm, no tolerance) rather than everything being granted — a career
  // perk that silently turns ON when a system is missing is the wrong default.
  function secCan(verb) { return !!(CBZ.rankCan && CBZ.rankCan(null, "secco", verb)); }

  /* ============================================================
     THE OBJECTIVE MARK — MIGRATED to core/mission.js (2026-07-26).

     The light column below was one of FIVE independent objective UIs in the
     repo (gigs.js's twin is the one mission.js's beacon was lifted from, and
     it kept its copy too until today). A job accepted here now takes ONE
     mission handle: the column, the map waypoint and the rich phone card all
     come from that single call, and a MOVING mark — the ped you were sent to
     clip — is handed over LIVE so mission.js drags it itself instead of this
     file nudging a mesh from two different per-frame loops.

     WHAT DELIBERATELY DOES NOT MOVE: g.cityJob. This file still writes, reads
     and PAYS its own job object — finishJob() reads j.reward, the big tick at
     the bottom switches on j.type — and city/hud.js still draws the objective
     line from it. mission.js's paintSurface yields to a foreign (non-_mission)
     g.cityJob for exactly this reason, so the two coexist cleanly: careers.js
     owns the JOB, the mission block supplies the SURFACE. pay:false — every
     dollar still moves through finishJob()/finishGangContract() below.

     makeBeacon()/clearBeacon() keep their names and signatures so the ~20 call
     sites did not have to change; the raw-THREE pair is the degrade-safe path
     for a build without the block (or with CBZ.CONFIG.MISSION_BLOCK = false).
  ============================================================ */
  let jobMission = null;                 // the live mission handle, or null
  let markedActor = null;                // the live actor the mark is pinned to
  function missionBlock() { return (CBZ.mission && CBZ.CONFIG.MISSION_BLOCK !== false) ? CBZ.mission : null; }
  // what the phone card calls each contract (the desc is the briefing line).
  const JOB_TITLE = {
    hit: "Contract Hit", delivery: "Courier Run", heist: "Store Job",
    smuggle: "Smuggling Run", getaway: "Getaway Driver", protection: "Protection Round",
    deaddrop: "Dead Drop", gcHit: "Crew Hit", gcCollect: "Collection",
    gcRun: "Product Run", gcTake: "Take the Block", gcDefend: "Hold the Block",
  };
  // A CREW contract is faction work — factions.js credits an order on the gang
  // ladder when it completes. Feature-detected in BOTH directions: with no
  // factions module the tag is inert, but with one loaded we must NOT tag a job
  // the player is not a member for, because mission.start() gates member-only
  // defs and would hand back an inert handle (no mark, no card) — myCrew() can
  // still be true through its own legacy fallback when factions says otherwise.
  function jobFaction(j) {
    if (!j || !isGangJob(j.type)) return null;      // freelance work answers to nobody
    const F = CBZ.factions;
    if (F && typeof F.isMember === "function") { try { return F.isMember("gang") ? "gang" : null; } catch (e) { return null; } }
    return "gang";
  }
  // start (or re-aim) the ONE handle that surfaces whatever is on g.cityJob.
  // `where` is anything mission.js resolves: [x,z], a ped, a lot. Returns false
  // when there is no block to use, which is the caller's cue to draw its own.
  function markJob(where, color, label) {
    const MB = missionBlock(); if (!MB) return false;
    const j = g.cityJob; if (!j) return false;
    const id = "careers:" + (j.type || "job");
    const live = (where && where.pos) ? where : null;      // a mark that walks
    // same job, new leg → just re-aim. A DIFFERENT job (nothing stops the board
    // handing you a second one over the top of the first) retires the old handle
    // instead of inheriting it — otherwise the card would keep the dead job's
    // title, pay and faction while tracking the new one's mark.
    if (jobMission && jobMission.alive() && jobMission.id === id) { markedActor = live; jobMission.retarget(where, label, color); return true; }
    if (jobMission) { try { (jobMission.retire || jobMission.cancel).call(jobMission, "replaced"); } catch (e) {} jobMission = null; }
    const crew = isGangJob(j.type) ? myCrew() : null;
    const m = MB.start({
      id: id,
      title: JOB_TITLE[j.type] || "Contract",
      giver: crew ? crew.name : j.byName || "Somebody",
      brief: j.desc || "",
      reward: j.reward || 0,
      pay: false,                        // finishJob()/finishGangContract() own the wallet
      announce: false,                   // the board's own note()/big() lines carry it
      goal: "manual",                    // the tick below is the phase machine
      at: where, label: label, color: color,
      faction: jobFaction(j),
      // this file decides what a blown job is (failJob/failGangContract) and
      // cityCareersReset() sweeps a new life — the shared sweeper must not race
      // either one into a fail card for a job that was merely reset.
      failOnDeath: false, failOnBust: false, failOnModeExit: false,
    });
    if (!m || m.inert) return false;     // flag off / faction gate refused → draw our own
    jobMission = m; markedActor = live;
    return true;
  }
  // topY (optional): stretch the column to reach a ROOF objective — a dead-drop
  // point 40m up still needs a beam you can see from the street. (The shared
  // mark is a fixed-height column, so a roof leg loses that stretch; the ring
  // and the waypoint still land under the drop.)
  function makeBeacon(x, z, color, topY) {
    if (markJob([x, z], color)) { clearBeaconRaw(); return; }   // never both
    makeBeaconRaw(x, z, color, topY);
  }
  // a LIVE mark: hand the actor itself to the block so the column, the waypoint
  // and the HUD distance follow it every frame with no work from us.
  function markLive(actor, color) {
    if (!actor || !actor.pos) return;
    if (markJob(actor, color)) { clearBeaconRaw(); return; }
    makeBeaconRaw(actor.pos.x, actor.pos.z, color);
  }
  // re-aim at a moving actor. With the block on we only touch the handle when
  // the MARK ITSELF changes (a multi-target sweep dropping to the next name) —
  // retarget() re-renders the phone card, and doing that 60×/s would be a
  // per-frame DOM rebuild for a mark mission.js is already tracking live.
  function moveMark(a) {
    if (!a || !a.pos) return;
    if (jobMission) {
      if (markedActor !== a) { markedActor = a; jobMission.retarget(a); }
      return;
    }
    if (beacon) beacon.position.set(a.pos.x, 15, a.pos.z);
  }
  // THE JOB LOSES ITS LOCATION, NOT ITS JOB (the getaway's escape leg: "lose the
  // cops" is a state, not a place). mission.js only repaints the shared mark for
  // a leg that HAS a target and only clears it when a mission ENDS — so retire
  // the handle, which clears the column and the waypoint silently, paying
  // nothing and reporting nothing, and immediately take a fresh location-less
  // one so the phone card and the faction credit survive the leg change.
  function markGone() {
    if (!jobMission) { clearBeaconRaw(); return; }
    try { (jobMission.retire || jobMission.cancel).call(jobMission, "leg done"); } catch (e) {}
    jobMission = null; markedActor = null;
    markJob(null, 0x7de7ff);
  }
  // RETIRE, not cancel: clearBeacon() runs on the way out of EVERY job, the
  // finished ones included. finishJob()/failJob()/finishGangContract()/
  // failGangContract() state the real verdict FIRST (see endJobMission), so by
  // the time we get here the handle is closed or genuinely has no verdict —
  // cancelling would archive a "FAILED" card for a job just completed and tell
  // factions.js the player botched it. cityCareersReset() lands here too.
  function clearBeacon() {
    if (jobMission) { try { (jobMission.retire || jobMission.cancel).call(jobMission, "wrapped"); } catch (e) {} jobMission = null; }
    markedActor = null;
    clearBeaconRaw();
  }
  // close the handle with a real verdict. pay:false, so `cash` is reported, not
  // paid — it must be the figure this file ACTUALLY moved.
  function endJobMission(how, arg) {
    if (!jobMission) return;
    const m = jobMission; jobMission = null; markedActor = null;
    try {
      if (how === "done") m.complete({ cash: arg || 0 });
      else m.fail(arg || "you lost it");
    } catch (e) {}
  }
  if (CBZ.mission && CBZ.mission.adopt) CBZ.mission.adopt("city/careers.js");

  function makeBeaconRaw(x, z, color, topY) {
    clearBeaconRaw();
    const hgt = Math.max(30, (topY || 0) + 8);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, hgt, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: color || 0xffd166, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, hgt / 2, z); m.userData.transient = true;
    CBZ.city.arena.root.add(m);
    beacon = m;
  }
  function clearBeaconRaw() { if (beacon) { if (beacon.parent) beacon.parent.remove(beacon); if (beacon.geometry) beacon.geometry.dispose(); if (beacon.material) beacon.material.dispose(); beacon = null; } }

  function aliveCivilians() { return (CBZ.cityPeds || []).filter((p) => !p.dead && !p.vendor); }
  function lotDoor(l) { return { x: l.building.door.x, z: l.building.door.z }; }
  function randSpot() {
    const a = CBZ.city.arena;
    const p = a.randomSidewalkPoint ? a.randomSidewalkPoint(CBZ.player && CBZ.player.pos) : { x: (rng() - 0.5) * 120, z: (rng() - 0.5) * 120 };
    return { x: p.x, z: p.z };
  }
  // reward = base × notoriety cut × small per-gig roll, rounded to a clean number
  function payout(base, spread) {
    const r = rankInfo().cut;
    const v = (base + (rng() * (spread || base * 0.6) | 0)) * r;
    return Math.max(50, Math.round(v / 10) * 10);
  }

  // ============================================================
  //  GANG CONTRACTS — the work your CREW puts you on.
  //
  //  This is what makes joining a gang and climbing the ladder mean
  //  something. The crew you belong to (CBZ.cityMembership — joined
  //  someone else's set, OR your own founded gang via g.playerGang)
  //  hands you JOBS. Finishing them pays CASH + RANK PROGRESS routed
  //  through the real hierarchy: cityMemberPutInWork("body"/"cash")
  //  feeds your standing inside an NPC crew (so you actually get bumped
  //  up Prospect→Lookout→…→Lt.), and when you're the boss of your own
  //  set it banks treasury + respect.
  //
  //  Contracts (GTA SA turf / GTA Online crew-job flavour):
  //    HIT      — clip a marked rival member (or their Lieutenant: harder, richer)
  //    TAKE     — seize/hold a rival or neutral BLOCK for the set
  //    COLLECT  — shake a debt out of a marked ped (rob/drop them)
  //    RUN      — courier PRODUCT across town without getting it taken
  //    DEFEND   — hold your own turf through a rival raid window
  //  Each has a target/location, a payout + rank reward scaled to risk,
  //  a TIME WINDOW, and a clean success/fail. Researched against GTA San
  //  Andreas gang turf wars (kill rivals to take a hood, defend to keep
  //  it) and GTA Online crew/sell-mission structure.
  // ============================================================

  // who do you ride with? returns { kind:"member"|"boss", gangId, rank, name }
  // — works whether you JOINED an NPC crew or FOUNDED your own.
  function myCrew() {
    // MIGRATED to the ONE membership query (city/factions.js). The census
    // found 16 hand-rolled `g.playerGang` reads across 15 files and at least
    // four independently reimplemented myGangId() helpers; this was one of
    // them. The old three-field re-derivation stays underneath as the
    // degrade-safe fallback per the BLOCK LAW.
    const F = CBZ.factions;
    if (F && F.membership) {
      const fm = F.membership("gang");
      if (fm) {
        const rec = (CBZ.cityGangs || []).find((x) => x.id === fm.org) || (fm.owner ? g.playerGang : null) || null;
        return {
          kind: fm.owner ? "boss" : "member", gangId: fm.owner ? "player" : fm.org, rank: fm.rank,
          rec: rec, memb: fm.owner ? null : g.cityMembership,
          name: (rec && rec.name) || (g.playerGang && g.playerGang.name) || "the crew",
        };
      }
    }
    const pg = g.playerGang;
    if (pg && pg.founded) return { kind: "boss", gangId: "player", rank: "boss", rec: pg, name: pg.name || "your gang" };
    const m = (CBZ.cityMembership && CBZ.cityMembership()) || null;
    if (m && m.gangId) {
      const rec = (CBZ.cityGangs || []).find((x) => x.id === m.gangId) || null;
      return { kind: "member", gangId: m.gangId, rank: m.rank, rec: rec, memb: m, name: rec ? rec.name : "the crew" };
    }
    return null;
  }
  CBZ.cityInCrew = function () { return !!myCrew(); };

  // crew rank tier 0..6 (gates which contracts the set trusts you with) —
  // a boss of his own set is treated as top-tier.
  // The FOURTH hand-typed copy of the gang tier order lived here (the census
  // named it explicitly). It now reads gangs.js's RANKS through factions.js —
  // one table, one order. The literal survives ONLY as the degrade-safe
  // fallback and for the aliases gangs.js does not define (lieutenant/capo/
  // underboss are careers.js's own synonyms, not rungs).
  const GC_RANK_TIER = { prospect: 0, lookout: 1, runner: 2, soldier: 3, enforcer: 4, lt: 5, lieutenant: 5, capo: 5, underboss: 6, boss: 6 };
  function crewTier(c) {
    if (!c) return 0;
    const F = CBZ.factions;
    if (F && F.rankTier && F.exists("gang")) {
      const t = F.rankTier("gang", c.rank);
      if (t != null && (c.rank === "prospect" || t > 0)) return t;
    }
    return GC_RANK_TIER[c.rank] != null ? GC_RANK_TIER[c.rank] : 0;
  }
  if (CBZ.factionMigrated) CBZ.factionMigrated("memb:careers");

  // a rival member of a DIFFERENT, non-allied crew (optionally a lieutenant).
  function findRivalMember(myGangId, wantLt) {
    let best = null, bd = Infinity, anyLt = null, anyLtd = Infinity;
    const P = CBZ.player ? CBZ.player.pos : { x: 0, z: 0 };
    for (const p of CBZ.cityPeds) {
      if (!p || p.dead || !p.gang || p.gang === myGangId || p.gang === "player") continue;
      if (CBZ.cityAreAllied && CBZ.cityAreAllied(myGangId, p.gang)) continue;
      const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z);
      const isLt = p.isBoss || p.rank === "lt" || p.rank === "enforcer";
      if (isLt && d < anyLtd) { anyLtd = d; anyLt = p; }
      if (d < bd) { bd = d; best = p; }
    }
    return (wantLt && anyLt) ? anyLt : best;
  }
  // Exposed so the playergang join-task system can reuse the SAME "nearest rival
  // member of a non-allied crew" pick to choose + beacon a rival mark.
  CBZ.cityFindRivalMember = function (myGangId, wantLt) { return findRivalMember(myGangId, wantLt); };

  // a rival / neutral ZONE the crew would want to take (not already yours/the set's).
  function findTakeZone(myGangId) {
    if (!CBZ.cityZones) return null;
    const P = CBZ.player ? CBZ.player.pos : { x: 0, z: 0 };
    let best = null, bd = Infinity;
    for (const z of CBZ.cityZones()) {
      if (z.owner === myGangId) continue;
      if (myGangId !== "player" && z.owner === "player") continue;
      if (z.owner && CBZ.cityAreAllied && CBZ.cityAreAllied(myGangId, z.owner)) continue;
      const d = Math.hypot(z.cx - P.x, z.cz - P.z);
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }

  // a YOUR-side zone to defend (only meaningful for a boss of a founded set).
  function findOwnZone(myGangId) {
    if (!CBZ.cityZones) return null;
    for (const z of CBZ.cityZones()) if (z.owner === myGangId) return z;
    return null;
  }

  // roll a believable slate of crew jobs for the set you ride with. Heavier
  // work (lieutenant hits, taking blocks, defending) unlocks as your in-crew
  // RANK climbs — the set doesn't put a fresh Prospect on a hit squad.
  function rollGangContracts() {
    const c = myCrew(); if (!c) return [];
    const tier = crewTier(c);
    const jobs = [];

    // HIT a rival — always on the table; at higher rank it's their Lieutenant.
    const wantLt = tier >= 4;
    const mark = findRivalMember(c.gangId, wantLt);
    if (mark) {
      const isLt = mark.isBoss || mark.rank === "lt" || mark.rank === "enforcer";
      jobs.push({
        type: "gcHit", target: mark, lt: isLt, t: 150,
        reward: payout(isLt ? 1100 : 380, isLt ? 600 : 500),
        body: isLt ? 3 : 1, kick: isLt ? 0.30 : 0.22, respect: isLt ? 14 : 6,
        desc: "Clip " + (mark.name || "a rival") + (isLt ? " · their lieutenant" : (mark.gang ? " · rival set" : "")),
      });
    }

    // COLLECT a debt — shake down a marked ped (rob OR drop them to clear it).
    const civs = aliveCivilians().filter((p) => !p.gang && !p.recruited && !p.companion && !p.robbed);
    if (civs.length) {
      const debtor = pick(civs);
      const owed = 200 + ((rng() * 500) | 0);
      jobs.push({
        type: "gcCollect", target: debtor, owed: owed, t: 150,
        reward: payout(260, 300), kick: 0.35, respect: 5,
        desc: "Lean on " + (debtor.name || "a debtor") + " · they owe $" + owed,
      });
    }

    // RUN PRODUCT — courier the set's stash across town clean (lose it if you
    // get too hot carrying it). A driving job; clean drops pay a wheel bonus.
    const lots = CBZ.city.arena.lots.filter((l) => l.building);
    if (lots.length && tier >= 1) {
      const a = randSpot(), b = lotDoor(pick(lots));
      jobs.push({
        type: "gcRun", pickup: a, dest: b, got: false, t: 180,
        reward: payout(700, 700), kick: 0.28, respect: 7,
        desc: "Grab the package and run it clean across town",
      });
    }

    // TAKE A BLOCK — seize a rival/neutral zone for the set (be on it; if a
    // rival holds it, thin out their bodies there to flip it).
    if (tier >= 2) {
      const z = findTakeZone(c.gangId);
      if (z) {
        const held = !!z.owner;
        jobs.push({
          type: "gcTake", zoneId: z.id, x: z.cx, z: z.cz, held: held, hits: 0,
          need: held ? 3 : 0, t: 220,
          reward: payout(held ? 1300 : 800, 700), body: held ? 2 : 0, kick: 0.25, respect: held ? 16 : 9,
          desc: (held ? "Run the " : "Plant the flag on the ") + (z.name || "block") + (held ? " set off their corner" : ""),
        });
      }
    }

    // DEFEND TURF — only if you're the BOSS of a set that actually holds turf:
    // hold a block through a live rival raid window.
    if (c.kind === "boss") {
      const z = findOwnZone(c.gangId);
      if (z) {
        jobs.push({
          type: "gcDefend", zoneId: z.id, x: z.cx, z: z.cz, t: 60, raided: false,
          reward: payout(900, 500), kick: 0.20, respect: 12,
          desc: "Hold " + (z.name || "your block") + " · a raid is coming",
        });
      }
    }

    return jobs;
  }
  CBZ.cityRollGangContracts = rollGangContracts;

  // accept a gang contract: stash it on g.cityJob, drop a beacon, kick off
  // the live bits (defend spawns the raid; take/run point the marker).
  function acceptGangContract(j) {
    if (!j) return;
    if (CBZ.cityCampaignOwnsMission && CBZ.cityCampaignOwnsMission()) {
      if (CBZ.campaignUI && CBZ.campaignUI.open) CBZ.campaignUI.open("missions");
      return;
    }
    g.cityJob = j;
    const c = myCrew();
    j.gangId = c ? c.gangId : null;
    // the two marks that WALK go over as live actors (see markLive)
    if (j.type === "gcHit" && j.target) markLive(j.target, 0xff5b5b);
    else if (j.type === "gcCollect" && j.target) markLive(j.target, 0xffd166);
    else if (j.type === "gcRun") makeBeacon(j.pickup.x, j.pickup.z, 0xffd166);
    else if (j.type === "gcTake") makeBeacon(j.x, j.z, 0x7de7ff);
    else if (j.type === "gcDefend") {
      makeBeacon(j.x, j.z, 0x7ed957);
      // muster your own crew on the block and call the raid in
      if (CBZ.cityPlayerGangDefendTurf) CBZ.cityPlayerGangDefendTurf(j.x, j.z);
      fromSet(j, "They're coming for the block. Get down there and stay on it.");
    }
  }
  CBZ.cityAcceptGangContract = acceptGangContract;

  // pay out a finished crew contract: cash + respect, and — crucially — RANK
  // progress through the real hierarchy so the work actually promotes you.
  function finishGangContract(j, bonus) {
    if (!j) return;
    const c = myCrew();
    const total = j.reward + (bonus || 0);
    CBZ.city.addCash(total);
    if (j.respect) CBZ.city.addRespect(j.respect);
    fromSet(j, "$" + total.toLocaleString("en-US") + ". That's yours. Good work.");
    // notoriety on the street still grows (your name carries)
    gainNotoriety(Math.round(j.reward * 0.45) + 30);
    // climb the crew ladder: bodies + cash kicked up = the promotion currency
    if (c && c.kind === "member" && CBZ.cityMemberPutInWork) {
      if (j.body) CBZ.cityMemberPutInWork("body", j.body);
      CBZ.cityMemberPutInWork("cash", Math.round(total * (j.kick || 0.25)));
      CBZ.cityMemberPutInWork("standing", 0.12);
    } else if (c && c.kind === "boss" && c.rec) {
      // you're the boss: the work feeds your own war chest + reputation
      c.rec.treasury = (c.rec.treasury || 0) + Math.round(total * (j.kick || 0.25));
    }
    // A HIT whose mark was a RIVAL-GANG member or a SPECIFIC marked target is the
    // real "earn your standing" work — credit a STRONGER membership gain so that
    // hitting a named rival meaningfully advances your gang standing (this is what
    // climbs the crew ladder, not body count from random violence).
    if (j.type === "gcHit" && j.target && c && c.kind === "member" && CBZ.cityMemberPutInWork) {
      const wasRivalMember = !!j.target.gang && j.target.gang !== c.gangId && j.target.gang !== "player";
      const wasSpecificMark = wasRivalMember || j.lt || j.target === j._mark;
      if (wasRivalMember || wasSpecificMark) {
        CBZ.cityMemberPutInWork("body", j.lt ? 2 : 1);                 // a real, named body on top of the job's base body
        CBZ.cityMemberPutInWork("standing", j.lt ? 0.18 : 0.10);
      }
    }
    g.cityGangJobsDone = (g.cityGangJobsDone || 0) + 1;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    // DONE before clearBeacon() below retires it — a retired handle pays
    // nothing and posts nothing, so the player would finish a contract and see
    // no completion card. `total` is the cash addCash() already moved.
    endJobMission("done", total);
    g.cityJob = null; clearBeacon();
  }
  function failGangContract(j, why) {
    if (!j) return;
    fromSet(j, "That went wrong: " + (why || "you lost it") + ". I had to tell him that.");
    // a botched job sours the crew a touch (they trust you less)
    const c = myCrew();
    if (c && c.kind === "member" && c.memb) c.memb.loyalty = Math.max(0, (c.memb.loyalty || 0.6) - 0.06);
    endJobMission("fail", why);          // a REAL blown job: the set hears about it
    g.cityJob = null; clearBeacon();
  }
  CBZ.cityGangContractFail = failGangContract;

  // the man who gave you the job (a counter's, or one of the set), else whoever runs the set: to your face when he stands there, else he rings
  function fromSet(j, line) {
    const P = CBZ.player, w = j && j.by; if (w && !w.dead && w.pos && P && P.pos && Math.hypot(w.pos.x - P.pos.x, w.pos.z - P.pos.z) < 18 && Math.abs((w.pos.y || 0) - (P.pos.y || 0)) < 3 && CBZ.citySay) { try { if (CBZ.citySay(w, line, "#ffffff", 3)) return; } catch (e) {} }
    const c = isGangJob(j && j.type) ? myCrew() : null, b = c && c.rec && c.rec.boss, from = w && !w.dead && w.name || b && !b.dead && b.name || j && j.byName || (c && c.name) || "A number you don't know"; if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "messages", from: from, text: line, priority: 2 }); } catch (e) {} }
  }
  function isGangJob(t) { return t && t.indexOf && t.indexOf("gc") === 0; }
  /* THE SET'S WORK, FROM ONE OF THE SET. You check in with a member of the
     crew you ride with (the card's Check in, city/interact.js) and he tells
     you what they need done: who, where, what it pays. Taking it is doing
     it. (This used to be a "Contracts" view of the job board: a numbered
     list of the same jobs, opened from a shop counter.) */
  let _gcTurn = 0;
  CBZ.cityCrewWork = function (who) {
    const c = myCrew();
    if (!c) return false;
    const tell = function (line) { if (who && !who.dead && CBZ.citySay) { try { CBZ.citySay(who, line, "#ffffff", 3.6); } catch (e) {} } };
    if (g.cityJob) { tell(isGangJob(g.cityJob.type) ? "You got a job already. Go do it." : "Finish what you're on first."); return false; }
    const jobs = rollGangContracts();
    if (!jobs.length) { tell("Nothing for you right now. Stay close."); return false; }
    const j = jobs[(_gcTurn++) % jobs.length];
    tell(String(j.desc || "Work").replace(/\s*·\s*/g, ", ") + ". $" + Math.round(j.reward).toLocaleString("en-US") + " when it's done.");
    j.by = who || null;
    acceptGangContract(j);
    return !!g.cityJob;
  };

  // ---- job offers ----
  // A rotating contract board. Always offers a couple of starter gigs; the
  // heavier scores (smuggling, getaway, protection rackets, multi-target hits)
  // unlock as your NOTORIETY climbs — exactly like GTA gating bigger jobs.
  function rollJobs() {
    const jobs = [];
    const ri = rankIdx();
    const civ = aliveCivilians();
    const lots = CBZ.city.arena.lots.filter((l) => l.building);
    const shops = CBZ.city.arena.shopLots || [];

    // HIT — at higher ranks it's a multi-target sweep worth a lot more
    if (civ.length) {
      const multi = ri >= 3 && rng() < 0.5;
      if (multi) {
        const n = 2 + ((rng() * 2) | 0);
        const targets = []; for (let i = 0; i < n && i < civ.length; i++) targets.push(pick(civ));
        jobs.push({ type: "hit", targets: targets.slice(), target: targets[0], reward: payout(900, 700), desc: "Take out " + targets.length + " marks, a clean sweep" });
      } else {
        const t = pick(civ);
        jobs.push({ type: "hit", target: t, reward: payout(300, 700), desc: "Clip " + t.name });
      }
    }
    // DELIVERY — courier a package; driving pays a clean bonus
    if (lots.length) {
      const dst = pick(lots);
      jobs.push({ type: "delivery", dest: lotDoor(dst), reward: payout(180, 320), desc: "Run a package across town" });
    }
    // ROB A PLACE: one with money in it to take (a register, a safe, a vault
    // on city/shops.js's ledger), named. It is done when you have really
    // robbed it, however you did it (see the job tick).
    const marks = shops.filter((l) => l && l.building && l.building.name && !l.demolished &&
      CBZ.cityTill && CBZ.cityTill.points && CBZ.cityTill.points(l).length > 0);
    if (marks.length) {
      const s = pick(marks);
      jobs.push({ type: "heist", lot: s, reward: payout(400, 900), desc: "Knock over " + s.building.name });
    }
    // DEAD DROP — a fence pays you to place/retrieve a package at a NAMED roof
    // dead-drop (the lifts + fire escapes that just opened the skyline). The
    // chain: foot of the way up → the drop point ON the roof (→ back to the
    // fence on a retrieve). Pay scales with district busyness — sneaking a
    // package over downtown heads is worth more than a quiet dockside roof.
    if (CBZ.cityRoofAccess) {
      const roofs = CBZ.cityRoofAccess();
      if (roofs && roofs.length) {
        const r = pick(roofs);
        const e = CBZ.cityEcon;
        const dk = e && e.districtAt ? e.districtAt(r.drop.x, r.drop.z) : null;
        const tier = (dk && e.DISTRICTS && e.DISTRICTS[dk]) ? e.DISTRICTS[dk].tier : 1;
        const place = rng() < 0.55;
        jobs.push({
          type: "deaddrop", roof: r, place, stage: "foot",
          reward: Math.max(50, Math.round(payout(place ? 420 : 520, 380) * (0.45 + 0.55 * tier) / 10) * 10),
          desc: place ? ("Stash a package on the " + r.name + " roof")
                      : ("Lift a package off the " + r.name + " roof, walk it back"),
        });
      }
    }
    // SMUGGLING — pick up a stash at point A, run it to point B without losing
    // it (drop it / get busted en route and it's blown). A driving job at heart.
    if (lots.length >= 2 && ri >= 1) {
      const a = randSpot(), b = lotDoor(pick(lots));
      jobs.push({ type: "smuggle", pickup: a, dest: b, got: false, heat: 0, reward: payout(650, 700), desc: "There's a bag on a corner. It goes across town, and nobody opens it" });
    }
    // GETAWAY DRIVER: two men are in a shop with a gun. He stands before it with the engine running, they come out and get in, and he loses the law.
    if (ri >= 1 && CBZ.cityFirstKit && CBZ.followerOrder) {
      const P = CBZ.player.pos, near = marks.filter((l) => { const d = Math.hypot(l.cx - P.x, l.cz - P.z); return d > 70 && d < 420 && CBZ.cityFirstKit.doorway(l); });
      if (near.length) { const s = pick(near), w = CBZ.cityFirstKit.doorway(s).out, d = Math.hypot(w.x - P.x, w.z - P.z); jobs.push({ type: "getaway", lot: s, rdv: { x: w.x, z: w.z }, phase: "drive", t: 60 + d / 5, reward: payout(550, 600), desc: "Two friends of mine come out of " + s.building.name + " in a hurry. Stand there with the engine running" }); }
    }
    // PROTECTION RACKET — lean on a business for the boss. Collect at the door;
    // they may not pay quietly. Repeatable shakedown for steady respect + cash.
    if (shops.length && ri >= 2) {
      const s = pick(shops);
      jobs.push({ type: "protection", lot: s, reward: payout(500, 500), desc: "Collect protection money from " + s.building.name });
    }
    // (The old MAYHEM "rob or drop N people" spree gig is GONE — it was pure
    //  body-count filler. Progression is gang membership + contracts now, not a
    //  freelance kill-count. See finishGangContract / playergang task system.)

    // trim to a tidy board, keep the starters + a random slice of the rest
    return jobs;
  }

  /* FREELANCE WORK, FROM THE PERSON WHO HAS IT. You ask the man behind a
     counter about work (his card's "Ask about work", city/shops.js) and he
     tells you ONE job: what it is and what it pays. Your answers are on him:
     Take it, or What else (he thinks of the next one). Walking off is a no.
     Taken, he writes it down and hands you the paper (city/paper.js).
     WHO HAS WHAT: a bar, a trap house, a pawnbroker, a chop shop and a casino
     know people who need things done; every other counter has a package of
     its own it wants run across town.
     (This was the "Contract Board": an HTML list of the same jobs with a
     notoriety readout, opened from any counter in the city.) */
  const SHADY = { bar: 1, drugs: 1, pawn: 1, chop: 1, casino: 1, raceway: 1 };
  const PITCH_HOLD = 30;                 // seconds an offer stands
  function lotOf(v) { return (v && v.vendor) || null; }
  function shopName(v) { const l = lotOf(v); return (l && l.building && l.building.name) || "the shop"; }
  function tellFrom(v, line, secs) {
    if (v && !v.dead && CBZ.citySay) { try { CBZ.citySay(v, line, "#ffffff", secs || 3.6); return; } catch (e) {} }
    CBZ.city.note(line, 2.4);
  }
  function jobsFor(v) {
    const lot = lotOf(v), kind = lot && lot.kind;
    // (what he says first is something to fetch or to carry: a killing is the last thing he mentions, and only to a man with a name)
    if (SHADY[kind]) return rollJobs().filter((j) => j.type !== "delivery" && (j.type !== "hit" || rankIdx() >= 1)).map((j) => [j, (j.type === "hit" ? 1 : 0) + rng()]).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
    // a counter's own packages: up to three doors, the far ones pay more
    const from = lot && lot.building && lot.building.door ? lot.building.door : (v && v.pos) || { x: 0, z: 0 };
    // a door in this town (a courier on foot or in a car, not a sea crossing)
    const lots = CBZ.city.arena.lots.filter((l) => l.building && l.building.door && l !== lot && l.building.name &&
      Math.hypot(l.building.door.x - from.x, l.building.door.z - from.z) < 900);
    const out = [], seen = new Set();
    for (let i = 0; i < 12 && out.length < 3 && lots.length; i++) {
      const dst = pick(lots);
      if (seen.has(dst)) continue;
      seen.add(dst);
      const far = Math.hypot(dst.building.door.x - from.x, dst.building.door.z - from.z);
      const pay = Math.max(60, Math.round(payout(90, 120) * (0.6 + Math.min(4, far / 260)) / 10) * 10);
      out.push({ type: "delivery", dest: lotDoor(dst), to: dst.building.name, reward: pay, desc: "Run this over to " + dst.building.name });
    }
    return out;
  }
  function pitchOf(v) {
    const w = v && v._work;
    if (!w) return null;
    const P = CBZ.player;
    if (v.dead || g.cityJob || (CBZ.now || 0) / 1000 - w.t > PITCH_HOLD ||
        (P && P.pos && Math.hypot(P.pos.x - v.pos.x, P.pos.z - v.pos.z) > 9)) { v._work = null; return null; }
    return w;
  }
  function pitchLine(j) {
    const d = String(j.desc || "Work").replace(/\s*·\s*/g, ", ");
    return d.charAt(0).toUpperCase() + d.slice(1) + ". $" + Math.round(j.reward).toLocaleString("en-US") + " when it's done.";
  }
  CBZ.cityWorkPitch = function (v) { const w = pitchOf(v); return w ? w.list[w.i] : null; };
  CBZ.cityAskWork = function (v) {
    if (!v || v.dead) return false;
    if (CBZ.cityCampaignOwnsMission && CBZ.cityCampaignOwnsMission()) { tellFrom(v, "You've got your own business to see to."); return false; }
    if (g.cityJob) { tellFrom(v, "Finish what you're on first."); return false; }
    // THE STREET KNOWS what he did to the man on that corner, or for him (city/workoff.js)
    const f = CBZ.workoff ? CBZ.workoff.feel(lotOf(v)) : 0; if (f < 0) { tellFrom(v, "Not for you. Ask somebody who didn't know " + CBZ.workoff.vname() + "."); return false; }
    const list = jobsFor(v); if (f > 0) for (const j of list) if (j.type === "delivery") j.reward = Math.round(j.reward * 1.3 / 10) * 10;
    if (!list.length) { tellFrom(v, "Nothing going. Try me another day."); return false; }
    v._work = { list: list, i: 0, t: (CBZ.now || 0) / 1000 };
    v._faceT = Math.max(v._faceT || 0, 2.4);
    tellFrom(v, pitchLine(list[0]));
    return true;
  };
  CBZ.cityWorkNext = function (v) {
    const w = pitchOf(v);
    if (!w) return false;
    w.t = (CBZ.now || 0) / 1000;
    if (w.list.length < 2) { tellFrom(v, "That's all I've got."); return true; }
    w.i = (w.i + 1) % w.list.length;
    tellFrom(v, (w.i === 0 ? "Then it's back to this. " : "") + pitchLine(w.list[w.i]));
    return true;
  };
  /* THE BAG. (Taken "off a corner" there was nothing on that corner, and nothing in his hand afterwards.) One of them, for the one job he
     has: it lies there until he takes it, it is in his left hand while he walks, and it stays where he leaves it. */
  let BAG = null, bagAt = null, bagIn = null;
  function bagMesh() {
    if (BAG || !THREE || !CBZ.handCarry) return BAG; const ink = (h) => (CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }));
    BAG = new THREE.Group(); BAG.name = "job-bag"; const add = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ink(c)); m.position.set(x, y, z); m.castShadow = true; BAG.add(m); };
    add(0.2, 0.22, 0.46, 0x2c3138, 0, -0.2, 0); add(0.206, 0.03, 0.466, 0x4a525c, 0, -0.1, 0); add(0.05, 0.226, 0.03, 0x1a1d21, 0.08, -0.2, 0.13); add(0.05, 0.226, 0.03, 0x1a1d21, 0.08, -0.2, -0.13); add(0.02, 0.07, 0.02, 0x1a1d21, 0, -0.055, 0.1); add(0.02, 0.07, 0.02, 0x1a1d21, 0, -0.055, -0.1); add(0.022, 0.02, 0.22, 0x1a1d21, 0, -0.02, 0); return BAG;
  }
  function bagOut() { if (bagIn) CBZ.handCarry(bagIn, null); bagIn = null; if (BAG && BAG.parent) BAG.parent.remove(BAG); }
  // "hand" | a place | null: gone
  function bagTo(at) {
    if (!at && !bagAt) return; if (!bagMesh()) return; bagOut(); bagAt = at; if (!at || at === "hand") return;
    const A = CBZ.city && CBZ.city.arena, y = at.y != null ? at.y : CBZ.groundAt ? CBZ.groundAt(at.x, at.z, 2.5) : 0; if (!A || !A.root) return; BAG.scale.setScalar(1); BAG.position.set(at.x, (isFinite(y) ? y : 0) + 0.31, at.z); BAG.rotation.set(0, 0.7, 0); A.root.add(BAG);
  }
  function bagHand() {                                    // (both hands are needed for a gun, a wheel or a fight)
    if (bagAt !== "hand" || !BAG) return; const p = CBZ.player, ch = CBZ.playerChar, busy = !ch || p.driving || p.dead || (p._fighting || 0) > 0 || !!(CBZ.cityHasGun && CBZ.cityHasGun());
    if (busy ? bagIn : bagIn !== ch) { bagOut(); if (!busy && CBZ.handCarry(ch, BAG, "l")) bagIn = ch; }
  }
  // what is by his thumb at each end of it
  const lies = (q, r, y) => { const P = CBZ.player; return !P.driving && !P.dead && Math.hypot(P.pos.x - q.x, P.pos.z - q.z) < r && (y == null || Math.abs(P.pos.y - y) < 2.5); };
  (CBZ.dockWords = CBZ.dockWords || []).push(function () {
    const j = g.cityJob; if (!j || g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return null; const one = (label, fn) => ({ name: "", set: [{ id: "job-bag", label, fn }] }), clean = () => ((g.wanted | 0) === 0 ? 1 : 0);
    if (j.type === "smuggle") {
      if (!j.got) return lies(j.pickup, 2.6) ? one("Take the bag", () => { j.got = true; bagTo("hand"); if (CBZ.sfx) CBZ.sfx("pickup"); makeBeacon(j.dest.x, j.dest.z, 0x7ed957); fromSet(j, "You've got it? Then straight there. Don't look inside."); }) : null;
      return lies(j.dest, 4) ? one("Leave it here", () => { bagTo({ x: j.dest.x, z: j.dest.z }); finishJob(clean() * 120, "They've got it."); }) : null;
    }
    if (j.type !== "deaddrop") return null;
    if (j.stage === "fence") return handOver(j) ? one("Here it is", () => { bagTo(null); finishJob(clean() * 60, "That's the one."); }) : null;
    const d = j.roof.drop; if (!lies(d, 2.6, d.y)) return null;
    return j.place ? one("Leave it here", () => { bagTo({ x: d.x, y: d.y, z: d.z }); finishJob(clean() * 60, "Somebody will come for it."); })
      : one("Take it", () => { j.stage = "fence"; bagTo("hand"); if (CBZ.sfx) CBZ.sfx("pickup"); makeBeacon(j.fence.x, j.fence.z, 0x7ed957); fromSet(j, "Good. Now bring it to me."); });
  });
  // to the man himself, or at his door when he is not behind his counter
  function handOver(j) { const v = j.by; return v && !v.dead && v.pos && !v.culled ? lies(v.pos, 4.2, v.pos.y || 0) : lies(j.fence, 3.4); }

  // the paper he hands you: a shop's delivery note, or a few words in pen
  function jobPaper(v, j) {
    const K = CBZ.cityPaper;
    if (!K) return;
    const pay = "$" + Math.round(j.reward).toLocaleString("en-US");
    if (j.type === "delivery") {
      K.show({ key: "job", org: shopName(v), title: "DELIVERY NOTE", ink: "#3d4a36",
        lines: [{ k: "DELIVER TO", v: j.to || "the address marked" }, { k: "FROM", v: shopName(v) }, { k: "PAID ON DELIVERY", v: pay, big: true }],
        foot: "One parcel. Hand it over at the door.", sign: v && v.name ? v.name.split(" ")[0] : "" });
      return;
    }
    const d = String(j.desc || "").replace(/\s*·\s*/g, ", ");
    K.show({ key: "job", hand: true, lines: [{ text: d.charAt(0).toUpperCase() + d.slice(1) + "." }, { gap: 12 }, { text: pay + " after." }, { gap: 12 }, { text: "You didn't get this from me.", dim: true }] });
  }
  CBZ.cityWorkTake = function (v) {
    const w = pitchOf(v);
    if (!w) return false;
    const j = w.list[w.i];
    v._work = null;
    if (!j || g.cityJob) return false;
    g.cityJob = j; j.by = v; j.byName = (v.name || "") + (v.name ? ", " : "") + shopName(v);
    if (j.type === "deaddrop") { const w = lotOf(v); j.fence = w && w.building && w.building.door ? lotDoor(w) : { x: v.pos.x, z: v.pos.z }; }
    if (j.type === "smuggle") makeBeacon(j.pickup.x, j.pickup.z, 0xffd166);
    else if (j.type === "deaddrop") makeBeacon(j.roof.foot.x, j.roof.foot.z, 0xc792ea);
    else if (j.type === "getaway") makeBeacon(j.rdv.x, j.rdv.z, 0x7de7ff);
    else if (j.type === "protection" && j.lot) makeBeacon(j.lot.building.door.x, j.lot.building.door.z, 0xffd166);
    else if (j.dest) makeBeacon(j.dest.x, j.dest.z, 0x7ed957);
    else if (j.type === "hit" && j.target) markLive(j.target, 0xff5b5b);   // a mark that walks
    else if (j.type === "heist" && j.lot) makeBeacon(j.lot.building.door.x, j.lot.building.door.z, 0xff9e6b);
    // Frontier: it is a parcel, in your arms, and it has to get there (src/frontier/goods.js)
    if (j.type === "delivery" && CBZ.FRONTIER && CBZ.loads && CBZ.player && !CBZ.loads.carried()) {
      const p = CBZ.player.pos, b = CBZ.loads.put(p.x, p.y || 0, p.z, { name: "a parcel for " + (j.to || "somebody"), how: "carton", job: true, mine: true });
      if (b) { j.crate = b; CBZ.loads.pickup(b); }
    }
    // Gang City: a bag, in his left hand or lying where it is said to lie
    if (!j.crate && (j.type === "delivery" || j.type === "deaddrop" && j.place)) bagTo("hand");
    else if (j.type === "smuggle") bagTo({ x: j.pickup.x, z: j.pickup.z }); else if (j.type === "deaddrop") bagTo({ x: j.roof.drop.x, y: j.roof.drop.y, z: j.roof.drop.z });
    tellFrom(v, j.type === "delivery" ? "It's on the note. Don't drop it." : "Don't come back until it's done.", 2.6);
    // out of his hand into yours, then you are reading it
    const V = CBZ.verbs;
    let S0 = null, done = false;
    const read = function () { if (done) return; done = true; jobPaper(v, j); };
    if (V && V.takeFrom) { try { S0 = V.takeFrom(CBZ.player, v, { at: "wristR", kind: "cash", pose: "card", dur: 0.55, onTaken: read }); } catch (e) { S0 = null; } }
    if (!S0) read();
    return true;
  };

  const DONE = { hit: "I heard. We never spoke.", delivery: "They rang me, it's there.", heist: "So that was you.", smuggle: "They've got it.", getaway: "They told me how you drive.", protection: "He paid? Good.", deaddrop: "Good." };
  function finishJob(bonus, line) {
    const j = g.cityJob; if (!j) return;
    const total = j.reward + (bonus || 0);
    CBZ.city.addCash(total);
    CBZ.city.addRespect(Math.ceil(j.reward / 80));
    fromSet(j, (line || DONE[j.type] || "Good.") + " $" + total.toLocaleString("en-US") + (bonus > 0 ? ". A little more than I said, for the way you did it." : ", like I said."));
    // every finished contract grows your criminal CV (≈ a fraction of the pay)
    gainNotoriety(Math.round(j.reward * 0.5) + 40);
    g.cityJobsDone = (g.cityJobsDone || 0) + 1;
    // DONE before clearBeacon() retires the handle (see endJobMission): `total`
    // is what addCash() moved a few lines up, never a quote.
    endJobMission("done", total);
    g.cityJob = null; clearBeacon();
  }
  function failJob(why) {
    const j = g.cityJob; if (!j) return;
    fromSet(j, why || "Then there's no money in it either."); bagTo(null);
    endJobMission("fail", why);
    g.cityJob = null; clearBeacon();
  }
  CBZ.cityJobComplete = finishJob;
  CBZ.cityJobFail = failJob;

  // The MAYHEM (vandal) "rob or drop N people" spree gig was removed (body-count
  // filler). This hook is kept as a harmless no-op so its peds.js callers (which
  // null-guard on existence) keep working without firing any kill-count job.
  CBZ.cityCountMayhem = function () {};

  // ---- careers ----
  CBZ.cityStartCareer = function (kind) {
    g.career = kind;
    // (the man he asks tells him how it goes; it was a paragraph with keys in it that nobody was shown)
    const line = { dealer: "Stand where people walk, and stay there. Somebody always comes.", security: "Keep out of trouble. One star and you're out.", pimp: "Ask them properly. They don't work for people who shout.", gangster: "Ask around. Most men have a price." }[kind];
    const P = CBZ.player; let v = null, bd = 8; for (const p of (P && P.pos && CBZ.cityPeds) || []) { if (!p || !p.vendor || p.dead || !p.pos) continue; const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd) { bd = d; v = p; } }
    if (v && line && CBZ.citySay) CBZ.citySay(v, line, "#ffffff", 4);
  };

  // ============================================================
  //  DRUG DEALING — the full loop
  //  buy at the trap house → sell on the street → grow a customer base →
  //  territory shapes price & risk → get greedy and catch a BUST.
  // ============================================================
  const DRUGS = ["Weed", "Coke", "Meth", "Pills"];

  // ---- the live customer base. Each successful sale can convert a ped into a
  // REGULAR who knows your face: they re-up, pay a loyalty premium, and tip you
  // off to the best market. Bigger base = more passive street demand.
  // send a ped walking to (x,z) the same way the ped AI does (sets finalGoal,
  // a 2-hop path via the nearest intersection if far, target + a short pause so
  // the routine picker doesn't immediately override it).
  function sendPedTo(ped, x, z) {
    const A = CBZ.city.arena; if (!A || !ped.target) return;
    const goal = { x, z };
    ped.finalGoal = goal;
    const dGoal = Math.hypot(x - ped.pos.x, z - ped.pos.z);
    if (A.nearestIntersection && dGoal > 18) { const it = A.nearestIntersection(x, z); ped.path = [{ x: it.x, z: it.z }, goal]; }
    else ped.path = [goal];
    ped.target.set(ped.path[0].x, 0, ped.path[0].z);
    ped.pause = 0; ped.state = "walk";
  }
  CBZ.cityPedWalkTo = sendPedTo;      // (city/assistant.js: a driver walking off)
  function makeRegular(ped, drug) {
    if (!ped.regular) {
      ped.regular = true; ped.loyalty = 0.1;
      ped.favDrug = drug;
      g.cityCustomers = (g.cityCustomers || 0) + 1;
      ped.tagColor = ped.tagColor || "#c792ea";
    } else {
      ped.loyalty = Math.min(1, (ped.loyalty || 0.1) + 0.08);
      if (drug) ped.favDrug = drug;
    }
    ped.reUpT = CBZ.now + (40 + rng() * 50) * 1000; // ms: when they'll want to re-up
  }

  // territory factor: dealing on YOUR gang's turf is safer & a touch richer;
  // a rival's turf is hostile ground — worse prices, far higher bust risk.
  function turfFactor(ped) {
    const gang = CBZ.cityGangOf ? CBZ.cityGangOf(ped.pos.x, ped.pos.z) : null;
    if (!gang) return { mult: 1, risk: 1, where: "neutral" };
    const mine = CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists() && g.playerGang && gang.id === g.playerGang.id;
    if (mine) return { mult: 1.18, risk: 0.55, where: "home" };
    const hostile = (gang.provoke || 0) > 0.4;
    return { mult: 0.88, risk: hostile ? 2.2 : 1.5, where: "rival" };
  }

  // what he has in his pocket to sell
  function goods() { const e = CBZ.cityEcon, inv = g.cityInv || {}, L = []; if (e) for (const k in inv) if (inv[k] > 0 && e.ITEMS[k] && e.ITEMS[k].tag === "drug") L.push(k); return L; }
  // which of it this one takes, and for how much: { drug, price } | null
  function offer(ped) {
    const econ = CBZ.cityEcon, L = econ ? goods() : []; if (!L.length) return null; const of = (d) => (econ.streetPrice ? econ.streetPrice(d) : econ.ITEMS[d].value * 2.2);
    let drug = ped && ped.regular && L.indexOf(ped.favDrug) >= 0 ? ped.favDrug : null; if (!drug) drug = L.reduce((a, b) => (of(b) > of(a) ? b : a)); if (!ped) return { drug, price: Math.round(of(drug)) };
    return { drug, price: Math.round(Math.round(of(drug)) * turfFactor(ped).mult * (ped.regular ? 1 + 0.25 * (ped.loyalty || 0.1) : 1)) };
  }
  CBZ.cityDealPrice = offer;
  /* WHO RINGS THE POLICE is who he is, not a throw of the dice when the money is already out: the errand man says "Not the ones who
     look at your shoes" (city/packet.js), and they do (below). More of them where the ground is somebody else's or he is wanted. */
  function rings(ped) {
    if (ped._rings == null) ped._rings = rng(); const t = turfFactor(ped); let c = 0.16 * t.risk + 0.03 * (g.wanted | 0); if (ped.regular) c *= 1 - 0.6 * (ped.loyalty || 0.1);
    return ped._rings < Math.max(0.02, Math.min(0.6, c));
  }
  const buyerSays = (ped, line) => { if (CBZ.citySay) CBZ.citySay(ped, line, "#ffffff", 2.8); };
  // where it comes from: said by a buyer, and on the map
  function trapHouse() { const A = CBZ.city && CBZ.city.arena, P = CBZ.player.pos; let b = null, bd = 900; for (const l of (A && A.lots) || []) { if (!l || l.kind !== "drugs" || l.demolished || !l.building || !l.building.door || !l.building.name) continue; const d = Math.hypot(l.cx - P.x, l.cz - P.z); if (d < bd) { bd = d; b = l; } } return b; }
  function tellSource(ped, first) { const t = trapHouse(); buyerSays(ped, t ? first + " They've got more at " + t.building.name + "." : first); if (t && CBZ.fullMap && CBZ.fullMap.setWaypoint) CBZ.fullMap.setWaypoint(t.building.door.x, t.building.door.z, t.building.name); }

  // ---- a sale to somebody in the street (Sell: city/interact.js) ----
  CBZ.cityDealTo = function (ped) {
    const econ = CBZ.cityEcon, o = offer(ped); if (!o || !ped) return;
    if (CBZ.now - (g._lastDealT || 0) < 700) return;   // global anti-spam: one street sale at a time (no fan-the-crowd faucet)
    if (ped.boughtT && CBZ.now - ped.boughtT < 8000) return;
    g._lastDealT = CBZ.now; if (!g.career) g.career = "dealer"; const drug = o.drug, turf = turfFactor(ped);
    if (rings(ped)) {
      ped.alarmed = 6; ped.boughtT = CBZ.now; CBZ.cityAlarm(ped.pos.x, ped.pos.z, 14, 0.7, CBZ.city.playerActor);
      CBZ.cityCrime && CBZ.cityCrime(24 + (g.wanted | 0) * 8 + (turf.where === "rival" ? 16 : 0), { x: ped.pos.x, z: ped.pos.z, type: "dealing" });
      if (ped.regular) { ped.loyalty = Math.max(0, (ped.loyalty || 0.1) - 0.2); }
      buyerSays(ped, turf.where === "rival" ? "You know whose corner this is? I'm calling somebody." : "That's what I thought. I'm calling this in.");
      return;
    }

    const price = o.price; if (!econ.take(drug, 1)) return;   // only pay for a unit actually removed
    const was = ped.regular;
    if (econ.recordSale) econ.recordSale(drug, 1);
    CBZ.city.addCash(price); CBZ.city.addRespect(1);
    g.cityDrugSales = (g.cityDrugSales || 0) + 1;
    gainNotoriety(3 + (drug === "Coke" ? 3 : 0));
    ped.boughtT = CBZ.now;
    // turn a satisfied buyer into a repeat customer (loyalty grows per sale)
    if (ped.regular || rng() < 0.45) makeRegular(ped, drug);
    // Personality and inventory stay independent. Buying product changes a
    // routine need, not whether this person happens to own a weapon.
    ped.drugUser = true;
    ped.tweakT = 0;
    if (ped.archetype === "resident") ped.archetype = "customer";
    ped.erratic = Math.max(ped.erratic || 0, drug === "Meth" ? 0.48 : 0.16);
    // satisfy the buyer's craving (the NPC need system) so they walk off content
    // instead of immediately hunting another fix; release them from seeking you.
    if (ped._needs) ped._needs.high = Math.min(1, (ped._needs.high || 0.3) + 0.6 + (drug === "Meth" ? 0.2 : 0));
    // a player sale on YOUR turf banks promotion currency for your own gang
    if (CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists() && g.playerGang) {
      g.playerGang.treasury = (g.playerGang.treasury || 0) + Math.round(price * 0.2);
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    const tip = econ.activeTip && econ.activeTip(), dkNow = econ.playerDistrict ? econ.playerDistrict() : null;
    if (!goods().length) tellSource(ped, "Was that your last?");
    else if (tip && !tip.told && tip.at && tip.dk !== dkNow && (g.cityInv || {})[tip.drug] > 0) { tip.told = true; buyerSays(ped, "They can't get " + String(tip.drug).toLowerCase() + " " + (/^(down|up)town$/i.test(tip.at) ? tip.at.toLowerCase() : /island|waterfront|docks/i.test(tip.at) ? "on the " + tip.at.replace(/^the /i, "") : "in " + tip.at.replace(/^The /, "the ")) + ". They'd pay you a lot more there."); }
    else buyerSays(ped, was ? "Same again. Good." : ped.regular ? "You here tomorrow?" : pick(["Alright.", "Never saw you.", "Cheers."]));
  };

  /* A CORNER. Whoever has something in his pocket and stays on one spot of the street is found: one at a time they come from round about,
     stop before him and ask, and Sell is by his thumb. ("Work a corner" at the trap house switched on a mode whose button had gone: he
     stood there till dark and nobody came.) A regular comes back by himself, and asks also when there is nothing. */
  const COR = { x: 0, z: 0, t: 0, next: 6, p: null, ph: "", pt: 0, go: 0, day: -1 };
  let shoeP = null, shoeT = 0, shoeC = 0;
  function letGo(line) { const p = COR.p; COR.p = null; if (!p) return; p._part = null; if (p.dead) return; if (line) { buyerSays(p, line); p._noT = CBZ.now + 300000; } if (!p.rage) { CBZ.cityErrand.free(p); p.pause = 0; } p.reUpT = p.regular ? CBZ.now + (90 + rng() * 120) * 1000 : p.reUpT; }
  function buyer(n) {
    const P = CBZ.player.pos; let b = null, bs = -1e9;
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || p.child || p.vendor || p.gang || p.kind !== "civilian" || p.companion || p.controlled || p.recruited || p.inCar || p.culled || p._part || p._post || p.staffPost || p.organization || p.guard || p.rage || p.surrender || p.restraint || p.ko > 0 || p.state === "flee" || p.state === "fight" || !p.pos || Math.abs((p.pos.y || 0) - P.y) > 1.6) continue;
      const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z); if (d < 9 || d > 85 || p.boughtT && CBZ.now - p.boughtT < 150000 || p._noT > CBZ.now) continue; if (!n && !(p.regular && CBZ.now >= (p.reUpT || 0))) continue; if (CBZ.cityIsChild && CBZ.cityIsChild(p)) continue;
      const s = (p.regular && CBZ.now >= (p.reUpT || 0) ? 60 : 0) + (p.drugUser ? 40 : 0) - (p.affluent ? 40 : 0) - (p._needs ? p._needs.high : 0.5) * 20 - d * 0.4 + rng() * 24; if (s > bs) { bs = s; b = p; }
    }
    return b;
  }
  function corner(dt) {
    const me = CBZ.player, P = me && me.pos, E = CBZ.cityErrand, K = CBZ.cityFirstKit; if (!P || !E || !K) return; const n = g.career === "dealer" ? goods().length : 0;
    if (Math.hypot(P.x - COR.x, P.z - COR.z) > 9 || me.driving) { COR.x = P.x; COR.z = P.z; COR.t = 0; } COR.t += dt;
    const p = COR.p; if (p && CBZ.cityNoTime && CBZ.cityNoTime()) { letGo(); return; }
    if (p) {
      COR.pt += dt; const D = Math.hypot(p.pos.x - P.x, p.pos.z - P.z); if (K.gone(p) || p.rage || p.surrender || p.alarmed > 0 || p.state === "flee" && !p.controlled) { letGo(); return; }
      if (COR.ph === "come") { if (D > 100 || COR.pt > 75 || me.driving || (g.wanted | 0) > 1) { letGo(); return; } if (D < 2.4) { E.stand(p); COR.ph = "ask"; COR.pt = 0; const got = goods().length; if (got) buyerSays(p, p.regular ? "Same as last time?" : pick(["You got something?", "You selling?", "Somebody said you've got something."])); else { tellSource(p, "Nothing on you?"); COR.ph = "bye"; } return; } if ((COR.go -= dt) <= 0) { COR.go = 0.7; E.go(p, P.x, P.z); } return; }
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, P.x, P.z, 1); if (COR.ph === "ask" && p.boughtT && CBZ.now - p.boughtT < 2500) { COR.ph = "bye"; COR.pt = 0; }
      if (COR.ph === "bye" ? COR.pt > 2.4 : COR.pt > 16 || D > 7) letGo(COR.ph === "bye" ? "" : "Forget it."); return;
    }
    if (g.career !== "dealer" || COR.t < 14 || (COR.next -= dt) > 0 || (g.wanted | 0) > 0 || !K.free() || !K.outside()) return;
    const h = CBZ.cityHour ? CBZ.cityHour() : 15, late = h >= 18 || h < 3; COR.next = (late ? 9 : 15) + rng() * (late ? 12 : 20); if (!n && COR.day === (CBZ.dayCount ? CBZ.dayCount() | 0 : 0)) return;
    const q = buyer(n); if (!q) return; if (!n) COR.day = CBZ.dayCount ? CBZ.dayCount() | 0 : 0; COR.p = q; COR.ph = "come"; COR.pt = 0; COR.go = 0; q._part = "buyer";
  }
  // he looks at your shoes: whoever would ring them, while he stands before somebody who has something to sell
  function shoes(dt) {
    if ((shoeT -= dt) <= 0) { shoeT = 0.5; let b = null, bd = 5; if (g.career === "dealer" && goods().length) { const P = CBZ.player.pos; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || p.vendor || p.gang || p.kind !== "civilian" || !p.pos || p.rage) continue; const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z); if (d < bd && rings(p)) { bd = d; b = p; } } if (COR.p && COR.ph === "ask") b = rings(COR.p) ? COR.p : null; }       // (the one who stands before him, not whoever goes by)
      if (shoeP && shoeP !== b && shoeP.char && shoeP.char.head) shoeP.char.head.rotation.x = 0; if (b !== shoeP) shoeC = 0; shoeP = b; }
    const h = shoeP && shoeP.char && shoeP.char.head; if (!h) return; shoeC += dt; const c = shoeC % 2.6, k = c < 1.3 ? Math.sin(Math.min(1, c / 1.3) * Math.PI) : 0; h.rotation.x = 0.62 * Math.min(1, k * 1.6);
  }
  let corT = 0;
  CBZ.onUpdate(60.4, function (dt) { if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; shoes(dt); bagHand(); if ((corT += dt) >= 0.25) { corner(corT); corT = 0; } });
  CBZ.cityCornerState = function () { return { on: COR.t >= 14, who: COR.p, ph: COR.ph, next: COR.next }; };      // (a read, for tools)

  /* THE HIRE LANDS. Whether somebody says yes is not decided here: a stranger
     is asked, and answers by who he is (city/playergang.js THE ASK); a man
     with his hands up is taken (city/loyalty.js). This is the stamp the second
     of those ends in: he joins your gang as a soldier, in its colours, and
     the gang starts with him if he is the first. (It used to be the whole of
     recruiting: anybody at all, for $100 or five respect, and a second branch
     that turned a pimp's recruit into a "worker" who paid you every six
     seconds from wherever he happened to be.) */
  CBZ.cityRecruit = function (ped) {
    if (!ped || ped.dead || ped.vendor || ped.recruited || !CBZ.cityPlayerGangEnlist) return false;
    if (ped.gang && ped.gang !== "player" && CBZ.cityGangById) {
      const from = CBZ.cityGangById(ped.gang);
      if (from && from.members) { const i = from.members.indexOf(ped); if (i >= 0) from.members.splice(i, 1); }
      ped.gang = null;
    }
    if (!CBZ.cityPlayerGangEnlist(ped, "soldier")) return false;
    CBZ.city.addRespect(3);
    // taken from the driver's seat: he walks round to a door (city/boarding.js)
    if (CBZ.followerOrder && CBZ.player && CBZ.player.driving && CBZ.player._vehicle) {
      CBZ.followerOrder(ped, "board", { veh: CBZ.player._vehicle, role: "crew", run: true });
    }
    return true;
  };

  // count live hostile rival members standing on/near a block (used by TAKE).
  function rivalsOnBlock(myGangId, x, z, r) {
    let n = 0; const rr = r * r;
    for (const p of CBZ.cityPeds) {
      if (!p || p.dead || !p.gang || p.gang === myGangId || p.gang === "player") continue;
      if (CBZ.cityAreAllied && CBZ.cityAreAllied(myGangId, p.gang)) continue;
      if (p.surrender || p.state === "flee") continue;     // cleared / routed don't count
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz <= rr) n++;
    }
    return n;
  }

  // per-frame progress for a CREW CONTRACT. Each type tracks its own window +
  // success/fail; payouts route through finishGangContract (rank progress).
  function gangContractTick(j, P, dt) {
    // every crew contract is on a clock — blow the window and the job's dead.
    if (j.t != null) {
      j.t -= dt;
      if (j.t <= 0 && j.type !== "gcDefend") { failGangContract(j, "you ran out of time"); return; }
    }
    if (j.type === "gcHit") {
      if (j.target && !j.target.dead) moveMark(j.target);
      if (j.target && j.target.dead) finishGangContract(j, 0);
    } else if (j.type === "gcCollect") {
      if (j.target && !j.target.dead) moveMark(j.target);
      // collected = you robbed them (took the debt) OR put them in the ground
      if (j.target && (j.target.robbed || j.target.dead)) {
        const clean = j.target.robbed && !j.target.dead;
        finishGangContract(j, clean ? Math.round(j.reward * 0.2) : 0);   // a clean shakedown pays a touch more
      }
    } else if (j.type === "gcRun") {
      if (!j.got) {
        if (Math.hypot(P.x - j.pickup.x, P.z - j.pickup.z) < 4) {
          j.got = true; makeBeacon(j.dest.x, j.dest.z, 0x7ed957);
          fromSet(j, "You've got it on you? Then straight there, and no police.");
        }
      } else {
        if ((g.wanted | 0) >= 4) { failGangContract(j, "you got too hot carrying the load"); }
        else if (Math.hypot(P.x - j.dest.x, P.z - j.dest.z) < 4) {
          finishGangContract(j, CBZ.player.driving && (g.wanted | 0) === 0 ? 150 : 0);
        }
      }
    } else if (j.type === "gcTake") {
      const onBlock = Math.hypot(P.x - j.x, P.z - j.z) < 16;
      if (!onBlock) { j.plant = 0; return; }
      const rivals = rivalsOnBlock(j.gangId, j.x, j.z, 16);
      if (j.held && rivals > 0) {
        // a rival corner: you have to run their bodies off before it flips
        j.plant = 0;
        if (CBZ.now - (j._noteT || 0) > 4000) { j._noteT = CBZ.now; if (!j._saidN || j._saidN !== rivals) { j._saidN = rivals; fromSet(j, rivals === 1 ? "One of them is still there." : rivals + " of them are still there."); } }
        return;
      }
      // corner is clear (or it was always neutral): plant the flag to claim it
      j.plant = (j.plant || 0) + dt;
      if (j.plant >= (j.held ? 2 : 3)) {
        // a BOSS of his own set actually flips the zone to his colours; a member
        // taking it for an NPC crew just clears it for them (NPC turf is theirs).
        if (j.gangId === "player" && CBZ.cityPlayerGangClaimTurf) CBZ.cityPlayerGangClaimTurf(j.x, j.z);
        finishGangContract(j, 0);
      } else if (CBZ.workLine) {
        // holding the corner IS the job, so it keeps its time; the readout is
        // a hairline over the corner itself, not a "Hold the corner... Ns" note
        CBZ.workLine("gc-take", { x: j.x, y: 2.4, z: j.z }, j.plant / (j.held ? 2 : 3));
      }
    } else if (j.type === "gcDefend") {
      const onBlock = Math.hypot(P.x - j.x, P.z - j.z) < 18;
      // the raid: bodies coming for the block. We just need the player present
      // and the block still ours when the window closes.
      if (!j.raided && j.t < 50) {
        j.raided = true;
        if (CBZ.cityCrime) CBZ.cityCrime(60, { x: j.x, z: j.z, type: "robbery" });
        fromSet(j, "They're here!");
      }
      if (!onBlock && CBZ.now - (j._noteT || 0) > 3000) {
        j._noteT = CBZ.now; if (!j._saidBack) { j._saidBack = true; fromSet(j, "Where are you? You're supposed to be on the block!"); }
      }
      // lost the block? (a rival flipped the zone) → fail
      if (j.zoneId != null && CBZ.cityZoneOwner && CBZ.cityZoneOwner(j.x, j.z) !== j.gangId) {
        // only fail if it's actually been taken by a rival, not merely neutral churn
        const own = CBZ.cityZoneOwner(j.x, j.z);
        if (own && own !== j.gangId) { failGangContract(j, "they overran the block"); return; }
      }
      if (j.t <= 0) {
        if (onBlock) finishGangContract(j, 0);
        else { failGangContract(j, "you weren't there to hold it"); }
      }
    }
  }

  // per-frame progress for a DEAD-DROP run. The chain the fence buys: get to
  // the FOOT of the way up (lift lobby / fire-escape flight), make the roof
  // point, leave it there or take it from there, and in that case bring it to
  // the man who wants it. The hands are his own: the word is by his thumb (above).
  // Carrying for somebody demands a LOW PROFILE: spike to 4 stars and the deal
  // is off (same heat rule the smuggle run lives by).
  function deadDropTick(j, P, dt) {
    const r = j.roof;
    if ((g.wanted | 0) >= 4) { failJob("Half the police of this town are after you. Throw it away and forget my name."); return; }
    if (j.stage === "foot") {
      if (Math.hypot(P.x - r.foot.x, P.z - r.foot.z) < 5) {
        j.stage = "roof";
        makeBeacon(r.drop.x, r.drop.z, 0xc792ea, r.drop.y);
        fromSet(j, (r.via === "lift" ? "The lift goes up to the roof." : "Take the fire escape, all the way.") + (j.place ? " Leave it behind the vents." : " It's behind the vents."));
      }
    }
  }

  /* THE TWO WHO GET IN. ("Crew's in! Lose the cops to get paid.": there was nobody in the car.) They are in the shop until he stands before it;
     they come out running, the alarm goes, they get in where there is a seat, and when it is quiet they get out again and go. */
  function getawayTick(j, dt) {
    const K = CBZ.cityFirstKit, P = CBZ.player, D = Math.hypot(P.pos.x - j.rdv.x, P.pos.z - j.rdv.z), car = P.driving && P._vehicle, slow = !car || Math.abs(car.v || car.speed || 0) < 2.2, w = K && K.doorway(j.lot);
    if (!K || !w) { failJob("They changed their minds. Forget it."); return; }
    const M = j.men = j.men || [], live = M.filter((p) => !K.gone(p)), say = (l) => { const p = live.find((q) => !q.rage); if (p) K.say(p, l, 2.6); }, end = (why) => { for (const p of live) { if (p._cbzSeat) CBZ.followerOrder(p, "alight", {}); K.off(p); } failJob(why); };
    if (j.phase === "drive") {
      j.t -= dt; if (j.t <= 0) { end("Where were you? They walked home, with the police behind them."); return; }
      if (!M.length && D < 60 && !((j._tryT = (j._tryT || 0) - dt) > 0) && (j._tryT = 2)) for (let i = 0; i < 2; i++) { const p = K.person({ x: w.inside.x + (i ? 0.7 : -0.7) * w.nz, z: w.inside.z + (i ? 0.7 : -0.7) * w.nx, y: w.inside.y }, { k: "getaway" + i, seed: "getaway:" + Math.round(j.rdv.x) + ":" + i + ":" + (g.cityJobsDone | 0), aggr: 0.6, hp: 130 }); if (p) { p._part = "getaway"; M.push(p); } }
      if (car && D < 15 && slow && M.length) {
        j.phase = "in"; j.t = 26; const v = j.lot.building.vendor; if (v && !v.dead) { v.alarmed = 6; v.fear = Math.min(10, (v.fear || 0) + 5); }
        for (const p of live) p._via = { x: w.out.x, z: w.out.z, t: 0 }; if (CBZ.cityAlarm) CBZ.cityAlarm(w.out.x, w.out.z, 24, 1, live[0]);
      } else if (!car && D < 9 && !j._foot) { j._foot = true; fromSet(j, "On foot? Get a car. With doors."); }
      return;
    }
    if (j.phase === "in") {
      j.t -= dt; let sat = 0; for (const p of live) { if (p._cbzSeat) { sat++; continue; } if (p._cbzArc) continue; if (p._via) { K.going(p, w.out, dt); continue; } if (!car) continue; if ((p._goT = (p._goT || 0) - dt) <= 0) { p._goT = 0.8; if (!CBZ.followerOrder(p, "board", { veh: car, role: "crew", run: true })) { if (p._cbzNoSeat > 0 && !j._seat) { j._seat = true; K.say(p, "Where am I supposed to sit?", 2.6); } CBZ.cityErrand.go(p, P.pos.x, P.pos.z, true); } } }
      if (sat && (sat === live.length || j.t < 8)) {
        j.phase = "escape"; j.t = 0; markGone(); say("Go! Go!"); if (CBZ.cityCrime) CBZ.cityCrime(120, { x: P.pos.x, z: P.pos.z, type: "robbery" }); for (const p of live) if (!p._cbzSeat) K.off(p);
      } else if (j.t <= 0 || !live.length) end(live.length ? "They ran. You were no use to them." : "They're dead, both of them. What did you do?");
      return;
    }
    // (the law is off his back, or he has come far enough that nobody looks for him: they want to get out where he stops)
    j.t += dt; const rode = live.filter((p) => p._cbzSeat); if (!live.length) { failJob("Neither of them got home. There's nobody left to pay you."); return; }
    if ((g.wanted | 0) > 0 || j.t < 12) return; if (!j._out) { j._out = 1; say("They've lost us. Stop somewhere, we'll walk."); }
    if (car && !slow) return; for (const p of rode) CBZ.followerOrder(p, "alight", {}); if (j._out === 1) { j._out = 2; j.t = 12; return; }
    if (j.t < 14.5) return; for (const p of live) { p._part = null; K.off(p); } finishJob(0);
  }

  CBZ.cityCareersReset = function () {
    g.cityJob = null; g.cityCrew = 0; g.cityBank = g.cityBank || 0; clearBeacon(); payT = 0;
    // notoriety + sales tallies are a CAREER — they persist a new life like the
    // story arc. We only clear transient regular flags off live peds.
    g.cityNotoriety = g.cityNotoriety || 0;
    g.cityGangJobsDone = g.cityGangJobsDone || 0;   // crew-contract CV persists too
    g.citySecurityShifts = g.citySecurityShifts || 0;   // legit-job rank ladder CV persists too
    g.cityCustomers = 0; g.cityDrugSales = g.cityDrugSales || 0;
    letGo(); COR.t = 0; COR.next = 6; bagTo(null);
    for (const p of (CBZ.cityPeds || [])) { p.regular = false; p.reUpT = 0; p.loyalty = 0; }
    if (CBZ.cityPlayerGangReset) CBZ.cityPlayerGangReset();
    if (CBZ.cityStoryReset) CBZ.cityStoryReset();
  };

  // ---- per-frame: job progress + passive income ----
  CBZ.onUpdate(38, function (dt) {
    if (g.mode !== "city") return;
    const j = g.cityJob;
    if (j) {
      const P = CBZ.player.pos;
      if (j.type === "hit") {
        if (j.targets && j.targets.length) {
          // multi-target sweep: retarget the beacon to the next live mark
          j.targets = j.targets.filter((t) => t && !t.dead);
          if (!j.targets.length) finishJob(0, "All of them? I heard. We never spoke.");
          else moveMark(j.targets[0]);
        } else if (j.target) {
          if (!j.target.dead) moveMark(j.target);
          if (j.target.dead) finishJob();
        }
      } else if (j.type === "delivery" && j.dest) {
        const c = j.crate, at = c && !c.carried ? c : P;
        if (c && c.dead) failJob("It's gone? Then so is the money.");
        else if (Math.hypot(at.x - j.dest.x, at.z - j.dest.z) < 4 && !(c && (c.car || c.air))) { if (c) CBZ.loads.gone(c); else bagTo({ x: j.dest.x, z: j.dest.z }); finishJob(CBZ.player.driving ? 80 : 0); }
      } else if (j.type === "heist" && j.lot) {
        // "Knock over <place>" is done when money has left that place by your
        // hand since you took the job: its register at gunpoint, the drawer
        // with nobody watching it, its safe, a teller's window, its vault.
        // city/stickup.js counts every such take off the till ledger itself,
        // so there is no second way to finish this and no way to fake it.
        const n = (CBZ.cityStickup && CBZ.cityStickup.hits) ? CBZ.cityStickup.hits(j.lot) : 0;
        if (j._robBase === undefined) j._robBase = n;            // baseline at activation: only a fresh one counts
        if (n > j._robBase) finishJob();
      } else if (j.type === "smuggle") {
        // wanted heat while carrying corrupts the load; lose it if it spikes (taking it and leaving it: the word by his thumb, above)
        if (j.got && (g.wanted | 0) >= 4) failJob("Half the police of this town are after you. Throw it away and forget my name.");
      } else if (j.type === "getaway") {
        getawayTick(j, dt);
      } else if (j.type === "deaddrop") {
        deadDropTick(j, P, dt);
      } else if (j.type === "protection" && j.lot) {
        const d = j.lot.building.door;
        if (Math.hypot(P.x - d.x, P.z - d.z) < 4 && !j.collecting) {
          j.collecting = true;
          // the owner may pay up — or resist and call it in (a shakedown gone loud)
          if (rng() < 0.45) {
            const ped = j.lot.building.vendor;
            if (ped) { ped.alarmed = 6; ped.fear = Math.min(10, (ped.fear || 0) + 4); }
            if (CBZ.cityCrime) CBZ.cityCrime(40, { x: d.x, z: d.z, type: "robbery" });
            if (ped && CBZ.citySay) CBZ.citySay(ped, "He can come and ask me himself. I'm not paying.", "#cfe6ff", 3); else fromSet(j, "He won't pay? Then take it out of his till.");
            j.type = "heist"; // resolve via the register being cleared
          } else {
            const ped = j.lot.building.vendor; if (ped && !ped.dead && CBZ.citySay) CBZ.citySay(ped, "Here. Tell him that's all there is.", "#cfe6ff", 3);
            finishJob();
          }
        }
      } else if (isGangJob(j.type)) {
        gangContractTick(j, P, dt);
      }
    }

    // passive income + wages + bank interest, on the economy's pay tick
    payT -= dt;
    if (payT <= 0) {
      const E = (CBZ.CITY && CBZ.CITY.econ) || {};
      payT = E.payTick || 6;
      // a hired companion who is NOT one of your gang is on salary: make
      // payroll or he walks. (Your gang is paid by its cut of what it makes,
      // city/playergang.js THE MONEY; the "workers" who paid you every tick
      // from nowhere are gone with the branch that made them.)
      const crew = CBZ.cityPeds.filter((p) => p.companion && !p.dead && !(CBZ.cityPlayerGangIsMember && CBZ.cityPlayerGangIsMember(p)));
      if (crew.length) {
        const wage = crew.length * (E.crewSalary || 14);
        if ((g.cash || 0) >= wage) { g.cash -= wage; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
        else {
          // unpaid, he quits: the one let-go (CBZ.cityDismiss) ends his post and
          // walks him home; it used to be four field writes, which left his
          // leash, his crew title and his held fight behind
          const q = crew[0];
          if (CBZ.cityDismiss) CBZ.cityDismiss(q, { line: "No pay, no work. I'm out." });
          else { q.companion = false; q.recruited = false; q.faction = null; if (q.gang === "player") q.gang = null; g.cityCrew = Math.max(0, (g.cityCrew || 0) - 1); }
          const bye = "You can't pay me. I'm going."; if (!(CBZ.citySay && Math.hypot(q.pos.x - CBZ.player.pos.x, q.pos.z - CBZ.player.pos.z) < 20 && CBZ.citySay(q, bye, "#ffffff", 3)) && CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: q.name || "Somebody", text: bye, priority: 2 });
        }
      }
      if (g.career === "security") {
        const stars = g.wanted | 0;
        // SENIORITY BUYS THE BENEFIT OF THE DOUBT — the Shift Manager's rung
        // ("cover"). Below it, one star ends the career on the spot, exactly as
        // it always did.
        const tolerated = secCan("cover") ? 1 : 0;
        if (stars === 0) {
          const wage = Math.round((E.securityWage || 14) * securityRankInfo().wageMul);
          CBZ.city.addCash(wage);
          securityClockShift();
        } else if (stars <= tolerated) {
          // ON NOTICE, not fired: the badge survives, the shift does not. No
          // pay, no seniority credit, and the streak is untouched rather than
          // reset — the rung bought you the job, not the paycheque.
          if (!g._seccoNoticeT || (CBZ.now - g._seccoNoticeT) > 40000) {
            g._seccoNoticeT = CBZ.now;
            CBZ.city.note("Heat on your name, no shift today. Don't make it two stars.", 2.6, { from: "Payroll", app: "bank" });
          }
        } else {
          g.career = null; g.citySecurityShifts = 0;   // busted record — back to the bottom if rehired
          CBZ.city.note("The police were here asking about you. Hand your things in. You don't work for us any more.", 3, { from: "Payroll", app: "bank" });
        }
      }
      // CUSTOMER BASE + WALK-UP DEMAND: regulars who are due to re-up seek YOU
      // out, and — when you're POSTED UP on a corner — fresh addicts with a live
      // craving (the NPC need system) drift over to score too. Either way the
      // deal comes to you, passive street demand that scales with your base and
      // banked cash earns a little interest (the safe, slow way to grow money)
      if ((g.cityBank || 0) > 0 && E.bankRate) { const gain = Math.floor(g.cityBank * E.bankRate * (E.payTick || 6)); if (gain > 0) { g.cityBank += gain; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); } }
    }
  });
})();
