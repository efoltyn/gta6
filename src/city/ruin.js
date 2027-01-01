/* WHAT IS LEFT OF A HOUSE. CBZ.ruinMesh(h) builds one, in metres, for one fallen building (city/demolition.js CBZ.ruins).

   It was one lump of coloured triangles, stretched over every plot alike: a rug. A house that has been hit is something else, and one
   knows it from a mile off by its edge: the corners stand, the middle is gone. So:

     the walls     what still stands of them, highest at the corners, broken off course by course, holes where the windows were.
                   Its own colour outside; plaster and soot inside
     the floors    slabs lying on each other at all angles, the iron standing out of where they broke
     the joists    snapped, some black
     the heap      bricks, lumps and dust, thousands of them painted, some hundreds real; steepest against the walls, and spilled out of
                   the gaps over the pavement

   h: { x, y, z, yaw, w, d (half the heap), h, bw, bd (half the house), st (storeys), fh, wall (THREE.Color), seed, stood 0..1 }
   Two draws; about nine thousand triangles, a third of that on a phone. Everything falls out of the seed: the same on every machine. */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const PHONE = CBZ.deviceClass === "phone", PI = Math.PI;
  let MATS = null;
  const rngOf = function (s) { s = (s | 0) || 1; return function () { s = (s + 0x6d2b79f5) | 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  function canvas(n) { const c = document.createElement("canvas"); c.width = c.height = n; return c; }
  /* the heap from close by: three metres of it. Dust first, then lumps from small to large, each with its lit side, its dark side and
     the shadow it throws; the picture goes on over its own edge */
  function heapPic() {
    const n = PHONE ? 256 : 512, c = canvas(n), x = c.getContext("2d"), R = rngOf(4711), k = n / 512; x.fillStyle = "#77736b"; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 5200; i++) { const v = 60 + R() * 130; x.fillStyle = "rgba(" + (v | 0) + "," + (v * 0.96 | 0) + "," + (v * 0.9 | 0) + ",.35)"; const s = (1 + R() * 3) * k; x.fillRect(R() * n, R() * n, s, s); }
    const lump = function (cx, cy, r, rgb, brick) {
      const m = brick ? 4 : 5 + (R() * 3 | 0), a0 = R() * 6.28, P = []; if (brick) for (const q of [[-1, -.5], [1, -.5], [1, .5], [-1, .5]]) { const u = q[0] * r + (R() - .5) * r * .3, v = q[1] * r + (R() - .5) * r * .2; P.push([u * Math.cos(a0) - v * Math.sin(a0), u * Math.sin(a0) + v * Math.cos(a0)]); }
      else for (let i = 0; i < m; i++) { const a = a0 + i / m * 6.28 + (R() - .5) * .5, q = r * (.65 + .5 * R()); P.push([Math.cos(a) * q, Math.sin(a) * q]); }
      const path = function (dx, dy, f) { x.beginPath(); P.forEach(function (p, i) { const X = cx + p[0] * f + dx, Y = cy + p[1] * f + dy; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.closePath(); };
      const col = function (f) { return "rgb(" + rgb.map(function (v) { return Math.min(255, v * f) | 0; }).join() + ")"; };
      path(r * .22, r * .3, 1.12); x.fillStyle = "rgba(14,12,10,.62)"; x.fill(); path(0, 0, 1); x.fillStyle = col(.62); x.fill(); path(-r * .1, -r * .16, .8); x.fillStyle = col(1.0); x.fill(); path(-r * .2, -r * .28, .4); x.fillStyle = col(1.16); x.fill();
    };
    const all = function (cx, cy, r, rgb, b) { const s = R; for (const dx of [0, -n, n]) for (const dy of [0, -n, n]) if (cx + dx > -r * 2 && cx + dx < n + r * 2 && cy + dy > -r * 2 && cy + dy < n + r * 2) lump(cx + dx, cy + dy, r, rgb, b); return s; };
    for (let i = 0; i < 1500; i++) {
      const t = i / 1500, r = (2.2 + t * t * 13 * (.5 + R())) * k, q = R(), v = 130 + R() * 80;
      all(R() * n, R() * n, r, q < .34 ? [v * .98, v * .66, v * .52] : q < .42 ? [v * .38, v * .36, v * .34] : q < .47 ? [v * .72, v * .56, v * .38] : [v, v * .97, v * .91], q < .34 || q > .9);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.name = "ruin heap"; return t;
  }
  // courses of bricks with the plaster half gone, neutral: the house gives it its colour
  function wallPic() {
    const n = 256, c = canvas(n), x = c.getContext("2d"), R = rngOf(99); x.fillStyle = "#8d8880"; x.fillRect(0, 0, n, n);
    for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const v = 176 + R() * 74; x.fillStyle = "rgb(" + [v, v * .97, v * .93].map(Math.round) + ")"; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); x.fillStyle = "rgba(0,0,0,.16)"; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 12, 30, 3); }
    for (let i = 0; i < 700; i++) { x.fillStyle = "rgba(" + (R() < .5 ? "20,17,14," : "240,232,218,") + (.04 + .14 * R()) + ")"; x.fillRect(R() * n, R() * n, 1 + R() * 7, 1 + R() * 5); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.name = "ruin wall"; return t;
  }
  function mats() {
    return MATS || (MATS = [new THREE.MeshLambertMaterial({ map: heapPic(), vertexColors: true, name: "ruin-rubble" }), new THREE.MeshLambertMaterial({ map: wallPic(), vertexColors: true, name: "ruin-parts" })], MATS.forEach(function (m) { m.color.setScalar(BRIGHT); }), MATS);
  }
  CBZ.ruinMats = mats;
  /* ONE BENCH, FLAT. A ruin was put together out of little lists, one to a corner, a colour, a pair of numbers: seventy
     thousand of them a ruin and six milliseconds of a fast machine, several in one frame when a street comes down, and the
     collector's heap grew by that much and stayed so. Everything is numbers in the same few arrays now, made once; the
     finished piece takes a copy of its own length (a corner is 27 bytes: it was 44), and a ruin nobody has in the picture
     is made in steps.
     (a colour is kept as a share of BRIGHT, which the materials give back: the dust of a white house is over one) */
  const BRIGHT = 1.25;
  function Sink() { this.n = 0; this.P = new Float32Array(0); this.N = new Int8Array(0); this.U = new Float32Array(0); this.K = new Uint8Array(0); }
  Sink.prototype.room = function (more) {
    const need = this.n + more; if (need * 3 <= this.P.length) return; const c = Math.max(need, Math.ceil(this.P.length / 3 * 1.6), 6000);
    for (const q of [["P", 3], ["N", 4], ["U", 2], ["K", 3]]) { const a = new this[q[0]].constructor(c * q[1]); a.set(this[q[0]]); this[q[0]] = a; }
  };
  const byte = function (v) { v = v / BRIGHT * 255 + .5; return v > 255 ? 255 : v; };
  Sink.prototype.put = function (x, y, z, nx, ny, nz, u, v, r, g, b) {
    const n = this.n++, i = n * 3, k = n * 4, P = this.P, N = this.N, K = this.K; P[i] = x; P[i + 1] = y; P[i + 2] = z; N[k] = Math.round(nx * 127); N[k + 1] = Math.round(ny * 127); N[k + 2] = Math.round(nz * 127);
    this.U[n * 2] = u; this.U[n * 2 + 1] = v; K[i] = byte(r); K[i + 1] = byte(g); K[i + 2] = byte(b);
  };
  Sink.prototype.tri = function (ax, ay, az, bx, by, bz, cx, cy, cz, ua, va, ub, vb, uc, vc, r, g, b) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, l = Math.hypot(X, Y, Z) || 1, nx = X / l, ny = Y / l, nz = Z / l;
    this.room(3); this.put(ax, ay, az, nx, ny, nz, ua, va, r, g, b); this.put(bx, by, bz, nx, ny, nz, ub, vb, r, g, b); this.put(cx, cy, cz, nx, ny, nz, uc, vc, r, g, b);
  };
  Sink.prototype.quad = function (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1, r, g, b) {
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, u0, v0, u1, v0, u1, v1, r, g, b); this.tri(ax, ay, az, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1, u0, v1, r, g, b);
  };
  Sink.prototype.geo = function () {
    const n = this.n, g = new THREE.BufferGeometry(), set = function (k, a, s, unit) { g.setAttribute(k, new THREE.BufferAttribute(a.slice(0, n * s), s, unit)); };
    set("position", this.P, 3, false); set("normal", this.N, 4, true); set("uv", this.U, 2, false); set("color", this.K, 3, true); g.computeBoundingSphere(); return g;
  };
  Sink.prototype.start = function () { this.n = 0; return this; };
  // a prism of any outline, turned and set down: a slab, a joist. L: its outline, n corners, two numbers each
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
  const OL = new Float64Array(16), TOP = new Float64Array(24), BOT = new Float64Array(24), BAR = new Float64Array(12), V8 = new Float64Array(24);
  const at3 = function (u, v, w, A, i) { _v.set(u, v, w).applyMatrix4(_m); A[i] = _v.x; A[i + 1] = _v.y; A[i + 2] = _v.z; };
  function prism(S, L, n, t, x, y, z, rx, ry, rz, r, g, b, er, eg, eb) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); const T = TOP, B = BOT;
    for (let i = 0; i < n; i++) { at3(L[i * 2], t / 2, L[i * 2 + 1], T, i * 3); at3(L[i * 2], -t / 2, L[i * 2 + 1], B, i * 3); }
    for (let i = 1; i + 1 < n; i++) {
      const p = i * 3, q = p + 3, u0 = L[0] * .5, v0 = L[1] * .5, u1 = L[i * 2] * .5, v1 = L[i * 2 + 1] * .5, u2 = L[i * 2 + 2] * .5, v2 = L[i * 2 + 3] * .5;
      S.tri(T[0], T[1], T[2], T[q], T[q + 1], T[q + 2], T[p], T[p + 1], T[p + 2], u0, v0, u2, v2, u1, v1, r, g, b); S.tri(B[0], B[1], B[2], B[p], B[p + 1], B[p + 2], B[q], B[q + 1], B[q + 2], u0, v0, u1, v1, u2, v2, r * .7, g * .7, b * .7);
    }
    for (let i = 0; i < n; i++) { const p = i * 3, q = (i + 1) % n * 3; S.quad(B[q], B[q + 1], B[q + 2], B[p], B[p + 1], B[p + 2], T[p], T[p + 1], T[p + 2], T[q], T[q + 1], T[q + 2], 0, 0, .5, .1, er, eg, eb); }
  }
  const IRON = [.24, .13, .08];
  function bar(S, ax, ay, az, bx, by, bz, r) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1, h = Math.hypot(dx, dz) || 1e-6, sx = -dz / h * r, sz = dx / h * r, ux = -dx * dy / l / h * r, uy = h / l * r, uz = -dz * dy / l / h * r, C = BAR;
    C[0] = sx + ux; C[1] = uy; C[2] = sz + uz; C[3] = ux - sx; C[4] = uy; C[5] = uz - sz; C[6] = -sx - ux; C[7] = -uy; C[8] = -sz - uz; C[9] = sx - ux; C[10] = -uy; C[11] = sz - uz;
    for (let i = 0; i < 4; i++) { const p = i * 3, q = (i + 1) % 4 * 3; S.quad(ax + C[p], ay + C[p + 1], az + C[p + 2], ax + C[q], ay + C[q + 1], az + C[q + 2], bx + C[q], by + C[q + 1], bz + C[q + 2], bx + C[p], by + C[p + 1], bz + C[p + 2], 0, 0, .1, .1, IRON[0], IRON[1], IRON[2]); }
  }
  // (a lump is a box somebody has hit: its corners pushed about, twelve triangles)
  const BOX = [0, 1, 3, 2, 5, 4, 6, 7, 4, 0, 2, 6, 1, 5, 7, 3, 2, 3, 7, 6, 4, 5, 1, 0];
  const NET = 45 * 45 * 3, H = new Float64Array(NET), T = new Float64Array(NET), M = new Float64Array(NET), HS = new Float64Array(512), OPEN = new Float64Array(256), RUN = new Float64Array(256), TONE = new Float64Array(3);
  const GS = new Sink(), WS = new Sink();

  function* build(h) {
    const R = rngOf(h.seed), G = GS.start(), W = WS.start(), stood = h.stood == null ? 1 : h.stood, wr = h.wall.r, wg = h.wall.g, wb = h.wall.b, mid = (wr + wg + wb) / 3, ST = Math.min(128, Math.max(1, h.st || 1)), FH = Math.min(4, h.fh || 3.2);
    // the heap's own colour: the house ground to powder, more grey than house
    const grey = function (v) { return (v * .42 + (.30 + mid * .42) * .58) * 1.28; }, dr = grey(wr), dg = grey(wg), db = grey(wb), O0 = R() * 9, O1 = R() * 9, O2 = R() * 9, O3 = R() * 9;
    const wob = function (x, z) { return Math.sin(x * .71 + O0) * Math.cos(z * .63 + O1) * .5 + Math.sin(x * 1.7 + z * .9 + O2) * .27 + Math.sin(z * 2.3 - x * 1.1 + O3) * .23; };
    const PROF = CBZ.ruinProfile, hgt = function (x, z) { const u = x / h.w, v = z / h.d, q = PROF(u, v); if (q <= 0) return -.05; const near = Math.max(Math.abs(x) / h.bw, Math.abs(z) / h.bd); return h.h * q * (.80 + .36 * wob(x, z)) + (near > .72 && near < 1 ? .35 * (near - .72) / .28 * Math.min(1.6, h.h) : 0) - .03; };
    // ---- the heap: a net of half metres, lumpy
    const step = PHONE ? 1.3 : .8, nx = Math.max(8, Math.min(44, Math.ceil(h.w * 2 / step))), nz = Math.max(8, Math.min(44, Math.ceil(h.d * 2 / step)));
    for (let j = 0, o = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, o += 3) {
      const e = !i || !j || i === nx || j === nz, x = (i / nx * 2 - 1) * h.w + (e ? 0 : (R() - .5) * step * .7), z = (j / nz * 2 - 1) * h.d + (e ? 0 : (R() - .5) * step * .7); H[o] = x; H[o + 1] = e ? -.08 : hgt(x, z) + (R() - .35) * .34 * Math.min(1, h.h / 1.6); H[o + 2] = z;
      const burn = Math.max(0, Math.sin(x * .45 + O3) * Math.cos(z * .5 + O0) - .35) * 1.3, s = (R() < .16 ? .55 : .85 + .28 * R()) * (1 - Math.min(.72, burn)); M[o] = dr * s; M[o + 1] = dg * s; M[o + 2] = db * s;
    }
    const at = function (i, j) { return (Math.max(0, Math.min(nz, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))) * 3; };
    for (let j = 0, o = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, o += 3) { const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), sx = (H[b + 1] - H[a + 1]) / Math.max(.2, H[b] - H[a]), sz = (H[d + 1] - H[c + 1]) / Math.max(.2, H[d + 2] - H[c + 2]), l = Math.hypot(sx, 1, sz); T[o] = -sx / l; T[o + 1] = 1 / l; T[o + 2] = -sz / l; }
    yield;
    // (the picture lies on a slope from the side the slope looks to: from above only, it ran down every steep one in streaks)
    const put = function (k, side) { const x = H[k], y = H[k + 1], z = H[k + 2]; G.put(x, y, z, T[k], T[k + 1], T[k + 2], (side === 1 ? z : x) / 3, (side ? y : z) / 3, M[k], M[k + 1], M[k + 2]); };
    const face = function (a, b, c) { const ux = H[b] - H[a], uy = H[b + 1] - H[a + 1], uz = H[b + 2] - H[a + 2], vx = H[c] - H[a], vy = H[c + 1] - H[a + 1], vz = H[c + 2] - H[a + 2], X = Math.abs(uy * vz - uz * vy), Y = Math.abs(uz * vx - ux * vz), Z = Math.abs(ux * vy - uy * vx), side = Y >= X && Y >= Z ? 0 : X > Z ? 1 : 2; G.room(3); put(a, side); put(b, side); put(c, side); };
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if (PROF((H[a] + H[d]) / 2 / h.w, (H[a + 2] + H[d + 2]) / 2 / h.d) < .012) continue; if ((i + j) % 2) { face(a, c, b); face(b, c, d); } else { face(a, c, d); face(a, d, b); } } if (j % 12 === 11) yield; }
    // ---- the lumps in it and what has rolled off
    const lump = function (x, y, z, s) {
      const a = (R() - .5) * 1.4, b = R() * 6.28, c = (R() - .5) * 1.4, sy = s * (.5 + .5 * R()), V = V8; _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(a, b, c)), _s.set(s, sy, s * (.6 + .6 * R()))); for (let i = 0; i < 8; i++) { const q = .32 + .24 * R(); at3(i & 1 ? q : -q, i & 2 ? q : -q, i & 4 ? -q : q, V, i * 3); } _s.set(1, 1, 1);
      for (let f = 0; f < 24; f += 4) for (let t = 0; t < 2; t++) { const i = BOX[f] * 3, j = BOX[f + t + 1] * 3, k = BOX[f + t + 2] * 3; W.tri(V[i], V[i + 1], V[i + 2], V[j], V[j + 1], V[j + 2], V[k], V[k + 1], V[k + 2], V[i] * .5, V[i + 1] * .5 + V[i + 2] * .4, V[j] * .5, V[j + 1] * .5 + V[j + 2] * .4, V[k] * .5, V[k + 1] * .5 + V[k + 2] * .4, TONE[0], TONE[1], TONE[2]); }
    };
    const dye = function (r, g, b) { TONE[0] = r; TONE[1] = g; TONE[2] = b; }, area = h.w * h.d * 4, tone = function () { const t = R(), s = .62 + .5 * R(); if (t < .42) dye(wr * s * .9, wg * s * .9, wb * s * .9); else if (t < .5) dye(.42 * s, .22 * s, .15 * s); else if (t < .56) dye(.1, .095, .09); else dye(.56 * s, .54 * s, .50 * s); };
    for (let n = Math.min(PHONE ? 70 : 340, area * .62 | 0); n-- > 0;) { const a = R() * 6.28, r = Math.sqrt(R()) * .94, x = Math.cos(a) * r * h.w, z = Math.sin(a) * r * h.d, s = .12 + .85 * Math.pow(R(), 2.8); tone(); lump(x, hgt(x, z) + s * .1, z, s); if (n % 24 === 0) yield; }
    for (let n = PHONE ? 26 : 90; n-- > 0;) { const a = R() * 6.28, r = .92 + .45 * R() * R(), s = .05 + .16 * R() * R(); tone(); lump(Math.cos(a) * r * h.w, s * .3, Math.sin(a) * r * h.d, s); if (n % 24 === 0) yield; }
    // ---- the floors, on each other
    const slabs = Math.max(2, Math.min(PHONE ? 8 : 24, Math.round(area / 48 * (.7 + ST * .25)))), L = OL;
    for (let n = 0; n < slabs; n++) {
      const x = (R() - .5) * h.bw * 1.5, z = (R() - .5) * h.bd * 1.5, a = 1.1 + R() * 1.7, b = .8 + R() * 1.2, m = 5 + (R() * 3 | 0), s = .7 + .4 * R(), r = .50 * s, g = .49 * s, c = .46 * s; for (let i = 0; i < m; i++) { const q = i / m * 6.28, f = .72 + .4 * R(); L[i * 2] = Math.cos(q) * a * f; L[i * 2 + 1] = Math.sin(q) * b * f; }
      const y = Math.max(.1, hgt(x, z)) + .15 + R() * .25, rx = (R() - .5) * 1.1, ry = R() * 6.28, rz = (R() - .5) * 1.1; prism(W, L, m, .2, x, y, z, rx, ry, rz, r, g, c, r * 1.15, g * 1.15, c * 1.15);
      // (the iron out of its edge: from just inside it, out, and bent)
      for (let i = 0; i < (PHONE ? 2 : 5); i++) { const e = (R() * m | 0) * 2, E = V8; at3(L[e] * .9, 0, L[e + 1] * .9, E, 0); const f = 1.25 + .3 * R(), up = (R() - .5) * .3; at3(L[e] * f, up, L[e + 1] * (1.25 + .3 * R()), E, 3); E[6] = E[3] + (R() - .5) * .5; E[7] = E[4] + (R() - .3) * .5; E[8] = E[5] + (R() - .5) * .5; bar(W, E[0], E[1], E[2], E[3], E[4], E[5], .014); bar(W, E[3], E[4], E[5], E[6], E[7], E[8], .013); }
    }
    yield;
    for (let n = Math.min(PHONE ? 6 : 18, 4 + area / 60 | 0); n-- > 0;) {
      const x = (R() - .5) * h.w * 1.4, z = (R() - .5) * h.d * 1.4, l = .8 + R() * 2.1, t = .06 + .04 * R(), burnt = R() < .45, s = .6 + .5 * R(), r = burnt ? .07 : .38 * s, g = burnt ? .065 : .28 * s, b = burnt ? .06 : .18 * s; L[0] = -l; L[1] = -t; L[2] = l * .93; L[3] = -t * 1.2; L[4] = l; L[5] = t * .3; L[6] = l * .9; L[7] = t; L[8] = -l; L[9] = t;
      const y = hgt(x, z) + .1 + R() * .5, rx = (R() - .5) * .5, ry = R() * 6.28; prism(W, L, 5, .16, x, y, z, rx, ry, (R() - .5) * 1.0, r, g, b, r, g, b);
    }
    // ---- the walls
    if (stood > .02) {
      const t = .17, col = PHONE ? .8 : .42, corner = [R(), R(), R(), R()], best = R() * 4 | 0; corner[best] = 1; corner[(best + 2) % 4] *= .5;
      const sides = [[-1, 1, 1, 1, 0], [1, 1, 1, -1, 1], [1, -1, -1, -1, 2], [-1, -1, -1, 1, 3]];
      for (const q of sides) {
        yield;
        const ax = q[0] * h.bw, az = q[1] * h.bd, bx = q[2] * h.bw, bz = q[3] * h.bd, len = Math.hypot(bx - ax, bz - az), n = Math.min(HS.length, Math.max(6, Math.round(len / col))), tx = (bx - ax) / len, tz = (bz - az) / len, ox = -tz, oz = tx, c0 = corner[q[4]], c1 = corner[(q[4] + 1) % 4], top = Math.min(ST * FH, 9.5) * stood, bay = 2.7 + R() * .8, off = R() * 6;
        const out = (ax + bx) * ox + (az + bz) * oz > 0 ? 1 : -1, hs = HS, px = ox * out, pz = oz * out; let last = -1;
        for (let i = 0; i < n; i++) { const s = (i + .5) / n * len, e0 = Math.exp(-s / (len * .16 + 1)), e1 = Math.exp(-(len - s) / (len * .16 + 1)), f = c0 * c0 * e0 + c1 * c1 * e1; let y = top * f * (.9 + .2 * R()) + (.35 + .55 * (Math.sin(s * .8 + off) * .5 + .5)) * (.5 + .5 * R()) * stood + .15; if (last > 0) y = R() < .68 ? last + (y - last) * .16 : last + (y - last) * .8; last = y; hs[i] = Math.max(.12, Math.round(y / .11) * .11); }
        // four corners of a face, each so far along the wall, so far out of its middle, so high
        const f = function (sa, da, ya, sb, db, yb, sc, dc, yc, sd, dd, yd, u0, v0, u1, v1, r, g, b) {
          const Ax = ax + tx * sa + px * da, Az = az + tz * sa + pz * da, Bx = ax + tx * sb + px * db, Bz = az + tz * sb + pz * db, Cx = ax + tx * sc + px * dc, Cz = az + tz * sc + pz * dc, Dx = ax + tx * sd + px * dd, Dz = az + tz * sd + pz * dd;
          if (out < 0) W.quad(Ax, ya, Az, Bx, yb, Bz, Cx, yc, Cz, Dx, yd, Dz, u0, v0, u1, v1, r, g, b); else W.quad(Bx, yb, Bz, Ax, ya, Az, Dx, yd, Dz, Cx, yc, Cz, u1, v0, u0, v1, r, g, b);
        };
        for (let i = 0; i < n; i++) {
          if (i % 12 === 11) yield;
          const s0 = i / n * len, s1 = (i + 1) / n * len, y1 = hs[i], u = ((s0 + s1) / 2 + off) % bay; let no = 0; if (u > bay * .28 && u < bay * .72) for (let k = 0; k < ST; k++) { OPEN[no++] = k * FH + .95; OPEN[no++] = k * FH + 2.45; }
          let nr = 0, y = -.3; for (let k = 0; k < no; k += 2) { if (OPEN[k] >= y1) break; RUN[nr++] = y; RUN[nr++] = OPEN[k]; y = OPEN[k + 1]; } if (y < y1) { RUN[nr++] = y; RUN[nr++] = y1; }
          for (let a = 0; a < nr; a += 2) {
            const lo = RUN[a], hi = RUN[a + 1], sm = Math.min(1, .5 + .13 * (hi - lo) + .2 * R()), k = .72 + .28 * sm, c = (.45 + .55 * sm) * (hi > FH ? 1 : .8);
            f(s1, t, lo, s0, t, lo, s0, t, hi, s1, t, hi, s1 * .5, lo * .5, s0 * .5, hi * .5, wr * k, wg * k, wb * k); f(s0, -t, lo, s1, -t, lo, s1, -t, hi, s0, -t, hi, s0 * .5, lo * .5, s1 * .5, hi * .5, .47 * c, .44 * c, .39 * c);
            f(s0, -t, hi, s1, -t, hi, s1, t, hi, s0, t, hi, 0, 0, .2, .2, .40, .23, .17); if (lo > 0) f(s0, t, lo, s1, t, lo, s1, -t, lo, s0, -t, lo, 0, 0, .2, .2, .085, .08, .076);
            // where the next piece is lower, or there is none: the broken edge
            for (let w = 1; w > -2; w -= 2) {
              const j = i + w, s = w > 0 ? s1 : s0, nb = j < 0 || j >= n ? 0 : hs[j], v = ((s0 + s1) / 2 + off + (w > 0 ? len / n : -len / n)) % bay; if (nb >= hi - .02 && !no && (v < bay * .28 || v > bay * .72)) continue;
              f(s, -t * w, lo, s, t * w, lo, s, t * w, hi, s, -t * w, hi, 0, lo * .5, .15, hi * .5, .40, .23, .17);
            }
          }
        }
      }
    }
    const g = new THREE.Group(), m = mats(); g.name = "ruin"; g.userData.dynamic = true; g.position.set(h.x, h.y, h.z); g.rotation.y = h.yaw;
    for (let i = 0; i < 2; i++) { yield; const o = new THREE.Mesh((i ? W : G).geo(), m[i]); o.castShadow = o.receiveShadow = true; o.name = "ruin"; o.userData.dynamic = true; o.userData.drawDist = 1500; g.add(o); }
    return g;
  }
  /* one ruin: now, or (ruinStep, null until it is done) so many milliseconds of it. One is on the bench at a time: another
     that is wanted now takes it, and the one that lay there is begun again. */
  let bench = null;
  CBZ.ruinMesh = function (h) { bench = null; const it = build(h); let q = it.next(); while (!q.done) q = it.next(); return q.value; };
  CBZ.ruinStep = function (h, ms) {
    if (!bench || bench.h !== h) bench = { h: h, it: build(h) };
    const t = performance.now(); let q; do q = bench.it.next(); while (!q.done && performance.now() - t < ms);
    if (q.done) bench = null; return q.done ? q.value : null;
  };
})();
