/* ============================================================
   entities/crowd.js: THE BODIES OF UNIT B.

   entities/ambientstate.js is the men (one numeric row each: where he is, what
   he carries, what he holds against you). systems/unitb.js is their day. This
   file is the walking and the bodies: the nearest of them, as many as the
   device can draw, each wear a full rig registered in CBZ.npcs, so every
   system that can rob, hit, question, drop or loot an inmate can do it to one
   of these. A row with no rig still lives his day (unitb.js moves him).

   One step is twenty times a second (fixedStep: the motor, the fights, the
   elbows); the rigs are drawn between steps (bodies).

     CBZ.alertCrowd(x, z, r, strength)   something violent just happened there
     CBZ.resetCrowd()                    a new run
     CBZ.refreshCrowdBudget()            the quality tier changed
============================================================ */
(function () {
  "use strict";
  const CBZ0 = window.CBZ;
  if (!CBZ0) return;
  /* BUILT WITH THE PRISON (core/prisonlazy.js), as if at this script's parse
     point: forty eight rigs are 2.7k objects no other game should carry. */
  (CBZ0.definePrison || function (n, f) { f(); })("entities/crowd.js", function () {
  const CBZ = window.CBZ, S = CBZ.ambient, U = CBZ.unitB || null;
  if (!CBZ || !S || !S.total || !U) return;

  const TOTAL = S.total, FIXED = 1 / 20, ACT = S.ACTIVITY, FAR_AWAY = -1000;
  // the most bodies this device will ever stand at once
  const CAP = Math.max(0, Math.min(TOTAL, CBZ.CROWD_REAL_ACTORS == null ? (CBZ.deviceClass === "phone" ? 24 : 48) : CBZ.CROWD_REAL_ACTORS | 0));
  const root = new THREE.Group();
  root.name = "unit-b-men";
  root.userData.dynamic = true;
  (CBZ.prisonRoot || CBZ.scene).add(root);

  let frame = 0, simTime = 0, fixedAcc = 0, pickAcc = 1;

  /* ============================================================
     WHO HAS A BODY. `active` holds the rows that are walked and drawn; each of
     them has a rig from the pool, and a dead man keeps his until nobody can
     see it (systems/bodyfall.js corpseLaw).
     ============================================================ */
  const activeId = new Int32Array(CAP), slotOf = new Int32Array(TOTAL).fill(-1);
  const selected = new Uint8Array(TOTAL), nearId = new Int32Array(CAP), nearD2 = new Float64Array(CAP);
  let activeCount = 0;
  const rigOf = new Int32Array(TOTAL).fill(-1);
  const pool = [];

  /* THE VALUABLE HE WEARS: a chain round the neck, a watch on the wrist, off
     the kits every other game uses, fitted to this body. A gold tooth and a
     roll of cash are in his mouth and his pocket and show nothing. */
  function wear(a, item) {
    const want = item === 1 ? "chain" : item === 2 ? "watch" : null;
    if (a._worn === want) return;
    if (a._chainGrp) { if (CBZ.jewel) CBZ.jewel.release(a._chainGrp); a._chainGrp = null; }
    if (a._worn === "watch" && CBZ.wristwatch) CBZ.wristwatch.wear(a.char, null);
    a._worn = want;
    if (want === "chain" && CBZ.jewel) a._chainGrp = CBZ.jewel.necklace(a.char, "curb");
    else if (want === "watch" && CBZ.wristwatch) CBZ.wristwatch.wear(a.char, "steel");
  }
  // of the people, the build and the cut of the man who needs it first; skin, hair and face are each man's own (dress)
  function makeRig(i, id) {
    const kin = S.heritage[id], his = CBZ.somebody ? CBZ.somebody("yard|" + id, { fem: false, age: [20, 64], heritage: kin }) : { skin: 0xd0a389, hair: 0x2a2018 };
    const rig = CBZ.makeCharacter(Object.assign({ legs: 0xff7a1a, torso: 0xff7a1a, collar: 0xff9747, arms: 0xff7a1a, stripes: 0xc85c00, shoes: 0x2b2b2b }, his));
    rig.group.position.y = FAR_AWAY; rig.group.visible = false;
    root.add(rig.group);
    const actor = {
      _crowd: true, _id: -1, _synced: false, _corpseT: 0, gang: null,
      kind: "inmate", role: "inmate", char: rig, group: rig.group, _worn: null,
      data: { name: "an inmate", pool: "goods", offer: null },
      personality: { nerve: 0.5, greed: 0.5, loyalty: 0.5, snitch: 0.3 },
      ratings: { fighting: 45, toughness: 45 }, behavior: "defensive",
      hp: 70, maxHp: 70, ko: 0, dead: true, escaped: false, looted: false,
      aiState: "wander", target: new THREE.Vector3(), loadout: null, pause: 0, speed: 2,
    };
    const e = { rig: rig, actor: actor, id: -1, was: -1, i: i, kin: kin, box: false, held: false, wx: 0, wz: 0 };
    pool.push(e);
    CBZ.npcs.push(actor);
    return e;
  }
  function dress(e, id) {
    const a = e.actor, rig = e.rig, nerve = S.nerve[id] || 50, fresh = e.was !== id;
    if (a._woundN && CBZ.woundsForget) CBZ.woundsForget(a);   // the last man's holes are not his
    e.id = id; rigOf[id] = e.i;
    a._id = id; a._synced = false; a.looted = false; a._corpseT = 0;
    a.data.name = S.nameOf(id);
    a.dead = false; a.ko = S.downT[id] || 0; a.escaped = false;
    a.maxHp = 55 + nerve * 0.5; a.hp = a.maxHp;
    a.personality.nerve = nerve / 100; a.personality.greed = (S.greed[id] || 50) / 100;
    a.reactivity = S.reactivity[id] / 255; a.playerGrudge = S.grudge[id] / 32;
    a.ratings.fighting = 28 + nerve * 0.45; a.ratings.toughness = 30 + nerve * 0.4;
    a._intimidInit = false; a.hasGun = undefined; a.intimidMode = null; a.poseHandsUp = false; a.poseAimBack = false;
    a.aiState = "wander"; a.foe = null; a.state = "walk"; S.posed[id] = 0;
    a.loadout = { cigs: S.cigs[id], items: S.item[id] ? [S.itemName(id)] : [] };
    if (CBZ.econ && CBZ.econ.pickOffer && !a.data.offer) a.data.offer = CBZ.econ.pickOffer("goods");
    if (fresh) {                                             // (the same man in the same body again: it is his already)
      e.was = id;
      if (CBZ.charSetSkin) CBZ.charSetSkin(rig, S.skin[id]);
      (rig.skinSlots.hair || []).forEach(function (m) { CBZ.paintMesh(m, S.hair[id]); });
      if (CBZ.human && CBZ.human.faceAs) CBZ.human.faceAs(rig, { skin: S.skin[id], hair: S.hair[id], bodySeed: (id + 1) * 40503 });
      if (CBZ.charHairSoon) CBZ.charHairSoon(rig, CBZ.charHairStyle(rig));      // (his own kind of hair in the same cut)
      // who he is by the way he walks and stands (entities/gait.js)
      const WS = CBZ.walkStyle; rig.standWay = undefined; rig.standSide = 0;
      if (WS) { WS.know(rig, { seed: id + 1, tough: nerve > 66 ? 0.7 : nerve / 160, tired: S.idHash(id, 0x71ED) < 0.16 ? 0.8 : 0 }); S.speed[id] = WS.pace(rig); }
    }
    wear(a, S.item[id]);
    rig.group.rotation.set(0, S.heading[id], 0);
    rig.group.position.set(S.posX[id], 0, S.posZ[id]);
    rig.phase = S.phase[id];
    rig.group.visible = true;
    const m = motorOf(id); at.x = S.posX[id]; at.z = S.posZ[id]; CBZ.moves.reset(m, at); m.actor = a; a._mv = m;
    e.wx = at.x; e.wz = at.z; e.held = a._solid = false; a.huntPlayer = 0; a._nav = null;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(a);
    U.met(id, a);                                          // (asleep: into his bunk)
  }
  function strip(e) {
    const a = e.actor, id = e.id;
    if (id >= 0) {
      hands(e); if (motors[id]) motors[id].actor = null;
      U.leave(id, a);
      S.posed[id] = 0;
      if (!S.dead[id] && !S.parked[id]) { S.posX[id] = a.group.position.x; S.posZ[id] = a.group.position.z; }
      S.grudge[id] = Math.max(S.grudge[id], Math.min(255, ((a.playerGrudge || 0) * 32) | 0));
      S.downT[id] = Math.max(S.downT[id], a.ko || 0);
      S.phase[id] = e.rig.phase;
      rigOf[id] = -1;
    }
    e.id = -1; a._id = -1; a.dead = true; a._solid = false; a._mv = null; a.intimidMode = null; a.poseHandsUp = false; a.poseAimBack = false;
    a.aiState = "wander"; a.foe = null;
    wear(a, 0); if (CBZ.prisonCorpseClear) CBZ.prisonCorpseClear(a);      // (the next man in this body stands up in it)
    a.group.position.y = FAR_AWAY; a.group.visible = false;
  }
  // whatever he was at with his fists is over
  function hands(e) { if (e.box) { e.box = false; e.actor._boxing = false; e.rig.fightStance = false; if (CBZ.verbs && CBZ.verbs.cancelStrike) CBZ.verbs.cancelStrike(e.actor); } }
  /* WHERE HE HAS BEEN PUT since this file last put him down: a shoulder, a wall, a pair of hands,
     a blow (systems/actorcollide.js). The rig is what the rest of the prison touches; his row goes with it. */
  function takeBack() {
    for (const e of pool) {
      const id = e.id; if (id < 0 || S.dead[id]) continue;
      const q = e.rig.group.position, dx = q.x - e.wx, dz = q.z - e.wz;
      if (dx * dx + dz * dz < 1e-8) continue;
      S.posX[id] += dx; S.posZ[id] += dz; S.prevX[id] += dx; S.prevZ[id] += dz; e.wx = q.x; e.wz = q.z;
    }
  }
  U.actorOf = function (id) { const r = rigOf[id]; return r >= 0 ? pool[r].actor : null; };
  function corpseHeld(e) {
    if (e.id < 0 || !S.dead[e.id]) return false;
    if (e.actor._corpseT > 0) return true;                  // (the fall itself)
    return !!(CBZ.corpseLaw && !CBZ.corpseLaw.hidden(e.actor.group.position));
  }

  // may a body appear, or go, at (x, z) without being seen to?
  function unseen(x, z) { return !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(x, z, { minDistance: 12, maxDistance: 90 }); }
  /* The nearest men get the bodies. One already in view keeps his whatever the
     arithmetic says, and nobody is given one where you would see him arrive:
     being a body over budget for a while beats a man blinking out. */
  function choose(force) {
    pickAcc = 0;
    const p = CBZ.player.pos, budget = CBZ.crowdRenderBudget == null ? CAP : Math.min(CAP, CBZ.crowdRenderBudget | 0);
    let lying = 0; for (const e of pool) if (e.id >= 0 && S.dead[e.id]) lying++;
    selected.fill(0);
    let kept = 0;
    if (!force) for (let s = 0; s < activeCount; s++) { const id = activeId[s]; if (!S.dead[id] && !unseen(S.posX[id], S.posZ[id])) { selected[id] = 1; kept++; } }
    const room = Math.max(0, Math.min(budget, CAP - lying) - kept);
    let n = 0;
    for (let id = 0; id < TOTAL && room; id++) {
      if (S.dead[id] || selected[id]) continue;
      if (!force && slotOf[id] < 0 && !unseen(S.posX[id], S.posZ[id])) continue;
      const dx = S.posX[id] - p.x, dz = S.posZ[id] - p.z, d2 = dx * dx + dz * dz;
      if (n === room && d2 >= nearD2[n - 1]) continue;
      let i = n < room ? n++ : n - 1;
      for (; i > 0 && nearD2[i - 1] > d2; i--) { nearD2[i] = nearD2[i - 1]; nearId[i] = nearId[i - 1]; }
      nearD2[i] = d2; nearId[i] = id;
    }
    for (let i = 0; i < n; i++) selected[nearId[i]] = 1;
    for (let s = 0; s < activeCount; s++) { const id = activeId[s]; if (selected[id]) continue; slotOf[id] = -1; if (rigOf[id] >= 0 && !S.dead[id]) strip(pool[rigOf[id]]); S.explicit[id] = 0; }
    activeCount = 0;
    for (let id = 0; id < TOTAL; id++) if (selected[id]) {
      if (slotOf[id] < 0) { S.explicit[id] = 1; S.prevX[id] = S.goalX[id] = S.posX[id]; S.prevZ[id] = S.goalZ[id] = S.posZ[id]; S.avoidX[id] = S.avoidZ[id] = 0; }
      activeId[activeCount] = id; slotOf[id] = activeCount++;
    }
  }
  // every active man in a rig; the pool grows to what is asked of it and stops
  function cast() {
    for (const e of pool) if (e.id >= 0 && S.dead[e.id] && !corpseHeld(e)) strip(e);
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[s]; if (rigOf[id] >= 0 || S.dead[id]) continue;
      // his own body if it is free, else one of his people's, else a new one while there is room, else whoever's
      let e = null, kin = null, any = null; for (const q of pool) if (q.id < 0) { any = q; if (q.was === id) { e = q; break; } if (q.kin === S.heritage[id]) kin = q; }
      if (!e) e = pool.length < CAP ? makeRig(pool.length, id) : kin || any;
      if (!e) return;
      dress(e, id);
    }
  }
  function clearRigs() { for (const e of pool) if (e.id >= 0) strip(e); }

  /* ============================================================
     THE BODIES, every frame
     ============================================================ */
  /* FOUR CONCRETE WALLS. Unit B has one door and no windows, so its men are
     only drawn for a camera in it or at its door. */
  const UB = CBZ.prisonUnitB || null;
  let inView = true;
  function lookIn() {
    const c = CBZ.camera && CBZ.camera.position;
    inView = !UB || !c || (c.x > UB.x0 - 6 && c.x < UB.x1 + 6 && c.z > UB.z0 - 3 && c.z < UB.z1 + 12);
  }
  function killed(e) {
    const a = e.actor, id = e.id;
    S.dead[id] = 1; slotOf[id] = -1; S.trip[id] = S.parked[id] = 0;
    // his pockets fall to the floor where he lies (systems/prisondrops.js)
    if (!a.looted) {
      if (CBZ.prisonDrop && CBZ.CONFIG.PRISON_DROPS_V1 !== false) CBZ.prisonDrop(a);
      else if (CBZ.econ && CBZ.econ.lootActor) CBZ.econ.lootActor(a);
    }
    S.cigs[id] = 0; S.item[id] = 0; wear(a, 0); a._corpseT = 5;
    U.drop(id); clearFight(id);
  }
  function bodies(alpha, dt) {
    const p = CBZ.player.pos;
    lookIn();
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i]; if (e.id < 0) continue;
      const id = e.id, a = e.actor, rig = e.rig, g = rig.group;
      S.grudge[id] = Math.max(S.grudge[id], Math.min(255, ((a.playerGrudge || 0) * 32) | 0));
      if (a.looted && !a._synced) { S.cigs[id] = 0; S.item[id] = 0; wear(a, 0); a._synced = true; }
      if (a.dead) {
        if (!S.dead[id]) killed(e);
        a._corpseT -= dt; CBZ.animChar(rig, 0, dt);
        continue;
      }
      if (a.ko > 0) {                                        // down: he falls in his own rig and gets up out of it, as every man in here does (npc.js)
        if (CBZ.koFall) CBZ.koFall(a);
        a.ko = Math.max(0, a.ko - dt); S.downT[id] = a.ko;
        if (a.ko <= 0 && CBZ.koRise) CBZ.koRise(a);
      }
      if (g.rotation.z !== 0) {
        g.rotation.z = CBZ.damp(g.rotation.z, 0, 9, dt);
        if (Math.abs(g.rotation.z) < 0.02) g.rotation.z = 0;
      }
      const act = S.activity[id];
      if (!a.intimidMode && a.ko <= 0) {
        a.aiState = act === ACT.FIGHT ? "fight" : act === ACT.SOCIAL ? "socialize" : act === ACT.ACTION ? "activity" : act === ACT.STAND ? "idle" : act === ACT.FLEE ? "flee" : "wander";
        a.foe = act === ACT.FIGHT && S.partner[id] >= 0 ? U.actorOf(S.partner[id]) : null;
      }
      const fx = S.posX[id] - p.x, fz = S.posZ[id] - p.z, near2 = fx * fx + fz * fz;
      // near you he is one of the bodies of systems/actorcollide.js: solid, and moved by it
      a._solid = near2 < SOLID * SOLID; if (!a._solid) g.position.y = 0;
      e.held = !!(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(a));
      const frozen = !!a.intimidMode || a.ko > 0 || e.held;  // at gunpoint, out cold, in somebody's hands: his day lets go of him
      g.visible = S.zone[id] !== 0 || !!S.trip[id] || inView;
      /* THE FURNITURE HAS HIM (CBZ.moves: sat, lying, or on the way down or
         up). His place is where that put him, and this file only reads it. */
      if (U.posed(a) && !(a.ko > 0)) {
        const q = g.position;
        S.posed[id] = 1; e.wx = q.x; e.wz = q.z; hands(e);
        S.posX[id] = S.prevX[id] = q.x; S.posZ[id] = S.prevZ[id] = q.z; S.heading[id] = g.rotation.y;
        if (motors[id]) CBZ.moves.reset(motors[id], q);
        if (frozen) U.up(a, false); else U.rest(id, a, dt);
        if (!CBZ.moves.busy(a)) { U.read(id, a); CBZ.animChar(rig, 0, dt); }
        continue;
      }
      if (S.posed[id]) { S.posed[id] = 0; e.wx = g.position.x; e.wz = g.position.z; S.posX[id] = S.prevX[id] = g.position.x; S.posZ[id] = S.prevZ[id] = g.position.z; }
      if (frozen) {
        hands(e);
        S.posX[id] = S.prevX[id] = e.wx = g.position.x; S.posZ[id] = S.prevZ[id] = e.wz = g.position.z;
        if (a.intimidMode) {
          // turn to the muzzle at a man's rate, and leave his row's heading
          // where the body is so letting go is not a snap
          g.rotation.y = CBZ.moves.face(motorOf(id), g.rotation.y, Math.atan2(p.x - g.position.x, p.z - g.position.z), dt);
          S.heading[id] = g.rotation.y;
        }
        CBZ.animChar(rig, 0, dt);
        continue;
      }
      // the legs animate the ground the body covered (CBZ.moves' m.gs), and the
      // men round him read his velocity off the same motor
      const m = a._mv = motors[id] || null, v = m ? m.gs : 0, moving = v > 0.08;
      g.position.x = e.wx = S.prevX[id] + (S.posX[id] - S.prevX[id]) * alpha; g.position.z = e.wz = S.prevZ[id] + (S.posZ[id] - S.prevZ[id]) * alpha;
      g.rotation.y = S.heading[id];
      const foe = a.foe, boxing = foe && !foe.dead && !(foe.ko > 0) && Math.hypot(foe.group.position.x - g.position.x, foe.group.position.z - g.position.z) < 2.6 && CBZ.melee && CBZ.melee.can(a, foe);
      if (boxing) { e.box = a._boxing = rig.fightStance = true; CBZ.melee.bout(a, foe, dt, BOUT(e, id)); } else hands(e);
      // past sixty metres a man is a few pixels tall: every third frame is plenty
      a._adt = (a._adt || 0) + dt;
      if (near2 < 3600 || (frame + i) % 3 === 0) { CBZ.animChar(rig, moving ? v : 0, Math.min(0.1, a._adt)); a._adt = 0; }
      U.body(id, a, dt);
    }
  }

  /* ============================================================
     FIGHTS. Now and then, in the hours nobody is stood over, two men who have
     it in them go at each other; the loser is on the floor a while. The men
     near enough to see it turn and look (unitb.js), and the timid move off.
     ============================================================ */
  let fightIn = 8;
  const lateT = new Float32Array(TOTAL);                    // seconds a scuffle has gone on past its time
  // real blows (systems/melee.js), and the one that ends it puts a man on the floor
  const _bout = { skill: 0.4, aggression: 0.5, seed: 0, onLand: null };
  function BOUT(e, id) {
    _bout.skill = Math.min(1, (e.actor.ratings.fighting || 45) / 100); _bout.aggression = 0.4 + (S.nerve[id] || 50) / 250; _bout.seed = id + 1;
    _bout.onLand = e.onLand || (e.onLand = function (res) {
      const me = e.id, him = me >= 0 ? S.partner[me] : -1, q = res.target && res.target.group;
      if (q && CBZ.worldSfx) CBZ.worldSfx("punch", q.position.x, q.position.z, { y: q.position.y });
      if (res.blocked || him < 0 || S.partner[him] !== me || !(S.activityT[me] <= 0.6) || !CBZ.verbs || !CBZ.verbs.knockdown) return;
      res.reaction = "none";
      CBZ.verbs.knockdown(res.target, { dir: res.dir, ko: true, dur: 4.5 + S.idHash(him, 0xD04A) * 4 });
      if (!(res.target.ko > 0)) res.target.ko = 4.5;
      S.panic[him] = 0; clearFight(me);
    });
    return _bout;
  }
  function clearFight(id) {
    const o = S.partner[id];
    S.activity[id] = ACT.WALK; S.activityT[id] = 0; S.partner[id] = -1; S.strikeT[id] = 0;
    if (o >= 0 && S.partner[o] === id) { S.activity[o] = ACT.WALK; S.activityT[o] = 0; S.partner[o] = -1; S.strikeT[o] = 0; }
  }
  function settleFight(id, o) {
    // (two bodies settle it with the next blow that lands: BOUT)
    const A = U.actorOf(id), D = U.actorOf(o);
    if (A && D && CBZ.melee && CBZ.melee.can(A, D) && (lateT[id] += FIXED) < 6) return;
    lateT[id] = lateT[o] = 0;
    const a = S.nerve[id] + S.idHash(id, 0xF17E) * 35, b = S.nerve[o] + S.idHash(o, 0xF17E) * 35, loser = a >= b ? o : id;
    S.downT[loser] = Math.max(S.downT[loser], 4.5 + S.idHash(loser, 0xD04A) * 4);
    S.panic[loser] = 0;
    const l = U.actorOf(loser); if (l) l.ko = Math.max(l.ko || 0, S.downT[loser]);
    clearFight(id);
  }
  const canFight = (id) => !S.dead[id] && !S.posed[id] && !S.trip[id] && S.downT[id] <= 0 && S.activity[id] !== ACT.FIGHT;
  function startFight() {
    if (activeCount < 2 || !U.calm()) return false;       // (men in a line, at the count or in bed keep their hands down)
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[(s + frame) % activeCount];
      if (!canFight(id) || S.panic[id] > 0.2 || S.nerve[id] < 62 || S.idHash(id, (simTime / 16) | 0) > 0.28) continue;
      let best = -1, bd = 6.5 * 6.5;
      for (let t = 0; t < activeCount; t++) {
        const o = activeId[t];
        if (o === id || S.zone[o] !== S.zone[id] || !canFight(o)) continue;
        // rival crews are the usual spark; a man with a short fuse needs none
        if (S.faction[id] === S.faction[o] && S.reactivity[id] < 210) continue;
        const dx = S.posX[o] - S.posX[id], dz = S.posZ[o] - S.posZ[id], d2 = dx * dx + dz * dz;
        if (d2 > 0.64 && d2 < bd && U.sees(S.zone[id], S.posX[id], S.posZ[id], S.posX[o], S.posZ[o])) { bd = d2; best = o; }
      }
      if (best < 0) continue;
      U.drop(id); U.drop(best);
      const dur = 4.5 + S.idHash(id + best, 0xB4A1) * 3.5;
      S.activity[id] = S.activity[best] = ACT.FIGHT;
      S.activityT[id] = S.activityT[best] = dur;
      S.partner[id] = best; S.partner[best] = id;
      S.strikeT[id] = 0.2; S.strikeT[best] = 0.55;
      U.look(S.posX[id], S.posZ[id], 14, dur + 2, id, best);
      return true;
    }
    return false;
  }

  /* ============================================================
     ONE STEP
     ============================================================ */
  const motors = new Array(TOTAL);                          // a CBZ.moves motor each, made the first time he moves
  function motorOf(id) { return motors[id] || (motors[id] = CBZ.moves.motor(null)); }
  const at = { x: 0, y: 0, z: 0 }, pt = { x: 0, z: 0 }, _cn = [];
  const O = { speed: 1.4, stop: 0.3, leg: false, face: null, strafe: false, vffX: 0, vffZ: 0, lod: 1, accel: 0, decel: 0, nbrs: null, nbrN: 0 };
  const SOLID = 14;                                         // this near you a man is a body among the bodies
  const solid = (id) => { const a = U.actorOf(id); return !!(a && a._solid); };
  // away from it, to somewhere he can see a clear run to
  function runFrom(id, dt) {
    const x = S.posX[id], z = S.posZ[id], dx = S.goalX[id] - x, dz = S.goalZ[id] - z;
    if ((S.brainT[id] -= dt) <= 0 || dx * dx + dz * dz < 1) {
      const p = CBZ.player.pos; let bv = -1e9;
      for (let k = 0; k < 7; k++) {
        S.randomPoint(id, S.zone[id], pt);
        const w = Math.hypot(pt.x - p.x, pt.z - p.z) - Math.hypot(pt.x - x, pt.z - z) * 0.35;
        if (w > bv && U.sees(S.zone[id], x, z, pt.x, pt.z)) { bv = w; S.goalX[id] = pt.x; S.goalZ[id] = pt.z; }
      }
      S.brainT[id] = 2.5 + S.rnd(id) * 2;
    }
    O.speed = 2.7 + S.speed[id]; O.stop = 0.4; O.leg = true; O.face = null; O.strafe = false; O.accel = O.decel = 0;
  }
  function squareUp(id, dt) {
    const o = S.partner[id], dx = S.posX[o] - S.posX[id], dz = S.posZ[o] - S.posZ[id], d = Math.hypot(dx, dz);
    S.goalX[id] = S.posX[o]; S.goalZ[id] = S.posZ[o];
    const me = U.actorOf(id);
    if (!(me && me._boxing) && d < 1.8 && (S.strikeT[id] -= dt) <= 0) { S.strikeT[id] = 0.65 + S.idHash(id, (simTime * 4) | 0) * 0.45; if (CBZ.worldSfx) CBZ.worldSfx("punch", S.posX[o], S.posZ[o], { y: 1.4, ref: 7, volume: 0.35 }); }
    O.speed = d < 0.95 ? 0 : S.speed[id] * 1.3; O.stop = 0.85; O.leg = false; O.face = Math.atan2(dx, dz); O.strafe = true; O.accel = O.decel = 0;
  }
  function fixedStep(dt) {
    const player = CBZ.player, armed = CBZ.playerArmed && CBZ.playerArmed(), M = CBZ.moves;
    if ((fightIn -= dt) <= 0) { startFight(); fightIn = 14 + Math.random() * 14; }
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[s], a = U.actorOf(id), e = rigOf[id] >= 0 ? pool[rigOf[id]] : null;
      S.prevX[id] = S.posX[id]; S.prevZ[id] = S.posZ[id];
      // sat, in his bunk, or somebody else's business: the bodies pass reads him back
      if (S.posed[id] || S.parked[id] || S.dead[id] || (a && (a.dead || a.ko > 0 || a.intimidMode || e.held))) continue;
      if (S.downT[id] > 0) {
        S.downT[id] = Math.max(0, S.downT[id] - dt);
        at.x = S.posX[id]; at.z = S.posZ[id]; M.reset(motorOf(id), at);
        continue;
      }
      if (S.activityT[id] > 0) S.activityT[id] = Math.max(0, S.activityT[id] - dt);
      if (S.activity[id] === ACT.FIGHT) {
        const o = S.partner[id];
        if (o < 0 || S.dead[o] || S.posed[o] || S.downT[o] > 0 || S.partner[o] !== id) clearFight(id);
        else if (S.activityT[id] <= 0) settleFight(id, o);
        if (S.downT[id] > 0) continue;
      } else if (S.panic[id] > 0.45 && !S.trip[id]) {
        if (S.activity[id] !== ACT.FLEE) { U.drop(id); S.brainT[id] = 0; S.activity[id] = ACT.FLEE; }
      } else if (S.activity[id] === ACT.FLEE && S.panic[id] <= 0.08) S.activity[id] = ACT.WALK;

      if (S.activity[id] === ACT.FIGHT) squareUp(id, dt);
      else if (S.activity[id] === ACT.FLEE) runFrom(id, dt);
      else if (!U.drive(id, dt, O)) { O.speed = 0; O.stop = 0.4; O.leg = false; O.face = null; O.strafe = false; S.goalX[id] = S.posX[id]; S.goalZ[id] = S.posZ[id]; }
      /* THE STEP (CBZ.moves, the cheap path): accel-limited velocity, a braking
         arrival, a bounded turn. What the world does to him on the way (your
         shoulder, a scare) is velocity on top of where he is going. */
      const m = motorOf(id), px = S.posX[id] - player.pos.x, pz = S.posZ[id] - player.pos.z, d2 = px * px + pz * pz, act = S.activity[id];
      if (armed && d2 < 4.5 * 4.5 && !S.trip[id]) S.panic[id] = Math.max(S.panic[id], 0.72);
      // ran into, and not a man to leave it at that: he stands and looks at you for it (systems/humancontact.js reactEscape)
      if (a && a.huntPlayer > 0) { a.huntPlayer = Math.max(0, a.huntPlayer - dt); if (d2 < 81 && !S.trip[id] && act !== ACT.FLEE && act !== ACT.FIGHT) { O.speed = 0; O.face = Math.atan2(-px, -pz); O.strafe = false; } }
      O.vffX = S.avoidX[id]; O.vffZ = S.avoidZ[id];
      at.x = S.posX[id]; at.z = S.posZ[id];
      // near you he sees you, and everybody else, and steers round them (a man in a file, or with his eyes on something, keeps to it)
      O.lod = a && a._solid ? 0 : 1; O.nbrs = null; O.nbrN = 0;
      if (O.lod === 0 && CBZ.jailNbrs && O.speed > 0 && act !== ACT.FIGHT && !S.trip[id] && !O.strafe) { O.nbrN = CBZ.jailNbrs(at, _cn, true); O.nbrs = _cn; }
      M.step(m, at, S.heading[id], S.goalX[id], S.goalZ[id], O, dt);
      S.posX[id] = at.x; S.posZ[id] = at.z; S.heading[id] = m.yaw;
      if (S.downT[id] > 0 && a) a.ko = Math.max(a.ko || 0, S.downT[id]);
      U.keep(id, S.prevX[id], S.prevZ[id]);
      if (m.gs > 0.08) S.phase[id] += CBZ.gaitPhaseDelta ? CBZ.gaitPhaseDelta(m.gs, dt) : dt * (2.2 + m.gs * 1.4);
      const fade = Math.pow(0.025, dt); S.avoidX[id] *= fade; S.avoidZ[id] *= fade; S.panic[id] = Math.max(0, S.panic[id] - dt * 0.22);
    }
    elbows();
  }

  /* SHOULDER TO SHOULDER. Two men do not stand in one place; a man the
     furniture has, or one on the floor, does not budge for either. Fright
     passes between men this close. Fifty men is 1,200 pairs of subtractions:
     nothing to build a grid for. */
  const ELBOW = 0.68;
  function elbows() {
    for (let s = 0; s < activeCount; s++) {
      const i = activeId[s]; if (S.dead[i]) continue;
      for (let t = s + 1; t < activeCount; t++) {
        const j = activeId[t], dx = S.posX[i] - S.posX[j]; if (dx > 1.55 || dx < -1.55 || S.dead[j]) continue;
        const dz = S.posZ[i] - S.posZ[j], d2 = dx * dx + dz * dz;
        if (d2 > 2.4 || d2 < 0.0001) continue;
        if (S.panic[i] > S.panic[j] + 0.18) S.panic[j] = Math.max(S.panic[j], S.panic[i] * 0.82);
        else if (S.panic[j] > S.panic[i] + 0.18) S.panic[i] = Math.max(S.panic[i], S.panic[j] * 0.82);
        if (d2 >= ELBOW * ELBOW) continue;
        const d = Math.sqrt(d2), mi = S.posed[i] || S.downT[i] > 0 ? 0 : 1, mj = S.posed[j] || S.downT[j] > 0 ? 0 : 1;
        if (!(mi + mj)) continue;
        if (mi && mj && solid(i) && solid(j)) continue;     // (their own shoulders keep them apart: systems/actorcollide.js)
        const push = (ELBOW - d) / d * 0.6 / (mi + mj);
        S.posX[i] += dx * push * mi; S.posZ[i] += dz * push * mi;
        S.posX[j] -= dx * push * mj; S.posZ[j] -= dz * push * mj;
      }
    }
    for (let s = 0; s < activeCount; s++) { const id = activeId[s]; if (!S.posed[id] && !S.dead[id]) U.keep(id, S.prevX[id], S.prevZ[id]); }   // and nobody is elbowed into a wall
  }

  /* ============================================================
     THE OUTSIDE
     ============================================================ */
  CBZ.alertCrowd = function (x, z, radius, strength) {
    const r = radius || 9, k0 = strength || 1;
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[s], dx = S.posX[id] - x, dz = S.posZ[id] - z, d = Math.hypot(dx, dz) || 0.001;
      if (d > r) continue;
      const k = 1 - d / r;
      S.panic[id] = Math.max(S.panic[id], k0 * k); S.avoidX[id] += dx / d * k * 3.2; S.avoidZ[id] += dz / d * k * 3.2;
    }
    U.look(x, z, r * 2.4, 5, -1, -1);
  };
  CBZ.refreshCrowdBudget = function () { choose(true); };
  // read by the browser checks (tools/): what the unit is up to, as numbers
  function realActors() { let n = 0; for (const e of pool) if (e.id >= 0 && !e.actor.dead) n++; return n; }
  CBZ.jailCrowdActivityStats = function () {
    const out = { walk: 0, stand: 0, socialize: 0, action: 0, fight: 0, flee: 0, parked: 0, down: 0, active: activeCount, regime: U.part() };
    const NAME = ["walk", "stand", "socialize", "action", "fight", "flee"];
    for (let id = 0; id < TOTAL; id++) {
      if (S.dead[id]) continue;
      if (S.parked[id]) { out.parked++; continue; }
      if (S.downT[id] > 0) out.down++;
      out[NAME[S.activity[id]] || "walk"]++;
    }
    return out;
  };
  CBZ.jailCrowdStartScuffle = startFight;
  CBZ.jailCrowdRenderMode = function () { return { mode: "standard-actors", active: activeCount, realActors: realActors(), proxyVisible: false }; };

  CBZ.resetCrowd = function () {
    clearRigs();
    S.respawnAll();                                         // the dead back up, new pockets
    for (let id = 0; id < TOTAL; id++) { slotOf[id] = -1; S.explicit[id] = 0; }
    activeCount = 0; fixedAcc = 0; fightIn = 8;
    U.reset();                                              // every man where this hour has him
    choose(true);
    // the title card is still up: place the bodies now, not in front of you
    cast(); bodies(0, 0);
  };
  choose(true);
  CBZ.onUpdate(23.5, function (dt) {
    const on = CBZ.game.mode === "escape"; root.visible = on;
    if (!on) { if (activeCount) { clearRigs(); for (let id = 0; id < TOTAL; id++) { slotOf[id] = -1; S.explicit[id] = 0; } activeCount = 0; pickAcc = 1; } return; }
    simTime += dt; S.clock = simTime;
    takeBack();
    U.tick(dt);
    if ((pickAcc += dt) >= 0.82) choose(false);
    cast();
    fixedAcc = Math.min(FIXED * 3, fixedAcc + dt);
    while (fixedAcc >= FIXED) { fixedStep(FIXED); fixedAcc -= FIXED; }
    bodies(fixedAcc / FIXED, dt);
    frame++;
  });
  });
})();
