/* ============================================================
   city/stuntjumps.js — deterministic world stunt ramps.

   A ramp is a real slope: its drawn top face is a sloped platform (feet and
   the driven car climb it), and where it stands higher than a step its slab
   is solid to people from the sides and from under its high end. The car
   leaves the lip on its own wheels; crossing the lip hands its height to the
   vehicle's one flight integrator (vehicles.js) with the launch below, so it
   flies one arc from the lip. Same jump for stock, boosted and weaponised cars.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, g = CBZ.game;
  const ramps = [];
  CBZ.cityStuntJumps = ramps;
  let builtRoot = null;
  const rampPlats = [], rampCols = [];
  const G_CAR = 19.2;            // vehicles.js's drive-step gravity

  function hash(i) {
    let x = (i + 1) * 0x45d9f3b;
    x = ((x >>> 16) ^ x) * 0x45d9f3b;
    x = ((x >>> 16) ^ x) * 0x45d9f3b;
    return ((x >>> 16) ^ x) >>> 0;
  }
  const RUN = 60, LAND = 85, _near = [];
  function verge(road, h, sign, len, width, roads) {
    const V = !!road.vertical, half = (road.w || 12) / 2 + (road.route || road.district !== "highway" ? 0 : 3), lat = half + (road.route ? 2.6 : 1.2) + width / 2;     // (a causeway's record is its lanes: three metres of shoulder more)
    const room = road.len / 2 - RUN - LAND / 2; if (room < 0) return null;
    const N = Math.max(1, Math.min(14, Math.floor(room / 45)));
    for (let k = 0; k < N * 2; k++) {
      const s = ((h >>> 18) + k) & 1 ? 1 : -1, a = ((((h >>> 9) % 97) / 97 + (k >> 1) / N) % 1 * 2 - 1) * room;
      // (along the traffic on its own side: whoever swings back onto the road goes the way it goes)
      const d = CBZ.roadLaneSideAxis ? (CBZ.roadLaneSideAxis(V, 1) === s ? 1 : -1) : sign;
      const fx = V ? 0 : d, fz = V ? d : 0, x = V ? road.x + s * lat : road.x + a, z = V ? road.z + a : road.z + s * lat;
      if (clear(x, z, fx, fz, len, width, road, roads)) return { x: x, z: z, fx: fx, fz: fz };
    }
    return null;
  }
  function clear(x, z, fx, fz, len, width, own, roads) {
    const hw = width / 2 + 0.6, sx = -fz, sz = fx, A = CBZ.city && CBZ.city.arena, T = A && A.mapTerrain, g0 = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
    const a0 = -RUN - len / 2, a1 = LAND + len / 2, X0 = Math.min(x + fx * a0, x + fx * a1) - Math.abs(sx) * hw, X1 = Math.max(x + fx * a0, x + fx * a1) + Math.abs(sx) * hw, Z0 = Math.min(z + fz * a0, z + fz * a1) - Math.abs(sz) * hw, Z1 = Math.max(z + fz * a0, z + fz * a1) + Math.abs(sz) * hw;
    for (const o of roads || []) {                       // no other road, and no lane of its own
      if (!o || !isFinite(o.x) || !(o.len > 0)) continue; const w = (o.w || 14) / 2 + (o === own ? 0 : 3), l = o.len / 2;
      const ox0 = o.x - (o.vertical ? w : l), ox1 = o.x + (o.vertical ? w : l), oz0 = o.z - (o.vertical ? l : w), oz1 = o.z + (o.vertical ? l : w);
      if (X0 < ox1 && X1 > ox0 && Z0 < oz1 && Z1 > oz0) return false;
    }
    for (const c of CBZ.highwayNetCorridors ? CBZ.highwayNetCorridors() : []) {      // nor a ramp or a bend of the net, which have no record
      const q = c.half - 0.6; if (X1 < c.minX - q || X0 > c.maxX + q || Z1 < c.minZ - q || Z0 > c.maxZ + q) continue;
      const dx = c.x1 - c.x0, dz = c.z1 - c.z0, L2 = dx * dx + dz * dz || 1;
      for (let a = a0; a <= a1; a += 6) for (const b of [-hw, hw]) { const px = x + fx * a + sx * b, pz = z + fz * a + sz * b, t = Math.max(0, Math.min(1, ((px - c.x0) * dx + (pz - c.z0) * dz) / L2)); if (Math.hypot(c.x0 + dx * t - px, c.z0 + dz * t - pz) < q) return false; }
    }
    for (let a = a0; a <= a1; a += 6) {
      const px = x + fx * a, pz = z + fz * a;
      if (T && typeof T.shoreAt === "function" && !(+T.shoreAt(px, pz) > 6)) return false;                       // on land all the way
      if (CBZ.roadPointOpen && !CBZ.roadPointOpen(px, pz)) return false;
      if (CBZ.floorAt) for (const b of [-hw, 0, hw]) if (Math.abs(CBZ.floorAt(px + sx * b, pz + sz * b) - g0) > 0.5) return false;
      if (CBZ.roadDeckUnder && CBZ.roadDeckUnder(px, pz, 20, 1) > 1) return false;                              // nor under a bridge
      const L = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(px, pz, 6, _near) : CBZ.colliders || [];
      for (let i = 0; i < L.length; i++) { const c = L[i]; if (X0 < c.maxX && X1 > c.minX && Z0 < c.maxZ && Z1 > c.minZ && !(c.y0 > 4) && !(c.y1 < g0 + 0.3)) return false; }
    }
    return true;
  }
  function makeRamp(root, road, index, roads) {
    const h = hash(index), sign = (h & 1) ? 1 : -1;
    const len = 9.5 + ((h >>> 4) % 30) / 10;
    const width = Math.max(4.2, Math.min(6.4, ((road.w || 14) / Math.max(1, (road.lanesPerDir || 1) * 2)) * 0.92));
    /* ON THE VERGE, NOT IN THE LANES. They stood across the lanes people drive to work in, on five freeways and the road
       to the fort: traffic went through them and the player over them, asked or not. One beside the road is there for
       whoever wants it: swing out on the grass, sixty metres of run-up, the lip, and room to come down. So the place is
       looked for, along both sides, until there is one with nothing standing in the way of it. */
    const spot = verge(road, h, sign, len, width, roads); if (!spot) { refused++; return null; }
    const x = spot.x, z = spot.z, fx = spot.fx, fz = spot.fz, heading = Math.atan2(fx, fz);
    // NOT ON GROUND SOMEBODY HAS CLOSED. The owner found a stunt ramp sitting
    // on the airport apron beside a parked airliner. The guard above only ever
    // tested `district === "airport"` — a STRING — and city/airside.js publishes
    // the apron service lanes as `district: "industrial"`, so they sailed
    // straight through it. Matching on a district name was always going to
    // break the first time somebody added a road; the keep-out list is the
    // actual answer and roadrules.js now exposes it. Tested at the ramp's REAL
    // position, not the road's centre, because a long road can start outside a
    // zone and end well inside it.
    if (CBZ.roadPointOpen && !CBZ.roadPointOpen(x, z)) { refused++; return null; }
    // Never place a stunt ramp inside a kerbed urban street grid (Downtown/towns)
    // or across any perpendicular cross-street intersection where it blocks stop
    // bars/crosswalks and launches straight into traffic poles or corner walls.
    const SK = CBZ.streetKit;
    if (SK && SK.regionAt && SK.surfaces && SK.surfaces.length && SK.regionAt(x, z) === 0) { refused++; return null; }
    if (Array.isArray(roads)) {
      for (let q = 0; q < roads.length; q++) {
        const o = roads[q];
        if (!o || o === road || !!o.vertical === !!road.vertical) continue;
        const alongO = o.vertical ? Math.abs(z - o.z) : Math.abs(x - o.x);
        if (alongO > (o.len || 0) / 2 + 12) continue;
        const distO = o.vertical ? Math.abs(x - o.x) : Math.abs(z - o.z);
        if (distO < (o.w || 14) / 2 + len / 2 + 12) { refused++; return null; }
      }
    }
    const angle = THREE.MathUtils.degToRad(11.5 + ((h >>> 22) % 4));
    const mat = new THREE.MeshLambertMaterial({ color: (h & 2) ? 0x72523a : 0x626a70, roughness: 0.95 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.32, len), mat);
    deck.rotation.order = "YXZ"; deck.rotation.y = heading; deck.rotation.x = -angle;
    const rise = Math.sin(angle) * len;
    const posY = Math.max(0.20, rise * 0.5 - 0.04);
    deck.position.set(x, posY, z);
    deck.castShadow = true; deck.receiveShadow = true; deck.name = "stunt-ramp";
    root.add(deck);
    // Dark underside/supports make it a constructed ramp rather than a road
    // plane accidentally clipping upward.
    const supportMat = new THREE.MeshLambertMaterial({ color: 0x282b2d });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, Math.max(0.5, rise * 0.62), 0.18), supportMat);
      const backX = x + fx * len * 0.38 + (road.vertical ? side * width * 0.38 : 0);
      const backZ = z + fz * len * 0.38 + (!road.vertical ? side * width * 0.38 : 0);
      post.position.set(backX, Math.max(0.25, rise * 0.31), backZ);
      post.name = "stunt-ramp-post";
      root.add(post);
      const ph = Math.max(0.5, rise * 0.62), py = Math.max(0.25, rise * 0.31);
      rampCols.push({ minX: backX - 0.09, maxX: backX + 0.09, minZ: backZ - 0.09, maxZ: backZ + 0.09,
        y0: py - ph / 2, y1: py + ph / 2, pushProp: true, noCam: true, noBreach: true });
    }
    // THE TOP FACE, from the box: u runs along f from the deck's centre; the
    // top runs from yLo at uLo up to yHi at the lip uHi, the underside
    // 0.32 m of slab below it.
    const ca = Math.cos(angle), sa = Math.sin(angle), ta = sa / ca;
    const uLo = -0.16 * sa - len / 2 * ca, uHi = -0.16 * sa + len / 2 * ca;
    const yLo = posY + 0.16 * ca - len / 2 * sa, yHi = posY + 0.16 * ca + len / 2 * sa;
    const topAt = function (u) { return yLo + (u - uLo) * ta; };
    const botAt = function (u) { return posY - 0.16 * ca + (u - 0.16 * sa) * ta; };
    const base = CBZ.groundAt ? CBZ.groundAt(x, z, 0) : 0;     // the road under it
    const sx = -fz, sz = fx, hw = width / 2, hl = len / 2 * ca;
    {
      const cx = x - fx * 0.16 * sa, cz = z - fz * 0.16 * sa;
      const ex = Math.abs(fx) * hl + Math.abs(sx) * hw, ez = Math.abs(fz) * hl + Math.abs(sz) * hw;
      rampPlats.push({ minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, top: yHi,
        obb: { cx: cx, cz: cz, ux: fx, uz: fz, hl: hl, hw: hw },
        ramp: { dir: true, ox: x + fx * uLo, oz: z + fz * uLo, dx: fx, dz: fz, len: len * ca, y0: yLo, y1: yHi } });
    }
    // THE SLAB, solid where its top is past a step (0.42): 1 m slices, each
    // banded from its lowest underside to its highest top. A walker on the
    // deck clears them (1 m of this slope rises 0.26, under his 0.42 step
    // line); one on the road meets the side, or the underside under the high
    // end once it is below his head.
    // pushProp is the tag vehicles.js reads as "never a wall to a car": a
    // car's wall band reaches 0.9 m under its wheels, so riding this deck it
    // would hit the slab it is on (the car rides the platform above).
    const uStep = uLo + Math.max(0, base + 0.42 - yLo) / ta;
    const n = Math.max(1, Math.ceil((uHi - uStep) / 1.0));
    for (let k = 0; k < n; k++) {
      const ua = uStep + (uHi - uStep) * k / n, ub = uStep + (uHi - uStep) * (k + 1) / n;
      const ax = x + fx * ua, az = z + fz * ua, bx = x + fx * ub, bz = z + fz * ub;
      rampCols.push({
        minX: Math.min(ax, bx) - Math.abs(sx) * hw, maxX: Math.max(ax, bx) + Math.abs(sx) * hw,
        minZ: Math.min(az, bz) - Math.abs(sz) * hw, maxZ: Math.max(az, bz) + Math.abs(sz) * hw,
        y0: Math.max(base, botAt(ua)), y1: topAt(ub), pushProp: true, noCam: true, noBreach: true });
    }
    // x,z is the LIP, where a car leaves it (the launch line); cx,cz the centre
    const rec = { x: x + fx * uHi, z: z + fz * uHi, cx: x, cz: z, fx, fz, width, len, rise,
      base: base, yLip: yHi, id: index, deck };
    ramps.push(rec);
    return rec;                 // build() counts only ramps that were actually placed
  }

  let refused = 0;   // ramps rejected for landing on closed ground (audit)
  function build() {
    const city = CBZ.city, arena = city && city.arena;
    const root = arena && arena.root;
    if (!root || root === builtRoot) return;
    builtRoot = root; ramps.length = 0;
    if (rampPlats.length && CBZ.platformRemoveMany) CBZ.platformRemoveMany(rampPlats);
    if (rampCols.length && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(rampCols);
    rampPlats.length = 0; rampCols.length = 0;
    const roads = city.roads || arena.roads || [];
    let made = 0;
    for (let i = 0; i < roads.length && made < 18; i++) {
      const r = roads[i];
      if (!r || r.len < 72 || r.district === "bridge" || r.district === "airport") continue;
      if (r.elevated) continue;            // a flyover deck (city/metro.js) is no place for a kicker
      // ...nor a kerbed street grid (a town's, city/towngen.js `kit`): a
      // town street's middle third is its main junction and its square, and
      // Pinecrest had a kicker standing across the crossroads by the green
      if (r.kit || r.litByTown) continue;
      // ...and never on a segment the traffic-access law has CLOSED (the
      // airfield, the military perimeter, a bunker shell, or a lane a builder
      // reserved for its own service vehicles). A ramp you cannot legally
      // drive to is scenery at best and, on a live apron, nonsense.
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const h = hash(i + 73);
      if ((h % 5) !== 0 && made < 8) continue;
      if (makeRamp(root, r, i + 1, roads)) made++;
    }
    if (CBZ.platformAddMany) CBZ.platformAddMany(rampPlats);
    else { CBZ.platforms = CBZ.platforms || []; for (const p of rampPlats) CBZ.platforms.push(p); }
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(rampCols);
    else if (CBZ.colliders) { for (const c of rampCols) CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  }

  CBZ.cityStuntRampHit = function (car, x0, z0, x1, z1, speed) {
    if (!car || speed < 7.5 || !ramps.length) return null;
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      if (car._lastStuntRamp === r.id && (car._lastStuntRampT || 0) > 0) continue;
      const oldLong = (x0 - r.x) * r.fx + (z0 - r.z) * r.fz;
      const newLong = (x1 - r.x) * r.fx + (z1 - r.z) * r.fz;
      if (oldLong > 0 || newLong < 0) continue;
      const sideX = -r.fz, sideZ = r.fx;
      const lateral = (x1 - r.x) * sideX + (z1 - r.z) * sideZ;
      if (Math.abs(lateral) > r.width * 0.52) continue;
      const vx = car.vx || Math.sin(car.heading || 0) * speed;
      const vz = car.vz || Math.cos(car.heading || 0) * speed;
      if ((vx * r.fx + vz * r.fz) / Math.max(0.1, Math.hypot(vx, vz)) < 0.55) continue;
      // up on the deck at the lip, not driving through it at road level
      const h = Number.isFinite(car._terrY) ? car._terrY : r.yLip;
      const climb = Math.max(0, h - r.base);
      if (climb < 0.5 * (r.yLip - r.base)) continue;
      car._lastStuntRamp = r.id; car._lastStuntRampT = 1.8;
      // one arc: the height the wheels climbed becomes the flight's, and the
      // ground under the car is the road again (else the deck's own climb rate
      // and this launch would both fly, each with its own gravity)
      car._terrY = r.base; car._terrVy = 0; car._airY = Math.max(0.12, climb);
      // the kick used to start mid-ramp at road level and peak at vy0^2/2g;
      // from the lip it keeps that peak: vy^2 = vy0^2 - 2g*climb
      const vy0 = Math.max(6.8, Math.min(15, 4.8 + speed * 0.30 + r.rise * 0.45));
      return { vy: Math.max(6.8, Math.sqrt(Math.max(0, vy0 * vy0 - 2 * G_CAR * climb))), ramp: r };
    }
    return null;
  };

  if (CBZ.atStart) CBZ.atStart(build);                      // (config.js: while he reads the menu)
  if (CBZ.onUpdate) CBZ.onUpdate(9.75, function (dt) {
    if (!g || g.mode !== "city") return;
    build();
    const car = CBZ.player && CBZ.player._vehicle;
    if (car && car._lastStuntRampT > 0) car._lastStuntRampT = Math.max(0, car._lastStuntRampT - dt);
  });
  // Ratchet: `refusedAirside` is the count of ramps that tried to land on
  // ground somebody had closed. It is evidence, not a failure — a nonzero
  // number means the guard is doing its job. `ramps` going to zero would mean
  // the guard is too aggressive and every jump in the game vanished.
  CBZ.cityStuntAudit = function () {
    return { ramps: ramps.length, refusedAirside: refused };
  };
})();
