/* lab kit "windscreen": a real car, a real driver, a concrete block. No belt,
   and he goes on at the speed the car had: through the screen, over the hood
   and along the road (city/crashphys.js inside, city/vehicles.js throwOut,
   city/crashdeform.js carGlass, city/ragdoll.js).

   params: speed    m/s at the block (16 = 58 km/h)
           belt     1 = the driver wears one
           pass     1 = somebody belted beside him, 2 = not belted either
           hp       what the driver has left before it (20: he does not live)
           wall     height of the block, m (0.92: he clears it)
           model    any city/economy.js catalog name
           ped      1 = no block: a man crosses the road in front of it (city/carstrike.js); hp 2 = he has little left
   probe: where the driver lies, how fast the car stopped. */
CBZ.lab.kit("windscreen", {
  about: "a car driven into a concrete block with its driver unbelted: out through the screen and down the road",
  uses: ["car"],
  mode: "city",
  files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/entities/meleeposes.js", "src/entities/moves.js", "src/entities/moves_posture.js", "src/entities/npclife.js",
    "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js", "src/entities/dutykit.js", "src/systems/facial.js", "src/systems/fphands.js", "src/city/clothes.js", "src/city/outfits.js", "src/systems/protection.js",
    "src/systems/verbs_strike.js", "src/systems/bodyfall.js", "src/city/ragdoll.js", "src/city/carstrike.js", "src/systems/grapple.js", "src/systems/vitals.js", "src/systems/trauma.js",
    "src/systems/wounds.js", "src/systems/gore.js", "src/systems/bodygore.js", "src/systems/gunfx.js", "src/systems/debris.js", "src/systems/impactbus.js", "src/city/crashfx.js", "src/city/crashburst.js", "src/city/crashparts.js",
    "src/city/crashdeform.js", "src/city/carseats.js", "src/city/crashcabin.js", "src/systems/childsafe.js"],
  symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "body", "bodyFall", "vitals", "gore", "bodyWound", "carSeats", "carSeatFit", "carGlass", "carDents"],
  params: { speed: 16, belt: 0, pass: 1, hp: 100, wall: 0.92, model: "Bison Vista" },
  // cameras that go with the man, and swing round as he gets away from the block or the car, so that it stays in the picture
  cams: {
    driver: function (W, c) { const p = W.at0(W.man, 0.4), k = Math.max(0, Math.min(1, (p.z - 5) / 11)), a = 0.9 - 0.5 * k, r = 5.8 + 1.6 * k; W.look(c, p, r * Math.sin(a), 1.5, r * Math.cos(a), 0.25); },
    walker: function (W, c) { const p = W.at0(W.walker, 0), k = Math.max(0, Math.min(1, (p.z - W.car.pos.z - 3) / 5)), a = 1.08 - 0.62 * k, r = 6.2 + 1.2 * k; W.look(c, p, r * Math.sin(a), 1.35 + 0.35 * k, r * Math.cos(a), 0.2); },
  },
  // tools/lab/run.mjs --films windscreen
  films: {
    "windscreen": { q: "speed=16", t: [0.4, 0.467, 0.533, 0.7, 0.95, 1.4, 2.2, 5], cam: "kit:driver", size: [480, 340], cols: 4 },
    "hit-by-car": { q: "ped=1&speed=15.5&pass=0&hp=20", t: [0.33, 0.45, 0.63, 0.93, 1.33, 1.93, 2.83, 6], cam: "kit:walker", size: [480, 340], cols: 4 },
  },
  duration: 6,
  setup: function (W, P) {
    CBZ.cityPeds = CBZ.cityPeds || []; CBZ.cityCops = CBZ.cityCops || [];
    // (the two pieces of the city that live in files the size of a borough: how far the eye sees, and getting up off a chair, city/island_airport.js)
    if (!CBZ.sightPublish) { const s = { near: 200, far: 900, horizon: 900, camFar: 1000, airborne: false }; CBZ.sightPublish = function () { return s; }; }
    if (!CBZ.cityUnseat) CBZ.cityUnseat = function (p, o) { return CBZ.npcLife.release(p, { state: o && o.state || "walk", keepPose: true }); };
    CBZ.city = CBZ.city || {}; CBZ.city.arena = CBZ.city.arena || { root: W.scene, roads: [] };
    if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(7, 0, 4);
    const h0 = CBZ.hash01; CBZ.hash01 = function (x, z, s) { return s === 960 ? (+P.belt === 1 ? 0 : 0.99) : s === 977 ? (+P.pass === 2 ? 0.99 : 0) : h0 ? h0(x, z, s) : 0.5; };      // (city/vehicles.js peopleHit: who wears a belt)
    // the city's kill (city/peds.js), for a body the solver has
    if (!CBZ.cityKillPed) CBZ.cityKillPed = function (p, imp, cause) {
      if (p.dead) return; p.dead = true; p.hp = 0; const d = imp && imp.dir || { x: 0, z: 1 };
      CBZ.gore(p.pos.x, p.pos.y + 1, p.pos.z, { dir: { x: d.x, z: d.z }, amount: 1, cloth: p.outfit, skin: p.skin, actor: p, imp: imp, cause: cause, lens: true });
      if (CBZ.body && CBZ.body.phys && p._ragSlot != null) CBZ.body.phys(p).down = 9999;
    };
    const H = +P.wall; if (!+P.ped) { const m = new THREE.Mesh(new THREE.BoxGeometry(7, H, 0.55), new THREE.MeshLambertMaterial({ color: 0x9a968d })); m.position.set(0, H / 2, 3.6); m.castShadow = m.receiveShadow = true; W.scene.add(m); m.updateMatrixWorld(true);
    CBZ.colliders.push({ minX: -3.5, maxX: 3.5, minZ: 3.325, maxZ: 3.875, minY: 0, maxY: H, y0: 0, y1: H, ref: m }); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    const car = W.car = W.add("car", { name: "car", at: [0, -6], heading: 0, model: P.model }).car;
    const person = function (look, dress) {
      const ch = CBZ.human.build(look); try { CBZ.human.dress(ch, dress); } catch (e) { W.event("dress", String(e)); }
      const a = { char: ch, group: ch.group, pos: ch.group.position, hp: 100, maxHp: 100, kind: "civilian", name: "Lab", dead: false, skin: look.skin, outfit: 0x445566, target: new THREE.Vector3(), speed: 0, ko: 0, state: "idle", radius: 0.3 };
      W.scene.add(ch.group); CBZ.cityPeds.push(a); return a;
    };
    W.man = person({ build: "m", physique: "average", skin: 0xd4a07a, hair: 0x2b2018, hairStyle: "short", beard: "stubble", age: 34 }, "street");
    if (+P.pass) W.pass = person({ build: "f", physique: "average", skin: 0xe8b996, hair: 0x3a2418, longHair: true, age: 30 }, "street");
    if (+P.ped) {
      const q = W.walker = person({ build: "m", physique: "average", skin: 0xc68a62, hair: 0x1a1410, hairStyle: "short", age: 38 }, "street");
      q.hp = +P.hp || 100; q.group.position.set(-0.95, 0, 2.2); q.group.rotation.y = Math.PI / 2; q._mv = { vx: 1.35, vz: 0 };
      CBZ.onUpdate(22, function (dt) {
        if (q._ragSlot != null || q.dead || q.ko > 0 || CBZ.body.busy(q)) { q.ko = Math.max(0, q.ko - dt); return; }
        q.pos.x += 1.35 * dt; CBZ.animChar(q.char, 1.35, dt);
        if (car.v > 6 && CBZ.cityCarRunOver) CBZ.cityCarRunOver(car, car.v);
      });
    }
    if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car);      // (the painted driver the lab's car comes with)
    const seat = function (id, side) { return { slot: id, side: side, row: 0, h: 0.5, blob: null, ped: null, react: 0 }; };
    car.occ = { hx: 1, hz: 1, seats: [seat("driver", 1)].concat(W.pass ? [seat("shotgun", -1)] : []), rigs: 0 };
    W.man.hp = +P.hp || 100;
    W.seated = [CBZ.carOccupancySeat(car, "driver", W.man), W.pass ? CBZ.carOccupancySeat(car, "shotgun", W.pass) : null];
    W.event("seated", JSON.stringify(W.seated));
    const c = CBZ.camera; if (c) { c.position.set(6.4, 1.9, 6.8); c.lookAt(0, 0.6, 3.6); }
    // where the middle of him is (up: how far under his head it is while he sits), and a lens on it
    const at = new THREE.Vector3();
    W.at0 = function (a, up) {
      const q = CBZ.ragdollPoints && CBZ.ragdollPoints(a);
      if (q) return at.set((q[3] + q[6] + q[9] + q[12]) / 4, (q[4] + q[7] + q[10] + q[13]) / 4, (q[5] + q[8] + q[11] + q[14]) / 4);
      if (up) { (a.char.parts && a.char.parts.head || a.group).getWorldPosition(at); at.y -= up; return at; }
      return at.set(a.pos.x, a.pos.y + 0.95, a.pos.z);
    };
    W.look = function (cam, p, x, y, z, rise) { cam.fov = 33; cam.position.set(p.x + x, Math.max(0.5, p.y * 0.5 + y), p.z + z); cam.lookAt(p.x, p.y * 0.7 + rise, p.z); };
  },
  script: function (W, P) { return [[0.1, function () { const c = W.car; c.vx = 0; c.vz = +P.speed; c.v = +P.speed; c._runaway = true; c.wreckT = 9; }, "let go"]]; },
  frame: function (W) { return [W.car.group]; },
  probe: function (W) {
    const a = W.walker || W.man, g = a.group.position, c = W.car;
    return { ok: true, summary: "car at " + c.pos.z.toFixed(2) + " going " + Math.hypot(c.vx || 0, c.vz || 0).toFixed(1) + ", " + JSON.stringify(W.seated) + (W.walker ? ", walker " : ", driver ") + (a.dead ? "dead" : "alive") + " " + (a.inCar ? "in the car" : a._ragSlot != null ? "solver" : "out") + " at " + [g.x, g.y, g.z].map(function (v) { return v.toFixed(2); }).join(",") + ", hp " + Math.round(a.hp) };
  },
});
