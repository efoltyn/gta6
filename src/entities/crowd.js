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
  function makeRig(i) {
    const rig = CBZ.makeCharacter({ legs: 0xff7a1a, torso: 0xff7a1a, collar: 0xff9747, arms: 0xff7a1a, skin: 0xd8a177, hair: 0x2a2018, stripes: 0xc85c00, shoes: 0x2b2b2b, build: "m" });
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
    const e = { rig: rig, actor: actor, id: -1, i: i };
    pool.push(e);
    CBZ.npcs.push(actor);
    return e;
  }
  function dress(e, id) {
    const a = e.actor, rig = e.rig, nerve = S.nerve[id] || 50;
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
    if (CBZ.charSetSkin) CBZ.charSetSkin(rig, S.skin[id]);
    (rig.skinSlots.hair || []).forEach(function (m) { CBZ.paintMesh(m, S.hair[id]); });
    wear(a, S.item[id]);
    rig.group.rotation.set(0, S.heading[id], 0);
    rig.group.position.set(S.posX[id], 0, S.posZ[id]);
    rig.phase = S.phase[id];
    rig.group.visible = true;
    U.met(id, a);                                          // (asleep: into his bunk)
  }
  function strip(e) {
    const a = e.actor, id = e.id;
    if (id >= 0) {
      U.leave(id, a);
      S.posed[id] = 0;
      if (!S.dead[id] && !S.parked[id]) { S.posX[id] = a.group.position.x; S.posZ[id] = a.group.position.z; }
      S.grudge[id] = Math.max(S.grudge[id], Math.min(255, ((a.playerGrudge || 0) * 32) | 0));
      S.downT[id] = Math.max(S.downT[id], a.ko || 0);
      S.phase[id] = e.rig.phase;
      rigOf[id] = -1;
    }
    e.id = -1; a._id = -1; a.dead = true; a.intimidMode = null; a.poseHandsUp = false; a.poseAimBack = false;
    a.aiState = "wander"; a.foe = null;
    wear(a, 0); a.group.position.y = FAR_AWAY; a.group.visible = false;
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
      if (slotOf[id] < 0) { S.explicit[id] = 1; S.prevX[id] = S.goalX[id] = S.posX[id]; S.prevZ[id] = S.goalZ[id] = S.posZ[id]; S.velX[id] = S.velZ[id] = S.avoidX[id] = S.avoidZ[id] = 0; }
      activeId[activeCount] = id; slotOf[id] = activeCount++;
    }
  }
  // every active man in a rig; the pool grows to what is asked of it and stops
  function cast() {
    for (const e of pool) if (e.id >= 0 && S.dead[e.id] && !corpseHeld(e)) strip(e);
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[s]; if (rigOf[id] >= 0 || S.dead[id]) continue;
      let e = null; for (const q of pool) if (q.id < 0) { e = q; break; }
      if (!e && pool.length < CAP) e = makeRig(pool.length);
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
      if (a.ko > 0) {
        a.ko = Math.max(0, a.ko - dt); S.downT[id] = Math.max(S.downT[id], a.ko);
        g.rotation.z = CBZ.damp(g.rotation.z, Math.PI / 2, 11, dt);
      } else if (g.rotation.z !== 0) {
        g.rotation.z = CBZ.damp(g.rotation.z, 0, 9, dt);
        if (Math.abs(g.rotation.z) < 0.02) g.rotation.z = 0;
      }
      const act = S.activity[id];
      if (!a.intimidMode && a.ko <= 0) {
        a.aiState = act === ACT.FIGHT ? "fight" : act === ACT.SOCIAL ? "socialize" : act === ACT.ACTION ? "activity" : act === ACT.STAND ? "idle" : act === ACT.FLEE ? "flee" : "wander";
        a.foe = act === ACT.FIGHT && S.partner[id] >= 0 ? U.actorOf(S.partner[id]) : null;
      }
      const frozen = !!a.intimidMode || a.ko > 0;           // at gunpoint, or out cold: his day lets go of him
      g.visible = S.zone[id] !== 0 || !!S.trip[id] || inView;
      /* THE FURNITURE HAS HIM (CBZ.moves: sat, lying, or on the way down or
         up). His place is where that put him, and this file only reads it. */
      if (U.posed(a) && !(a.ko > 0)) {
        const q = g.position;
        S.posed[id] = 1;
        S.posX[id] = S.prevX[id] = q.x; S.posZ[id] = S.prevZ[id] = q.z; S.heading[id] = g.rotation.y;
        S.velX[id] = S.velZ[id] = 0; if (motors[id]) CBZ.moves.reset(motors[id], q);
        if (frozen) U.up(a, false); else U.rest(id, a, dt);
        if (!CBZ.moves.busy(a)) { U.read(id, a); CBZ.animChar(rig, 0, dt); }
        continue;
      }
      if (S.posed[id]) { S.posed[id] = 0; S.posX[id] = S.prevX[id] = g.position.x; S.posZ[id] = S.prevZ[id] = g.position.z; }
      if (frozen) {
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
      g.position.set(S.prevX[id] + (S.posX[id] - S.prevX[id]) * alpha, 0, S.prevZ[id] + (S.posZ[id] - S.prevZ[id]) * alpha);
      g.rotation.y = S.heading[id];
      // past sixty metres a man is a few pixels tall: every third frame is plenty
      const fx = S.posX[id] - p.x, fz = S.posZ[id] - p.z;
      a._adt = (a._adt || 0) + dt;
      if (fx * fx + fz * fz < 3600 || (frame + i) % 3 === 0) { CBZ.animChar(rig, moving ? v : 0, Math.min(0.1, a._adt)); a._adt = 0; }
      U.body(id, a, dt);
    }
  }

  /* ============================================================
     FIGHTS. Now and then, in the hours nobody is stood over, two men who have
     it in them go at each other; the loser is on the floor a while. The men
     near enough to see it turn and look (unitb.js), and the timid move off.
     ============================================================ */
  let fightIn = 8;
  function clearFight(id) {
    const o = S.partner[id];
    S.activity[id] = ACT.WALK; S.activityT[id] = 0; S.partner[id] = -1; S.strikeT[id] = 0;
    if (o >= 0 && S.partner[o] === id) { S.activity[o] = ACT.WALK; S.activityT[o] = 0; S.partner[o] = -1; S.strikeT[o] = 0; }
  }
  function settleFight(id, o) {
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
  const at = { x: 0, z: 0 }, pt = { x: 0, z: 0 };
  const O = { speed: 1.4, stop: 0.3, leg: false, face: null, strafe: false, vffX: 0, vffZ: 0, lod: 1, accel: 0, decel: 0 };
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
    O.speed = S.speed[id] * 1.9; O.stop = 0.4; O.leg = true; O.face = null; O.strafe = false; O.accel = O.decel = 0;
  }
  function squareUp(id, dt) {
    const o = S.partner[id], dx = S.posX[o] - S.posX[id], dz = S.posZ[o] - S.posZ[id], d = Math.hypot(dx, dz);
    S.goalX[id] = S.posX[o]; S.goalZ[id] = S.posZ[o];
    if (d < 1.8 && (S.strikeT[id] -= dt) <= 0) { S.strikeT[id] = 0.65 + S.idHash(id, (simTime * 4) | 0) * 0.45; if (CBZ.worldSfx) CBZ.worldSfx("punch", S.posX[o], S.posZ[o], { y: 1.4, ref: 7, volume: 0.35 }); }
    O.speed = d < 0.95 ? 0 : S.speed[id] * 1.3; O.stop = 0.85; O.leg = false; O.face = Math.atan2(dx, dz); O.strafe = true; O.accel = O.decel = 0;
  }
  function fixedStep(dt) {
    const player = CBZ.player, armed = CBZ.playerArmed && CBZ.playerArmed(), M = CBZ.moves;
    if ((fightIn -= dt) <= 0) { startFight(); fightIn = 14 + Math.random() * 14; }
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[s], a = U.actorOf(id);
      S.prevX[id] = S.posX[id]; S.prevZ[id] = S.posZ[id];
      // sat, in his bunk, or somebody else's business: the bodies pass reads him back
      if (S.posed[id] || S.parked[id] || S.dead[id] || (a && (a.dead || a.ko > 0 || a.intimidMode))) continue;
      if (S.contactCD[id] > 0) S.contactCD[id] = Math.max(0, S.contactCD[id] - dt);
      if (S.downT[id] > 0) {
        S.downT[id] = Math.max(0, S.downT[id] - dt);
        S.velX[id] = S.velZ[id] = 0;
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
      const m = motorOf(id);
      m.vx = S.velX[id]; m.vz = S.velZ[id];                 // honour impulses (systems/humancontact.js)
      let fx = S.avoidX[id], fz = S.avoidZ[id];
      const px = S.posX[id] - player.pos.x, pz = S.posZ[id] - player.pos.z, d2 = px * px + pz * pz;
      // room for you to get by: a man walking or stood about gives half a pace
      if (d2 < 1.21 && d2 > 0.0001 && S.activity[id] !== ACT.FIGHT) { const d = Math.sqrt(d2), give = (1.1 - d) / d * 1.7; fx += px * give; fz += pz * give; }
      if (armed && d2 < 9.6) S.panic[id] = Math.max(S.panic[id], 0.72);
      O.vffX = fx; O.vffZ = fz;
      at.x = S.posX[id]; at.z = S.posZ[id];
      M.step(m, at, S.heading[id], S.goalX[id], S.goalZ[id], O, dt);
      S.posX[id] = at.x; S.posZ[id] = at.z; S.velX[id] = m.vx; S.velZ[id] = m.vz; S.heading[id] = m.yaw;
      if (CBZ.humanContact) CBZ.humanContact.resolveAmbientPlayer(S, id, dt);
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
