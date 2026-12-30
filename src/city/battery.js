/* ============================================================
   city/battery.js — THE BATTERY BEHIND FORT BRANDT'S EARTH WALLS.

   Two missile launchers and two rocket launchers stood in four pits, alone, in a
   gravel field. Somebody lives there now. Between the pits (all in metres from the
   middle of the base, off the plan: world/basekit.js "revet0".."revet3"):

     nets            over the front of every pit, down onto its walls
     x 108           two tents, four cots each; a drum with a fire in it before them
     x 140           a canvas roof, two tables, the field kitchen, the water trailer
     x 172           what the launchers fire, stacked in a bay of sandbags
     behind          the generator, the cables, two latrines
     east            fuel in drums, the box with the radio in it
     both ends       a ring of sandbags with a man in it, and the board that says so

   EIGHT MEN, two to a truck, and their own day (the hours are the base's clock; how one
   walks, eats and lies down is city/baseday.js's):
     06 eat   07 work on the trucks   09 wash them   10:30 drill   12 eat   13 work
     15 carry ammunition   16:30 drill   18 eat   19 round the fire   22 asleep
   and every six hours two others stand the watch. In a drill they stand before their
   truck, and on the word they run to it. At stand-to they do the same with nobody
   laughing, and they fight as any soldier here does (city/fortresponse.js).

   WHAT CAN BURN  the ammunition, the fuel, the generator (CBZ.fuelTanks, like the big
   tanks). The ammunition goes off for a third of a minute. Without the generator there
   is no hum. Brought back after three days, when nobody looks; kept in the save.

   WHAT IS HEARD  the generator; the pump and the knock of a launcher that moves, near
   by; the crane; a wrench. The voices are systems/heavyvoice.js's.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const T = function () { return window.THREE; }, HZ = [[0, "sleep"], [6, "eat"], [7, "fix"], [9, "wash"], [10.5, "drill"], [12, "eat"], [13, "fix2"], [15, "carry"], [16.5, "drill"], [18, "eat"], [19, "free"], [22, "sleep"]];
  const MEN = 8, MOUTH = -156, LANE = -154.6, CYCLE = 44, LINE = 16, DAYS = 3;
  const TENTS = [104.1, 111.7], TZ = -168.4, MESS = { x: 140, z: -166.6 }, AMMO = { x: 172, z: -167.4 }, GEN = { x: 118, z: -182 }, FUEL = { x: 213, z: -170 }, BOX = { x: 205, z: -181.5 }, NEST = [{ x: 72.4, z: -153.6, yaw: -Math.PI / 2 }, { x: 210, z: -152, yaw: Math.PI / 2 }], FIRE = { x: 107.9, z: -160.4 }, PALLET = { x: 178.1, z: -155.6 };
  const GUNS = [[75.2, -173, 1.1], [40, -175, 0.9], [221.4, -159.5, 2.3], [219, -124, -2.4]];      // (two west, two east; the pair of truck k runs to gun k)
  const pits = function (P) { return P._pits || (P._pits = P.build.filter(function (b) { return b.kind === "revetment"; })); };

  // ---- the day, plain numbers -------------------------------------------------------------------------------
  // the two on watch: another pair every six hours
  function onWatch(h, i) { return (i >> 1) === Math.floor(h / 6) % 4; }
  function hourPhase(h) { let p = HZ[0][1]; for (let i = 0; i < HZ.length; i++) if (h >= HZ[i][0]) p = HZ[i][1]; return p; }
  function phaseOf(h, now, i, alarm, guns) { if (guns) return "guns"; if (alarm) return "alarm"; if (onWatch(h, i)) return "watch"; const p = hourPhase(h); return p === "drill" ? (now % CYCLE < LINE ? "line" : "posts") : p; }
  // beside his truck: the driver by the cab on its left, the other further back on its right (a missile launcher's feet stand out: clear of them)
  function atTruck(P, i, flip) {
    const k = i >> 1, b = pits(P)[k % pits(P).length], s = ((i & 1) === 0) !== !!flip ? 1 : -1, big = k < 2; return { x: b.x + s * 2.0, z: b.z + ((i & 1) === 0 ? (big ? 6 : 1.8) : (big ? 2.6 : -3.6)), side: s, k: k };
  }
  // at her nose, bonnet or lamps before him: whoever comes along the front of the pits sees somebody at work
  function atNose(P, i) { const k = i >> 1, b = pits(P)[k % pits(P).length]; return { x: b.x + (k & 1 ? 0.55 : -0.55), z: b.z + (k < 2 ? 8.0 : 3.35), yaw: Math.PI }; }
  function place(P, phase, u, there) {
    const i = u.battery, L = pits(P); if (!L.length) return null; const q = atTruck(P, i, phase === "fix2" || phase === "wash"), here = !there || there(q.k);
    if (phase === "guns") { const s = CBZ.flak && CBZ.flak.seat("fort-brandt", i >> 1, i & 1); if (s) return { x: s.x, z: s.z, yaw: s.yaw, act: i & 1 ? "fix" : "guard", run: true }; phase = "alarm"; }
    if (phase === "watch") { const n = NEST[i & 1]; return { x: n.x, z: n.z, yaw: n.yaw, act: "guard" }; }
    if (phase === "eat") return { x: MESS.x - 3 + (i % 4) * 2, z: MESS.z + 5.4 + (i >> 2) * 0.9, yaw: Math.PI, act: "eat", hall: "battery" };
    if (phase === "sleep") { const t = i >> 2; return { x: TENTS[t] + ((i & 1) - 0.5) * 0.7, z: TZ + 5 + (i % 4 >> 1) * 0.8, yaw: Math.PI, act: "sleep", house: "battery" }; }
    if (phase === "carry") return { x: AMMO.x - 2.1 + (i % 4) * 1.4, z: AMMO.z + 5.6 + (i >> 2) * 0.7, yaw: Math.PI, act: "carry", to: { x: PALLET.x - 1.0, z: PALLET.z + 0.9 - (i % 4) * 0.6 } };
    if (phase === "line") return { x: L[q.k].x + (i & 1 ? -0.9 : 0.9), z: -152.6, yaw: Math.PI, act: "guard" };
    if ((phase === "posts" || phase === "alarm") && here) return { x: q.x, z: q.z, yaw: q.side * Math.PI / 2, act: "guard", run: true };
    if (phase === "alarm") return { x: L[q.k].x + (i & 1 ? -4 : 4), z: LANE, yaw: 0, act: "guard", run: true };
    if ((phase === "fix" || phase === "fix2" || phase === "wash") && here && (i & 1) === (phase === "fix" ? 0 : 1)) { const n = atNose(P, i); return { x: n.x, z: n.z, yaw: n.yaw, act: phase === "wash" ? "wash" : "fix" }; }
    if ((phase === "fix" || phase === "fix2" || phase === "wash") && here) return { x: q.x, z: q.z, yaw: -q.side * Math.PI / 2, act: phase === "wash" ? "wash" : "fix" };
    const a = i * Math.PI / 4 + 0.3; return { x: FIRE.x + Math.sin(a) * 1.55, z: FIRE.z + Math.cos(a) * 1.55, yaw: a + Math.PI, act: "talk" };      // (his truck is gone, or the day's work is done)
  }
  /* ROUND THE WALLS. The pits open to the south and so do the places between them: from one to another it is out,
     along the front, and in. The next point on the way from (x, z) to (tx, tz). */
  function bay(P, x) { let n = 0; pits(P).forEach(function (b) { if (x > b.x - b.w / 2) n++; if (x > b.x + b.w / 2) n++; }); return n; }
  function way(P, x, z, tx, tz) {
    // (into a gun's ring and out of it by its gap)
    for (let i = 0; i < GUNS.length; i++) { const g = GUNS[i], a = Math.hypot(x - g[0], z - g[1]), b = Math.hypot(tx - g[0], tz - g[1]), gx = g[0] + Math.cos(g[2]) * 3.7, gz = g[1] + Math.sin(g[2]) * 3.7, d = Math.hypot(x - gx, z - gz); if (a < 3.4 && b > 2.6 && d > 0.5) return { x: gx, z: gz }; if (b < 2.6 && a >= 3.4 && d > 0.5) { tx = gx; tz = gz; if (z < MOUTH && x < 60 === tx < 60 && (x < 83 && tx < 83 || a < 9)) return { x: tx, z: tz }; } }
    // (not through the fire: a step to the side of it)
    { const ax = tx - x, az = tz - z, l2 = ax * ax + az * az, u = l2 > 0.01 ? ((FIRE.x - x) * ax + (FIRE.z - z) * az) / l2 : -1, l = Math.sqrt(l2) || 1, off = ((FIRE.x - x) * az - (FIRE.z - z) * ax) / l; if (u > 0 && u < 1 && Math.abs(off) < 0.8 && Math.hypot(FIRE.x - x, FIRE.z - z) < 3) { const s = off > 0 ? -1 : 1; return { x: FIRE.x + az / l * s * 1.25, z: FIRE.z - ax / l * s * 1.25 }; } }
    const west = pits(P)[0].x - 9, east = pits(P)[pits(P).length - 1].x + 9, open = function (a) { return a < west || a > east; };
    const deep = z < MOUTH && !open(x), goal = tz < MOUTH && !open(tx); if (deep && goal && bay(P, x) === bay(P, tx)) return { x: tx, z: tz };
    if (deep) return { x: x, z: LANE }; if (goal && Math.abs(tx - x) > 1.3) return { x: tx, z: LANE }; return { x: tx, z: tz };
  }
  const rules = { phaseOf: phaseOf, hourPhase: hourPhase, onWatch: onWatch, place: place, way: way, atTruck: atTruck, MEN: MEN };

  // ---- what stands there -----------------------------------------------------------------------------------
  const S = { base: null, host: null, parts: {}, t: 0, near: 1e9, trucks: [], pops: null, day: -1, job: -1 };
  let c = null; const COL = { canvas: 0x6d6a4a, canvasD: 0x57553b, wood: 0x8a6c45, woodD: 0x6b5236, steel: 0x5a6068, dark: 0x25282a, olive: 0x4a5238, oliveD: 0x3a4230, sand: 0xa79468, blanket: 0x59604a, white: 0xd9d6c8, red: 0x9a2f25, yellow: 0xc79a1a, water: 0x6f7f86 };
  const k = function (n) { return CBZ.cmat(COL[n] || n); };
  const cyl = function (r0, r1, h, n) { return new (T().CylinderGeometry)(r0, r1, h, n || 12); };
  /* PARTS INTO ONE BUFFER AS THEY COME (the kit's Batch makes a geometry a box and copies it three times: thirty
     milliseconds a tent on a phone). Colours in the corners, the kit's own material. */
  const CUBE = []; [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(function (a) { [1, -1].forEach(function (s) { const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; if (s < 0) q.reverse(); q.forEach(function (e) { const v = [0, 0, 0, 0, 0, 0]; v[a[0]] = s * 0.5; v[a[1]] = e[0] * 0.5; v[a[2]] = e[1] * 0.5; v[3 + a[0]] = s; CUBE.push(v); }); }); });
  function Fuse() { this.n = 0; this.P = new Float32Array(36000); this.N = new Float32Array(36000); this.K = new Float32Array(36000); this.m = new (T().Matrix4)(); this.q = new (T().Quaternion)(); this.e = new (T().Euler)(); this.v = new (T().Vector3)(); this.o = new (T().Vector3)(1, 1, 1); this.R = []; }      // (R: its pieces, for apart)
  Fuse.prototype.room = function (c) { const w = (this.n + c) * 3; if (w <= this.P.length) return; ["P", "N", "K"].forEach(function (a) { const b = new Float32Array(Math.max(w, this[a].length * 2)); b.set(this[a]); this[a] = b; }, this); };
  Fuse.prototype.put = function (x, y, z, nx, ny, nz, c) { const o = this.n++ * 3, e = this.m.elements; this.P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; this.P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; this.P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; this.N[o] = e[0] * nx + e[4] * ny + e[8] * nz; this.N[o + 1] = e[1] * nx + e[5] * ny + e[9] * nz; this.N[o + 2] = e[2] * nx + e[6] * ny + e[10] * nz; this.K[o] = c.r; this.K[o + 1] = c.g; this.K[o + 2] = c.b; };
  Fuse.prototype.at = function (x, y, z, ry, rx, rz) { this.m.compose(this.v.set(x || 0, y || 0, z || 0), this.q.setFromEuler(this.e.set(rx || 0, ry || 0, rz || 0, "YXZ")), this.o); };
  Fuse.prototype.box = function (mat, x, y, z, w, h, d, ry, rx, rz) { this.room(36); this.at(x, y, z, ry, rx, rz); for (let i = 0; i < 36; i++) { const c = CUBE[i]; this.put(c[0] * w, c[1] * h, c[2] * d, c[3], c[4], c[5], mat.color); } this.R.push(this.n - 36, this.n, mat.color.getHex()); return this; };
  Fuse.prototype.add = function (g, mat, x, y, z, ry, rx, rz) { const p = g.attributes.position.array, r = g.attributes.normal.array, ix = g.index ? g.index.array : null, n = ix ? ix.length : p.length / 3; this.room(n); this.at(x, y, z, ry, rx, rz); for (let i = 0; i < n; i++) { const a = (ix ? ix[i] : i) * 3; this.put(p[a], p[a + 1], p[a + 2], r[a], r[a + 1], r[a + 2], mat.color); } this.R.push(this.n - n, this.n, mat.color.getHex()); g.dispose(); return this; };
  Fuse.prototype.fuse = function (parent, name) { if (CBZ.facadeOpenings) { const L = []; for (let i = 0; i < this.R.length; i += 3) L.push(this.P, this.N, this.R[i], this.R[i + 1], this.R[i + 2]); CBZ.facadeOpenings.apart(L); } const g = new (T().BufferGeometry)(), w = this.n * 3; g.setAttribute("position", new (T().BufferAttribute)(this.P.slice(0, w), 3)); g.setAttribute("normal", new (T().BufferAttribute)(this.N.slice(0, w), 3)); g.setAttribute("color", new (T().BufferAttribute)(this.K.slice(0, w), 3)); let a = 1e9, b = 1e9, d = 1e9, u = -1e9, v = -1e9, q = -1e9; for (let i = 0, p = this.P; i < w; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < a) a = x; if (x > u) u = x; if (y < b) b = y; if (y > v) v = y; if (z < d) d = z; if (z > q) q = z; } g.boundingBox = new (T().Box3)(new (T().Vector3)(a, b, d), new (T().Vector3)(u, v, q)); g.boundingSphere = g.boundingBox.getBoundingSphere(new (T().Sphere)()); const m = new (T().Mesh)(g, CBZ.baseKit.fusedMat()); m.name = name; m.castShadow = m.receiveShadow = true; m.userData.dynamic = true; parent.add(m); return m; };
  // a rod from a to b
  function rod(B, m, a, b, r) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z); B.box(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, r, l, Math.atan2(x, z), -Math.asin(y / l)); }
  // a sheet of cloth in a plane of its own: the outline [[x, y]...] standing in x/y, five centimetres thick, seen from both sides
  function sheet(B, m, pts, x, y, z, ry) { const s = new (T().Shape)(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); const g = new (T().ExtrudeGeometry)(s, { depth: 0.04, bevelEnabled: false }); g.translate(0, 0, -0.02); B.add(g, m, x, y, z, ry || 0); }
  function tent(B, x, z, n, host) {
    const W = 2.8, D = 4, E = 1.55, R = 2.85, cv = k("canvas"), cd = k("canvasD"), wd = k("wood"), a = Math.atan2(R - E, W), l = Math.hypot(W + 0.25, (R - E) * (W + 0.25) / W);
    [-1, 1].forEach(function (s) {
      B.box(cv, x + s * W, E / 2, z, 0.04, E, 2 * D); B.box(cd, x + s * (W + 0.03), 0.16, z, 0.05, 0.32, 2 * D);                                                        // the wall, its mud flap
      B.box(cv, x + s * (W + 0.25) / 2, R - (R - E) * (W + 0.25) / W / 2, z, l, 0.045, 2 * D + 0.4, 0, 0, -s * a);
      [-3.6, -1.2, 1.2, 3.6].forEach(function (q) { rod(B, wd, [x + s * W, E, z + q], [x + s * (W + 1.0), 0.02, z + q], 0.022); B.box(cd, x + s * (W + 0.025), E * 0.55, z + q, 0.03, E, 0.09); });
      // the front: two leaves, one of them tied back
      sheet(B, cv, [[0.75, 0], [W, 0], [W, E], [0.75, E + (R - E) * (W - 0.75) / W]].map(function (p) { return [p[0] * s, p[1]]; }), x, 0, z + D); B.box(cd, x + s * 0.86, 1.1, z + D + 0.07, 0.17, 1.9, 0.12, s * 0.2);
    });
    sheet(B, cv, [[-W, 0], [W, 0], [W, E], [0, R], [-W, E]], x, 0, z - D); sheet(B, cv, [[-0.75, 2.12], [0.75, 2.12], [0.75, E + (R - E) * (W - 0.75) / W], [0, R], [-0.75, E + (R - E) * (W - 0.75) / W]], x, 0, z + D);
    B.box(wd, x, R / 2, z - 2.6, 0.08, R, 0.08); B.box(wd, x, R / 2, z + 2.6, 0.08, R, 0.08); B.box(wd, x, R - 0.05, z, 0.07, 0.09, 2 * D); B.box(k("woodD"), x, 0.03, z, 2 * W - 0.1, 0.06, 2 * D - 0.1);
    const beds = [];                                 // four cots, heads to the wall behind and in front; a chest at the foot, a bag on it
    [[-1, -2.55], [1, -2.55], [-1, 0.55], [1, 0.55]].forEach(function (q, i) {
      const bx = x + q[0] * 2.05, bz = z + q[1]; B.box(cd, bx, 0.45, bz, 0.72, 0.05, 1.95); B.box(k("blanket"), bx, 0.49, bz + 0.2, 0.74, 0.05, 1.35); B.box(k("white"), bx, 0.52, bz - 0.74, 0.5, 0.09, 0.3);
      [-0.85, 0, 0.85].forEach(function (d) { [-1, 1].forEach(function (s) { B.box(wd, bx, 0.24, bz + d, 0.78, 0.035, 0.035, 0, 0, s * 0.6); }); }); [-1, 1].forEach(function (s) { B.box(wd, bx + s * 0.35, 0.45, bz, 0.04, 0.04, 1.98); });
      B.box(k("olive"), bx, 0.24, bz + 1.28, 0.72, 0.36, 0.4); B.box(k("oliveD"), bx, 0.44, bz + 1.28, 0.74, 0.04, 0.42); if (i & 1) B.add(cyl(0.17, 0.17, 0.6, 9), k("canvasD"), bx, 0.62, bz + 1.28, 0, 0, Math.PI / 2); B.box(k("dark"), bx - q[0] * 0.55, 0.12, bz + 0.6, 0.11, 0.13, 0.28); B.box(k("dark"), bx - q[0] * 0.42, 0.12, bz + 0.62, 0.11, 0.13, 0.28);
      beds.push([bx, bz]);
    });
    B.add(cyl(0.22, 0.25, 0.6), k("dark"), x, 0.4, z - 3.3); B.add(cyl(0.05, 0.05, 2.9, 8), k("steel"), x + 0.0, 2.1, z - 3.3); B.box(wd, x, 0.38, z + 1.2, 0.6, 0.05, 0.6); B.box(wd, x, 0.2, z + 1.2, 0.08, 0.36, 0.08);
    const side = []; [-1, 1].forEach(function (s) { side.push(host.solid(x + s * W, z, 0.12, 2 * D, 0, 2.3, "tent")); host.solid(x + s * (W + 0.8) / 2, z + D, W - 0.8, 0.12, 0, 2.4, "tent"); }); host.solid(x, z - D, 2 * W, 0.12, 0, 2.5, "tent");
    // (the duckboards between the two sides are stood on)
    if (side[0] && side[1] && CBZ.platforms) CBZ.platforms.push({ minX: Math.min(side[0].minX, side[1].minX), maxX: Math.max(side[0].maxX, side[1].maxX), minZ: Math.min(side[0].minZ, side[1].minZ), maxZ: Math.max(side[0].maxZ, side[1].maxZ), top: (side[0].y0 || 0) + 0.06 });
    return beds;
  }
  function mess(B, host) {
    const x = MESS.x, z = MESS.z, wd = k("wood"), seats = []; [-1, 0, 1].forEach(function (a) { [-1, 1].forEach(function (b) { B.box(k("woodD"), x + a * 4.2, 1.35, z + b * 3, 0.09, 2.7, 0.09); rod(B, wd, [x + a * 4.2, 2.65, z + b * 3], [x + a * 4.6, 0.02, z + b * 4.3], 0.022); }); });
    // the roof hangs a little between its poles
    for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) { const f = function (a, b) { return 2.72 - 0.16 * Math.sin(Math.PI * ((a / 4) % 1)) - 0.22 * Math.sin(Math.PI * b / 6); }, y0 = f(i, j + 0.5), y1 = f(i + 0.999, j + 0.5), z0 = f(i + 0.5, j), z1 = f(i + 0.5, j + 0.999); B.box(k(j % 2 ? "canvas" : "canvasD"), x - 4.375 + 1.25 * i, (y0 + y1) / 2, z - 2.75 + 1.1 * j, 1.28, 0.035, 1.13, 0, -Math.atan2(z1 - z0, 1.1), Math.atan2(y1 - y0, 1.25)); }
    [-1, 1].forEach(function (s) {
      const tx = x + s * 2.0; B.box(wd, tx, 0.74, z + 0.6, 2.6, 0.05, 0.78); [-1, 1].forEach(function (e) { B.box(k("steel"), tx + e * 1.05, 0.37, z + 0.6, 0.06, 0.72, 0.66); B.box(wd, tx, 0.45, z + 0.6 + e * 0.68, 2.5, 0.045, 0.28); [-1, 1].forEach(function (o) { B.box(k("steel"), tx + o * 1.0, 0.22, z + 0.6 + e * 0.68, 0.05, 0.44, 0.24); }); [-0.6, 0.6].forEach(function (o) { seats.push([tx + o, z + 0.6 + e * 0.68, e > 0 ? Math.PI : 0]); }); });
      B.add(cyl(0.05, 0.05, 0.16, 8), k("red"), tx + 0.1, 0.85, z + 0.6); B.add(cyl(0.035, 0.035, 0.11, 8), k("white"), tx - 0.1, 0.82, z + 0.56); host.solid(tx, z + 0.6, 2.6, 0.78, 0, 0.77, "table");
    });
    // the kitchen on its trailer: four rings, pots, the vent; the water beside it
    const kx = x - 2.6, kz = z - 4.6; B.box(k("olive"), kx, 0.85, kz, 3.0, 0.7, 1.2); B.box(k("steel"), kx, 1.22, kz, 2.9, 0.05, 1.1); [-1.0, -0.35, 0.4].forEach(function (d, i) { B.add(cyl(0.24, 0.22, 0.34 + i * 0.05), k("steel"), kx + d, 1.42, kz); B.add(cyl(0.255, 0.255, 0.03), k("dark"), kx + d, 1.6 + i * 0.025, kz); }); B.box(k("white"), kx + 1.1, 1.3, kz, 0.5, 0.1, 0.7);
    [-1, 1].forEach(function (s) { B.add(cyl(0.34, 0.34, 0.2, 14), k("dark"), kx, 0.34, kz + s * 0.62, 0, Math.PI / 2); B.box(k("steel"), kx + s * 1.3, 0.25, kz + 0.45, 0.07, 0.5, 0.07); }); rod(B, k("steel"), [kx - 1.5, 0.6, kz], [kx - 2.5, 0.35, kz], 0.08); B.add(cyl(0.06, 0.06, 1.5, 8), k("steel"), kx + 1.4, 2.0, kz - 0.4); host.solid(kx, kz, 3.1, 1.4, 0, 1.6, "kitchen");
    const wx = x + 2.6; B.add(cyl(0.62, 0.62, 2.3, 16), k("olive"), wx, 1.15, kz, 0, 0, Math.PI / 2, 1, 1, 1); B.box(k("oliveD"), wx, 0.52, kz, 2.6, 0.12, 1.0); [-1, 1].forEach(function (s) { B.add(cyl(0.38, 0.38, 0.22, 14), k("dark"), wx, 0.38, kz + s * 0.66, 0, Math.PI / 2); B.box(k("steel"), wx - 0.6 + s * 0.12, 0.62, kz + 0.72, 0.04, 0.05, 0.12); }); B.add(cyl(0.2, 0.2, 0.08), k("dark"), wx, 1.8, kz); host.solid(wx, kz, 2.6, 1.5, 0, 1.8, "water");
    for (let i = 0; i < 5; i++) { B.box(k(i % 2 ? "olive" : "sand"), x + 4.6, 0.24, z - 1.5 + i * 0.42, 0.17, 0.47, 0.34); B.box(k("dark"), x + 4.6, 0.5, z - 1.5 + i * 0.42, 0.05, 0.05, 0.16); } [0, 0.75].forEach(function (d) { B.add(cyl(0.29, 0.29, 0.88, 14), k("oliveD"), x - 5.2, 0.44, z - 1 + d); });
    // the board with the map and today's duties
    [-0.7, 0.7].forEach(function (d) { B.box(k("woodD"), x - 5.9 + 0.0, 0.95, z + 4.2 + d, 0.07, 1.9, 0.07); }); B.box(wd, x - 5.9, 1.45, z + 4.2, 0.05, 0.95, 1.5); B.box(k("white"), x - 5.865, 1.5, z + 3.85, 0.012, 0.7, 0.55); B.box(k("sand"), x - 5.865, 1.5, z + 4.5, 0.012, 0.7, 0.6); return seats;
  }
  function yard(B, host, P) {
    // the fire in its drum, the logs round it
    B.add(cyl(0.3, 0.3, 0.75, 14, 1), k("dark"), FIRE.x, 0.38, FIRE.z); B.add(cyl(0.27, 0.27, 0.05), CBZ.cmat(0xd8601c), FIRE.x, 0.755, FIRE.z); host.solid(FIRE.x, FIRE.z, 0.6, 0.6, 0, 0.8, "drum");
    // the radio's box: a steel container with a door, steps, a mast
    const o = k("oliveD"); B.box(k("olive"), BOX.x, 1.4, BOX.z, 6.06, 2.5, 2.44); for (let i = 0; i < 15; i++) [-1, 1].forEach(function (s) { B.box(o, BOX.x - 2.68 + i * 0.383, 1.4, BOX.z + s * 1.23, 0.18, 2.3, 0.05); }); [-1, 1].forEach(function (s) { [-1, 1].forEach(function (e) { B.box(k("steel"), BOX.x + s * 2.95, 1.35, BOX.z + e * 1.14, 0.18, 2.6, 0.18); }); });
    B.box(k("steel"), BOX.x + 1.2, 1.25, BOX.z + 1.28, 0.95, 2.05, 0.05); B.box(k("dark"), BOX.x + 1.55, 1.25, BOX.z + 1.32, 0.06, 0.2, 0.05); [0, 1].forEach(function (i) { B.box(k("steel"), BOX.x + 1.2, 0.09 + i * 0.1, BOX.z + 1.75 - i * 0.28, 1.0, 0.05, 0.3); }); B.box(k("white"), BOX.x - 1.4, 1.9, BOX.z + 1.3, 1.1, 0.55, 0.4); B.add(cyl(0.18, 0.18, 0.03), k("dark"), BOX.x - 1.4, 1.9, BOX.z + 1.51, 0, Math.PI / 2);
    B.add(cyl(0.05, 0.07, 7, 8), k("steel"), BOX.x + 3.4, 3.5, BOX.z - 0.6); [[1.2, 1.4], [-1.5, 0.6], [0.6, -1.5]].forEach(function (q) { rod(B, k("steel"), [BOX.x + 3.4, 6.2, BOX.z - 0.6], [BOX.x + 3.4 + q[0] * 1.6, 0.02, BOX.z - 0.6 + q[1] * 1.6], 0.014); }); [0.9, 0.55].forEach(function (l, i) { B.box(k("steel"), BOX.x + 3.4, 6.9 - i * 0.5, BOX.z - 0.6, l * 2, 0.03, 0.03); }); host.solid(BOX.x, BOX.z, 6.06, 2.44, 0, 2.65, "container");
  }
  function back(B, host) {                           // behind the pits, and before them on the ground
    // two latrines behind
    [96, 97.6].forEach(function (x) { B.box(k(0x4d6473), x, 1.1, -183, 1.15, 2.2, 1.15); B.box(k("white"), x, 2.25, -183, 1.25, 0.12, 1.25); B.box(k(0x5d7788), x, 1.05, -182.4, 0.85, 1.9, 0.04); B.box(k("dark"), x + 0.32, 1.1, -182.37, 0.05, 0.12, 0.04); host.solid(x, -183, 1.15, 1.15, 0, 2.3, "latrine"); });
    // the cable from the generator, along the backs of the pits and to the lamps
    const run = function (a, b) { rod(B, k("dark"), [a[0], 0.03, a[1]], [b[0], 0.03, b[1]], 0.045); }; run([GEN.x, GEN.z + 1.3], [GEN.x, -178]); run([GEN.x, -178], [BOX.x - 3, -178.4]); run([GEN.x, -178], [108, -178]); run([108, -178], [108, -158]); run([140, -178.1], [140, -174]); run([172, -178.3], [172, -174]);
    // buckets and the hose, by the first two pits; the pallet where the ammunition is taken to; crates and jacks in the pits
    [[99.0, -156.0], [131.0, -156.0]].forEach(function (q) { [0, 0.4].forEach(function (d, i) { B.add(cyl(0.16, 0.12, 0.28), k(i ? "steel" : "red"), q[0] - 1.2 - d, 0.14, q[1] + 0.3 * i); }); for (let i = 0; i < 3; i++) B.add(new (T().TorusGeometry)(0.36, 0.025, 5, 16), k("oliveD"), q[0], 0.03 + i * 0.05, q[1] + 0.6, 0, Math.PI / 2); });
    B.box(k("wood"), PALLET.x, 0.07, PALLET.z, 1.0, 0.14, 1.2); for (let i = 0; i < 5; i++) { B.box(k(0x6b6a45), PALLET.x - 0.22 + (i % 2) * 0.46, 0.31 + (i >> 2) * 0.34, PALLET.z - 0.3 + ((i >> 1) % 2) * 0.6, 0.4, 0.32, 0.54); }
  }
  function inPits(B, P) {                             // toolboxes, wheels, chocks and the poles of the net, in every pit
    pits(P).forEach(function (b, n) { const s = n % 2 ? 1 : -1; B.box(k("red"), b.x + s * 5.9, 0.45, b.z - 5.5, 0.55, 0.8, 1.0); [0.2, 0.42, 0.64].forEach(function (y) { B.box(k("dark"), b.x + s * 5.61, y, b.z - 5.5, 0.02, 0.03, 0.8); }); B.box(k("wood"), b.x + s * 5.8, 0.2, b.z - 3.9, 0.7, 0.4, 0.5); B.add(cyl(0.29, 0.29, 0.88, 14), k("olive"), b.x + s * 6.1, 0.44, b.z - 7.2); [0, 1].forEach(function (i) { B.add(cyl(0.6, 0.6, 0.4, 16), k("dark"), b.x - s * 6.0, 0.2 + i * 0.41, b.z - 6.6); }); B.box(k("red"), b.x - s * 6.7, 1.0, b.z + 7.8, 0.16, 0.46, 0.16); B.box(k("wood"), b.x - s * 6.7, 0.4, b.z + 7.8, 0.08, 0.8, 0.08);
      // the poles of the net
      [-5.4, 5.4].forEach(function (x) { [2.2, 9.6].forEach(function (z) { rod(B, k("woodD"), [b.x + x, 0, b.z + z], [b.x + x, 5.62, b.z + z], 0.08); B.add(cyl(0.3, 0.3, 0.03), k("canvasD"), b.x + x, 5.64, b.z + z); if (z > 5) rod(B, k("wood"), [b.x + x, 5.5, b.z + z], [b.x + x * 1.5, 0.02, b.z + z + 2.2], 0.02); }); });
    });
  }
  /* THE NET: ragged cloth in a mesh, from the wall on one side over four poles to the wall on the other, sagging between.
     The chain-link's own shader (alpha tested, two sides), a 128 picture. */
  let NETM = null;
  function netMat() {
    if (NETM) return NETM; let map = null; if (typeof document !== "undefined") {
      const cv = document.createElement("canvas"); cv.width = cv.height = 128; const q = cv.getContext("2d"); let s = 4177; const rnd = function () { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return s / 2147483647; };
      q.strokeStyle = "#4a4a34"; q.lineWidth = 1.4; for (let i = 0; i <= 128; i += 16) { q.beginPath(); q.moveTo(i, 0); q.lineTo(i, 128); q.moveTo(0, i); q.lineTo(128, i); q.stroke(); }
      const C = ["#5d6540", "#4a5434", "#6e6a45", "#3f4a2e", "#7a7350"]; for (let i = 0; i < 120; i++) { const x = rnd() * 128, y = rnd() * 128, r = 5 + rnd() * 8, a = rnd() * 6.28; q.fillStyle = C[i % 5]; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { q.beginPath(); for (let n = 0; n < 6; n++) { const b = a + n * 1.047, e = r * (n % 2 ? 0.45 : 1); q.lineTo(x + u * 128 + Math.cos(b) * e, y + v * 128 + Math.sin(b) * e); } q.fill(); } }
      map = new (T().CanvasTexture)(cv); map.wrapS = map.wrapT = T().RepeatWrapping; }
    return (NETM = new (T().MeshLambertMaterial)({ color: 0xffffff, map: map, alphaTest: 0.35, transparent: !map, opacity: map ? 1 : 0.6, side: T().DoubleSide }));
  }
  function netY(x, z) {                                // x from the pit's middle, z from its (0 the back of the net, 1 its front)
    const a = Math.abs(x), top = 5.6 - 0.5 * Math.sin(Math.PI * Math.min(1, (x + 5.4) / 10.8)) * (a < 5.4 ? 1 : 0) - 0.35 * Math.sin(Math.PI * z); return a <= 5.4 ? top : top + (2.8 - top) * Math.min(1, (a - 5.4) / 2.3); }
  function nets(P) {
    const X = 14, Z = 6, L = pits(P), n = L.length * (X + 1) * (Z + 1), V = new Float32Array(n * 3), U = new Float32Array(n * 2), I = []; let o = 0;
    L.forEach(function (b) { const at = o; for (let j = 0; j <= Z; j++) for (let i = 0; i <= X; i++, o++) { const x = -7.7 + 15.4 * i / X, z = j / Z; V[o * 3] = b.x + x; V[o * 3 + 1] = netY(x, z); V[o * 3 + 2] = b.z + 1.9 + 8.0 * z + 0.25 * Math.sin(x * 1.3) * (j === Z ? 1 : 0); U[o * 2] = x / 2.6; U[o * 2 + 1] = z * 3.1; if (i < X && j < Z) { const q = at + j * (X + 1) + i; I.push(q, q + X + 1, q + 1, q + 1, q + X + 1, q + X + 2); } } });
    const g = new (T().BufferGeometry)(); g.setAttribute("position", new (T().BufferAttribute)(V, 3)); g.setAttribute("uv", new (T().BufferAttribute)(U, 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new (T().Mesh)(g, netMat()); m.name = "fort-nets"; m.castShadow = CBZ.deviceClass !== "phone"; m.receiveShadow = false; return m;
  }
  // ---- sandbags: one bag, many times
  function bagGeo() { const g = new (T().BoxGeometry)(0.66, 0.2, 0.36, 2, 2, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.33, y = p.getY(i) / 0.1, z = p.getZ(i) / 0.18, r = 1 - 0.14 * x * x; p.setXYZ(i, p.getX(i) * (1 - 0.07 * (y * y + z * z)), p.getY(i) * r * (1 + 0.16 * (1 - z * z)), p.getZ(i) * r * (1 + 0.1 * (1 - y * y))); } g.computeVertexNormals(); return g; }
  function bags(host) {
    const L = [], add = function (x, z, a, h, j) { for (let y = 0; y < h; y++) L.push([x + (y & 1 ? Math.cos(a) * 0.3 : 0), 0.1 + y * 0.185, z - (y & 1 ? Math.sin(a) * 0.3 : 0), a + 0.05 * Math.sin(L.length * 2.7), j]); };
    const wall = function (x0, z0, x1, z1, h) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.62), a = -Math.atan2(z1 - z0, x1 - x0); for (let i = 0; i < n; i++) add(x0 + (x1 - x0) * (i + 0.5) / n, z0 + (z1 - z0) * (i + 0.5) / n, a, h); const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, s = host.solid(cx, cz, Math.max(0.42, Math.abs(x1 - x0)), Math.max(0.42, Math.abs(z1 - z0)), 0, h * 0.185, "sand"); if (s) s.mat = "sand"; };
    // the two rings the watch stands in, open to the inside
    NEST.forEach(function (n) { const d = n.x < 100 ? -1 : 1; for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 3.5, x = n.x + d * Math.cos(a) * 1.75, z = n.z + Math.sin(a) * 1.75; add(x, z, Math.atan2(-Math.cos(a), -d * Math.sin(a)), 6); } [[1.7, 0, 0.45, 2.4], [0.9, 1.5, 1.4, 0.45], [0.9, -1.5, 1.4, 0.45]].forEach(function (q) { const s = host.solid(n.x + d * q[0], n.z + q[1], q[2], q[3], 0, 1.1, "sand"); if (s) s.mat = "sand"; }); });
    // round the ammunition on three sides; round the generator; round the fuel
    wall(AMMO.x - 5.2, AMMO.z + 3.6, AMMO.x - 5.2, AMMO.z - 5, 7); wall(AMMO.x + 5.2, AMMO.z + 3.6, AMMO.x + 5.2, AMMO.z - 5, 7); wall(AMMO.x - 5.2, AMMO.z - 5.2, AMMO.x + 5.2, AMMO.z - 5.2, 7);
    wall(GEN.x - 2.6, GEN.z - 1.7, GEN.x + 2.6, GEN.z - 1.7, 6); wall(GEN.x - 2.8, GEN.z - 1.6, GEN.x - 2.8, GEN.z + 1.6, 6); wall(FUEL.x - 3.4, FUEL.z + 2.6, FUEL.x - 3.4, FUEL.z - 2.6, 4); wall(FUEL.x + 3.4, FUEL.z + 2.6, FUEL.x + 3.4, FUEL.z - 2.6, 4); wall(FUEL.x - 3.4, FUEL.z - 2.8, FUEL.x + 3.4, FUEL.z - 2.8, 4);
    const im = new (T().InstancedMesh)(bagGeo(), k("sand"), L.length), d = new (T().Object3D)(); L.forEach(function (q, i) { d.position.set(q[0], q[1], q[2]); d.rotation.y = q[3]; d.updateMatrix(); im.setMatrixAt(i, d.matrix); }); im.instanceMatrix.needsUpdate = true; im.name = "fort-bags"; im.castShadow = im.receiveShadow = true; return im;
  }
  // ---- what can go up, each a mesh of its own
  const SHAPE = {
    ammo: function (B) {
      const g = k(0x6b7050), y = k("yellow"), w = k("wood"), d = k("dark"), x = AMMO.x, z = AMMO.z;      // canisters two high on the left, rocket pods on the right, crates between
      for (let h = 0; h < 2; h++) for (let i = 0; i < 3; i++) { const cx = x - 3.9 + i * 0.66, cy = 0.44 + h * 0.72; B.box(g, cx, cy, z - 1.2, 0.56, 0.59, 5.6); [-2.4, -0.9, 0.6, 2.1].forEach(function (q) { B.box(k("oliveD"), cx, cy, z - 1.2 + q, 0.58, 0.61, 0.06); }); B.add(cyl(0.2, 0.2, 0.02, 14), k("white"), cx, cy, z + 1.61, 0, Math.PI / 2); B.box(y, cx, cy + 0.12, z + 1.0, 0.565, 0.05, 0.3); }
      [0.09, 0.8].forEach(function (cy) { [-2.6, 0.2].forEach(function (q) { B.box(w, x - 3.24, cy, z - 1.2 + q + 0.5, 2.0, 0.1, 0.14); }); });
      for (let h = 0; h < 2; h++) { const cy = 0.6 + h * 0.98, cx = x + 3.5; B.box(k("olive"), cx, cy, z - 1.8, 1.06, 0.84, 4.1); for (let i = 0; i < 8; i++) B.box(k("oliveD"), cx, cy, z - 3.6 + i * 0.52, 1.1, 0.88, 0.05); [-0.33, 0, 0.33].forEach(function (a) { [-0.19, 0.19].forEach(function (b) { B.add(cyl(0.145, 0.145, 0.03, 12), d, cx + a, cy + b, z + 0.26, 0, Math.PI / 2); }); }); B.box(y, cx - 0.54, cy + 0.15, z - 1.8, 0.02, 0.1, 0.9); [-1.3, 1.3].forEach(function (q) { B.box(w, cx, cy - 0.47, z - 1.8 + q, 1.1, 0.1, 0.12); }); }
      for (let i = 0; i < 12; i++) { B.box(k(i % 3 ? 0x6b6a45 : 0x59603f), x - 1.0 + (i % 3) * 0.75, 0.17 + (i / 6 | 0) * 0.34, z - 2.6 + ((i / 3 | 0) % 2) * 0.62, 0.68, 0.32, 0.5, 0.03 * (i % 3 - 1)); B.box(k("sand"), x - 1.0 + (i % 3) * 0.75, 0.2 + (i / 6 | 0) * 0.34, z - 2.34 + ((i / 3 | 0) % 2) * 0.62, 0.3, 0.09, 0.012); }
      sheet(B, k("canvasD"), [[-1.0, 0], [1.0, 0], [0.9, 0.7], [-0.9, 0.7]], x - 3.24, 1.5, z - 4.02);
    },
    fuel: function (B) {
      const x = FUEL.x, z = FUEL.z; for (let i = 0; i < 12; i++) { const cx = x - 2.2 + (i % 4) * 0.64, cz = z - 1.7 + (i / 4 | 0) * 0.64; B.add(cyl(0.29, 0.29, 0.88, 14), k(i % 5 === 2 ? "red" : "olive"), cx, 0.46, cz); [0.3, 0.6].forEach(function (y) { B.add(cyl(0.3, 0.3, 0.03, 14), k("oliveD"), cx, y, cz); }); }
      B.add(cyl(0.29, 0.29, 0.88, 14), k("olive"), x - 1.6, 1.2, z - 1.2, 0, 0, Math.PI / 2); B.box(k("steel"), x + 1.5, 0.5, z - 0.6, 0.9, 0.75, 0.6); B.box(k("dark"), x + 1.5, 0.62, z - 0.29, 0.5, 0.3, 0.03); B.add(cyl(0.05, 0.05, 1.4, 8), k("dark"), x + 0.7, 0.5, z - 0.6, 0, 0, Math.PI / 2); for (let i = 0; i < 3; i++) B.add(new (T().TorusGeometry)(0.4, 0.035, 5, 16), k("dark"), x + 1.6, 0.05 + i * 0.07, z + 0.7, 0, Math.PI / 2);
      for (let i = 0; i < 6; i++) { B.box(k("oliveD"), x + 2.6, 0.24, z - 1.8 + i * 0.4, 0.17, 0.47, 0.34); }
    },
    gen: function (B) {
      const x = GEN.x, z = GEN.z, o = k("olive"), d = k("dark"); B.box(o, x, 1.05, z, 3.0, 1.25, 1.25); B.box(k("oliveD"), x, 1.7, z, 3.08, 0.06, 1.33); B.box(k("steel"), x, 0.38, z, 3.3, 0.12, 1.1); [-1, 1].forEach(function (s) { for (let i = 0; i < 7; i++) B.box(d, x - 1.05, 0.72 + i * 0.1, z + s * 0.635, 0.7, 0.04, 0.03, 0, s * 0.5); B.box(k("oliveD"), x + 0.35, 1.02, z + s * 0.635, 1.3, 0.95, 0.02); B.add(cyl(0.32, 0.32, 0.18, 14), d, x - 0.3, 0.32, z + s * 0.72, 0, Math.PI / 2); });
      B.box(k("steel"), x + 1.515, 1.2, z, 0.03, 0.6, 0.8); [-0.22, 0, 0.22].forEach(function (q) { B.add(cyl(0.07, 0.07, 0.02, 12), k("white"), x + 1.54, 1.34, z + q, 0, 0, Math.PI / 2); }); [-0.2, 0.05].forEach(function (q, i) { B.box(k(i ? "red" : "yellow"), x + 1.54, 1.05, z + q, 0.03, 0.06, 0.06); }); B.add(cyl(0.05, 0.05, 0.55, 8), d, x - 1.1, 1.95, z - 0.3); rod(B, k("steel"), [x + 1.6, 0.4, z], [x + 2.5, 0.3, z], 0.08); B.add(cyl(0.29, 0.29, 0.88, 14), k("red"), x - 2.1, 0.44, z + 0.4);
    },
  };
  const WHAT = { ammo: { at: AMMO, r: 4, h: 2.2, hp: 170, scale: 1.5, boxes: [[-3.24, -1.2, 2.1, 5.7, 1.5], [3.5, -1.8, 1.15, 4.2, 2.1], [-0.25, -2.3, 2.3, 1.3, 0.7]] }, fuel: { at: FUEL, r: 2.4, h: 1.2, hp: 90, scale: 1.1, leak: true, boxes: [[-1.25, -1.05, 2.6, 2, 1.0], [1.5, -0.6, 1, 0.7, 0.9]] }, gen: { at: GEN, r: 1.6, h: 1.8, hp: 120, scale: 0.7, boxes: [[0, 0, 3.2, 1.4, 1.75]] } };
  function black(B, w) {                              // what is left of it
    const h = function (i) { return ((i * 7919 + w.at.x * 13) % 101) / 101; }, g = new (T().CircleGeometry)(w.r + 1.6, 22); g.rotateX(-Math.PI / 2); B.add(g, CBZ.cmat(0x17150f), w.at.x, 0.05, w.at.z - 0.8); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = h(i) * (w.r + 2.2); B.box(CBZ.cmat(i % 3 ? 0x1d1c1a : 0x3d271c), w.at.x + Math.sin(a) * r, 0.18 + h(i + 5) * 0.3, w.at.z - 0.8 + Math.cos(a) * r, 0.4 + h(i + 2) * 1.6, 0.06, 0.3 + h(i + 7) * 0.8, a, 0.9 * (h(i + 3) - 0.4), 0.8 * (h(i + 9) - 0.5)); }
  }
  const book = function () { const F = CBZ.fortStores; let b = null; try { b = F && F.book ? F.book() : null; } catch (e) { b = null; } return b ? b.battery || (b.battery = {}) : (S.own = S.own || {}); };
  const today = function () { try { return (CBZ.worldDay ? CBZ.worldDay() : 0) | 0; } catch (e) { return 0; } };
  function dead(id, on) {
    const p = S.parts[id]; if (!p) return; p.mesh.visible = !on; p.tank.destroyed = !!on; p.tank.detonateQueued = false; p.solids.forEach(function (q) { if (!q || p.gone === on) return; if (on) { if (CBZ.colliderRemove) CBZ.colliderRemove(q); } else if (CBZ.colliderAdd) CBZ.colliderAdd(q); }); p.gone = on;
    if (on && !p.ruin) { const B = new Fuse(); black(B, WHAT[id]); p.ruin = B.fuse(S.base, "fort-battery-burnt"); } if (p.ruin) p.ruin.visible = on;
  }
  function blow(id, you) {
    const w = WHAT[id]; book()[id] = today() + 1; dead(id, true); const B = CBZ._militaryBase, c0 = B && B.center; if (!c0) return; const ST = CBZ.cityBaseStandTo; if (ST && !(ST.on && ST.on())) { try { ST(true, { x: c0.x + w.at.x, z: c0.z + w.at.z }); S.stood = 200; } catch (e) {} }
    if (id !== "ammo") return; S.pops = []; for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 1 + (i * 37 % 10) * 0.55; S.pops.push({ t: 0.7 + i * 1.35 + (i * 13 % 7) * 0.12, x: c0.x + w.at.x + Math.sin(a) * r, z: c0.z + w.at.z + Math.cos(a) * r, big: i % 5 === 1, you: you }); }
  }
  /* RAISE, a piece at a time (city/island_military.js fortSteps calls it after the kit's own) */
  function* raise(base, host, P) {
    S.parts = {}; S.pops = null; if (!CBZ.baseKit || !CBZ.baseKit.fusedMat || !CBZ.cmat || !pits(P).length) return; S.base = base; S.host = host; S.plan = P; const Bt = Fuse, R = CBZ.fortRooms || (CBZ.fortRooms = { beds: {}, seats: [] }), beds = [], W = function (x, z) { return host.toWorld(x, z); }; let B = new Bt();
    for (let i = 0; i < TENTS.length; i++) { tent(B, TENTS[i], TZ, i, host).forEach(function (q) { beds.push(q); }); yield "battery:tent"; } B.fuse(base, "fort-battery"); yield "battery:tents";
    const own = R.beds.battery = []; if (CBZ.propRegisterBed) beds.forEach(function (q) { const w = W(q[0], q[1]), r = CBZ.propRegisterBed(w.x, 0.06, w.z, 0, -1, 1.9, 0.52, "bunk", null); if (r) own.push(r); });
    B = new Bt(); const seats = mess(B, host); R.battery = []; if (CBZ.propRegisterSeat) seats.forEach(function (q) { const w = W(q[0], q[1]), r = CBZ.propRegisterSeat(w.x, 0, w.z, q[2], "bench", null, { cushion: 0.47 }); if (r) R.battery.push(r); }); yield "battery:mess"; B.fuse(base, "fort-battery"); yield "battery:mess+";
    B = new Bt(); yard(B, host, P); yield "battery:yard"; back(B, host); yield "battery:back"; inPits(B, P); yield "battery:pits"; B.fuse(base, "fort-battery"); if (CBZ.drumFire) CBZ.drumFire.at(base, FIRE.x, 0.7, FIRE.z, 0.95); yield "battery:yard+"; base.add(nets(P)); yield "battery:nets"; base.add(bags(host)); yield "battery:bags";
    const F = CBZ.fuelTanks || (CBZ.fuelTanks = []); for (let i = F.length - 1; i >= 0; i--) if (F[i]._battery) F.splice(i, 1);
    for (const id in WHAT) { const w = WHAT[id], p = W(w.at.x, w.at.z), b = new Bt(); SHAPE[id](b); const m = b.fuse(base, "fort-battery-" + id), solids = w.boxes.map(function (q) { return host.solid(w.at.x + q[0], w.at.z + q[1], q[2], q[3], 0, q[4], id); }); const t = { _battery: true, kind: id, x: p.x, y: 0, z: p.z, r: w.r, h: w.h, hp: w.hp, scale: w.scale, leak: !!w.leak, destroyed: false, blow: function (you) { blow(id, you); } }; F.push(t); S.parts[id] = { mesh: m, tank: t, solids: solids, gone: false }; if (book()[id]) dead(id, true); yield "battery:" + id; }
  }

  // ---- while it is there --------------------------------------------------------------------------------------
  const HOME = {};                                    // is truck k in its pit?
  function look() {
    const B = CBZ._militaryBase, A = CBZ.cityMilitaryVehicles || []; S.trucks.length = 0; for (let n = 0; n < 4; n++) HOME[n] = false; if (!S.plan || !B) return; const L = pits(S.plan);
    for (let i = 0; i < A.length; i++) { const r = A[i]; if (!r || !r.pos || r.destroyed || !r.group || !/^(m270_mlrs|patriot_launcher)$/.test(r.unitId || "")) continue; S.trucks.push(r); for (let n = 0; n < L.length; n++) if (Math.abs(r.pos.x - B.center.x - L[n].x) < 4 && Math.abs(r.pos.z - B.center.z - L[n].z) < 6) HOME[n] = true; }
  }
  const there = function (n) { return HOME[n] !== false || !S.trucks.length; };      // (nothing is parked yet: they are about to be)
  // how fast a launcher's own parts are moving, 0 still .. 1 as fast as they go
  function motion(R, m, dt) { const L = R.isPatriot ? [R.elev / 0.1, R.trav / 0.35, R.jack / 0.28] : [R.el / 0.3, R.yaw / 0.55, (R.boom || 0) / 0.1, (R.lift || 0) / 0.05]; let v = 0; for (let i = 0; i < L.length; i++) { if (m[i] != null) { const d = Math.abs(L[i] - m[i]) / dt; if (d < 40) v = Math.max(v, d); } m[i] = L[i]; } return Math.min(1.4, v); }
  function hear(dt) {
    const V = CBZ.heavyVoice, Y = CBZ.player && CBZ.player.pos, B = CBZ._militaryBase; if (!V || !Y) return; let best = null, bd = 95, far = 0;
    for (let i = 0; i < S.trucks.length; i++) { const r = S.trucks[i], R = r.group.userData.rig; if (!R || r.destroyed) continue; const d = Math.hypot(r.pos.x - Y.x, r.pos.z - Y.z, (r.pos.y || 0) - (Y.y || 0)); if (d > 95) continue; const m = r._hum || (r._hum = []), v = motion(R, m, dt), on = v > 0.03; if (on !== !!m.on) { m.on = on; if (on) V.knock(d, 0.6); else { V.knock(d, 1); V.sigh(d, 1); } } if (on && d < bd) { bd = d; best = v; } }
    const J = CBZ.ammoTruck && CBZ.ammoTruck.jobs[0]; if (J && J.woke && J.t && J.t.pos) { const d = Math.hypot(J.t.pos.x - Y.x, J.t.pos.z - Y.z); if (J.k !== S.job) { S.job = J.k; V.knock(d, 0.8); } if (d < bd) { bd = d; best = 0.55 + 0.3 * Math.sin((J.q || 0) * Math.PI); } } else S.job = -1;
    if (best != null) V.bed("pump", 0.45 + 0.55 * Math.min(1, best), bd, 0.55 + 0.5 * best);
    if (!B || !S.base || !S.base.parent) return; far = Math.hypot(B.center.x + GEN.x - Y.x, B.center.z + GEN.z - Y.z, Y.y || 0); if (far < 160 && S.parts.gen && !S.parts.gen.gone) V.bed("generator", 1, far, 1 + 0.012 * Math.sin((CBZ.now || 0) * 0.0011));
    // in a drill, and when it is meant, their engines run
    if (S.run && HOME[S.run - 1]) { const b = pits(S.plan)[S.run - 1], d = Math.hypot(B.center.x + b.x - Y.x, B.center.z + b.z + 5 - Y.z); if (d < 110) V.bed("engine", 1, d, 1); }
  }
  function tick(dt) {
    const g = CBZ.game; if (!g || g.mode !== "city" || !(dt > 0)) return; hear(dt); if (S.pops) { for (let i = S.pops.length - 1; i >= 0; i--) if ((S.pops[i].t -= dt) <= 0) { const q = S.pops.splice(i, 1)[0]; if (CBZ.cityExplosion) { try { CBZ.cityExplosion(q.x, q.z, { radius: q.big ? 6.5 : 3.6, power: q.big ? 1.1 : 0.6, byPlayer: q.you, cause: "fuel explosion", dmgMul: 0.7 }); } catch (e) {} } } if (!S.pops.length) S.pops = null; }
    if (S.stood > 0 && (S.stood -= dt) <= 0 && CBZ.cityBaseStandTo) { try { CBZ.cityBaseStandTo(false); } catch (e) {} }
    if ((S.t -= dt) > 0) return; S.t = 0.5; look(); const B = CBZ._militaryBase, Y = CBZ.player && CBZ.player.pos; if (!B || !Y || !S.base || !S.base.parent) return;
    const L = CBZ.cityMilitaryPersonnel || []; let n = 1e9; if (CBZ.flak) { const C = [[], [], [], []]; for (let i = 0; i < L.length; i++) { const U = L[i] && L[i]._squad; if (U && U.battery != null) C[U.battery >> 1][U.battery & 1] = L[i]; } for (let i = 0; i < 4; i++) CBZ.flak.crew("fort-brandt", i, C[i]); } S.run = 0; for (let i = 0; i < L.length; i++) { const t = L[i], U = t && t._squad; if (!U || U.battery == null || t.dead) continue; const d = Math.hypot(t.pos.x - Y.x, t.pos.z - Y.z); if ((U.phase === "posts" || U.phase === "alarm") && d < n) { n = d; S.run = 1 + (U.battery >> 1); }
      if (U.battery === 0 && U.phase === "posts" && S.said !== "posts" && d < 45 && CBZ.citySay) { try { CBZ.citySay(t, "To your trucks! Move!"); } catch (e) {} } if (U.battery === 0) S.said = U.phase; if (U.there && U.q && U.q.act === "fix" && d < 40 && (S.wrench = (S.wrench || 0) - 0.5) <= 0) { S.wrench = 1.5 + (i % 5) * 0.7; if (CBZ.worldSfx) { try { CBZ.worldSfx("metal_hit", t.pos.x, t.pos.z, { volume: 0.2, ref: 9 }); } catch (e) {} } } }
    const d = today(), b = book(); if (d === S.day) return; const x = B.center.x + AMMO.x, z = B.center.z + AMMO.z; if (Math.hypot(Y.x - x, Y.z - z) < 180 || (CBZ.npcMintSafe && !CBZ.npcMintSafe(x, z, 40))) return; S.day = d; for (const id in WHAT) if (b[id] && (d + 1 - b[id] >= DAYS || d + 1 < b[id])) { b[id] = 0; dead(id, false); if (S.parts[id]) S.parts[id].tank.hp = WHAT[id].hp; } if (CBZ.flak) for (let i = 0; i < GUNS.length; i++) { const w = b["gun" + i]; if (w && (d + 1 - w >= DAYS || d + 1 < w)) CBZ.flak.mend("fort-brandt", i); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.73, tick);
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "fort-nets", order: 73, upload: false, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && window.THREE && CBZ.baseKit); }, make: function () { return [new (T().Mesh)(new (T().PlaneGeometry)(1, 1), netMat())]; } });

  // (the ring on the map is there before the fort is)
   function ringOf() { const c0 = CBZ.fortPlanBase && CBZ.fortPlanBase.center; if (!c0) return []; const b = book(); let n = 0; for (let i = 0; i < GUNS.length; i++) if (!b["gun" + i]) n++; return [{ id: "fort-brandt", x: c0.x, z: c0.z, r: 760, share: n / GUNS.length }]; }
  // what city/baseday.js asks of a man of the battery
  CBZ.fortBattery = {
    men: MEN, raise: raise, rules: rules,
    phase: function (now, U, alarm) { return phaseOf(CBZ.cityHour ? CBZ.cityHour() : 12, now, U.battery, alarm, !!(CBZ.flak && CBZ.flak.hot("fort-brandt"))); },
    covers: [[TENTS[0], TZ - 1.5], [TENTS[1], TZ - 1.5], [TENTS[0], TZ + 1.5], [TENTS[1], TZ + 1.5], [BOX.x, BOX.z - 2.2], [97, -184.6], [MESS.x + 6.6, -174], [73, -150.5]], ring: ringOf, kit: { Fuse: Fuse, rod: rod, cyl: cyl, k: k, bagGeo: bagGeo }, GUNS: GUNS,
    // the four guns, and what the save knows of them
    flak: function (base, host) { return { id: "fort-brandt", nation: "republic", root: base, host: host, at: GUNS, saved: function (i) { return !!book()["gun" + i]; }, save: function (i, on) { book()["gun" + i] = on ? today() + 1 : 0; } }; },
    place: function (P, phase, U) { return place(P, phase, U, there); },
    way: way,
    // where the i-th of them is made: his place at this hour
    first: function (P, i) { const q = place(P, phaseOf(CBZ.cityHour ? CBZ.cityHour() : 12, 0, i, false), { battery: i }, null); return q || { x: FIRE.x, z: FIRE.z, yaw: 0 }; },
    blow: function (id) { const p = S.parts[id]; return !!(p && !p.gone && CBZ.fuelHazards && CBZ.fuelHazards.detonateTank && CBZ.fuelHazards.detonateTank(p.tank, { byPlayer: true })); },
    audit: function () { const out = {}; for (const id in S.parts) out[id] = !S.parts[id].gone; return { stands: out, home: Object.assign({}, HOME), trucks: S.trucks.length, pack: CBZ.parkPack ? CBZ.parkPack.stats() : null, beds: CBZ.heavyVoice ? CBZ.heavyVoice.beds() : [] }; },
  };
})();
