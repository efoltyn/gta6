/* ============================================================
   entities/crowd.js - bounded real inmates + mathematical society tier.

   Total population is independent from render capacity. Nearby rows are
   promoted into ordinary registered makeCharacter actors. Hidden rows remain
   analytical route segments in ambientstate.js and are never drawn as people.
============================================================ */
(function () {
  "use strict";
  const CBZ0 = window.CBZ;
  if (!CBZ0) return;
  /* BUILT WITH THE PRISON (core/prisonlazy.js), as if at this script's parse
     point: the inmate crowd's 48 full rigs (2.7k objects, in CBZ.npcs, under
     the prison root) were built on every page, the Gang City phone boot
     included, for a prison it never shows. Body left at its old indent. */
  (CBZ0.definePrison || function (n, f) { f(); })("entities/crowd.js", function () {
  const CBZ = window.CBZ, S = CBZ.ambient;
  if (!CBZ || !S || !S.total || !THREE.InstancedMesh || !THREE.Points) return;

  const TOTAL = S.total, RIG_CAP = S.rigCapacity, FIXED = 1 / 20;
  const ACT = S.ACTIVITY || { WALK: 0, STAND: 1, SOCIAL: 2, ACTION: 3, FIGHT: 4, FLEE: 5 };
  const ROLE_NAMES = ["drifter", "runner", "lookout", "enforcer", "trader", "mediator"];
  const DOT_COLORS = [0xd8d2c4, 0x8bdeff, 0xffcf70, 0xff756b, 0x9eea96, 0xc9a6ff];
  const root = new THREE.Group();
  root.name = "mass-crowd";
  root.userData.dynamic = true;
  (CBZ.prisonRoot || CBZ.scene).add(root);

  // Overview point/density/box tiers are kept lazy — Escape uses standard actors
  // directly (overviewPoints/overviewBoxes/densityPoints stay hidden unless needed).
  const POINT_CAP = Math.min(TOTAL, Math.max(0, (CBZ.SIM_OVERVIEW_BUDGET || 12000) | 0));
  const WORLD = CBZ.WORLD, DENSITY_CELL = S.densityCellSize;
  const DENSITY_W = S.densityWidth, DENSITY_H = S.densityHeight;
  const DENSITY_CAP = DENSITY_W * DENSITY_H;
  const densityPopulation = S.densityPopulation, densityFaction = S.densityFaction;
  let pointPosition = null, pointColor = null, pointPosAttr = null, pointColorAttr = null, overviewPoints = null;
  let densityPosition = null, densityColor = null, densityGeom = null, densityPosAttr = null, densityColorAttr = null, densityPoints = null;
  let overviewBoxes = null;
  function ensureOverviewBuffers() {
    if (overviewPoints) return;
    const unit = CBZ.boxGeom(1, 1, 1);
    pointPosition = new Float32Array(POINT_CAP * 3); pointColor = new Float32Array(POINT_CAP * 3);
    const pointGeom = new THREE.BufferGeometry();
    pointPosAttr = new THREE.BufferAttribute(pointPosition, 3).setUsage(THREE.DynamicDrawUsage);
    pointColorAttr = new THREE.BufferAttribute(pointColor, 3).setUsage(THREE.DynamicDrawUsage);
    pointGeom.setAttribute("position", pointPosAttr); pointGeom.setAttribute("color", pointColorAttr);
    pointGeom.setDrawRange(0, POINT_CAP);
    const pointMat = new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: true, vertexColors: true });
    overviewPoints = new THREE.Points(pointGeom, pointMat);
    overviewPoints.frustumCulled = false; overviewPoints.visible = false; overviewPoints.layers.set(1);
    root.add(overviewPoints);

    densityPosition = new Float32Array(DENSITY_CAP * 3); densityColor = new Float32Array(DENSITY_CAP * 3);
    densityGeom = new THREE.BufferGeometry();
    densityPosAttr = new THREE.BufferAttribute(densityPosition, 3).setUsage(THREE.DynamicDrawUsage);
    densityColorAttr = new THREE.BufferAttribute(densityColor, 3).setUsage(THREE.DynamicDrawUsage);
    densityGeom.setAttribute("position", densityPosAttr); densityGeom.setAttribute("color", densityColorAttr);
    const densityMat = new THREE.PointsMaterial({ size: 7.4, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.88 });
    densityPoints = new THREE.Points(densityGeom, densityMat);
    densityPoints.frustumCulled = false; densityPoints.visible = false; densityPoints.layers.set(1);
    root.add(densityPoints);

    const boxMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    boxMat._shared = true;
    overviewBoxes = new THREE.InstancedMesh(unit, boxMat, POINT_CAP);
    overviewBoxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    overviewBoxes.frustumCulled = false;
    overviewBoxes.visible = false;
    root.add(overviewBoxes);
  }

  const activeId = new Int32Array(RIG_CAP), slotOf = new Int32Array(TOTAL);
  const selected = new Uint8Array(TOTAL), heapId = new Int32Array(RIG_CAP), heapD2 = new Float64Array(RIG_CAP);
  slotOf.fill(-1);
  let activeCount = 0, selectedCount = 0, selectAcc = 1, pointsAcc = 0, frame = 0, simTime = 0, fixedAcc = 0;
  let lastOverview = null, lastDensity = null, densityCount = 0;
  let societyWorker = null, societyAcc = 0, societyRunning = false, societyOverview = false, sharedWrite = 0;
  const tint = new THREE.Color(), rootDummy = new THREE.Object3D();
  const tempPoint = { x: 0, z: 0 };
  const flowX = new Float32Array(S.zones.length), flowZ = new Float32Array(S.zones.length);
  const flowStrength = new Float32Array(S.zones.length), flowTTL = new Float32Array(S.zones.length);
  CBZ.setCrowdFlow = function (zone, x, z, strength, ttl) {
    zone |= 0;
    if (zone < 0 || zone >= S.zones.length) return;
    const d = Math.sqrt(x * x + z * z) || 1;
    flowX[zone] = x / d; flowZ[zone] = z / d;
    flowStrength[zone] = Math.max(0, +strength || 0); flowTTL[zone] = Math.max(0, +ttl || 0);
  };

  // Set up performance metrics
  CBZ.crowdPerformance = { simTimeMs: 0, renderTimeMs: 0 };

  /* THE VALUABLE HE WEARS. It was one 24 x 8 cm box at a fixed height and
     depth off the body's centre, coloured by the item — placed for the old
     toy torso, where that spot was the chest. On the real-proportioned body
     it hung in the air in front of the waist (6 cm clear of a woman's), and a
     Cash Roll made it a green slab. Now the chain is a real chain round the
     neck and the watch a real watch on the wrist (the kits every other game
     uses, fitted to this body); a gold tooth and a roll of cash are in his
     mouth and his pocket and show nothing. */
  function wearValuable(a, rig, item) {
    const want = item === 1 ? "chain" : item === 2 ? "watch" : null;
    if (a._worn === want) return;
    if (a._chainGrp) { if (CBZ.jewel) CBZ.jewel.release(a._chainGrp); a._chainGrp = null; }
    if (a._worn === "watch" && CBZ.wristwatch) CBZ.wristwatch.wear(rig, null);
    a._worn = want;
    if (want === "chain" && CBZ.jewel) a._chainGrp = CBZ.jewel.necklace(rig, "curb");
    else if (want === "watch" && CBZ.wristwatch) CBZ.wristwatch.wear(rig, "steel");
  }
  // ============================================================
  // STANDARD ACTOR TIER — every visible agent is a REAL makeCharacter rig
  // registered in CBZ.npcs, so EVERY existing system lets you hold them at
  // gunpoint, beat, KO, kill and loot them. The greater society remains an
  // invisible analytical population; it is never rendered as boxes or points.
  // Looting + death persist into that store, so the same inmate remembers you.
  // ============================================================
  // Pool is allocated ONCE at the biggest count the live budget can ever ask
  // for (tier-4 value, or the explicit CBZ.CROWD_FACE_RIGS override); the
  // per-frame budget below rides the quality tier, so spare rigs just idle.
  const STANDARD_ACTOR_CAP = Math.max(0, Math.min(TOTAL, RIG_CAP,
    CBZ.CROWD_REAL_ACTORS == null ? (CBZ.deviceClass === "phone" ? 24 : 48) : CBZ.CROWD_REAL_ACTORS | 0));
  const FACE_POOL = STANDARD_ACTOR_CAP;
  // LIVE face-rig budget + promotion range: defaults ride the quality tier
  // (CBZ.qScale, read at use time each frame — pause-menu perf/quality
  // slider; mid-tier ≈ the old fixed 40 rigs / 30u). Explicit
  // CBZ.CROWD_FACE_RIGS / CBZ.CROWD_FACE_DIST overrides still win.
  function faceBudget() {
    return FACE_POOL;
  }
  function faceDist2() {
    return Infinity;
  }
  const FAR_AWAY = -1000;
  const rigOf = new Int32Array(TOTAL); rigOf.fill(-1);
  const facePool = [];
  // Built lazily on demand in syncFaceRigs() instead of eagerly spawning 48 full
  // character rigs (1,680+ meshes) at prison init.
  function makeFaceEntry(pi) {
    const fem = false;   // a men's prison (ambientstate.js S.fem is 0 for every inmate)
    // (his build, height, hair and beard are the pool's, his skin and hair colour the row's: setRigSkin)
    const his = CBZ.heritageRoll ? CBZ.heritageRoll(null, "yard " + pi, { ink: "", tank: false }) : { skin: 0xd8a177, hair: 0x2a2018, bodySeed: pi * 7919 };
    const rig = CBZ.makeCharacter(Object.assign({ legs: 0xff7a1a, torso: 0xff7a1a, collar: 0xff9747, arms: 0xff7a1a, stripes: 0xc85c00, shoes: 0x2b2b2b, build: fem ? "f" : "m" }, his));
    rig.group.position.y = FAR_AWAY;
    rig.group.visible = false;
    root.add(rig.group);                                 // under the crowd root → hides with it off-escape
    const actor = {
      _crowd: true, _id: -1, _synced: false, _pi: pi, _corpseT: 0, gang: null,
      kind: "inmate", role: "inmate", char: rig, group: rig.group, _worn: null,
      data: { name: "an inmate", pool: "goods", offer: null },
      personality: { nerve: 0.5, greed: 0.5, loyalty: 0.5, snitch: 0.3 },
      ratings: { fighting: 45, toughness: 45 }, behavior: "defensive",
      hp: 70, maxHp: 70, ko: 0, dead: true, escaped: false, looted: false,
      aiState: "wander", target: new THREE.Vector3(), loadout: null, pause: 0, speed: 2,
    };
    const entry = { rig: rig, actor: actor, id: -1, pi: pi, fem: fem };
    facePool.push(entry);
    CBZ.npcs.push(actor);
    return entry;
  }

  function setRigSkin(rig, skin, hair) {
    // CBZ.paintMesh: the shared material in that colour, never a write into a
    // shared one (hair is a cmat: an in-place setHex would recolour every
    // head of hair in the game that shared it)
    // painted AND recorded as his tone (see CBZ.charSetSkin)
    if (CBZ.charSetSkin) CBZ.charSetSkin(rig, skin);
    else { rig.skinTone = skin; CBZ.paintMesh(rig.head, skin); (rig.skinSlots.hands || []).forEach(function (m) { CBZ.paintMesh(m, skin); }); }
    (rig.skinSlots.hair || []).forEach(function (m) { CBZ.paintMesh(m, hair); });
  }
  function assignRig(e, id) {
    const a = e.actor, rig = e.rig;
    e.id = id; rigOf[id] = e.pi;
    a._id = id; a._synced = false; a.looted = false; a._corpseT = 0;
    a.data.name = S.nameOf(id);
    a.dead = false; a.ko = S.downT[id] || 0; a.escaped = false;
    a.maxHp = 55 + (S.nerve[id] || 50) * 0.5; a.hp = a.maxHp;
    a.personality.nerve = (S.nerve[id] || 50) / 100; a.personality.greed = (S.greed[id] || 50) / 100;
    a.reactivity = (S.reactivity[id] || 0) / 255;
    a.playerGrudge = (S.grudge[id] || 0) / 32;
    a.ratings.fighting = 28 + (S.nerve[id] || 50) * 0.45; a.ratings.toughness = 30 + (S.nerve[id] || 50) * 0.4;
    a._intimidInit = false; a.hasGun = undefined; a.intimidMode = null; a.poseHandsUp = false; a.poseAimBack = false;
    a.aiState = "wander"; a.foe = null;
    a.loadout = { cigs: S.cigs[id], items: S.item[id] ? [S.itemName(id)] : [] };
    if (CBZ.econ && CBZ.econ.pickOffer && !a.data.offer) a.data.offer = CBZ.econ.pickOffer("goods");
    setRigSkin(rig, S.skin[id], S.hair[id]);
    wearValuable(a, rig, S.item[id]);
    rig.group.rotation.set(0, S.heading[id], 0);
    rig.group.position.set(S.posX[id], 0, S.posZ[id]);
    rig.phase = S.phase[id];
    rig.group.visible = true;
    // who he is by the way he walks and stands (entities/gait.js), and the motor that carries him
    const WS = CBZ.walkStyle, m = motorOf(id);
    rig.standWay = undefined; rig.standSide = 0;
    if (WS) WS.know(rig, { seed: id + 1, tough: (S.nerve[id] || 0) > 66 ? 0.7 : (S.nerve[id] || 0) / 160, tired: S.idHash(id, 0x71ED) < 0.16 ? 0.8 : 0 });
    e.pace = WS ? WS.pace(rig) : 1.3;
    _cp.x = S.posX[id]; _cp.z = S.posZ[id]; CBZ.moves.reset(m, _cp); m.actor = a; a._mv = m;
    e.wx = _cp.x; e.wz = _cp.z; e.h0 = S.heading[id]; a._solid = false; a.huntPlayer = 0; a._nav = null;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(a);
  }
  function freeRig(e) {
    const a = e.actor, id = e.id;
    if (id >= 0) {
      if (!S.dead[id]) { S.posX[id] = a.group.position.x; S.posZ[id] = a.group.position.z; }
      idle(e);
      if (motors[id]) motors[id].actor = null;
      S.grudge[id] = Math.max(S.grudge[id], Math.min(255, ((a.playerGrudge || 0) * 32) | 0));
      S.downT[id] = Math.max(S.downT[id], a.ko || 0);
      S.phase[id] = e.rig.phase;
      rigOf[id] = -1;
    }
    e.id = -1; a._id = -1; a.dead = true; a._solid = false; a._mv = null; a.intimidMode = null; a.poseHandsUp = false; a.poseAimBack = false;
    a.aiState = "wander"; a.foe = null;
    wearValuable(a, a.char, 0); a.group.position.y = FAR_AWAY; a.group.visible = false;
  }
  // a dead agent's face rig is his body: held while it could be seen (5 s
  // minimum for the fall), released to the pool only under the corpse law
  function corpseHeld(e) {
    if (e.id < 0 || !S.dead[e.id]) return false;
    const a = e.actor;
    if ((a._corpseT || 0) > 0) return true;
    return !!(CBZ.corpseLaw && !CBZ.corpseLaw.hidden(a.group.position));
  }
  // whatever he was at with his hands is over
  function idle(e) {
    if (CBZ.npcLife && CBZ.npcLife.rest) CBZ.npcLife.rest(e.actor);
    if (e.box) { e.box = false; e.rig.fightStance = false; if (CBZ.verbs && CBZ.verbs.cancelStrike) CBZ.verbs.cancelStrike(e.actor); }
  }
  /* WHERE HE HAS BEEN PUT since the crowd last put him down: a shoulder, a wall, a pair of
     hands, a blow. The rig is what the rest of the prison touches; the row goes with it. */
  function takeBack() {
    for (let i = 0; i < facePool.length; i++) {
      const e = facePool[i], id = e.id; if (id < 0 || S.dead[id]) continue;
      const q = e.rig.group.position, dx = q.x - e.wx, dz = q.z - e.wz;
      if (dx * dx + dz * dz < 1e-8) continue;
      S.posX[id] += dx; S.posZ[id] += dz; S.prevX[id] += dx; S.prevZ[id] += dz; e.wx = q.x; e.wz = q.z;
    }
  }
  function freeAllRigs() { for (let i = 0; i < facePool.length; i++) if (facePool[i].id >= 0) freeRig(facePool[i]); }

  const faceTmpId = new Int32Array(Math.max(1, FACE_POOL)), faceTmpD2 = new Float64Array(Math.max(1, FACE_POOL));
  let faceN = 0, faceMaxAt = 0;
  function faceMax() { faceMaxAt = 0; for (let i = 1; i < faceN; i++) if (faceTmpD2[i] > faceTmpD2[faceMaxAt]) faceMaxAt = i; }
  function faceConsider(id, d2, budget) {   // budget = live per-frame face-rig count
    if (faceN < budget) { faceTmpId[faceN] = id; faceTmpD2[faceN] = d2; faceN++; if (faceN === budget) faceMax(); }
    else if (budget > 0 && d2 < faceTmpD2[faceMaxAt]) { faceTmpId[faceMaxAt] = id; faceTmpD2[faceMaxAt] = d2; faceMax(); }
  }
  function faceWanted(id) { for (let i = 0; i < faceN; i++) if (faceTmpId[i] === id) return true; return false; }

  function syncFaceRigs(alpha, dt) {
    if (!FACE_POOL) return;
    const p = CBZ.player.pos;
    const FR = faceBudget(), FD2 = faceDist2();   // live reads — ride the quality tier this frame
    // 1) nearest FR active, alive agents within face range
    faceN = 0;
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot]; if (S.dead[id]) continue;
      const dx = S.posX[id] - p.x, dz = S.posZ[id] - p.z, d2 = dx * dx + dz * dz;
      if (d2 <= FD2) faceConsider(id, d2, FR);
    }
    // 2) release rigs whose agent dropped out of range
    //    A CORPSE IS NOT "OUT OF RANGE": a dead agent is never wanted (step 1
    //    skips S.dead), so his rig was freed the frame after he fell, body and
    //    all, in front of the player. It stays until the corpse law says
    //    nobody can see it (systems/bodyfall.js corpseLaw.hidden).
    for (let i = 0; i < facePool.length; i++) { const e = facePool[i]; if (e.id >= 0 && !faceWanted(e.id) && !corpseHeld(e)) freeRig(e); }
    // 3) hand free rigs to newly-near agents. GENDER-MATCHED PICK (W3): a
    //    pooled rig's build is baked into its geometry at load (makeFaceEntry
    //    rolled a fixed ~48/52 split), so it can't be reshaped per-agent —
    //    prefer the free rig whose build already matches S.fem[id] so the
    //    silhouette doesn't flip when the instanced body becomes a real face.
    //    Falls back to any free rig (never blocks a promotion over this).
    for (let i = 0; i < faceN; i++) {
      const id = faceTmpId[i]; if (rigOf[id] >= 0) continue;
      const wantFem = !!S.fem[id];
      let pick = -1;
      for (let j = 0; j < facePool.length; j++) {
        const e = facePool[j]; if (e.id >= 0) continue;
        if (pick < 0) pick = j;
        if (!!e.fem === wantFem) { pick = j; break; }
      }
      if (pick < 0 && facePool.length < FACE_POOL) {
        pick = facePool.length;
        makeFaceEntry(pick);
      }
      if (pick >= 0) assignRig(facePool[pick], id);
    }
    // 4) drive the assigned rigs; persist loot/death back to the analytical store
    for (let i = 0; i < facePool.length; i++) {
      const e = facePool[i]; if (e.id < 0) continue;
      const id = e.id, a = e.actor, rig = e.rig;
      S.grudge[id] = Math.max(S.grudge[id], Math.min(255, ((a.playerGrudge || 0) * 32) | 0));
      if (a.looted && !a._synced) { S.cigs[id] = 0; S.item[id] = 0; wearValuable(a, a.char, 0); a._synced = true; }
      if (a.dead) {                                   // KILLED — drop loot, remove from the live crowd, ragdoll briefly
        if (!S.dead[id]) {
          // his pockets fall to the floor where he lies (systems/prisondrops.js)
          // and you walk over them; the invisible frisk into your bag is only
          // the flag-off fallback
          if (!a.looted) {
            if (CBZ.prisonDrop && CBZ.CONFIG.PRISON_DROPS_V1 !== false) CBZ.prisonDrop(a);
            else if (CBZ.econ && CBZ.econ.lootActor) CBZ.econ.lootActor(a);
          }
          S.cigs[id] = 0; S.item[id] = 0; S.dead[id] = 1; wearValuable(a, a.char, 0); a._corpseT = 5;
        }
        a._corpseT -= dt; if (CBZ.animChar) CBZ.animChar(rig, 0, dt);
        if (!corpseHeld(e)) freeRig(e);
        continue;
      }
      // down: he falls in his own rig and gets up out of it (as entities/npc.js does)
      if (a.ko > 0) {
        if (CBZ.koFall) CBZ.koFall(a);
        a.ko = Math.max(0, a.ko - dt);
        if (a.ko <= 0 && CBZ.koRise) CBZ.koRise(a);
      }
      S.downT[id] = a.ko;
      if (rig.group.rotation.z !== 0) {
        rig.group.rotation.z = CBZ.damp(rig.group.rotation.z, 0, 9, dt);
        if (Math.abs(rig.group.rotation.z) < 0.02) rig.group.rotation.z = 0;
      }
      const activity = S.activity[id] || ACT.WALK;
      if (!a.intimidMode && a.ko <= 0) {
        a.aiState = activity === ACT.FIGHT ? "fight"
          : activity === ACT.SOCIAL ? "socialize"
            : activity === ACT.ACTION ? "activity"
              : activity === ACT.STAND ? "idle"
                : activity === ACT.FLEE ? "flee" : "wander";
        const partner = S.partner[id];
        const partnerRig = partner >= 0 && partner < TOTAL ? rigOf[partner] : -1;
        a.foe = activity === ACT.FIGHT && partnerRig >= 0 ? facePool[partnerRig].actor : null;
      }
      const gp = rig.group.position, near2 = (S.posX[id] - p.x) * (S.posX[id] - p.x) + (S.posZ[id] - p.z) * (S.posZ[id] - p.z);
      // near you he is one of the bodies of systems/actorcollide.js: solid, and moved by it
      a._solid = near2 < SOLID * SOLID;
      if (!a._solid) gp.y = 0;
      const mm = motors[id], held = CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(a);
      e.held = !!held;
      const frozen = !!a.intimidMode || a.ko > 0 || e.held;     // held at gunpoint, knocked out, in somebody's hands: the crowd lets go
      if (!frozen) {
        gp.x = S.prevX[id] + (S.posX[id] - S.prevX[id]) * alpha; gp.z = S.prevZ[id] + (S.posZ[id] - S.prevZ[id]) * alpha;
        e.wx = gp.x; e.wz = gp.z;
        rig.group.rotation.y = e.h0 + CBZ.moves.wrap(S.heading[id] - e.h0) * alpha;
        const foe = a.foe, boxing = foe && !foe.dead && !(foe.ko > 0) && Math.hypot(foe.group.position.x - gp.x, foe.group.position.z - gp.z) < 2.6 && CBZ.melee && CBZ.melee.can(a, foe);
        if (boxing) { e.box = true; rig.fightStance = true; CBZ.melee.bout(a, foe, dt, BOUT(e, id)); }
        else if (e.box) idle(e);
        if (CBZ.npcLife && CBZ.npcLife.work) {
          if (activity === ACT.ACTION && mm && mm.arrived && !(a.huntPlayer > 0)) CBZ.npcLife.work(a, id, dt); else if (a._work) CBZ.npcLife.rest(a);
        }
        // (the legs walk the ground he covered: CBZ.moves' m.gs)
        const moveSpeed = mm ? mm.gs : 0;
        if (CBZ.animChar) CBZ.animChar(rig, moveSpeed > 0.08 ? moveSpeed : 0, dt);
      } else {
        idle(e);
        if (a.intimidMode) {
          // held at gunpoint: turn to the muzzle at a man's rate, and leave the
          // crowd sim's heading where the body is so letting go is not a snap
          const w = Math.atan2(p.x - rig.group.position.x, p.z - rig.group.position.z);
          rig.group.rotation.y = CBZ.moves.face(motorOf(id), rig.group.rotation.y, w, dt);
        }
        S.heading[id] = e.h0 = rig.group.rotation.y;
        S.posX[id] = S.prevX[id] = e.wx = gp.x; S.posZ[id] = S.prevZ[id] = e.wz = gp.z;
        if (CBZ.animChar) CBZ.animChar(rig, 0, dt);
      }
    }
  }

  // two of the yard's own at it: real blows (systems/melee.js), and the one that ends it puts a man on the floor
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
      S.panic[him] = 0; clearActivity(me);
    });
    return _bout;
  }

  function desiredRigs() {
    const budget = CBZ.crowdRenderBudget == null ? STANDARD_ACTOR_CAP : CBZ.crowdRenderBudget | 0;
    return Math.max(0, Math.min(TOTAL, STANDARD_ACTOR_CAP, budget));
  }
  function heapSwap(a, b) {
    let v = heapId[a]; heapId[a] = heapId[b]; heapId[b] = v;
    const d = heapD2[a]; heapD2[a] = heapD2[b]; heapD2[b] = d;
  }
  function heapUp(i) {
    while (i > 0) { const p = (i - 1) >> 1; if (heapD2[p] >= heapD2[i]) break; heapSwap(p, i); i = p; }
  }
  function heapDown(i, size) {
    for (;;) {
      const a = i * 2 + 1; if (a >= size) return;
      const b = a + 1, m = b < size && heapD2[b] > heapD2[a] ? b : a;
      if (heapD2[i] >= heapD2[m]) return;
      heapSwap(i, m); i = m;
    }
  }
  function chooseNearby(force) {
    selectAcc += force ? 99 : 0;
    if (selectAcc < 0.82) return;
    selectAcc = 0;
    const want = desiredRigs(), p = CBZ.player.pos;
    selected.fill(0);

    // Never demote a live body while it is close/on camera. A temporary budget
    // overage is preferable to a person blinking out; it naturally converges
    // as pinned actors walk out of the padded view.
    let pinned = 0;
    if (!force) {
      for (let slot = 0; slot < activeCount; slot++) {
        const id = activeId[slot];
        if (S.dead[id] || S.parked[id]) continue;
        if (!seatSafe(S.posX[id], S.posZ[id])) { selected[id] = 1; pinned++; }
      }
    }
    const remaining = Math.max(0, want - pinned);
    let size = 0;
    for (let id = 0; id < TOTAL; id++) {
      if (S.dead[id]) continue;                         // killed inmates leave the live crowd
      if (S.parked[id]) continue;                       // locked down in a cell → never selected
      if (!S.explicit[id]) S.materialize(id, simTime);
      if (selected[id]) continue;                       // pinned visible actor already owns a slot
      // A new analytical row may only become a real body off camera. Existing
      // actors can compete normally; dropping one is guarded by the pin pass.
      if (!force && slotOf[id] < 0 && !seatSafe(S.posX[id], S.posZ[id])) continue;
      const dx = S.posX[id] - p.x, dz = S.posZ[id] - p.z, d2 = dx * dx + dz * dz;
      if (size < remaining) { heapId[size] = id; heapD2[size] = d2; heapUp(size++); }
      else if (remaining && d2 < heapD2[0]) { heapId[0] = id; heapD2[0] = d2; heapDown(0, size); }
    }
    for (let i = 0; i < size; i++) selected[heapId[i]] = 1;
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot];
      if (!selected[id]) { S.demote(id, simTime); slotOf[id] = -1; }
    }
    selectedCount = 0;
    for (let id = 0; id < TOTAL; id++) if (selected[id]) {
      if (slotOf[id] < 0) S.promote(id, simTime);
      activeId[selectedCount] = id; slotOf[id] = selectedCount++;
    }
    activeCount = selectedCount;
  }

  const cellHead = new Map(), cellNext = new Int32Array(RIG_CAP);
  function cellKey(x, z) { return (Math.floor(x / 2.2) + 32768) * 65536 + (Math.floor(z / 2.2) + 32768); }
  function rebuildGrid() {
    cellHead.clear(); cellNext.fill(-1);
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot], key = cellKey(S.posX[id], S.posZ[id]);
      const head = cellHead.get(key); cellNext[slot] = head == null ? -1 : head; cellHead.set(key, slot);
    }
  }
  // how near you a row is a body among the bodies (actorcollide.js), and what two rows further off keep between them
  const SOLID = 14, ROW_ROOM = 0.78;
  function solid(id) { const ri = rigOf[id]; return ri >= 0 && facePool[ri].actor._solid; }
  function separate() {
    rebuildGrid();
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot], x = S.posX[id], z = S.posZ[id];
      const gx = Math.floor(x / 2.2), gz = Math.floor(z / 2.2);
      let seen = 0;
      for (let cx = gx - 1; cx <= gx + 1; cx++) for (let cz = gz - 1; cz <= gz + 1; cz++) {
        let otherSlot = cellHead.get((cx + 32768) * 65536 + (cz + 32768));
        while (otherSlot != null && otherSlot >= 0 && seen++ < 14) {
          const other = activeId[otherSlot];
          if (otherSlot > slot) {
            const dx = x - S.posX[other], dz = z - S.posZ[other], d2 = dx * dx + dz * dz;
            if (d2 > 0.0001 && d2 < 1.55 * 1.55) {
              const d = Math.sqrt(d2);
              // (two rows the contact pass has are kept apart by their own shoulders)
              if (d < ROW_ROOM && !(solid(id) && solid(other))) {
                const push = (ROW_ROOM - d) / d * 0.35;
                S.posX[id] += dx * push; S.posZ[id] += dz * push;
                S.posX[other] -= dx * push; S.posZ[other] -= dz * push;
              }
              if (S.panic[id] > S.panic[other] + 0.18) S.panic[other] = Math.max(S.panic[other], S.panic[id] * 0.82);
              else if (S.panic[other] > S.panic[id] + 0.18) S.panic[id] = Math.max(S.panic[id], S.panic[other] * 0.82);
            }
          }
          otherSlot = cellNext[otherSlot];
        }
      }
    }
  }

  // A restrained close-crowd scuffle director. Rich named inmates already run
  // the full ai.js combat brain; this gives the instanced population the same
  // visible vocabulary without promoting hundreds of actors or running pairwise
  // combat scans every frame. At most one new pair is selected every ~14-28s,
  // only from the already-active local set. The loser takes a real persistent
  // crowd knockdown (S.downT), so it is an action with a consequence, not a looped
  // decorative animation.
  let _scuffleCD = 8;
  const lateT = new Float32Array(TOTAL);          // seconds a scuffle has gone on past its time
  function clearActivity(id) {
    const p = S.partner[id];
    S.activity[id] = ACT.WALK; S.activityT[id] = 0; S.partner[id] = -1;
    if (p >= 0 && p < TOTAL && S.partner[p] === id) {
      S.activity[p] = ACT.WALK; S.activityT[p] = 0; S.partner[p] = -1;
    }
  }
  function resolveScuffle(id, other) {
    if (other < 0 || other >= TOTAL) { clearActivity(id); return; }
    const a = (S.nerve[id] || 50) + S.idHash(id, 0xF17E) * 35;
    const b = (S.nerve[other] || 50) + S.idHash(other, 0xF17E) * 35;
    const loser = a >= b ? other : id;
    // (two rigs settle it with the next blow that lands: BOUT)
    if (rigOf[id] >= 0 && rigOf[other] >= 0 && CBZ.melee && CBZ.melee.can(facePool[rigOf[id]].actor, facePool[rigOf[other]].actor) && (lateT[id] += FIXED) < 6) return;
    lateT[id] = lateT[other] = 0;
    S.downT[loser] = Math.max(S.downT[loser], 4.5 + S.idHash(loser, 0xD04A) * 4);
    S.panic[loser] = 0;
    const ri = rigOf[loser];
    if (ri >= 0) facePool[ri].actor.ko = Math.max(facePool[ri].actor.ko || 0, S.downT[loser]);
    clearActivity(id);
  }
  function startScuffle() {
    if (!schedOn() || activeCount < 2 || _jailAct === 0 || _jailAct === 2 || _jailAct === 5) return false;
    for (let s = 0; s < activeCount; s++) {
      const id = activeId[(s + (frame % activeCount)) % activeCount];
      if (S.dead[id] || S.parked[id] || S.downT[id] > 0 || S.panic[id] > 0.2 || S.activity[id] === ACT.FIGHT) continue;
      if ((S.nerve[id] || 0) < 62 || S.idHash(id, (simTime / 16) | 0) > 0.28) continue;
      let best = -1, bd = 6.5 * 6.5;
      for (let t = 0; t < activeCount; t++) {
        const other = activeId[t];
        if (other === id || S.zone[other] !== S.zone[id] || S.dead[other] || S.parked[other] || S.downT[other] > 0 || S.activity[other] === ACT.FIGHT) continue;
        // Rival crews are the usual spark; a very reactive loner can also start it.
        if (S.faction[id] === S.faction[other] && (S.reactivity[id] || 0) < 210) continue;
        const dx = S.posX[other] - S.posX[id], dz = S.posZ[other] - S.posZ[id], d2 = dx * dx + dz * dz;
        if (d2 > 1.8 * 1.8 && d2 < bd) { bd = d2; best = other; }
      }
      if (best < 0) continue;
      const dur = 4.5 + S.idHash(id + best, 0xB4A1) * 3.5;
      S.activity[id] = S.activity[best] = ACT.FIGHT;
      S.activityT[id] = S.activityT[best] = dur;
      S.partner[id] = best; S.partner[best] = id;
      return true;
    }
    return false;
  }

  // one CBZ.moves motor per crowd row, made the first time the row moves
  const motors = new Array(TOTAL);
  function motorOf(id) { return motors[id] || (motors[id] = CBZ.moves.motor(null)); }
  const _cp = { x: 0, y: 0, z: 0 }, _cn = [];
  const CMV = { speed: 1.4, stop: 0.3, leg: false, face: null, strafe: false, vffX: 0, vffZ: 0, lod: 2, accel: 0, nbrs: null, nbrN: 0 };
  // round the walls, by the way the whole prison finds (systems/navgrid.js). A door that will not open is as far as he goes.
  const NAV = { speed: 1.4, arrive: 0.55, sealedWait: 3.4, wait: function (a) { stay(a._id); } };
  function stay(id) { S.goalX[id] = S.posX[id]; S.goalZ[id] = S.posZ[id]; S.brainT[id] = 3 + S.rnd(id) * 4; S.activity[id] = ACT.STAND; S.activityHeading[id] = S.heading[id] + Math.PI; }
  // away from there, as far as his own ground goes
  function runFrom(id, x, z) {
    const Z = S.zones[S.zone[id]], dx = S.posX[id] - x, dz = S.posZ[id] - z, d = Math.hypot(dx, dz) || 1;
    S.goalX[id] = Math.max(Z.x0 + 1, Math.min(Z.x1 - 1, S.posX[id] + dx / d * 10));
    S.goalZ[id] = Math.max(Z.z0 + 1, Math.min(Z.z1 - 1, S.posZ[id] + dz / d * 10));
    S.brainT[id] = 1.6; S.activity[id] = ACT.FLEE; S.partner[id] = -1;
  }

  function fixedStep(dt) {
    const player = CBZ.player, armed = CBZ.playerArmed && CBZ.playerArmed();
    _scuffleCD -= dt;
    if (_scuffleCD <= 0) {
      startScuffle();
      _scuffleCD = 14 + Math.random() * 14;
    }
    for (let z = 0; z < flowTTL.length; z++) if (flowTTL[z] > 0) flowTTL[z] = Math.max(0, flowTTL[z] - dt);
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot], zoneId = S.zone[id], zone = S.zones[zoneId];
      // locked down mid-selection (parked before chooseNearby's next sweep):
      // frozen at the bunk — the zone clamp below would otherwise drag the
      // cell-block position back into the yard rectangle in plain sight.
      if (S.parked[id]) continue;
      // a promoted agent that's held at gunpoint / KO'd / dead is owned by the
      // rig + the interaction systems — don't let the crowd sim drag it around.
      const ri = rigOf[id];
      const e = ri >= 0 ? facePool[ri] : null, fa = e && e.actor;
      S.prevX[id] = S.posX[id]; S.prevZ[id] = S.posZ[id];
      if (fa) { e.h0 = S.heading[id]; if (fa.dead || fa.ko > 0 || fa.intimidMode || e.held) { _cp.x = S.posX[id]; _cp.z = S.posZ[id]; CBZ.moves.reset(motorOf(id), _cp); continue; } }
      if (S.downT[id] > 0) {
        S.downT[id] = Math.max(0, S.downT[id] - dt);
        _cp.x = S.posX[id]; _cp.z = S.posZ[id]; CBZ.moves.reset(motorOf(id), _cp);
        continue;
      }
      let activity = S.activity[id] || ACT.WALK;
      if (S.activityT[id] > 0) S.activityT[id] = Math.max(0, S.activityT[id] - dt);
      if (activity === ACT.FIGHT) {
        const other = S.partner[id];
        if (other < 0 || other >= TOTAL || S.dead[other] || S.parked[other] || S.downT[other] > 0 || S.partner[other] !== id) {
          clearActivity(id); activity = ACT.WALK;
        } else if (S.activityT[id] <= 0) {
          resolveScuffle(id, other); activity = S.activity[id];
        } else {
          S.goalX[id] = S.posX[other]; S.goalZ[id] = S.posZ[other]; S.brainT[id] = 0.25;
        }
      }
      const px = S.posX[id] - player.pos.x, pz = S.posZ[id] - player.pos.z, pd2 = px * px + pz * pz;
      // you, with something in your hand, this near: he is not staying for it
      if (armed && pd2 < 4.5 * 4.5 && S.panic[id] < 0.72 && activity !== ACT.FIGHT) { S.panic[id] = 0.72; runFrom(id, player.pos.x, player.pos.z); activity = ACT.FLEE; }
      if (S.panic[id] > 0.45 && activity !== ACT.FIGHT) { activity = S.activity[id] = ACT.FLEE; }
      else if (activity === ACT.FLEE && S.panic[id] <= 0.08) { activity = S.activity[id] = ACT.WALK; }

      S.brainT[id] -= dt;
      let dx = S.goalX[id] - S.posX[id], dz = S.goalZ[id] - S.posZ[id];
      if (activity !== ACT.FIGHT && (S.brainT[id] <= 0 || dx * dx + dz * dz < 0.8)) {
        // NPC_SCHEDULES: the daily regime proposes this hour's goal — a lap
        // corner, a chow-line slot, a stand-circle spot, a wall post. A HELD
        // post (jg 2) re-arms the same point on a short brain timer, so the
        // body walks there once and then STANDS (velocity decays at the goal)
        // instead of brownian-pacing. No proposal → the old wander.
        const jg = activity === ACT.FLEE ? 0 : jailGoal(id, tempPoint);
        if (activity === ACT.FLEE && pd2 < 12 * 12) runFrom(id, player.pos.x, player.pos.z);
        else if (jg) {
          // (some of their ground is a strip three metres wide: a post is on it)
          S.goalX[id] = Math.max(zone.x0 + 0.5, Math.min(zone.x1 - 0.5, tempPoint.x)); S.goalZ[id] = Math.max(zone.z0 + 0.5, Math.min(zone.z1 - 0.5, tempPoint.z));
          S.brainT[id] = jg === 2 ? 2.5 + S.rnd(id) * 2 : 4 + S.rnd(id) * 4;
          S.activity[id] = tempPoint.activity == null ? ACT.WALK : tempPoint.activity;
          S.activityHeading[id] = tempPoint.heading || 0;
          if (S.activity[id] !== ACT.FIGHT) S.partner[id] = -1;
        } else {
          S.randomPoint(id, S.zone[id], tempPoint);
          S.goalX[id] = tempPoint.x; S.goalZ[id] = tempPoint.z; S.brainT[id] = 2.4 + S.rnd(id) * 5.6;
          S.activity[id] = ACT.WALK; S.partner[id] = -1;
        }
        activity = S.activity[id];
        dx = S.goalX[id] - S.posX[id]; dz = S.goalZ[id] - S.posZ[id];
      }
      // ran into, and not a man to leave it at that: he stands and looks at you for it (systems/humancontact.js reactEscape)
      const stare = !!(fa && fa.huntPlayer > 0 && pd2 < 9 * 9 && activity !== ACT.FLEE && activity !== ACT.FIGHT);
      if (fa && fa.huntPlayer > 0) fa.huntPlayer = Math.max(0, fa.huntPlayer - dt);
      const held = (activity === ACT.STAND || activity === ACT.SOCIAL || activity === ACT.ACTION) && dx * dx + dz * dz < 0.9;
      const fightingClose = activity === ACT.FIGHT && dx * dx + dz * dz < 1.75 * 1.75;
      /* THE STEP (CBZ.moves, the cheap LOD path). This was a velocity
         chasing its want at 1 - 0.001^dt and a heading lerped at the same
         rate: at the 20 Hz fixed step that is 29% of the angle per tick, so a
         man re-rolling his goal behind him spun round in two frames, walked
         at full pace into his post and stopped dead on it. Now he gets the
         layer every AI body gets: accel-limited velocity, a braking arrival
         at a post, a bounded yaw. The crowd's own pushes (a zone flow, a
         scare from CBZ.alertCrowd) are FEED-FORWARD velocity on top of where
         he is going. Near you he sees you, and everybody else, and steers. */
      const M = CBZ.moves, m = motorOf(id), O = CMV;
      let ffX = S.avoidX[id], ffZ = S.avoidZ[id];
      if (flowTTL[zoneId] > 0) {
        ffX += flowX[zoneId] * flowStrength[zoneId];
        ffZ += flowZ[zoneId] * flowStrength[zoneId];
      }
      // his own pace; frightened, he runs
      const walk = e ? e.pace : S.speed[id], hurry = Math.min(1, S.panic[id] / 0.5), posted = activity === ACT.STAND || activity === ACT.SOCIAL || activity === ACT.ACTION;
      O.speed = fightingClose || stare ? 0 : activity === ACT.FIGHT ? 2.6 : walk + (3.2 + S.speed[id] - walk) * hurry;
      O.stop = posted ? 0.45 : activity === ACT.FIGHT ? 1.6 : 0.3;
      O.leg = activity === ACT.WALK || activity === ACT.FLEE;   // a stroll re-rolls short of its spot: walk through it
      O.face = stare ? Math.atan2(-px, -pz) : held ? S.activityHeading[id] : fightingClose ? Math.atan2(dx, dz) : null;
      O.strafe = O.face != null && !stare;           // the last half metre into a post is a side-step
      O.vffX = Math.abs(ffX) > 0.02 ? ffX : 0; O.vffZ = Math.abs(ffZ) > 0.02 ? ffZ : 0;
      O.accel = O.speed > 3 ? 5.2 : 0;
      _cp.x = S.posX[id]; _cp.z = S.posZ[id];
      const near = !!(fa && fa._solid);
      O.lod = near ? 0 : ri >= 0 ? 1 : 2; O.nbrs = null; O.nbrN = 0;
      if (near && CBZ.jailNbrs && O.speed > 0 && activity !== ACT.FIGHT) { O.nbrN = CBZ.jailNbrs(_cp, _cn, !posted); O.nbrs = _cn; }
      let tx = S.goalX[id], tz = S.goalZ[id];
      if (fa && O.speed > 0 && activity !== ACT.FIGHT && !held && CBZ.prisonNav && CBZ.prisonNav.ready()) {
        const T = fa.target; T.x = tx; T.z = tz; NAV.speed = O.speed;
        if (CBZ.navGrid.step(fa, _cp, T, dt, NAV)) O.leg = true;                                     // (round the corner without a stop)
        else if (fa._nav && fa._nav.snap && S.brainT[id] > 0) { S.goalX[id] = T.x; S.goalZ[id] = T.z; }   // (his spot is in a wall: next to it)
        tx = T.x; tz = T.z;
      }
      M.step(m, _cp, S.heading[id], tx, tz, O, dt);
      S.posX[id] = _cp.x; S.posZ[id] = _cp.z;
      S.heading[id] = m.yaw;
      // (something he cannot walk through stands in his way: that is far enough)
      if (m.stuckN >= 3 && activity !== ACT.FIGHT) { m.stuckN = 0; stay(id); }
      S.posX[id] = Math.max(zone.x0, Math.min(zone.x1, S.posX[id]));
      S.posZ[id] = Math.max(zone.z0, Math.min(zone.z1, S.posZ[id]));
      S.updateDensityCell(id);
      S.avoidX[id] *= Math.pow(0.025, dt); S.avoidZ[id] *= Math.pow(0.025, dt); S.panic[id] = Math.max(0, S.panic[id] - dt * 0.22);
    }
    separate();
  }

  function dotHex(id) {
    if (S.faction[id] === 0) return 0xff8686;
    if (S.faction[id] === 1) return 0x8fb0ff;
    return S.skin[id] || DOT_COLORS[S.role[id]] || DOT_COLORS[0];   // non-gang dots take their SKIN tone so the birds-eye crowd reads as people, not white blobs
  }
  function densityMode() { return !!(CBZ.simView && CBZ.simView.active && CBZ.simView.height >= 220); }
  function renderDensity() {
    densityCount = 0;
    for (let cell = 0; cell < DENSITY_CAP; cell++) {
      const pop = densityPopulation[cell];
      if (!pop) continue;
      const x = cell % DENSITY_W, z = (cell / DENSITY_W) | 0, i = densityCount * 3;
      densityPosition[i] = WORLD.minX + (x + 0.5) * DENSITY_CELL;
      densityPosition[i + 1] = 0.32;
      densityPosition[i + 2] = WORLD.minZ + (z + 0.5) * DENSITY_CELL;
      const hex = densityFaction[cell] < -pop * 0.16 ? 0xff9a86 : (densityFaction[cell] > pop * 0.16 ? 0x91b8ff : 0xf0d77c);
      tint.setHex(hex).multiplyScalar(Math.min(1.55, 0.62 + Math.log2(pop + 1) * 0.14));
      densityColor[i] = tint.r; densityColor[i + 1] = tint.g; densityColor[i + 2] = tint.b;
      densityCount++;
    }
    densityGeom.setDrawRange(0, densityCount);
    densityPosAttr.needsUpdate = true; densityColorAttr.needsUpdate = true;
  }
  function renderPoints(force) {
    ensureOverviewBuffers();
    const density = densityMode();
    if (!force && pointsAcc < (density ? 0.24 : 0.10)) return;
    pointsAcc = 0;
    const t0 = performance.now();
    if (density) {
      renderDensity();
      CBZ.crowdPerformance.renderTimeMs = performance.now() - t0;
      return;
    }
    const isA = CBZ.AB_TEST === "A";

    if (isA) {
      // Config A: CPU matrix uploads of 3D boxes
      for (let id = 0; id < POINT_CAP; id++) {
        if (!S.explicit[id]) S.materialize(id, simTime);
        rootDummy.position.set(S.posX[id], 0.16, S.posZ[id]);
        rootDummy.rotation.set(0, 0, 0);
        rootDummy.scale.set(0.72, 0.16, 0.72);
        rootDummy.updateMatrix();
        overviewBoxes.setMatrixAt(id, rootDummy.matrix);
        overviewBoxes.setColorAt(id, tint.setHex(dotHex(id)).multiplyScalar(0.62 + S.mood[id] / 132));
      }
      overviewBoxes.count = POINT_CAP;
      overviewBoxes.instanceMatrix.needsUpdate = true;
      if (overviewBoxes.instanceColor) overviewBoxes.instanceColor.needsUpdate = true;
    } else {
      // Config B: GPU Point-cloud buffer attribute uploads
      for (let id = 0; id < POINT_CAP; id++) {
        if (!S.explicit[id]) S.materialize(id, simTime);
        const i = id * 3; pointPosition[i] = S.posX[id]; pointPosition[i + 1] = 0.22; pointPosition[i + 2] = S.posZ[id];
        tint.setHex(dotHex(id)).multiplyScalar(0.62 + S.mood[id] / 132);
        pointColor[i] = tint.r; pointColor[i + 1] = tint.g; pointColor[i + 2] = tint.b;
      }
      pointPosAttr.needsUpdate = true; pointColorAttr.needsUpdate = true;
    }
    CBZ.crowdPerformance.renderTimeMs = performance.now() - t0;
  }
  function refreshRenderMode(force) {
    const overview = !!(CBZ.simView && CBZ.simView.active);
    const density = densityMode();
    if (force || overview !== lastOverview || density !== lastDensity || CBZ.lastABTest !== CBZ.AB_TEST) {
      if (overviewPoints) overviewPoints.visible = false;
      if (overviewBoxes) overviewBoxes.visible = false;
      if (densityPoints) densityPoints.visible = false;
      lastOverview = overview;
      lastDensity = density;
      CBZ.lastABTest = CBZ.AB_TEST;
    }
    let realActors = 0;
    for (let i = 0; i < facePool.length; i++) if (facePool[i].id >= 0 && !facePool[i].actor.dead) realActors++;
    CBZ.crowdStats = {
      total: TOTAL, rigs: realActors, rigCapacity: STANDARD_ACTOR_CAP,
      visible: realActors, active: activeCount, drawCalls: realActors,
      mode: "standard-actors", proxyVisible: false, realActors: realActors,
      shared: S.shared, abMode: CBZ.AB_TEST,
    };
  }
  CBZ.refreshCrowdBudget = function () {
    if (!societyOverview) chooseNearby(true);
    refreshRenderMode(true);
  };

  CBZ.alertCrowd = function (x, z, radius, strength) {
    const r2 = (radius || 9) * (radius || 9);
    for (let slot = 0; slot < activeCount; slot++) {
      const id = activeId[slot], dx = S.posX[id] - x, dz = S.posZ[id] - z, d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 0.001, k = Math.max(0, 1 - d / (radius || 9));
      S.panic[id] = Math.max(S.panic[id], (strength || 1) * k); if (S.panic[id] > 0.45 && S.activity[id] !== ACT.FIGHT) runFrom(id, x, z); S.avoidX[id] += dx / d * k * 3.2; S.avoidZ[id] += dz / d * k * 3.2;
    }
    for (let zone = 0; zone < S.zones.length; zone++) {
      const area = S.zones[zone], cx = (area.x0 + area.x1) * 0.5, cz = (area.z0 + area.z1) * 0.5;
      if (x >= area.x0 - radius && x <= area.x1 + radius && z >= area.z0 - radius && z <= area.z1 + radius) {
        CBZ.setCrowdFlow(zone, cx - x, cz - z, 1.2 + (strength || 1) * 0.8, 3.5);
      }
    }
    if (societyWorker) societyWorker.postMessage({ type: "event", x, z, radius: radius || 9, strength: (strength || 1) * 48, kind: 3 });
  };

  // ---- worker-backed off-screen consequences -------------------------
  const societyStats = { total: TOTAL, hidden: TOTAL, timeScale: 1, simTicks: 0, interactions: 0, rumors: 0, deals: 0, conflicts: 0, calms: 0, witnesses: 0, worker: false, shared: S.shared };
  function snapshotPositions() {
    if (S.sharedPositionBuffers) {
      sharedWrite ^= 1; const out = S.sharedPositionBuffers[sharedWrite];
      S.snapshot(simTime, out); Atomics.store(S.sharedPositionMeta, 0, sharedWrite); Atomics.add(S.sharedPositionMeta, 1, 1);
      return { type: "positions", sharedIndex: sharedWrite, visible: activeCount };
    }
    const positions = S.snapshot(simTime);
    return { type: "positions", positions, visible: activeCount, transfer: [positions.buffer] };
  }
  function syncSociety() {
    if (!societyWorker) return;
    const m = snapshotPositions(), transfer = m.transfer || []; delete m.transfer;
    Object.assign(m, { playerX: CBZ.player.pos.x, playerZ: CBZ.player.pos.z, playerArmed: !!(CBZ.playerArmed && CBZ.playerArmed()), playerHeat: (CBZ.game && CBZ.game.detection) || 0 });
    societyWorker.postMessage(m, transfer);
  }
  function setSocietySpeed(value) { value = Math.max(1, Math.min(64, value | 0)); societyStats.timeScale = value; if (societyWorker) societyWorker.postMessage({ type: "speed", value }); return value; }
  function setSocietyOverview(value) {
    societyOverview = !!value; societyAcc = 0;
    if (societyOverview) {
      for (let slot = 0; slot < activeCount; slot++) { const id = activeId[slot]; S.demote(id, simTime); slotOf[id] = -1; }
      activeCount = 0;
    } else {
      selectAcc = 99; chooseNearby(true);
    }
    refreshRenderMode(true);
    if (societyWorker) societyWorker.postMessage({ type: "overview", value: societyOverview });
  }
  CBZ.crowdSociety = { stats: societyStats, roles: ROLE_NAMES, setSpeed: setSocietySpeed, setOverview: setSocietyOverview, snapshot: syncSociety };
  try {
    if (CBZ.DISABLE_CROWD_WORKER) throw new Error("crowd worker disabled");
    societyWorker = new Worker("src/workers/crowd-worker.js?v=scale9");
    societyWorker.onmessage = function (e) {
      const m = e.data || {};
      if (m.stats) Object.assign(societyStats, m.stats, { worker: true, shared: S.shared });
      if (m.type !== "patch" || !m.ids || !m.summary) return;
      for (let i = 0; i < m.ids.length; i++) {
        const id = m.ids[i];
        S.mood[id] = m.summary[i * 4]; S.role[id] = m.summary[i * 4 + 3];
        if (m.facts) S.facts[id] = m.facts[i];
      }
    };
    societyWorker.onerror = function () { societyStats.worker = false; };
    const first = snapshotPositions(), transfer = first.transfer || []; delete first.transfer;
    societyWorker.postMessage({ type: "init", count: TOTAL, visible: activeCount, positions: first.positions, sharedPositionBuffers: S.sharedPositionBuffers, sharedPositionMeta: S.sharedPositionMeta, sharedIndex: first.sharedIndex, roles: S.role, factions: S.faction, nerve: S.nerve, empathy: S.empathy, greed: S.greed, facts: S.facts }, transfer);
  } catch (_) { societyWorker = null; }

  // ============================================================
  // NPC_SCHEDULES — the jail's DAILY REGIME (owner: "mobs of npcs especially
  // in jail doing nothing… at night they should almost all be in bed").
  // Simple math only: the hour comes off the canonical sun (S.jailHour), the
  // regime is a 6-slot table (S.jailAct), and every agent's part in it is a
  // pure hash of its id — no pathfinding. The compact typed activity fields
  // in ambientstate.js let a post mean stand/talk/work instead of "arrive,
  // immediately pick another random destination".
  //   07-09 yard laps   09-12 stand-circles   12-13 chow line
  //   13-18 mixed (circles / wall posts / wander)   18-21 wind-down
  //   21-07 LOCKDOWN — ~85% march to the cells (parked, staggered), the
  //   night-owl slice stays out. Dawn marches them back. Headcount unchanged.
  // ============================================================
  let _jailAct = 3, _schedAcc = 9, _lockOn = false, _lockStart = -1e9;
  const LOCK_FRAC = 0.85;          // share of the crowd that beds down at night
  const MARCH_WIN = 18;            // sim-seconds over which the march staggers
  function schedOn() { return !!(CBZ.CONFIG && CBZ.CONFIG.NPC_SCHEDULES); }
  // may a body (dis)appear at (x,z) right now? Rejects close-and-on-camera
  // and anything inside peripheral range — mirrors city/crowd.js placeSafe.
  function seatSafe(x, z) {
    if (!CBZ.CONFIG || !CBZ.CONFIG.NPC_SPAWN_HIDE) return true;
    if (CBZ.npcTransitionSafe) return CBZ.npcTransitionSafe(x, z, { minDistance: 12, maxDistance: 90 });
    const P = CBZ.player; if (!P) return true;
    const rx = x - P.pos.x, rz = z - P.pos.z, d2 = rx * rx + rz * rz;
    if (d2 < 12 * 12) return false;              // too close even off-camera
    if (d2 >= 45 * 45) return true;
    const yaw = (CBZ.cam ? CBZ.cam.yaw : 0), rd = Math.sqrt(d2) || 1;
    return ((rx / rd) * -Math.sin(yaw) + (rz / rd) * -Math.cos(yaw)) < 0.35;
  }
  // this hour's goal for one agent. Returns 0 = no proposal (wander),
  // 1 = far waypoint (lap corner), 2 = HELD post (queue/circle/wall).
  function jailGoal(id, out) {
    if (!schedOn()) return 0;
    const act = _jailAct, zn = S.zones[S.zone[id]];
    out.activity = ACT.WALK;
    out.heading = S.heading[id];
    if (act === 0) {               // morning laps: corner-to-corner circuits
      const k = ((S.idHash(id, 0x2C0) * 4) | 0) + ((simTime / 30) | 0) & 3;
      out.x = (k === 1 || k === 2) ? zn.x1 - 3 : zn.x0 + 3;
      out.z = k >= 2 ? zn.z1 - 3 : zn.z0 + 3;
      return 1;
    }
    if (act === 2 && S.zone[id] === 0 && (id & 3) === 0) {
      // CHOW LINE: two columns along the mess hall's east wall (room is
      // x[-29,-19] z[6,22]; the line forms OUTSIDE it at x≈-18, clear of the
      // walls — the mass sim has no collider pass, so posts stay in the open).
      const k = (id >> 2) % 26;
      out.x = -18.1 + (k >= 13 ? 0.9 : 0);
      out.z = 6.8 + (k % 13) * 1.6;
      out.activity = ACT.STAND;
      out.heading = Math.PI / 2;
      return 2;
    }
    if (act === 1 || act === 3 || act === 4) {
      const r = S.idHash(id, 0x2C4);
      const socialCut = act === 4 ? 0.35 : 0.45;
      const postCut = act === 4 ? 0.64 : 0.70;
      const actionCut = act === 4 ? 0.82 : 0.84;
      if (r < socialCut) {          // stand-circles: knots of small talk
        const grp = (id % 10) + S.zone[id] * 16;
        const cx = zn.x0 + 4 + S.idHash(grp, 0x2C1) * (zn.x1 - zn.x0 - 8);
        const cz = zn.z0 + 4 + S.idHash(grp, 0x2C2) * (zn.z1 - zn.z0 - 8);
        const a = ((id / 10) | 0) * 2.39996 + grp;          // (each his own place round it)
        out.x = cx + Math.cos(a) * 1.6; out.z = cz + Math.sin(a) * 1.6;
        out.activity = ACT.SOCIAL;
        out.heading = Math.atan2(cx - out.x, cz - out.z); // face the conversation
        return 2;
      }
      if (r < postCut) {            // posted up along the west wall
        const rows = Math.max(4, ((zn.z1 - zn.z0 - 4) / 1.5) | 0);
        out.x = zn.x0 + 0.9;
        out.z = zn.z0 + 2 + (id % rows) * 1.5;
        out.activity = ACT.STAND;
        out.heading = Math.PI / 2;  // look into the yard, not through the wall
        return 2;
      }
      if (r < actionCut) {          // pushups / stretching / tending a work spot
        const col = id % 5, row = ((id / 5) | 0) % 4;
        out.x = zn.x0 + 5 + col * Math.max(2.2, (zn.x1 - zn.x0 - 10) / 5);
        out.z = zn.z0 + 5 + row * Math.max(2.4, (zn.z1 - zn.z0 - 10) / 4);
        out.activity = ACT.ACTION;
        out.heading = (id & 1) ? 0 : Math.PI;
        return 2;
      }
      return 0;                    // the rest wander — yard texture
    }
    return 0;                      // wind-down / lockdown leftovers: wander
  }
  // ~2Hz: advance the regime + run the staggered lockdown march in/out.
  function jailRegimeTick() {
    _jailAct = S.jailAct(S.jailHour());
    const lock = _jailAct === 5;
    if (lock !== _lockOn) { _lockOn = lock; _lockStart = simTime; }
    for (let id = 0; id < TOTAL; id++) {
      if (S.dead[id]) continue;
      const delay = S.idHash(id, 0x1A11) * MARCH_WIN;
      if (lock) {
        if (S.parked[id]) continue;
        if (S.idHash(id, 0x1A12) >= LOCK_FRAC) continue;   // night owls stay out
        if (simTime - _lockStart < delay) continue;        // staggered lights-out
        if (rigOf[id] >= 0) continue;                      // a real face-rig never blinks out
        if (S.downT[id] > 0) continue;                     // KO'd bodies stay where they fell
        if (!seatSafe(S.posX[id], S.posZ[id])) continue;   // never vanish on camera
        S.park(id);
      } else if (S.parked[id]) {
        if (simTime - _lockStart < delay) continue;        // staggered march-out
        S.randomPoint(id, S.zone[id], tempPoint);
        if (!seatSafe(tempPoint.x, tempPoint.z)) continue; // seat in view → retry next tick
        S.unpark(id, simTime, tempPoint.x, tempPoint.z);
      }
    }
  }

  // Browser-test/read-only instrumentation for the exact failure this regime
  // fixes. Consumers can verify that the active jail contains held posts,
  // conversations, activities and bounded fights instead of inferring life
  // from a screenshot or merely counting bodies.
  CBZ.jailCrowdActivityStats = function () {
    const out = { walk: 0, stand: 0, socialize: 0, action: 0, fight: 0, flee: 0, parked: 0, down: 0, active: activeCount, regime: _jailAct };
    for (let id = 0; id < TOTAL; id++) {
      if (S.dead[id]) continue;
      if (S.parked[id]) { out.parked++; continue; }
      if (S.downT[id] > 0) out.down++;
      const a = S.activity[id] || ACT.WALK;
      if (a === ACT.STAND) out.stand++;
      else if (a === ACT.SOCIAL) out.socialize++;
      else if (a === ACT.ACTION) out.action++;
      else if (a === ACT.FIGHT) out.fight++;
      else if (a === ACT.FLEE) out.flee++;
      else out.walk++;
    }
    return out;
  };
  CBZ.jailCrowdStartScuffle = function () { return startScuffle(); };
  CBZ.jailCrowdRenderMode = function () {
    let realActors = 0;
    for (let i = 0; i < facePool.length; i++) if (facePool[i].id >= 0 && !facePool[i].actor.dead) realActors++;
    return { mode: "standard-actors", active: activeCount, realActors: realActors, proxyVisible: false };
  };

  function step(dt) {
    const escape = CBZ.game.mode === "escape"; root.visible = escape;
    if (!escape) { if (facePool.length) freeAllRigs(); return; }
    const playing = CBZ.game.state === "playing";
    if (playing) {
      const t0 = performance.now();
      takeBack();
      simTime += dt * ((CBZ.simView && CBZ.simView.active) ? Math.min(16, societyStats.timeScale || 1) : 1);
      S.clock = simTime;
      // the jail's daily regime — cheap (140 hash compares, 2Hz), runs even in
      // overview so the sped-up sim shows the lockdown/march like everything else
      if (schedOn()) { _schedAcc += dt; if (_schedAcc >= 0.5) { _schedAcc = 0; jailRegimeTick(); } }
      if (!societyOverview) {
        selectAcc += dt; chooseNearby(false);
        fixedAcc = Math.min(FIXED * 3, fixedAcc + dt);
        while (fixedAcc >= FIXED) { fixedStep(FIXED); fixedAcc -= FIXED; }
      }
      CBZ.crowdPerformance.simTimeMs = performance.now() - t0;

      societyAcc += dt;
      // Society consequences are event-driven. Position snapshots only refresh
      // neighborhood context; they are not a hidden movement timestep.
      const every = societyOverview ? (densityMode() ? 3.2 : 1.2) : 6;
      if (societyAcc >= every) { societyAcc %= every; syncSociety(); }
    }
    pointsAcc += dt;
    // Standard actors follow the simulation in every camera mode; overview no
    // longer swaps them for point-cloud or box people.
    syncFaceRigs(fixedAcc / FIXED, dt);
    frame++; refreshRenderMode(false);
  }

  CBZ.resetCrowd = function () {
    freeAllRigs();                          // hand back all face-rigs
    if (S.respawnAll) S.respawnAll();       // revive the killed + re-roll pockets
    for (let slot = 0; slot < activeCount; slot++) { const id = activeId[slot]; S.demote(id, simTime); slotOf[id] = -1; }
    activeCount = 0; selectAcc = 99; fixedAcc = societyAcc = 0; chooseNearby(true); refreshRenderMode(true);
    // resetGame still runs beneath the opaque title card. Allocate and place
    // the real rigs now, before setState("playing") exposes the prison.
    syncFaceRigs(0, 0);
    if (societyWorker) { societyWorker.postMessage({ type: "reset" }); syncSociety(); }
  };
  chooseNearby(true); refreshRenderMode(true);
  // onUpdate does not run while paused, and the mode branch above returns
  // before touching the worker outside jail. Keep the background society
  // explicitly tied to live jail play so it cannot consume CPU in city/title
  // screens or accumulate a giant wall-clock catch-up across a pause.
  CBZ.onAlways(23.5, function () {
    const shouldRun = CBZ.game.mode === "escape" && CBZ.game.state === "playing";
    if (societyWorker && societyRunning !== shouldRun) {
      societyRunning = shouldRun;
      societyWorker.postMessage({ type: "running", value: shouldRun });
    }
  });
  CBZ.onUpdate(23.5, step);
  });
})();
