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
     doorway. They never appear in front of you: a body that has fallen far
     behind is moved up only while neither end is on screen. Inside the
     Mansion or the West Wing they do not crowd you: two stand either side
     of the door of your office upstairs, the rest hold the building doors.
   · Anyone else near the Mansion (within 180 m of its grounds): uniformed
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
   · the player President's detail: 5 standing (the record's runtime
     `standing`), plus one body per "bigger detail" order (memberCount, the
     only number militia.js counts). A fallen agent is off the Service's
     roster; replacements are dispatched after minutes and walk in from out
     of sight (THE SERVICE'S ROSTER below).
   · Mansion posts: 3 gate officers (+2 in a lockdown, +6 facing the crowd
     at the protest pen while one is open, city/perimeter.js), 4 on the roof,
     2 on the wall walk. Spawned within 180 m of the grounds, released past
     260 m, killed stays dead until the next day.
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
     CBZ.protection.alarm(x, z, reason) -> "president"|"player"|null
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

  // top up memberPedRefs to memberCount, spawning at (x,z) with the detail's
  // current gear loadout. Cheap no-op once the roster is full.
  // `standing` (runtime, never saved) is bodies the STATE owes a principal on
  // top of memberCount: the President's detail of six. militia.js's headcount
  // test reads memberCount only, so a standing detail never becomes a militia.
  // `cap` (optional) = the most bodies this call may post: the Service sends
  // a set number of replacements, not "up to the record"
  function spawnMembers(detail, A, x, z, spawnRng, cap) {
    if (!detail || !A || !A.root || !CBZ.cityMakePed) return 0;
    const r = spawnRng || rng;
    const gear = GEAR[clamp(detail.gearTier | 0, 0, 2)];
    const want = Math.min(Math.max(0, (detail.memberCount | 0) + (detail.standing | 0)),
      cap != null ? detail.memberPedRefs.length + Math.max(0, cap | 0) : 1e9);
    let guard = 0, made = 0;
    const isPlaying = !!(CBZ.game && CBZ.game.state === "playing");
    const allowVis = !isPlaying || isBootCurtain();
    const originUnseen = !!(x != null && z != null && (!isPlaying || isUnseenSpot(x, z, 0, { minD: 12, allowOccluded: false }) || isUnseenSpot(x, z, 0, { minD: 12, occMinD: 6 })));
    while (detail.memberPedRefs.length < want && guard++ < HIRE_CAP + 8) {
      const i = detail.memberPedRefs.length;
      const ang = (i / Math.max(1, want)) * Math.PI * 2;
      const px = x + Math.cos(ang) * 1.7, pz = z + Math.sin(ang) * 1.7;
      const slotUnseen = !isPlaying || isUnseenSpot(px, pz, 0, { minD: 12, allowOccluded: false });
      if (isPlaying && !slotUnseen && !originUnseen) break;
      const sx = slotUnseen ? px : x;
      const sz = slotUnseen ? pz : z;
      let q = null;
      try {
        // THE SHARED POST (city/occupy.js) — same four lines, one call.
        // Degrade-safe: without occupy.js the inline branch is the prior code.
        const o = {
          src: "protection:detail", rng: r, parent: A.root, controlled: true,
          archetype: "security", job: jobFor(detail), wealth: 0.4,
          armed: true, weapon: gear.weapon, aggr: 0.6, hp: gear.hp,
          allowVisibleSpawn: allowVis,
        };
        if (CBZ.cityPostNpc) q = CBZ.cityPostNpc(sx, sz, o);
        else {
          q = CBZ.cityMakePed(sx, sz, r, o);
          if (q) { A.root.add(q.group); CBZ.cityPeds.push(q); }
        }
      } catch (e) { q = null; }
      if (!q) break;
      q.controlled = true; q.ammo = gear.ammo; q.maxHp = gear.hp;
      q._protUnit = detail.id;
      // a Secret Service agent is his job: only his own verbs (city/orders.js:
      // Stand down / Hold / Follow / Clear room), never the
      // street's Flirt / Mug / Pickpocket
      if (jobFor(detail) === "secret service") q._iOnly = true;
      // DRESS: the job IS the uniform. "secret service" / "hired security"
      // cast city/outfits.js CAT.detail (black suit, white shirt, black tie,
      // shades, earpiece) through jobFit inside cityPostNpc -> makePed, and
      // every later re-dress re-reads the same job. The old dressAs(q, "suit")
      // here painted CAT.suit, whose painter picks a suit style off the rig id:
      // that was the President's detail in tan / powder-blue / white suits.
      if (CBZ.cityRelShift) CBZ.cityRelShift(q, "recruited", 0.5);   // a fresh hire starts with SOME goodwill, not none
      detail.memberPedRefs.push(q);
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
     the world only when nobody can see him. Without those layers: removed. */
  function leavePed(p, tag) {
    if (!p || p.dead || !p.pos || !CBZ.leave) { removePed(p); return; }
    release(p);
    p._protUnit = null; p._protInbound = null; p._protIndoor = null; p._protRole = null;
    let walked = false;
    if (CBZ.cityDismiss && CBZ.cityPeds && CBZ.cityPeds.indexOf(p) >= 0) {
      try { walked = !!CBZ.cityDismiss(p, { familiar: ["state", "detail"], line: null, nod: 0.4, job: null }); } catch (e) { walked = false; }
    }
    CBZ.leave.go(p, { tag: tag || "protection", remove: removePed, drive: !walked });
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
  function hire(gearTier) {
    const S = state();
    let det = findPlayerDetail();
    if (det && det.memberCount >= HIRE_CAP) {
      if (CBZ.city) CBZ.city.note("Security detail already at full strength (" + HIRE_CAP + ").", 2.2);
      return null;
    }
    const tier = clamp(gearTier | 0, 0, 2);
    const effTier = det ? Math.max(det.gearTier, tier) : tier;
    const gear = GEAR[effTier];
    const disc = (CBZ.cityWealth && CBZ.cityWealth.tierPerk) ? CBZ.cityWealth.tierPerk("bodyguardDisc") : 0;
    const cost = Math.round(gear.hireCost * (1 - disc));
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
    const A = arena(), P = CBZ.player;
    if (A && P) {
      const origin = unseenApproachSpot(P) || dispatchOrigin(P);
      if (origin) {
        const before = det.memberPedRefs.length;
        spawnMembers(det, A, origin.x, origin.z, rng, 1);
        for (let i = before; i < det.memberPedRefs.length; i++) {
          const q = det.memberPedRefs[i];
          if (q) { q._protInbound = clock; q._protProg = null; }
        }
      }
    }
    if (CBZ.city) CBZ.city.note("Hired security (" + gear.weapon + ") · " + det.memberCount + "/" + HIRE_CAP + " on your detail.", 2.6);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return det;
  }

  // order 35.75 — right after officials.js's 35.73 (both peek at "who's
  // embodied right now" the same frame) and vips.js's 35.7. Hired security is
  // the ONE flavor with no other module driving its spawn/follow, so it gets
  // a full standalone tick; the sid-kind Secret Service details are driven
  // inline by officials.js's own tick (see that file).
  CBZ.onUpdate(35.75, function (dt) {
    tickSuborn(dt);
    const gm = CBZ.game; if (!gm || gm.mode !== "city") return;
    const det = findPlayerDetail(); if (!det || det.memberCount <= 0) return;
    const A = arena(); const P = CBZ.player; if (!A || !P || P.dead) return;
    if (det.memberPedRefs.length < det.memberCount) {
      const origin = unseenApproachSpot(P) || dispatchOrigin(P);
      if (origin) {
        const before = det.memberPedRefs.length;
        spawnMembers(det, A, origin.x, origin.z, rng, det.memberCount - det.memberPedRefs.length);
        for (let i = before; i < det.memberPedRefs.length; i++) {
          const q = det.memberPedRefs[i];
          if (q) { q._protInbound = clock; q._protProg = null; }
        }
      }
    }
    // THE FOLLOW lives in the security tick (35.795, driveDetailAroundPlayer):
    // the same diamond, alert and shield logic as the President's detail.
    // city/boarding.js still seats these bodies in your car
    // (CBZ.boardingHolds is honoured there).
  });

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
            const nm = gd.name || "a guard";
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
    if (CBZ.cityFeed) CBZ.cityFeed("" + (ped.name || "A guard") + " steps aside for " + SUBORN_WINDOW + "s.", "#7ed957");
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
  const POSTS_NEAR = 180, POSTS_FAR = 260;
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
    if (CBZ.cityOriginIntroActive && CBZ.cityOriginIntroActive()) return true;
    return false;
  }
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
  function safeSpot(x, z, y) { return isUnseenSpot(x, z, y, { minD: 14, occMinD: 5 }); }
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
  // Find an unseen staging point near a target (tx, tz) where a ground officer
  // can enter the world invisibly to the camera and walk onto their post.
  // Pass 1 requires strictly off-frustum (never in front of the camera even behind fences);
  // Pass 2 falls back to opaque solid building wall occlusion only if needed.
  function stageSpotFor(tx, tz, ty, P, site) {
    const base = CBZ.cam && isFinite(CBZ.cam.yaw) ? CBZ.cam.yaw : (P ? playerHeading(P) + Math.PI : 0);
    for (let occPass = 0; occPass < 2; occPass++) {
      const checkOpts = { minD: 16, occMinD: 10, allowOccluded: occPass === 1 };
      // 1) Mansion flanks / behind gatehouse / around compound perimeter
      if (site && site.rect) {
        const R = site.rect, cx = (R.minX + R.maxX) * 0.5, cz = (R.minZ + R.maxZ) * 0.5;
        const cands = [
          { x: R.minX - 6, z: cz }, { x: R.maxX + 6, z: cz },
          { x: cx, z: R.minZ - 6 }, { x: cx, z: R.maxZ + 6 },
          { x: R.minX + 6, z: R.minZ + 6 }, { x: R.maxX - 6, z: R.minZ + 6 },
          { x: R.minX + 6, z: R.maxZ - 6 }, { x: R.maxX - 6, z: R.maxZ - 6 },
        ];
        for (let i = 0; i < cands.length; i++) {
          const c = cands[i];
          if (hyp(c.x, c.z, tx, tz) > 85) continue;
          if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(c.x, c.z)) continue;
          if (!walkableSpot(c.x, c.z, 0)) continue;
          if (isUnseenSpot(c.x, c.z, 0, checkOpts)) return c;
        }
      }
      // 2) Ring around the target, biased behind the camera's sightline
      const radii = [22, 32, 44];
      for (let ri = 0; ri < radii.length; ri++) {
        const rad = radii[ri];
        for (let k = 0; k < CATCH_A.length; k++) {
          const a = base + CATCH_A[k];
          const x = tx + Math.sin(a) * rad, z = tz + Math.cos(a) * rad;
          if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) continue;
          if (!walkableSpot(x, z, 0)) continue;
          if (isUnseenSpot(x, z, 0, checkOpts)) return { x: x, z: z };
        }
      }
    }
    return null;
  }
  // Unseen nearby arrival spot for newly hired / reinforced player security.
  function unseenApproachSpot(P) {
    if (!P || !P.pos) return null;
    if (isBootCurtain()) return { x: P.pos.x, z: P.pos.z };
    const hb = playerHeading(P);
    const bld = indoorBuilding(P);
    if (bld) {
      const dp = doorPost(bld, 0);
      if (dp && isUnseenSpot(dp.x, dp.z, 0, { minD: 12, occMinD: 8 })) return dp;
    }
    const c = catchUpSpot(P, hb, 0);
    if (c) return c;
    return stageSpotFor(P.pos.x, P.pos.z, 0, P, MS.site);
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
  // read at the 2 Hz spawn beat, not per frame (the export copies every room)
  let _officeRoom = null;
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
  function friendly(p) {
    if (!p) return true;
    if (p._coup || p._turned || p._presStorm) return false;      // a minister in an announced coup, a man who turned on him, is not his
    // (a visitor he sent for, from the road to the road: president_office.js badge)
    return !!(p._presGuest || p._protUnit || p._powerOf || p._vipGuard || p.kind === "cop" || p.isFamily ||
      p.organization === "military" || p.organization === "state" || p._venueStaff || p.companion ||
      p._occupySrc === "motorcade" || p._presPublic || p._presRaid || p.swat || p._stateStaff || p._presStaff || p._presOfficer);
  }
  function longGunName(w) { return /rifle|carbine|ak|sniper|lmg|shotgun|rocket|bazooka|launcher/i.test(String(w || "")); }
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
    if (!body || !(CBZ.isAimingWeapon && CBZ.isAimingWeapon()) || typeof CBZ.aimedActor !== "function") return false;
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
  function teleport(ped, x, z, y) {
    ped.pos.x = x; ped.pos.z = z; ped.path = null; ped._boardRun = false;
    setTarget(ped, x, z);
    if (CBZ.cityFloorPed) { try { CBZ.cityFloorPed(ped, y || 0); } catch (e) {} }
    else ped.pos.y = y || 0;
    if (CBZ.moves) CBZ.moves.reset(CBZ.moves.motor(ped), ped.pos);   // a teleport is not a stride
  }
  // catch-up: a body far from where it belongs moves there ONLY when BOTH its
  // current position AND the destination are strictly out of camera sight.
  // Never force-teleport in view on a timer.
  function relocateIfFar(ped, x, z, y, far, dt) {
    const d = hyp(ped.pos.x, ped.pos.z, x, z) + Math.abs((ped.pos.y || 0) - (y || 0)) * 4;
    if (d < far) { ped._protLagT = 0; return false; }
    if (isUnseenSpot(ped.pos.x, ped.pos.z, ped.pos.y, { minD: 12, occMinD: 5 }) &&
        isUnseenSpot(x, z, y, { minD: 14, occMinD: 5 })) {
      teleport(ped, x, z, y); ped._protLagT = 0; return true;
    }
    return false;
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
    if (q.rage && !q._order && friendly(q.rage)) { q.rage = null; if (q.state === "fight" || q.state === "confront") q.state = "walk"; }
    if (q.mem && friendly(q.mem)) q.mem = null;
    if (q._post && q._post.seen && friendly(q._post.seen)) q._post.seen = null;
    if (state && (q.npcWanted || q.npcHeat)) { q.npcWanted = 0; q.npcHeat = 0; }
  }
  function engage(ped, t) {
    if (!t || t.dead || friendly(t)) return;
    if (ped && ped._carries) return;  // the football aide does not fight (city/warroom.js THE FOOTBALL)
    release(ped);                     // the fight brain (peds.js + combat_iq) moves him now
    ped.rage = t; ped.state = "fight"; ped.path = null; ped.pause = 0; ped._boardRun = false;
    ped.fear = 0; ped.alarmed = Math.max(ped.alarmed || 0, 8);
    if (ped.armed && ped.ammo != null && ped.ammo < 8) ped.ammo = 60;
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
  function raise(ps, level, reason, x, z, threat, hostile) {
    if (level > ps.pend) { ps.pend = level; ps.pendReason = reason; ps.pendAt.x = x; ps.pendAt.z = z; }
    if (threat && !threat.dead && (!ps.pendThreat || hostile)) ps.pendThreat = threat;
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
  //  THE MANSION POSTS — real bodies while the player is within 180 m of the
  //  grounds, released past 260 m. Deterministic stations from the geometry
  //  govcomplex.js published (site.security). Killed stays dead until the
  //  next day (a replacement is on shift in the morning).
  // ------------------------------------------------------------
  const MS = {
    site: null, sec: null, units: [], live: false, hostiles: [], hostileT: 0,
    challenge: null, gateHostile: null, gateHostileT: 0, pSide: 1, lampT: 0, gateLineT: 0,
    lock: false, pen: false, overrun: false, scanT: 0, gateT: 0, snipeT: 0,
  };
  function unitSpec(id, role, x, y, z, face, extra) {
    const u = { id: id, role: role, x: x, y: y || 0, z: z, face: face || 0, ped: null, lost: false, waitT: 0,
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
  function penNow() { return !!(CBZ.perimeter && CBZ.perimeter.penOpen && MS.site && CBZ.perimeter.penOpen(MS.site.id)); }
  function onDuty(u) { return !(u.lockdown && !MS.lock) && !(u.pen && !MS.pen); }
  function releasePosts() {
    for (let i = 0; i < MS.units.length; i++) dropUnit(MS.units[i]);
    MS.live = false;
  }
  // a post stood down (off duty, the player far, a rebind): he walks off it
  function dropUnit(u) {
    const p = u.ped; u.ped = null; u.target = null;
    if (!p) return;
    if (p._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(p, "released"); } catch (e) {} }
    if (p.dead) return;
    leavePed(p, "protection:post");
  }
  function spawnUnit(u, A, at) {
    if (!CBZ.cityPostNpc || !A || !A.root) return null;
    const sx = at ? at.x : u.x, sz = at ? at.z : u.z;
    const o = { src: "protection:mansion", parent: A.root, face: u.face, controlled: true, wealth: 0.45, allowVisibleSpawn: isBootCurtain() };
    if (u.role === "gate") {
      Object.assign(o, { kind: "security", archetype: "security", job: "uniformed division officer", armed: true, weapon: "SMG", aggr: 0.7, hp: 170 });
    } else if (u.role === "counter-sniper") {
      Object.assign(o, { kind: "security", archetype: "security", job: "counter-sniper", armed: true, weapon: u.spotter ? "Rifle" : "Sniper",
        aggr: 0.7, hp: 170, pin: true, floorY: u.y });
    } else {
      Object.assign(o, { kind: "security", archetype: "security", job: "secret service", armed: true, weapon: "SMG", aggr: 0.7, hp: 170 });
    }
    let q = null;
    try { q = CBZ.cityPostNpc(sx, sz, o); } catch (e) { q = null; }
    if (!q) return null;
    q.controlled = true; q.ammo = u.role === "counter-sniper" ? 40 : 120; q.maxHp = 170;
    q._protUnit = "mansion"; q._protRole = u.role; q.organization = "state"; q.organizationLoyalty = 100;
    q.nameKnown = false;
    // on post: no street verbs. They take the President's orders about a man
    // (city/orders.js Attack); the gate officer clears a protest
    // (city/president_public.js "Clear the gate")
    q._iOnly = true;
    if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(q); } catch (e) {} }
    // dress comes from the job (outfits.js jobFit): gate "uniformed division
    // officer" -> police uniform, "counter-sniper" -> all-black tactical with
    // gloves, "secret service" (agents + patrol) -> the detail's black suit.
    if (u.role === "gate" && CBZ.cityPostStand) {
      // THE SHARED POST RECORD (garrison.js) — its stationed brain (hold the
      // slot, leash, bolt and come back) runs this officer between challenges;
      // `driven` because this file decides when the brain gets the body.
      try {
        CBZ.cityPostStand(q, {
          x: u.x, z: u.z, face: u.face, kind: "checkpoint", relaxed: true, driven: true,
          tag: "protection:gate:" + u.id, job: "uniformed division officer", leash: 18, senses: 45,
          threat: function (actor) { return gateThreatFor(actor); },
        });
      } catch (e) {}
    }
    return q;
  }
  function gateThreatFor(actor) {
    if (!actor || (actor._subornT || 0) > 0) return null;
    if (MS.gateHostile && !MS.gateHostile.dead && hyp(MS.gateHostile.pos.x, MS.gateHostile.pos.z, actor.pos.x, actor.pos.z) < 50) return MS.gateHostile;
    if (PRES.hostile && PRES.threat && !PRES.threat.dead && hyp(PRES.threat.pos.x, PRES.threat.pos.z, actor.pos.x, actor.pos.z) < 50) return PRES.threat;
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
  function tickPostSpawns(dt, A, P) {
    const site = MS.site;
    if (!site || !MS.sec) return;
    if (!MS.live) {
      if (!nearMansion(site, P, POSTS_NEAR)) return;
      MS.live = true;
    } else if (!nearMansion(site, P, POSTS_FAR)) { releasePosts(); return; }
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      if (u.ped) {
        if (u.ped.dead) { u.lost = true; if (u.ped._post && CBZ.cityPostRelease) { try { CBZ.cityPostRelease(u.ped, "dead"); } catch (e) {} } u.ped = null; continue; }
        if (CBZ.cityPeds && CBZ.cityPeds.indexOf(u.ped) < 0) { u.ped = null; continue; }   // swept, not shot: re-man
        if (!onDuty(u)) { dropUnit(u); }
        continue;
      }
      if (u.lost) continue;
      if (!onDuty(u)) continue;
      if (CBZ.citySpawnDraining) continue;
      // Never force-spawn inside camera view. If the post itself is strictly
      // off-frustum, man it directly; for any ground post inside the camera
      // cone (even near a gatehouse corner or iron fence), stage the officer
      // at a strictly off-frustum flank/perimeter spot and let them walk in.
      // Roof counter-snipers are pinned, so they simply wait until unseen.
      if (isUnseenSpot(u.x, u.z, u.y, { minD: 16, allowOccluded: false })) {
        u.ped = spawnUnit(u, A, null);
        u.waitT = 0;
      } else if (u.role !== "counter-sniper") {
        const stg = stageSpotFor(u.x, u.z, u.y, P, site);
        if (stg) {
          u.ped = spawnUnit(u, A, stg);
          u.waitT = 0;
        }
      }
    }
  }

  // ---- per-frame: the gate officers, the wall walk, the roof ----
  function driveGateUnit(u, dt) {
    const q = u.ped;
    if ((q._subornT || 0) > 0) { release(q); q.state = "idle"; q.speed = 0; disengage(q); return; }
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
    if ((q._subornT || 0) > 0) { release(q); q.state = "idle"; q.speed = 0; disengage(q); return; }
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
  function snipeCandidate(sx, sz, body) {
    const pa = playerActor(), P = CBZ.player;
    const cur = presCurrent();
    const playerIsPres = !!(cur && cur.kind === "player");
    let best = null, bd = SNIPER_RANGE, fast = 0;
    if (P && !P.dead && !playerIsPres && pa) {
      const d = hyp(P.pos.x, P.pos.z, sx, sz);
      if (d < SNIPER_RANGE) {
        let why = 0;
        if (MS.gateHostile === pa || (PRES.hostile && PRES.threat === pa)) why = 2;
        else if (body && playerAimsAt(body)) why = 2;
        else if (playerLongGunOut() && CBZ.isAimingWeapon && CBZ.isAimingWeapon()) why = 1;
        if (why) { best = pa; bd = d; fast = why; }
      }
    }
    if (!best || fast < 2) {
      for (let i = 0; i < MS.hostiles.length; i++) {
        const h = MS.hostiles[i]; if (!h || h.dead) continue;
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
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(_from.x, _from.y, _from.z, _to.x, _to.y, _to.z)) return false;
    if (CBZ.actorAimAt) { try { CBZ.actorAimAt(q, t); } catch (e) {} }
    const P = CBZ.player;
    let pHit = 0.92 - d / 480;
    if (isP && P && P._protSpeed > 3.5) pHit -= 0.2;               // a running man is a hard shot
    const hitRoll = !(Math.random() > Math.max(0.2, pHit));
    if (CBZ.tracer) { try { CBZ.tracer(_from, _to, { muzzleScale: 1.2, hit: hitRoll, shooter: q, weapon: "sniper", targetActor: isP ? P : t }); } catch (e) {} }
    if (CBZ.gunVoice) { try { CBZ.gunVoice("Sniper", P ? hyp(_from.x, _from.z, P.pos.x, P.pos.z) : 0); } catch (e) {} }
    if (!hitRoll) return true;                                      // runtime feel: a miss
    if (isP) {
      if (CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(72, q.pos.x, q.pos.z, "shot by a counter-sniper", false, q); } catch (e) {} }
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
    for (let i = 0; i < MS.units.length; i++) {
      const u = MS.units[i];
      if (u.role !== "counter-sniper" || !u.ped || u.ped.dead) continue;
      const q = u.ped;
      if ((q._subornT || 0) > 0) { u.target = null; continue; }
      const c = snipeCandidate(q.pos.x, q.pos.z, body);
      if (!c) { u.target = null; u.aimT = 0; u.called = false; continue; }
      if (u.target !== c.t) { u.target = c.t; u.aimT = 0; u.called = false; }
      u.aimT += dtScan;
      if (u.spotter) {
        if (!u.called) { u.called = true; say(q, c.why >= 2 ? "Shooter. I have him." : "Long gun. Watching him.", "#ffd6a0"); }
        continue;
      }
      // the settle: an armed hostile gets under a second, a man merely
      // holding a rifle up gets three seconds to lower it
      const settleT = c.why >= 2 ? 0.9 : 3.0;
      if (c.why === 1 && u.aimT > 0.5) raise(PRES, 1, "long gun", c.t.pos.x, c.t.pos.z, c.t, false);
      if (u.aimT < settleT) continue;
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
  function gateSay(G, text, force) {
    if (!force && clock - MS.gateLineT < 2.4) return;
    MS.gateLineT = clock;
    say(gateOfficer(G.arch.x, G.arch.z), text, "#ffe0a8");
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
       coming  alive and on the way: walking to his post, or called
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
      if (q ? hyp(q.pos.x, q.pos.z, u.x, u.z) < 8 : !MS.live) onPost++; else coming++;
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
    if (MS.lock && !mc) wantOpen = false;
    if (MS.overrun) wantOpen = true;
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
    // -- the challenge resolves
    const ch = MS.challenge;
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
        if ((ch.armed && ch.t > 1.2 && drawn(w)) || aims || depth > 6.5) {
          ch.hostile = true;
          gateSay(G, ch.armed ? "Gun! Drop it! Drop it!" : "Stop! On the ground!", true);
          MS.gateHostile = w; MS.gateHostileT = 0;
          G.setLamp("alarm");
          raise(PRES, 1, "gate breach", w.pos.x, w.pos.z, w, true);
          if (isPlayerBody(w) && CBZ.cityAddStars) { try { CBZ.cityAddStars(2); } catch (e) {} }
        } else if (depth > 2.5 && ch.warned < 1) { ch.warned = 1; gateSay(G, "Stop right there. Do not take another step.", true); }
        else if (ch.t > 7 && ch.warned < 2) { ch.warned = 2; gateSay(G, "Turn around and walk back out. Now.", true); }
      } else if (ch.hostile && ch.t > 45) { MS.challenge = null; G.setLamp("idle"); }
    }
    if (MS.gateHostile) {
      MS.gateHostileT += dtScan;
      const h = MS.gateHostile;
      if (h.dead || MS.gateHostileT > 60 || hyp(h.pos.x, h.pos.z, G.x, G.z) > 140) { MS.gateHostile = null; }
    }
    if (MS.lampT > 0) { MS.lampT -= dtScan; if (MS.lampT <= 0 && !MS.challenge) G.setLamp("idle"); }
    if (MS.lock && !MS.challenge && G.lamp === "idle") G.setLamp("alarm");
    if (!MS.lock && !MS.challenge && (G.lamp === "alarm" || G.lamp === "deny") && MS.lampT <= 0) G.setLamp("idle");
  }
  function refreshHostiles(site) {
    const H = MS.hostiles; H.length = 0;
    const peds = CBZ.cityPeds || [];
    const cx = site.cx, cz = site.cz;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || friendly(p)) continue;
      if (!(p._stormer || p.rampage || p.organization === "cell" || (p.armed && p.rage && (p.rage._protUnit || p.rage._powerOf || p.rage === PRESBODY.b)))) continue;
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
    const bx = body.pos.x, bz = body.pos.z;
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
      if (friendly(p)) continue;
      const atHim = p.rage === body || (p.rage && (p.rage._protUnit === det || p.rage._powerOf));
      if (p._stormer || p.rampage || p.organization === "cell" || atHim) {
        if (p.armed) raise(ps, d < 30 ? 2 : 1, "armed attacker", p.pos.x, p.pos.z, p, true);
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
      try { CBZ.presidentPublic.evacuate(ps.reason || "security"); return; } catch (e) {}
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
    const sec = MS.sec; if (!sec || !sec.doors.mansion) { EV.phase = null; return; }
    const door = sec.doors.mansion;
    EV.t += dt;
    if (EV.phase === "door") {
      const ox = door.x - door.nx * 0.6, oz = door.z - door.nz * 0.6;
      if (goTo(p, ox, oz, true, dt, null, false) < 1.4 || EV.t > 12) { EV.phase = "inside"; EV.t = 0; }
    } else if (EV.phase === "inside") {
      if (goTo(p, sec.safe.x, sec.safe.z, true, dt, Math.atan2(-door.nx, -door.nz), false) < 0.9 || EV.t > 10) {
        if (EV.t > 10) teleport(p, sec.safe.x, sec.safe.z, 0);
        EV.phase = "hold"; EV.t = 0;
      }
    } else if (EV.phase === "hold") {
      release(p); p.state = "idle"; p.speed = 0; setTarget(p, p.pos.x, p.pos.z);
      if (ps.posture === "normal") { EV.phase = "return"; EV.t = 0; }
    } else if (EV.phase === "return") {
      const pin = EV.pin;
      if (!pin) { EV.phase = null; EV.ped = null; return; }
      if (goTo(p, pin.x, pin.z, false, dt, pin.face, false) < 0.8 || EV.t > 40) {
        if (EV.t > 40) teleport(p, pin.x, pin.z, 0);
        release(p);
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
    if (!q || q.dead) return true;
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
    e.hostile = !!(ps && ps.hostile && e.threat);
    // is the posture about a gun? (the detail brain draws in alert / hold
    // only then; an unarmed gate breach is a tight formation, not drawn guns)
    e.gun = !!(ps && ps.posture !== "normal" && GUN_REASONS[ps.reason]);
    e.threatAt.x = ps ? ps.at.x : 0; e.threatAt.z = ps ? ps.at.z : 0;
    e.crowd = ps ? (ps._crowd | 0) : 0;
    e.door = !!(principal && principal.pos && nearDoor(principal.pos.x, principal.pos.z));
    e.peds = CBZ.cityPeds || null;
    e.also = own ? null : playerActor();          // they look at YOU too, when you are not the man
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
    B.escort("pres:npc", ped, _ring, dt, envFor(ps, ped, "pres:npc"));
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
    const side = (k % 2) ? 1 : -1, lat = 1.4 * side;
    return { x: d.x - d.nx * 3.4 + (-d.nz) * lat, z: d.z - d.nz * 3.4 + d.nx * lat, face: Math.atan2(-d.nx, -d.nz) };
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
    const inOval = function (x, z) {
      if (!ap || !ap.depth || !ap.span) return true;
      const u = (x - ap.x) * ap.nx + (z - ap.z) * ap.nz, v = (x - ap.x) * ap.tx + (z - ap.z) * ap.tz;
      const hd = ap.depth / 2, hs = ap.span / 2;
      return ((u - hd) / hd) * ((u - hd) / hd) + (v / hs) * (v / hs) < 0.86;
    };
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
    if (off(post.x, post.z) >= NEED && (inside ? side(post.x, post.z) < -0.3 && inOval(post.x, post.z) : side(post.x, post.z) > 0.3)) return post;
    let best = null, bd = 1e9;
    for (let dx = -3; dx <= 3.001; dx += 0.25) for (let dz = -3; dz <= 3.001; dz += 0.25) {
      const x = post.x + dx, z = post.z + dz, d = dx * dx + dz * dz;
      if (d >= bd) continue;
      if (inside ? (side(x, z) > -0.6 || !inOval(x, z)) : side(x, z) < 0.6) continue;
      if (off(x, z) < NEED || !standable(x, z, post.y)) continue;
      best = { x: x, z: z, y: post.y, face: post.face }; bd = d;
    }
    return best || post;
  }
  function standable(x, z, y) {
    const L = CBZ.colliders || [], r = 0.45;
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
  // put one of the pair straight on his door post (the opening shift, or a
  // body that has to come up from the ground floor while nobody is looking)
  function standOfficePost(q, post, tag, snap) {
    if (snap) teleport(q, post.x, post.z, post.y);
    if (CBZ.cityFloorPed) { try { CBZ.cityFloorPed(q, post.y); } catch (e) {} }
    release(q);
    q._protIndoor = tag; q.staffPost = { x: post.x, z: post.z, face: post.face };
    q.state = "idle"; q.speed = 0; q._boardRun = false;
    if (snap && q.group) q.group.rotation.y = post.face;
  }
  function wantCount(det) { return Math.max(0, (det.memberCount | 0) + (det.standing | 0)); }
  /* ------------------------------------------------------------
     THE SERVICE'S ROSTER. Owner (2026-10-09): "I keep killing all my
     security and they keep spawning in around me. That's not realistic."
     A fallen agent used to come back 20 s later, posted beside the
     President. Now the Secret Service keeps a ROSTER for the detail
     (svc.books: the agents assigned to him) and nobody is posted near him
     after the opening shift:
       · a dead agent is gone from the roster (books - 1). Killing one
         yourself is an act (politics.act "kill" by "self"): the Service's
         loyalty takes it, and the detail's size follows that loyalty
         (politics.detailSize, read into det.standing every frame).
       · replacements are DISPATCHED after minutes (an attack's losses:
         2-4 min; agents you killed: 4-7 min). The missing men are posted
         together at a real place out of sight (the Service's post at the
         Mansion door, or a point 80-130 m off where you are not looking)
         and WALK in, routed (q._protInbound), never teleported beside you.
       · a sour Service sends one man where it owes more and says so on the
         phone; below SVC_REFUSE it sends nobody ("We're not sending more men
         to die, sir.").
       · the roster refills by NEW HIRES, one per game day, up to what the
         Service will stand round him; none while it is refusing.
       · a Service that no longer believes in him pulls men off: an agent
         past det.standing walks away and is gone once out of sight.
     The opening shift (the detail's first muster of a run) is the one time
     agents are posted at him: they are on duty when he takes office.
     ------------------------------------------------------------ */
  const SVC_REFUSE = 15;              // Secret Service loyalty under which nobody is sent
  const SVC_GRUDGE = 35;              // under this the Service sends one man and says so
  const SVC_ATTACK_T = [120, 240];    // s: replacements after an attack's losses
  const SVC_SELF_T = [240, 420];      // s: after agents YOU killed
  const SVC_FAR = [80, 130];          // m: where a dispatched team is posted from
  function ssLoyalty() {
    const PM = CBZ.politics;
    if (!PM || typeof PM.instLoyalty !== "function") return 85;
    try { const L = +PM.instLoyalty("ss"); return isFinite(L) ? L : 85; } catch (e) { return 85; }
  }
  function svcOf(det) {
    if (!det._svc) det._svc = { books: wantCount(det), day: null, mustered: false, dueAt: null, selfKills: 0, pushDay: null };
    return det._svc;
  }
  function today() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  // the Director's voice: a line on the phone (people talk to you; no panel)
  function directorSays(line) {
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 3.2 }); return; } catch (e) {} }
    if (CBZ.city && CBZ.city.note) CBZ.city.note(line, 3);
  }
  // a man of the detail fell: off the books, and the Service decides when
  // (and whether) to send the next
  function serviceLoss(det, q) {
    const svc = svcOf(det);
    svc.books = Math.max(0, svc.books - 1);
    const byYou = !!(q && q._presByPlayer);
    if (byYou) {
      svc.selfKills++;
      // THE ACT (city/politics.js). presidency.js's kill-cause wrap reports
      // this death as well; politics counts a body once (_politicsCounted).
      const PM = CBZ.politics;
      if (PM && typeof PM.act === "function") { try { PM.act("kill", { target: q, by: "self" }); } catch (e) {} }
    }
    const span = byYou ? SVC_SELF_T : SVC_ATTACK_T;
    const at = clock + span[0] + rng() * (span[1] - span[0]);
    // the team is sent once the LAST loss has been weighed: a later loss
    // never brings it sooner, and a killing of yours pushes it back
    svc.dueAt = svc.dueAt == null ? at : (byYou ? Math.max(svc.dueAt, at) : svc.dueAt);
  }
  // somewhere real and out of his sight a dispatched team is posted from
  function dispatchOrigin(P) {
    const ok = function (x, z) {
      if (hyp(x, z, P.pos.x, P.pos.z) < 45) return false;
      if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) return false;
      if (!walkableSpot(x, z, 0)) return false;
      return isUnseenSpot(x, z, 0, { minD: 45, allowOccluded: false });
    };
    // the Service's own post: the Mansion's front door
    const dp = doorPost("mansion", 0);
    if (dp && ok(dp.x, dp.z)) return dp;
    const a0 = rng() * Math.PI * 2;
    for (let k = 0; k < 16; k++) {
      const a = a0 + k * 2.399, R = SVC_FAR[0] + (SVC_FAR[1] - SVC_FAR[0]) * ((k * 0.37) % 1);
      const x = P.pos.x + Math.sin(a) * R, z = P.pos.z + Math.cos(a) * R;
      if (ok(x, z)) return { x: x, z: z };
    }
    return null;
  }
  // the opening shift: where the first muster stands — strictly out of camera
  // view during live play (never falls back to an in-view spot).
  function musterSpot(P, isPres) {
    const y = P.pos.y || 0;
    if (y > 0.5) {
      const dp = doorPost((isPres && indoorBuilding(P)) || "mansion", 0);
      if (dp && isUnseenSpot(dp.x, dp.z, 0, { minD: 8, occMinD: 4.5 })) return { x: dp.x, z: dp.z };
    }
    if (isBootCurtain()) {
      const h = playerHeading(P);
      const x = P.pos.x - Math.sin(h) * 9, z = P.pos.z - Math.cos(h) * 9;
      return { x: x, z: z };
    }
    const base = CBZ.cam && isFinite(CBZ.cam.yaw) ? CBZ.cam.yaw : playerHeading(P) + Math.PI;
    const radii = [18, 24, 34];
    for (let ri = 0; ri < radii.length; ri++) {
      const R = radii[ri];
      for (let k = 0; k < CATCH_A.length; k++) {
        const a = base + CATCH_A[k];
        const x = P.pos.x + Math.sin(a) * R, z = P.pos.z + Math.cos(a) * R;
        if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) continue;
        if (!walkableSpot(x, z, 0)) continue;
        if (isUnseenSpot(x, z, 0, { minD: 15, occMinD: 6 })) return { x: x, z: z };
      }
    }
    return dispatchOrigin(P);
  }
  // an open spot 18-32 m from him, strictly out of camera sight, outdoors, dry,
  // with a clear walk to him (never inside view at any distance)
  const CATCH_A = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.25, -2.25, Math.PI];
  function catchUpSpot(P, hb, y) {
    const base = CBZ.cam && isFinite(CBZ.cam.yaw) ? CBZ.cam.yaw : hb + Math.PI;
    for (let k = 0; k < CATCH_A.length * 2; k++) {
      const a = base + CATCH_A[k % CATCH_A.length], R = k < CATCH_A.length ? 18 + (k % 3) * 2 : 26 + (k % 3) * 3;
      const x = P.pos.x + Math.sin(a) * R, z = P.pos.z + Math.cos(a) * R;
      if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) continue;
      if (!walkableSpot(x, z, y || 0)) continue;
      if (!isUnseenSpot(x, z, y || 0, { minD: 16, allowOccluded: false })) continue;
      if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(x, (y || 0) + 1.2, z, P.pos.x, (P.pos.y || 0) + 1.2, P.pos.z)) continue;
      return { x: x, z: z };
    }
    return null;
  }
  function officeStillPlacing() {
    const PO = CBZ.presidentOffice;
    if (!PO || typeof PO.placing !== "function") return false;
    try { return !!PO.placing(); } catch (e) { return false; }
  }
  // he took office at his desk: place the two office-door agents ONLY at posts
  // that are unseen (or during boot before play starts). If the inside post is
  // currently in camera view during live play, stage that agent outside in the
  // outer office behind the solid wall/door so he walks in naturally instead of
  // popping in front of the player.
  function postOpeningShift(det, P) {
    if (!indoorBuilding(P)) return;
    const room = readOfficeRoom();
    if (!room || Math.abs((P.pos.y || 0) - (room.floorY || 0)) > 1.5) return;
    _officeRoom = room;
    assignRoles(det);
    const O = CBZ.presidentOffice;
    const D = O && O.doorway ? O.doorway() : null;
    let k = 0;
    for (let i = 0; i < det.memberPedRefs.length && k < 2; i++) {
      const q = det.memberPedRefs[i];
      if (!q || q.dead || q._protRole === "shift-leader") continue;
      const inside = k === 0;
      const post = officeDoorPost(room, inside);
      k++;
      if (!post) continue;
      if (isBootCurtain() || isUnseenSpot(post.x, post.z, post.y, { minD: 10, occMinD: 4.5 })) {
        standOfficePost(q, post, "portal", true);
      } else if (D && D.out2 && isUnseenSpot(D.out2.x, D.out2.z, post.y, { minD: 4, occMinD: 3.5 })) {
        // Behind the Oval Office wall in the outer office: let him walk in
        teleport(q, D.out2.x, D.out2.z, post.y);
        if (q.group) q.group.visible = true;
        q._spawnHidden = false;
      }
    }
  }
  function serviceTick(det, A, P, isPres) {
    const svc = svcOf(det);
    const cap = wantCount(det);                      // what the Service will stand round him now
    const L = ssLoyalty();
    // NEW HIRES: one a game day, up to what the Service will stand
    const d = today();
    if (svc.day == null) svc.day = d;
    if (d !== svc.day) {
      const days = Math.max(1, d - svc.day); svc.day = d;
      if (L >= SVC_REFUSE && svc.books < cap) svc.books = Math.min(cap, svc.books + days);
      svc.selfKills = Math.max(0, svc.selfKills - days);
    }
    if (CBZ.citySpawnDraining) return;
    const want = Math.min(cap, svc.books);
    const have = det.memberPedRefs.length;
    if (!svc.mustered) {
      if (isPres && officeStillPlacing()) {
        if (svc.waitFrom == null) svc.waitFrom = clock;
        if (clock - svc.waitFrom < 6) return;
      }
      if (have < want) {
        const m = musterSpot(P, isPres);
        if (!m || m.x == null) return;              // defer until an unseen spot exists; never spawn in view
        spawnMembers(det, A, m.x, m.z, rng, want - have);
      }
      svc.mustered = true;
      if (isPres) postOpeningShift(det, P);
      return;
    }
    // A SERVICE THAT NO LONGER BELIEVES IN HIM pulls men off the detail
    if (have > cap) {
      for (let i = det.memberPedRefs.length - 1; i >= 0 && det.memberPedRefs.length > cap; i--) {
        const q = det.memberPedRefs[i];
        if (!q || q._order || q._protRole === "shift-leader") continue;
        det.memberPedRefs.splice(i, 1);
        if (q.dead) continue;
        unpostIndoor(q); release(q); disengage(q);
        leavePed(q, "protection:pulled");
      }
      svc.books = Math.min(svc.books, cap);
      return;
    }
    if (have >= want) return;
    // the missing men come when the Service sends them, not before
    if (svc.dueAt == null) svc.dueAt = clock + SVC_ATTACK_T[0] + rng() * (SVC_ATTACK_T[1] - SVC_ATTACK_T[0]);
    if (clock < svc.dueAt) return;
    if (L < SVC_REFUSE) {
      // nobody comes; the Director says so, once a day
      if (svc.pushDay !== d) { svc.pushDay = d; directorSays("We're not sending more men to die, sir."); }
      svc.dueAt = clock + 600;
      return;
    }
    let n = want - have;
    if (L < SVC_GRUDGE || svc.selfKills >= 2) {
      // a sour Service sends one man where it owes more, and says so
      if (svc.pushDay !== d) { svc.pushDay = d; directorSays(svc.selfKills >= 2 ? "We're not sending more men to die, sir. You get one." : "One agent, sir. That's all I can spare."); }
      n = Math.min(n, 1);
    }
    const o = dispatchOrigin(P);
    if (!o) { svc.dueAt = clock + 2; return; }   // nowhere out of his sight right now: shortly
    const before = det.memberPedRefs.length;
    spawnMembers(det, A, o.x, o.z, rng, n);
    for (let i = before; i < det.memberPedRefs.length; i++) {
      const q = det.memberPedRefs[i];
      if (q) { q._protInbound = clock; q._protProg = null; }
    }
    // whoever is still owed comes in a later car
    svc.dueAt = det.memberPedRefs.length < want ? clock + 60 + rng() * 60 : null;
  }
  // a dispatched man on his way in: routed to the President at a run; he
  // joins the formation inside 8 m. Stuck (no progress for 20 s) while out
  // of sight, he is moved up to a spot 30-37 m off, also out of sight.
  function driveInbound(q, P, dt) {
    const d = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) + Math.abs((q.pos.y || 0) - (P.pos.y || 0)) * 4;
    if (d < 8) { q._protInbound = null; q._protProg = null; release(q); return false; }
    const pr = q._protProg || (q._protProg = { d: d, t: clock });
    if (d < pr.d - 1) { pr.d = d; pr.t = clock; }
    else if (clock - pr.t > 20 && safeSpot(q.pos.x, q.pos.z, q.pos.y)) {
      const a0 = rng() * Math.PI * 2;
      for (let k = 0; k < 8; k++) {
        const a = a0 + k * 0.785, R = 30 + k;
        const x = P.pos.x + Math.sin(a) * R, z = P.pos.z + Math.cos(a) * R;
        if (CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z)) continue;
        if (!walkableSpot(x, z, 0)) continue;
        if (!isUnseenSpot(x, z, (P.pos.y || 0) > 0.5 ? 0 : (P.pos.y || 0), { minD: 25, occMinD: 10 })) continue;
        teleport(q, x, z, (P.pos.y || 0) > 0.5 ? 0 : (P.pos.y || 0));
        break;
      }
      pr.d = 1e9; pr.t = clock;
    }
    goTo(q, P.pos.x, P.pos.z, true, dt, null, false);
    return true;
  }
  // the shift leader (the CP, the body man) is the first living member and
  // STAYS the same man until he falls
  function assignRoles(det) {
    let lead = null;
    for (let i = 0; i < det.memberPedRefs.length; i++) {
      const q = det.memberPedRefs[i];
      if (q && !q.dead && q._protRole === "shift-leader") { lead = q; break; }
    }
    for (let i = 0; i < det.memberPedRefs.length; i++) {
      const q = det.memberPedRefs[i]; if (!q) continue;
      if (!lead && !q.dead) lead = q;
      q._protRole = q === lead ? "shift-leader" : "agent";
    }
  }
  function unpostIndoor(q) {
    if (q._protIndoor) { q._protIndoor = null; q.staffPost = null; }
  }
  const _form = [];
  function driveDetailAroundPlayer(det, ps, dt, isPres) {
    const P = CBZ.player, peds = det.memberPedRefs, n = peds.length;
    const principal = playerActor();
    const inCar = !!(P.driving || P._vehicle);
    const bld = isPres ? indoorBuilding(P) : null;
    const room = bld ? officeRoom() : null;
    const hot = ps.posture !== "normal" && !!(ps.threat && !ps.threat.dead);
    const y = P.pos.y || 0;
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
    _form.length = 0;
    let k = 0;                                   // non-leader index, by roster order (stable)
    for (let i = 0; i < n; i++) {
      const q = peds[i];
      if (!q || q.dead) continue;
      if (q._order) continue;
      keepFaith(q, isPres);                      // city/orders.js has the others (guarding / tailing / going after someone)
      const leader = q._protRole === "shift-leader";
      const ki = leader ? -1 : k++;
      if (CBZ.boardingHolds && CBZ.boardingHolds(q)) continue;
      if ((q._subornT || 0) > 0) { release(q); unpostIndoor(q); disengage(q); q.state = "idle"; q.speed = 0; continue; }
      // ---- sent by the Service, still on his way in (serviceTick) ----------
      if (q._protInbound != null && isPres && driveInbound(q, P, dt)) continue;
      if (hot) unpostIndoor(q);
      // ---- he is driving: hold, and catch up when he gets out -----------
      if (inCar && !hot) { if (!q._protIndoor) { q.state = "idle"; q.speed = 0; q._boardRun = false; setTarget(q, q.pos.x, q.pos.z); } continue; }
      // ---- indoors in the Mansion or the West Wing, calm: posts -----------
      if (bld && !hot && ps.posture === "normal") {
        const dpost = (ki === 0 || ki === 1) ? officeDoorPost(room, ki === 0) : null;
        if (dpost) {
          // the office door: one inside it in sight of the desk, one outside
          const x = dpost.x, z = dpost.z, face = dpost.face;
          const dy = Math.abs((q.pos.y || 0) - room.floorY);
          const dd = hyp(q.pos.x, q.pos.z, x, z) + dy * 4;
          if (q._protIndoor === "portal" && dd < 1.2) { turnTo(q, face, dt); continue; }
          q._protIndoor = null; q.staffPost = null;
          if (dd < 0.5 || relocateIfFar(q, x, z, room.floorY, 0.8, dt)) standOfficePost(q, dpost, "portal");
          else if (dy < 1.0) goTo(q, x, z, false, dt, face, false);   // same floor: walk to the post
          else { release(q); q.state = "idle"; q.speed = 0; setTarget(q, q.pos.x, q.pos.z); }
          continue;
        }
        unpostIndoor(q);
        const other = bld === "mansion" ? "wing" : "mansion";
        const dp = leader ? doorPost(bld, 0) : doorPost(ki === 2 ? other : bld, ki + 1);
        if (dp) {
          if ((q.pos.y || 0) > 1.0) { relocateIfFar(q, dp.x, dp.z, 0, 0.5, dt); continue; }
          if (!relocateIfFar(q, dp.x, dp.z, 0, 60, dt)) goTo(q, dp.x, dp.z, false, dt, dp.face, false);
          continue;
        }
      }
      unpostIndoor(q);
      // ---- on another floor, or hopelessly behind: come to him -----------
      const hb = playerHeading(P);
      const dyP = Math.abs((q.pos.y || 0) - y);
      if (dyP > 1.5) {
        // NEVER teleport an agent 2.2 m behind the player on steps/balconies/exits!
        // Only relocate when genuinely stranded on another storey AND both source
        // and an unseen catch-up spot (>=16 m out of view) are strictly unseen.
        const distXZ = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z);
        if ((dyP > 2.4 || distXZ > 28) && isUnseenSpot(q.pos.x, q.pos.z, q.pos.y, { minD: 12, occMinD: 5 })) {
          const c = y > 0.5
            ? (function () { const O = CBZ.presidentOffice, D = O && O.doorway ? O.doorway() : null; return D && D.out2 && isUnseenSpot(D.out2.x, D.out2.z, y, { minD: 6, occMinD: 4.5 }) ? D.out2 : null; })()
            : catchUpSpot(P, hb, y);
          if (c) { teleport(q, c.x, c.z, y); continue; }
        }
        if (dyP <= 3.6) {
          // Steps, portico, or short elevation diff: walk normally rather than popping
          goTo(q, P.pos.x, P.pos.z, distXZ > 10, dt, null, false);
        } else {
          // Different building storey while still visible: hold cleanly until unseen
          release(q); q.state = "idle"; q.speed = 0; setTarget(q, q.pos.x, q.pos.z);
        }
        continue;
      }
      // far behind on the street: while strictly out of sight (at ANY distance,
      // never maxDistance:100), move to an unseen spot 18-32 m off and walk in.
      if (hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) > 45) {
        const unseen = isUnseenSpot(q.pos.x, q.pos.z, q.pos.y, { minD: 12, occMinD: 6 });
        const c = unseen ? catchUpSpot(P, hb, y) : null;
        if (c) { teleport(q, c.x, c.z, y); continue; }
        goTo(q, P.pos.x, P.pos.z, true, dt, null, false);
        continue;
      }
      _form.push(q);
    }
    // ---- THE FORMATION, THE SCAN, THE SHIELD: the detail brain -----------
    const B = DB(); if (!B || !principal) return;
    const key = isPres ? "player:pres" : "player:hired";
    B.escort(key, principal, _form, dt, envFor(ps, principal, key));
  }

  // ------------------------------------------------------------
  //  THE TICK
  // ------------------------------------------------------------
  let scanAcc = 0, spawnAcc = 0, gateAcc = 0, busWired = false;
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
    bindMansion();
    const cur = presCurrent();
    const playerIsPres = !!(cur && cur.kind === "player");
    const npcBody = cur && cur.kind === "npc" && cur.ped && !cur.ped.dead ? cur.ped : null;
    PRESBODY.b = playerIsPres ? playerActor() : npcBody;
    const pdet = playerIsPres && !P.dead ? presidentDetail(cur) : null;
    // a president's standing detail stops standing the moment he stops being one
    const S = state();
    for (const id in S.details) {
      const d = S.details[id];
      if (d !== pdet && d.standing) { d.standing = 0; while (d.memberPedRefs.length > wantCount(d)) { leavePed(d.memberPedRefs.pop(), "protection:stooddown"); } }
    }

    // ---- spawns (2 Hz) ----
    spawnAcc += dt;
    const doSpawn = spawnAcc >= 0.5;
    if (doSpawn) {
      if (!MS.lock && lockActive()) MS.lock = true;
      else if (MS.lock && !lockActive() && pres() && typeof pres().lockdown === "function") MS.lock = false;
      MS.pen = !!(CBZ.perimeter && CBZ.perimeter.penOpen && MS.site && CBZ.perimeter.penOpen(MS.site.id));
      tickPostSpawns(spawnAcc, A, P);
      if (playerIsPres) _officeRoom = readOfficeRoom();
      spawnAcc = 0;
    }
    if (pdet) {
      // prune the dead and the swept, then top the detail back up near him
      for (let i = pdet.memberPedRefs.length - 1; i >= 0; i--) {
        const q = pdet.memberPedRefs[i];
        // swept by the world (a streaming drain), not killed: still on the
        // books, so serviceTick dispatches him from out of sight rather than
        // re-triggering an around-player opening muster
        if (!q || (CBZ.cityPeds && CBZ.cityPeds.indexOf(q) < 0)) {
          pdet.memberPedRefs.splice(i, 1);
          if (q && !q.dead) { const svc = svcOf(pdet); svc.dueAt = Math.min(svc.dueAt != null ? svc.dueAt : clock, clock + 1); }
          continue;
        }
        // a fallen agent is off the Service's roster (THE SERVICE'S ROSTER)
        if (q.dead) { pdet.memberPedRefs.splice(i, 1); serviceLoss(pdet, q); }
      }
      if (doSpawn) serviceTick(pdet, A, P, true);
      assignRoles(pdet);
    }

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
      const hd = playerIsPres ? null : findPlayerDetail();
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
      if (gateAcc >= 0.2) { if (MS.live) tickGate(gateAcc, playerIsPres); gateAcc = 0; }
      try { MS.sec.gate.step(dt); } catch (e) {}
    }

    // ---- per frame: bodies ----
    if (MS.live) {
      // (all of them first: the first man's brain must not find the second still "wanted")
      for (let i = 0; i < MS.units.length; i++) { const q = MS.units[i].ped; if (q && !q.dead && !q._order) keepFaith(q, true); }
      for (let i = 0; i < MS.units.length; i++) {
        const u = MS.units[i];
        if (!u.ped || u.ped.dead) continue;
        // the President took him off his post (city/orders.js Follow): that
        // file walks him until Stand down, then the post brain has him again
        if (u.ped._order) continue;
        if (u.role === "gate") driveGateUnit(u, dt);
        else if (u.role === "patrol") drivePatrolUnit(u, dt);
        else driveRoofUnit(u, dt);
      }
    }
    if (pdet && !P.dead) driveDetailAroundPlayer(pdet, PRES, dt, true);
    else if (!P.dead) {
      const hd = findPlayerDetail();
      if (hd && hd.memberPedRefs.length) driveDetailAroundPlayer(hd, HIRED, dt, false);
    }
    if (npcBody) driveRing(npcBody, PRES, dt);
    driveNpcEvac(dt, PRES);
  });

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
  function alarmAt(x, z, reason) {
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
      raise(PRES, d < 40 ? level : 1, r, x, z, null, false);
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
      posts: MS.units.map(function (u) { return { id: u.id, role: u.role, x: u.x, y: u.y, z: u.z, ped: u.ped || null, lost: u.lost }; }),
      posture: PRES.posture, lockdown: MS.lock,
    };
  }

  // Dispatch a reinforcement onto a detail from a strictly unseen origin so
  // ordering "Add to your detail" (statecraft.js) never pops a guard beside you.
  function dispatchGuard(det, A, P, spawnRng) {
    if (!det || !A || !P || !P.pos) return 0;
    const svc = svcOf(det);
    svc.books = Math.max(svc.books || 0, wantCount(det));
    const origin = unseenApproachSpot(P) || dispatchOrigin(P);
    if (!origin) {
      svc.dueAt = Math.min(svc.dueAt != null ? svc.dueAt : clock + 1, clock + 1);
      return 0;
    }
    const before = det.memberPedRefs.length;
    const made = spawnMembers(det, A, origin.x, origin.z, spawnRng || rng, 1);
    for (let i = before; i < det.memberPedRefs.length; i++) {
      const q = det.memberPedRefs[i];
      if (q) { q._protInbound = clock; q._protProg = null; }
    }
    return made;
  }

  // ============================================================
  //  PUBLIC API
  // ============================================================
  CBZ.protection = {
    create, dissolve, details, get,
    spawnMembers, despawnMembers, dropMember, driveEscort: driveDetail, moveToward,
    dispatchGuard, isUnseenSpot,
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
    gateDefenseCount: gateDefenseCount,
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
          svc: d._svc ? { books: d._svc.books | 0, day: d._svc.day, selfKills: d._svc.selfKills | 0 } : null,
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
          legalStatus: m.legalStatus || "state", _escalated: m.escalated || 0, _hpMemo: null,
          _svc: m.svc ? { books: m.svc.books | 0, day: m.svc.day != null ? m.svc.day : null, mustered: false, dueAt: null, selfKills: m.svc.selfKills | 0, pushDay: null } : null,
        };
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
