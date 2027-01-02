/* ============================================================
   systems/loosebody.js   CBZ.looseBody: STEEL THAT IS HIT IS THROWN.

   Owner: "The gate blocking protesters look fake when they get run over. It
   looks like things go through them." They did: a barrier was a flat box that
   slid (systems/pushables.js) and fell over by a clock, a car was a box of one
   size for all of them, and only within eight metres of you.

   This is the body such a thing has from the moment something meets it: a
   rigid one, turning about all three axes, that touches the world at its own
   points (the ends and middles of its rails, the tips of its feet):
     cars      their real outline (city/carstrike.js: bumper, bonnet, screen,
               flank, underside), moved on in the same small steps as the body,
               so that at sixty metres a second nothing is stepped over. What
               the body takes the car gives up. The wheels are wheels: what
               comes under one is dragged in by it and pressed flat.
     tracks    (a tank) take it under and iron it out.
     the road  floorAt at both its ends; it scrapes, and steel at speed sparks.
     walls     the colliders round it, boxes that stand askew too.
     its like  barrier against barrier, so they pile up; and hooked to its
               neighbours, it pulls them along until the hook opens.
     people    whoever it hits goes down; whoever is thrown against it moves it.
     a blast   throws it by its face.
   Asleep it costs nothing: it is whatever its owner says it is (a pushables
   piece, a boom on its post, a cone) and only its place in a grid is asked for
   by what drives near it. It wakes at a touch and sleeps where it comes to lie.

   CBZ.looseBody.add(o) -> body
     o.half [x, y, z]      half its size in its own axes (y up as it stands)
     o.mass  o.points [[x, y, z], ...] from its middle   o.rad (0.035)
     o.at() -> {x, y, z, yaw}    its middle as it stands, asked while it sleeps unmoved
     o.draw(b)             written anew: b.x y z (its middle), b.q [x, y, z, w]
     o.woke(b, how)  o.rest(b)   it is touched for the first time; it lies still
     o.bend(b, v, flat)    hit that hard (m/s), or ironed flat
     o.steel               sparks and rings (else plastic: no sparks, lighter sound)
     o.floor(x, z)         what it stands and falls on, where that is not the ground of the map (a room upstairs)
     o.pins [{p: [x, y, z], x, y, z, on}]   places of it held to places in the world: hinges, until somebody says on = false
     o.tick(b, dt)         once a frame while it is awake     o.quiet: its owner makes its sounds
   link(a, b, pa, pb)      hooked, at those points of each   remove(b)
   wake(b, {vx, vy, vz, wx, wy, wz})   blast(x, y, z, R, power)   shove(b, x, y, z, jx, jy, jz)
   take(obj, o)            an Object3D that is hit and flies as itself (a cone, a plastic barrier)
   boom(o)                 the arm of a gate: off at the hinge when somebody drives at it
   stats()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.looseBody) return;
  const PHONE = CBZ.deviceClass === "phone", G = 9.81, CELL = 12, REACH = PHONE ? 70 : 130, AWAKE_MAX = PHONE ? 12 : 44;
  const GRID = new Map(), AWAKE = [], ALL = new Set(); let frame = 0, seed = 11;
  const STAT = { woke: 0, hits: 0, steps: 0, ms: 0, worst: 0 };
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  const key = function (x, z) { return Math.floor(x / CELL) * 100003 + Math.floor(z / CELL); };
  function file(b) { const k = key(b.x, b.z); if (k === b.cell) return; unfile(b); let a = GRID.get(k); if (!a) GRID.set(k, a = []); a.push(b); b.cell = k; }
  function unfile(b) { if (b.cell == null) return; const a = GRID.get(b.cell); if (a) { const i = a.indexOf(b); if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); } if (!a.length) GRID.delete(b.cell); } b.cell = null; }

  function add(o) {
    const h = o.half, P = o.points, p = new Float32Array(P.length * 3); P.forEach(function (q, i) { p[i * 3] = q[0]; p[i * 3 + 1] = q[1]; p[i * 3 + 2] = q[2]; });
    const m = Math.max(0.5, o.mass || 15), k = m / 3, rad = o.rad || 0.035;
    // (a frame of bars: its weight lies farther out than a board's; a third more)
    const b = { o: o, p: p, n: P.length, rad: rad, hx: h[0], hy: h[1], hz: Math.max(0.03, h[2]), size: Math.hypot(h[0], h[1], h[2]) + rad, im: 1 / m, m: m,
      ix: 1 / (k * (h[1] * h[1] + h[2] * h[2]) * 1.3 + 0.02), iy: 1 / (k * (h[0] * h[0] + h[2] * h[2]) * 1.3 + 0.02), iz: 1 / (k * (h[0] * h[0] + h[1] * h[1]) * 1.3 + 0.02),
      x: 0, y: 0, z: 0, q: [0, 0, 0, 1], R: new Float32Array(9), vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, awake: false, used: false, still: 0, t: 0, links: [], cell: null, hitV: 0, crush: 0, flat: false, spark: 0, ring: 0, snagT: 0, snagP: -1, knock: 0, g: [0, 0, 0], cols: [] };
    ALL.add(b); stand(b); file(b); return b;
  }
  // as it stands, by its owner's word (nothing has touched it yet)
  function stand(b) { if (b.used || !b.o.at) return; const a = b.o.at(); b.x = a.x; b.y = a.y; b.z = a.z; const h = (a.yaw || 0) / 2; b.q[0] = b.q[2] = 0; b.q[1] = Math.sin(h); b.q[3] = Math.cos(h); axes(b); }
  function axes(b) {
    const q = b.q, x = q[0], y = q[1], z = q[2], w = q[3], R = b.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
  }
  function remove(b) { if (!b) return; unlink(b); unfile(b); ALL.delete(b); const i = AWAKE.indexOf(b); if (i >= 0) AWAKE.splice(i, 1); b.awake = false; b.dead = true; }
  // back as it was built
  function reset(b) { const i = AWAKE.indexOf(b); if (i >= 0) AWAKE.splice(i, 1); b.awake = b.used = b.flat = false; b.crush = 0; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; for (const l of b.links) l.on = true; stand(b); file(b); }
  function link(a, b, pa, pb) { const A = a.R, B = b.R, l = { a: a, b: b, pa: pa, pb: pb, on: true, d0: 0 }; stand(a); stand(b); l.d0 = Math.hypot(b.x + B[0] * pb[0] + B[1] * pb[1] + B[2] * pb[2] - a.x - A[0] * pa[0] - A[1] * pa[1] - A[2] * pa[2], b.y + B[3] * pb[0] + B[4] * pb[1] + B[5] * pb[2] - a.y - A[3] * pa[0] - A[4] * pa[1] - A[5] * pa[2], b.z + B[6] * pb[0] + B[7] * pb[1] + B[8] * pb[2] - a.z - A[6] * pa[0] - A[7] * pa[1] - A[8] * pa[2]); a.links.push(l); b.links.push(l); return l; }
  function unlink(b) { for (const l of b.links) { l.on = false; const o = l.a === b ? l.b : l.a, i = o.links.indexOf(l); if (i >= 0) o.links.splice(i, 1); } b.links.length = 0; }
  function wake(b, v, how, w) {
    if (!b || b.dead) return false;
    if (!b.awake) {
      if (AWAKE.length >= AWAKE_MAX) { let k = -1, s = 0.05; for (let i = 0; i < AWAKE.length; i++) if (AWAKE[i].still > s) { s = AWAKE[i].still; k = i; } if (k < 0) return false; sleep(AWAKE[k]); }
      if (!b.used) stand(b); const first = !b.used; b.used = true; b.awake = true; b.still = 0; b.t = 0; b.hitV = 0; AWAKE.push(b); STAT.woke++; around(b);
      if (b.o.woke) b.o.woke(b, first, how || "", w);
    }
    b.still = 0; if (v) { b.vx += v.vx || 0; b.vy += v.vy || 0; b.vz += v.vz || 0; b.wx += v.wx || 0; b.wy += v.wy || 0; b.wz += v.wz || 0; } return true;
  }
  function sleep(b) { const i = AWAKE.indexOf(b); if (i >= 0) AWAKE.splice(i, 1); b.awake = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; file(b); if (b.o.draw) b.o.draw(b); if (b.o.rest) b.o.rest(b); }

  /* ---- a push at a point: (rx, ry, rz) from its middle, (jx, jy, jz) newton seconds */
  const _t = [0, 0, 0];
  function spin(b, tx, ty, tz) {      // torque to turn: through its own axes
    const R = b.R, a = (R[0] * tx + R[3] * ty + R[6] * tz) * b.ix, c = (R[1] * tx + R[4] * ty + R[7] * tz) * b.iy, d = (R[2] * tx + R[5] * ty + R[8] * tz) * b.iz;
    _t[0] = R[0] * a + R[1] * c + R[2] * d; _t[1] = R[3] * a + R[4] * c + R[5] * d; _t[2] = R[6] * a + R[7] * c + R[8] * d; return _t;
  }
  function push(b, rx, ry, rz, jx, jy, jz) { b.vx += jx * b.im; b.vy += jy * b.im; b.vz += jz * b.im; spin(b, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx); b.wx += _t[0]; b.wy += _t[1]; b.wz += _t[2]; }
  // how easily the point gives way along n
  function give(b, rx, ry, rz, nx, ny, nz) { spin(b, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx); return b.im + (_t[1] * rz - _t[2] * ry) * nx + (_t[2] * rx - _t[0] * rz) * ny + (_t[0] * ry - _t[1] * rx) * nz; }
  /* One contact: n out of what it touches, deep how far in, (ux, uy, uz) how that surface moves, other: its 1/mass, mu, e.
     Returns the push along n (newton seconds). */
  const _f = [0, 0, 0];
  function touch(b, rx, ry, rz, nx, ny, nz, deep, ux, uy, uz, other, mu, e, h) {
    let vx = b.vx + b.wy * rz - b.wz * ry - ux, vy = b.vy + b.wz * rx - b.wx * rz - uy, vz = b.vz + b.wx * ry - b.wy * rx - uz; const vn = vx * nx + vy * ny + vz * nz;
    const want = Math.min(4, Math.max(0, deep - 0.004) * 0.22 / h) + (vn < -0.8 ? -e * vn : 0); _f[0] = _f[1] = _f[2] = 0; if (vn >= want) return 0;
    const j = (want - vn) / (give(b, rx, ry, rz, nx, ny, nz) + other); push(b, rx, ry, rz, nx * j, ny * j, nz * j);
    vx = b.vx + b.wy * rz - b.wz * ry - ux; vy = b.vy + b.wz * rx - b.wx * rz - uy; vz = b.vz + b.wx * ry - b.wy * rx - uz; const w = vx * nx + vy * ny + vz * nz; vx -= w * nx; vy -= w * ny; vz -= w * nz; const s = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (s > 1e-4) { const k = Math.min(mu * j, s / (give(b, rx, ry, rz, vx / s, vy / s, vz / s) + other)) / s; push(b, rx, ry, rz, -vx * k, -vy * k, -vz * k); _f[0] = -vx * k; _f[1] = -vy * k; _f[2] = -vz * k; }
    _f[0] += nx * j; _f[1] += ny * j; _f[2] += nz * j; return j;
  }

  /* ---- WHAT DRIVES ------------------------------------------------------- */
  const CARS = [], POSE = new WeakMap(), _Q = {}, _L = { x: 0, y: 0, z: 0 };
  function hullOf(c) {      // a machine on tracks or a lorry of the army: boxes by its footprint
    const hw = (c.footW || 3.4) / 2, hl = (c.footL || 7) / 2, K = CBZ.carStrike.core; if (c._lbHull && c._lbHull.hw === hw) return c._lbHull;
    const S = K.makeShape([hl - 0.55, hl, hl - 0.5, hl * 0.25, -hl * 0.55, -hl, -hl + 0.25], [0.5, 1.0, 1.45, 2.3, 2.3, 1.4, 0.5], hw, "tank", hl * 1.3, 0.4); S.track = 0.62; c._lbHull = S; return S;
  }
  function takeCar(c, tank, cam) {
    if (!c || c.dead && !tank || c.destroyed || !c.pos || !isFinite(c.pos.x) || !isFinite(c.pos.z)) return;
    if (c.kind && /plane|heli|boat|sub|drone|ship/.test(c.kind)) return; if ((c.pos.y || 0) > 400) return;
    if (cam && Math.abs(c.pos.x - cam.x) + Math.abs(c.pos.z - cam.z) > REACH * 1.5) return;
    const CS = CBZ.carStrike, h = c.heading != null ? c.heading : c.group ? c.group.rotation.y : 0, y = c.group ? c.group.position.y : c.pos.y || 0; let w = POSE.get(c); if (!w) POSE.set(c, w = { x: c.pos.x, z: c.pos.z, h: h, f: -9 });
    const old = w.f === frame - 1 && Math.hypot(c.pos.x - w.x, c.pos.z - w.z) < 8; w.ox = old ? w.x : c.pos.x; w.oz = old ? w.z : c.pos.z; w.oh = old ? w.h : h; w.x = c.pos.x; w.z = c.pos.z; w.h = h; w.y = y; w.f = frame;
    let dh = w.h - w.oh; if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI; w.dh = dh; w.c = c; w.tank = tank && /tank|mlrs|patriot|apc|ifv|spg/.test(c.kind || "tank"); w.lost = 0;
    w.S = tank ? hullOf(c) : (CS.quickShape ? CS.quickShape(c) : CS.shapeOf(c)); w.len = Math.max(w.S.zf, -w.S.zr); w.go = Math.hypot(w.x - w.ox, w.z - w.oz); w.im = 1 / (w.tank ? 50000 : tank ? 9000 : CS.carMass(c)); w.wr = tank ? 0.5 : 0.34; w.wb = (w.S.wb || w.len * 1.2) / 2; CARS.push(w);
  }
  function takeCars() {
    CARS.length = 0; if (!CBZ.carStrike || !CBZ.carStrike.core) return; const cam = CBZ.camera && CBZ.camera.position;
    for (const c of CBZ.cityCars || []) takeCar(c, false, cam); for (const c of CBZ.cityMilitaryVehicles || []) takeCar(c, true, cam);
  }
  // one point against one car, at the share u of this frame's way. Returns the push
  function onCar(b, w, u, h, dt, rx, ry, rz) {
    const S = w.S, px = b.x + rx, py = b.y + ry, pz = b.z + rz, H = w.oh + w.dh * u, s = w.sn, c = w.cs, cx = w.cx, cz = w.cz, dx = px - cx, dz = pz - cz, lx = dx * c - dz * s, lz = dx * s + dz * c, ly = py - w.y, r = b.rad;
    if (lx > S.hw + r || lx < -S.hw - r || lz > S.zf + r || lz < S.zr - r || ly > S.top + r || ly < -0.6) return 0;
    const ivx = (w.x - w.ox) / dt, ivz = (w.z - w.oz) / dt, yaw = w.dh / dt, sx = ivx + yaw * dz, sz = ivz - yaw * dx, ax = Math.abs(lx), v = ivx * s + ivz * c; let j = 0;      // (the car's skin there: its way and its turning)
    if (w.tank) {
      // under a track: down, and still, for the track lies on the ground while the hull goes over it
      if (ax > S.hw - S.track - r && ly < 0.95 && lz < S.zf - 0.1 && lz > S.zr + 0.1 && Math.abs(v) > 0.05) { const top = Math.max(0.03, Math.min(0.9, 0.05 + Math.max(0, Math.abs(lz) - (S.zf - 0.75)) * 1.1)); if (ly > top - r) { j = touch(b, rx, ry, rz, 0, -1, 0, Math.min(0.12, ly - top + r), 0, 0, 0, 0, 0.8, 0, h); b.crush += h; } return j; }
      if (ly < S.yb) return 0;
    } else {
      // a wheel: its own circle; its skin runs down in front and stands still where it stands on the road
      const R = w.wr; if (ax > S.hw - 0.3 && ly < 2 * R + r) for (let k = -1; k <= 1; k += 2) {
        const wz = lz - w.wb * k, wy = ly - R, d = Math.hypot(wz, wy); if (d > R + r || d < 0.02) continue; const ny = wy / d, nz = wz / d, t = v * ny * 1.0, dn = -v * nz;      // (skin over the hub: +z on top, down in front)
        j = touch(b, rx, ry, rz, nz * s, ny, nz * c, R + r - d, sx + t * s, dn, sz + t * c, w.im * 0.5, 0.75, 0, h);
        if (ny < -0.45 && j > 0) { b.crush += h * 2.5; w.bump = Math.max(w.bump || 0, Math.min(1, Math.abs(v) / 8)); } take(b, w, s, c); return j;
      }
    }
    const d = CBZ.carStrike.core.query(S, lx, ly, lz, _Q); if (d > r) return 0; let nx = _Q.nx, ny = _Q.ny, nz = _Q.nz; if (ly < S.yb + 0.02 && lz < S.zf - 0.1 && lz > S.zr + 0.1 && ax < S.hw) { nx = 0; ny = -1; nz = 0; }
    const rv = Math.hypot(b.vx - sx, b.vz - sz); j = touch(b, rx, ry, rz, nx * c + nz * s, ny, -nx * s + nz * c, Math.min(0.14, r - d), sx, 0, sz, w.im, 0.32, 0.12, h); if (!j) return 0; take(b, w, s, c);
    if (j * b.im > w.hit) { w.hit = j * b.im; w.hv = rv; w.px = px; w.py = py; w.pz = pz; w.lx = lx; w.lz = lz; w.nx = nx * c + nz * s; w.nz = -nx * s + nz * c; w.ny = ny; w.b = b; }
    return j;
  }
  const take = function (b, w, s, c) { w.lost -= (_f[0] * s + _f[2] * c) * w.im; };

  /* ---- THE WORLD ---------------------------------------------------------- */
  function around(b) {
    const g = b.g, F = b.o.floor || CBZ.floorAt, R = b.R, ex = R[0] * b.hx, ez = R[6] * b.hx; if (F) { g[1] = +F(b.x, b.z) || 0; g[0] = +F(b.x - ex, b.z - ez) || 0; g[2] = +F(b.x + ex, b.z + ez) || 0;  for (const k of [0, 2]) if (Math.abs(g[k] - g[1]) > 0.7) g[k] = g[1]; }
    b.cols.length = 0; if (!CBZ.queryCollidersNear) return; const L = CBZ.queryCollidersNear(b.x, b.z, b.size + Math.hypot(b.vx, b.vz) * 0.05 + 0.2, Q0);
    for (let i = 0; i < L.length && b.cols.length < 12; i++) { const c = L[i]; if (!c || c.minX == null || c.pushProp || c._rb || c._loose || c.doorLeaf && b.o.pins || c.y1 != null && c.y1 < b.g[1] + 0.12 || c.y0 != null && c.y0 > b.y + b.size) continue; if (c.ref && c.ref.userData && c.ref.userData.carStyle) continue; b.cols.push(c); }
    /* A roof, a step, a wall's top that is under it already carries it. (physics.js surfaceTopAt was asked, and counted the barrier's
       own box: whatever was thrown up stood on itself, higher every frame, and hung there eight metres up for five seconds.) */
    const low = b.y - Math.abs(R[3]) * b.hx - Math.abs(R[4]) * b.hy - Math.abs(R[5]) * b.hz + 0.15; let top = g[1];
    for (const c of b.cols) if (c.y1 != null && c.y1 > top && c.y1 < low && !c.yaw && b.x > c.minX && b.x < c.maxX && b.z > c.minZ && b.z < c.maxZ) top = c.y1; if (top > g[1]) g[0] = g[1] = g[2] = top;
  }
  const Q0 = [];
  function onWall(b, c, h, rx, ry, rz) {
    const px = b.x + rx, py = b.y + ry, pz = b.z + rz, r = b.rad; if (c.y1 != null && (py > c.y1 || py < c.y0)) return;
    let cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2, hw = (c.maxX - c.minX) / 2, hd = (c.maxZ - c.minZ) / 2, co = 1, si = 0; if (c.yaw && c.hw != null) { cx = c.cx != null ? c.cx : cx; cz = c.cz != null ? c.cz : cz; hw = c.hw; hd = c.hd; co = Math.cos(c.yaw); si = Math.sin(c.yaw); }
    const dx = px - cx, dz = pz - cz, lx = dx * co - dz * si, lz = dx * si + dz * co, ox = hw + r - Math.abs(lx), oz = hd + r - Math.abs(lz); if (ox <= 0 || oz <= 0) return;
    let nx = 0, nz = 0, d; if (ox < oz) { nx = lx < 0 ? -1 : 1; d = ox; } else { nz = lz < 0 ? -1 : 1; d = oz; } if (d > 0.5) return;      // (it stood in it from the start: a fence's own post)
    touch(b, rx, ry, rz, nx * co + nz * si, 0, -nx * si + nz * co, Math.min(0.1, d), 0, 0, 0, 0, 0.4, 0.2, h);
  }
  // held at a point (a hinge): what it does there it has to give up, all of it; twice round, for the two hinges of a door pull at each other
  function pinned(b, h) {
    const R = b.R; for (let k = 0; k < 2; k++) for (const n of b.o.pins) {
      if (!n.on) continue; const p = n.p, rx = R[0] * p[0] + R[1] * p[1] + R[2] * p[2], ry = R[3] * p[0] + R[4] * p[1] + R[5] * p[2], rz = R[6] * p[0] + R[7] * p[1] + R[8] * p[2];
      for (let e = 0; e < 3; e++) {
        const ex = e === 0 ? 1 : 0, ey = e === 1 ? 1 : 0, ez = e === 2 ? 1 : 0, off = e === 0 ? b.x + rx - n.x : e === 1 ? b.y + ry - n.y : b.z + rz - n.z, v = e === 0 ? b.vx + b.wy * rz - b.wz * ry : e === 1 ? b.vy + b.wz * rx - b.wx * rz : b.vz + b.wx * ry - b.wy * rx;
        const j = (Math.max(-3, Math.min(3, -off * 0.25 / h)) - v) / give(b, rx, ry, rz, ex, ey, ez); push(b, rx, ry, rz, ex * j, ey * j, ez * j);
      }
    }
  }
  // a of b's points against the thin body of o
  function onBody(b, o, h, rx, ry, rz) {
    if (b.o.pins && o.o.pins && b.o.owner === o.o.owner) return;      // (the two leaves of one door open side by side)
    const R = o.R, dx = b.x + rx - o.x, dy = b.y + ry - o.y, dz = b.z + rz - o.z, lx = R[0] * dx + R[3] * dy + R[6] * dz, ly = R[1] * dx + R[4] * dy + R[7] * dz; if (Math.abs(lx) > o.hx + b.rad || Math.abs(ly) > o.hy + b.rad) return;
    const lz = R[2] * dx + R[5] * dy + R[8] * dz, t = b.rad + (o.flat ? 0.02 : Math.min(o.hz, 0.05)) + 0.015, d = t - Math.abs(lz); if (d <= 0) return; const s = lz < 0 ? -1 : 1, nx = R[2] * s, ny = R[5] * s, nz = R[8] * s;
    const ux = o.vx + o.wy * dz - o.wz * dy, uy = o.vy + o.wz * dx - o.wx * dz, uz = o.vz + o.wx * dy - o.wy * dx, j = touch(b, rx, ry, rz, nx, ny, nz, Math.min(0.05, d), ux, uy, uz, o.awake ? give(o, dx, dy, dz, nx, ny, nz) : 0, 0.35, 0.05, h);
    if (j > 0) { if (!o.awake && j * o.im > 0.35) wake(o, null, "struck"); if (o.awake) push(o, dx, dy, dz, -_f[0], -_f[1], -_f[2]); }
  }
  function hold(l, h) {      // a hook: the two points stay together, until it is pulled open
    const a = l.a, b = l.b, A = a.R, B = b.R, p = l.pa, q = l.pb, ax = A[0] * p[0] + A[1] * p[1] + A[2] * p[2], ay = A[3] * p[0] + A[4] * p[1] + A[5] * p[2], az = A[6] * p[0] + A[7] * p[1] + A[8] * p[2], bx = B[0] * q[0] + B[1] * q[1] + B[2] * q[2], by = B[3] * q[0] + B[4] * q[1] + B[5] * q[2], bz = B[6] * q[0] + B[7] * q[1] + B[8] * q[2];
    const dx = b.x + bx - a.x - ax, dy = b.y + by - a.y - ay, dz = b.z + bz - a.z - az, d = Math.hypot(dx, dy, dz), slack = Math.max(0.06, l.d0 + 0.03); if (d < slack) return; if (d > slack + 0.2) { l.on = false; STAT.opened = (STAT.opened | 0) + 1; return; }
    if (!a.awake) wake(a, null, "pulled"); if (!b.awake) wake(b, null, "pulled"); if (!a.awake || !b.awake) return;
    const nx = dx / d, ny = dy / d, nz = dz / d, v = (b.vx + b.wy * bz - b.wz * by - a.vx - a.wy * az + a.wz * ay) * nx + (b.vy + b.wz * bx - b.wx * bz - a.vy - a.wz * ax + a.wx * az) * ny + (b.vz + b.wx * by - b.wy * bx - a.vz - a.wx * ay + a.wy * ax) * nz, want = -Math.min(3, (d - slack) * 0.2 / h); if (v <= want) return;
    const j = Math.min(2600 * h, (v - want) / (give(a, ax, ay, az, nx, ny, nz) + give(b, bx, by, bz, nx, ny, nz))); push(a, ax, ay, az, nx * j, ny * j, nz * j); push(b, bx, by, bz, -nx * j, -ny * j, -nz * j);
  }

  /* ---- PEOPLE ------------------------------------------------------------- */
  function onPeople(b) {
    const v = Math.hypot(b.vx, b.vz); if (v < 2.2 || b.knock > 0 || !CBZ.body) return; const R = b.R, see = function (p, me) {
      if (!p || p.dead || !p.pos || p.inCar || p.ko > 0 || me && (p.driving || p._aircraft)) return; const dx = p.pos.x - b.x, dz = p.pos.z - b.z; if (dx * dx + dz * dz > (b.size + 0.4) * (b.size + 0.4)) return;
      for (let i = 0; i < b.n; i++) { const a = b.p, k = i * 3, x = R[0] * a[k] + R[1] * a[k + 1] + R[2] * a[k + 2] - dx, y = b.y + R[3] * a[k] + R[4] * a[k + 1] + R[5] * a[k + 2] - (p.pos.y || 0), z = R[6] * a[k] + R[7] * a[k + 1] + R[8] * a[k + 2] - dz; if (y < 0.05 || y > 1.75 || x * x + z * z > 0.12) continue;
        const d = { x: b.vx / v, z: b.vz / v }; b.knock = 0.12; if (v > 3.2) { try { CBZ.body.knockdown(p, { dir: d, force: Math.min(7, v * 0.6), t: 1.4 + rnd() * 1.6, fall: { ko: false }, forceDown: !!me }); } catch (e) {} if (!me && v > 9 && p.hp != null) p.hp = Math.max(1, p.hp - v * 2); } else if (CBZ.body.hit) { try { CBZ.body.hit(p, { dir: d, force: v }); } catch (e) {} }
        b.vx *= 0.86; b.vz *= 0.86; return; }
    };
    for (const p of CBZ.cityPeds || []) see(p); for (const c of CBZ.cityCops || []) see(c); see(CBZ.city && CBZ.city.playerActor || null, true);
    const ST = CBZ.crowds; if (ST && ST.knockNear) ST.knockNear(b.x, b.z, b.hx * 0.8, { fromX: b.x - b.vx, fromZ: b.z - b.vz, y: b.y - b.hy });
  }
  // a man thrown or run into it moves it (it stands: asked of those who are off their feet, near what is near you)
  const FLY = new WeakMap(); let flyT = 0;
  function thrown(dt) {
    if ((flyT -= dt) > 0) return; flyT = 0.05; const see = function (p) { if (!p || !p.pos || !(p.dead || p.ko > 0 || p._ragSlot != null)) return; let q = FLY.get(p); if (!q) FLY.set(p, q = { x: p.pos.x, z: p.pos.z, t: 0 }); const G = p._ragSlot != null && CBZ.ragdollPoints ? CBZ.ragdollPoints(p) : null, x = G && isFinite(G[9]) ? G[9] : p.pos.x, z = G && isFinite(G[11]) ? G[11] : p.pos.z, T = (CBZ.now || 0) / 1000, h = T - q.t, vx = (x - q.x) / Math.max(0.02, h), vz = (z - q.z) / Math.max(0.02, h), ok = h < 0.2; q.x = x; q.z = z; q.t = T; const v = Math.hypot(vx, vz); if (!ok || v < 1.5 || v > 40) return;
      near(x, z, 1.4, function (b) { const R = b.R, dx = x - b.x, dz = z - b.z, n = R[2] * dx + R[8] * dz, a = R[0] * dx + R[6] * dz; if (Math.abs(a) > b.hx + 0.3 || Math.abs(n) > 0.55 || b.flat) return; if (wake(b, null, "body")) push(b, R[0] * a, 0.25, R[6] * a, vx * 22, 0, vz * 22); }); };
    for (const p of CBZ.cityPeds || []) see(p); for (const c of CBZ.cityCops || []) see(c);
  }
  function near(x, z, r, fn) { const n = Math.ceil(r / CELL + 0.2), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), hit = []; for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) { const a = GRID.get((gx + i) * 100003 + gz + k); if (a) for (const b of a) if (Math.hypot(b.x - x, b.z - z) < r + b.size) hit.push(b); } hit.forEach(fn); }
  function blast(x, y, z, R, power) {
    const r = R * 2.2; near(x, z, r, function (b) {
      if (!b.used) stand(b); const dx = b.x - x, dy = b.y + 0.5 - y, dz = b.z - z, d = Math.max(0.6, Math.hypot(dx, dy, dz)), k = Math.max(0, 1 - d / r); if (k <= 0) return;
      const face = Math.abs((b.R[2] * dx + b.R[8] * dz) / d), v = Math.min(16, 10 * Math.sqrt(power || 1) * k * k * (0.45 + 0.75 * face) * Math.sqrt(18 / b.m)); if (v < 0.7) return;
      if (wake(b, { vx: dx / d * v, vy: Math.min(9, v * 0.4 + 0.8), vz: dz / d * v }, "blast")) { const s = (rnd() - 0.5) * 2 * b.hx, u = (rnd() - 0.3) * b.hy; push(b, b.R[0] * s + b.R[1] * u, b.R[3] * s + b.R[4] * u, b.R[6] * s + b.R[7] * u, dx / d * v * b.m * 0.5, 0, dz / d * v * b.m * 0.5); b.wx += dz / d * v * (rnd() - 0.25) * 0.8; b.wz -= dx / d * v * (rnd() - 0.25) * 0.8; if (v > 8 && b.o.bend) b.o.bend(b, v, false); }
    });
  }

  /* ---- THE STEP ----------------------------------------------------------- */
  function step(dt) {
    frame++; if (!ALL.size) return; dt = Math.min(0.05, dt || 0); if (!(dt > 0)) return; const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    takeCars(); thrown(dt); tidy(dt);
    // what drives touches what stands: woken before it is reached, and only if it will be reached
    for (const w of CARS) { w.near = false; if (w.go < 0.004 && !AWAKE.length) continue; near((w.x + w.ox) / 2, (w.z + w.oz) / 2, w.len + w.go + 1.5, function (b) { w.near = true; if (b.awake) return; if (!b.used) stand(b); if (!(w.go > 0.004) || !reaches(b, w)) return; if (!b.used && b.obj && !inScene(b.obj)) { remove(b); return; } if (b.o.ready && !b.used && !b.o.ready()) return;      // (a world that was torn down took it along)
      // (it holds against somebody who only rolls up to it)
      if (!b.used && b.o.stops && w.go / dt < b.o.stops) { const c = w.c; c.v = 0; if (c.vx != null) c.vx = c.vz = 0; c.pos.x = w.x = w.ox; c.pos.z = w.z = w.oz; if (c.group && c.group.position !== c.pos) { c.group.position.x = w.ox; c.group.position.z = w.oz; } w.go = 0; return; }
      wake(b, null, "car", w); }); if (AWAKE.length && !w.near) for (const b of AWAKE) if (Math.hypot(b.x - w.x, b.z - w.z) < w.len + b.size + w.go + 1) { w.near = true; break; } w.hit = 0; w.bump = 0; w.b = null; }
    if (!AWAKE.length) return;
    let top = 3; for (const b of AWAKE) top = Math.max(top, Math.hypot(b.vx, b.vy, b.vz) + Math.hypot(b.wx, b.wy, b.wz) * b.hx); for (const w of CARS) if (w.near) top = Math.max(top, w.go / dt * 1.15);
    const N = Math.max(3, Math.min(PHONE ? 10 : AWAKE.length > 24 ? 10 : 20, Math.ceil(top * dt / 0.05))), h = dt / N; for (const b of AWAKE) around(b);
    for (let s = 0; s < N; s++) {
      const u = (s + 1) / N; for (const w of CARS) if (w.near) { const H = w.oh + w.dh * u; w.sn = Math.sin(H); w.cs = Math.cos(H); w.cx = w.ox + (w.x - w.ox) * u; w.cz = w.oz + (w.z - w.oz) * u; }
      for (let a = 0; a < AWAKE.length; a++) one(AWAKE[a], u, h, dt, a);
      for (let a = 0; a < AWAKE.length; a++) for (const l of AWAKE[a].links) if (l.on && l.f !== frame * 64 + s) { l.f = frame * 64 + s; hold(l, h); }
    }
    STAT.steps += N; for (const w of CARS) if (w.near) told(w);
    for (let i = AWAKE.length - 1; i >= 0; i--) {
      const b = AWAKE[i]; if (!b) continue; b.t += dt; b.knock -= dt; b.snagT = b.snagT > 0 ? b.snagT - dt : 0; b.spark -= dt; b.ring -= dt; if (b.crush > 0.12 && !b.flat && b.o.bend) { b.flat = true; b.o.bend(b, 0, true); } onPeople(b); if (b.o.tick) b.o.tick(b, dt);
      if (b.y < b.g[1] - 3 || b.y > 900) { b.y = b.g[1] + b.rad; b.vy = 0; } const v = Math.hypot(b.vx, b.vy, b.vz) + Math.hypot(b.wx, b.wy, b.wz) * 0.6; b.still = v < 0.16 ? b.still + dt : 0; if (b.still > 0.35 || b.t > 25) sleep(b); else if (b.o.draw) { file(b); b.o.draw(b); }
    }
    const ms = t0 ? performance.now() - t0 : 0; STAT.ms = STAT.ms * 0.95 + ms * 0.05; STAT.worst = Math.max(STAT.worst, ms);
  }
  // a foot that slides over a road does not slide for long: a joint, a kerb, a cat's eye has it for a moment, and the rest of it goes over
  function snag(b, i) { b.snagP = i; b.snagT = 0.04 + 0.1 * rnd(); return true; }
  /* ---- A THING THAT IS HIT AND FLIES AS ITSELF: take(obj, o): an Object3D standing in the world (a cone, a board on two
     legs, a plastic barrier) gets a body from its own box and is the body's from now on. o { mass, steel, cone, keep s } */
  function inScene(o) { for (let i = 0; o && i < 40; i++) { if (o === CBZ.scene || o.isScene) return true; o = o.parent; } return false; }
  const TAKEN = []; let _bx = null, _sz, _ce, _mb, _mi;
  function maths() { if (_bx) return; const T = window.THREE; _bx = new T.Box3(); _sz = new T.Vector3(); _ce = new T.Vector3(); _mb = new T.Matrix4(); _mi = new T.Matrix4(); }
  function poseOf(b, out) { const R = b.R; return out.set(R[0], R[1], R[2], b.x, R[3], R[4], R[5], b.y, R[6], R[7], R[8], b.z, 0, 0, 0, 1); }
  // the thing follows the body, as it stood to it when they were joined
  function join(b, obj) { obj.updateWorldMatrix(true, false); const T = new window.THREE.Matrix4(); T.copy(_mi.copy(poseOf(b, _mb)).invert()).multiply(obj.matrixWorld); const root = CBZ.scene, was = { parent: obj.parent, p: obj.position.clone(), q: obj.quaternion.clone(), s: obj.scale.clone() }; if (obj.parent !== root) { if (obj.parent) obj.parent.remove(obj); root.add(obj); } obj.matrixAutoUpdate = false; obj.userData.dynamic = true; obj.visible = true;
    b.o.draw = function () { obj.matrix.multiplyMatrices(poseOf(b, _mb), T); obj.matrixWorldNeedsUpdate = true; }; b.o.draw(); return function () { obj.matrixAutoUpdate = true; if (obj.parent) obj.parent.remove(obj); if (was.parent) was.parent.add(obj); obj.position.copy(was.p); obj.quaternion.copy(was.q); obj.scale.copy(was.s); }; }
  function take_(obj, o) {
    if (!obj || !window.THREE || !CBZ.scene) return null; maths(); o = o || {}; obj.updateWorldMatrix(true, true); const e = obj.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]);
    // (its box in its own heading)
    _mi.makeRotationY(-yaw); _bx.makeEmpty(); obj.traverse(function (m) { if (!m.isMesh || !m.geometry) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const q = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(_mi); _bx.union(q); }); if (_bx.isEmpty()) return null; _bx.getSize(_sz); _bx.getCenter(_ce); _ce.applyMatrix4(_mb.makeRotationY(yaw));
    const x = _sz.x / 2, y = _sz.y / 2, z = _sz.z / 2, P = []; for (const a of [-1, 1]) for (const c of [-1, 1]) { P.push([a * x, -y, c * z]); if (!o.cone) P.push([a * x, y, c * z]); } if (o.cone) P.push([0, y, 0], [x * 0.5, 0, 0], [-x * 0.5, 0, 0], [0, 0, z * 0.5], [0, 0, -z * 0.5]); else { P.push([x, 0, 0], [-x, 0, 0], [0, 0, z], [0, 0, -z]); if (x > 0.5) P.push([0, y, 0], [0, -y, 0]); }
    const at = { x: _ce.x, y: _ce.y, z: _ce.z, yaw: yaw }, b = add({ half: [x, y, z], mass: o.mass || 6, points: P, rad: 0.02, steel: !!o.steel, at: function () { return at; } }), r = { b: b, obj: obj, t: 0 };
    // (stay: it stands there for somebody who clears it away himself: letGo)
    if (o.stay) { b.obj = obj; b.o.woke = function (q, first) { if (first) join(b, obj); }; return b; }
    join(b, obj); TAKEN.push(r);
    b.o.rest = function () { if (o.rest) o.rest(b, obj); }; CBZ.unseenThin(TAKEN, PHONE ? 14 : 48, lies, drop); return b;
  }
  const lies = function (r) { const b = r.b, s = Math.max(b.hx, b.size || 0, 0.3); return r.obj.parent && { x: b.x, y: b.y - Math.min(s, 0.5), z: b.z, r: s, h: 1 }; };      // (for core/sight.js)
  function letGo(b) { if (!b || b.dead) return; remove(b); if (b.obj && b.obj.parent) b.obj.parent.remove(b.obj); }
  function drop(r) { const i = TAKEN.indexOf(r); if (i >= 0) TAKEN.splice(i, 1); remove(r.b); if (r.obj.parent) r.obj.parent.remove(r.obj); }
  /* ---- A BOOM ACROSS A ROAD: boom(o): it stands on its post, a driver who comes at it faster than a walk has it off at the
     hinge and it goes with him; slower, it stops him. o { node (what turns), len, dir() -> [x, z] from the post, at() -> its
     hinge {x, y, z}, down() is it across the road, off(car) it is gone: take its wall away, mended() it is back } */
  const BOOMS = [];
  function boom(o) {
    maths(); const n = Math.max(4, Math.round(o.len / 0.9)), P = []; for (let i = 0; i <= n; i++) P.push([-o.len / 2 + i * o.len / n, 0, 0]);
    const at = function () { const p = o.at(), d = o.dir(); return { x: p.x + d[0] * o.len / 2, y: p.y, z: p.z + d[1] * o.len / 2, yaw: Math.atan2(-d[1], d[0]) }; };
    const b = add({ half: [o.len / 2, 0.06, 0.06], mass: o.mass || 24, points: P, rad: 0.06, steel: true, at: at, ready: function () { return !o.down || o.down(); }, stops: 3.2 }); const r = { b: b, o: o, t: 0, back: null }; b.obj = o.node; BOOMS.push(r); if (BOOMS.length > 40) BOOMS.splice(0, 10);
    b.o.woke = function (q, first, how, w) { if (!first) return; r.t = 1e-3; r.back = join(b, o.node); if (o.off) o.off(w && w.c || null); }; return b;
  }
  let tidyT = 0;
  function tidy(dt) {
    if ((tidyT -= dt) > 0) return; tidyT = 1; const C = CBZ.camera && CBZ.camera.position; if (!C) return;
    for (const r of BOOMS) if (r.t > 0 && (r.t += 1) > 240 && !r.b.awake && Math.hypot(C.x - r.b.x, C.z - r.b.z) > 60) { const p = r.o.at(); if (!CBZ.unseen({ x: r.b.x, y: r.b.y - 0.5, z: r.b.z, r: r.o.len / 2, h: 1 }) || !CBZ.unseen({ x: p.x, y: p.y - 0.5, z: p.z, r: r.o.len, h: 1 })) continue; r.t = 0; r.back(); r.b.o.draw = null; reset(r.b); if (r.o.mended) r.o.mended(); }
    for (let i = TAKEN.length - 1; i >= 0; i--) { const r = TAKEN[i]; if (!r.b.awake && (r.t += 1) > 150 && Math.hypot(C.x - r.b.x, C.z - r.b.z) > 40 && CBZ.unseenAge(r, lies(r) || r.b)) drop(r); }
  }
  function reaches(b, w) {      // is any of its points inside the ground the car goes over in this frame (and a hand more)
    const S = w.S, s = Math.sin(w.h), c = Math.cos(w.h), back = w.go; for (let i = 0; i < b.n; i++) { const p = b.p, R = b.R, k = i * 3, x = b.x + R[0] * p[k] + R[1] * p[k + 1] + R[2] * p[k + 2] - w.x, y = b.y + R[3] * p[k] + R[4] * p[k + 1] + R[5] * p[k + 2] - w.y, z = b.z + R[6] * p[k] + R[7] * p[k + 1] + R[8] * p[k + 2] - w.z, lx = x * c - z * s, lz = x * s + z * c; if (Math.abs(lx) < S.hw + 0.12 && lz < S.zf + back + 0.12 && lz > S.zr - back - 0.12 && y < S.top && y > -0.5) return true; } return false;
  }
  function one(b, u, h, dt, a) {
    b.vy -= G * h; if (b.flat) { const R = b.R, k = R[5] < 0 ? -1 : 1, nx = R[2] * k, nz = R[8] * k; b.wx += nz * -26 * h; b.wz += nx * 26 * h; b.wx *= 1 - 5 * h; b.wz *= 1 - 5 * h; }      // (ironed out it lies on its broad side)
    const p = b.p, R = b.R, g = b.g; let ground = 0;
    for (let i = 0; i < b.n; i++) {
      const k = i * 3, X = p[k], Y = p[k + 1], Z = b.flat ? p[k + 2] * 0.12 : p[k + 2], rx = R[0] * X + R[1] * Y + R[2] * Z, ry = R[3] * X + R[4] * Y + R[5] * Z, rz = R[6] * X + R[7] * Y + R[8] * Z;
      const f = X / b.hx, fl = f < 0 ? g[1] + (g[0] - g[1]) * -f : g[1] + (g[2] - g[1]) * f, deep = fl + b.rad - b.y - ry;
      if (deep > 0) { const sl = Math.hypot(b.vx + b.wy * rz - b.wz * ry, b.vz + b.wx * ry - b.wy * rx), fall = -(b.vy + b.wz * rx - b.wx * rz); touch(b, rx, ry, rz, 0, 1, 0, Math.min(0.1, deep), 0, 0, 0, 0, sl > 1.8 && !b.flat && (b.snagP === i ? b.snagT > 0 : b.snagT <= 0 && rnd() < h * 16 && snag(b, i)) ? 3 : b.o.steel ? 0.42 : 0.6, 0.22, h); ground++; if (fall > 1.6) sound(b, fall); else if (sl > 3.2 && b.o.steel) scrape(b, b.x + rx, fl, b.z + rz, sl); }
      for (const w of CARS) if (w.near) onCar(b, w, u, h, dt, rx, ry, rz);
      for (const c of b.cols) onWall(b, c, h, rx, ry, rz);
      for (let j = 0; j < AWAKE.length; j++) { const o = AWAKE[j]; if (o !== b && Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < b.size + o.size + 0.4) onBody(b, o, h, rx, ry, rz); }
    }
    if (b.o.pins) pinned(b, h);
    const lim = 60, v = Math.hypot(b.vx, b.vy, b.vz); if (v > lim) { b.vx *= lim / v; b.vy *= lim / v; b.vz *= lim / v; } const wl = Math.hypot(b.wx, b.wy, b.wz); if (wl > 22) { b.wx *= 22 / wl; b.wy *= 22 / wl; b.wz *= 22 / wl; }
    if (ground > 2 && v < 0.7) { const k = 1 - 7 * h; b.vx *= k; b.vz *= k; b.wx *= k; b.wy *= k; b.wz *= k; }      // (steel on a road does not go on trembling)
    const dr = 1 - 0.05 * h, da = 1 - (ground ? 1.2 : 0.12) * h; b.vx *= dr; b.vz *= dr; b.wx *= da; b.wy *= da; b.wz *= da;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; const q = b.q, x = q[0], y = q[1], z = q[2], w = q[3], e = h * 0.5; q[0] += e * (b.wx * w + b.wy * z - b.wz * y); q[1] += e * (b.wy * w + b.wz * x - b.wx * z); q[2] += e * (b.wz * w + b.wx * y - b.wy * x); q[3] -= e * (b.wx * x + b.wy * y + b.wz * z); const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; axes(b);
  }

  /* ---- WHAT IT DOES TO THE CAR, WHAT ONE HEARS AND SEES -------------------- */
  function told(w) {
    const c = w.c; if (w.lost) { const v = +c.v || 0, k = w.lost; if (Math.abs(v) > 0.1) { c.v = Math.sign(v) * Math.max(0, Math.abs(v) + (v > 0 ? k : -k)); if (c.vx != null && c.vz != null) { const q = Math.abs(c.v / v); c.vx *= q; c.vz *= q; } } }
    if (w.bump && CBZ.carDyn && CBZ.carDyn.suspKick && c._susp && !(c._lbKick > CBZ.now)) { c._lbKick = (CBZ.now || 0) + 260; try { CBZ.carDyn.suspKick(c._susp, 0.9 * w.bump); } catch (e) {} }
    if (!(w.hit > 1.2) || !w.b) return; STAT.hits++; const b = w.b, v = w.hv, T = CBZ.now || 0; sound(b, w.hit, true); if (v > 6 && b.o.bend) b.o.bend(b, v, false);
    if (!b.o.steel || w.tank || v < 4 || T < (c._lbDent || 0)) return; c._lbDent = T + 160;
    if (CBZ.crashBurst && CBZ.crashBurst.scrape) try { CBZ.crashBurst.scrape(w.px, w.pz, w.py, v, b.vx * 0.5, b.vz * 0.5); } catch (e) {}
    // a lamp: where the barrier's end or its rail meets the corner of the car
    if (v > 7 && Math.abs(w.lx) > w.S.hw * 0.4 && Math.abs(w.lz) > w.len * 0.72 && w.py - w.y > 0.35 && CBZ.crashPhys && CBZ.crashPhys.newParts && CBZ.carDents && !(c.footW > 0)) try { const P = c._parts || (c._parts = CBZ.crashPhys.newParts()), bit = 1 << ((w.lx < 0 ? 1 : 0) | (w.lz < 0 ? 2 : 0)); if (!(P.lamps & bit)) { P.lamps |= bit; CBZ.carDents.show(c); if (CBZ.sfx) CBZ.sfx("glass", { volume: 0.5, ghost: true, dist: 6 }); } } catch (e) {}
    if (CBZ.cityCarImpact && !(c.footW > 0)) try { CBZ.cityCarImpact(c, { x: w.px, y: w.py, z: w.pz }, { x: -w.nx, y: -w.ny, z: -w.nz }, Math.min(9, 1.2 + v * 0.42), { r: 0.32, vel: { x: (w.x - w.ox) * 30, z: (w.z - w.oz) * 30 } }); } catch (e) {}
  }
  let heard = 0;
  function sound(b, v, car) { const T = CBZ.now || 0; if (b.o.quiet && !car || b.ring > 0 || T < heard || !CBZ.sfx) return; const P = CBZ.camera && CBZ.camera.position, d = P ? Math.hypot(P.x - b.x, P.z - b.z) : 0; if (d > 120) return; b.ring = car ? 0.09 : 0.14; heard = T + 28; try { CBZ.sfx(b.o.steel ? (car && v > 5 ? "car_metal" : "metal_hit") : "thud", { dist: d, volume: Math.min(1, 0.18 + v * 0.09), pitch: 0.8 + rnd() * 0.5, ghost: true }); } catch (e) {} }
  function scrape(b, x, y, z, v) { if (b.spark > 0) return; b.spark = PHONE ? 0.12 : 0.05; if (CBZ.crashBurst && CBZ.crashBurst.scrape) try { CBZ.crashBurst.scrape(x, z, y + 0.03, v, b.vx * 0.6, b.vz * 0.6); } catch (e) {} }

  if (CBZ.onUpdate) CBZ.onUpdate(38.2, step);
  /* A SHOT THAT MEETS ONE rings and gives it a push where it struck. (All the marks a bullet leaves go through one call.) */
  let wired = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(0.33, function () {
    if (wired || !CBZ.bulletImpact) return; wired = 1; const f = CBZ.bulletImpact;
    CBZ.bulletImpact = function (p, n) { const r = f.apply(this, arguments); if (p && ALL.size && isFinite(p.x)) near(p.x, p.z, 0.4, function (b) {
      if (b.flat) return; if (!b.used) stand(b); const R = b.R, dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z; if (Math.abs(R[0] * dx + R[3] * dy + R[6] * dz) > b.hx + 0.1 || Math.abs(R[1] * dx + R[4] * dy + R[7] * dz) > b.hy + 0.1 || Math.abs(R[2] * dx + R[5] * dy + R[8] * dz) > b.hz + 0.15) return;
      sound(b, 2.5); if (n && isFinite(n.x) && b.m < 40 && wake(b, null, "shot")) push(b, dx, dy, dz, -n.x * 3.2, 0, -n.z * 3.2); }); return r; };
    for (const k in f) CBZ.bulletImpact[k] = f[k];
  });
  // its owner has shifted it (somebody walks it along): where it is now
  function moved(b, dx, dz) { if (b.used) { b.x += dx; b.z += dz; } else stand(b); file(b); }
  CBZ.looseBody = { add: add, moved: moved, turned: axes, take: take_, letGo: letGo, boom: boom, remove: remove, reset: reset, link: link, unlink: unlink, wake: wake, blast: blast, near: near, step: step, awake: AWAKE,
    // a push at a place in the world (a bullet, a kick)
    shove: function (b, x, y, z, jx, jy, jz) { if (!wake(b, null, "shove")) return false; push(b, x - b.x, y - b.y, z - b.z, jx, jy, jz); return true; },
    stats: function () { return Object.assign({ bodies: ALL.size, awake: AWAKE.length }, STAT); } };
})();
