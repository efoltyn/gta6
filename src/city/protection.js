/* ============================================================
   city/protection.js — THE ONE PROTECTOR SYSTEM, and the President's
   Secret Service.

   ------------------------------------------------------------
   THE PRESIDENT'S SECURITY (2026-09-27 president-mode rework)
   ------------------------------------------------------------
   The owner wants killing the President to be HARD but possible with a
   plan. Walking up with a pistol in the open gets you shot. A long rifle
   shot from past the counter-snipers' reach, a bribed agent, a bomb on the
   motorcade route, or fighting your way through the gate are all real.

   WHAT THE PLAYER SEES
   · As President: a shift leader and four agents in dark suits walk a
     diamond around you (point, two flanks, tail, the leader at your
     shoulder), at your pace (they run when you run), looking OUTWARD. The
     diamond tightens to 2 m in a crowd and goes single file through a
     doorway. They are six named people and always somewhere real: beside
     you, on their way to you by the stairs and doors, in the follow car, or in
     the guard room (THE SHIFT). Outrun them and you are alone until they
     catch up, and they tell you so. Nobody is ever made, moved up or taken
     away where you could see or hear it (OFFSTAGE). Inside the
     Mansion or the West Wing they do not crowd you: two stand either side
     of the door of your office upstairs, the rest hold the building doors.
   · Anyone else near the Mansion: uniformed
     officers at the gate, a counter-sniper and a spotter on each of two roof
     corners, and two agents walking the inside of the perimeter wall.
   · THE GATE: walk in through the magnetometer arch (the only way in on
     foot; the vehicle lane has a drop arm and steel bollards). Carry any
     weapon through it and the lamp goes red, an officer says "Sir, step
     back. Hands where I can see them.", and the gate officers draw on you.
     Walk back out and it is over. Walk on, pull a gun, or aim at them and
     they open fire, the gate calls it in, and the whole house goes to
     alert. The arm lifts and the bollards sink for the motorcade and the
     President's own car only.
   · THE COUNTER-SNIPERS cover 250 m. A man who raises a long gun in that
     circle gets three seconds; a man who aims at the President, fires, or
     is already a known hostile gets under one. Past 250 m, behind cover,
     or with the roof team dead or bribed, nobody up there can touch you.
   · THE PANIC PROTOCOL (posture per principal: normal -> alert -> evac).
     Triggers: gunfire within 60 m of him (CBZ.cityAlarm, which every shot
     and every hit already rings), a drawn weapon within 15 m, an explosion
     within 70 m (CBZ.cityExplosion), an armed attacker or anybody raging at
     him or his people, the presidency bus's "attack-armed"/"attack", an
     assassination, CBZ.protection.alarm(). ALERT: agents draw and face the
     threat, two step in between him and it, somebody shouts. EVAC: the
     detail closes into a wall of bodies. An NPC President RUNS inside the
     Mansion's front door with power.js's ring closed tight on him, stays
     hidden until it is calm, then walks back out to his post; a President
     at a public appearance goes through CBZ.presidentPublic.evacuate(), one
     in the motorcade through CBZ.motorcade.evacuate(). The player President
     gets "Sir, with me. Inside, now." The agents with a clear shot take the
     shooter. Every change goes out on the bus as
     CBZ.presidency.emit("security", {level, reason, at}). A posture stands
     down after 30 s of calm. While the capital is locked down after an
     assassination the gate is shut, two extra officers stand in the vehicle
     lane and everybody stays at alert.

   BODIES AND RANGES
   · the player President's detail: PRES_BASE standing (the record's runtime
     `standing`), plus one body per "bigger detail" order (memberCount, the
     only number militia.js counts).
   · Mansion posts: 3 gate officers (+2 in a lockdown, +6 facing the crowd
     at the protest pen while one is open, city/perimeter.js), 4 on the roof,
     2 on the wall walk. There from further off than you can make a man out
     (postsNear) until you are well away again (postsFar); a man who falls is
     relieved from the guard room, minutes later, RELIEFS a day.
   · an NPC President keeps power.js's ring (tier 5: six officers); this
     file never adds a second ring, it only moves those officers' slots.
   · decisions run at 4-5 Hz; only walking runs per frame.

   WHO DECIDES WHAT (2026-09-27, "the President's security moves glitchily")
   · THIS FILE: who is on a detail, the posture (normal/alert/evac) and why,
     the gate, the counter-snipers' shots, moving the PRINCIPAL (the NPC
     President's run inside).
   · city/brain_protection.js (CBZ.detailBrain): every agent's decision —
     role (CP at his right-rear shoulder, point, flanks, tail, sweep), a
     stable least-walk slot assignment, smoothed slots and heading, speed
     matching, arrive-and-hold, bounded turns, sector scans on a human
     cadence, the staggered panic drill (shout, CP grabs him, body shield on
     the threat side, one or two engage, evacuate, hold, re-form), and the
     counter-snipers' slow static scans. Bodies move only through
     CBZ.brain.act (CBZ.moves when present). The same brain walks the NPC
     President's power.js ring, officeholders' details, the player's hired
     security, vips.js's suits and the hitman marks' bodyguards.

   THE SEAM FOR HITMAN (stable; other files code against exactly this)
     CBZ.protection.detail(personId) -> {
        principal: { kind: "player"|"npc"|"vacant", name, sid },
        posture:   "normal"|"alert"|"evac",
        reason:    string|null,
        units:     [{ ped, role: "agent"|"shift-leader"|"counter-sniper"|"gate"
                            |"patrol"|"ring", post:{x,y,z}, alive }],
        posts:     [{ role, x, y, z, r, manned, lost }],   r = coverage metres
        checkpoints: [{ x, z, kind: "magnetometer"|"barrier", open? }] }
       personId: "president", "player", a sid string, or a ped. Unknown -> null.
     CBZ.protection.alarm(x, z, reason, who?) -> "president"|"player"|null
       raises the protocol around the nearest protected principal (a reason
       naming shots/guns/explosions/an attack is an evac when close).
     CBZ.protection.posture(personId) -> "normal"|"alert"|"evac"
     CBZ.protection.suborn(ped) — a bribed agent, gate officer or roof man
       steps aside for 30 s (see SUBORNING below). The classic vector.
     CBZ.protection._presidential() — harness only: gate/sniper/agent points.

   Geometry of the gate and the roof stands is govcomplex.js's (§2b,
   site.security); every body and every decision is here.

   ------------------------------------------------------------
   THE ORIGINAL RECORD (Stage P, step P5)
   ------------------------------------------------------------

   MASTER-PLAN V.2b (verbatim): "Everything that guards anything is the same
   system. The codebase already ships four disconnected prototypes:
   Senator/Judge VIPs walk with police escorts and MAGNATEs with 2-3 suited
   SMG guards (vips.js:11-14, 79-94); the squad coordinator already 'posts a
   shield on a protectee' (config.js:447-454); gang members already guard
   bosses with rank/loyalty stat sheets and avenge them (gangs.js); stationed
   guards already hold posts with drift-back logic (island_military.js gate
   guards). The plan converges all of them onto one ProtectionDetail record:

     ProtectionDetail { id, principal (person | base | outlet), memberIds
       [registry people], gearTier, formation, postings, fundingSource
       (treasury | wallet | gang treasury), wageRate, loyalty (per member,
       from the existing 5-axis relationship rows), legalStatus }

   Secret Service (officials, treasury-funded, grows after failed attempts),
   Hired security (anyone with money buys the same machinery, arms guards
   with real weapon items), Militia (P7, past-headcount hired security —
   NOT this wave), Gangs (already the working implementation) are
   PARAMETERIZATIONS, not four systems. 'Shared consequences, because
   protectors are registry people (V.0): every guard has a wallet, a family,
   relationship axes, and a price... the bribed bodyguard is the classic
   vector.'"

   THIS WAVE'S SCOPE (deliberate narrowing, next waves finish the rest):
   - Secret Service + Hired Security are REAL, owned ProtectionDetail records
     (this file's own registry, g.protection.details). Militia (P7 — hired
     security past a headcount threshold becoming a faction) is NOT built
     here; hire() capped at 4 for exactly that reason (a militia needs its own
     turf/treasury wiring the plan reserves for P7). [P7 UPDATE: that wiring
     now exists in city/militia.js — HIRE_CAP is raised to 8 there and this
     file's own onNewDay sweep is joined by militia.js's escalation check,
     which watches every detail (this one AND officials.js's off_* Secret
     Service records) and converts any that cross MILITIA_HEADCOUNT into a
     real gang-machinery faction, zeroing this record's memberCount back to 0
     so it never double-pays a roster it no longer drives.]
   - Gangs are NOT refactored (too risky — gangs.js's guard/loyalty/rank
     machinery is a large, load-bearing, independently-evolving system with
     its own succession/war/turf ties). Instead this file exposes a
     READ-ONLY adapter, detailOf(), that synthesizes a ProtectionDetail-
     shaped VIEW over a live gang record for any code that wants to treat
     "everything that guards anything" uniformly (P7's militia code and P8's
     war code are the intended future readers). Nothing here ever mutates a
     gang.
   - "Members" are not registry sids — they are live spawned ped bodies that
     carry CBZ.cityRel()'s relPlayer axes directly on the ped object (exactly
     how social.js already tracks companions/hostages/everyone else's bond to
     the player — see social.js:59, "we never edit peds.js; we set its
     inputs"). This is what the MASTER-PLAN calls "registry people" in
     practice for a non-Sid body: the axes ride the ped, not a ledger row.
     A detail's PRINCIPAL, when it's an officeholder, IS tracked by sid
     (polity.js's office.holder) — officials.js re-points principal.ref at
     the live holder on every succession (see that file).
   - MEMBER BODIES ARE RUNTIME-ONLY, never persisted — same convention every
     P-wave file uses (officials.js's own header: "physical presence is
     runtime-only... re-materializes on the next qualifying tick"). What
     rides a save is the STRUCTURAL bookkeeping (principal/gearTier/
     formation/fundingSource/wageRate/legalStatus/memberCount/escalation) —
     bodies re-spawn lazily next time a qualifying tick needs them.

   REFACTOR: officials.js used to hand-roll its own 2-guard mayor detail
   (moveToward/driveGuards, GUARD_OFFSETS, a hardcoded "security"/SMG spawn).
   That guard LIFECYCLE (spawn loadout, formation-follow, teardown) now lives
   HERE as spawnMembers()/driveEscort()/despawnMembers()/moveToward(), and
   officials.js calls THROUGH this module — it still owns everything about
   WHEN a body should exist (office hours, distance-to-player, succession
   swaps): see that file's header for the split.

   GEAR TIERS map straight onto the city ped weapon vocabulary combat.js's
   GUN_MAP already recognizes (combat.js:37): 0 = Pistol, 1 = SMG, 2 = Rifle
   (GUN_MAP's "Rifle"→"carbine", the same "Carbine"/CITY_NAME.carbine="Rifle"
   pair vips.js/gangs.js already spawn). There is no standalone per-ped
   "armor" stat anywhere in this codebase (peds.js's ped record has hp/maxHp
   only) — tier 2's "+armor" is modeled as bonus maxHp, the same flavor
   vips.js already uses for its suited guards (170 hp vs a civilian's 100).

   HIRE PRICING reuses wealth.js's existing "bodyguardDisc" wealth-tier perk
   (wealth.js:436, already documented there as "cheaper crew/bodyguards" —
   this file is the first real consumer) via CBZ.cityWealth.tierPerk().
   Wage numbers are a fresh, explicit per-tier table rather than reusing
   careers.js's flat crewSalary (that system is the OLDER, single-tier
   "recruit a companion" path — careers.js:718 cityRecruit — which this file
   deliberately leaves alone; a player can still recruit a free-agent
   companion there, or hire a REAL priced/armed/tiered detail here).

   SUBORNING (console/API-level this wave, per the plan — an interaction
   verb lands later): "if the player has fear+respect > 120 with a detail
   member... the member steps aside during your next attack window (30s),
   one-shot, costs cash scaled by loyalty." Implemented by setting the
   EXISTING ped.surrender/poseHandsUp fields (peds.js already treats a
   surrendering ped as a non-combatant everywhere — see peds.js:3488/3577)
   for a 30s window — no new ped-state machinery needed.

   ATTEMPT ESCALATION: "principals are peds: a damaged-but-not-killed
   officeholder ped" — rather than hook combat.js/peds.js (repo convention:
   don't edit files outside your own wave unless the plan says to), this
   file watches hp deltas frame to frame exactly like vips.js's own
   hpMemo/scanThreat pattern (vips.js:536-541) via notePrincipalHp(), which
   officials.js calls every presence tick with the live principal ped.

   ORDER: no onUpdate of its own for the Secret Service path (officials.js
   calls spawnMembers/driveEscort/despawnMembers/notePrincipalHp directly,
   inline in ITS OWN 35.73 tick — so ordering is whatever officials.js
   already uses). Hired security gets its own tick at 35.75 (right after
   officials.js's 35.73 and vips.js's 35.7 — the same "who's embodied right
   now" neighborhood) to follow the player and spawn/despawn its own bodies.
   Loyalty/wage/escalation bookkeeping rides CBZ.onNewDay (polity.js), same
   slot family officials.js's own term/caretaker sweep uses.

   PERSISTENCE: two riders, polity.js's own exact dual pattern — MULTIPLAYER
   (src/net/netpersist.js blob.prot, edited there beside blob.pol) +
   SINGLE-PLAYER (wraps CBZ.cityWorldCommit/cityWorldCollect, own guard flag
   _protWrap, g.cityWorld.prot). Only the structural fields ride either
   channel; memberPedRefs/suborn timers are runtime-only (see above).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // own seeded LCG (never Math.random — repo convention for world state).
  let _seed = 550119731 & 0x7fffffff;
  function rng() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ============================================================
  //  GEAR TIERS — 0 pistol / 1 smg / 2 rifle+armor (see header)
  // ============================================================
  const GEAR = [
    { weapon: "Pistol", ammo: 30, hp: 120, hireCost: 250, wage: 10 },
    { weapon: "SMG", ammo: 90, hp: 150, hireCost: 550, wage: 18 },
    { weapon: "Rifle", ammo: 60, hp: 190, hireCost: 1100, wage: 30 },
  ];
  // P7: raised from the original P5 cap of 4 ("past this is P7's militia,
  // not this wave" — this IS that wave now). Hired security can grow to 8;
  // city/militia.js watches every detail daily and, once a roster crosses
  // its own MILITIA_HEADCOUNT threshold (6 — comfortably inside this cap),
  // escalates it into a real gang-machinery faction and zeroes this record
  // out from under it (see that file's escalate()).
  const HIRE_CAP = 8;
  const SUBORN_BASE_COST = 400;       // scaled by the member's loyalty axis (see suborn())
  const SUBORN_WINDOW = 30;           // seconds the member steps aside for, per the plan

  // ============================================================
  //  STATE
  // ============================================================
  function reset() {
    g.protection = { details: {}, attempts: {}, nextId: 1 };
    MS.overrun = false;
    MS.challenge = null;
    MS.gateHostile = null;
    CARS.length = 0; OFF.length = 0; HIREDS.length = 0; SEP.clear(); WAYS.clear(); WARM.length = 0; WARM.sec = null; warmAt = 0; cutT = 2; _cx = null;
  }
  function state() {
    if (!g.protection) reset();
    return g.protection;
  }

  function arena() { return CBZ.city && CBZ.city.arena; }

  // ============================================================
  //  THE RECORD — create/dissolve/details()
  // ============================================================
  function create(opts) {
    opts = opts || {};
    const S = state();
    // caller-supplied ids are IDEMPOTENT — registerCity/registerState/
    // registerCountry's own "re-register the same id → hand back the
    // existing record" shape (polity.js). officials.js relies on this: it
    // calls create({id:"off_"+rec.id, ...}) every time it needs an office's
    // detail, on a fresh boot AND after a save restores one — the restored
    // record (with its escalated headcount) wins instead of being shadowed
    // by a duplicate.
    if (opts.id && S.details[opts.id]) return S.details[opts.id];
    const id = opts.id || ("prot" + (S.nextId++));
    const principal = opts.principal || { kind: "player", ref: null };
    const gearTier = clamp(opts.gearTier | 0, 0, 2);
    const fundingSource = opts.fundingSource || "treasury";
    const rec = {
      id,
      principal: { kind: principal.kind, ref: principal.ref != null ? principal.ref : null },
      memberPedRefs: [],                          // runtime only — never serialized
      memberCount: Math.max(0, opts.memberCount | 0),
      gearTier,
      formation: opts.formation || "escort",       // "escort" | "posted"
      postings: (opts.postings || []).map((p) => ({ x: p.x, z: p.z })),
      fundingSource,                                // "treasury" | "wallet" | "gang"
      wageRate: opts.wageRate != null ? opts.wageRate : GEAR[gearTier].wage,
      legalStatus: opts.legalStatus || (fundingSource === "treasury" ? "state" : fundingSource === "gang" ? "gang" : "licensed"),
      _escalated: 0,                                 // attempt-escalation members added so far (cap 3)
      _hpMemo: null,                                 // notePrincipalHp() watch
    };
    S.details[id] = rec;
    return rec;
  }
  function dissolve(id) {
    const S = state();
    const rec = S.details[id]; if (!rec) return;
    despawnMembers(rec);
    delete S.details[id];
  }
  function details() {
    const S = state();
    const out = [];
    for (const id in S.details) out.push(S.details[id]);
    return out;
  }
  function get(id) { return (id && state().details[id]) || null; }

  // ============================================================
  //  THE ONE MOVER — ped.moveOrder (the CBZ.moves seam in city/peds.js).
  //  This file decides WHERE a body goes and which way it looks; peds.js's
  //  move() steps it there through CBZ.moves (velocity, braking arrival,
  //  bounded turn, avoidance, the collider). Nothing in here writes a
  //  position or a yaw on a moving body any more: the old goTo() added its
  //  own catch-up step on top of the ped mover and flipped walk/idle at
  //  0.7 m, which is what made the President's detail surge and stop.
  //  An order is re-issued every frame by whoever owns it and carries the
  //  frame clock (`t`, CBZ.now ms), so an owner that stops driving a body
  //  leaves nothing behind once peds.js drops the stale order.
  // ============================================================
  const WALK_SPEED = 2.4, RUN_SPEED = 5.0;
  function order(ped, x, z, speed, face, strafe, vx, vz, stop) {
    let o = ped.moveOrder;
    if (!o) o = ped.moveOrder = { x: 0, z: 0, speed: 0, stop: 0.25, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed; o.stop = stop != null ? stop : 0.25;
    o.face = face != null ? face : null; o.strafe = !!strafe;
    o.vffX = vx || 0; o.vffZ = vz || 0; o.leg = false;
    o.t = CBZ.now || 0;
    if (ped.target && ped.target.set) ped.target.set(x, 0, z);
    ped.path = null; ped.pause = 0; ped.finalGoal = null; ped._boardRun = false;
    const dx = x - ped.pos.x, dz = z - ped.pos.z;
    return Math.sqrt(dx * dx + dz * dz);
  }
  function release(ped) { if (ped && ped.moveOrder) ped.moveOrder = null; }
  function arrived(ped) { return !!(ped._mv && ped._mv.arrived); }
  // a body standing where it is (a post, a challenge) turns at the gait's own
  // rate instead of being snapped: for posted bodies peds.js does not step
  function turnTo(ped, yaw, dt) {
    if (!ped.group || yaw == null) return;
    if (CBZ.moves) ped.group.rotation.y = CBZ.moves.face(CBZ.moves.motor(ped), ped.group.rotation.y, yaw, dt);
    else ped.group.rotation.y = yaw;
  }
  function yawTo(ped, x, z) { return Math.atan2(x - ped.pos.x, z - ped.pos.z); }

  // THE SHARED FOLLOW (officials.js's officeholder, power.js's private ring,
  // childhood.js's toddlers): one call per frame, the body walks there.
  function moveToward(ped, tx, tz, speed, dt) {
    order(ped, tx, tz, speed, null, false, 0, 0, 0.5);
    ped.state = arrived(ped) ? "idle" : "walk";
  }

  // ONE FORMATION FRAME PER PRINCIPAL (CBZ.moves.formation): power.js's
  // ring follow reads it (frameOf) for a ring the detail brain is not
  // walking. The detail brain (city/brain_protection.js) keeps its own frame
  // per detail (D.F). Runtime only (never in serialize()).
  const FRAME_OPTS = { lead: 0.2 };
  function frameOf(owner) {
    if (!owner._F && CBZ.moves) owner._F = CBZ.moves.formation(FRAME_OPTS);
    return owner._F || null;
  }

  // ============================================================
  //  MEMBER LIFECYCLE — spawn/drive/despawn (the refactored officials.js code)
  // ============================================================
  function jobFor(detail) {
    if (detail.fundingSource === "treasury") return "secret service";
    if (detail.fundingSource === "gang") return "gang muscle";           // never actually spawned by this path (see detailOf)
    return "hired security";
  }

  // every field this file writes on a man, there from his first frame and in one
  // order: men who picked them up one by one, each at his own moment, were a
  // dozen different shapes to the engine, and every read of them cost double
  function ready(q) {
    q._secMan = null; q._secCar = null; q._secWay = null; q._secNoWay = 0; q._rideT = 0;
    q._protFar = false; q._protSlowT = 0; q._protInbound = null; q._protIndoor = null; q._protOff = false; q._protRole = null; q._protUnit = null;
    q._la = { o: null, s: 0, s0: 0, x: 0, z: 0, x0: 0, z0: 0 }; q._subornT = 0; q._boardRun = false; q.staffPost = q.staffPost || null; q._order = q._order || null; q.moveOrder = null; q.npcHeat = 0; q.npcWanted = 0; q.mem = null;
    q._navOk = true;             // walking an errand he is routed round walls and through doors (city/pednav.js skips a `controlled` body without it)
    if (CBZ.cityPersonWake) { try { CBZ.cityPersonWake(q, true); } catch (e) {} }   // never a far record: he is somewhere, whole
  }
  // ONE MAKER OF A GUARD'S BODY. `man` is his line on the roster (THE SHIFT
  // below): the same seed and name every time, so the man who comes back is the
  // man who left. The caller has already asked offstage() about the place, so
  // he is drawn from the first frame: minted hidden, he walked out of the guard
  // room as nobody and was switched on when you looked away.
  function guardOpts(detail, A, man, y, face, spawnRng) {
    const gear = GEAR[clamp(detail.gearTier | 0, 0, 2)], o = {
      src: "protection:detail", rng: man ? lcg(man.seed) : (spawnRng || rng), parent: A.root, controlled: true,
      archetype: "security", job: jobFor(detail), wealth: 0.4,
      armed: true, weapon: gear.weapon, aggr: 0.6, hp: gear.hp, allowVisibleSpawn: true,
    };
    if (man && man.name) { o.name = man.name; if (man.gender) o.gender = man.gender; }
    if (y > 0.5) o.floorY = y;
    if (face != null) o.face = face;
    return o;
  }
  // (soon: a piece at a time on the shift's beat, null until he is there. Whole he was 730 ms, and the next one half a second after him)
  function makeGuard(detail, A, man, x, z, y, face, spawnRng, soon) {
    if (!detail || !A || !A.root || !CBZ.cityMakePed) return null;
    const gear = GEAR[clamp(detail.gearTier | 0, 0, 2)], job = jobFor(detail), o = guardOpts(detail, A, man, y, face, spawnRng);
    let q = null;
    try {
      if (soon && CBZ.cityPostSoon) q = CBZ.cityPostSoon(man.H || (man.H = {}), x, z, o);
      else if (CBZ.cityPostNpc) q = CBZ.cityPostNpc(x, z, o);
      else { q = CBZ.cityMakePed(x, z, o.rng, o); if (q) { A.root.add(q.group); CBZ.cityPeds.push(q); } }
    } catch (e) { q = null; }
    if (!q) return null;
    q.controlled = true; q.ammo = gear.ammo; q.maxHp = gear.hp;
    ready(q); q._protUnit = detail.id;
    // a Secret Service agent is his job: only his own verbs (city/orders.js:
    // Stand down / Hold / Follow / Clear room), never the
    // street's Flirt / Mug / Pickpocket
    if (job === "secret service") q._iOnly = true;
    // DRESS: the job IS the uniform. "secret service" / "hired security"
    // cast city/outfits.js CAT.detail (black suit, white shirt, black tie,
    // shades, earpiece) through jobFit inside cityPostNpc -> makePed, and
    // every later re-dress re-reads the same job.
    if (man) {
      if (!man.name) { man.name = q.name; man.gender = q.gender; }
      if (man.hp > 0) q.hp = Math.min(gear.hp, man.hp);
      if (man.met) q.nameKnown = true;
      man.ped = q; man.st = "out"; q._secMan = man;
    }
    if ((!man || !man.rel) && CBZ.cityRelShift) { CBZ.cityRelShift(q, "recruited", 0.5); if (man) man.rel = 1; }   // a fresh hire starts with SOME goodwill, not none
    detail.memberPedRefs.push(q);
    return q;
  }
  // top up memberPedRefs to memberCount round (x, z) for an owner who posts a
  // detail with its principal (officials.js, militia.js). `standing` (runtime,
  // never saved) is bodies the STATE owes a principal on top of memberCount:
  // militia.js's headcount test reads memberCount only, so a standing detail
  // never becomes a militia. A man who could be seen or heard arriving is not
  // made here: driveEscort brings him in on foot from out of sight (joinEscort).
  function spawnMembers(detail, A, x, z, spawnRng, cap) {
    if (!detail || !A || !A.root || x == null || z == null) return 0;
    const want = Math.min(wantCount(detail), cap != null ? detail.memberPedRefs.length + Math.max(0, cap | 0) : 1e9);
    let guard = 0, made = 0;
    while (detail.memberPedRefs.length < want && guard++ < HIRE_CAP + 8) {
      const i = detail.memberPedRefs.length, ang = (i / Math.max(1, want)) * Math.PI * 2;
      const px = x + Math.cos(ang) * 1.7, pz = z + Math.sin(ang) * 1.7;
      if (!offstage(px, pz, 0)) break;
      if (!makeGuard(detail, A, null, px, pz, 0, null, spawnRng)) break;
      made++;
    }
    return made;
  }
  function removePed(p) {
    if (!p || (p.dead && !p.collected)) return;   // a corpse belongs to the world
    if (CBZ.cityUnpostNpc) { CBZ.cityUnpostNpc(p); return; }         // the matching half of the shared post
    try {
      if (p.group && p.group.parent) p.group.parent.remove(p.group);
      if (CBZ.cityPeds) { const i = CBZ.cityPeds.indexOf(p); if (i >= 0) CBZ.cityPeds.splice(i, 1); }
    } catch (e) {}
  }
  /* NOBODY ON A DETAIL BLINKS OUT (owner 2026-10-14: "I don't like how
     people disappear. They need to walk out"). A man whose part on a detail
     is over (he quit, was pulled, the detail stood down or is re-kitted) is
     let go through the shared brain (CBZ.cityDismiss: post, pin, orders,
     title off; a street body again) and walks; systems/leave.js takes him off
     the world, and for a guard only once he is well away from you and has been
     out of your sight for a while (it used to be the instant you turned round,
     two metres off). On the Mansion's grounds he goes in to the guard room and
     off shift there. Without those layers: removed. */
  function leavePed(p, tag) {
    if (!p || p.dead || !p.pos || !CBZ.leave) { removePed(p); return; }
    stopTravel(p); release(p);
    p._protUnit = null; p._protInbound = null; p._protIndoor = null; p._protRole = null; p._protFar = false;
    if (p._secMan) { p._secMan.ped = null; p._secMan = null; }
    if (offToGuardRoom(p, tag)) return;
    let walked = false;
    if (CBZ.cityDismiss && CBZ.cityPeds && CBZ.cityPeds.indexOf(p) >= 0) {
      try { walked = !!CBZ.cityDismiss(p, { familiar: ["state", "detail"], line: null, nod: 0.4, job: null }); } catch (e) { walked = false; }
    }
    p._protOff = true;                                    // off shift, not a stranger with a gun: his own people know him until he is out of the world
    CBZ.leave.go(p, { tag: tag || "protection", remove: removePed, drive: !walked, away: LEAVE_AWAY, hidden: LEAVE_HIDDEN });
  }
  // now: the world is going (teardown); else every member walks out
  function despawnMembers(detail, now) {
    if (!detail) return;
    for (let i = 0; i < detail.memberPedRefs.length; i++) {
      if (now) removePed(detail.memberPedRefs[i]); else leavePed(detail.memberPedRefs[i], "protection:detail");
    }
    detail.memberPedRefs.length = 0;
  }
  // one member peels off permanently (quit/killed/reassigned) — shrinks the
  // target headcount too, so spawnMembers() doesn't immediately replace them.
  function dropMember(detail, ped) {
    const i = detail.memberPedRefs.indexOf(ped);
    if (i >= 0) detail.memberPedRefs.splice(i, 1);
    leavePed(ped, "protection:quit");
    detail.memberCount = Math.max(0, detail.memberCount - 1);
  }

  // escort formation for a PED principal (officials.js's officeholders): the
  // same detail brain the President's detail walks. A suborned member (see
  // suborn()) stands down for its 30 s window instead.
  const _escList = [];
  function driveEscort(detail, principal, dt, mode) {
    if (!detail || !principal || principal.dead) return;
    const B = DB(); if (!B) return;
    const peds = detail.memberPedRefs;
    _escList.length = 0;
    for (let i = 0; i < peds.length; i++) {
      const gd = peds[i]; if (!gd || gd.dead) continue;
      if ((gd._subornT || 0) > 0) { release(gd); gd.state = "idle"; gd.speed = 0; continue; }   // stepped aside
      _escList.push(gd);
    }
    joinEscort(detail, principal, dt);
    const ps = escortPosture(detail, principal);
    const env = envFor(ps, principal, detail.id);
    env.mode = mode || null;                     // a caller may force the slot table (door / crowd / open)
    const D = B.escort("det:" + detail.id, principal, _escList, dt, env);
    detail._F = D ? D.F : null;                  // the CBZ.moves formation frame the brain walks them by
  }
  // "posted" formation (Part IV base/outlet protection — the postings[] array
  // is already carried by the record so a future base-defense wave is a
  // formation branch, not a schema change): members hold the nearest free
  // posting point instead of following a moving principal.
  function driveEscortPosted(detail, dt) {
    const peds = detail.memberPedRefs, posts = detail.postings || [];
    if (!posts.length) return;
    for (let i = 0; i < peds.length; i++) {
      const gd = peds[i]; if (!gd || gd.dead) continue;
      if ((gd._subornT || 0) > 0) { release(gd); gd.state = "idle"; gd.speed = 0; continue; }
      const p = posts[i % posts.length];
      gd.state = "walk";
      order(gd, p.x, p.z, WALK_SPEED, null, false, 0, 0, 0.4);
    }
  }
  function driveDetail(detail, principal, dt, mode) {
    if (detail.formation === "posted") driveEscortPosted(detail, dt);
    else driveEscort(detail, principal, dt, mode);
  }

  // suborn/quit timers + the escort/posted branch, shared by every detail
  // regardless of who owns it (officials.js drives ITS OWN sid-details
  // inline; this per-frame sweep only needs to decrement suborn windows for
  // ALL of them, and separately drives the "player" details end to end).
  const MANSION_DETAIL = { id: "mansion", memberPedRefs: [] };
  function tickSubornPed(gd, dt) {
    if (!gd || (gd._subornT || 0) <= 0) return;
    gd._subornT -= dt;
    if (gd._subornT <= 0) { gd._subornT = 0; gd.surrender = false; gd.poseHandsUp = false; }
  }
  function tickSuborn(dt) {
    for (let i = 0; i < MS.units.length; i++) tickSubornPed(MS.units[i].ped, dt);
    const S = state();
    for (const id in S.details) {
      const det = S.details[id];
      for (let i = 0; i < det.memberPedRefs.length; i++) {
        const gd = det.memberPedRefs[i]; if (!gd) continue;
        if ((gd._subornT || 0) > 0) {
          gd._subornT -= dt;
          if (gd._subornT <= 0) { gd._subornT = 0; gd.surrender = false; gd.poseHandsUp = false; }
        }
      }
    }
  }

  // ============================================================
  //  HIRED SECURITY — the player buys the same machinery (own tick: spawn-
  //  gate, follow, drive). One singleton "player" detail; hire() grows it.
  // ============================================================
  function findPlayerDetail() {
    const S = state();
    for (const id in S.details) if (S.details[id].principal.kind === "player") return S.details[id];
    return null;
  }
  function hirePrice(tier) {
    const discount = CBZ.cityWealth?.tierPerk?.("bodyguardDisc") || 0;
    return Math.round(GEAR[tier].hireCost * (1 - discount));
  }
  // The firm's clerk sells the same licensed detail that works shifts
  // and draws payroll. A sheriff's office can use the same building kit.
  CBZ.cityCounterAsk?.(function (v, lot, kind, add) {
    if (kind !== "security" || CBZ.shopTrade?.(lot)?.desk || CBZ.net?.noSim?.()) return;
    const det = findPlayerDetail(), n = det?.memberCount || 0;
    if (n >= HIRE_CAP) return;
    const first = n ? det.gearTier : 0;
    add("hire-detail", "Hire guard", null).next = () => GEAR.slice(first).map((gear, i) => {
      const tier = first + i, price = hirePrice(tier);
      return { id: "detail-" + tier, label: gear.weapon + " $" + price, fn() {
        const daily = (n + 1) * gear.wage;
        say(v, "$" + price + " up front. $" + daily + " a day for " + (n ? "the whole team." : "one guard."));
        CBZ.interactions.then(v, [
          { id: "detail-accept", label: "Hire $" + price, fn() {
            const current = findPlayerDetail();
            if (v.dead || v.surrender || v.rage || v.vendor !== lot || lot.demolished ||
                CBZ.cityShopShut?.(lot) || CBZ.cityVendorRefuses?.(v) || (current?.memberCount || 0) !== n ||
                n && current.gearTier > tier || hirePrice(tier) !== price) return;
            hire(tier);
          } },
          { id: "detail-decline", label: "Decline" },
        ]);
      }};
    });
  });
  function hire(gearTier) {
    if (CBZ.net?.noSim?.()) return null;
    let det = findPlayerDetail();
    if (det && det.memberCount >= HIRE_CAP) {
      if (CBZ.city) CBZ.city.note("Security detail already at full strength (" + HIRE_CAP + ").", 2.2);
      return null;
    }
    const tier = clamp(gearTier | 0, 0, 2);
    const effTier = det?.memberCount ? Math.max(det.gearTier, tier) : tier;
    const gear = GEAR[effTier];
    const cost = hirePrice(effTier);
    if (!CBZ.city || !CBZ.city.canAfford(cost)) {
      if (CBZ.city) CBZ.city.note("Need $" + cost + " to hire security.", 2.2);
      return null;
    }
    CBZ.city.spend(cost);
    if (!det) {
      det = create({
        principal: { kind: "player", ref: null }, gearTier: tier, formation: "escort",
        fundingSource: "wallet", legalStatus: "licensed", wageRate: gear.wage, memberCount: 0,
      });
    }
    det.gearTier = effTier; det.wageRate = GEAR[effTier].wage;
    det.memberCount = Math.min(HIRE_CAP, det.memberCount + 1);
    // he sets out now (THE SHIFT, tickShift): by car, or on foot where no road
    // goes. Never "he was there already": that is for men you had before.
    svcOf(det).mustered = true;
    CBZ.city.note("Your guard is on the way.", 2.6);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return det;
  }

  // order 35.75 — right after officials.js's 35.73 (both peek at "who's
  // embodied right now" the same frame) and vips.js's 35.7: the suborn
  // windows. Who a hired detail is and how he gets to you is THE SHIFT
  // (tickShift), and the follow is the security tick (35.795,
  // driveDetailAroundPlayer): the same men, diamond, alert and shield as the
  // President's. city/boarding.js still seats these bodies in your car.
  CBZ.onUpdate(35.75, function (dt) { tickSuborn(dt); });

  /* NOBODY RUNS THROUGH A COLLEAGUE. In the page (2026-12-22): "vehicle on the
     access road", and two seconds later an agent lies on the floor of the
     President's own office, put there by nobody, with no attacker in the
     house. Nobody had shot him and nobody was after him: the alert sends all
     of them to his side at a run (5 to 6 m/s across a ten metre room), bodies
     are solid (systems/humancontact.js), and at that closing speed the man who
     is run into goes down and lies there. People who do this for a living look
     where they run. After the orders are out, every guard of ours who is told
     to run looks as far ahead as he needs to stop in: somebody there (a colleague, a guest,
     the Chief, the President himself) and he eases off to what a shoulder can
     take and goes round. Everybody near you, and every man of ours wherever he
     is (the gate is 130 m from the house, and two of its officers ran each
     other down there on their way out to a crowd): a few dozen pairs a frame. */
  const NEARBY = [], LOOK_NEAR = 45, BRAKE = 4;           // m/s2 his legs can take off a run
  let nearbyT = -1;
  function tickLookAhead() {
    const P = CBZ.player, L = CBZ.cityPeds;
    if (!P || !P.pos || !L) return;
    if (clock >= nearbyT) {
      nearbyT = clock + 0.25; NEARBY.length = 0;
      for (let i = 0; i < L.length; i++) {
        const p = L[i];
        if (!p || p.dead || p.inCar || p._npcAttached || !p.pos) continue;
        if (p._protRole || (Math.abs(p.pos.x - P.pos.x) < LOOK_NEAR && Math.abs(p.pos.z - P.pos.z) < LOOK_NEAR)) NEARBY.push(p);
      }
      const A = CBZ.city && CBZ.city.playerActor; if (A && A.pos && !P.driving) NEARBY.push(A);
    }
    for (let i = 0; i < NEARBY.length; i++) {
      const q = NEARBY[i];
      if (!q._protRole || q.dead) continue;
      /* AN ORDER GIVEN ONCE IS NOT OURS TO KEEP. Most orders are written new
         every frame, some (a man walking to a car's door) once: whatever was
         eased or turned here last frame is taken off again first. Without that
         the sidestep added up, frame on frame (page, 2026-12-22: two agents on
         the Mansion's drive at 180 m/s), and an eased pace stayed eased. */
      const o = q.moveOrder, m = q._la || (q._la = { o: null, s: 0, s0: 0, x: 0, z: 0, x0: 0, z0: 0, b: 0, b0: 0 });
      if (m.b && q.baseSpeed === m.b) q.baseSpeed = m.b0; m.b = 0;
      if (o && m.o === o) { if (o.speed === m.s) o.speed = m.s0; if (o.vffX === m.x) o.vffX = m.x0; if (o.vffZ === m.z) o.vffZ = m.z0; }
      m.o = null;
      const run = o ? o.speed : q.state === "walk" ? (q.baseSpeed || 2) * (q._boardRun ? 1.9 : 1) : 0;
      if (!(run >= 2.2)) continue;
      const tx = o ? o.x : (q.target ? q.target.x : q.pos.x), tz = o ? o.z : (q.target ? q.target.z : q.pos.z);
      let dx = tx - q.pos.x, dz = tz - q.pos.z; const d = Math.sqrt(dx * dx + dz * dz);
      if (d < 0.3) continue;
      dx /= d; dz /= d;
      // (on a routed run the goal is round the corner: ahead is where he is going now)
      if (!o && (q.speed || 0) > 0.8 && q.group) { dx = Math.sin(q.group.rotation.y); dz = Math.cos(q.group.rotation.y); }
      // (somebody who comes the other way at the same pace has to stop as well, and the gap closes twice as fast)
      const stop = 1.1 + run * run / (2 * BRAKE), reach = 1.1 + run * run / BRAKE;
      let cap = run, side = 0, near = reach;
      /* (WHOEVER WALKS WITHIN SIGHT STEERS HIMSELF: entities/moves.js, which came after this and keeps to the side it has
         chosen. The step aside given here was chosen again every frame, left or right by the sign of a millimetre, and an
         agent behind anybody at all swung thirty degrees each way five times a second; behind his own prisoner, whom he
         has by the arm, for as long as he walked him. Here it is only the pace that is eased, and out of sight both.) */
      const P2 = (q.pos.x - P.pos.x) * (q.pos.x - P.pos.x) + (q.pos.z - P.pos.z) * (q.pos.z - P.pos.z), steers = o && P2 < 900;
      const mark = q._order && q._order.kind !== "guard" && q._order.target;             // (whoever he has been sent for he runs down; he does not keep a step off his heels)
      for (let k = 0; k < NEARBY.length; k++) {
        const b = NEARBY[k];
        if (b === q || b.dead || b === q.rage || b === mark || (CBZ.moves && CBZ.moves.paired(q, b))) continue;
        const rx = b.pos.x - q.pos.x, rz = b.pos.z - q.pos.z;
        if (rx > reach || rx < -reach || rz > reach || rz < -reach) continue;
        const al = rx * dx + rz * dz;
        if (al < 0.05 || al > reach || (al > d + 1 && !(o && o.leg))) continue;                 // (beyond where he is going: he stops first)
        const lat = rx * dz - rz * dx;                              // + = he is on my right
        if (lat > 0.85 || lat < -0.85 || Math.abs((b.pos.y || 0) - (q.pos.y || 0)) > 1.3) continue;
        const h = b.group ? b.group.rotation.y : 0, his = (b.speed || 0) * (Math.sin(h) * dx + Math.cos(h) * dz);
        if (al > stop && his > -0.8) continue;
        // what he may still be doing here, to be down to a walk's shoulder at arm's length
        const v = Math.max(1.2, his + 0.9 + Math.sqrt(2 * BRAKE * Math.max(0, al - 1)));
        if (v < cap) cap = v;
        if (al < near) { near = al; side = lat >= 0 ? -1 : 1; }
      }
      if (cap >= run) continue;
      if (!o) { q._boardRun = false; if (cap < q.baseSpeed) { m.b0 = q.baseSpeed; q.baseSpeed = m.b = cap; } continue; }
      const w = steers ? 0 : 0.9 * (1 - near / reach);
      m.o = o; m.s0 = o.speed; m.x0 = o.vffX || 0; m.z0 = o.vffZ || 0;
      o.speed = m.s = cap; o.vffX = m.x = m.x0 + dz * side * w; o.vffZ = m.z = m.z0 - dx * side * w;
    }
  }
  // (after every file that gives a guard his orders this frame, before the mover reads them)
  CBZ.onUpdate(42.5, function () { const gm = CBZ.game; if (gm && gm.mode === "city") tickLookAhead(); });

  // ============================================================
  //  ATTEMPT ESCALATION — Secret Service grows after failed attempts (see
  //  header: no combat.js/peds.js hook, just an hp-delta watch officials.js
  //  feeds every presence tick with the live principal ped).
  // ============================================================
  function notePrincipalHp(detail, ped) {
    if (!detail || !ped) return;
    if (ped.dead) { detail._hpMemo = null; return; }        // death → officials.js's own succession path, not this
    if (detail._hpMemo == null) { detail._hpMemo = ped.hp; return; }
    if (ped.hp < detail._hpMemo - 0.25) {
      const sid = detail.principal.kind === "sid" ? detail.principal.ref : null;
      if (sid) {
        const S = state();
        S.attempts[sid] = (S.attempts[sid] || 0) + 1;
        if ((detail._escalated || 0) < 3) {
          detail._escalated = (detail._escalated || 0) + 1;
          detail.memberCount++;
          if (CBZ.cityFeed) CBZ.cityFeed("Detail reinforced after an attempt on " + (ped.name || "the officeholder"), "#ffd76a");
        }
      }
    }
    detail._hpMemo = ped.hp;
  }
  function attemptsOn(sid) { return (state().attempts[sid]) || 0; }

  // ============================================================
  //  LOYALTY + WAGES — daily sweep (polity.js's CBZ.onNewDay, same slot
  //  family officials.js's term/caretaker check uses).
  // ============================================================
  if (CBZ.onNewDay) {
    CBZ.onNewDay(function () {
      const S = state();
      for (const id in S.details) {
        const det = S.details[id];
        // GRUDGE ABANDONMENT — any member (any funding source) whose grudge
        // against the player has crossed 50 walks off post permanently.
        for (let i = det.memberPedRefs.length - 1; i >= 0; i--) {
          const gd = det.memberPedRefs[i]; if (!gd || gd.dead) continue;
          const rel = CBZ.cityRel ? CBZ.cityRel(gd) : null;
          if (rel && rel.grudge > 50) {
            const nm = CBZ.cityBadgeName && CBZ.cityBadgeName(gd) || gd.name || "a guard";
            dropMember(det, gd);
            if (CBZ.cityFeed) CBZ.cityFeed("" + nm + " walks off the detail, the grudge finally won.", "#ff9e6b");
          }
        }
        // WAGES — only wallet-funded (hired security) details drain g.cash.
        // Treasury (Secret Service) and gang (gangs.js's own treasury) are
        // out of scope for this player-facing drain.
        if (det.fundingSource !== "wallet" || det.memberCount <= 0) continue;
        const cost = Math.round(det.memberCount * det.wageRate);
        if (cost <= 0) continue;
        if (CBZ.city && CBZ.city.canAfford(cost)) {
          CBZ.city.spend(cost);
        } else if (det.memberPedRefs.length) {
          const q = det.memberPedRefs[0];
          const nm = (q && q.name) || "one of your guards";
          dropMember(det, q);
          if (CBZ.cityFeed) CBZ.cityFeed("Couldn't make payroll · " + nm + " walked off the job.", "#ff6a5e");
        } else {
          det.memberCount = 0;
        }
      }
    });
  }

  // ============================================================
  //  SUBORNING — console/API-level this wave (an interaction verb lands with
  //  a later interact.js pass); harness-tested. "if the player has
  //  fear+respect > 120 with a detail member... the member steps aside
  //  during your next attack window (30s), one-shot, costs cash scaled by
  //  loyalty."
  // ============================================================
  function detailContaining(ped) {
    const S = state();
    for (const id in S.details) if (S.details[id].memberPedRefs.indexOf(ped) >= 0) return S.details[id];
    return null;
  }
  function suborn(ped) {
    // the Mansion's gate officers and roof teams answer to the same price
    const det = detailContaining(ped) || (ped && ped._protUnit === "mansion" ? MANSION_DETAIL : null);
    if (!det) return { ok: false, reason: "not on a protection detail" };
    const rel = CBZ.cityRel ? CBZ.cityRel(ped) : null;
    if (!rel) return { ok: false, reason: "no relationship to read" };
    if ((rel.fear || 0) + (rel.respect || 0) <= 120) return { ok: false, reason: "not swayed, needs fear+respect > 120" };
    const cost = Math.round(SUBORN_BASE_COST * (1 + Math.max(0, rel.loyalty || 0) / 100));
    if (!CBZ.city || !CBZ.city.canAfford(cost)) return { ok: false, reason: "can't afford", cost };
    CBZ.city.spend(cost);
    ped._subornT = SUBORN_WINDOW;
    // MIGRATED to city/loyalty.js's CBZ.citySurrender. A BRIBED guard steps
    // aside — he keeps his sidearm and he is nobody's prisoner, so this is the
    // transient form. The original three-field write is the degrade fallback.
    if (CBZ.citySurrender) CBZ.citySurrender(ped, { hold: SUBORN_WINDOW, fear: 0, panic: false });
    else { ped.surrender = true; ped.poseHandsUp = true; ped.rage = null; }
    if (CBZ.cityFeed) CBZ.cityFeed("" + (CBZ.cityBadgeName && CBZ.cityBadgeName(ped) || ped.name || "A guard") + " steps aside for " + SUBORN_WINDOW + "s.", "#7ed957");
    return { ok: true, cost, seconds: SUBORN_WINDOW };
  }
  function subornPrice(ped) {
    const rel = CBZ.cityRel ? CBZ.cityRel(ped) : null;
    return Math.round(SUBORN_BASE_COST * (1 + Math.max(0, (rel && rel.loyalty) || 0) / 100));
  }
  /* THE GATE, FOR EVERYBODY WHO IS NOT THE PRESIDENT. A uniformed officer at
     the Mansion's gate is on post (`_iOnly`: no street verbs), and to a
     visitor his one open question is the envelope: Bribe, and he steps aside
     for SUBORN_WINDOW seconds (suborn() above, the same price and the same
     fear+respect bar as any detail man) or he says no to your face. The
     President's verbs on the same man are city/orders.js's (Follow / Stand
     down): he works for the President. */
  function wireGateVerbs() {
    const I = CBZ.interactions;
    if (!I || !I.register) return false;
    const presHolds = function () {
      const Pz = pres();
      try { return !!(Pz && typeof Pz.seat === "function" && Pz.seat()); } catch (e) { return false; }
    };
    I.register("ped", { id: "gate-bribe", prio: 30, campaignSafe: true, anyone: true,
      canShow: function (p) {
        if (!p || p.dead || p._protUnit !== "mansion" || p._protRole !== "gate" || (p._subornT || 0) > 0 || presHolds() || (CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(p))) return false;
        return !!(CBZ.city && CBZ.city.canAfford && CBZ.city.canAfford(subornPrice(p)));
      },
      label: function (p) { return "Bribe $" + subornPrice(p).toLocaleString(); },
      onSelect: function (p) {
        const r = suborn(p);
        say(p, r.ok ? "You have thirty seconds." : "Not for any money. Step back.", r.ok ? "#ffe0a8" : "#ff9aa2");
      } });
    return true;
  }
  if (!wireGateVerbs()) { const tw = setInterval(function () { if (wireGateVerbs()) clearInterval(tw); }, 250); }

  // ============================================================
  //  GANGS — read-only adapter, NOT a create()d record (see header: gangs.js
  //  is never refactored). Accepts a gang id (preferred) or a ped whose
  //  .gang field names one. Synthesizes a ProtectionDetail-shaped view for
  //  any future reader (P7 militia comparisons, P8 war math) that wants to
  //  treat "everything that guards anything" uniformly.
  // ============================================================
  function detailOf(ref) {
    const gangId = typeof ref === "string" ? ref : (ref && ref.gang);
    if (!gangId) return null;
    const gangs = CBZ.cityGangs || [];
    let gang = null;
    for (let i = 0; i < gangs.length; i++) if (gangs[i].id === gangId) { gang = gangs[i]; break; }
    if (!gang) return null;
    return {
      id: "gang:" + gang.id,
      // NOTE: gang bosses are NEVER minted registry sids (gangs.js spawns them
      // straight via cityMakePed with no cityPedStash call) — "boss" is an
      // adapter-only principal kind, deliberately outside the sid|player|piece
      // enum create() uses, because this view is never round-tripped through
      // create()/apply().
      principal: { kind: "boss", ref: gang.id },
      memberPedRefs: (gang.members || []).filter((m) => m && !m.dead),
      gearTier: null,      // gangs.js rolls per-member loadouts off GANG_TYPES weights, not a flat tier (see spawnGangMember)
      formation: "escort",
      postings: (gang.turf || []).map((l) => ({ x: l.cx, z: l.cz })),
      fundingSource: "gang",
      wageRate: null,
      legalStatus: "gang",
      _readOnly: true,
    };
  }

  // ============================================================
  //  THE PRESIDENT'S SECURITY — see "THE PRESIDENT'S SECURITY" in the header.
  //  Everything below runs in ONE tick (35.795, right after power.js's ring
  //  pass at 35.79, so a ring slot we move this frame is the one police.js's
  //  posted brain walks to next frame). Decisions (threat scans, the gate,
  //  the counter-snipers) run at ~4-5 Hz; only the walking runs per frame.
  // ============================================================
  // What the OFFICE grants: the whole detail, on day one. Nobody hires
  // agents (the job line in city/president_staff.js is gone); a fallen agent
  // is replaced by the Service itself, minutes later, walking in from out of
  // sight (THE SERVICE'S ROSTER below).
  // memberCount stays the "bigger detail" order's (statecraft guard deploy).
  const PRES_BASE = 6;
  const POSTS_NEAR = 180;
  const CALM_DECAY = 30;             // seconds of quiet before a posture stands down
  const SNIPER_RANGE = 250;
  const GUNFIRE_R = 60, DRAWN_R = 15;

  let clock = 0;                     // module seconds (sim time, from dt)

  function hyp(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  function playerActor() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player || null; }
  function isPlayerBody(a) { return !!a && (a === CBZ.player || a === playerActor() || a.isPlayer); }
  // True iff BOTH torso and head of a person at (x, y, z) are genuinely blocked
  // from the live camera by a solid wall/building collider (not thin poles/fences).
  let _occBaseY = 0;
  function _opaqueWallFilter(c) {
    if (!c || c._car || c.fence || c.bars || c.gate || c.glass || c.window || c.noOcclude || c.passable || c.trigger) return false;
    const m = c.ref && c.ref.material;
    if (m && (m.transparent || m.opacity < 0.99)) return false;
    const sx = (c.maxX || 0) - (c.minX || 0), sz = (c.maxZ || 0) - (c.minZ || 0);
    const thick = sx < sz ? sx : sz, wide = sx > sz ? sx : sz;
    // Require a genuine solid wall/building (never iron fence bars, bollards, railings, or lampposts)
    if (thick < 0.22 || wide < 2.0) return false;
    if (c.y1 != null && c.y1 < _occBaseY + 2.3) return false;
    return true;
  }
  const _occOpts = { any: true, noCam: true, filter: _opaqueWallFilter, minT: 0.05 };
  function wallOccluded(x, z, y) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam || !CBZ.rayColliders) return false;
    const base = y != null ? y : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
    _occBaseY = base;
    const heights = [0.95, 1.65];
    for (let i = 0; i < heights.length; i++) {
      const dx = x - cam.x, dy = (base + heights[i]) - cam.y, dz = z - cam.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 2.5) return false;
      const hit = CBZ.rayColliders(cam.x, cam.y, cam.z, dx, dy, dz, 0.95, null, _occOpts);
      if (!hit) return false;
    }
    return true;
  }
  function isBootCurtain() {
    if (CBZ.game && CBZ.game.state !== "playing") return true;
    // (the opening's own camera. This asked cityOriginIntroActive, which is true
    // for the WHOLE run of anybody who began with an opening, the President
    // too: a curtain that never went up, so for his entire term every rule
    // below answered "nobody is looking", and that is where his guards came
    // from: page, 2026-12-22, five shields made 18 m in front of him)
    if (CBZ.camIntroActive && CBZ.camIntroActive()) return true;
    return false;
  }
  /* ------------------------------------------------------------
     OFFSTAGE: MAY A GUARD COME INTO THE WORLD, OR GO OUT OF IT, HERE?
     The one question, for every man this file makes or takes away and for the
     motorcade's (motorcade.js unseen()). It used to be "is he off the screen
     this instant and 12-16 m away": you turned round and a man stood on grass
     that had been empty a second before, or the man beside you was gone.
       nobody within HEAR of you, seen or not;
       in the open only OPEN_OUT away and off your screen, or so far that he is
       a speck (farOut) wherever you look;
       indoors, behind walls: the guard room, a landing, a roof while you are
       under one;
       behind the curtain (before play starts) and on the frame the picture CUTS
       (you were carried off by a fade) anywhere, and in the second after it
       anywhere you are not looking: they were there before you.
     It is asked twice a second at most, and only when somebody has to come or
     go. isUnseenSpot below is the old, looser test: it is left for
     president_public.js's crowds.
     ------------------------------------------------------------ */
  const HEAR = 15, OPEN_OUT = 95, LEAVE_AWAY = 25, LEAVE_HIDDEN = 6;
  let cutT = 2, cutNow = false, _cx = null, _cy = 0, _cz = 0;
  function onCut() { return isBootCurtain() || cutNow || (cutT > 0 && cutT <= 1.2); }
  // a man on foot does not cover 25 m, or a storey, in one frame: he was moved
  // (a fade, a lift, a new day, a respawn). True on that very frame, before it is drawn.
  function watchCut(P, dt) {
    if (cutT > 0) cutT -= dt;
    const veh = !!(P.driving || P._vehicle || P._aircraft);
    cutNow = _cx == null || (!veh && (hyp(P.pos.x, P.pos.z, _cx, _cz) > 25 || (P.grounded !== false && Math.abs((P.pos.y || 0) - _cy) > 2.6)));
    if (cutNow) cutT = 1.4;                      // (0.2 s for the lens to follow him, then a second of "anywhere you are not looking")
    _cx = P.pos.x; _cy = P.pos.y || 0; _cz = P.pos.z;
    return cutNow;
  }
  function farOut() { const S = CBZ.sight ? CBZ.sight() : null, far = S && S.far ? S.far : 400; return Math.max(235, Math.min(290, far * 0.62)); }
  function eyeDist(x, z, y) {
    const P = CBZ.player && CBZ.player.pos, c = CBZ.camera && CBZ.camera.position;
    const a = P ? Math.hypot(x - P.x, z - P.z, (y || 0) - (P.y || 0)) : 1e9, b = c ? Math.hypot(x - c.x, z - c.z, (y || 0) + 1 - c.y) : 1e9;
    return a < b ? a : b;
  }
  function _roomFilter(c) {
    if (!c || c._car || c.fence || c.bars || c.gate || c.glass || c.window || c.noOcclude || c.passable || c.trigger) return false;
    const m = c.ref && c.ref.material;
    return !(m && (m.transparent || m.opacity < 0.99));
  }
  const _roomOpts = { any: true, noCam: true, filter: _roomFilter, minT: 0 };
  const HID = [[0, 1.64], [0, 0.5], [0.36, 1.15], [-0.36, 1.15]];
  // every part of a standing man cut off from the lens by something solid
  function hiddenBehind(x, z, y, indoors) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam || !CBZ.rayColliders) return false;
    const ax = x - cam.x, az = z - cam.z, L = Math.hypot(ax, az) || 1;
    _occBaseY = y;
    for (let i = 0; i < HID.length; i++) {
      const o = HID[i][0], dx = ax - az / L * o, dz = az + ax / L * o, dy = y + HID[i][1] - cam.y;
      if (!CBZ.rayColliders(cam.x, cam.y, cam.z, dx, dy, dz, 0.97, null, indoors ? _roomOpts : _occOpts)) return false;
    }
    return true;
  }
  function offScreen(x, z, y) {
    if (CBZ.camera && CBZ.camera.updateMatrixWorld) CBZ.camera.updateMatrixWorld();
    if (CBZ.npcTransitionSafe) { try { return !!CBZ.npcTransitionSafe(x, z, { minDistance: 0, maxDistance: 1e6, y: y + 1.05 }); } catch (e) {} }
    return !(CBZ.sightCanSee && CBZ.sightCanSee(x, y + 1.05, z, 1.2));
  }
  function offstage(x, z, y, indoors) {
    y = y || 0;
    if (isBootCurtain()) return true;
    const d = eyeDist(x, z, y);
    if (cutNow) return !CBZ.player || hyp(x, z, CBZ.player.pos.x, CBZ.player.pos.z) > 2;
    if (onCut()) return d > 2.4 && (offScreen(x, z, y) || hiddenBehind(x, z, y, indoors));
    if (d >= farOut()) return true;
    if (d < HEAR) return false;
    if (indoors) return hiddenBehind(x, z, y, true);
    if (d >= OPEN_OUT && offScreen(x, z, y)) return true;
    return d >= 70 && hiddenBehind(x, z, y, false);
  }

  /* THE GUARD ROOM: the Mansion's service hall, at the back of the house
     behind the State Dining Room. The standby shift waits there, reliefs and
     the reserve for a lockdown or a crowd walk out of it, and a man off duty
     goes in and is off shift. Nobody comes or goes while you are in it, near
     it, or have looked into it in the last few seconds. */
  const ROOM = { sec: null, spots: [], again: 0, seenT: -99, outT: -99, chkT: 0, next: 0 };
  function guardRoom() {
    const sec = MS.sec, O = CBZ.presidentOffice;
    if (!sec || !sec.footprints || !O || !O.houseRoute) return null;
    if (ROOM.sec === sec && ROOM.spots.length) return ROOM;
    if (clock < ROOM.again) return null;
    ROOM.again = clock + 4; ROOM.sec = sec; ROOM.spots = [];
    let F = null; for (let i = 0; i < sec.footprints.length; i++) if (sec.footprints[i].name === "mansion") F = sec.footprints[i];
    const out = stepOf("mansion"), y = MS.site.layout && MS.site.layout.floorTops ? MS.site.layout.floorTops[0] : 0.14;
    if (!F || !out) return null;
    const L = O.colsNear ? O.colsNear(F.minX, F.minX + 12, F.minZ, F.minZ + 22) : null;
    for (let z = F.minZ + 2; z < F.minZ + 14 && ROOM.spots.length < 4; z += 1.1) for (let x = F.minX + 3.6; x < F.minX + 8.6 && ROOM.spots.length < 4; x += 0.9) {
      if (!standable(x, z, y, L) || ROOM.spots.some(function (s) { return hyp(s.x, s.z, x, z) < 1.4; })) continue;
      if (!ROOM.spots.length) { let r = null; try { r = O.houseRoute({ x: x, y: y, z: z }, out); } catch (e) { r = null; } if (!r) continue; }
      ROOM.spots.push({ x: x, z: z, y: y, face: 0 });
    }
    return ROOM.spots.length ? ROOM : null;
  }
  // 2 Hz while you are about the house: have you just looked in there?
  function watchRoom(P) {
    if (!ROOM.spots.length || !MS.sec || !houseAt(P.pos.x, P.pos.z)) return;
    const s = ROOM.spots[0];
    if (eyeDist(s.x, s.z, s.y) < 40 && !hiddenBehind(s.x, s.z, s.y, true)) ROOM.seenT = clock;
  }
  // the spot the next man out sets off from; null: not now
  function roomSpot() {
    const R = guardRoom();
    if (!R || clock - R.outT < 1.2 || clock - R.seenT < 8) return null;
    for (let k = 0; k < R.spots.length; k++) {
      const s = R.spots[(R.next + k) % R.spots.length];
      if (taken(s.x, s.z) || !offstage(s.x, s.z, s.y, true)) continue;
      R.next = (R.next + k + 1) % R.spots.length; R.outT = clock;
      return s;
    }
    return null;
  }
  // off duty on the Mansion's grounds: in to the guard room, and off shift there
  const OFF = [];
  /* THE MEN ON THE STRIP ARE ON THE GROUNDS TOO. They stand five metres in front of
     the wall, and four was the reach of this question: four of the six for a crowd
     were sent home like somebody off the street, which takes the state's badge off
     a man and leaves him his SMG, and when the first of them walked in through the
     arch with it her own colleagues opened fire on her, the roof too (page,
     2026-12-22: sixteen shots at one of the gate's officers, nobody else there). */
  const STRIP = 16;
  function offToGuardRoom(q, tag) {
    if (!q || !onEstate(q.pos.x, q.pos.z, STRIP) || (q.pos.y || 0) > 11 || !guardRoom()) return false;
    q.controlled = true; q._navOk = true; q._protOff = true; q.staffPost = null; q.rage = null;
    OFF.push({ q: q, tag: tag, t: 0, k: OFF.length });
    return true;
  }
  function tickOff(dt) {
    for (let i = OFF.length - 1; i >= 0; i--) {
      const o = OFF[i], q = o.q;
      o.t += dt;
      if (!q || q.dead || (CBZ.cityPeds && CBZ.cityPeds.indexOf(q) < 0 && !q._dormant) || q._order || (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(q))) { if (q) { stopTravel(q); q._protOff = false; } OFF.splice(i, 1); continue; }
      const R = guardRoom(), s = R && R.spots[o.k % R.spots.length];
      if (!s || o.t > 150) { stopTravel(q); release(q); q._protOff = false; OFF.splice(i, 1); CBZ.leave.go(q, { tag: o.tag || "protection", remove: removePed, away: LEAVE_AWAY, hidden: LEAVE_HIDDEN }); continue; }
      if (travel(q, s.x, s.z, s.y, false, dt, null) < 1.6 && clock - R.seenT > 4 && offstage(q.pos.x, q.pos.z, q.pos.y || 0, true)) { stopTravel(q); OFF.splice(i, 1); removePed(q); }
    }
  }
  function lcg(seed) { let x = (seed | 0) & 0x7fffffff || 1; return function () { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }
  function strHash(t) { let h = 7; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) & 0x7fffffff; return h; }

  // Strict camera-aware unseen test. Never allows spawning/teleporting inside
  // the player's camera view at ANY renderable distance (controlled security
  // agents have renderImportant=true and draw well past 100 m).
  function isUnseenSpot(x, z, y, opts) {
    if (isBootCurtain()) return true;
    opts = opts || {};
    const minD = opts.minD != null ? opts.minD : 14;
    const fy = y != null ? y : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
    if (CBZ.camera && CBZ.camera.updateMatrixWorld) CBZ.camera.updateMatrixWorld();
    if (CBZ.npcTransitionSafe) {
      try {
        if (CBZ.npcTransitionSafe(x, z, { minDistance: minD, maxDistance: 1e6, margin: 0.30, y: fy + 1.05 })) return true;
      } catch (e) {}
    } else if (CBZ.sightCanSee) {
      if (!CBZ.sightCanSee(x, fy + 1.05, z, 1.2)) {
        const P = CBZ.player && CBZ.player.pos;
        if (!P || hyp(x, z, P.x, P.z) >= minD) return true;
      }
    }
    if (opts.allowOccluded !== false && wallOccluded(x, z, fy)) {
      const P = CBZ.player && CBZ.player.pos;
      const occMin = opts.occMinD != null ? opts.occMinD : 4.5;
      if (!P || hyp(x, z, P.x, P.z) >= occMin) return true;
    }
    return false;
  }
  const _colProbe = { x: 0, y: 0, z: 0 };
  function walkableSpot(x, z, y) {
    if (!isFinite(x) || !isFinite(z)) return false;
    if (CBZ.cityNavWaterAt) { try { if (CBZ.cityNavWaterAt(x, z)) return false; } catch (e) {} }
    if (CBZ.collide) {
      const fy = y != null ? y : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
      _colProbe.x = x; _colProbe.y = fy; _colProbe.z = z;
      CBZ.collide(_colProbe, 0.45, fy + 0.42, fy + 1.7);
      if (Math.abs(_colProbe.x - x) + Math.abs(_colProbe.z - z) > 0.15) return false;
    }
    return true;
  }
  function say(ped, text, col) {
    if (!ped || ped.dead || !CBZ.citySay) return;
    try { CBZ.citySay(ped, text, col || "#dfe8f5", 2.6); } catch (e) {}
  }
  function pres() { return CBZ.presidency || null; }
  function presCurrent() {
    const Pz = pres();
    if (!Pz || typeof Pz.current !== "function") return null;
    try { return Pz.current(); } catch (e) { return null; }
  }
  function emitPres(evt, payload) {
    const Pz = pres();
    if (Pz && typeof Pz.emit === "function") { try { Pz.emit(evt, payload); } catch (e) {} }
  }
  function lockActive() {
    const Pz = pres();
    if (!Pz || typeof Pz.lockdown !== "function") return false;
    try { const L = Pz.lockdown(); return !!(L && L.active); } catch (e) { return false; }
  }
  function mansionSite() {
    const Pz = pres();
    if (Pz && typeof Pz.site === "function") { try { const s = Pz.site(); if (s) return s; } catch (e) {} }
    const L = CBZ.govComplexes;
    if (Array.isArray(L)) for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion" && L[i].rect) return L[i];
    return null;
  }
  // read now and then, not per frame (the export copies every room of the
  // estate): every half second until the office is there, then every five
  let _officeRoom = null, _officeAt = -99;
  function officeRoom() { return _officeRoom; }
  function readOfficeRoom() {
    if (!CBZ.presidentInteriorRooms) return null;
    let rooms = null;
    try { rooms = CBZ.presidentInteriorRooms(); } catch (e) { rooms = null; }
    if (!rooms) return null;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].key === "ovaloffice") return rooms[i];
    return null;
  }
  function motorcadeLive() {
    const M = CBZ.motorcade;
    if (!M || typeof M.active !== "function") return null;
    try { return M.active() || null; } catch (e) { return null; }
  }
  function publicNow() {
    const PP = CBZ.presidentPublic;
    if (!PP || typeof PP.now !== "function") return null;
    try { return PP.now() || null; } catch (e) { return null; }
  }
  // the detail's own rifles never count as a threat to the man they guard
  // (the state's other bodies too: the motorcade's agents, the soldiers and
  // police standing for him at a public event, a Bureau raid, his staff. A
  // motorcade agent was missing, so the detail's awareness meter filled on
  // his rifle and the posture went to alert, "drawn weapon", on a colleague)
  /* WHOEVER GOES FOR THE PRESIDENT IS NOBODY'S COLLEAGUE, whatever he wears. An agent, an officer or a soldier who had him
     in his sights was still "one of ours" here: no alarm, nobody stepped in, and the detail watched him do it (2026-12-27). */
  function goesForHim(p) {
    if (!p.rage || !isPlayerBody(p.rage)) return false;
    const c = presCurrent(); return !!(c && c.kind === "player") && !(CBZ.ownHouse && CBZ.ownHouse(p, p.rage));
  }
  function friendly(p) {
    if (!p) return true;
    if (goesForHim(p)) return false;
    if (p._coup || p._turned || p._presStorm) return false;      // a minister in an announced coup, a man who turned on him, is not his
    // (a visitor he sent for, from the road to the road: president_office.js badge)
    return !!(p._presGuest || p._protUnit || p._protOff || p._powerOf || p._vipGuard || p.kind === "cop" || p.isFamily ||
      p.organization === "military" || p.organization === "state" || p._venueStaff || p.companion ||
      p._occupySrc === "motorcade" || p._presPublic || p._presRaid || p.swat || p._stateStaff || p._presStaff || p._presOfficer);
  }
  /* IS HE ONE OF THE PLAYER'S OWN: for a President everybody of the state who is on
     duty round him (his agents, his staff, the officers and soldiers, his guest at
     the desk); for anybody else the guards he pays. */
  function his(p) {
    if (!p || p.dead || isPlayerBody(p)) return false;
    const c = presCurrent();
    if (c && c.kind === "player") return friendly(p);
    for (let i = 0; i < HIREDS.length; i++) if (HIREDS[i].memberPedRefs.indexOf(p) >= 0) return true;
    return false;
  }
  function playerLongGunOut() {
    if (!(CBZ.cityHasGun && CBZ.cityHasGun())) return false;
    const w = CBZ.currentGun ? CBZ.currentGun() : (CBZ.equippedWeapon ? CBZ.equippedWeapon() : null);
    if (!w) return false;
    return w.slot === "rifle" || w.slot === "long" || w.id === "lmg";
  }
  function playerCarries() {
    // a magnetometer finds metal: any weapon in the inventory trips it
    const inv = CBZ.weaponInventory;
    return !!(inv && inv.length);
  }
  function playerAimsAt(body) {
    if (!body || !CBZ.isADS?.() || typeof CBZ.aimedActor !== "function") return false;
    let a = null;
    try { a = CBZ.aimedActor(300); } catch (e) { a = null; }
    return !!(a && a.actor === body);
  }

  // ------------------------------------------------------------
  //  THE FORMATION AND EVERY DETAIL DECISION live in city/brain_protection.js
  //  (CBZ.detailBrain): roles, stable slot assignment, smoothed offsets, speed
  //  matching, arrive-and-hold, bounded turns, sector scans and the panic
  //  protocol. This file decides WHO is on the detail and WHAT the posture
  //  is; the brain decides where each body stands and looks. formationSlot is
  //  kept as the old public shape (a thin alias).
  // ------------------------------------------------------------
  function DB() { return CBZ.detailBrain || null; }
  function formationSlot(i, n, mode, out) { const B = DB(); return B ? B.formationSlot(i, n, mode, out) : (out || { f: 0, s: 0, face: 0 }); }

  // ------------------------------------------------------------
  //  LOCOMOTION for the few bodies this file still walks itself (a gate
  //  officer back to his post, a door post, the NPC President running
  //  inside): the peds.js mover (target + state; `_boardRun` is its run
  //  multiplier). Hysteresis: walk past 0.9 m, stop inside 0.6 m. The old
  //  second direct position step past 3.5 m is gone (it made bodies skate).
  // ------------------------------------------------------------
  function setTarget(ped, x, z) { if (ped.target && ped.target.set) ped.target.set(x, 0, z); }
  function goTo(ped, x, z, run, dt, face, confront, faceAt) {
    ped.state = confront ? "confront" : "walk";
    const dx = x - ped.pos.x, dz = z - ped.pos.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > 8 && !faceAt) {
      // a real walk (to a door, across the grounds): hand it to the routed
      // mover (target + pedNav round the walls); the order takes over for the
      // last few metres, where the arrival and the held facing matter
      release(ped);
      setTarget(ped, x, z);
      ped.path = null; ped.pause = 0; ped.finalGoal = null; ped._boardRun = !!run;
      return d;
    }
    if (faceAt) return order(ped, x, z, run ? RUN_SPEED : WALK_SPEED, yawTo(ped, faceAt.pos.x, faceAt.pos.z), true, 0, 0, 0.3);
    return order(ped, x, z, run ? RUN_SPEED : WALK_SPEED, arrived(ped) ? face : null, false, 0, 0, 0.3);
  }
  // (only ever on a cut: driveDetailAroundPlayer)
  function teleport(ped, x, z, y) {
    ped.pos.x = x; ped.pos.z = z; ped.path = null; ped._boardRun = false;
    setTarget(ped, x, z);
    if (CBZ.cityFloorPed) { try { CBZ.cityFloorPed(ped, y || 0); } catch (e) {} }
    else ped.pos.y = y || 0;
    if (CBZ.moves) CBZ.moves.reset(CBZ.moves.motor(ped), ped.pos);   // a teleport is not a stride
  }
  /* A SHOVE IS ANSWERED WITH A SHOVE. While a crowd without guns pushes at the
     racks, the officers on that strip have it in their faces: hands on them,
     fists, bottles. The street brain answers any blow with what it carries, and
     a man on this gate carries an SMG: the first shove would have been a
     massacre nobody ordered. They push back with their hands. A gun in the
     crowd, the gate lost, or his order (city/orders.js, the captain's "Open
     fire") is another matter. */
  /* WHO IS SHOT AT when a crowd is through the gate. Not the thousands on the
     lawn, and not a man at the door with nothing in his hands: the officers
     fall back in front of the doors and hold them with their hands. Somebody
     who has a gun is; somebody who is inside the house is; and a man who is
     being beaten to death by four of them does not go on using his hands. */
  function broken(p) { return !!(p && p._stormer && (p.armed || p._stormIn)); }
  function handsOnly(q) {
    const t = q.rage;
    if (q._ho) return;                                                // (somebody is beating the man he guards: city/handsoff.js)
    if (!t || !t._mob || t.armed || broken(t) || q._order || (t._stormer && q.hp < (q.maxHp || 100) * 0.4)) return;
    q.rage = null; if (q.mem === t) q.mem = null;
    if (q.state === "fight" || q.state === "confront") q.state = "walk";
    if (t.dead || (q._shoveT || 0) > clock || hyp(t.pos.x, t.pos.z, q.pos.x, q.pos.z) > 1.9) return;
    q._shoveT = clock + 1.6 + rng() * 2;
    if (CBZ.verbs && CBZ.verbs.strike) { try { CBZ.verbs.strike(q, t, { kind: "shove" }); } catch (e) {} }
  }
  /* ONE OF THEIR OWN IS NEVER THE TARGET. In the page (2026-12-22): gunmen at
     the gate, and then four officers shot down by each other. A stray round
     (city/peds.js crossfire) that catches a colleague does two things there:
     the man hit takes his colleague for his attacker (struck: rage, mem), and
     the shooter is booked for an assault (cityNpcOffense: npcWanted 1), which
     makes him the "intruder" every other officer's post brain is looking for
     (security.js citySecurityIntruder), and each of their rounds can catch the
     next man. So before any brain of theirs is asked: whoever they hold against
     each other is forgotten, and a man of the state shooting on duty is not a
     wanted man. (A plotter, or one who turned on you, is no friend: friendly().) */
  function keepFaith(q, state) {
    if (state) handsOnly(q);
    const him = CBZ.ownHouse && !q._order && (isPlayerBody(q.rage) || isPlayerBody(q.mem)) && !!CBZ.ownHouse(q, playerActor());      // (the man he guards: city/ownblow.js)
    if (him) { if (isPlayerBody(q.mem)) q.mem = null; if (q._post && isPlayerBody(q._post.seen)) q._post.seen = null; }
    if (q.rage && !q._order && (friendly(q.rage) || him && isPlayerBody(q.rage))) { q.rage = null; if (q.state === "fight" || q.state === "confront") q.state = "walk"; }
    if (q.mem && friendly(q.mem)) q.mem = null;
    if (q._post && q._post.seen && friendly(q._post.seen)) q._post.seen = null;
    if (state && (q.npcWanted || q.npcHeat)) { q.npcWanted = 0; q.npcHeat = 0; }
  }
  /* HANDS, WHEN HE IS ON TOP OF HIM. A man with nothing in his hands is not shot; and one who has got to the man they
     guard cannot be: he stands in the way of every gun they have, and they stood there with them drawn (2026-12-27: ten
     seconds at arm's length from the President, six agents, not a round and not a hand). The two nearest take him to the
     ground and put the cuffs on him: city/custody.js. True: it is being done, or is done. */
  function seize(key, t, ward) {
    const K = CBZ.custody; if (!K || !K.take || !t || t.dead || t.isPlayer || !t.pos || !ward || !ward.pos || t.animal || t.inCar) return false;
    if (t.restraint || K.jobOf(t)) return true;
    const d = hyp(t.pos.x, t.pos.z, ward.pos.x, ward.pos.z), melee = !firearm(t);
    if (t._mob || t._stormer || d > (melee ? 22 : 5) || Math.abs((t.pos.y || 0) - (ward.pos.y || 0)) > 2.5) return false;
    const L = [], peds = CBZ.cityPeds || []; let busy = 0;
    for (let i = 0; i < peds.length; i++) {
      const q = peds[i]; if (!q || q._detailBrain !== key || q === t || q.dead || !q.pos) continue; if (q._custodyJob) { busy++; continue; }
      if (q._order || q.ko > 0 || q.restraint || q.inCar || q._cbzSeat || q._carries || (q._subornT || 0) > 0 || hyp(q.pos.x, q.pos.z, t.pos.x, t.pos.z) > 26) continue; L.push(q);
    }
    if (!L.length || busy >= 4) return false;      // (somebody stays with him)
    L.sort(function (a, b) { return hyp(a.pos.x, a.pos.z, t.pos.x, t.pos.z) - hyp(b.pos.x, b.pos.z, t.pos.x, t.pos.z); });
    for (let i = 0; i < L.length; i++) if (L[i].rage === t) disengage(L[i]);
    const two = L.slice(0, L.length > 1 ? 2 : 1); for (const q of two) { stopTravel(q); release(q); if (q._protIndoor || q.staffPost) unpostIndoor(q); }
    let j = null; try { j = K.take(t, { by: key === "player:pres" ? "ss" : "police", verb: "arrest", officers: two, resist: "fight",
      known: function (m) { return !!ward.pos && hyp(m.pos.x, m.pos.z, ward.pos.x, ward.pos.z) < 14; }, walk: function (q, x, z, dt) { return throughHouse(q, x, z, dt, ward); } }); } catch (e) { j = null; }
    if (!j) return false;
    j.ordered = true; j.resist = "fight"; j.phase = "subdue"; j.pt = 0;      // (no "hands up" first: he is at him already)
    if (t.rage && isPlayerBody(t.rage)) t.rage = two[0];
    say(two[0], pickLine(["Get off him!", "I've got him!", "Down! Get down!"], two[0])); return true;
  }
  // a wall between them, or a floor: by the doors and the stairs, like the detail itself; true while he is on that way
  function throughHouse(q, x, z, dt, ward) {
    if (!houseAt(q.pos.x, q.pos.z) && !houseAt(x, z)) return false;
    if ((q._thruT || 0) < clock) { q._thruT = clock + 0.3; q._thru = hyp(q.pos.x, q.pos.z, x, z) > 4 || !CBZ.wallBetween || !!CBZ.wallBetween(q.pos.x, q.pos.z, x, z, (q.pos.y || 0) + 1); }      // (a look through a door is not yet a way to him)
    if (!q._thru) { stopTravel(q); return false; }
    // to the man they guard: that way is known and he stands still. The other one does not, and a way to where he was a
    // moment ago was asked for again before anybody had walked it
    const w = ward.pos, at = hyp(w.x, w.z, x, z) < 6; if (at && hyp(q.pos.x, q.pos.z, w.x, w.z) < 1.4) return false;
    travel(q, at ? w.x : x, at ? w.z : z, w.y || 0, true, dt, null); return true;
  }
  // SENT SOMEWHERE and on his way there at a run, by the doors and the stairs (null: that is over)
  const _errTo = { pos: { x: 0, y: 0, z: 0 } };
  function errand(q, x, y, z, dt) {
    if (x == null) { stopTravel(q); release(q); return; }
    if (q._protIndoor || q.staffPost) unpostIndoor(q); q._protInbound = null; q._protFar = false;
    _errTo.pos.x = x; _errTo.pos.y = y || 0; _errTo.pos.z = z; if (q.state !== "walk") q.state = "walk";
    if (!throughHouse(q, x, z, dt || 0.03, _errTo)) order(q, x, z, 5.2, null, false, 0, 0, 0.3);
  }
  function pickLine(L, q) { return L[Math.floor(((q.pos.x * 7.3 + q.pos.z * 3.1) % 1 + 1) % 1 * L.length)]; }
  function engage(ped, t) {
    if (!t || t.dead || friendly(t) || t.restraint || t._custody) return;
    if (t._stormer && !broken(t) && !(ped && ped._order)) return;      // (hands: he meets the one who comes at him)
    if (ped && ped._carries) return;  // the football aide does not fight (city/football.js)
    release(ped);                     // the fight brain (peds.js + combat_iq) moves him now
    ped.rage = t; ped.state = "fight"; ped.path = null; ped.pause = 0; ped._boardRun = false;
    ped.fear = 0; ped.alarmed = Math.max(ped.alarmed || 0, 8);
    // (a man has another magazine on his belt; a house full of people is not over by then, and when it is gone it is gone)
    if (ped.armed && ped.ammo != null && ped.ammo < 8 && !MS.overrun) ped.ammo = 60;
  }
  function disengage(ped) { if (ped.rage) { ped.rage = null; if (ped.state === "fight") ped.state = "walk"; } }

  // ------------------------------------------------------------
  //  NOISE — what the detail HEARS. Every alarm in the game funnels through
  //  CBZ.cityAlarm (peds.js; a player's shot, a body hit, a body dropping)
  //  and every blast through CBZ.cityExplosion. Both are wrapped once, the
  //  way wildlife.js and fortresponse.js wrap them (markers carried
  //  forward), into a fixed ring of recent events. No allocation per event.
  // ------------------------------------------------------------
  const NOISE = [];
  for (let i = 0; i < 16; i++) NOISE.push({ x: 0, z: 0, t: -99, off: null, loud: 0, blast: false });
  let noiseHead = 0;
  function noteNoise(x, z, off, loud, blast) {
    const n = NOISE[noiseHead]; noiseHead = (noiseHead + 1) % NOISE.length;
    n.x = +x || 0; n.z = +z || 0; n.t = clock; n.off = off || null; n.loud = loud || 0; n.blast = !!blast;
  }
  let wrappedAlarm = false, wrappedBoom = false;
  function installEars() {
    if (!wrappedAlarm && typeof CBZ.cityAlarm === "function") {
      const prev = CBZ.cityAlarm;
      if (!prev._protWrapped) {
        const w = function (x, z, radius, intensity, offender) {
          try { noteNoise(x, z, offender, intensity || 1, false); } catch (e) {}
          return prev.apply(this, arguments);
        };
        for (const k in prev) w[k] = prev[k];
        w._protWrapped = true;
        CBZ.cityAlarm = w;
      }
      wrappedAlarm = true;
    }
    if (!wrappedBoom && typeof CBZ.cityExplosion === "function") {
      const prevB = CBZ.cityExplosion;
      if (!prevB._protWrapped) {
        const wb = function (x, z, opts) {
          try { noteNoise(x, z, null, 3, true); } catch (e) {}
          return prevB.apply(this, arguments);
        };
        for (const k in prevB) wb[k] = prevB[k];
        wb._protWrapped = true;
        CBZ.cityExplosion = wb;
      }
      wrappedBoom = true;
    }
  }

  // ------------------------------------------------------------
  //  POSTURE — one record per protected principal. The President has one;
  //  the player's hired detail has one. normal -> alert -> evac.
  // ------------------------------------------------------------
  const RANK = { normal: 0, alert: 1, evac: 2 };
  const LEVEL = ["normal", "alert", "evac"];
  function newPosture(key) {
    return { key: key, posture: "normal", calmT: 0, reason: null, at: { x: 0, z: 0 }, threat: null, hostile: false,
      lineT: 0, hpMemo: null, pend: 0, pendReason: null, pendAt: { x: 0, z: 0 }, pendThreat: null, pendHostile: false, since: 0 };
  }
  const PRES = newPosture("president");
  const HIRED = newPosture("player");
  // (a gun in his hand: a club or a knife is not one)
  function firearm(t) { return isPlayerBody(t) ? !!(CBZ.cityHasGun && CBZ.cityHasGun()) : !!t.armed && !(CBZ.weaponById && t.weapon && (CBZ.weaponById(t.weapon) || {}).melee); }
  // A GUN, FIRED OR HELD AT HIM, JUST NOW: only that puts a man on the ground (envFor). A posture outlasts its reason by half a
  // minute, and he was held down in an empty road long after the last man with his fists had run.
  const HOT = /^(gunfire|weapon aimed|armed attacker|assassination)$|shot|explos|bomb|sniper|fired/i, HOT_T = 6;
  const hot = function (ps) { return !!ps && clock - (ps.hotT || -99) < HOT_T; };
  // a floor between them: he is in the house and so is the other one, but not in the same storey of it
  function floorsApart(a, b) { return !!(a && b && a.pos && b.pos) && Math.abs((a.pos.y || 0) - (b.pos.y || 0)) > 2.5 && houseAt(a.pos.x, a.pos.z) && houseAt(b.pos.x, b.pos.z); }
  /* WHOM THEY ARE THERE TO STOP. Whoever came last in the list was "the threat": two agents pointed their guns through two floors at a
     man in the hall for two minutes, and a third one with a gun stood twelve metres from the President and shot him, and nobody
     looked. Nearest to him, on his floor, going for him, and with a gun in his hand: that one first. (Small is urgent.) */
  function urgency(ps, t, hostile) {
    const b = ps.body; if (!b || !b.pos || !t.pos) return hostile ? 0 : 100;
    return hyp(t.pos.x, t.pos.z, b.pos.x, b.pos.z) + (hostile ? 0 : 100) + (floorsApart(b, t) ? 60 : 0) - (t.rage === b || (isPlayerBody(b) && isPlayerBody(t.rage)) ? 14 : 0) - (firearm(t) ? 10 : 0) - (t === ps.threat ? 3 : 0);
  }
  function raise(ps, level, reason, x, z, threat, hostile) {
    if (HOT.test(reason || "") && !(reason === "armed attacker" && threat && !firearm(threat))) ps.hotT = clock;
    if (level > ps.pend) { ps.pend = level; ps.pendReason = reason; ps.pendAt.x = x; ps.pendAt.z = z; }
    if (threat && !threat.dead) { const u = urgency(ps, threat, hostile); if (!ps.pendThreat || u < ps.pendU) { ps.pendThreat = threat; ps.pendU = u; } }
    if (hostile) ps.pendHostile = true;
  }
  // fold what the scan found into the posture; returns true on a change
  function settle(ps, dtScan, floorLevel) {
    const cur = RANK[ps.posture];
    let changed = false;
    if (ps.pend > 0) {
      ps.calmT = 0;
      if (ps.pendThreat && !ps.pendThreat.dead && ps.pendThreat !== ps.threat) {
        ps.threat = ps.pendThreat; ps.hostile = ps.pendHostile;
      } else if (ps.pendHostile) ps.hostile = true;
      if (!ps.threat || ps.threat.dead) ps.hostile = false;
      // The same person can still be carrying the rifle after lowering it.
      // A fresh observation must not renew an old attack forever.
      else if (ps === PRES && !ps.pendHostile && isPlayerBody(ps.threat) && !gunsFree(ps.threat)) ps.hostile = false;
      if (ps.pend > cur) {
        ps.posture = LEVEL[ps.pend]; ps.reason = ps.pendReason || ps.reason;
        ps.at.x = ps.pendAt.x; ps.at.z = ps.pendAt.z; ps.since = clock; changed = true;
      }
    } else {
      ps.calmT += dtScan;
      if (ps.threat && (ps.threat.dead || ps.calmT > 6)) { ps.threat = null; ps.hostile = false; }
      const floor = floorLevel | 0;
      if (cur > floor && ps.calmT >= CALM_DECAY) {
        ps.posture = LEVEL[floor]; ps.reason = floor ? "lockdown" : null; ps.since = clock; changed = true;
        ps.threat = null; ps.hostile = false;
      }
    }
    if (floorLevel && RANK[ps.posture] < floorLevel) { ps.posture = LEVEL[floorLevel]; ps.reason = "lockdown"; changed = true; }
    ps.pend = 0; ps.pendReason = null; ps.pendThreat = null; ps.pendHostile = false;
    return changed;
  }

  // ------------------------------------------------------------
  //  THE MANSION POSTS — real bodies from further off than you can make a man
  //  out (postsNear) until you are well away again. Deterministic stations from
  //  the geometry govcomplex.js published (site.security). A man who falls is
  //  relieved from the guard room, minutes later (tickPostSpawns).
  // ------------------------------------------------------------
  const MS = {
    site: null, sec: null, units: [], live: false, hostiles: [], hostileT: 0,
    challenge: null, gateHostile: null, gateHostileT: 0, pSide: 1, lampT: 0, gateLineT: 0,
    lock: false, pen: false, overrun: false, day: null, reliefs: 0, penT: -1e9,
  };
  function unitSpec(id, role, x, y, z, face, extra) {
    const u = { id: id, role: role, x: x, y: y || 0, z: z, face: face || 0, ped: null, lost: false, due: 0, inbound: false, serial: 0,
      lockdown: false, team: null, wp: 0, aimT: 0, fireT: 0, target: null, called: false };
    if (extra) for (const k in extra) u[k] = extra[k];
    return u;
  }
  function bindMansion() {
    const site = mansionSite();
    const sec = site && site.security;
    if (site === MS.site && sec === MS.sec) return !!sec;
    releasePosts();
    MS.site = site; MS.sec = sec || null; MS.units.length = 0; MS.challenge = null; MS.gateHostile = null; MS.overrun = false;
    if (!sec) return false;
    const gp = sec.gatePosts || [];
    for (let i = 0; i < gp.length; i++) {
      MS.units.push(unitSpec("gate:" + gp[i].id, "gate", gp[i].x, 0, gp[i].z, gp[i].face, { lockdown: !!gp[i].lockdown }));
    }
    // THE PEN LINE (city/perimeter.js): while a crowd stands in the pen across
    // from the gate, six more uniformed officers stand OUTSIDE it, four on the
    // apron against the bike racks and one at each end along the fence, all
    // facing the crowd. Same gate role, same post brain, same challenge.
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen(site.id) : null;
    const po = (pen && pen.officers) || [];
    for (let i = 0; i < po.length; i++) {
      MS.units.push(unitSpec("gate:pen" + i, "gate", po[i].x, 0, po[i].z, po[i].face, { pen: true }));
    }
    const rp = (sec.roof && sec.roof.posts) || [];
    for (let i = 0; i < rp.length; i++) {
      MS.units.push(unitSpec("roof:" + rp[i].team + ":" + rp[i].role, "counter-sniper", rp[i].x, rp[i].y, rp[i].z, rp[i].face,
        { team: rp[i].team, spotter: rp[i].role === "spotter" }));
    }
    const w = sec.walk || [];
    if (w.length >= 2) {
      MS.units.push(unitSpec("walk:0", "patrol", w[0].x, 0, w[0].z, 0, { wp: 1 }));
      const h = (w.length / 2) | 0;
      MS.units.push(unitSpec("walk:1", "patrol", w[h].x, 0, w[h].z, 0, { wp: (h + 1) % w.length }));
    }
    return true;
  }
  // a lockdown post is manned in a lockdown, a pen post while the pen is open
  const PEN_HOLD = 120;
  /* PUSHED BACK. A crowd that shoves at the racks wins the strip behind them a
     metre at a time (city/mob.js, the barrier); the men on that strip give it
     up a step at a time with it, an arm's length in front of the first row,
     until their backs are at the gate. d = metres lost. */
  function giveGround(d) {
    const G = MS.sec && MS.sec.gate; if (!G) return;
    d = Math.max(0, +d || 0);
    if (Math.abs((MS.lostD || 0) - d) < 0.05 && !(d === 0 && MS.lostD)) return;
    MS.lostD = d;
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i]; if (!u.pen) continue;
      if (u.x0 == null) { u.x0 = u.x; u.z0 = u.z; }
      const D0 = (u.x0 - G.x) * G.outX + (u.z0 - G.z) * G.outZ, D = Math.min(D0, Math.max(0.7, 6.2 - d));
      u.x = u.x0 + G.outX * (D - D0); u.z = u.z0 + G.outZ * (D - D0);
      const rec = u.ped && u.ped._post; if (rec) { rec.x = u.x; rec.z = u.z; }
    }
  }
  /* THE LAST LINE IS THE DOOR. The gate is lost: whoever of its men can still run
     runs for the house, and stands in front of its doors. doors: [{x, z, ox, oz,
     share}] (ox, oz: out of the house); null: back to the gate. */
  /* NOT EVERY ONE OF THEM RUNS FOR THE DOOR. Thirty come over the fence for each man at it, and he has not been thanked in a year: some lay
     the gun down on the drive, put their hands up and walk out through the people who came in. How many: what stands against them, and
     what the Service thinks of him (city/politics.js) */
  function giveUp(men, crowd) {
    let L = 60; try { L = CBZ.politics && CBZ.politics.instLoyalty ? CBZ.politics.instLoyalty("ss") : 60; } catch (e) { L = 60; }
    const share = Math.max(0, Math.min(0.5, (crowd / Math.max(1, men.length) - 8) / 50 + (62 - L) / 90)), n = Math.round(men.length * share), SAY = ["Not for him. I'm out.", "Don't shoot! I'm going! I'm going home!", "I've got two kids. It's yours."];
    for (let i = 0; i < n; i++) {
      const u = men.splice(Math.floor(men.length * 0.5), 1)[0], q = u.ped; if (!q) continue;
      try { if (q._post && CBZ.cityPostRelease) CBZ.cityPostRelease(q, "gives up"); if (CBZ.cityDropWeapon && q.weapon) CBZ.cityDropWeapon(q.pos.x + 0.5, q.pos.z + 0.2, q.weapon, q.ammo || 12, { y: q.pos.y }); q.weapon = null; q.armed = false; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(q); if (CBZ.citySay && i < 2) CBZ.citySay(q, SAY[i % SAY.length], "#f2e6c8", 2.8); if (q.char) q.char.handsUp = true; } catch (e) { console.error("[protection] gives up", e); }
      relieve(q, false); setTimeout(function () { if (q.dead) return; if (q.char) q.char.handsUp = false; if (CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(q, { tag: "gave up" }); } catch (e) {} } }, 5200);
    }
    return n;
  }
  function fallBack(doors, crowd) {
    const L = []; for (let i = 0; i < MS.units.length; i++) if (MS.units[i].role === "gate") L.push(MS.units[i]);
    const men = L.filter(function (u) { return u.ped && !u.ped.dead; });
    if (!doors) { for (let i = 0; i < L.length; i++) { const u = L[i]; if (!u.gate0) continue; u.x = u.gate0.x; u.z = u.gate0.z; u.face = u.gate0.face; u.gate0 = null; if (u.ped && !u.ped.dead) { u.inbound = true; } } return 0; }
    if (crowd) giveUp(men, crowd);
    let k = 0;
    for (let d = 0; d < doors.length; d++) {
      const D = doors[d], n = d === doors.length - 1 ? men.length - k : Math.round(men.length * (D.share || 0.5));
      for (let j = 0; j < n && k < men.length; j++, k++) {
        const u = men[k], s = (j % 2 ? -1 : 1) * Math.ceil(j / 2) * 1.05, r = 2.1 + (j > 4 ? 1.1 : 0);
        if (!u.gate0) u.gate0 = { x: u.x0 != null ? u.x0 : u.x, z: u.z0 != null ? u.z0 : u.z, face: u.face };
        u.x = D.x + D.ox * r - D.oz * s; u.z = D.z + D.oz * r + D.ox * s; u.face = Math.atan2(D.ox, D.oz); u.inbound = true;
        if (u.ped._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(u.ped, "fall back"); } catch (e) {} }
      }
    }
    return k;
  }
  /* THEY HAVE PULLED HIM DOWN AND TAKEN HIS GUN (city/mob.js): his post is empty until a relief comes, and when he is on his feet
     again he goes in to be looked at. */
  function outOfIt(q) {
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i]; if (u.ped !== q) continue;
      if (q._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(q, "hurt"); } catch (e) {} }
      stopTravel(q); u.ped = null; u.target = null; u.lost = true; u.serial++; u.inbound = false; u.due = clock + RELIEF_T[0] + rng() * (RELIEF_T[1] - RELIEF_T[0]);
      const away = function () { if (q.dead || !q.group) return; if (fallen(q)) { setTimeout(away, 1500); return; } if (CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(q, { tag: "hurt at the gate" }); } catch (e) {} } };
      setTimeout(away, 6000); return true;
    }
    return false;
  }
  function penNow() { return !!(CBZ.perimeter && CBZ.perimeter.penOpen && MS.site && CBZ.perimeter.penOpen(MS.site.id)); }
  function onDuty(u) { return !(u.lockdown && !MS.lock) && !(u.pen && !MS.pen); }
  function releasePosts() {
    for (let i = 0; i < MS.units.length; i++) dropUnit(MS.units[i]);
    MS.live = false;
  }
  /* OUT OF THE SERVICE FOR GOOD: off the detail or the post, off its roster. `goes`: he walks home; else he stays where he
     is and is nobody's agent any more (city/ownblow.js) */
  function relieve(q, goes) {
    const S = state(), m = q._secMan, off = function (L) { const k = L && m ? L.indexOf(m) : -1; if (k >= 0) L.splice(k, 1); };
    for (const id in S.details) { const d = S.details[id], k = d.memberPedRefs.indexOf(q); if (d._svc) off(d._svc.men); if (k >= 0) { d.memberPedRefs.splice(k, 1); if (d.fundingSource !== "treasury") d.memberCount = Math.max(0, (d.memberCount | 0) - 1); } }
    for (let i = 0; i < MS.units.length; i++) if (MS.units[i].ped === q) { MS.units[i].ped = null; MS.units[i].target = null; MS.units[i].inbound = false; }
    if (q._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(q, "released"); } catch (e) {} }
    if (q._protIndoor || q.staffPost) unpostIndoor(q);
    stopTravel(q); release(q); if (m) { m.ped = null; q._secMan = null; }
    if (goes) leavePed(q, "protection:quit"); else { q._protUnit = null; q._protRole = null; q._protInbound = null; q._iOnly = false; }
  }
  // a post stood down (off duty, the player far, a rebind): he walks off it
  function dropUnit(u) {
    const p = u.ped; u.ped = null; u.target = null; u.inbound = false;
    if (!p) return;
    if (p._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(p, "released"); } catch (e) {} }
    if (p.dead) return;
    // (you are too far off to see the house at all: he is off your map, not off shift)
    if (p.pos && eyeDist(p.pos.x, p.pos.z, p.pos.y || 0) > farOut()) { stopTravel(p); removePed(p); return; }
    leavePed(p, "protection:post");
    if (OFF.length && OFF[OFF.length - 1].q === p) OFF[OFF.length - 1].u = u;
  }
  // he is wanted at his post again before he has got home: the same man turns round
  function callBack(u) {
    for (let i = 0; i < OFF.length; i++) {
      const o = OFF[i], q = o.q;
      if (o.u !== u || !q || q.dead || q._order) continue;
      OFF.splice(i, 1); stopTravel(q);
      q._protOff = false; q._protUnit = "mansion"; q._protRole = u.role; q._iOnly = true; u.inbound = true;
      return q;
    }
    return null;
  }
  function spawnUnit(u, A, at) {
    if (!CBZ.cityPostNpc || !A || !A.root) return null;
    // `at`: a spot in the guard room, and he walks out to his post (walkToPost)
    const sx = at ? at.x : u.x, sz = at ? at.z : u.z;
    // the same man on the same post until he falls (u.serial); drawn at once: offstage() has answered for the place
    const o = { src: "protection:mansion", rng: lcg(strHash(u.id) + u.serial * 104729), parent: A.root, face: at ? at.face : u.face, controlled: true, wealth: 0.45, allowVisibleSpawn: true };
    if (u.role === "gate") {
      Object.assign(o, { kind: "security", archetype: "security", job: "uniformed division officer", armed: true, weapon: "SMG", aggr: 0.7, hp: 170 });
    } else if (u.role === "counter-sniper") {
      Object.assign(o, { kind: "security", archetype: "security", job: "counter-sniper", armed: true, weapon: u.spotter ? "Rifle" : "Sniper",
        aggr: 0.7, hp: 170, pin: true, floorY: u.y });
    } else {
      Object.assign(o, { kind: "security", archetype: "security", job: "secret service", armed: true, weapon: "SMG", aggr: 0.7, hp: 170 });
    }
    let q = null;
    // (made and dressed a piece at a time first; u.H.J: he is being made, ask again. Whole he was up to 630 ms, one after the other as you came home)
    if (!u.H) u.H = {};
    try { q = CBZ.cityPostSoon ? CBZ.cityPostSoon(u.H, sx, sz, o) : CBZ.cityPostNpc(sx, sz, o); } catch (e) { q = null; }
    if (!q) return null;
    q.controlled = true; q.ammo = u.role === "counter-sniper" ? 40 : 120; q.maxHp = 170;
    ready(q); q._protUnit = "mansion"; q._protRole = u.role; q.organization = "state"; q.organizationLoyalty = 100;
    q.baseSpeed = Math.max(q.baseSpeed || 0, 2.1);
    q.nameKnown = false;
    q.lawTier = "guard";      // (his grip and his taser: systems/arrest.js took him for a passer-by, and whoever just pushed the stick was out of his hands every time)
    // on post: no street verbs. They take the President's orders about a man
    // (city/orders.js Attack); the gate officer clears a protest
    // (city/president_public.js "Clear the gate")
    q._iOnly = true;
    if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(q); } catch (e) {} }
    // dress comes from the job (outfits.js jobFit): gate "uniformed division
    // officer" -> police uniform, "counter-sniper" -> all-black tactical with
    // gloves, "secret service" (agents + patrol) -> the detail's black suit.
    u.inbound = !!at;
    if (u.role === "gate" && !at) standPost(u, q);
    return q;
  }
  function standPost(u, q) {
    if (CBZ.cityPostStand) {
      // THE SHARED POST RECORD (garrison.js) — its stationed brain (hold the
      // slot, leash, bolt and come back) runs this officer between challenges;
      // `driven` because this file decides when the brain gets the body.
      try {
        CBZ.cityPostStand(q, {
          x: u.x, z: u.z, face: u.face, kind: "checkpoint", relaxed: true, driven: true,
          tag: "protection:gate:" + u.id, job: "uniformed division officer", leash: 18, senses: 45,
          minStars: 3,     // (somebody the city looks for is the city's business; who is a threat HERE is gateThreatFor's. At one star, the bar a post has by itself, they fired at a man who had just been told to go and was going)
          threat: function (actor) { return gateThreatFor(actor); },
        });
      } catch (e) {}
    }
  }
  function gateThreatFor(actor) {
    if (!actor || (actor._subornT || 0) > 0) return null;
    if (MS.gateHostile && !MS.gateHostile.dead && gunsFree(MS.gateHostile) && hyp(MS.gateHostile.pos.x, MS.gateHostile.pos.z, actor.pos.x, actor.pos.z) < 50) return MS.gateHostile;
    if (PRES.hostile && PRES.threat && !PRES.threat.dead && gunsFree(PRES.threat) && hyp(PRES.threat.pos.x, PRES.threat.pos.z, actor.pos.x, actor.pos.z) < 50) return PRES.threat;
    let best = null, bd = 42;
    for (let i = 0; i < MS.hostiles.length; i++) {
      const h = MS.hostiles[i]; if (!h || h.dead) continue;
      const d = hyp(h.pos.x, h.pos.z, actor.pos.x, actor.pos.z);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  function nearMansion(site, P, r) {
    const R = site.rect;
    const dx = Math.max(R.minX - P.pos.x, 0, P.pos.x - R.maxX);
    const dz = Math.max(R.minZ - P.pos.z, 0, P.pos.z - R.maxZ);
    return Math.sqrt(dx * dx + dz * dz) < r;
  }
  /* WHO MANS A POST, AND HOW HE GETS THERE. A man is AT his post when you
     come: the house is manned from further off than you can make anybody out
     (POSTS_NEAR). Anybody called out later, the two lane men in a lockdown, the
     six for a crowd at the gate, the relief for a man who fell, walks out of
     the guard room and across the grounds, and walks back in when it is over.
     A post is only simply manned where you could neither see nor hear it done
     (offstage). A roof man has no stair to come by: his relief is up there the
     next time you are indoors or away. RELIEFS men a day, minutes after the
     loss, never while the shooting goes on. */
  const RELIEF_T = [150, 300], RELIEFS = 6;
  function postsNear() { return Math.max(POSTS_NEAR, farOut() + 25); }
  function postsFar() { return postsNear() + 80; }
  function tickPostSpawns(dt, A, P) {
    const site = MS.site;
    if (!site || !MS.sec) return;
    const day = today(); if (MS.day !== day) { MS.day = day; MS.reliefs = RELIEFS; }
    if (!MS.live) {
      if (!nearMansion(site, P, postsNear())) return;
      MS.live = true;
    } else if (!nearMansion(site, P, postsFar())) { releasePosts(); return; }
    let sent = false, making = false;
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i], roof = u.role === "counter-sniper";
      if (u.ped) {
        if (u.ped.dead) {
          if (u.ped._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(u.ped, "dead"); } catch (e) {} }
          stopTravel(u.ped);
          u.ped = null; u.lost = true; u.serial++; u.inbound = false; u.due = clock + RELIEF_T[0] + rng() * (RELIEF_T[1] - RELIEF_T[0]);
          continue;
        }
        if (CBZ.cityPeds && CBZ.cityPeds.indexOf(u.ped) < 0 && !u.ped._dormant) { u.ped = null; u.inbound = false; continue; }   // swept, not shot: re-man
        if (!onDuty(u)) dropUnit(u);
        continue;
      }
      if (!onDuty(u) || CBZ.citySpawnDraining || MS.overrun || making) continue;
      if (u.lost) {
        if (clock < u.due || !(MS.reliefs > 0) || (PRES.posture !== "normal" && PRES.threat)) continue;
      }
      let q = u.lost ? null : callBack(u);
      if (q) { /* he was on his way in */ }
      else if (offstage(u.x, u.z, u.y, roof)) q = spawnUnit(u, A, null);
      else if (!roof && !sent) { const s = roomSpot(); if (s) { q = spawnUnit(u, A, s); sent = true; } }
      if (!q && u.H && u.H.J) { making = true; continue; }          // (one after the other)
      if (q) { u.ped = q; if (u.lost) { u.lost = false; MS.reliefs--; } }
    }
  }
  // on his way out from the guard room; true while he is still walking
  function walkToPost(u, dt) {
    const q = u.ped;
    if (!u.inbound) return false;
    const w = u.role === "patrol" ? MS.sec.walk[u.wp % MS.sec.walk.length] : u;
    if (hyp(q.pos.x, q.pos.z, w.x, w.z) < (u.role === "patrol" ? 6 : 2.2)) { u.inbound = false; stopTravel(q); if (u.role === "gate") standPost(u, q); return false; }
    const t = gateThreatFor(q);
    if (t && hyp(t.pos.x, t.pos.z, q.pos.x, q.pos.z) < 35) { stopTravel(q); engage(q, t); return true; }
    if (q.rage && q.rage._stormer && !q.rage.dead && hyp(q.rage.pos.x, q.rage.pos.z, q.pos.x, q.pos.z) < 2) return true;      // somebody has hold of him
    disengage(q);
    travel(q, w.x, w.z, 0, u.role === "gate", dt, null);
    return true;
  }

  // Run down a trespasser on foot. A previous breach does not make
  // equipping a weapon an attack, or give permission to fire indefinitely.
  const CATCH = 3, CATCH_V = 6.0;
  function gunsFree(h) {
    if (!isPlayerBody(h)) return true;
    if (MS.playerIsPres || h.dead || CBZ.player?.dead || CBZ.cityHandsUp?.()) return false;
    return !!(MS.aimedAtStaff && CBZ.isADS?.() || CBZ.cityLaw?.recentPlayerFire?.() ||
      CBZ.player?._fighting > 0 || CBZ.player?.driving && Math.abs(CBZ.player._vehicle?.v || 0) > 4);
  }
  function canPursue(h) {
    return !!h && isPlayerBody(h) && !MS.playerIsPres && !h.dead && !gunsFree(h) &&
      !CBZ.player?.driving && !CBZ.player?._vehicle;
  }
  // whom they are after: an enemy, or somebody who was called to stop, heard it, and keeps going
  function runaway() { if (MS.gateHostile) return MS.gateHostile; const ch = MS.challenge; return ch && ch.order && ch.heard && !ch.hostile && ch.orderT > -0.4 && ch.v > 1.2 && !ch.out ? ch.who : null; }
  function pickCatchers() {
    const h = runaway(), L = []; if (!h || !canPursue(h)) { for (let i = 0; i < MS.units.length; i++) MS.units[i].after = false; return; }
    for (let i = 0; i < MS.units.length; i++) { const u = MS.units[i], q = u.ped; const ok = (u.role === "gate" || u.role === "patrol") && q && !fallen(q) && !((q._subornT || 0) > 0) && !q._order; if (!ok) { u.after = false; continue; } const d = hyp(q.pos.x, q.pos.z, h.pos.x, h.pos.z) * (u.after ? 0.6 : 1); if (d < 110) L.push({ u: u, d: d }); else u.after = false; }
    L.sort(function (a, c) { return a.d - c.d; }); for (let i = 0; i < L.length; i++) L[i].u.after = i < CATCH;
  }
  /* WHOEVER HAS HIS HANDS ON SOMEBODY IS NOT AT HIS POST. The tackle, the cuffs and the walk to
     the car move him themselves (systems/verbs.js, systems/arrest.js, city/wanted.js; the police
     leave such a man alone, city/police.js). These did not: thrown down, "I have him!", and the
     next moment his post called him back, the hands came apart and the man with two stars stood
     there a free man while everybody walked away (r37). */
  function handsOn(q) { return !!(q._arresting || q._arrestingPlayer || (q._seizing && MS.gripT > 0)); }
  /* TWO MOVED ONE BODY. Without an order he still has a goal (the last point he ran to), and the
     people's own step (city/peds.js) walked him there at the same pace as the arrest walked him to
     the man's shoulder: he stood beside him pulling both ways for six seconds, and then the man was
     up and gone (r40). His goal is where he stands. */
  function still(q) { stopTravel(q); release(q); disengage(q); q.state = "idle"; q.speed = 0; q.path = null; q.finalGoal = null; if (q.target && q.target.set) q.target.set(q.pos.x, 0, q.pos.z); }
  /* AND ONE MORE. While one has him down for the cuffs, the nearest other comes to his far side, gets
     down on a knee and holds him: against two nobody tears loose (systems/arrest.js counts him). */
  function mates() { const L = []; for (let i = 0; i < MS.units.length; i++) { const u = MS.units[i]; if (u.mate === 2 && u.ped && !u.ped.dead) L.push(u.ped); } return L; }
  function pickMate() {
    const A = CBZ.arrest, h = A && A.active && A.active(), P = CBZ.player, on = !!(h && P && !P.dead && (h.phase === "reach" || h.phase === "cuffing") && h.officer && h.officer._protUnit), off = on ? h.officer : null; let b = null, bd = 40, has = false;
    for (let i = 0; i < MS.units.length; i++) { const u = MS.units[i], q = u.ped; if (u.mate && (!on || !q || q.dead || q === off || q._order || fallen(q))) letUp(u); if (u.mate) has = true; }
    if (!on || has) return;
    for (let i = 0; i < MS.units.length; i++) { const u = MS.units[i], q = u.ped; if (!q || q.dead || q === off || q._order || fallen(q) || !(u.role === "gate" || u.role === "patrol")) continue; const d = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z); if (d < bd) { bd = d; b = u; } }
    if (b) { b.mate = 1; b.after = false; b.inbound = false; }
  }
  function letUp(u) { const q = u.ped; if (u.mate === 2 && q && !q.dead && CBZ.moves && CBZ.moves.kneel) { try { CBZ.moves.kneel(q, false); } catch (e) {} } u.mate = 0; }
  function mateStep(u, dt) {
    const q = u.ped, P = CBZ.player, h = CBZ.arrest.active && CBZ.arrest.active(), op = h && h.officer && h.officer.pos; if (!op || !P) { letUp(u); return; }
    if (u.mate === 2) { still(q); return; }
    let dx = P.pos.x - op.x, dz = P.pos.z - op.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const x = P.pos.x + dx * 0.8, z = P.pos.z + dz * 0.8, d = hyp(q.pos.x, q.pos.z, x, z);
    if (d < 0.45) { still(q); u.mate = 2; if (CBZ.moves && CBZ.moves.kneel) { try { CBZ.moves.kneel(q, { look: { x: P.pos.x, z: P.pos.z } }); } catch (e) {} } return; }
    stopTravel(q); disengage(q); q.state = "walk"; order(q, x, z, d > 2 ? CATCH_V : 2.4, d < 1.4 ? yawTo(q, P.pos.x, P.pos.z) : null, false, 0, 0, 0.2);
  }
  // has anybody got him? (then the gate has nothing to say to him: a man who lies still under another is not "doing as he is told")
  function inHands() { const g = CBZ.game, A = CBZ.arrest; if ((g && g.busted) || (A && A.active && A.active())) return true; if (MS.gripT > 0) for (let i = 0; i < MS.units.length; i++) { const q = MS.units[i].ped; if (q && !q.dead && q._seizing) return true; } return false; }
  // true while he is after him
  function chase(u, dt) {
    if (!u.after) return false; const q = u.ped, h = runaway(); if (!h || !canPursue(h)) { u.after = false; return false; }
    if (q._seizing) { if (MS.gripT > 0) return true; q._seizing = null; }      // (he has hold of him: the tackle moves them both)
    if (q.ko > 0 || (u.downT = (u.downT || 0) - dt) > 0) { release(q); return true; }
    stopTravel(q); disengage(q); if (q._post) q._post.seen = null; q.mem = null;
    const d = hyp(q.pos.x, q.pos.z, h.pos.x, h.pos.z), hw = MS.gateHostile ? (MS.gatePace && MS.gatePace.who === h ? MS.gatePace : null) : MS.challenge, k = hw && hw.vx != null ? Math.min(4, d / CATCH_V) : 0;      // (where he will be, not where he is)
    /* HE HAS TORN HIMSELF LOOSE ONCE: now the taser, and the cuffs while he shakes; and if he puts his
       hands up after all, the cuffs without it. (Before that they are only his hands.) */
    const AR = CBZ.arrest;
    if (MS.tore && AR && isPlayerBody(h)) {
      const tased = !!(AR.subduedWhy && AR.subduedWhy() === "tased"), up = !!(CBZ.wayOut && CBZ.wayOut.holding && CBZ.wayOut.holding()); u.taseT = (u.taseT || 0) - dt;
      if ((tased || up) && d < 2.4 && CBZ.cityArrestTake) { let L = null; try { L = CBZ.cityArrestTake(q, { violent: !up, surrender: up }); } catch (e) {} if (L) { letGo(h, MS.sec.gate, true); return true; } }
      else if (!tased && !up && d < 5 && u.taseT <= 0 && AR.tase && !(AR.tasePending && AR.tasePending())) { u.taseT = 3; u.downT = 0.5; still(q); turnTo(q, yawTo(q, h.pos.x, h.pos.z), dt); try { AR.tase(q); } catch (e) {} return true; }
    }
    // (at a man who runs he leaps when he is nearer: from two metres he went past eight of ten; and the two who run beside
    // him take a shoulder: whoever has them round him does not keep his feet)
    const pace9 = hw && hw.vx != null ? Math.hypot(hw.vx, hw.vz) : 0, leap = Math.max(1.45, Math.min(2.2, 2.45 - 0.17 * pace9)); let by = 0; for (let i = 0; i < MS.units.length; i++) { const o = MS.units[i], b = o.ped; if (o !== u && o.after && b && !b.dead && !fallen(b) && hyp(b.pos.x, b.pos.z, h.pos.x, h.pos.z) < 4.5) by++; }
    if (d < leap && CBZ.verbs && CBZ.verbs.tackle && !MS.gripT) {
      let S = null; try {
        S = CBZ.verbs.tackle(q, playerActor(), { far: true, backup: Math.min(2, by), onEnd: function (r) {
          q._seizing = null; MS.gripT = 0; const o = r && r.result && r.result.outcome;
          if (o === "open" || o === "wall") {
            if (CBZ.arrest && CBZ.arrest.subdue) CBZ.arrest.subdue(2.2, "pinned"); let took = false;
            if (CBZ.cityArrestTake) { try { took = !!CBZ.cityArrestTake(q, { pinned: true, violent: true }); } catch (e) {} }
            if (!took && CBZ.cityBust) { try { CBZ.cityBust({ cop: q, peaceful: false, _tackled: true }); } catch (e) {} }
            letGo(h, MS.sec.gate, true);
          } else u.downT = 1.4;                               // he dived and got grass
        } });
      } catch (e) { S = null; }
      if (S) { q._seizing = S; MS.gripT = 6; release(q); return true; }
      u.downT = 0.6;
    }
    q.state = "walk"; order(q, h.pos.x + (k ? hw.vx * k : 0), h.pos.z + (k ? hw.vz * k : 0), CATCH_V, null, false, 0, 0, 0.4); return true;
  }

  // ---- per-frame: the gate officers, the wall walk, the roof ----
  function driveGateUnit(u, dt) {
    const q = u.ped;
    if ((q._subornT || 0) > 0) { stopTravel(q); release(q); q.state = "idle"; q.speed = 0; disengage(q); return; }
    if (chase(u, dt)) return;
    if (walkToPost(u, dt)) return;
    const ch = MS.challenge;
    if (ch && ch.who && !ch.who.dead && !ch.hostile) {
      // THE CHALLENGE: weapons up, eyes on him, nobody walks toward him.
      disengage(q);
      goTo(q, u.x, u.z, false, dt, null, true, ch.who);
      return;
    }
    if (q._post && CBZ.cityPostTick) {
      release(q);
      // (the post brain asks security.js who is wanted here, and its answer may
      // be a friend: a visitor with a mark on him. Forgotten again before the
      // body acts on it, which is next frame)
      try { CBZ.cityPostTick(q, dt); if (q.rage) keepFaith(q, true); return; } catch (e) {}
    }
    const t = gateThreatFor(q);
    if (t) { engage(q, t); return; }
    disengage(q);
    goTo(q, u.x, u.z, false, dt, u.face, false);
  }
  function drivePatrolUnit(u, dt) {
    const q = u.ped, w = MS.sec.walk;
    if ((q._subornT || 0) > 0) { stopTravel(q); release(q); q.state = "idle"; q.speed = 0; disengage(q); return; }
    if (chase(u, dt)) return;
    if (walkToPost(u, dt)) return;
    const t = gateThreatFor(q);
    if (t && hyp(t.pos.x, t.pos.z, q.pos.x, q.pos.z) < 35) { engage(q, t); return; }
    disengage(q);
    if (PRES.posture !== "normal" && PRES.threat && !PRES.threat.dead) {
      // on alert the walk stops where it is and looks where the trouble is
      if (u.holdX == null) { u.holdX = q.pos.x; u.holdZ = q.pos.z; }
      goTo(q, u.holdX, u.holdZ, false, dt, null, true, PRES.threat);
      return;
    }
    u.holdX = null;
    const wp = w[u.wp % w.length];
    if (hyp(q.pos.x, q.pos.z, wp.x, wp.z) < 2.0) u.wp = (u.wp + 1) % w.length;
    const nx = w[u.wp % w.length];
    // the wall walk is a waypoint chain: pass through each at pace (leg)
    q.state = "walk";
    order(q, nx.x, nx.z, q.baseSpeed || 1.6, null, false, 0, 0, 0.5);
    q.moveOrder.leg = true;
  }
  // the roof: static, slow sector scans with a long dwell (the detail brain),
  // onto a mark the moment the scan below hands one over
  function driveRoofUnit(u, dt) {
    const q = u.ped, B = DB();
    const t = u.target && !u.target.dead && (q._subornT || 0) <= 0 ? u.target : null;
    if (B) B.sniper(q, u, dt, t);
    else if (t) turnTo(q, yawTo(q, t.pos.x, t.pos.z), dt);
  }

  // ---- THE COUNTER-SNIPERS (4 Hz) ----
  // A rifle on a roof sees 250 m. Peds.js's own fight brain tops out at a
  // sniper's 46 m band (combat_iq.js), so a long shot is taken here: aim,
  // a real line-of-fire test (los.js), the gun's own voice, a tracer, and
  // the same damage paths peds.js uses. Hard, not impossible: past 250 m,
  // behind cover, or with the team dead or bribed, nobody up there can
  // reach you.
  function snipeCandidate(sx, sz, playerIsPres) {
    const pa = playerActor(), P = CBZ.player;
    let best = null, bd = SNIPER_RANGE, fast = 0;
    if (P && !P.dead && !playerIsPres && pa) {
      const d = hyp(P.pos.x, P.pos.z, sx, sz);
      if (d < SNIPER_RANGE) {
        let why = 0;
        // A challenge, warrant or earlier aim can outlive the threat. The
        // spotter keeps watching, but the rifle needs a current target.
        const hostile = MS.gateHostile === pa || (PRES.hostile && PRES.threat === pa);
        if (MS.aimedAtStaff) why = 2;
        else if (CBZ.cityLaw?.recentPlayerFire?.() && (hostile || d < GUNFIRE_R)) why = 2;
        else if (playerLongGunOut()) why = 1;
        if (why) { best = pa; bd = d; fast = why; }
      }
    }
    if (!best || fast < 2) {
      for (let i = 0; i < MS.hostiles.length; i++) {
        const h = MS.hostiles[i]; if (!h || h.dead) continue;
        if (h._stormer && (h._stormIn || !h.armed)) continue;        // (from a roof he shoots at a gun he can see, not at a shape behind the house's windows)
        const d = hyp(h.pos.x, h.pos.z, sx, sz);
        if (d < bd) { bd = d; best = h; fast = 2; }
      }
    }
    return best ? { t: best, d: bd, why: fast } : null;
  }
  const _from = { x: 0, y: 0, z: 0 }, _to = { x: 0, y: 0, z: 0 };
  function longShot(q, t, d) {
    _from.x = q.pos.x; _from.y = (q.pos.y || 0) + 1.45; _from.z = q.pos.z;
    const isP = isPlayerBody(t);
    _to.x = t.pos.x; _to.y = (t.pos.y || 0) + (isP ? 1.4 : 1.25); _to.z = t.pos.z;
    if (isP && !t.netKind) CBZ.playerTorsoPoint?.(_to);
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(_from.x, _from.y, _from.z, _to.x, _to.y, _to.z)) return false;
    if (CBZ.actorAimAt) { try { CBZ.actorAimAt(q, t); } catch (e) {} }
    const P = CBZ.player;
    // Check cover from the body as well as the barrel so a protruding
    // muzzle cannot bypass a wall, or a parapet intercept a counted hit.
    const origin = CBZ.actorMuzzle?.(q) || _from;
    if (origin !== _from && CBZ.clearLineOfFire && !CBZ.clearLineOfFire(origin.x, origin.y, origin.z, _to.x, _to.y, _to.z)) return false;
    let pHit = 0.92 - d / 480;
    if (isP && P && P._protSpeed > 3.5) pHit -= 0.2;               // a running man is a hard shot
    const hitRoll = !(Math.random() > Math.max(0.2, pHit));
    if (CBZ.tracer) { try { CBZ.tracer(origin, _to, { muzzleScale: 1.2, hit: hitRoll, shooter: q, weapon: "sniper", targetActor: isP ? P : t }); } catch (e) {} }
    if (CBZ.gunVoice) { try { CBZ.gunVoice("Sniper", P ? hyp(_from.x, _from.z, P.pos.x, P.pos.z) : 0, _from.x, _from.z); } catch (e) {} }
    if (!hitRoll) return true;                                      // runtime feel: a miss
    if (isP) {
      CBZ.cityHurtPlayer?.(72, q.pos.x, q.pos.z, "shot by a counter-sniper", false, q, false, {
        kind: "bullet", zone: "chest", wkey: "sniper",
        origin: { x: origin.x, y: origin.y, z: origin.z }, point: { ..._to },
      });
    } else {
      t.hp -= 95;
      if (CBZ.bodyWound) { try { CBZ.bodyWound(t, { x: t.pos.x, y: (t.pos.y || 0) + 1.3, z: t.pos.z }, { fromX: q.pos.x, fromZ: q.pos.z }); } catch (e) {} }
      if (t.hp <= 0 && CBZ.cityKillPed) { try { CBZ.cityKillPed(t, { fromX: q.pos.x, fromZ: q.pos.z, attacker: q, byPlayer: false, force: 6 }, "shot"); } catch (e) {} }
      else if (CBZ.cityStreetShot) { try { CBZ.cityStreetShot(t, q.pos.x, q.pos.z, _to, 1.9); } catch (e) {} }   // a sniper round into a man it did not kill
    }
    return true;
  }
  function tickSnipers(dtScan) {
    const cur = presCurrent();
    const body = cur && cur.ped && !cur.ped.dead ? cur.ped : null;
    const playerIsPres = cur?.kind === "player";
    const mark = !playerIsPres && CBZ.isADS?.() && CBZ.aimedActor?.(300, true)?.actor;
    MS.aimedAtStaff = !!mark && (mark === body || mark._protUnit === "mansion" ||
      (!!cur?.seatId && mark._protUnit === "off_" + cur.seatId) || (mark._presPublic && mark.kind === "cop"));
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      if (u.role !== "counter-sniper" || !u.ped || u.ped.dead) continue;
      const q = u.ped;
      if ((q._subornT || 0) > 0) { u.target = null; u.aimT = 0; continue; }
      const c = snipeCandidate(q.pos.x, q.pos.z, playerIsPres);
      if (!c) { u.target = null; u.aimT = 0; u.called = false; continue; }
      if (u.target !== c.t || u.urgency !== c.why) { u.target = c.t; u.urgency = c.why; u.aimT = 0; u.called = false; }
      u.aimT += dtScan;
      if (u.spotter) {
        if (!u.called) { u.called = true; if (clock - (u.saidT || -99) > 9) { u.saidT = clock; say(q, c.why >= 2 ? "I see the shooter!" : "Long gun. Watching him.", "#ffd6a0"); } }
        continue;
      }
      if (c.why === 1) {
        if (u.aimT > 0.5) raise(PRES, 1, "long gun", c.t.pos.x, c.t.pos.z, c.t, false);
        continue;
      }
      if (u.aimT < 0.9) continue;
      u.fireT -= dtScan;
      if (u.fireT > 0) continue;
      u.fireT = 1.7 + Math.random() * 0.6;
      if (longShot(q, c.t, c.d)) raise(PRES, 1, "counter-sniper fire", c.t.pos.x, c.t.pos.z, c.t, true);
    }
  }

  // ---- THE GATE (5 Hz): screening, the arm, the bollards, the lamp ----
  function gateOfficer(nearX, nearZ) {
    let best = null, bd = 1e9;
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      if (u.role !== "gate" || !u.ped || u.ped.dead) continue;
      const d = hyp(u.ped.pos.x, u.ped.pos.z, nearX, nearZ);
      if (d < bd) { bd = d; best = u.ped; }
    }
    return best;
  }
  // `to`: whom he means. The officer nearest to HIM shouts it, and a shout carries (a voice in this city is heard
  // at 14 m: what was called after a man twenty metres in, nobody ever heard). Returns whether he can have heard it.
  function gateSay(G, text, force, to) {
    if (!force && clock - MS.gateLineT < 2.4) return false;
    MS.gateLineT = clock; const at = to && to.pos ? to.pos : G.arch, q = gateOfficer(at.x, at.z), S = CBZ.speech;
    if (to && q && S && S.say) { let r = false; try { r = S.say(q, text, { secs: 2.6, ear: 70, force: true, important: true }); } catch (e) {} return r !== false; }
    say(q, text, "#ffe0a8"); return !!q;
  }
  function exemptAtGate(p, playerIsPres) {
    if (isPlayerBody(p)) return playerIsPres;
    return friendly(p) || p._govSite || p.organization === "state";
  }
  function carries(p) { return isPlayerBody(p) ? playerCarries() : !!p.armed; }
  function drawn(p) {
    if (isPlayerBody(p)) return !!(CBZ.cityHasGun && CBZ.cityHasGun());
    return !!(p.armed && (p.state === "fight" || p.rage || p.rampage));
  }
  function setGateOverrun(active) {
    MS.overrun = !!active;
    if (MS.overrun && MS.challenge && !MS.challenge.hostile) MS.challenge = null;
    const G = MS.sec && MS.sec.gate;
    if (G) {
      if (MS.overrun) {
        G.setArm(true, true); G.setBollards(false, true); G.setLamp("alarm");
      } else {
        G.setArm(false); G.setBollards(true);
        if (G.lamp === "alarm" && !MS.lock && !MS.challenge) G.setLamp("idle");
      }
    }
    return MS.overrun;
  }
  /* WHO HOLDS THE GATE, FROM THE ROSTER. The crowd's rules (president_public.js
     tickProtest, mob.js) ask this and break the gate when `alive` is two or
     less. It counted BODIES: an officer not made yet (you were in town, or the
     term had just begun), swept, or on his way out for the crowd read as dead,
     and a calm protest walked through a fully manned gate.
       total   posts on duty at the gate now (the three officers, the two lane
               men in a lockdown, the six along the pen for a crowd, and a wall
               patrol near enough to help)
       alive   of those, whose man is not dead, and not knocked out or bleeding
               on the ground (a fallen man counts again when his relief is there)
       onPost  standing at the post; with nobody near enough to see the gate,
               every living man is
       coming  alive and on the way: walking out from the guard room, or called
       guards  the bodies there are, nearest the gate first */
  function fallen(q) {
    if (!q) return false;
    if (q.dead || q.ko > 0) return true;
    try { return !!(CBZ.vitals && CBZ.vitals.state && CBZ.vitals.state(q) !== "ok"); } catch (e) { return false; }
  }
  function gateDefenseCount() {
    const G = MS.sec && MS.sec.gate;
    const gx = G ? G.x : (MS.site ? MS.site.cx : 0);
    const gz = G ? G.z : (MS.site && MS.site.rect ? MS.site.rect.maxZ : 0);
    let total = 0, alive = 0, onPost = 0, coming = 0;
    const list = [], pen = penNow();
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i], q = u.ped;
      if (u.role === "patrol") {
        if (!q || q.dead) continue;
        const d = hyp(q.pos.x, q.pos.z, gx, gz);
        if (d > 45) continue;
        total++; if (!fallen(q)) { alive++; onPost++; list.push({ ped: q, d: d }); }
        continue;
      }
      // (a crowd that arrived this very frame has the six for it called already)
      if (u.role !== "gate" || !(onDuty(u) || (u.pen && pen))) continue;
      total++;
      if (u.lost || fallen(q)) continue;
      alive++;
      if (q ? !u.inbound : !MS.live) onPost++; else coming++;
      if (q) list.push({ ped: q, d: hyp(q.pos.x, q.pos.z, gx, gz) });
    }
    list.sort(function (a, b) { return a.d - b.d; });
    return { total: total, alive: alive, onPost: onPost, coming: coming, guards: list.map(function (it) { return it.ped; }), gateAlive: alive, overrun: MS.overrun, live: MS.live };
  }
  function crossCheck(G, p, sideNow, sidePrev, playerIsPres) {
    if (!(sidePrev > 0 && sideNow < 0)) return;              // inbound across the screening line only
    if (p.pos.x < G.x - 13.0 || p.pos.x > G.x + 13.0) return;
    if (isPlayerBody(p) && CBZ.player && (CBZ.player.driving || CBZ.player._vehicle)) return;
    if (MS.overrun) return;
    if (exemptAtGate(p, playerIsPres)) {
      if (isPlayerBody(p)) { G.setLamp("pass"); MS.lampT = 0.9; gateSay(G, "Mr. President.", true); }
      else if (p._presGuest) { G.setLamp("pass"); MS.lampT = 0.8; }
      return;
    }
    const inLane = p.pos.x >= G.lane.minX - 0.3 && p.pos.x <= G.lane.maxX;
    const armed = carries(p);
    const badged = !!(p._govPass || p._badged || p._pressPass);
    const protestClosed = !!(MS.pen && !MS.overrun && (p._mob || p._pubRole === "pro" || !badged));
    if (inLane && !armed && !protestClosed) { G.setLamp("pass"); MS.lampT = 0.8; return; }
    if (armed) {
      G.setLamp("alarm"); MS.lampT = 0;
      if (CBZ.sfxAt) { try { CBZ.sfxAt("click", G.arch.x, G.arch.z, { vol: 0.9 }); } catch (e) {} }
      gateSay(G, "Sir, step back. Hands where I can see them.", true);
    } else if (protestClosed) {
      G.setLamp("deny"); MS.lampT = 1.2;
      if (CBZ.sfxAt) { try { CBZ.sfxAt("click", G.arch.x, G.arch.z, { vol: 0.7 }); } catch (e) {} }
      gateSay(G, "Grounds are closed. Step back from the arch.", true);
    } else {
      gateSay(G, "Sir! Through the arch, please.", true);
    }
    MS.challenge = { who: p, t: 0, armed: armed, warned: 0, hostile: false };
    raise(PRES, 1, armed ? "armed at the gate" : "gate breach", p.pos.x, p.pos.z, p, false);
  }
  const ORDER_T = 4;                       // s to do as you are told
  function letGo(w, G, taken) {
    // (still inside: nobody fires any more, and he is under the order again, not free to stroll on)
    const inside = !taken && w && w.pos && !w.dead && w.pos.z < G.lineZ + 2.5; for (let i = 0; i < MS.units.length; i++) MS.units[i].after = false;
    MS.gateHostile = null; MS.gateStillT = 0; MS.challenge = inside ? { who: w, t: 3, armed: false, warned: 2, hostile: false, order: true, heard: true, orderT: 0, v: 0 } : null; G.setLamp(inside ? "alarm" : "idle"); if (PRES.threat === w) standDown("president");
    for (let i = 0; i < MS.units.length; i++) { const q = MS.units[i].ped; if (q && !q.dead && q.rage === w) disengage(q); if (q && q.mem === w) q.mem = null; if (q && q._post && q._post.seen === w) q._post.seen = null; }
    gateSay(G, taken ? "I got him! I got him!" : inside ? "Don't shoot! You, don't move!" : "Hold your fire! Hold your fire!", true, w);
  }
  function tickGate(dtScan, playerIsPres) {
    const G = MS.sec.gate;
    const P = CBZ.player;
    // -- the vehicle lane: open for the motorcade and the President's own car
    let wantOpen = false;
    const mc = motorcadeLive();
    if (mc && Array.isArray(mc.cars)) {
      for (let i = 0; i < mc.cars.length; i++) {
        const c = mc.cars[i] && (mc.cars[i].car || mc.cars[i]);
        if (c && c.pos && hyp(c.pos.x, c.pos.z, G.barrier.x, G.barrier.z) < 34) { wantOpen = true; break; }
      }
    }
    if (!wantOpen && playerIsPres && P && (P.driving || P._vehicle) && hyp(P.pos.x, P.pos.z, G.barrier.x, G.barrier.z) < 26) wantOpen = true;
    // a guest of the state drives in with his own cars (city/statevisit.js), and out again
    const gc = CBZ.stateVisit && CBZ.stateVisit.cars ? CBZ.stateVisit.cars() : null; if (gc) for (let i = 0; i < gc.length && !wantOpen; i++) { const c = gc[i]; if (c && c.pos && hyp(c.pos.x, c.pos.z, G.barrier.x, G.barrier.z) < 46) wantOpen = true; }
    if (MS.lock && !mc) wantOpen = false;
    if (MS.overrun) wantOpen = true;
    /* AND FOR THE MAN THEY LEAD AWAY. The car waits on the road and the way to it is the vehicle lane: in cuffs, an
       officer's hand on his arm, he was walked against the lowered arm and stood there, 14 m from the car, until the
       scene gave up and cut to the desk (r45). It goes up when he is in cuffs (the way is planned then), and down
       when he is five metres outside. */
    if (!wantOpen && !MS.overrun && P && !P.dead && CBZ.playerChar && CBZ.playerChar.cuffed && inHands() && P.pos.z < G.barrier.z + 6 && hyp(P.pos.x, P.pos.z, G.barrier.x, G.barrier.z) < 130) wantOpen = true;
    G.setArm(wantOpen); G.setBollards(!wantOpen);

    // -- the arch: everybody crossing the screening line inbound
    if (P && !P.dead) {
      const side = P.pos.z > G.lineZ ? 1 : -1;
      crossCheck(G, playerActor() || P, side, MS.pSide, playerIsPres);
      MS.pSide = side;
    }
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || !p.pos) continue;
      if (Math.abs(p.pos.z - G.lineZ) > 6 || Math.abs(p.pos.x - G.x) > 14) { p._protGate = 0; continue; }
      const side = p.pos.z > G.lineZ ? 1 : -1;
      if (p._protGate) crossCheck(G, p, side, p._protGate, playerIsPres);
      p._protGate = side;
    }
    /* A WORD, THEN AN ORDER, THEN THE SHOT. A stranger with nothing in his hands was an
       enemy 6.5 m past the line (a man who runs is there 1.3 s after the first word), had a
       sniper's round in him 0.9 s later, and stayed one for a minute wherever he went: a
       settler was shot dead twelve metres OUTSIDE the gate. Now he is told to stop and get
       down, and has ORDER_T for it. Whoever stands still, puts his hands up or walks back
       out is not shot at by anybody. Aiming at the guard, firing or forcing entry escalates the stop. */
    if (MS.gripT > 0) MS.gripT = Math.max(0, MS.gripT - dtScan); pickCatchers();
    const pace = function (ch, w) { if (ch.px != null && dtScan > 0) { ch.vx = (w.pos.x - ch.px) / dtScan; ch.vz = (w.pos.z - ch.pz) / dtScan; } const v = ch.px == null || !(dtScan > 0) ? 0 : hyp(w.pos.x, w.pos.z, ch.px, ch.pz) / dtScan, out = ch.pz != null && w.pos.z > ch.pz; ch.px = w.pos.x; ch.pz = w.pos.z; ch.v = ch.v == null ? v : ch.v + (v - ch.v) * 0.5; ch.out = out; };
    const obeys = function (ch, w) { return !drawn(w) && ((CBZ.wayOut && CBZ.wayOut.holding && CBZ.wayOut.holding()) || ch.v < 0.5 || ch.out); };
    if (MS.tore && P && (P.dead || P._cityArrested || P.pos.z > G.lineZ + 2.5)) MS.tore = 0;
    // -- somebody has him; and if he tears himself loose in here they are after him again
    const held = inHands(), body9 = playerActor() || P; if (held) { MS.had = 1; MS.gateStillT = 0; }
    else if (MS.had) {
      MS.had = 0; const free = body9 && body9.pos && !body9.dead && P && !P.dead && !P._cityArrested && body9.pos.z < G.lineZ; if (free) MS.tore = (MS.tore || 0) + 1;
      if (free && !MS.gateHostile && !(MS.challenge && MS.challenge.who === body9)) { MS.gateHostile = body9; MS.gateHostileT = 0; MS.gatePace = null; G.setLamp("alarm"); gateSay(G, "He got loose! Get him!", true, body9); }
    }
    // -- the challenge resolves
    const ch = held ? null : MS.challenge;
    if (ch) {
      ch.t += dtScan;
      const w = ch.who;
      const depth = w && w.pos ? G.lineZ - w.pos.z : 0;
      if (!w || w.dead || (w.pos && hyp(w.pos.x, w.pos.z, G.arch.x, G.arch.z) > 70)) { MS.challenge = null; G.setLamp("idle"); }
      else if (!ch.hostile && depth < -2.5) {
        MS.challenge = null; G.setLamp("idle");
        gateSay(G, "Thank you, sir. Move along.", true);
      } else if (!ch.hostile) {
        const aims = isPlayerBody(w) && playerAimsAt(gateOfficer(w.pos.x, w.pos.z));
        const told = isPlayerBody(w); if (told) pace(ch, w);
        const wild = told ? aims || MS.aimedAtStaff || CBZ.cityLaw?.recentPlayerFire?.() : ch.armed && ch.t > 1.2 && drawn(w);
        if (told && !wild && depth > 6.5 && !ch.order) {
          if (ch.t > 1.2) {
            // (the four seconds begin when he can have heard it: when it was said to him, and said to the end)
            ch.order = true; ch.orderT = -1.2; ch.warned = 2; ch.sayT = 0; ch.heard = gateSay(G, "Stop! On the ground! Hands out!", true, w); G.setLamp("alarm");
            if (CBZ.cityAddStars && !((CBZ.game && CBZ.game.wanted) | 0)) { try { CBZ.cityAddStars(1); } catch (e) {} }
          }
        } else if (told && !wild && ch.order && !ch.heard) {
          if ((ch.sayT += dtScan) > 0.8) { ch.sayT = 0; ch.tries = (ch.tries || 0) + 1; ch.heard = gateSay(G, "Stop! On the ground! Hands out!", true, w) || ch.tries > 4; }
        } else if (told && !wild && ch.order && ((ch.orderT += dtScan) < ORDER_T || obeys(ch, w))) {
          // he does as he is told: guns on him, nobody fires
          if (ch.orderT > ORDER_T && ch.orderT - (ch.saidT || 0) > 9) { ch.saidT = ch.orderT; gateSay(G, ch.out && ch.v > 0.5 ? "Keep walking. Straight out." : "Up. Slowly. Back out through the gate.", true, w); }
        } else if (wild || depth > 6.5) {
          ch.hostile = true;
          gateSay(G, ch.armed ? "Gun! Drop it! Drop it!" : told ? "He's not stopping! Stop him!" : "Stop! On the ground!", true, told ? w : null);
          MS.gateHostile = w; MS.gateHostileT = 0; MS.gateStillT = 0;
          G.setLamp("alarm");
          raise(PRES, 1, "gate breach", w.pos.x, w.pos.z, w, true);
          // (nothing in his hands: two stars in all. At three the posts fire at him by themselves, also on his way out)
          if (isPlayerBody(w) && CBZ.cityAddStars) { try { CBZ.cityAddStars(told && !wild ? 1 : 2); } catch (e) {} }
        } else if (depth > 2.5 && ch.warned < 1) { ch.warned = 1; gateSay(G, "Stop right there. Do not take another step.", true, w); }
        else if (ch.t > 7 && ch.warned < 2) { ch.warned = 2; gateSay(G, "Turn around and walk back out. Now.", true, w); }
      } else if (ch.hostile && ch.t > 45) { MS.challenge = null; G.setLamp("idle"); }
    }
    if (MS.gateHostile && !held) {
      MS.gateHostileT += dtScan;
      const h = MS.gateHostile;
      // he has given up after all, or stands there with nothing in his hands, or is out again: it is over for the guns.
      // (r34: he stopped a moment too late, stood still for eight seconds, and was shot dead standing)
      const hw = MS.gatePace && MS.gatePace.who === h ? MS.gatePace : (MS.gatePace = { who: h }); if (h.pos) pace(hw, h); MS.gateStillT = !drawn(h) && hw.v < 0.6 ? (MS.gateStillT || 0) + dtScan : 0;
      // (who has torn himself loose is not let be for standing still: he is fetched)
      if (isPlayerBody(h) && !h.dead && !(MS.tore && h.pos.z < G.lineZ + 2.5) && MS.gateHostileT > 1 && !drawn(h) && (MS.gateStillT > 0.8 || (CBZ.wayOut && CBZ.wayOut.holding && CBZ.wayOut.holding()) || h.pos.z > G.lineZ + 2.5)) letGo(h, G);
      else if (h.dead || MS.gateHostileT > 60 || hyp(h.pos.x, h.pos.z, G.x, G.z) > 140) { MS.gateHostile = null; }
    }
    if (MS.lampT > 0) { MS.lampT -= dtScan; if (MS.lampT <= 0 && !MS.challenge) G.setLamp("idle"); }
    if (MS.lock && !MS.challenge && G.lamp === "idle") G.setLamp("alarm");
    if (!MS.lock && !MS.challenge && (G.lamp === "alarm" || G.lamp === "deny") && MS.lampT <= 0) G.setLamp("idle");
  }
  /* HE LIVES HERE NO MORE. A man who has just lost the office stands in somebody else's house, past every gate that would have
     stopped him. The guard nearest to him says so, and goes on up the city's own ladder for a man where he may not be
     (city/ladder.js "trespass"): asked, told, told for the last time. Whoever walks towards the gate is let walk. Whoever stays
     is taken by the arm and led out by the police's own arrest, as any private man would be: one star, a fine, the street. */
  const OUT = { t: 0, d: null, still: 0, asker: null, sent: null, sentT: 0 };
  const OUT_LINES = { demand: ["Sir, I'm sorry. You can't stay here."], warn: ["The gate is that way, sir. Please."], show: ["Sir. Last time. Walk out, or I walk you out."], act: ["That's it. Hands behind your back, sir."], comply: ["Thank you, sir."], backoff: ["Easy. Easy, sir."], gaveup: ["I'll get somebody."] };
  // nobody of theirs is near him (his own detail has gone with the office): one of the gate comes in for him, and goes back after
  function sendOne(P) {
    const O = CBZ.presidentOffice; if (!O || !O.walkHouse) return;
    if (!OUT.sent || OUT.sent.dead) {
      let b = null, bd = 1e9; for (let i = 0; i < MS.units.length; i++) { const u = MS.units[i], q = u.ped; if (!q || fallen(q) || (u.role !== "gate" && u.role !== "patrol") || u.inbound || u.mate || q.rage || q._order || (q._subornT || 0) > 0) continue; const e = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z); if (e < bd) { bd = e; b = q; } }
      OUT.sent = b; OUT.sentT = 0; if (!b) return; stopTravel(b); release(b); disengage(b);
    }
    if (clock < OUT.sentT) return; OUT.sentT = clock + 6;
    const q = OUT.sent, dx = q.pos.x - P.pos.x, dz = q.pos.z - P.pos.z, l = hyp(dx, dz, 0, 0) || 1;
    if (!(O.walkInfo && O.walkInfo(q)) || !OUT.to || hyp(OUT.to.x, OUT.to.z, P.pos.x, P.pos.z) > 6) { OUT.to = { x: P.pos.x, z: P.pos.z }; const at = function (k) { return { x: P.pos.x + dx / l * k, y: P.pos.y || 0, z: P.pos.z + dz / l * k }; }; O.walkHouse(q, at(1.6), { tag: "see-out", speed: 2.4 }) || O.walkHouse(q, at(0), { tag: "see-out", speed: 2.4 }); }
  }
  function sendHome() {
    const q = OUT.sent, O = CBZ.presidentOffice; if (!q) return; if (q.dead) { OUT.sent = null; return; }
    let u = null; for (let i = 0; i < MS.units.length; i++) if (MS.units[i].ped === q) u = MS.units[i];
    if (!u || q._ladder || handsOn(q)) { if (!u) OUT.sent = null; return; }
    if (hyp(q.pos.x, q.pos.z, u.x, u.z) < 9 || !O || !O.walkHouse) { if (O && O.walkCancel) O.walkCancel(q); q.controlled = false; OUT.sent = null; return; }
    if (clock >= OUT.sentT) { OUT.sentT = clock + 6; if (!(O.walkInfo && O.walkInfo(q))) O.walkHouse(q, { x: u.x, y: u.y || 0, z: u.z }, { tag: "see-out", speed: 1.8 }); }
  }
  function seeOut(dtScan) {
    const Pz = pres(), P = CBZ.player, G = MS.sec && MS.sec.gate, L = CBZ.cityLadder, g = CBZ.game || {};
    const here = !!(Pz && Pz.former && Pz.former() && P && !P.dead && G && L && Pz.inHouse && Pz.inHouse(P.pos.x, P.pos.z));
    if (!here || MS.overrun || (CBZ.presStorm && CBZ.presStorm.active && CBZ.presStorm.active())) { if (OUT.asker && OUT.asker._ladder && L) L.cancel(OUT.asker); OUT.t = 0; OUT.d = null; OUT.still = 0; OUT.asker = null; if (OUT.sent) sendHome(); return; }
    const d = hyp(P.pos.x, P.pos.z, G.arch.x, G.arch.z); OUT.t += dtScan;
    // (four metres nearer to the gate, by whatever door and stair: he is going)
    if (OUT.d == null || d < OUT.d - 1.2) { OUT.d = d; OUT.still = 0; } else { OUT.still += dtScan; if (d > OUT.d + 6) OUT.d = d; }
    if (OUT.t < 12 || OUT.still < 6 || inHands() || MS.challenge || MS.gateHostile || (g.wanted | 0) >= 2 || (OUT.asker && OUT.asker._ladder)) return;
    let best = null, bd = 30; const A = CBZ.cityPeds || [];
    for (let i = 0; i < A.length; i++) { const q = A[i]; if (!q || q.dead || q.ko > 0 || q.rage || q._ladder || q._order || q._carries || !q.pos || !(q._protUnit || q.kind === "security" || q.kind === "cop") || q._protRole === "counter-sniper" || Math.abs((q.pos.y || 0) - (P.pos.y || 0)) > 2.4) continue; const e = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z); if (e < bd) { bd = e; best = q; } }
    // (whoever is on his way to him goes on; somebody else speaks when he stands near, with no wall between)
    const Y = (P.pos.y || 0) + 1.25, clear = function (q) { return !CBZ.wallBetween || !CBZ.wallBetween(q.pos.x, q.pos.z, P.pos.x, P.pos.z, Y); };
    const S = OUT.sent; if (S && !S.dead && !(best && best !== S && bd < 6 && clear(best))) { best = S; bd = hyp(S.pos.x, S.pos.z, P.pos.x, P.pos.z); if (Math.abs((S.pos.y || 0) - (P.pos.y || 0)) > 2.4) bd = 99; }
    if (!best || bd > 9 || !clear(best)) { sendOne(P); return; }
    if (CBZ.presidentOffice && CBZ.presidentOffice.walkCancel) CBZ.presidentOffice.walkCancel(best);
    const going = function () { return OUT.still < 1.5; };
    stopTravel(best); release(best); disengage(best);
    const e = L.begin(best, "trespass", { patience: [6, 7, 7], lines: OUT_LINES, start: OUT.told ? "warn" : null, hard: false, coward: false,
      inside: function () { return !!(Pz.former() && Pz.inHouse(P.pos.x, P.pos.z)) && !going(); },
      onAct: function (q, r) {
        if (r.act === "beat" || r.act === "shoot") return false;                 // (he hit him, or drew: that is another matter)
        if (CBZ.cityCrime) { try { CBZ.cityCrime(20, { x: P.pos.x, z: P.pos.z, type: "trespass", instant: true }); } catch (er) {} }
        if (CBZ.cityArrestTake) { try { CBZ.cityArrestTake(q, { violent: false, surrender: true }); } catch (er) { console.error("[see out]", er); } }
        return true;
      },
      onEnd: function () { OUT.asker = null; OUT.still = 0; } });
    if (e) { OUT.asker = best; OUT.told = true; }
  }
  function refreshHostiles(site) {
    const H = MS.hostiles; H.length = 0;
    const peds = CBZ.cityPeds || [];
    const cx = site.cx, cz = site.cz;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || friendly(p)) continue;
      if (!(broken(p) || p.rampage || p.organization === "cell" || (p.armed && p.rage && (p.rage._protUnit || p.rage._powerOf || p.rage === PRESBODY.b)))) continue;
      if (hyp(p.pos.x, p.pos.z, cx, cz) > 420) continue;
      H.push(p);
      if (H.length >= 24) break;
    }
  }

  // ------------------------------------------------------------
  //  THE THREAT SCAN (4 Hz) around a principal body.
  // ------------------------------------------------------------
  const PRESBODY = { b: null };
  function scanThreats(ps, body, isPlayerPrincipal, det) {
    const bx = body.pos.x, bz = body.pos.z; ps.body = body;
    // (a) what was heard
    for (let i = 0; i < NOISE.length; i++) {
      const n = NOISE[i];
      if (clock - n.t > 1.3 || n.t < (ps.quietFrom || -1e9)) continue;
      const d = hyp(n.x, n.z, bx, bz);
      if (n.blast) { if (d < 70) raise(ps, 2, "explosion", n.x, n.z, null, false); continue; }
      if (d > GUNFIRE_R) continue;
      const off = n.off;
      // HIS OWN PEOPLE'S SHOTS ARE NOT A THREAT. The detail (or a soldier, a
      // cop) firing is either at a threat the scan already sees by itself, or
      // at a man the President ordered taken down. Raising "gunfire" off them
      // kept the posture at alert, and every agent re-drew on "ward", for as
      // long as anyone on his side kept shooting and 30 s past it.
      if (off && (off === body || friendly(off))) continue;
      if (isPlayerPrincipal && off && isPlayerBody(off)) continue;   // his own shots
      if (n.loud < 1.15 && !off) continue;
      const hostile = !!(off && (!isPlayerBody(off) || n.loud >= 1.15));
      raise(ps, d < 25 ? 2 : 1, "gunfire", n.x, n.z, off, hostile);
    }
    // (a2) what his agents themselves heard and saw (CBZ.brain.perception: the
    //      city's gunshots reach every registered body in earshot, walls
    //      halve it) and who an agent's awareness meter filled on
    const Br = CBZ.brain, DBk = ps._dbKey && DB() ? DB().detail(ps._dbKey) : null;
    if (DBk) {
      if (Br && Br.memory && typeof Br.memory.heard === "function" && typeof Br.now === "function") {
        const tn = Br.now();
        for (let i = 0; i < DBk.roster.length; i++) {
          let h = null;
          try { h = Br.memory.heard(DBk.roster[i]); } catch (e) { h = null; }
          if (!h || tn - h.t > 1.3 || h.t < (ps.quietFromBr || -1e9)) continue;
          if (h.kind !== "gunshot" && h.kind !== "explosion") continue;
          const d = hyp(h.x, h.z, bx, bz);
          if (h.kind === "explosion") { if (d < 70) raise(ps, 2, "explosion", h.x, h.z, null, false); continue; }
          if (d > GUNFIRE_R) continue;
          const off = h.source || null;
          if (off && (off === body || friendly(off) || (isPlayerPrincipal && isPlayerBody(off)))) continue;
          raise(ps, d < 25 ? 2 : 1, "gunfire", h.x, h.z, off, !!off);
          break;
        }
      }
      const sp = DBk.spotted;
      if (sp && !sp.dead && sp.pos && !friendly(sp) && !(isPlayerPrincipal && isPlayerBody(sp))) {
        raise(ps, 1, "drawn weapon", sp.pos.x, sp.pos.z, sp, !!(sp.rage || sp.rampage));
      }
    }
    // (b) who is standing near him with what
    const peds = CBZ.cityPeds || [];
    let crowd = 0;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p === body) continue;
      const dx = p.pos.x - bx, dz = p.pos.z - bz;
      if (dx > GUNFIRE_R || dx < -GUNFIRE_R || dz > GUNFIRE_R || dz < -GUNFIRE_R) continue;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < 5 && !p._protUnit && !p._powerOf) crowd++;
      if (p.restraint || friendly(p)) continue;
      const atHim = p.rage === body || (p.rage && (p.rage._protUnit === det || p.rage._powerOf));
      if (p._stormer && !broken(p) && !atHim) { raise(ps, 1, "gate breach", p.pos.x, p.pos.z, p, false); continue; }
      if (p._stormer || p.rampage || p.organization === "cell" || atHim) {
        if (p.armed || p._stormIn) raise(ps, d < 30 ? 2 : 1, "armed attacker", p.pos.x, p.pos.z, p, true);
        else if (d < 14 || p._stormer) raise(ps, 1, p._stormer ? "gate breach" : "attacker", p.pos.x, p.pos.z, p, true);
      } else if (p.armed && d < DRAWN_R && (p.state === "fight" || p.state === "confront")) {
        raise(ps, 1, "drawn weapon", p.pos.x, p.pos.z, p, false);
      }
    }
    ps._crowd = crowd;
    // (c) the player, when he is not the man being protected
    if (!isPlayerPrincipal) {
      const P = CBZ.player, pa = playerActor();
      if (P && !P.dead && pa) {
        const d = hyp(P.pos.x, P.pos.z, bx, bz);
        if (d < 70) {
          if (playerAimsAt(body)) raise(ps, 2, "weapon aimed", P.pos.x, P.pos.z, pa, true);
          else if (d < DRAWN_R && CBZ.cityHasGun && CBZ.cityHasGun()) {
            raise(ps, 1, "drawn weapon", P.pos.x, P.pos.z, pa, ((CBZ.game && CBZ.game.wanted) | 0) >= 3);
          }
          if (MS.gateHostile === pa && d < 60) raise(ps, 1, "gate breach", P.pos.x, P.pos.z, pa, true);
        }
      }
    }
    // (d) he was hit
    if (!isPlayerPrincipal) {
      if (ps.hpMemo != null && body.hp < ps.hpMemo - 0.25) raise(ps, 2, "principal hit", bx, bz, ps.threat, !!ps.threat);
      ps.hpMemo = body.hp;
    } else {
      const P = CBZ.player;
      if (ps.hpMemo != null && P.hp < ps.hpMemo - 3 && ps.posture !== "normal") raise(ps, 2, "principal hit", bx, bz, ps.threat, !!ps.threat);
      ps.hpMemo = P.hp;
    }
  }

  // ------------------------------------------------------------
  //  THE PANIC PROTOCOL — what a posture change DOES.
  // ------------------------------------------------------------
  // The words (who shouts "Gun!", the CP's "Sir, with me") are the detail
  // brain's: one shout per event from the man who saw it, after his own
  // reaction time, never a chorus. This file only moves the PRINCIPAL.
  const EV = { ped: null, pin: null, phase: null, t: 0 };   // the NPC president's run inside
  function onPosture(ps, body, isPlayerPrincipal) {
    emitPres("security", { level: ps.posture, reason: ps.reason || null, at: { x: ps.at.x, z: ps.at.z } });
    if (ps.posture !== "evac") return;
    // EVAC: whoever owns his body right now takes him out of here
    const now = publicNow();
    if (now && CBZ.presidentPublic && typeof CBZ.presidentPublic.evacuate === "function") {
      try { CBZ.presidentPublic.evacuate(ps.reason || "security", ps.at); return; } catch (e) {}
    }
    const mc = motorcadeLive();
    if (mc && CBZ.motorcade && typeof CBZ.motorcade.evacuate === "function") {
      const riding = isPlayerPrincipal ? (mc.principal === "player" || isPlayerBody(mc.principal)) : (mc.principal && mc.principal !== "player" && !isPlayerBody(mc.principal));
      if (riding) { try { CBZ.motorcade.evacuate(ps.reason || "security"); return; } catch (e) {} }
    }
    if (!isPlayerPrincipal) startNpcEvac(body);
  }
  function startNpcEvac(ped) {
    const site = MS.site, sec = MS.sec;
    if (!ped || !sec || !sec.safe || !sec.doors.mansion) return;
    if (EV.ped === ped && EV.phase) return;
    EV.ped = ped; EV.pin = ped.staffPost || EV.pin || (site && site.seatPoint ? { x: site.seatPoint.x, z: site.seatPoint.z, face: site.seatPoint.face } : null);
    ped.staffPost = null; ped.controlled = true; ped.state = "walk"; EV.phase = "door"; EV.t = 0;
  }
  function driveNpcEvac(dt, ps) {
    const p = EV.ped;
    if (!p || !EV.phase) return;
    if (p.dead || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0)) { EV.ped = null; EV.phase = null; return; }
    if (PRESBODY.b !== p) { stopTravel(p); EV.ped = null; EV.phase = null; EV.pin = null; return; }        // (he is President no more: nobody brings him back to that desk)
    const sec = MS.sec; if (!sec || !sec.doors.mansion) { EV.phase = null; return; }
    /* INTO THE HOUSE, BY ITS OWN WAYS. This ran him at the Mansion's front door in a
       straight line from wherever he was: from his desk upstairs in the West Wing
       he ended in a corner of the corridor, seventeen metres off, and stood there
       (tools/president-storm-check.mjs, other). A man who is indoors already stays
       where he is, with his guards round him. */
    EV.t += dt;
    if (EV.phase === "door") {
      const bld = houseAt(p.pos.x, p.pos.z);
      if (bld) { stopTravel(p); EV.phase = "hold"; EV.t = 0; }
      else if (travel(p, sec.safe.x, sec.safe.z, 0.14, true, dt, null) < 1.2 || EV.t > 60) { stopTravel(p); EV.phase = "hold"; EV.t = 0; }
    } else if (EV.phase === "hold") {
      release(p); p.state = "idle"; p.speed = 0; setTarget(p, p.pos.x, p.pos.z);
      if (ps.posture === "normal") { EV.phase = "return"; EV.t = 0; }
    } else if (EV.phase === "return") {
      const pin = EV.pin;
      if (!pin) { EV.phase = null; EV.ped = null; return; }
      if (travel(p, pin.x, pin.z, pin.y != null ? pin.y : p.pos.y || 0, false, dt, pin.face) < 0.8 || EV.t > 90) {
        stopTravel(p); release(p);
        p.staffPost = { x: pin.x, z: pin.z, face: pin.face };
        p.state = "idle"; p.speed = 0;
        EV.phase = null; EV.ped = null; EV.pin = null;
      }
    }
    if (EV.phase && EV.phase !== "hold" && EV.phase !== "return" && ps.posture !== "evac" && ps.posture !== "alert") EV.phase = "return";
  }
  // ------------------------------------------------------------
  //  THE DETAIL BRAIN'S INPUTS. One env object per detail key (reused, no
  //  per-frame allocation): the posture record, the threat, the crowd, and
  //  the hooks the brain calls back into this file with (engage/disengage
  //  are the city's own combat fields; busy() keeps it off a body that is
  //  fighting or held by boarding.js).
  // ------------------------------------------------------------
  const ENVS = {};
  const GUN_REASONS = { gunfire: 1, explosion: 1, "armed attacker": 1, "weapon aimed": 1, "drawn weapon": 1,
    "counter-sniper fire": 1, "long gun": 1, "armed at the gate": 1, "principal hit": 1, assassination: 1, lockdown: 1,
    attack: 1, "attack at the gate": 1 };
  function busyUnit(q) {
    if (!q || q.dead || q._errand) return true;
    if (CBZ.boardingHolds && CBZ.boardingHolds(q)) return true;
    if (q.state === "fight" && q.rage && !q.rage.dead) return true;
    if (q.state === "confront" && q._powerOf) return true;          // power.js's drawn stage owns him
    return false;
  }
  function envFor(ps, principal, key) {
    let e = ENVS[key];
    if (!e) {
      e = ENVS[key] = {
        posture: "normal", threat: null, threatAt: { x: 0, z: 0 }, hostile: false, crowd: 0, door: false, peds: null,
        friendly: friendly, busy: busyUnit, engage: engage, disengage: disengage,
      };
    }
    if (ps) ps._dbKey = key;                     // scanThreats reads the agents' own ears
    const t = ps && ps.threat && !ps.threat.dead ? ps.threat : null;
    const own = isPlayerBody(principal);
    e.posture = ps ? ps.posture : "normal";
    // the man being protected is never the target of his own detail
    e.threat = t && !(own && isPlayerBody(t)) ? t : null;
    e.hostile = !!(ps && ps.hostile && e.threat) && !floorsApart(principal, e.threat);      // (nobody of theirs goes after a man on another floor: they stay round him)
    // is the posture about a gun? (the detail brain draws in alert / hold
    // only then; an unarmed gate breach is a tight formation, not drawn guns)
    e.gun = !!(ps && ps.posture !== "normal" && GUN_REASONS[ps.reason]);
    e.threatAt.x = ps ? ps.at.x : 0; e.threatAt.z = ps ? ps.at.z : 0;
    // HANDS, NOT GUNS: nobody ducks from a fist and nobody draws for one (city/handsoff.js says when it is more than that)
    const H = CBZ.handsOff ? CBZ.handsOff.of(key) : null;
    // (one man with nothing in his hands is the same; and it stays a matter of fists until it is over)
    const shot = e.hot = hot(ps);
    const bare = !!t && !t.armed && !t.inCar && !(isPlayerBody(t) && CBZ.cityHasGun && CBZ.cityHasGun()) && !t.armyUnit;
    if (ps) ps._bare = !shot && ps.posture !== "normal" && (!!H || bare || !!ps._bare);
    e.fists = !shot && (!!H || !!(ps && ps._bare));
    e.deadly = !!H && H.level >= 2;
    if (e.fists && !e.deadly && (ps.reason === "principal hit" || ps.reason === "attacker" || ps.reason === "gate breach")) e.gun = false;
    e.crowd = ps ? (ps._crowd | 0) : 0;
    e.door = !!(principal && principal.pos && nearDoor(principal.pos.x, principal.pos.z));
    e.peds = CBZ.cityPeds || null;
    e.also = own ? null : playerActor();          // they look at YOU too, when you are not the man
    if (e.hostile && !H && clock - (e.handsT || -9) > 0.25) { e.handsT = clock; seize(key, e.threat, principal); }
    return e;
  }
  // an officeholder's detail (officials.js) gets its own posture record,
  // scanned at 4 Hz like the President's
  function escortPosture(detail, principal) {
    let ps = detail._ps;
    if (!ps) ps = detail._ps = newPosture("det:" + detail.id);
    ps._body = principal;
    return ps;
  }
  function scanEscorts(sd) {
    const S = state();
    for (const id in S.details) {
      const d = S.details[id], ps = d._ps;
      if (!ps || !ps._body || ps._body.dead) continue;
      scanThreats(ps, ps._body, false, d.id);
      settle(ps, sd, 0);
    }
  }

  // power.js's ring around an NPC President. Its slots are the detail
  // brain's now, in EVERY posture (power.js recomputed them each frame off
  // his raw heading, which swung the whole ring on every turn): a cop in the
  // ring is walked by police.js's post brain to the smoothed slot the brain
  // writes into his `_post`; a private guard is walked by the brain itself
  // (power.js skips any guard stamped `_detailBrain`).
  const _ring = [];
  function driveRing(ped, ps, dt) {
    const B = DB(); if (!B || !CBZ.powerGuardsOf) return;
    let guards = null;
    try { guards = CBZ.powerGuardsOf(ped); } catch (e) { guards = null; }
    _ring.length = 0;
    if (guards) for (let i = 0; i < guards.length; i++) { const q = guards[i]; if (q && !q.dead && (q._post || !q._powerCop)) _ring.push(q); }
    if (!_ring.length && houseAt(ped.pos.x, ped.pos.z)) { homeMen(ped, dt); if (CBZ.handsOff) CBZ.handsOff.step("pres:npc", ped, _ring, dt, HANDS); return; }
    if (CBZ.handsOff) CBZ.handsOff.step("pres:npc", ped, _ring, dt, HANDS);
    B.escort("pres:npc", ped, _ring, dt, envFor(ps, ped, "pres:npc"));
  }
  /* AT HOME his men are the ones posted on his floor (city/occupy.js): they are
     the ring. Whoever had to leave his post, for the nuclear briefcase or for
     somebody's hands on the President, walks back to it afterwards. */
  const HOME = { t: 0, L: [] };
  function homeMen(ped, dt) {
    if (clock >= HOME.t) {
      HOME.t = clock + 1; const C = CBZ.cityPeds || [], y = ped.pos.y || 0; HOME.L.length = 0;
      for (let i = 0; i < C.length; i++) { const q = C[i]; if (q && !q.dead && q.pos && q.job === "secret service" && !q._protUnit && !q._motorcade && (q._errHome || Math.abs((q.pos.y || 0) - y) < 1.6) && hyp(q.pos.x, q.pos.z, ped.pos.x, ped.pos.z) < 45) HOME.L.push(q); }
    }
    for (let i = 0; i < HOME.L.length; i++) {
      const q = HOME.L[i]; if (!q || q.dead) continue; _ring.push(q);
      const h = q._errHome; if (!h || q._errand || q._ho || q.rage || q.ko > 0 || q._order || !h.staff) continue;
      if (hyp(q.pos.x, q.pos.z, h.x, h.z) < 0.6 && Math.abs((q.pos.y || 0) - h.y) < 1.2) { stopTravel(q); q.staffPost = h.staff; q._errHome = null; q.controlled = h.ctl; }
      else travel(q, h.x, h.z, h.y, false, dt, h.staff.face);
    }
  }
  // the SAME brain for any power.js principal's ring (a hitman target's
  // bodyguards): agency.js calls CBZ.protection.guardRing(principal, dt, ps?)
  // `members`: the caller's OWN close-protection men, for a detail power.js
  // did not raise (city/hitman_m_army.js walks a thirty-man detail's inner
  // ring on this). `posture.reason` says whether the posture is about a gun
  // (GUN_REASONS), which is what makes the ring draw.
  function guardRing(principal, dt, posture, members) {
    const B = DB(); if (!B || !principal || principal.dead || (!members && !CBZ.powerGuardsOf)) return null;
    let guards = members || null;
    if (!guards) { try { guards = CBZ.powerGuardsOf(principal); } catch (e) { guards = null; } }
    const L = [];
    if (guards) for (let i = 0; i < guards.length; i++) { const q = guards[i]; if (q && !q.dead) L.push(q); }
    const key = "ring:" + (principal._sid || principal.name || "p");
    let ps = principal._protPs;
    if (!ps) ps = principal._protPs = newPosture(key);
    if (posture) {
      ps.posture = posture.posture || "normal"; ps.threat = posture.threat || null; ps.hostile = !!posture.hostile;
      if (posture.at) { ps.at.x = posture.at.x; ps.at.z = posture.at.z; }
      if (posture.reason !== undefined) ps.reason = posture.reason;
    }
    return B.escort(key, principal, L, dt, envFor(ps, principal, key), { small: true });
  }

  // ------------------------------------------------------------
  //  THE PLAYER'S DETAIL — who is on the formation this frame. Drives a
  //  protection record's own bodies (the President's off_<seat>, or the
  //  player's hired detail) around the PLAYER. Special cases stay here (he
  //  is driving, he is indoors at his desk, an agent is on another floor or
  //  hopelessly far); everyone else is handed to the detail brain.
  // ------------------------------------------------------------
  const PSTATE = { px: 0, pz: 0, speed: 0, init: false };
  // his speed only (the counter-snipers read it: a running man is a hard shot)
  function trackPlayer(P, dt) {
    if (!PSTATE.init) { PSTATE.px = P.pos.x; PSTATE.pz = P.pos.z; PSTATE.init = true; }
    const dx = P.pos.x - PSTATE.px, dz = P.pos.z - PSTATE.pz;
    const inst = dt > 0 ? Math.sqrt(dx * dx + dz * dz) / dt : 0;
    PSTATE.speed += (Math.min(inst, 20) - PSTATE.speed) * Math.min(1, dt * 6);
    PSTATE.px = P.pos.x; PSTATE.pz = P.pos.z;
    P._protSpeed = PSTATE.speed;
  }
  function playerHeading(P) {
    const B = DB(), D = B && (B.detail("player:pres") || B.detail("player:hired"));
    if (D) return D.h;
    const a = playerActor();
    return a && a.group ? a.group.rotation.y : 0;
  }
  function inRect(r, x, z, m) { return x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m; }
  function indoorBuilding(P) {
    const sec = MS.sec; if (!sec || !sec.footprints) return null;
    for (let i = 0; i < sec.footprints.length; i++) if (inRect(sec.footprints[i], P.pos.x, P.pos.z, -0.3)) return sec.footprints[i].name;
    return null;
  }
  function doorPost(name, k) {
    const d = MS.sec && MS.sec.doors[name]; if (!d) return null;
    const side = (k % 2) ? 1 : -1, lat = (1.4 + (k >> 1) * 1.5) * side;
    return { x: d.x - d.nx * 3.4 + (-d.nz) * lat, z: d.z - d.nz * 3.4 + d.nx * lat, y: 0, face: Math.atan2(-d.nx, -d.nz) };
  }
  function nearDoor(x, z) {
    const sec = MS.sec; if (!sec) return false;
    for (const k in sec.doors) { const d = sec.doors[k]; if (hyp(d.x, d.z, x, z) < 4.0) return true; }
    return false;
  }
  /* THE OFFICE DOOR, BOTH SIDES. The pair used to stand 0.4 m behind the
     Oval Office's door line, in the outer office, either side of the jamb:
     from the Resolute desk (where a President starts) the wall hid both of
     them, and the man in the chair sat alone with "no security". Now one
     stands INSIDE the office by its door, in sight of the desk, watching
     the room, and one holds the outer office side.
     Worked in the room's own approach frame (president_office.js reads the
     same one): entry point, n into the room toward the desk, t across it,
     depth = 2A and span = 2B of the oval. The inside post is beside the
     staff's own door (landmarks.staffDoor) on the side AWAY from the room's
     centre (the staff's aisle runs toward it), clamped inside the oval wall
     with half a metre to spare; the arrival portal stands in for the staff
     door in the plain-office fallback. Returns {x, z, y, face} or null. */
  /* NOBODY STANDS IN THE DOORWAY OR ON THE AISLE. The Oval Office's door is
     a 1.2 m opening with a short vestibule behind it, and the staff aisle runs
     from it across the room; both posts came out on that walking line
     (measured: the inside agent 0.56 m from the vestibule's mouth, the outside
     one 0.9 m off the approach): every visitor, every aide and the Chief of
     Staff walked into a posted man and stood in the outer office for good.
     A post nearer than a metre to the line people walk (the office's own
     doorway(): out2 -> door -> inside, then the room's staff aisle) moves to
     the nearest spot off it where a man can stand, on its own side of the
     door (in the office for the inside post, in the outer office for the
     other). */
  function clearOfDoorway(post, inside) {
    const O = CBZ.presidentOffice, D = O && O.doorway ? O.doorway() : null;
    if (!post || !D) return post;
    const rooms = CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : [];
    let lm = null, ap = null;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].key === "ovaloffice") { lm = rooms[i].landmarks; ap = rooms[i].approach; break; }
    // inside the oval itself (not the study behind the wall beside the door)
    const inside_ = function (x, z) { return inOval(ap, x, z, 0.86); };
    const line = [D.out2, D.door, D.inside];
    if (lm && lm.staffAisle0 && lm.staffAisle1) {
      const d0 = Math.hypot(lm.staffAisle0.x - D.inside.x, lm.staffAisle0.z - D.inside.z), d1 = Math.hypot(lm.staffAisle1.x - D.inside.x, lm.staffAisle1.z - D.inside.z);
      line.push(d0 <= d1 ? lm.staffAisle0 : lm.staffAisle1, d0 <= d1 ? lm.staffAisle1 : lm.staffAisle0);
    }
    const NEED = 1.05;
    const off = function (x, z) {
      let m = 1e9;
      for (let i = 0; i < line.length - 1; i++) {
        const A = line[i], B = line[i + 1], ux = B.x - A.x, uz = B.z - A.z, L2 = ux * ux + uz * uz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - A.x) * ux + (z - A.z) * uz) / L2));
        m = Math.min(m, Math.hypot(x - A.x - ux * t, z - A.z - uz * t));
      }
      return m;
    };
    // the side of the door: outward along (ox, oz) is the outer office
    const side = function (x, z) { return (x - D.door.x) * D.ox + (z - D.door.z) * D.oz; };
    if (off(post.x, post.z) >= NEED && (inside ? side(post.x, post.z) < -0.3 && inside_(post.x, post.z) : side(post.x, post.z) > 0.3)) return post;
    let best = null, bd = 1e9;
    for (let dx = -3; dx <= 3.001; dx += 0.25) for (let dz = -3; dz <= 3.001; dz += 0.25) {
      const x = post.x + dx, z = post.z + dz, d = dx * dx + dz * dz;
      if (d >= bd) continue;
      if (inside ? (side(x, z) > -0.6 || !inside_(x, z)) : side(x, z) < 0.6) continue;
      if (off(x, z) < NEED || !standable(x, z, post.y)) continue;
      best = { x: x, z: z, y: post.y, face: post.face }; bd = d;
    }
    return best || post;
  }
  const _stand = [];
  function standable(x, z, y, list) {
    const r = 0.45, L = list || (CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered(x, z, r, _stand) : CBZ.colliders || []);
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c || c.maxX < x - r || c.minX > x + r || c.maxZ < z - r || c.minZ > z + r) continue;
      if (c._bd) continue;                                  // a door leaf swings
      const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
      if (y1 < y + 0.25 || y0 > y + 1.7) continue;
      return false;
    }
    return true;
  }
  const DOORPOST_MEMO = {};
  function officeDoorPost(room, inside) {
    const p = officeDoorPost0(room, inside);
    if (!p) return p;
    const k = (inside ? "i" : "o") + Math.round(p.x * 10) + ":" + Math.round(p.z * 10) + ":" + Math.round(p.y * 10);
    if (DOORPOST_MEMO[k]) return DOORPOST_MEMO[k];
    const O = CBZ.presidentOffice;
    if (!(O && O.doorway && O.doorway())) return p;        // the office is not built yet: ask again later
    return (DOORPOST_MEMO[k] = clearOfDoorway(p, inside));
  }
  function officeDoorPost0(room, inside) {
    if (!room || !room.approach || !room.landmarks || !room.landmarks.arrivalPortal) return null;
    const A2 = room.approach, ap = room.landmarks.arrivalPortal, y = room.floorY || 0;
    if (!inside) {
      const x = ap.x - A2.nx * 1.0 + A2.tx * 0.9, z = ap.z - A2.nz * 1.0 + A2.tz * 0.9;
      return { x: x, z: z, y: y, face: Math.atan2(-A2.nx, -A2.nz) };
    }
    const base = room.landmarks.staffDoor || ap;
    const halfD = Math.max(1.5, (A2.depth || 6) / 2), halfS = Math.max(1.5, (A2.span || 6) / 2);
    const bx = base.x - A2.x, bz = base.z - A2.z;
    let u = bx * A2.nx + bz * A2.nz;                  // metres in from the entry
    const v0 = bx * A2.tx + bz * A2.tz;               // metres across from the centre line
    u = Math.min(Math.max(u, 1.3), 2 * halfD - 1.3);
    // how far across the oval reaches at that depth, less the wall's margin
    const du = (u - halfD) / halfD;
    const reach = halfS * Math.sqrt(Math.max(0, 1 - du * du)) - 0.55;
    const s = v0 >= 0 ? 1 : -1;
    let v = v0 + s * 0.9;
    if (Math.abs(v) > reach) v = (Math.abs(v0) + 0.5 <= reach) ? s * reach : v0 - s * 0.9;   // no room by the wall: the room side
    if (Math.abs(v) > reach) v = Math.max(-reach, Math.min(reach, v));
    const x = A2.x + A2.nx * u + A2.tx * v, z = A2.z + A2.nz * u + A2.tz * v;
    const cx = A2.x + A2.nx * halfD, cz = A2.z + A2.nz * halfD;
    return { x: x, z: z, y: y, face: Math.atan2(cx - x, cz - z) };
  }
  // one of the pair has walked to his door post: he stands on it
  function standOfficePost(q, post, tag) {
    if (CBZ.cityFloorPed) { try { CBZ.cityFloorPed(q, post.y); } catch (e) {} }
    release(q);
    q._protIndoor = tag; q.staffPost = { x: post.x, z: post.z, face: post.face };
    q.state = "idle"; q.speed = 0; q._boardRun = false;
  }
  function wantCount(det) { return Math.max(0, (det.memberCount | 0) + (det.standing | 0)); }

  /* ------------------------------------------------------------
     THE SHIFT. Owner (2026-10-09): "I keep killing all my security and they
     keep spawning in around me. That's not realistic." and (2026-12-22):
     "fixing random security spawn ins". Measured (tools/president-security-
     check.mjs, the President's day on the real estate): the old detail was
     bodies kept near him by moving them. An agent more than 45 m behind, or on
     another floor, was put down 18-32 m from him whenever neither end was on
     screen, so a man left at the Mansion stood beside him in town a second
     after he stepped out of a car, agents left upstairs were set down in mid
     air against the outside wall, and a fallen man's replacement never came.

     Now a detail is a FIXED ROSTER OF NAMED PEOPLE (svc.men), and each of them
     is always somewhere real:
       home   in the guard room (the Mansion's service hall; a hired man: at
              his firm), waiting to be sent
       car    on the road to the President, or running to a car because he was
              left behind: a place on the map moving at road pace. The car is
              real from the moment anybody could see it (THE TEAM CAR)
       foot   coming on foot, where no road goes
       out    in the world, in his own body: on post, walking to it, in the
              formation, in a seat
     and moves between them on his legs, by the stairs and doors, or in a car.
     Nobody is minted near you, moved up to you, or swapped for another man:
     the one question every arrival and departure asks is offstage() above.
       · THE OPENING SHIFT is the one time men are simply at their posts: when
         the run starts, or when the picture cuts (you were taken somewhere by
         a fade): they were there before you looked.
       · OUTRUN THEM and you are without cover. They say so, come after you at
         a run, and when you are out of reach they fetch a car and drive to you.
       · A MAN WHO FALLS is gone. The Service sends one from the standby shift
         (STANDBY men, two more a game day) after minutes: an attack's losses
         2-4 min, agents YOU killed 4-7. He walks out of the guard room, or
         comes by car. Killing one yourself is an act (politics.act "kill" by
         "self"): the Service's loyalty takes it. A sour Service sends one man
         where it owes more and says so; below SVC_REFUSE it sends nobody.
       · A SERVICE THAT NO LONGER BELIEVES IN HIM pulls men off (det.standing,
         politics.detailSize): they walk in to the guard room, off shift.
       · A hired man who dies is off your payroll; hire another.
     ------------------------------------------------------------ */
  const SVC_REFUSE = 15;              // Secret Service loyalty under which nobody is sent
  const SVC_GRUDGE = 35;              // under this the Service sends one man and says so
  const SVC_ATTACK_T = [120, 240];    // s: replacements after an attack's losses
  const SVC_SELF_T = [240, 420];      // s: after agents YOU killed
  const STANDBY = 4;                  // men on the standby shift
  const WORDS = ["Nobody", "One man", "Two men", "Three men", "Four men", "Five men", "Six men"];
  function ssLoyalty() {
    const PM = CBZ.politics;
    if (!PM || typeof PM.instLoyalty !== "function") return 85;
    try { const L = +PM.instLoyalty("ss"); return isFinite(L) ? L : 85; } catch (e) { return 85; }
  }
  function svcOf(det) {
    if (!det._svc) det._svc = { seed: (rng() * 0x7fffffff) | 0, serial: 0, men: [], standby: STANDBY, day: null, mustered: false, dueAt: null, selfKills: 0, pushDay: null };
    return det._svc;
  }
  function newMan(det, st, due) {
    const svc = svcOf(det), id = ++svc.serial;
    const m = { id: id, seed: (svc.seed + id * 7919) & 0x7fffffff, name: null, gender: null, hp: null, lead: false, met: false, rel: 0, st: st || "home", due: due || 0, ped: null };
    svc.men.push(m);
    return m;
  }
  function today() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  // the Director's voice: a line on the phone (people talk to you; no panel)
  function directorSays(line) {
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 3.2 }); return; } catch (e) {} }
    if (CBZ.city && CBZ.city.note) CBZ.city.note(line, 3);
  }
  // a man of the detail fell: off the roster, and the Service decides when
  // (and whether) to send the next
  function manLost(det, q, isPres) {
    const svc = svcOf(det), k = svc.men.indexOf(q._secMan);
    if (k >= 0) svc.men.splice(k, 1);
    q._secMan = null;
    if (!isPres) { det.memberCount = Math.max(0, det.memberCount - 1); return; }     // his wage stops
    const byYou = !!q._presByPlayer;
    if (byYou) {
      svc.selfKills++;
      // THE ACT (city/politics.js). presidency.js's kill-cause wrap reports
      // this death as well; politics counts a body once (_politicsCounted).
      const PM = CBZ.politics;
      if (PM && typeof PM.act === "function") { try { PM.act("kill", { target: q, by: "self" }); } catch (e) {} }
    }
    const span = byYou ? SVC_SELF_T : SVC_ATTACK_T;
    const at = clock + span[0] + rng() * (span[1] - span[0]);
    // the next man is sent once the LAST loss has been weighed: a later loss
    // never brings him sooner, and a killing of yours pushes him back
    svc.dueAt = svc.dueAt == null ? at : (byYou ? Math.max(svc.dueAt, at) : svc.dueAt);
  }
  // his opening shift is not at its posts yet (another machine's guests are guarded by the host: nothing to wait for there)
  function mustering() {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() || CBZ.player && CBZ.player.dead) return false;
    const cur = presCurrent(); if (!cur || cur.kind !== "player" || !cur.seatId) return false;
    const det = get("off_" + cur.seatId); return !(det && det._svc && det._svc.mustered);
  }
  function officeStillPlacing() {
    const PO = CBZ.presidentOffice;
    if (!PO || typeof PO.placing !== "function") return false;
    try { return !!PO.placing(); } catch (e) { return false; }
  }
  // the roster and the bodies agree: a body an owner took off the list (an
  // order, a plotter, a militia) is off the shift; one put on it is a man of it
  function reconcile(det) {
    const svc = svcOf(det), refs = det.memberPedRefs;
    for (let i = svc.men.length - 1; i >= 0; i--) {
      const m = svc.men[i];
      if (m.ped && refs.indexOf(m.ped) < 0) { if (m.ped._secMan === m) m.ped._secMan = null; svc.men.splice(i, 1); }
    }
    for (let i = 0; i < refs.length; i++) {
      const q = refs[i];
      if (q && !q.dead && (!q._secMan || svc.men.indexOf(q._secMan) < 0)) {
        const m = newMan(det, "out", 0);
        m.name = q.name || null; m.gender = q.gender || null; m.rel = 1; m.ped = q; q._secMan = m; q._navOk = true;
      }
    }
  }
  // his body is out of the world and he is on his way by car (or was swept by
  // a rebuild of the city: he is where he was, and comes again)
  function unbody(det, m, st) {
    const q = m.ped;
    if (q) {
      m.hp = q.hp; m.met = m.met || !!q.nameKnown;
      const i = det.memberPedRefs.indexOf(q); if (i >= 0) det.memberPedRefs.splice(i, 1);
      stopTravel(q); q._secMan = null; q._secCar = null;
      if (!q.dead) removePed(q);
    }
    m.ped = null; m.st = st; m.due = clock;
  }
  // THE OPENING SHIFT: at their posts, round him, or just through the door
  function musterPlace(det, P, isPres, i) {
    const ki = i - 1, bld = isPres ? indoorBuilding(P) : null;
    const s = bld ? station(P, bld, readOfficeRoom(), ki, i === 0) : null;
    if (s && offstage(s.x, s.z, s.y, true)) return s;
    if (s && (s.tag === "portal" || s.tag === "far")) {
      // his post by the desk is in plain view: he is the man coming in to take it
      const O = CBZ.presidentOffice, D = O && O.doorway ? O.doorway() : null;
      if (D && D.out2 && offstage(D.out2.x, D.out2.z, s.y, true)) return { x: D.out2.x, z: D.out2.z, y: s.y, face: s.face };
    }
    return s ? null : besideSpot(P, i);
  }
  // a spot a man could be standing on by him, out of your sight, on his floor
  // (only ever asked behind the curtain or on a cut)
  function besideSpot(P, i) {
    const y = P.pos.y || 0, a0 = (CBZ.cam && isFinite(CBZ.cam.yaw) ? CBZ.cam.yaw : playerHeading(P) + Math.PI) + (i || 0) * 0.9;
    for (let r = 2.6; r < 12; r += 1.6) for (let k = 0; k < 10; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;
      if (!walkableSpot(x, z, y) || taken(x, z)) continue;
      let g0 = y; if (CBZ.groundAt) { try { g0 = CBZ.groundAt(x, z, y + 0.4); } catch (e) { g0 = -99; } }
      if (Math.abs(g0 - y) > 0.5) continue;
      if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(x, y + 1.2, z, P.pos.x, y + 1.2, P.pos.z)) continue;
      if (offstage(x, z, y, false)) return { x: x, z: z, y: y, face: playerHeading(P) };
    }
    return null;
  }
  function taken(x, z) {
    const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (p && p.pos && !p.dead && Math.abs(p.pos.x - x) < 0.8 && Math.abs(p.pos.z - z) < 0.8) return true; }
    return false;
  }
  // 2 Hz: who is on the shift, and getting the ones at home out to him
  function tickShift(det, A, P, isPres) {
    const svc = svcOf(det), men = svc.men, target = wantCount(det), d = today();
    reconcile(det);
    if (svc.day == null) svc.day = d;
    if (d !== svc.day) {
      const days = Math.max(1, d - svc.day); svc.day = d;
      if (ssLoyalty() >= SVC_REFUSE) svc.standby = Math.min(STANDBY, svc.standby + days * 2);
      svc.selfKills = Math.max(0, svc.selfKills - days);
    }
    if (CBZ.citySpawnDraining || (isPres && MS.overrun)) return;               // (nobody is sent into a house full of people: those who are with him are those he has)
    if (!svc.mustered) {
      if (isPres && officeStillPlacing()) {                                     // he is still being shown to his desk
        if (svc.waitFrom == null) svc.waitFrom = clock;
        if (clock - svc.waitFrom < 6) return;
      }
      const want = svc.oldBooks != null ? Math.min(target, svc.oldBooks) : target;
      while (men.length < want) newMan(det, "home", 0);
      if (onCut()) for (let i = 0; i < men.length; i++) {
        if (men[i].ped) continue;
        const s = musterPlace(det, P, isPres, i);
        if (s) makeGuard(det, A, men[i], s.x, s.z, s.y || 0, s.face);
      }
      svc.mustered = true;
      return;
    }
    if (men.length > target) { standOneDown(det, svc); return; }
    if (men.length < target) {
      if (!isPres) while (men.length < target) newMan(det, "home", clock + 4);
      else sendRelief(det, svc, target - men.length, d);
    }
    // ---- out to him ----
    const home = isPres && onEstate(P.pos.x, P.pos.z, 12);
    const fast = !!(P.driving || P._vehicle || P._aircraft) || PSTATE.speed > 6;
    let ride = null;
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m.st === "foot") { const s = fast ? null : footSpot(P); if (s) { const q = makeGuard(det, A, m, s.x, s.z, 0, null, null, true); if (q) q._protInbound = clock; return; } continue; }
      if (m.st !== "home" || clock < m.due) continue;
      if (home && guardRoom()) {
        const s = roomSpot(); if (!s) continue;                                 // you are in there, or looking in: he waits
        const q = makeGuard(det, A, m, s.x, s.z, s.y, s.face, null, true);
        if (q) q._protInbound = clock;
        return;                                                                 // one at a time, through the door
      }
      if (home) { m.st = "foot"; continue; }
      if (!ride) ride = [];
      if (ride.length < 4) ride.push(m);
    }
    if (ride) { const o = homeOf(det, P, isPres); newCar(det, ride, o.x, o.z, 14); }
    // ---- he cannot get to him ---- (a fence, a roof, a shut yard). He gives
    // that way up: out of your sight for a good while and well away from you, he
    // is on his way round, and comes again from the house or by car
    for (let i = 0; i < men.length; i++) {
      const m = men[i], q = m.ped;
      if (!q || !q._protFar || held(q) || onCut()) { m.best = null; m.hid = 0; continue; }
      const gap = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) + Math.abs((q.pos.y || 0) - (P.pos.y || 0)) * 3;
      if (m.best == null || gap < m.best - 2 || PSTATE.speed > 1.5) { m.best = gap; m.bestT = clock; m.hid = 0; continue; }
      if (clock - m.bestT < 25) continue;
      m.hid = gap > LEAVE_AWAY && (offScreen(q.pos.x, q.pos.z, q.pos.y || 0) || hiddenBehind(q.pos.x, q.pos.z, q.pos.y || 0, true)) ? (m.hid || 0) + 0.5 : 0;
      if (m.hid < LEAVE_HIDDEN) continue;
      const x = q.pos.x, z = q.pos.z;
      m.best = null; m.hid = 0;
      if (home) { unbody(det, m, "home"); m.due = clock + 15; } else { unbody(det, m, "car"); newCar(det, [m], x, z, 14); }
      return;
    }
    // ---- left behind ---- (not on a cut: then they come with him, driveDetailAroundPlayer)
    if (onCut()) return;
    for (let i = men.length - 1; i >= 0; i--) {
      const m = men[i], q = m.ped;
      if (!q || held(q)) continue;
      if (home && onEstate(q.pos.x, q.pos.z, 12)) continue;                     // both at the house: he walks
      const gap = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z);
      if (gap < 110 || (gap < 150 && !fast)) continue;
      if (!offstage(q.pos.x, q.pos.z, q.pos.y || 0, (q.pos.y || 0) > 1 || !!houseAt(q.pos.x, q.pos.z))) continue;
      const x = q.pos.x, z = q.pos.z;
      unbody(det, m, "car");
      let c = null;
      for (let k = 0; k < CARS.length; k++) if (CARS[k].det === det && CARS[k].st === "away" && CARS[k].wait > 0 && CARS[k].men.length < 4) c = CARS[k];
      if (c) c.men.push(m); else newCar(det, [m], x, z, 14);
    }
  }
  // not to be sent round another way: under an order, in a fight, in a car, in
  // somebody's hands, or lying hurt in the street (he is where he fell until he
  // gets up or is taken to hospital)
  function held(q) {
    return !!(q.dead || q._order || q.rage || q._secCar || q.restraint || fallen(q) || (CBZ.boardingHolds && CBZ.boardingHolds(q)) || (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(q)));
  }
  function standOneDown(det, svc) {
    // the man still at home first, then the last on the list who is not the shift leader
    for (let i = svc.men.length - 1; i >= 0; i--) if (!svc.men[i].ped && svc.men[i].st === "home") { svc.men.splice(i, 1); return; }
    for (let i = svc.men.length - 1; i >= 0; i--) {
      const m = svc.men[i], q = m.ped;
      if (!q || q._order || q._protRole === "shift-leader" || q._secCar || (CBZ.boardingHolds && CBZ.boardingHolds(q))) continue;
      const k = det.memberPedRefs.indexOf(q); if (k >= 0) det.memberPedRefs.splice(k, 1);
      svc.men.splice(i, 1);
      unpostIndoor(q); disengage(q);
      leavePed(q, "protection:pulled");
      return;
    }
  }
  function sendRelief(det, svc, short, d) {
    if (svc.dueAt == null) svc.dueAt = clock + SVC_ATTACK_T[0] + rng() * (SVC_ATTACK_T[1] - SVC_ATTACK_T[0]);
    if (clock < svc.dueAt) return;
    const L = ssLoyalty();
    if (L < SVC_REFUSE) {
      // nobody comes; the Director says so, once a day
      if (svc.pushDay !== d) { svc.pushDay = d; directorSays("We're not sending more men to die, sir."); }
      svc.dueAt = clock + 600;
      return;
    }
    let n = Math.min(short, svc.standby);
    if (n <= 0) {
      if (svc.pushDay !== d) { svc.pushDay = d; directorSays("There's nobody left on standby, sir. More men come on tomorrow."); }
      svc.dueAt = clock + 120;
      return;
    }
    if (L < SVC_GRUDGE || svc.selfKills >= 2) {
      // a sour Service sends one man where it owes more, and says so
      if (svc.pushDay !== d) { svc.pushDay = d; directorSays(svc.selfKills >= 2 ? "We're not sending more men to die, sir. You get one." : "One agent, sir. That's all I can spare."); }
      n = 1;
    } else directorSays(WORDS[Math.min(n, 6)] + (n === 1 ? " is" : " are") + " on the way to you, sir.");
    svc.standby -= n;
    for (let i = 0; i < n; i++) newMan(det, "home", clock);
    svc.dueAt = svc.men.length < wantCount(det) ? clock + 60 + rng() * 60 : null;
  }
  // where this detail's men are when they are not with you
  function homeOf(det, P, isPres) {
    if (isPres && MS.sec && MS.sec.gate) return { x: MS.sec.gate.x, z: MS.sec.gate.z + 12 };
    const lots = (arena() && arena().shopLots) || [];
    let best = null, bd = 2500;
    for (let i = 0; i < lots.length; i++) { const l = lots[i]; if (!l || l.kind !== "security") continue; const q = hyp(l.cx, l.cz, P.pos.x, P.pos.z); if (q < bd) { bd = q; best = { x: l.cx, z: l.cz }; } }
    return best || { x: P.pos.x + 420, z: P.pos.z + 420 };
  }

  /* THE TEAM CAR. One black SUV with up to four of them in it. Out of sight it
     is a point on the map coming at road pace; inside ~170 m of him, when he is
     standing still long enough to be driven to, it is a real car in a real lane
     (CBZ.roadPick, unseen), they get in it by its doors, one of them drives it
     on the city's one route driver (CBZ.cityRouteDrive), it pulls in at the
     kerb nearest him (CBZ.cityKerbSpot) and they get out and walk to him. It
     stands there: when he drives off again they run back to it and follow. */
  const CARS = [], OFFICE_R = 1200;            // m: the furthest a car of theirs is from him, in any town
  function newCar(det, men, x, z, wait) {
    for (let i = 0; i < men.length; i++) men[i].st = "car";
    const c = { det: det, men: men.slice(), st: "away", x: x, z: z, wait: wait, tryT: 0, tries: 0, c: null, t: 0, sub: null, aim: null, spot: null, idle: 0 };
    CARS.push(c);
    return c;
  }
  function carLive(c) { return !!(c && !c.dead && c.pos && CBZ.cityCars && CBZ.cityCars.indexOf(c) >= 0); }
  function dropCar(k) { const i = CARS.indexOf(k); if (i >= 0) CARS.splice(i, 1); }
  function scrap(c) {
    if (!carLive(c) || c.player) return;
    const K = CBZ.motorcade && CBZ.motorcade.kit;
    if (K && K.removeCar) { try { K.removeCar(c); return; } catch (e) {} }
    if (CBZ.cityScrapCar) { try { CBZ.cityScrapCar(c); } catch (e) {} }
  }
  function stopCar(c) {
    if (!carLive(c)) return;
    if (CBZ.cityClearRouteDrive) { try { CBZ.cityClearRouteDrive(c, false); } catch (e) {} }
    c._routeDrive = null; if (!c.player) { c.ai = false; c.v = 0; c.vx = 0; c.vz = 0; c.parked = true; }
  }
  function bodies(k) { const o = []; for (let i = 0; i < k.men.length; i++) { const q = k.men[i].ped; if (q && !q.dead) o.push(q); } return o; }
  function seatedIn(q, c) { return !!(q._cbzSeat && q._cbzSeat.veh === c && !q._cbzArc); }
  function allOut(k) {
    const L = bodies(k), B = CBZ.boarding;
    for (let i = 0; i < L.length; i++) { const q = L[i]; q._secCar = null; q._protInbound = clock; q._cbzDriving = null; if (q._cbzSeat && B && B.alight) { try { B.alight(q); } catch (e) {} } }
    if (k.c && k.c.npcDriver && L.indexOf(k.c.npcDriver) >= 0) k.c.npcDriver = null;
    stopCar(k.c);
    k.st = "stand"; k.sub = null; k.idle = 0;
  }
  function tickCars(dt) {
    const P = CBZ.player, A = arena(), B = CBZ.boarding;
    if (!P || !P.pos || !A) return;
    const fast = PSTATE.speed > 7, riding = !!(P.driving || P._vehicle), air = !!P._aircraft;
    for (let n = CARS.length - 1; n >= 0; n--) {
      const k = CARS[n];
      for (let i = k.men.length - 1; i >= 0; i--) { const m = k.men[i]; if (svcOf(k.det).men.indexOf(m) < 0 || (k.st !== "away" && !m.ped)) k.men.splice(i, 1); }
      const isPres = k.det === PDET;
      if (k.st === "away") {
        if (!k.men.length) { dropCar(k); continue; }
        k.wait -= dt; if (k.wait > 0 || air) continue;
        let gap = hyp(k.x, k.z, P.pos.x, P.pos.z);
        /* THE NEAREST CAR COMES. Four kilometres from the house it is not the
           men he left on the lawn who get to him, five minutes later: the
           Service has an office in every town he can walk about in, and the
           car that comes is theirs, with their men in it. */
        if (isPres && gap > OFFICE_R) {
          const u = OFFICE_R / gap; k.x = P.pos.x + (k.x - P.pos.x) * u; k.z = P.pos.z + (k.z - P.pos.z) * u; gap = OFFICE_R; k.office = true;
          for (let i = 0; i < k.men.length; i++) { const m = k.men[i]; m.name = m.gender = m.hp = null; m.met = false; m.rel = 0; m.seed = (m.seed * 31 + 7919) & 0x7fffffff; }
        }
        if (isPres && onEstate(P.pos.x, P.pos.z, 12)) {                         // he is home: so are they, by the back way in
          for (let i = 0; i < k.men.length; i++) { k.men[i].st = "home"; k.men[i].due = clock + 6; }
          dropCar(k); continue;
        }
        if (gap > 170) { const s = Math.min(gap - 165, 15 * dt); k.x += (P.pos.x - k.x) / gap * s; k.z += (P.pos.z - k.z) / gap * s; continue; }
        if (fast || (k.tryT -= dt) > 0) continue;
        k.tryT = 1;
        if (!bringCar(k, P, A) && ++k.tries >= 12) { for (let i = 0; i < k.men.length; i++) k.men[i].st = "foot"; dropCar(k); }
        continue;
      }
      const c = k.c, L = bodies(k), gap = c && c.pos ? hyp(c.pos.x, c.pos.z, P.pos.x, P.pos.z) : 1e9;
      if (!carLive(c)) { for (let i = 0; i < L.length; i++) { L[i]._secCar = null; L[i]._protInbound = clock; } dropCar(k); continue; }
      k.t += dt;
      if (k.st === "stand") {
        let by = false;
        for (let i = 0; i < L.length; i++) if (hyp(L[i].pos.x, L[i].pos.z, c.pos.x, c.pos.z) < 70) by = true;
        k.idle = by || c.player ? 0 : k.idle + dt;
        if (k.idle > 12 && offstage(c.pos.x, c.pos.z, 0, false)) { scrap(c); dropCar(k); }
        continue;
      }
      // ---- "in": they get in, they drive, they pull in
      if (!L.length) { stopCar(c); k.st = "stand"; continue; }
      if (k.sub === "board") {
        // (its cabin is built over a few frames; no seat to be had before that)
        if (!c._occFrame && k.t < 8) { if (CBZ.cityWakeCar) { try { CBZ.cityWakeCar(c); } catch (e) {} } continue; }
        let seated = 0, driver = null;
        for (let i = 0; i < L.length; i++) {
          const q = L[i];
          if (seatedIn(q, c)) { seated++; if (q._cbzSeat.id === "driver") driver = q; continue; }
          if (q._cbzArc || !B || !B.board) continue;
          const wheel = !L.some(function (o) { return (o._cbzSeat && o._cbzSeat.id === "driver") || (o._cbzArc && (o._cbzArc.id || (o._cbzArc.seat && o._cbzArc.seat.id)) === "driver"); });
          let ok = false; try { ok = B.board(q, c, wheel ? { slot: "driver", role: "driver", run: true } : { role: "guard", run: true }); } catch (e) { ok = false; }
          if (!ok && !wheel) { q._secCar = null; q._protInbound = clock; }       // no seat for him: on foot
        }
        if (k.t > 24 && !driver) { allOut(k); continue; }
        if (!driver || (seated < L.length && k.t < 20)) continue;
        c.npcDriver = driver; driver.inCar = c; driver._cbzDriving = { car: c, security: true };
        c.ai = true; c.parked = false; c.pullover = 0; c.abandoned = false; k.sub = "drive"; k.t = 0; k.aim = null; k.follow = null;
        continue;
      }
      const drv = c.npcDriver;
      if (!drv || drv.dead || k.det.memberPedRefs.indexOf(drv) < 0) { allOut(k); continue; }
      if (gap > 230 && offstage(c.pos.x, c.pos.z, 0, false)) {                  // lost him: a point on the map again
        const x = c.pos.x, z = c.pos.z, M = k.men.slice();
        for (let i = 0; i < M.length; i++) unbody(k.det, M[i], "car");
        scrap(c); k.c = null; k.st = "away"; k.x = x; k.z = z; k.wait = 0; k.tries = 0; k.men = M;
        continue;
      }
      if (riding || fast) {
        // he is on the move: behind him, at his pace
        if (k.follow !== P) { k.follow = P; k.aim = null; k.t = 0; route(c, { mode: "goto", target: CBZ.city.playerActor || P, goalX: P.pos.x, goalZ: P.pos.z, topV: 27, offRoadTopV: 9, stopDist: 11, allowOffRoad: true, dirty: true }); }
        if (gap < 14 && PSTATE.speed < 1.5) c.v = Math.min(c.v || 0, 1);
        continue;
      }
      const moved = k.aim ? hyp(k.aim.x, k.aim.z, P.pos.x, P.pos.z) : 1e9;
      if (k.follow || moved > 45) {
        k.follow = null; k.aim = { x: P.pos.x, z: P.pos.z }; k.t = 0;
        k.spot = kerb(P.pos.x, P.pos.z, c) || { x: P.pos.x, z: P.pos.z };
        route(c, { mode: "goto", target: null, goalX: k.spot.x, goalZ: k.spot.z, topV: 17, offRoadTopV: 6, stopDist: 0, allowOffRoad: true, dirty: true });
      }
      const rd = c._routeDrive, at = hyp(c.pos.x, c.pos.z, k.spot.x, k.spot.z), slow = Math.abs(c.v || 0) < 0.8;
      if ((slow && (at < 4 || (rd && rd.arrived && k.t > 2) || (gap < 12 && k.t > 2))) || k.t > 95) allOut(k);
      else if (!rd) k.follow = P;                                               // the driver lost his route: ask again
    }
  }
  function route(c, o) { if (CBZ.cityRouteDrive) { try { CBZ.cityRouteDrive(c, o); } catch (e) {} } }
  function kerb(x, z, c) { if (!CBZ.cityKerbSpot) return null; try { return CBZ.cityKerbSpot(x, z, { reach: 160, ignore: c || null }); } catch (e) { return null; } }
  function bringCar(k, P, A) {
    if (!CBZ.boarding || !CBZ.boarding.board || !CBZ.cityRouteDrive || !CBZ.roadPick) { k.tries = 99; return false; }
    // (its men first, a piece at a time, twenty beats at the most: four of them and their car in one step were a second and more)
    if (CBZ.cityPostAhead && (k.ahead = (k.ahead || 0) + 1) < 20) {
      let all = true; for (const m of k.men) all = CBZ.cityPostAhead(m.H || (m.H = {}), P.pos.x, P.pos.z, guardOpts(k.det, A, m, 0, 0)) && all;
      if (!all) { k.tries--; return false; }
    }
    const s = kerb(P.pos.x, P.pos.z); if (!s) return false;
    let lane = null;
    for (let i = 0; i < 4 && !lane; i++) {
      let q = null; try { q = CBZ.roadPick({ near: { x: s.x, z: s.z }, minDist: 115, maxDist: 235, unseen: true, spacing: 9, tries: 24, rng: rng }); } catch (e) { q = null; }
      if (q && (!q.road || q.road.district !== "highway") && offstage(q.x, q.z, 0, false)) lane = q;
    }
    if (!lane) return false;
    const K = CBZ.motorcade && CBZ.motorcade.kit;
    let c = null;
    try { c = K && K.spawnCar ? K.spawnCar("follow", lane.x, lane.z, lane.heading) : CBZ.cityMakeCar(lane.x, lane.z, lane.heading, false, null, 0); } catch (e) { c = null; }
    if (!c) return false;
    if (k.det !== PDET) c._motorcade = null;
    c._security = true; c._persist = true;
    const h = lane.heading || 0, put = [[1.7, 0.4], [-1.7, 0.4], [1.7, -0.9], [-1.7, -0.9]];
    k.c = c; k.st = "in"; k.sub = "board"; k.t = 0; k.tries = 0; k.spot = s;
    for (let i = 0; i < k.men.length; i++) {
      const o = put[i % 4], q = makeGuard(k.det, A, k.men[i], lane.x + Math.cos(h) * o[0] + Math.sin(h) * o[1], lane.z - Math.sin(h) * o[0] + Math.cos(h) * o[1], 0, h, null, !!(k.men[i].H && k.men[i].H.J && k.men[i].H.J.done));
      if (q) q._secCar = k;
    }
    return true;
  }
  // the car they came in, standing near him: back in it, all who fit
  function backToCar(det, q) {
    for (let i = 0; i < CARS.length; i++) {
      const k = CARS[i];
      if (k.det !== det || !carLive(k.c) || k.c.player || !(k.st === "stand" || (k.st === "in" && k.sub === "board"))) continue;
      if (hyp(k.c.pos.x, k.c.pos.z, q.pos.x, q.pos.z) > 45 || (k.st === "in" && bodies(k).length >= 4)) continue;
      if (k.st === "stand") { k.st = "in"; k.sub = "board"; k.t = 0; k.men = []; }
      if (k.men.indexOf(q._secMan) < 0) k.men.push(q._secMan);
      q._secCar = k; stopTravel(q);
      return true;
    }
    return false;
  }
  // coming on foot, where no road goes: from out of sight, a hundred metres off
  function footSpot(P, tx, tz) {
    const a0 = tx != null ? Math.atan2(tx - P.pos.x, tz - P.pos.z) : rng() * Math.PI * 2;
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.42, R = 98 + (k * 17) % 45, x = P.pos.x + Math.sin(a) * R, z = P.pos.z + Math.cos(a) * R;
      if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) continue;
      if (!walkableSpot(x, z, 0) || !offstage(x, z, 0, false)) continue;
      return { x: x, z: z };
    }
    return null;
  }
  // an officeholder's detail (officials.js) short of men: one walks up at a time
  function joinEscort(det, principal, dt) {
    if (det.memberPedRefs.length >= wantCount(det) || (det._joinT = (det._joinT || 0) - dt) > 0) return;
    det._joinT = 2;
    const P = CBZ.player, A = arena();
    if (!P || !A || hyp(P.pos.x, P.pos.z, principal.pos.x, principal.pos.z) > 260) return;
    const s = footSpot(P, principal.pos.x, principal.pos.z);
    if (s) makeGuard(det, A, null, s.x, s.z, 0, null);
  }

  /* YOU HAVE LEFT THEM BEHIND, and they tell you: out loud when you could hear
     it, on the phone when you could not. And when they are with you again. */
  const SEP = new Map();
  function sepLines(det, P, isPres) {
    let st = SEP.get(det.id); if (!st) SEP.set(det.id, st = { on: false, t: 0, said: 0, eta: false, met: false });
    const refs = det.memberPedRefs, sir = isPres ? "sir" : "boss";
    let nd = 1e9, by = null, close = 0, riding = 0;
    for (let i = 0; i < refs.length; i++) {
      const q = refs[i]; if (!q || q.dead || q._order) continue;
      const r = q._cbzSeat && !q._secCar;
      const d = r ? 0 : hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) + Math.abs((q.pos.y || 0) - (P.pos.y || 0)) * 3;
      if (r) riding++;
      if (d < nd) { nd = d; by = q; }
      if (d < 14) close++;
    }
    const alive = svcOf(det).men.length;
    if (!alive) { st.on = false; return; }
    // the first of them to reach you says who he is
    if (!st.met) { if (close && !riding) { st.met = true; if (by && by._protInbound != null) say(by, isPres ? "Secret Service, sir. We're with you." : "Sent by the firm. I'm with you, boss."); } return; }
    if (!st.on) {
      st.t = nd > 42 && !(isPres && indoorBuilding(P)) ? st.t + 0.5 : 0;
      if (st.t < 1.5 || clock - st.said < 40 || clock < 20) return;
      st.on = true; st.said = clock; st.eta = false;
      if (P._aircraft) directorSays("We can't follow you up there, " + sir + ". We'll be here when you land.");
      else if (by && nd < 65 && !(P.driving || P._vehicle)) say(by, isPres ? "Sir! Wait for us, sir!" : "Boss! Wait up!");
      else directorSays(P.driving || P._vehicle ? "You've left your detail behind, " + sir + ". We're coming after you." : "You're on your own out there, " + sir + ". Stay where you are, we're coming.");
      return;
    }
    if (!st.eta) for (let i = 0; i < CARS.length; i++) {
      const k = CARS[i]; if (k.det !== det || k.st !== "away" || k.wait > 0) continue;
      const s = Math.max(0, hyp(k.x, k.z, P.pos.x, P.pos.z) - 165) / 15 + 25;
      st.eta = true; if (s > 45) directorSays((k.office ? "A car from the field office is on its way, " : "We're in the car, ") + sir + ". " + (s < 75 ? "A minute" : s < 150 ? "Two minutes" : Math.round(s / 60) + " minutes") + " out."); break;
    }
    if (close >= Math.min(2, alive) && !riding) { st.on = false; st.t = 0; if (by && nd < 14) say(by, isPres ? "With you, sir." : "With you, boss."); }
    else if (riding) st.on = false;
  }

  // the shift leader (the CP, the body man) STAYS the same man until he falls;
  // while he is on the road the first man there stands in for him
  function assignRoles(det) {
    const men = svcOf(det).men, refs = det.memberPedRefs;
    let lead = null, any = null;
    for (let i = 0; i < men.length; i++) if (men[i].lead) any = men[i];
    if (!any) for (let i = 0; i < men.length && !any; i++) if (men[i].ped && !men[i].ped.dead) { any = men[i]; any.lead = true; }
    if (any && any.ped && !any.ped.dead) lead = any.ped;
    for (let i = 0; i < refs.length && !lead; i++) if (refs[i] && !refs[i].dead) lead = refs[i];
    for (let i = 0; i < refs.length; i++) if (refs[i]) refs[i]._protRole = refs[i] === lead ? "shift-leader" : "agent";
  }
  function unpostIndoor(q) {
    if (q.staffPost && !q._protUnit && !q._protIndoor) { q._errHome = { x: q.staffPost.x, y: q.pos.y || 0, z: q.staffPost.z, staff: q.staffPost, ctl: !!q.controlled }; q.staffPost = null; }
    if (q._protIndoor) { q._protIndoor = null; q.staffPost = null; }
  }
  /* WHERE HE STANDS WHEN THE PRESIDENT IS INDOORS (null: he walks with him).
     Every man of the detail is on the way somebody would have to come to get to
     him, and the nearest of them can see him:
       in his office      two in the room with him (one by the staff door, one
                          across from it), one in the outer office, one in the
                          corridor, one at the head of the stair, one at the
                          front door
       upstairs at home   the landing, the head and the foot of the stair, the
                          front door; nobody in his bedroom
       anywhere else      two walk with him, wherever he goes; the stair and the
                          front door are held
     The old plan put four of six at front doors, one of them at the other house,
     47 m from the man he guards: he sat at his desk with nobody to call. The
     places along the way are read off the way itself (linePosts), so they are
     right in every house he may have. */
  function station(P, bld, room, ki, leader) {
    const y = P.pos.y || 0, me = leader ? 0 : ki + 1;                             // 0 the shift leader, 1 the aide with the case, 2.. the rest
    if (bld === "wing" && room && Math.abs(y - (room.floorY || 0)) < 1.5) {
      const here = inOval(room.approach, P.pos.x, P.pos.z, 1.1), out = officeDoorPost(room, false);
      if (me < 2) return here ? (me ? tagged(officeFarPost(room), "far") : tagged(officeDoorPost(room, true), "portal")) : null;
      if (me === 2 && out) return tagged(out, "outer");
      const L = linePosts("office", out, "wing");
      if (me === 3 && L.hall) return L.hall;
      if (me === 4 && L.head) return L.head;
      return doorPost("wing", me === 3 ? 1 : me === 4 ? 2 : me - 5);
    }
    if (bld === "mansion" && y > 2.5) {
      const land = houseSpot("stateresidence", "landing", y), L = linePosts("home", land, "mansion");
      const s = me === 0 ? tagged(land, "landing") : me === 1 ? L.head || L.hall : me === 2 ? L.foot || tagged(houseSpot("statehall", "grandStair", null), "stair") : null;
      return s || doorPost("mansion", Math.max(0, me - 3));
    }
    if (me < 2) return null;
    if (me === 2) { const s = bld === "mansion" ? tagged(houseSpot("statehall", "grandStair", null), "stair") : linePosts("office", officeDoorPost(room, false), "wing").foot; if (s) return s; }
    return doorPost(bld, Math.max(0, me - 3));
  }
  function tagged(s, tag) { if (s) s.tag = tag; return s; }
  // is (x, z) inside the oval of the office (k: 1 its wall, less: well inside)
  function inOval(ap, x, z, k) {
    if (!ap || !ap.depth || !ap.span) return true;
    const u = (x - ap.x) * ap.nx + (z - ap.z) * ap.nz, v = (x - ap.x) * ap.tx + (z - ap.z) * ap.tz, hd = ap.depth / 2, hs = ap.span / 2;
    return ((u - hd) / hd) * ((u - hd) / hd) + (v / hs) * (v / hs) < k;
  }
  // the second man in the room: across from the first, by the wall, off the aisle
  // and out of the places the staff and the visitors stand and sit
  let _far = null;
  function officeFarPost(room) {
    const a = officeDoorPost(room, true), ap = room && room.approach; if (!a || !ap || !ap.depth) return a;
    const id = Math.round(a.x * 10) + ":" + Math.round(a.z * 10); if (_far && _far.id === id) return _far.s;
    const O = CBZ.presidentOffice, D = O && O.doorway ? O.doorway() : null, lm = room.landmarks, y = room.floorY || 0; if (!D) return null;
    const u0 = (a.x - ap.x) * ap.nx + (a.z - ap.z) * ap.nz, v0 = (a.x - ap.x) * ap.tx + (a.z - ap.z) * ap.tz, busy = [];
    for (const k in lm) if (/^(chiefSpot|line\d|pressSpot|visitorSofa|staffAisle\d|staffDoor|arrivalPortal|presidentialDesk|tv)$/.test(k) && lm[k] && lm[k].x != null) busy.push(lm[k]);
    let best = null, bd = 1e9;
    for (let u = 0.6; u < ap.depth - 0.6; u += 0.3) for (let v = -ap.span / 2 + 0.5; v < ap.span / 2 - 0.4; v += 0.3) {
      const d = Math.hypot(u - u0, v + v0); if (d >= bd) continue;
      const x = ap.x + ap.nx * u + ap.tx * v, z = ap.z + ap.nz * u + ap.tz * v;
      if (!inOval(ap, x, z, 0.86) || busy.some(function (b) { return hyp(b.x, b.z, x, z) < 1.05; }) || !standable(x, z, y)) continue;
      best = { x: x, z: z }; bd = d;
    }
    const cx = ap.x + ap.nx * ap.depth / 2, cz = ap.z + ap.nz * ap.depth / 2;
    const s = best ? { x: best.x, z: best.z, y: y, face: Math.atan2(cx - best.x, cz - best.z) } : null;
    _far = { id: id, s: s }; return s;
  }
  /* THE POSTS ALONG THE WAY from his door down to the front door: in the
     corridor, at the head of the stair, at its foot. Each stands to the side of
     the line people walk, against the wall, facing who comes. */
  const LINES = {};
  function linePosts(key, from, name) {
    const O = CBZ.presidentOffice, to = stepOf(name), M = LINES[key];
    if (!from || !to || !O || !O.houseRoute) return {};
    if (M && clock < M.until && hyp(M.x, M.z, from.x, from.z) < 0.5) return M.p;
    let w = null; WAYS.forEach(function (o) { if (o.pts && sameSpot(o.a, from, 0.6) && sameSpot(o.b, to, 1.2)) w = o.pts; });
    if (!w) w = onCut() ? planWay(O, from, to) : wayFor(O, from, to);
    if (!w) return M && M.p || {};
    // (the way in half metres: its corners alone are not where a man stands)
    const fine = [{ x: from.x, y: from.y || 0, z: from.z }];
    for (let i = 0; i < w.length; i++) {
      const a = fine[fine.length - 1], q = w[i], l = hyp(a.x, a.z, q.x, q.z), n = Math.max(1, Math.ceil(l / 0.5));
      for (let k = 1; k <= n; k++) fine.push({ x: a.x + (q.x - a.x) * k / n, y: a.y + ((q.y || 0) - a.y) * k / n, z: a.z + (q.z - a.z) * k / n, door: k === n && q.door });
    }
    w = fine;
    const p = {}, y0 = from.y || 0; let dist = 0, door = -9, hall = -1, head = -1, foot = -1;
    for (let i = 1; i < w.length; i++) {
      const a = w[i - 1], q = w[i], y = q.y || 0; dist += hyp(a.x, a.z, q.x, q.z);
      if (q.door) { door = dist; if (dist < 9) hall = -1; }
      if (Math.abs(y - y0) < 0.4 && foot < 0) { if (Math.abs(y - y0) < 0.08) head = i; if (hall < 0 && dist > 3.5 && dist - door > 2) hall = i; }
      else if (foot < 0 && y < (to.y || 0) + 0.6 && y0 - y > 1.5) foot = i;
    }
    if (foot < 0) head = -1;
    if (hall >= 0) p.hall = tagged(aside(w, hall, y0, []), "hall");
    if (head >= 0) p.head = tagged(aside(w, head, y0, p.hall ? [p.hall] : []), "head");
    if (foot >= 0) p.foot = tagged(aside(w, foot, w[foot].y || 0, []), "foot");
    LINES[key] = { x: from.x, z: from.z, p: p, until: clock + (p.hall || p.head ? 120 : 8) };
    return p;
  }
  function aside(w, i, y, taken) {
    const O = CBZ.presidentOffice, c = w[i], n = w[Math.min(i + 3, w.length - 1)], b = w[Math.max(0, i - 3)];
    let dx = n.x - c.x, dz = n.z - c.z; if (Math.hypot(dx, dz) < 0.3) { dx = c.x - b.x; dz = c.z - b.z; } const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const L = O.colsNear ? O.colsNear(c.x - 4, c.x + 4, c.z - 4, c.z + 4) : null; let best = null, bs = 1e9;
    for (let al = -2.4; al <= 2.41; al += 0.4) for (let sd = -2; sd <= 2.01; sd += 0.2) {
      if (Math.abs(sd) < 0.7) continue;
      const x = c.x + dx * al - dz * sd, z = c.z + dz * al + dx * sd, sc = Math.abs(al) * 0.6 + Math.abs(Math.abs(sd) - 0.9); if (sc >= bs) continue;
      if (taken.some(function (t) { return hyp(t.x, t.z, x, z) < 2.2; })) continue;
      let near = 1e9;
      for (let k = 1; k < w.length; k++) {
        const A = w[k - 1], B = w[k]; if (Math.abs((A.y || 0) - y) > 0.8 && Math.abs((B.y || 0) - y) > 0.8) continue;
        const ux = B.x - A.x, uz = B.z - A.z, t = clamp(((x - A.x) * ux + (z - A.z) * uz) / (ux * ux + uz * uz || 1e-9), 0, 1); near = Math.min(near, hyp(A.x + ux * t, A.z + uz * t, x, z));
      }
      if (near < 0.68 || !standable(x, z, y, L)) continue;
      let g0 = y; if (CBZ.groundAt) { try { g0 = CBZ.groundAt(x, z, y + 0.4); } catch (e) { g0 = -99; } }
      if (Math.abs(g0 - y) > 0.25 || !straight({ x: c.x, y: y, z: c.z }, { x: x, z: z })) continue;
      best = { x: x, z: z, y: g0, face: Math.atan2(dx + (c.x - x) * 0.6, dz + (c.z - z) * 0.6) }; bs = sc;
    }
    return best;
  }
  /* A MAN AT HIS POST IS AWAKE. He turns to who comes by, and when nobody does
     his eyes go over his half of the room, a few seconds each way. */
  function watch(q, face, dt) {
    if ((q._wchT = (q._wchT || 0) - dt) <= 0) {
      q._wchT = 0.5; q._wchY = null; let bd = 5.5; const L = CBZ.cityPeds || [], y = q.pos.y || 0, look = function (p) {
        const d = hyp(p.pos.x, p.pos.z, q.pos.x, q.pos.z); if (d >= bd || d < 0.5 || Math.abs((p.pos.y || 0) - y) > 1.5) return;
        const a = yawTo(q, p.pos.x, p.pos.z), o = Math.atan2(Math.sin(a - face), Math.cos(a - face)); if (Math.abs(o) > 1.7) return; bd = d; q._wchY = face + clamp(o, -1.2, 1.2);
      };
      for (let i = 0; i < L.length; i++) { const p = L[i]; if (p && p !== q && !p.dead && p.pos && p.speed > 0.4 && !p._protUnit) look(p); }
      if (PSTATE.speed > 0.6 && CBZ.player && CBZ.player.pos) look(CBZ.player);
      if (q._wchY == null) { if ((q._wchN = (q._wchN || 0) - 1) <= 0) { q._wchN = 7 + rng() * 9; q._wchO = [0, 0.55, -0.55, 0.25, -0.25][Math.floor(rng() * 5)]; } q._wchY = face + (q._wchO || 0); }
    }
    turnTo(q, q._wchY != null ? q._wchY : face, dt);
  }
  const HSPOT = {};
  function houseSpot(key, mark, atY) {
    const id = key + mark + (atY != null ? Math.round(atY) : "");
    if (HSPOT[id] !== undefined && clock < HSPOT[id].until) return HSPOT[id].s;
    const rooms = CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : [];
    let s = null;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].key === key && rooms[i].landmarks && rooms[i].landmarks[mark]) {
      const m = rooms[i].landmarks[mark], y = atY != null ? atY : rooms[i].floorY || 0, O = CBZ.presidentOffice;
      const L = O && O.colsNear ? O.colsNear(m.x - 4, m.x + 4, m.z - 4, m.z + 4) : null;
      for (let r = 0.8; r < 3 && !s; r += 0.5) for (let k = 0; k < 10 && !s; k++) {
        const x = m.x + Math.sin(k * 0.628) * r, z = m.z + Math.cos(k * 0.628) * r;
        let g0 = y; if (CBZ.groundAt) { try { g0 = CBZ.groundAt(x, z, y + 0.4); } catch (e) { g0 = -99; } }
        if (Math.abs(g0 - y) < 0.3 && standable(x, z, y, L)) s = { x: x, z: z, y: g0, face: Math.atan2(m.x - x, m.z - z) };
      }
      break;
    }
    HSPOT[id] = { s: s, until: clock + (s ? 60 : 5) };
    return s;
  }

  // ---- GOING THERE ON HIS LEGS -------------------------------------------------
  /* Inside the Mansion and the West Wing the way is president_office.js's walk
     through the house (walkHouse: the storey's own walls, the stairs, the front
     doors), planned once and kept (WAYS: the same posts are walked to all day).
     Between the houses, and in the street, he is routed by the city's own
     navigator (goTo). */
  function houseAt(x, z) {
    const F = MS.sec && MS.sec.footprints;
    if (F) for (let i = 0; i < F.length; i++) if (inRect(F[i], x, z, 0)) return F[i].name;
    return null;
  }
  function onEstate(x, z, m) { const R = MS.site && MS.site.rect; return !!R && inRect(R, x, z, m || 0); }
  function stepOf(name) { const d = MS.sec && MS.sec.doors[name]; return d ? { x: d.x - d.nx * 4.6, y: 0.1, z: d.z - d.nz * 4.6 } : null; }
  /* THE WAYS THEY WALK, KEPT. One plan through the house is 20 ms on a Mac with
     the whole city's boxes in the list, a tenth of a second on a phone. There
     are only a handful of places they walk between (the two posts at the office,
     the two front steps, the guard room, the landing and the foot of the
     stair), so each pair is planned once, both directions from the one plan, in
     the first seconds of a run (warmWays), and a man who is somewhere between
     joins the way already known at the nearest point he can walk straight to.
     Only a man with no known way in reach has one planned for him, and a way
     somebody could not finish is thrown away. */
  const WAYS = new Map(), WARM = [];
  let planAt = 0, warmAt = 0;
  function sameSpot(a, b, r) { return Math.abs((a.y || 0) - (b.y || 0)) < 0.8 && hyp(a.x, a.z, b.x, b.z) < r; }
  function wayKey(a, b) { return [a.x, a.z, a.y || 0, b.x, b.z, b.y || 0].map(function (v) { return Math.round(v * 2); }).join(); }
  function planWay(O, a, b) {
    let pts = null; try { pts = O.houseRoute({ x: a.x, y: a.y || 0, z: a.z }, { x: b.x, y: b.y || 0, z: b.z }); } catch (e) { pts = null; }
    if (WAYS.size > 48) WAYS.clear();
    WAYS.set(wayKey(a, b), { a: { x: a.x, y: a.y || 0, z: a.z }, b: { x: b.x, y: b.y || 0, z: b.z }, pts: pts, t: clock });
    if (pts) WAYS.set(wayKey(b, a), { a: { x: b.x, y: b.y || 0, z: b.z }, b: { x: a.x, y: a.y || 0, z: a.z }, pts: pts.slice(0, -1).reverse().concat([{ x: a.x, y: a.y || 0, z: a.z }]), t: clock });
    return pts;
  }
  const _seeHit = {};
  function straight(q, w) {
    const dx = w.x - q.x, dz = w.z - q.z, L = Math.hypot(dx, dz), y = (q.y || 0) + 0.7;
    if (L < 0.4 || !CBZ.rayColliders) return L < 0.4;
    for (let k = -1; k <= 1; k++) { const ox = q.x - dz / L * 0.3 * k, oz = q.z + dx / L * 0.3 * k; if (CBZ.rayColliders(ox, y, oz, dx / L, 0, dz / L, L, _seeHit, { any: true })) return false; }
    return true;
  }
  function wayFor(O, a, b) {
    let best = null, bi = 0, bl = 1e9;
    WAYS.forEach(function (w) {
      if (!w.pts || !sameSpot(w.b, b, 1.2)) return;
      if (sameSpot(w.a, a, 1.2)) { best = w; bi = 0; bl = -1; return; }
      if (bl < 0) return;
      // the point nearest the end that he can walk straight to from here
      for (let i = w.pts.length - 1; i >= 0; i--) {
        const p = w.pts[i];
        if (Math.abs((p.y || 0) - (a.y || 0)) > 0.4 || hyp(p.x, p.z, a.x, a.z) > 9) continue;
        if (p.stair && i > 0 && w.pts[i - 1].stair) continue;                    // a flight is taken from its foot (or its head)
        if (w.pts.length - i < bl && straight(a, p)) { best = w; bi = i; bl = w.pts.length - i; }
        if (best === w) break;
      }
    });
    if (best) return best.pts.slice(bi).map(function (p) { return { x: p.x, y: p.y, z: p.z, door: p.door, stair: p.stair }; });
    const w = WAYS.get(wayKey(a, b));
    if (w && !w.pts && clock - w.t < 20) return null;                             // asked a moment ago: there is none
    if (clock < planAt || (O.mayPlan && !O.mayPlan())) return undefined;
    planAt = clock + 0.6;
    return planWay(O, a, b);
  }
  // somebody could not get along it: the house has changed (a room fitted out since)
  function badWay(b) { WAYS.forEach(function (w, k) { if (sameSpot(w.a, b, 1.2) || sameSpot(w.b, b, 1.2)) WAYS.delete(k); }); }
  // the first seconds of a run, one a second and a half, while the city is still being peopled
  function warmWays() {
    const O = CBZ.presidentOffice, room = _officeRoom;
    if (!O || !O.houseRoute || !room || !MS.sec || clock < warmAt || clock < 1) return;
    if (WARM.sec !== MS.sec) {
      WARM.sec = MS.sec; WARM.length = 0;
      const R = guardRoom(), w = stepOf("wing"), m = stepOf("mansion"), land = houseSpot("stateresidence", "landing", 4.5), foot = houseSpot("statehall", "grandStair", null);
      const pin = officeDoorPost(room, true), pout = officeDoorPost(room, false);
      if (pout && w) WARM.push([pout, w]); if (pin && w) WARM.push([pin, w]);
      if (R && m) WARM.push([R.spots[0], m]); if (land && m) WARM.push([land, m]); if (foot && m) WARM.push([foot, m]);
    }
    const n = WARM.shift(); warmAt = clock + (n ? 1.5 : 1e9);
    if (n) planWay(O, n[0], n[1]);
  }
  function stopTravel(q) {
    if (!q || !q._secWay) return;
    q._secWay = null;
    const O = CBZ.presidentOffice; if (O && O.walkCancel) { try { O.walkCancel(q); } catch (e) {} }
  }
  /* THERE IS ONE WAY THROUGH THE WALL ON FOOT, the arch beside the vehicle
     lane. A man called out to the strip in front of the racks was given the
     strip as his goal and nothing else: he walked to the wall nearest it and
     stood behind it until the crowd had gone (page, 2026-12-22: four of the
     nine never at their posts; tools/president-uprising-check.mjs, called:
     none of the six). Somebody on the other side of the wall from where he is
     going walks to this side of the arch, then to the other. null: no wall
     between them. */
  const _via = { x: 0, z: 0 };
  function viaArch(q, x, z) {
    const G = MS.sec && MS.sec.gate, R = MS.site && MS.site.rect;
    if (!G || !G.arch || !R) return null;
    const inn = function (a, b) { return a > R.minX && a < R.maxX && b > R.minZ && b < R.maxZ; };
    const from = inn(q.pos.x, q.pos.z), to = inn(x, z);
    const ox = G.outX || 0, oz = G.outZ || 0, px = q.pos.x - G.arch.x, pz = q.pos.z - G.arch.z, depth = (G.x - G.arch.x) * ox + (G.z - G.arch.z) * oz;   // (the wall's line, from the arch)
    const D = px * ox + pz * oz - depth, lat = px * oz - pz * ox, IN = -5.2, OUT = 2;      // (one straight stride-through, short enough to be walked as an order)
    const there = Math.abs(lat) < 0.8 && D > IN - 1.2 && D < OUT + 1;
    // (in the passage he goes all the way through it: the wall's line is the middle of it, not the end)
    if (from === to && !(there && (to ? D > IN + 0.5 : D < OUT - 0.5))) return null;
    const k = depth + (there === to ? IN : OUT);
    _via.x = G.arch.x + ox * k; _via.z = G.arch.z + oz * k;
    return _via;
  }
  // take him toward (x, y, z); returns how far he still is
  // (three metres off, in the next room: he ran on the spot against the wall)
  function walled(q, x, z) { if ((q._wlT || 0) < clock || q._wlX !== x || q._wlZ !== z) { q._wlT = clock + 0.4; q._wlX = x; q._wlZ = z; q._wl = !!(CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, x, z, (q.pos.y || 0) + 1)); } return q._wl; }
  function travel(q, x, z, y, run, dt, face) {
    y = y || 0;
    const qy = q.pos.y || 0, d = hyp(q.pos.x, q.pos.z, x, z) + Math.abs(qy - y) * 3, O = CBZ.presidentOffice;
    q.baseSpeed = run && d > 18 ? 3.2 : 2.5;
    if (q._protIndoor || q.staffPost) unpostIndoor(q);
    const v = MS.sec && !houseAt(q.pos.x, q.pos.z) ? viaArch(q, x, z) : null;
    if (v) { stopTravel(q); goTo(q, v.x, v.z, run && hyp(v.x, v.z, q.pos.x, q.pos.z) > 9, dt, null); return d; }
    if (O && O.walkHouse && MS.sec && d > 2.2) {
      const here = houseAt(q.pos.x, q.pos.z), there = houseAt(x, z);
      let to = null;
      if (here && here !== there) to = stepOf(here);
      else if (there && (here === there ? Math.abs(qy - y) > 1 || d > 5 || walled(q, x, z) : true)) {
        if (here === there) to = { x: x, y: y, z: z };
        else { const s = stepOf(there); if (hyp(s.x, s.z, q.pos.x, q.pos.z) > 2.6) { stopTravel(q); goTo(q, s.x, s.z, run, dt, null); return d; } to = { x: x, y: y, z: z }; }
      }
      if (to) {
        const w = q._secWay;
        if (w && O.walkBusy(q) && ((hyp(w.x, w.z, to.x, to.z) < 2.5 && Math.abs(w.y - to.y) < 1) || clock - w.t < 1.5)) return d;
        if ((q._secNoWay || 0) < clock) {
          // (told to wait for his turn, he asks again in a quarter of a second, not at every picture: the asking itself
          // tries every known way against the walls)
          const pts = (q._secAsk || 0) > clock ? undefined : wayFor(O, q.pos, to);
          if (pts === undefined && (q._secAsk || 0) <= clock) q._secAsk = clock + 0.25;
          if (pts === undefined) { if (!w) { release(q); q.state = "idle"; q.speed = 0; setTarget(q, q.pos.x, q.pos.z); } return d; }     // his turn to be shown the way comes
          if (pts && pts.length) {
            const me = q._secWay = { x: to.x, y: to.y, z: to.z, t: clock };
            release(q);
            const ok = O.walkHouse(q, { x: to.x, y: to.y, z: to.z, pts: pts }, { tag: "security", speed: run ? 4.4 : 2.3, done: function (got) { if (q._secWay === me) q._secWay = null; if (!got) { q._secNoWay = clock + 3; badWay(to); } } });
            if (ok) return d;
            q._secWay = null;
          }
          q._secNoWay = clock + 3;
        }
        if (Math.abs(qy - y) > 1.5) { stopTravel(q); release(q); q.state = "idle"; q.speed = 0; setTarget(q, q.pos.x, q.pos.z); return d; }   // no way up yet: he waits where he is
      }
    }
    stopTravel(q);
    goTo(q, x, z, run, dt, face);
    return d;
  }

  // ---- WITH HIM ------------------------------------------------------------------
  // seats: his own car, then the column's follow and lead cars, then the car they came in
  function takeSeat(det, q, P) {
    const B = CBZ.boarding, veh = P._vehicle || P._aircraft;
    if (!B || !B.board || !veh || (q._rideT || 0) > clock) return false;
    q._rideT = clock + 0.8;
    const O = { role: "guard", run: true }, go = function (c, r) { if (!c || !c.pos || hyp(c.pos.x, c.pos.z, q.pos.x, q.pos.z) > r) return false; let ok = false; try { ok = !!B.board(q, c, O); } catch (e) { ok = false; } if (ok) stopTravel(q); return ok; };
    if (go(veh, 24)) return true;
    if (veh._motorcade && CBZ.motorcade && CBZ.motorcade._convoy) {
      const L = CBZ.motorcade._convoy();
      // (not the advance car: it is on its way already, and two of them ran seventy metres down the drive after it; page, 2026-12-22)
      for (const r of ["follow", "lead"]) for (let i = 0; i < L.length; i++) if (L[i].role === r && go(L[i].car, 60)) return true;
    }
    return backToCar(det, q);
  }
  // the column does not leave while his men are still getting in (motorcade.js asks)
  function boardingNow() {
    if (!PDET) return false;
    const P = CBZ.player;
    for (let i = 0; i < PDET.memberPedRefs.length; i++) {
      const q = PDET.memberPedRefs[i]; if (!q || q.dead || q.ko > 0 || q._order) continue;
      // (a man who could not get to one door tries the next car: he is not left on the court, running after it)
      if (q._cbzArc || (!q._cbzSeat && P && P.pos && hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) < 70 && Math.abs((q.pos.y || 0) - (P.pos.y || 0)) < 3)) return true;
    }
    return !!(PDET._ride && PDET._ride.on && clock - PDET._ride.t < 1.6 && PDET.memberPedRefs.length);
  }
  // A wound hands the feet to the hit solver. Interrupt the route once,
  // including a wall post, then leave its steps and the fight AI alone.
  // The timeout covers distant rigs whose animation clock is asleep.
  CBZ.cityGuardShot = function (q) {
    if (!q?._protUnit || q.dead || q.inCar || q._cbzSeat) return;
    stopTravel(q); release(q); unpostIndoor(q);
    q._protInbound = null; q._faceT = 0; q.chatT = 0;
    q.path = null; q.speed = 0; q._boardRun = false;
    setTarget(q, q.pos.x, q.pos.z);
    if (q._mv) CBZ.moves?.reset?.(q._mv, q.pos);
    q._guardHitAt = CBZ.now;
  };
  function reeling(q) {
    if (q._guardHitAt == null) return false;
    const age = CBZ.now - q._guardHitAt;
    return age >= 0 && (age < 260 || (age < 1450 && (q.char?.footStep?.on || q.char?.hitReact?.on)));
  }
  CBZ.cityGuardReeling = reeling;
  function offPost(q) {
    return q.ko > 0 || q._bf?.on || q.char?.fall?.on || q._ragSlot != null ||
      reeling(q) || (q.state === "fight" && !q.rage?.dead && isPlayerBody(q.rage) && q._guardHitAt != null);
  }
  CBZ.cityGuardOffPost = offPost;
  // what city/handsoff.js asks of this file
  const HANDS = {
    friendly: friendly, say: function (q, t, loud) { if (loud && q && CBZ.citySay) { try { CBZ.citySay(q, t, "#ffe2c8", { secs: 2.6, important: true, force: true }); } catch (e) {} } else say(q, t, "#ffe2c8"); },
    free: function (q) { return !offPost(q) && !q._custodyJob && !(CBZ.boardingHolds && CBZ.boardingHolds(q)); },
    let: function (q) { stopTravel(q); release(q); if (q._protIndoor || q.staffPost) unpostIndoor(q); q._protInbound = null; q._protFar = false; },
    go: function (q, x, z, sp, face) { order(q, x, z, sp, face, false, 0, 0, sp > 0 ? 0.15 : 0.6); q.state = "fight"; },
    over: afterHands,
  };
  // hands on the President in the open, and what his men did about it, is seen by everybody there
  function afterHands(o) {
    if (o.key !== "player:pres" && o.key !== "pres:npc") return;
    const Pol = CBZ.politics, d = o.dead | 0; if (!d && o.lost < 0.25) return;
    if (Pol && Pol.event) { try { Pol.event("crowd-fight", { all: d ? -Math.min(6, 1.2 + d * 0.6) : 0.8, scandal: d ? Math.min(20, d * 3) : 0 }); } catch (e) {} }
    emitPres("act", { verb: d ? "kill" : "exposed", by: "ss", news: true, breaking: true, at: o.at,
      target: { kind: "person", name: null, title: "", notable: 0.5 },
      headline: d ? "Secret Service shoots " + (d === 1 ? "a man" : d + " people") + " in a crowd" : "The President was beaten in the street",
      sub: d ? "They were beating the President" : "His guards got him out" });
  }
  const _form = [];
  function driveDetailAroundPlayer(det, ps, dt, isPres) {
    const down = isPres && CBZ.presTunnel ? CBZ.presTunnel.standIn() : null;       // (he has gone down behind the cupboard: they stand before it; prestunnel.js)
    const P = down || CBZ.player, peds = det.memberPedRefs, n = peds.length;
    const principal = down || playerActor();
    const inCar = !!(P.driving || P._vehicle || P._aircraft);
    const bld = isPres ? indoorBuilding(P) : null;
    const room = bld ? officeRoom() : null;
    const hot = ps.posture !== "normal" && !!(ps.threat && !ps.threat.dead);
    const y = P.pos.y || 0;
    const ride = det._ride || (det._ride = { on: false, t: -99 });
    if (ride.on !== inCar) { ride.on = inCar; ride.t = clock; }
    // HE WALKS OUT: the shift leader on the door calls it in, once, and the
    // detail closes round him (the formation below). Over his head, a radio
    // call, never a banner.
    if (isPres) {
      const was = PSTATE.bld;
      PSTATE.bld = bld;
      if (was && !bld && !inCar && ps.posture === "normal" && clock - (PSTATE.movedSaid || -1e9) > 120) {
        for (let i = 0; i < n; i++) {
          const q = peds[i];
          if (q && !q.dead && q._protRole === "shift-leader" && hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) < 25) {
            PSTATE.movedSaid = clock; say(q, "Eagle is moving."); break;
          }
        }
      }
    }
    const key = isPres ? "player:pres" : det.principal.kind === "player" ? "player:hired" : "det:" + det.id;
    if (CBZ.handsOff && !down) CBZ.handsOff.step(key, principal, peds, dt, HANDS);
    _form.length = 0;
    let k = 0;                                   // non-leader index, by roster order (stable)
    for (let i = 0; i < n; i++) {
      const q = peds[i];
      if (!q || q.dead) continue;
      if (q._order) { stopTravel(q); continue; }                    // city/orders.js has him (guarding / tailing / going after someone)
      keepFaith(q, isPres);
      const leader = q._protRole === "shift-leader";
      const ki = leader ? -1 : k++;
      if (offPost(q)) continue;
      if (q._errand) continue;                                      // the nuclear briefcase: he is after it (city/football.js)
      if (q._ho) { stopTravel(q); _form.push(q); continue; }        // he has somebody by the collar (city/handsoff.js)
      // (you hit him, or he stands between you and whom you hit: city/ownblow.js)
      if (CBZ.ownBlow && CBZ.ownBlow.busy(q) && !hot && !inCar) { stopTravel(q); if (q._protIndoor || q.staffPost) unpostIndoor(q); if (CBZ.ownBlow.drives(q)) continue; }
      if (q._secCar && q._secCar.st === "in") continue;             // THE TEAM CAR has him
      if (CBZ.boardingHolds && CBZ.boardingHolds(q)) {
        // he rode with you: out he gets when you do
        if (!inCar && q._cbzSeat && !q._cbzArc && Math.abs((q._cbzSeat.veh && q._cbzSeat.veh.v) || 0) < 0.6 && CBZ.boarding && CBZ.boarding.alight) { try { CBZ.boarding.alight(q); } catch (e) {} }
        continue;
      }
      if ((q._subornT || 0) > 0) { stopTravel(q); release(q); unpostIndoor(q); disengage(q); q.state = "idle"; q.speed = 0; continue; }
      if (q.state === "fight" && q.rage && !q.rage.dead) { stopTravel(q); if (hot) { _form.push(q); continue; } }
      if (hot) unpostIndoor(q);
      const d = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z), dyP = Math.abs((q.pos.y || 0) - y);
      // ---- the picture cut and you are somewhere else: he came with you
      if (onCut() && !inCar && (d > 20 || dyP > 1.5)) {
        const s = (bld && ps.posture === "normal" ? (function (t) { return t && offstage(t.x, t.z, t.y, true) ? t : null; })(station(P, bld, room, ki, leader)) : null) || (bld ? null : besideSpot(P, i));
        if (s) { stopTravel(q); unpostIndoor(q); teleport(q, s.x, s.z, s.y || 0); q._protFar = false; q._protInbound = null; continue; }
      }
      // ---- he is driving: a seat with him if there is one, else after him ----
      if (inCar) {
        unpostIndoor(q);
        if (clock - ride.t < 14 && PSTATE.speed < 4 && takeSeat(det, q, P)) continue;
        if (d > 9) travel(q, P.pos.x, P.pos.z, 0, true, dt, null);
        else { stopTravel(q); release(q); q.state = "idle"; q.speed = 0; q._boardRun = false; setTarget(q, q.pos.x, q.pos.z); }
        q._protFar = true;
        continue;
      }
      // ---- indoors in the Mansion or the West Wing, calm: posts -----------
      if (bld && !hot && ps.posture === "normal") {
        const s = station(P, bld, room, ki, leader);
        if (s) {
          const dd = hyp(q.pos.x, q.pos.z, s.x, s.z), dy = Math.abs((q.pos.y || 0) - s.y);
          if (s.tag && q._protIndoor === s.tag && dd < 1.2 && dy < 1) { watch(q, s.face, dt); continue; }
          if (q._protIndoor) unpostIndoor(q);
          if (dd < 0.5 && dy < 1) {
            stopTravel(q); q._protInbound = null; q._protFar = false;
            if (s.tag) standOfficePost(q, s, s.tag); else goTo(q, s.x, s.z, false, dt, s.face, false);
          } else travel(q, s.x, s.z, s.y, dd > 30, dt, s.face);
          continue;
        }
      }
      unpostIndoor(q);
      // ---- on another floor, or behind: he comes to him, by the stairs and
      // doors, at a run -----------
      if (d > 14 || dyP > 1.5 || q._protInbound != null) q._protFar = true;
      else if (d < 5.2) { q._protFar = false; q._protSlowT = 0; }
      else if (!q._protFar) {
        // measured to his own place in the diamond, not to the President: the
        // man who walks ahead to the next door belongs seven metres off
        const o = q.moveOrder, off = o ? hyp(o.x, o.z, q.pos.x, q.pos.z) : 0;
        if (off < 3.5 || PSTATE.speed > 1.5) q._protSlowT = 0;
        else if ((q._protSlowT += dt) > 2.5) q._protFar = true;                          // something stands between them
      }
      if (q._protFar && (d > 5.2 || dyP > 1.5)) { travel(q, P.pos.x, P.pos.z, y, d > 9 || PSTATE.speed > 3, dt, null); if (d < 9 && dyP < 1.2) q._protInbound = null; continue; }
      q._protInbound = null; q._protFar = false;
      stopTravel(q);
      _form.push(q);
    }
    // ---- THE FORMATION, THE SCAN, THE SHIELD: the detail brain -----------
    const B = DB(); if (!B || !principal) return;
    B.escort(key, principal, _form, dt, envFor(ps, principal, key));
  }

  // ------------------------------------------------------------
  //  THE TICK
  // ------------------------------------------------------------
  let scanAcc = 0, spawnAcc = 0, gateAcc = 0, carAcc = 0, busWired = false, PDET = null;
  // the details that are the player's own: the one he hired, and (a governor, a
  // mayor) the guards his office bought him (statecraft.js), who had nobody to
  // walk them and stood where they were made
  const HIREDS = [];
  function hiredDetails(playerIsPres) {
    HIREDS.length = 0;
    const a = findPlayerDetail(); if (a && (a.memberCount > 0 || a.memberPedRefs.length)) HIREDS.push(a);
    if (playerIsPres || !CBZ.gov || typeof CBZ.gov.holds !== "function") return;
    let h = null; try { h = CBZ.gov.holds(); } catch (e) { h = null; }
    const b = h && h.id ? get("off_" + h.id) : null;
    if (b && b.memberCount > 0 && b.principal.kind === "sid") HIREDS.push(b);
  }
  function keepShift(det, A, P, isPres, slow) {
    const refs = det.memberPedRefs;
    for (let i = refs.length - 1; i >= 0; i--) {
      const q = refs[i];
      if (!q) { refs.splice(i, 1); continue; }
      if (q.dead) { refs.splice(i, 1); stopTravel(q); manLost(det, q, isPres); continue; }
      // swept by the world (the city was rebuilt under him), not killed: he is
      // still on the shift, and comes again from where his kind come from
      if (CBZ.cityPeds && CBZ.cityPeds.indexOf(q) < 0 && !q._dormant) { const m = q._secMan; refs.splice(i, 1); stopTravel(q); if (m) { m.ped = null; m.st = "home"; m.due = clock + 1; q._secMan = null; } }
    }
    if (!slow) return;
    tickShift(det, A, P, isPres);
    assignRoles(det);
    sepLines(det, P, isPres);
  }
  function wireBus() {
    const Pz = pres();
    if (busWired || !Pz || typeof Pz.on !== "function") return;
    busWired = true;
    try {
      Pz.on("attack-armed", function (p) {
        if (!p || !p.gate || p.eta == null || !p.at) return;
        raise(PRES, 1, "vehicle on the access road", p.at.x, p.at.z, null, false);
      });
      Pz.on("attack", function (p) {
        if (!p || !p.where) return;
        raise(PRES, p.gate ? 2 : 1, p.gate ? "attack at the gate" : "attack", p.where.x, p.where.z, null, false);
      });
      Pz.on("lockdown", function (p) { MS.lock = !!(p && p.active); });
    } catch (e) {}
    if (typeof Pz.onAssassinated === "function") {
      try {
        Pz.onAssassinated(function (p) {
          MS.lock = true;
          const at = p && p.at;
          raise(PRES, 1, "assassination", at ? at.x : 0, at ? at.z : 0, null, false);
        });
      } catch (e) {}
    }
  }
  function presidentDetail(cur) {
    if (!cur || cur.kind !== "player" || !cur.seatId) return null;
    let det = get("off_" + cur.seatId);
    if (!det) {
      det = create({ id: "off_" + cur.seatId, principal: { kind: "sid", ref: cur.sid || "player" },
        gearTier: 2, formation: "escort", fundingSource: "treasury", legalStatus: "state", memberCount: 0 });
    }
    det.principal.ref = cur.sid || "player";
    // the Service that has stopped trusting him stands fewer agents round
    // him (city/politics.js detailSize: the Secret Service's loyalty)
    det.standing = CBZ.politics && CBZ.politics.detailSize ? CBZ.politics.detailSize(PRES_BASE) : PRES_BASE;
    return det;
  }

  CBZ.onUpdate(35.795, function (dt) {
    const gm = CBZ.game; if (!gm || gm.mode !== "city") return;
    dt = dt || 0.016;
    clock += dt;
    installEars();
    wireBus();
    const A = arena(), P = CBZ.player;
    if (!A || !P || !P.pos) return;
    trackPlayer(P, dt);
    const cut = watchCut(P, dt);
    bindMansion();
    const cur = presCurrent();
    const playerIsPres = !!(cur && cur.kind === "player");
    const npcBody = cur && cur.kind === "npc" && cur.ped && !cur.ped.dead ? cur.ped : null;
    if (playerIsPres && !MS.playerIsPres) {
      // A transfer of office can happen in the middle of a challenge.
      if (isPlayerBody(MS.challenge?.who)) MS.challenge = null;
      if (isPlayerBody(MS.gateHostile)) MS.gateHostile = null;
      MS.tore = 0; MS.had = 0; MS.aimedAtStaff = false;
      for (const u of MS.units) {
        if (u.ped && isPlayerBody(u.ped.rage)) disengage(u.ped);
        u.after = false;
      }
    }
    MS.playerIsPres = playerIsPres;
    PRESBODY.b = playerIsPres ? playerActor() : npcBody;
    const pdet = playerIsPres && !P.dead ? presidentDetail(cur) : null;
    PDET = pdet;
    // a president's standing detail stops standing the moment he stops being one
    const S = state();
    for (const id in S.details) {
      const d = S.details[id];
      if (d !== pdet && d.standing && !(playerIsPres && P.dead)) { d.standing = 0; d._svc = null; while (d.memberPedRefs.length > wantCount(d)) { leavePed(d.memberPedRefs.pop(), "protection:stooddown"); } }
    }

    // ---- spawns (2 Hz) ----
    spawnAcc += dt;
    const doSpawn = spawnAcc >= 0.5 || cut;
    if (doSpawn) {
      if (!MS.lock && lockActive()) MS.lock = true;
      else if (MS.lock && !lockActive() && pres() && typeof pres().lockdown === "function") MS.lock = false;
      // the line stands on for a while after a crowd goes: they come back
      if (penNow()) MS.penT = clock; MS.pen = clock - MS.penT < PEN_HOLD;
      tickPostSpawns(spawnAcc, A, P);
      if (playerIsPres && (!_officeRoom || clock - _officeAt > 5)) { _officeRoom = readOfficeRoom(); _officeAt = clock; }
      spawnAcc = 0;
    }
    if (doSpawn) hiredDetails(playerIsPres);
    if (pdet) keepShift(pdet, A, P, true, doSpawn);
    if (!P.dead) for (let i = 0; i < HIREDS.length; i++) keepShift(HIREDS[i], A, P, false, doSpawn);
    if (doSpawn) { watchRoom(P); if (playerIsPres) warmWays(); }
    if (CARS.length && (carAcc += dt) >= 0.25) { tickCars(carAcc); carAcc = 0; }
    if (OFF.length) tickOff(dt);

    // ---- the threat scans (4 Hz) ----
    scanAcc += dt;
    if (scanAcc >= 0.25) {
      const sd = scanAcc; scanAcc = 0;
      if (MS.site) refreshHostiles(MS.site);
      const floor = MS.lock ? 1 : 0;
      const body = playerIsPres ? (P.dead ? null : playerActor()) : npcBody;
      if (body && body.pos && hyp(body.pos.x, body.pos.z, P.pos.x, P.pos.z) < 320) {
        scanThreats(PRES, body, playerIsPres, pdet ? pdet.id : null);
      }
      if (MS.live) tickSnipers(sd);
      const changed = settle(PRES, sd, floor);
      if (changed && body) onPosture(PRES, body, playerIsPres);
      // the hired detail (a player who is NOT the President)
      const hd = playerIsPres ? null : HIREDS[0];
      if (hd && hd.memberPedRefs.length && !P.dead) {
        scanThreats(HIRED, playerActor(), true, hd.id);
        settle(HIRED, sd, 0);
      }
      // the officeholders' details (officials.js drives their bodies)
      scanEscorts(sd);
    }

    // ---- the gate (5 Hz) ----
    if (MS.sec && MS.sec.gate) {
      gateAcc += dt;
      if (gateAcc >= 0.2) { if (MS.live) tickGate(gateAcc, playerIsPres); if (!playerIsPres) seeOut(gateAcc); gateAcc = 0; }
      try { MS.sec.gate.step(dt); } catch (e) {}
    }

    // ---- per frame: bodies ----
    if (MS.live) {
      // (all of them first: the first man's brain must not find the second still "wanted")
      for (let i = 0; i < MS.units.length; i++) { const q = MS.units[i].ped; if (q && !q.dead && !q._order) keepFaith(q, true); }
      if (!MS.helps && CBZ.arrest && CBZ.arrest.addHelpers) { MS.helps = true; CBZ.arrest.addHelpers(mates); }
      pickMate();
      for (let i = 0; i < MS.units.length; i++) {
        const u = MS.units[i];
        if (!u.ped || u.ped.dead) continue;
        // the President took him off his post (city/orders.js Follow): that
        // file walks him until Stand down, then the post brain has him again
        if (u.ped._order) { stopTravel(u.ped); continue; }
        if (offPost(u.ped)) continue;
        if (CBZ.ownBlow && CBZ.ownBlow.busy(u.ped) && CBZ.ownBlow.drives(u.ped)) continue;
        if (u.ped._ladder || u.ped === OUT.sent) continue;                          // (he is talking to somebody: city/ladder.js)
        if (handsOn(u.ped)) { still(u.ped); u.inbound = false; continue; }
        if (u.mate) { mateStep(u, dt); continue; }
        if (u.role === "gate") driveGateUnit(u, dt);
        else if (u.role === "patrol") drivePatrolUnit(u, dt);
        else driveRoofUnit(u, dt);
      }
    }
    if (pdet && !P.dead) driveDetailAroundPlayer(pdet, PRES, dt, true);
    if (!P.dead) for (let i = 0; i < HIREDS.length; i++) if (HIREDS[i].memberPedRefs.length) driveDetailAroundPlayer(HIREDS[i], HIRED, dt, false);
    if (npcBody) driveRing(npcBody, PRES, dt);
    driveNpcEvac(dt, PRES);
  });

  // ------------------------------------------------------------
  //  CHALLENGED: OFFICERS COME FOR THE MAN THEY GUARD.
  /* city/orders.js's people shout at somebody who has guards, and ask, once, at
     that moment, what the guards do about it (and once more ten seconds on, when
     the answer was to stand between):
       null     nobody guards him here
       "aside"  they step back from him and let it happen
       "stand"  they step between, hands empty, and say so
       "fight"  they draw
     WHO THEY ARE decides it. The state's own men do not draw on the state: an
     order is an order, and they step back at once (unless it is no arrest but
     a gang come to kill him). Paid men weigh what they are paid for against how
     many have come: a loyal crew stands in the way of an arrest and fights a
     killing, a crew that is owed wages or does not like him looks at its shoes.
     A gang's people stand by their boss while they are not badly outnumbered.
     Never a dice roll at the moment: a man's nerve is his own (his name, his
     temper), so the same crew answers the same way twice. */
  const CHAL = [];                    // {ped, men, by, mode, t}: whoever stands between, or has stepped back
  const CHAL_SAY = {
    aside: { state: ["They have a warrant, sir. Step out.", "It's signed. We can't help you with this."], paid: ["This isn't what we're paid for.", "Not our fight. Sorry."], gang: ["There's too many of them, boss."] },
    stand: { paid: ["That's close enough. Show us the paper.", "Nobody touches him until I've read that."], gang: ["You're not taking him anywhere.", "Turn round and walk away."] },
    fight: { state: ["Gun! Get him down!"], paid: ["Get back! Get back!"], gang: ["Light them up!"] },
  };
  function guardsAround(ped) {
    const out = [], P = ped.pos, near = function (q) { return q && !q.dead && !(q.ko > 0) && q !== ped && q.pos && !q.restraint && (q._subornT || 0) <= 0 && hyp(q.pos.x, q.pos.z, P.x, P.z) < 26 && Math.abs((q.pos.y || 0) - (P.y || 0)) < 4; };
    const D = state().details; let det = null, kind = "paid";
    for (const id in D) { const d = D[id]; if (d.principal && d.principal.kind === "sid" && ped._sid && d.principal.ref === ped._sid) { det = d; break; } }
    if (det) { for (let i = 0; i < det.memberPedRefs.length; i++) if (near(det.memberPedRefs[i])) out.push(det.memberPedRefs[i]); if (det.fundingSource === "treasury" || det.legalStatus === "state") kind = "state"; }
    if (!out.length && CBZ.powerGuardsOf) { try { const G = CBZ.powerGuardsOf(ped) || []; for (let i = 0; i < G.length; i++) if (near(G[i])) out.push(G[i]); if (out.length && out.every(function (q) { return q.kind === "cop" || q._powerCop || q.organization === "state"; })) kind = "state"; } catch (e) {} }
    if (!out.length && ped.gang != null) {
      const gs = CBZ.cityGangs || []; let boss = false;
      for (let i = 0; i < gs.length; i++) if (gs[i] && gs[i].boss === ped) boss = true;
      if (boss) { kind = "gang"; const L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) if (L[i] && L[i].gang === ped.gang && near(L[i])) out.push(L[i]); }
    }
    return { men: out, kind: kind, det: det };
  }
  function nerve(q) { let h = 7; const n = String(q.name || q.id || ""); for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) & 0xffff; return 0.25 + (h / 65535) * 0.45 + (q.aggr || 0) * 0.3; }
  function challenged(ped, o) {
    if (!ped || ped.dead || !ped.pos) return null;
    o = o || {};
    const G = guardsAround(ped), men = G.men;
    if (!men.length) return null;
    const by = (o.by || []).filter(function (q) { return q && !q.dead && q.pos; }), kill = o.verb === "kill", gang = /^gang/.test(String(o.inst || ""));
    let how;
    if (G.kind === "state") how = gang ? "fight" : "aside";
    else {
      let heart = 0; for (let i = 0; i < men.length; i++) heart += nerve(men[i]); heart /= men.length;
      const d = G.det;
      if (d && d.fundingSource === "wallet") heart -= 0.15;                      // hired by the day
      let loy = 0; for (let i = 0; i < men.length; i++) loy += men[i].organizationLoyalty != null ? men[i].organizationLoyalty : 60;
      heart += (loy / men.length - 60) / 160;                                    // what they think of him, and of what he pays
      if ((o.public | 0) >= 8) heart -= 0.08;                                    // a street full of people with telephones
      const odds = men.length / Math.max(1, by.length) * (o.inst === "army" ? 0.5 : 1), g0 = G.kind === "gang";
      const fights = heart + Math.min(0.5, (odds - 1) * 0.35) + (kill ? 0.3 : 0) + (g0 ? 0.15 : 0) + (gang && !g0 ? 0.2 : 0);
      if (fights > (kill ? 0.72 : 1.35)) how = "fight";                    // (to draw on officers with a warrant takes a great deal more than to defend a life)
      else if (kill || gang) how = "aside";                                      // nobody stands with empty hands before a man who has come to shoot
      else how = heart + (g0 ? 0.1 : 0) > 0.42 && odds > 0.3 && !o.again ? "stand" : "aside";
    }
    for (let i = CHAL.length - 1; i >= 0; i--) if (CHAL[i].ped === ped) CHAL.splice(i, 1);
    let lead = men[0]; for (let i = 1; i < men.length; i++) if (hyp(men[i].pos.x, men[i].pos.z, ped.pos.x, ped.pos.z) < hyp(lead.pos.x, lead.pos.z, ped.pos.x, ped.pos.z)) lead = men[i];
    const L = CHAL_SAY[how][G.kind] || CHAL_SAY[how].paid; if (L) say(lead, L[Math.floor(nerve(lead) * 97) % L.length], how === "aside" ? "#d8e6ff" : "#ffd6b0");
    if (how === "fight") {
      for (let i = 0; i < men.length; i++) {
        const q = men[i]; let t = null, td = 1e9; for (let k = 0; k < by.length; k++) { const e = hyp(by[k].pos.x, by[k].pos.z, q.pos.x, q.pos.z); if (e < td) { td = e; t = by[k]; } }
        if (!t) continue;
        release(q); q.rage = t; q.state = "fight"; q.path = null; q.pause = 0; q.fear = 0; q.alarmed = Math.max(q.alarmed || 0, 8); if (q.armed && q.ammo != null && q.ammo < 8) q.ammo = 40;
      }
    } else CHAL.push({ ped: ped, men: men.slice(0, 6), by: by, mode: how, t: how === "stand" ? 11 : 25 });
    return how;
  }
  // after everybody who walks these men has had his say this frame
  function tickChallenged(dt) {
    for (let i = CHAL.length - 1; i >= 0; i--) {
      const c = CHAL[i]; c.t -= dt;
      if (c.t <= 0 || !c.ped || c.ped.dead || !c.ped.pos) { CHAL.splice(i, 1); continue; }
      let ox = 0, oz = 0, n = 0; for (let k = 0; k < c.by.length; k++) { const b = c.by[k]; if (b && !b.dead && b.pos) { ox += b.pos.x; oz += b.pos.z; n++; } }
      if (!n) { CHAL.splice(i, 1); continue; }
      ox = ox / n - c.ped.pos.x; oz = oz / n - c.ped.pos.z; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
      for (let k = 0; k < c.men.length; k++) {
        const q = c.men[k]; if (!q || q.dead || q.ko > 0 || q.restraint || q.rage || q.state === "fight") continue;
        const side = (k - (c.men.length - 1) / 2) * 0.95, d = c.mode === "stand" ? 1.5 : -4.2;
        order(q, c.ped.pos.x + ox * d + oz * side, c.ped.pos.z + oz * d - ox * side, 2.4, Math.atan2(ox, oz), true, 0, 0, 0.3);
        q.state = "walk"; q.staffPost = null;
      }
    }
  }
  CBZ.onUpdate(42.4, function (dt) { if (CHAL.length && CBZ.game && CBZ.game.mode === "city") tickChallenged(dt || 0.016); });

  // ------------------------------------------------------------
  //  THE SEAM — detail(personId), alarm(x, z, reason), posture(personId)
  // ------------------------------------------------------------
  function resolveKey(personId) {
    const cur = presCurrent();
    if (personId == null || personId === "president") return cur && cur.kind !== "vacant" ? "president" : (MS.sec ? "president" : null);
    if (personId === "player") return cur && cur.kind === "player" ? "president" : "player";
    if (typeof personId === "string") {
      if (cur && cur.sid && personId === cur.sid) return "president";
      return "sid:" + personId;
    }
    if (typeof personId === "object") {
      if (cur && cur.ped && personId === cur.ped) return "president";
      if (isPlayerBody(personId)) return cur && cur.kind === "player" ? "president" : "player";
      if (personId._sid) return resolveKey(personId._sid);
      if (personId._power) return "power";
    }
    return null;
  }
  function unitView(ped, role) {
    return { ped: ped, role: role, post: { x: ped.pos.x, y: ped.pos.y || 0, z: ped.pos.z }, alive: !ped.dead };
  }
  function mansionPosts(units, posts, checkpoints) {
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      const r = u.role === "counter-sniper" ? SNIPER_RANGE : u.role === "gate" ? 14 : 10;
      if (!onDuty(u)) continue;
      posts.push({ role: u.role, x: u.x, y: u.y, z: u.z, r: r, manned: !!(u.ped && !u.ped.dead), lost: !!u.lost });
      if (u.ped) units.push({ ped: u.ped, role: u.role, post: { x: u.x, y: u.y, z: u.z }, alive: !u.ped.dead });
    }
    const G = MS.sec && MS.sec.gate;
    if (G) {
      checkpoints.push({ x: G.arch.x, z: G.arch.z, kind: "magnetometer" });
      checkpoints.push({ x: G.barrier.x, z: G.barrier.z, kind: "barrier", open: G.open() });
    }
  }
  function detailView(personId) {
    const key = resolveKey(personId);
    if (!key) return null;
    const units = [], posts = [], checkpoints = [];
    if (key === "president") {
      bindMansion();
      const cur = presCurrent() || { kind: "vacant" };
      if (cur.kind === "player") {
        const det = get("off_" + cur.seatId);
        if (det) for (let i = 0; i < det.memberPedRefs.length; i++) {
          const q = det.memberPedRefs[i]; if (q) units.push(unitView(q, q._protRole === "shift-leader" ? "shift-leader" : "agent"));
        }
      } else if (cur.kind === "npc" && cur.ped && CBZ.powerGuardsOf) {
        let gs = [];
        try { gs = CBZ.powerGuardsOf(cur.ped) || []; } catch (e) { gs = []; }
        for (let i = 0; i < gs.length; i++) units.push(unitView(gs[i], "ring"));
        const det = cur.seatId ? get("off_" + cur.seatId) : null;
        if (det) for (let i = 0; i < det.memberPedRefs.length; i++) if (det.memberPedRefs[i]) units.push(unitView(det.memberPedRefs[i], "agent"));
      }
      mansionPosts(units, posts, checkpoints);
      return {
        principal: { kind: cur.kind, name: cur.name || null, sid: cur.sid || null },
        posture: cur.kind === "vacant" ? (MS.lock ? "alert" : "normal") : PRES.posture,
        reason: PRES.reason || null, threat: PRES.threat && !PRES.threat.dead ? PRES.threat : null, units: units, posts: posts, checkpoints: checkpoints,
      };
    }
    if (key === "player") {
      const det = findPlayerDetail();
      if (det) for (let i = 0; i < det.memberPedRefs.length; i++) if (det.memberPedRefs[i]) units.push(unitView(det.memberPedRefs[i], "agent"));
      return { principal: { kind: "player", name: null, sid: null }, posture: HIRED.posture, reason: HIRED.reason || null, units: units, posts: posts, checkpoints: checkpoints };
    }
    if (key === "power" && personId && CBZ.powerGuardsOf) {
      let gs = [];
      try { gs = CBZ.powerGuardsOf(personId) || []; } catch (e) { gs = []; }
      for (let i = 0; i < gs.length; i++) units.push(unitView(gs[i], "ring"));
      return { principal: { kind: "npc", name: personId.name || null, sid: personId._sid || null }, posture: "normal", reason: null, units: units, posts: posts, checkpoints: checkpoints };
    }
    // a sid: the officeholder detail whose principal it is
    const sid = key.slice(4);
    const S = state();
    for (const id in S.details) {
      const d = S.details[id];
      if (d.principal && d.principal.ref === sid) {
        for (let i = 0; i < d.memberPedRefs.length; i++) if (d.memberPedRefs[i]) units.push(unitView(d.memberPedRefs[i], "agent"));
      }
    }
    return { principal: { kind: "npc", name: null, sid: sid }, posture: "normal", reason: null, units: units, posts: posts, checkpoints: checkpoints };
  }
  // who: the one it is about, when the caller knows him (then those on duty have a face to it, and not only a place)
  function alarmAt(x, z, reason, who) {
    // (`who` is a body, or nobody. The crowd's breach and the junta's handed over { hostile: true }: a threat without a place, and every guard on his way
    // to his post threw at it, each frame, and with him everything this updater does after him)
    if (who && (!who.pos || who.dead || friendly(who))) who = null;
    x = +x || 0; z = +z || 0;
    const r = String(reason || "alarm");
    const level = /shot|gun|fire|explos|bomb|attack|sniper/i.test(r) ? 2 : 1;
    const cur = presCurrent();
    const body = cur && cur.kind === "player" ? playerActor() : (cur && cur.ped) || null;
    const site = mansionSite();
    const nearPres = (body && body.pos && hyp(body.pos.x, body.pos.z, x, z) < 200) ||
      (site && site.rect && x > site.rect.minX - 60 && x < site.rect.maxX + 60 && z > site.rect.minZ - 60 && z < site.rect.maxZ + 60);
    if (nearPres) {
      const d = body && body.pos ? hyp(body.pos.x, body.pos.z, x, z) : 999;
      raise(PRES, d < 40 ? level : 1, r, x, z, who || null, !!who);
      return "president";
    }
    const P = CBZ.player;
    if (findPlayerDetail() && P && hyp(P.pos.x, P.pos.z, x, z) < 120) { raise(HIRED, level, r, x, z, null, false); return "player"; }
    return null;
  }
  /* STAND DOWN ENDS THE INCIDENT (city/orders.js: "Stand down", or the man
     the President ordered taken down is down). Owner's rule: the guns go
     away and stay away unless something NEW happens. So the posture record
     forgets its threat and everything already heard, drops to normal (or to
     the lockdown floor), the detail brain's phase is reset (calm), and the
     President's own people lose the alarm, the grudge and the reason that
     would put a gun back in their hand. A threat that is really still there
     is seen again by the next 4 Hz scan as a new incident. */
  function standDown(personId) {
    const key = resolveKey(personId == null ? "president" : personId);
    const ps = key === "player" ? HIRED : key === "president" ? PRES : null;
    if (!ps) return false;
    ps.threat = null; ps.hostile = false;
    ps.pend = 0; ps.pendReason = null; ps.pendThreat = null; ps.pendHostile = false;
    ps.calmT = CALM_DECAY;
    ps.quietFrom = clock;
    const Br = CBZ.brain;
    if (Br && typeof Br.now === "function") { try { ps.quietFromBr = Br.now(); } catch (e) {} }
    const floor = key === "president" && MS.lock ? 1 : 0;
    if (RANK[ps.posture] > floor) {
      ps.posture = LEVEL[floor]; ps.reason = floor ? "lockdown" : null; ps.since = clock;
      emitPres("security", { level: ps.posture, reason: ps.reason, at: { x: ps.at.x, z: ps.at.z } });
    }
    if (key === "president" && MS.challenge && MS.challenge.hostile) MS.challenge = null;
    const B = DB();
    const dk = key === "president" ? "player:pres" : "player:hired";
    if (B && B.calm) { B.calm(dk, disengage); if (key === "president") B.calm("pres:npc", disengage); }
    // his people: no alarm, no remembered offender, no standing reason
    const det = key === "president" ? (function () { const cur = presCurrent(); return cur && cur.kind === "player" ? get("off_" + cur.seatId) : null; })() : findPlayerDetail();
    const refs = det ? det.memberPedRefs : [];
    for (let i = 0; i < refs.length; i++) {
      const q = refs[i]; if (!q || q.dead) continue;
      q._detWhy = null; q.alarmed = 0; q._cbThreatSrc = null;
      const real = function (t) { return !!(t && !t.dead && (t.rampage || t.organization === "cell")); };
      if (q.mem && !real(q.mem)) q.mem = null;
      if (q.rage && !q._order && !real(q.rage)) disengage(q);
    }
    return true;
  }
  function postureOf(personId) {
    const key = resolveKey(personId);
    if (key === "president") return PRES.posture;
    if (key === "player") return HIRED.posture;
    return "normal";
  }
  // harness-only: where to point a camera
  function presidentialProbe() {
    bindMansion();
    const G = MS.sec && MS.sec.gate;
    const snipers = [], agents = [];
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      if (u.role === "counter-sniper") snipers.push({ x: u.x, y: u.y, z: u.z, manned: !!u.ped });
    }
    const cur = presCurrent();
    const det = cur && cur.kind === "player" ? get("off_" + cur.seatId) : null;
    if (det) for (let i = 0; i < det.memberPedRefs.length; i++) if (det.memberPedRefs[i]) agents.push(det.memberPedRefs[i]);
    return {
      gate: G ? { arch: { x: G.arch.x, y: 0, z: G.arch.z }, barrier: { x: G.barrier.x, z: G.barrier.z }, open: G.open(), lamp: G.lamp } : null,
      snipers: snipers, agents: agents,
      posts: MS.units.map(function (u) { return { id: u.id, role: u.role, x: u.x, y: u.y, z: u.z, ped: u.ped || null, lost: u.lost, after: !!u.after }; }),
      posture: PRES.posture, lockdown: MS.lock,
    };
  }

  // "Add to your detail" (statecraft.js): the man is on the roster now and on
  // his way (THE SHIFT), from the guard room or by car. Returns the men sent.
  function dispatchGuard(det) {
    if (!det) return 0;
    const svc = svcOf(det);
    if (!svc.mustered || svc.men.length >= wantCount(det)) return 0;             // the opening shift counts him already
    newMan(det, "home", clock + 6);
    return 1;
  }
  /* A CHANGE OF KIT IS NOT A CHANGE OF MEN. president_regime.js re-arms the
     President's detail by despawning it "so the next spawn re-cuts them": six
     men walked off and six strangers came. His own men are handed the new gun
     instead, each when you are not looking at him (or when he is next off the
     street), and nobody goes anywhere. Any other detail's bodies walk off. */
  function despawnOrRekit(det, now) {
    if (det && det === PDET && !now) {
      const gear = GEAR[clamp(det.gearTier | 0, 0, 2)];
      for (let i = 0; i < det.memberPedRefs.length; i++) {
        const q = det.memberPedRefs[i]; if (!q || q.dead) continue;
        q.weapon = gear.weapon; q.ammo = gear.ammo; q.maxHp = gear.hp; q.hp = Math.min(q.hp, gear.hp);
        if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(q); } catch (e) {} }
      }
      return;
    }
    despawnMembers(det, now);
  }

  // ============================================================
  //  PUBLIC API
  // ============================================================
  CBZ.protection = {
    create, dissolve, details, get, mustering,
    spawnMembers, despawnMembers: despawnOrRekit, dropMember, driveEscort: driveDetail, moveToward,
    dispatchGuard, isUnseenSpot,
    // may a guard come into the world, or leave it, here (the motorcade asks it too)
    offstage: offstage, farOut: farOut,
    // the President's men are still getting into the column's cars (motorcade.js waits for them)
    boardingNow: boardingNow,
    // the one-mover seam for anybody walking a body beside a principal
    order: order, release: release, frameOf: frameOf,
    notePrincipalHp, attemptsOn,
    hire, suborn, detailOf,
    reset, GEAR, HIRE_CAP,
    // THE SEAM (see the header): Hitman and everybody else read these
    detail: detailView, alarm: alarmAt, posture: postureOf, standDown: standDown,
    formationSlot: formationSlot,
    // any power.js principal's ring on the detail brain (agency.js's marks)
    guardRing: guardRing,
    // one aimed rifle shot from a posted man at a target past the street
    // brain's 46 m (tracer, report, a real hit or a miss): the roof men of
    // any detail, not only the Mansion's
    longShot: longShot,
    setGateOverrun: setGateOverrun,
    gateDefenseCount: gateDefenseCount, outOfIt: outOfIt,
    relieve: relieve, inHouse: houseAt, errand: errand, friendly: friendly,
    // the ring round a President who is not the player: his men, him, and whose President he is
    npcRing: function () { const b = PRESBODY.b, S = presCurrent(); return !b || isPlayerBody(b) || !_ring.length ? null : { men: _ring, body: b, us: S && S.seatId || "republic" }; }, giveGround: giveGround, fallBack: fallBack, his: his,
    challenged: challenged,
    _presidential: presidentialProbe,
    serialize: function () {
      const S = state();
      const out = {};
      for (const id in S.details) {
        const d = S.details[id];
        out[id] = {
          principal: { kind: d.principal.kind, ref: d.principal.ref },
          gearTier: d.gearTier, formation: d.formation, postings: (d.postings || []).slice(),
          fundingSource: d.fundingSource, wageRate: d.wageRate, legalStatus: d.legalStatus,
          memberCount: d.memberCount, escalated: d._escalated || 0,
          // the Service's roster for this detail (THE SERVICE'S ROSTER)
          svc: d._svc ? { v: 2, seed: d._svc.seed, serial: d._svc.serial, standby: d._svc.standby | 0, day: d._svc.day, selfKills: d._svc.selfKills | 0,
            men: d._svc.men.map(function (m) { return { id: m.id, seed: m.seed, name: m.name, gender: m.gender, lead: m.lead, met: !!(m.met || (m.ped && m.ped.nameKnown)), hp: Math.round((m.ped ? m.ped.hp : m.hp) || 0) || null }; }) } : null,
        };
      }
      return { v: 1, nextId: S.nextId, details: out, attempts: Object.assign({}, S.attempts) };
    },
    apply: function (obj) {
      reset();
      if (!obj || obj.v !== 1) return;
      const S = state();
      S.nextId = obj.nextId || 1;
      S.attempts = Object.assign({}, obj.attempts || {});
      for (const id in (obj.details || {})) {
        const m = obj.details[id];
        S.details[id] = {
          id, principal: { kind: m.principal.kind, ref: m.principal.ref != null ? m.principal.ref : null },
          memberPedRefs: [],   // runtime-only — re-materializes lazily (see header)
          memberCount: m.memberCount | 0, gearTier: clamp(m.gearTier | 0, 0, 2),
          formation: m.formation || "escort", postings: (m.postings || []).map((p) => ({ x: p.x, z: p.z })),
          fundingSource: m.fundingSource || "treasury", wageRate: m.wageRate,
          legalStatus: m.legalStatus || "state", _escalated: m.escalated || 0, _hpMemo: null, _svc: null,
        };
        // the same people come back on (a save from before the roster had names kept only how many)
        if (m.svc) {
          const v = svcOf(S.details[id]);
          v.day = m.svc.day != null ? m.svc.day : null; v.selfKills = m.svc.selfKills | 0;
          if (m.svc.men) {
            v.seed = m.svc.seed | 0; v.serial = m.svc.serial | 0; v.standby = m.svc.standby != null ? m.svc.standby | 0 : STANDBY;
            v.men = m.svc.men.map(function (q) { return { id: q.id, seed: q.seed, name: q.name, gender: q.gender, hp: q.hp, lead: !!q.lead, met: !!q.met, rel: 1, st: "home", due: 0, ped: null }; });
          } else if (m.svc.books != null) v.oldBooks = m.svc.books | 0;
        }
      }
    },
  };
  CBZ.protectionReset = reset;
  // A RUN STARTS ON THIS CHARACTER'S OWN BOOK, synchronously (city/mode.js).
  // The hydrate below used to be the only way back, on a later frame and
  // only when the ledger OBJECT changed: a same-session restart kept the
  // wiped state, and a title-screen switch committed it into the outgoing
  // character's save before the tick ever ran.
  CBZ.protectionRunStart = function () { reset(); _hydratedLedger = null; hydrateFromLedger(); };

  // ============================================================
  //  SINGLE-PLAYER PERSIST — polity.js's own dual-rider pattern: stamp the
  //  live registry onto g.cityWorld right before the existing commit/collect
  //  save hooks run, hydrate back out whenever that ledger object's REFERENCE
  //  changes. Own idempotence flag (_protWrap).
  // ------------------------------------------------------------
  function stampProtection() {
    const led = g.cityWorld;
    if (led && typeof led === "object") led.prot = CBZ.protection.serialize();
  }
  let _ensureProtectionSaveWraps_done = false;
  function ensureProtectionSaveWraps() {
    // ONE-SHOT INSTALL (chain-growth fix): the old guard checked the
    // module flag on the CURRENT top-of-chain function, so once any
    // later module wrapped above us the flag vanished from the top and
    // we re-wrapped EVERY tick - ~20 such modules made the commit chain
    // grow unboundedly (stack overflow on save; found by the P5 full-
    // stack harness). A module-local boolean wraps exactly once, ever.
    if (_ensureProtectionSaveWraps_done) return;
    _ensureProtectionSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._protWrap) {
      const w = function () { stampProtection(); return commit.apply(this, arguments); };
      w._protWrap = true; CBZ.cityWorldCommit = w;
    }
    if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._protWrap) {
      const col = CBZ.cityWorldCollect;
      const wc = function () { stampProtection(); return col.apply(this, arguments); };
      wc._protWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  let _hydratedLedger = null;
  function hydrateFromLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydratedLedger) return;
    _hydratedLedger = led;
    if (led.prot) CBZ.protection.apply(led.prot);
  }
  if (CBZ.onUpdate) {
    // 46.07 — between polity.js's 46.03 hydrate and officials.js's 46.08 mint
    // check, so a restored detail roster exists before officials.js decides
    // whether it needs to mint anything fresh this run.
    CBZ.onUpdate(46.07, function () {
      if (!g) return;
      ensureProtectionSaveWraps();
      hydrateFromLedger();
    });
  }
})();
