/* ============================================================
   city/carspinnaker.js: THE ALBION SPINNAKER, built once for one man and then twice more.

   He had sold his boat and missed it. So: a bow with a stem one could cut water with, a
   sheer line from the lamp to the stern, a hull in one colour and what stands above the
   water in another, a deck of teak laid plank by plank that lifts for the table under it,
   and a parasol that rises when it does. Two doors, hung at the back edge, as long as a
   man is tall. No roof; it comes in a bag and nobody has unpacked it.

   2,960 kg. The wind over the screen is louder than the twelve cylinders.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, round, strip, atY } = K, flow = CBZ.carBody.mono, thin = K.phone;
  const UP = [0, 1, 0], FWD = [0, 0, 1], AFT = [0, 0, -1];

  /* ---- THE HULL. stern -2.96, rear axle -1.51 (arch -1.961 .. -1.059), cockpit -1.51 .. 0.81,
     door -0.62 .. 0.81, front axle 2.11 (arch 1.659 .. 2.561), stem 2.96. */
  const D0 = -0.620, D1 = 0.810;       // (the front edge is the foot of the screen: one station for both)
  const xLow = flow([[-2.96, 0.660], [-2.70, 0.765], [-2.30, 0.880], [-1.96, 0.955], [-1.51, 1.008], [-1.00, 1.006], [-0.20, 0.998], [0.80, 0.996], [1.66, 1.004], [2.11, 1.014], [2.56, 0.985], [2.86, 0.925], [2.96, 0.885]]);
  // the sheer: where the hull ends and the upper works begin
  const sheer = flow([[-2.96, 0.688], [-2.55, 0.780], [-2.00, 0.866], [-1.51, 0.903], [-0.60, 0.916], [0.80, 0.926], [2.11, 0.916], [2.60, 0.890], [2.96, 0.858]]);
  const bowOf = (x) => Math.pow(Math.min(1.1, Math.abs(x) / 0.94), 2.3);
  const sweep = (x, z) => (z > 2.45 ? -0.135 * bowOf(x) * ease((z - 2.45) / 0.51) : z < -2.10 ? 0.30 * Math.pow(Math.min(1.1, Math.abs(x) / 0.94), 2.0) * ease((-2.10 - z) / 0.86) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, x = xLow(z), b = q.a > 0 ? p[P.Lip][1] : -9, n0 = q.yb + 0.10, m = sheer(z), stern = ease((-2.05 - z) / 0.75);
    p[P.Lip][0] = x - 0.060 * free - 0.012 - 0.060 * stern; p[P.R][0] = x - 0.034 * free - 0.026 * stern;
    p[P.R][1] = q.a > 0 ? lerp(p[P.R][1], b + 0.014, q.a) : p[P.R][1]; p[P.F] = [x, Math.max(lerp(n0, m, 0.52), b + 0.022)]; p[P.M] = [x - 0.012, Math.max(m, b + 0.033)];
    const lean = lerp(0.052, 0.085, stern), g0 = x - lean - 0.034, k = g0 / Math.max(0.2, p[P.G0][0]);
    p[P.S] = [x - lean, Math.max(q.ye - 0.026, p[P.M][1] + 0.012)]; p[P.G0] = [g0, Math.max(q.ye, p[P.S][1] + 0.010)]; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    // forward of the screen the gunwale is rolled over, not folded
    if (q.g === 0 && z > 0.78) { const e = ease((z - 0.78) / 0.5) ; p[P.S][0] = lerp(p[P.S][0], x - 0.030, e); p[P.S][1] = lerp(p[P.S][1], lerp(p[P.M][1], q.ye, 0.56), e); p[P.G0][0] = lerp(p[P.G0][0], x - 0.066, e); p[P.G0][1] = lerp(p[P.G0][1], q.ye - 0.004, e); p[P.G0b][0] = lerp(p[P.G0b][0], x - 0.118, e); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.006, e); }
    // the hood is a deck between two gunwales: it falls a finger inside them, then climbs to a keel down the middle
    if (q.g === 0 && z > 0.78) { const e = ease((z - 0.78) / 0.4), at = (i, xx, yy) => { p[i][0] = lerp(p[i][0], xx, e); p[i][1] = lerp(p[i][1], yy, e); }; at(P.G1, g0 * 0.815, q.ye - 0.002); at(P.R1, g0 * 0.74, q.ye + 0.012); at(P.R2, g0 * 0.38, q.ye + 0.046); at(P.RC, 0, q.ye + 0.066); }
  }
  const topY = (sec, x, z) => CBZ.carBody.upperY(sec(z), Math.abs(x));
  const stations = (a, b, step) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)), o = []; for (let i = 0; i <= n; i++) o.push(lerp(a, b, i / n)); return o; };

  /* ---- TWO COLOURS. The skin is cut along the sheer; what lies above goes into a heap of its
     own in the second colour. Nothing is laid over anything, so nothing can flicker. */
  function cut(mesh, off, B, mat) {
    const g0 = mesh.geometry, g = g0.index ? g0.toNonIndexed() : g0, A = g.attributes.position, N = g.attributes.normal, keep = { p: [], n: [] };
    const vert = (i) => ({ p: [A.getX(i) + off[0], A.getY(i) + off[1], A.getZ(i) + off[2]], n: [N.getX(i), N.getY(i), N.getZ(i)] }), h = (v) => v.p[1] - sheer(v.p[2]);
    const mid = (a, b) => { const t = h(a) / (h(a) - h(b)); return { p: mixV(a.p, b.p, t), n: unit(mixV(a.n, b.n, t)) }; };
    const low = (a, b, c) => { for (const v of [a, b, c]) { keep.p.push(v.p[0] - off[0], v.p[1] - off[1], v.p[2] - off[2]); keep.n.push(v.n[0], v.n[1], v.n[2]); } };
    const high = (a, b, c) => B.tri(mat, a.p, b.p, c.p, add(add(a.n, b.n), c.n), a.n, b.n, c.n);
    for (let i = 0; i + 2 < A.count; i += 3) {
      const T = [vert(i), vert(i + 1), vert(i + 2)], u = T.map((v) => h(v) > 1e-4), n = u.filter(Boolean).length;
      if (n === 0) { low(T[0], T[1], T[2]); continue; } if (n === 3) { high(T[0], T[1], T[2]); continue; }
      const odd = u.indexOf(n === 1), a = T[odd], b = T[(odd + 1) % 3], c = T[(odd + 2) % 3], ab = mid(a, b), ac = mid(a, c), one = n === 1 ? high : low, two = n === 1 ? low : high;
      one(a, ab, ac); two(ab, b, c); two(ab, c, ac);
    }
    const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(keep.p, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(keep.n, 3)); out._shared = true; mesh.geometry = out;
  }

  /* ---- THE BOW. A stem: the grille comes to an edge in the middle and falls back to both
     sides, seventeen vanes on end, and over it a sail of steel full of wind. */
  const GX = (y) => lerp(0.252, 0.292, clamp((y - 0.392) / 0.48, 0, 1)), GT = 0.872, GH = 0.158;
  const gateTop = (x) => GT + GH * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / 0.292, 2.2)), 0.5);
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0)), y0 = p[P.R][1], w = p[P.M][0], up = []; for (let i = P.R; i <= P.R2; i++) up.push([p[i][0], p[i][1]]);
    const LX = 0.612, LY = 0.735, LR = 0.093, ringOf = (r, n) => { const L = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28319; L.push([LX + Math.cos(a) * r, LY + Math.sin(a) * r]); } return L; };
    const lamp = ringOf(LR, thin ? 14 : 28), slot = round([[0.405, 0.572], [w - 0.075, 0.578], [w - 0.080, 0.606], [0.405, 0.606]], 0.012, thin ? 1 : 3), gr = round([[0.330, y0 + 0.030], [w - 0.105, y0 + 0.034], [w - 0.125, y0 + 0.104], [0.330, y0 + 0.104]], 0.018, thin ? 1 : 3);
    for (const s of [1, -1]) {
      const m = (L) => (s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse()), top = p[P.RC][1]; // (up to the middle of the hood, down round the gate, back along the foot)
      const inner = [[0, top], [0, 0.985]]; for (const x of [0.10, 0.19, 0.25]) inner.push([x, gateTop(x) - 0.045]); inner.push([GX(0.80) - 0.012, 0.80], [GX(0.60) - 0.012, 0.60], [GX(0.41) - 0.012, 0.402], [0, 0.402]);
      B.sheet(M.paint, m([[0, y0], [0.33, y0], [0.62, y0]].concat(up, inner)), [m(lamp), m(slot), m(gr)], f, 1);
      // the lower grating
      { const L = m(gr).map((q) => at(q[0], q[1])), I = m(gr).map((q) => at(q[0], q[1], 0.10)); B.wall(C.dark, L, I, at(s * 0.56, y0 + 0.06, 0.05)); B.poly(C.deep, m(gr), null, (q) => at(q[0], q[1], 0.10), FWD); comb(B, C.steel, m(gr), thin ? 0.034 : 0.0150, 0.0034, (q) => at(q[0], q[1], 0.026), 0, FWD); }
      // a slot of light under the lamp, and one thread of amber at its outer end
      { const L = m(slot).map((q) => at(q[0], q[1])), I = m(slot).map((q) => at(q[0], q[1], 0.045)), x1 = w - 0.085; B.wall(C.steel, L, I, at(s * 0.60, 0.589, 0.02)); B.poly(C.deep, m(slot), null, (q) => at(q[0], q[1], 0.045), FWD); const X = [0.415, 0.52, 0.62, x1 - 0.11], n = thin ? 1 : 3; for (let i = 0; i < n; i++) { const a = X[thin ? 0 : i], b = X[thin ? 3 : i + 1]; B.bar(M.front, at(s * a, 0.590, 0.020), at(s * b, 0.590, 0.020), 0.011, 0.012, FWD); } B.bar(C.amber, at(s * (x1 - 0.095), 0.590, 0.018), at(s * (x1 - 0.004), 0.590, 0.018), 0.013, 0.012, FWD); B.loop(C.bright, L.map((e) => add(e, FWD, 0.002)), 0.007, 0.007, FWD); }
      eye(B, M, C, at(s * LX, LY, 0), unit([s * 0.16, 0, 1]), LR, m(lamp).map((q) => at(q[0], q[1])));
      // the strake: a rail of polished steel from the stem round the corner
      { const X = [0.300, 0.44, 0.60, 0.76, w - 0.004], y = 0.500; for (let i = 0; i < 4; i++) B.bar(C.bright, at(s * X[i], y, -0.006), at(s * X[i + 1], y, -0.006), 0.026, 0.022, FWD); }
    }
    { const yl = p[P.Lip][1] + 0.004, X = [0, 0.33, 0.62, p[P.R][0]], E = [0, 0.33, 0.62, p[P.Lip][0]]; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = at(s * X[i], y0), b = at(s * X[i + 1], y0), c = at(s * E[i + 1], yl, 0.034 * (1 - i / 2)), d = at(s * E[i], yl, 0.034 * (1 - Math.max(0, i - 1) / 2)); B.quad(C.dark, a, b, c, d, FWD); B.quad(C.dark, d, c, add(c, FWD, -0.24), add(d, FWD, -0.24), [0, -1, 0]); } }
    gate(B, zN, C); sail(B, V(0, GT + GH - 0.004, zN + 0.030), C);
  }
  function gate(B, zN, C) {
    const stem = (x) => zN + 0.108 - 0.062 * Math.pow(Math.abs(x) / 0.292, 0.9), back = zN - 0.13, O = [], n = thin ? 6 : 14;
    O.push([-GX(0.392), 0.392], [0, 0.392], [GX(0.392), 0.392], [GX(0.63), 0.63]); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI, x = 0.292 * Math.cos(a); O.push([x, i === 0 || i === n ? GT : gateTop(x)]); } O.push([-GX(0.63), 0.63]);
    const cy = 0.68, N = O.length, I = O.map((q) => [q[0] * 0.900, q[1] > cy ? lerp(cy, q[1], 0.925) : lerp(cy, q[1], 0.940)]), pt = (q, d) => V(q[0], q[1], stem(q[0]) - d);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, a = O[i], b = O[j], c = I[j], d = I[i], e = unit([b[1] - a[1], a[0] - b[0], 0]), o = e[0] * (a[0] + b[0]) / 2 + e[1] * ((a[1] + b[1]) / 2 - cy) < 0 ? [-e[0], -e[1], 0] : e, h = mixV([a[0], a[1], 0], [d[0], d[1], 0], 0.34), k = mixV([b[0], b[1], 0], [c[0], c[1], 0], 0.34);
      B.quad(C.bright, V(a[0], a[1], back + 0.07), V(b[0], b[1], back + 0.07), pt(b, 0.014), pt(a, 0.014), o); B.quad(C.bright, pt(a, 0.014), pt(b, 0.014), pt(k, 0), pt(h, 0), add(FWD, o, 0.7)); B.quad(C.bright, pt(h, 0), pt(k, 0), pt(c, 0.006), pt(d, 0.006), add(FWD, o, -0.2));
      B.quad(C.steel, pt(c, 0.006), pt(d, 0.006), pt(d, 0.060), pt(c, 0.060), [-o[0], -o[1], 0]); B.quad(C.deep, pt(c, 0.060), pt(d, 0.060), V(d[0], d[1], back), V(c[0], c[1], back), [-o[0], -o[1], 0]);
    }
    B.poly(C.deep, I.filter((q, i) => i !== 1), null, (q) => V(q[0], q[1], back), FWD);
    // the vanes: each has a side for the light and a side for the shade
    const tone = (k) => ({ of: C.bright.of, dye: C.bright.dye.map((v) => v * k) }), lit = tone(1), dim = tone(0.45), dark = tone(0.16), nv = thin ? 5 : 8, step = 0.255 / (nv + 0.35);
    for (let i = -nv; i <= nv; i++) {
      const x = i * step, wd = i ? 0.0068 : 0.0110, yt = lerp(cy, gateTop(x / 0.900), 0.925) - 0.002, q = (X, Y, d) => V(X, Y, stem(X) - d), yb = 0.412;
      for (const s of [1, -1]) { B.quad(s > 0 ? lit : dim, q(x, yb, 0.012), q(x, yt, 0.012), q(x + s * wd, yt, 0.024), q(x + s * wd, yb, 0.024), [s, 0, 1]); B.quad(dark, q(x + s * wd, yb, 0.024), q(x + s * wd, yt, 0.024), q(x + s * wd * 0.6, yt, 0.066), q(x + s * wd * 0.6, yb, 0.066), [s, 0, 0.1]); }
    }
    // the stem itself runs down over them, and a small sign near its head: a hull and a mast
    B.bar(C.bright, V(0, 0.398, stem(0) + 0.002), V(0, gateTop(0) - 0.012, stem(0) + 0.002), 0.013, 0.014, FWD);
    { const o = V(0, 0.930, stem(0) + 0.010); B.lathe(C.bright, o, FWD, [[0.030, -0.012], [0.030, 0.002], [0.024, 0.004], [0.023, 0]], thin ? 12 : 24); B.disc(C.navy, add(o, FWD, 0.001), FWD, 0.0235, thin ? 12 : 24); B.tri(C.bright, add(o, [-0.004, 0.017, 0.003]), add(o, [-0.004, -0.006, 0.003]), add(o, [0.014, -0.006, 0.003]), FWD); B.bar(C.bright, add(o, [-0.014, -0.011, 0.003]), add(o, [0.014, -0.011, 0.003]), 0.004, 0.002, FWD); }
  }
  // the sail: it is full, and it stands on a ball
  function sail(B, o, C) {
    const n = thin ? 4 : 9, m = thin ? 3 : 7, H = 0.128, R = []; B.lathe(C.bright, o, UP, [[0.022, -0.012], [0.022, 0.002], [0.011, 0.010], [0.0045, 0.016], [0.0040, 0.022]], thin ? 8 : 16);
    for (let i = 0; i <= n; i++) { const t = i / n, r = []; for (let j = 0; j <= m; j++) { const u = j / m, w = (1 - t) * 0.092 * Math.pow(1 - t * 0.25, 1), belly = Math.sin(Math.PI * Math.min(1, u * 1.08)) * Math.sin(Math.PI * (0.10 + 0.86 * t)) * 0.030; r.push(V((1 - t) * 0.0 + belly * 0.9, o[1] + 0.020 + H * t, o[2] - 0.052 + 0.064 * t + (1 - u) * 0.0 + u * w)); } R.push(r); }
    B.skin(C.bright, R, () => [1, 0, 0]); B.skin(C.bright, R.map((r) => r.map((q) => [q[0] - 0.0012, q[1], q[2]])), () => [-1, 0, 0]); B.bar(C.bright, V(o[0], o[1] + 0.012, o[2] + 0.002), V(0, o[1] + 0.020 + H + 0.004, o[2] + 0.014), 0.0045, 0.0045, FWD);
  }
  /* A LAMP: a deep cup, in it a ring of light and one large cut stone. */
  function eye(B, M, C, o, look, r, edge) {
    const n = thin ? 14 : 28, e2 = edge.map((q) => mixV(q, add(o, look, -0.06), 0.10)); B.wall(C.bright, edge, e2.map((q) => add(q, look, -0.035)), add(o, look, 0.02));
    B.lathe(C.silver, o, look, [[r * 0.93, -0.030], [r * 0.78, -0.072], [0, -0.082]].map((q) => q), n, true); B.lathe(M.front, o, look, [[r * 0.90, -0.030], [r * 0.90, -0.020], [r * 0.80, -0.020], [r * 0.80, -0.030]], n);
    B.lathe(C.bright, o, look, [[r * 0.60, -0.078], [r * 0.64, -0.040], [r * 0.56, -0.034]], n); B.gem(M.front, C.cut, add(o, look, -0.046), look, r * 0.56, 0.026);
    if (!thin) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319, u = [look[2], 0, -look[0]], q = (k, h) => add(add(add(o, u, Math.cos(a) * r * k), UP, Math.sin(a) * r * k), look, h); B.bar(C.bright, q(0.66, -0.060), q(0.80, -0.052), 0.004, 0.006, look); }
    if (C.lens) { B.lathe(C.lens, o, look, [[r * 0.99, 0.000], [r * 0.80, 0.006], [r * 0.42, 0.010], [0, 0.012]], n); const u = [look[2], 0, -look[0]], q = (x, y) => add(add(add(o, u, x * r), UP, y * r), look, 0.0135 - 0.006 * Math.hypot(x, y)); B.quad(C.glint, q(-0.36, 0.62), q(-0.08, 0.72), q(-0.30, -0.50), q(-0.52, -0.42), look); }
    B.loop(C.bright, edge.map((q) => add(q, look, 0.003)), 0.011, 0.010, look);
  }

  /* ---- THE STERN: a transom of teak between two slim lights; the strake runs round it; the
     pipes are two ovals of steel that one takes for fairleads. */
  function stern(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, w = p[P.F][0], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    for (const s of [1, -1]) {
      const x0 = w - 0.118, x1 = w - 0.058, y0 = 0.520, y1 = 0.690, R = round([[x0, y0], [x1, y0], [x1 - 0.008, y1], [x0 + 0.004, y1]], 0.020, thin ? 1 : 4).map((q) => [s * q[0], q[1]]), N = R.length, T = R.map((q) => at(q[0], q[1], 0.020)), c = at(s * (x0 + x1) / 2, 0.57, 0.01); B.poly(C.deep, s > 0 ? R : R.slice().reverse(), null, (q) => at(q[0], q[1], 0.003), AFT);
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; B.quad(C.bright, at(R[i][0], R[i][1], 0), at(R[j][0], R[j][1], 0), T[j], T[i], sub(mixV(T[i], T[j], 0.5), c)); } B.loop(C.bright, T, 0.009, 0.008, AFT);
      const k = thin ? 4 : 7; for (let i = 0; i < k; i++) { const a = lerp(y0 + 0.014, y1 - 0.014, i / k), b = lerp(y0 + 0.014, y1 - 0.014, (i + 1) / k) - 0.004, mm = (a + b) / 2, l = x0 + 0.012, r = x1 - 0.012, q = (x, y, d) => at(s * x, y, d); B.quad(M.tail, q(l, b, 0.012), q(r, b, 0.012), q(r - 0.006, mm, 0.030), q(l + 0.006, mm, 0.030), add(AFT, UP, 0.5)); B.quad(i & 1 ? C.ruby : M.tail, q(l, a, 0.012), q(r, a, 0.012), q(r - 0.006, mm, 0.030), q(l + 0.006, mm, 0.030), add(AFT, UP, -0.5)); }
      { const X = [0, 0.24, 0.46, w - 0.006], y = 0.488; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * X[i], y, 0.008), at(s * X[i + 1], y, 0.008), 0.024, 0.020, AFT); }
      { const o = round([[0.330, 0.276], [0.500, 0.276], [0.496, 0.332], [0.334, 0.332]], 0.027, thin ? 2 : 5).map((q) => [s * q[0], q[1]]), Q = s > 0 ? o : o.slice().reverse(), A = Q.map((q) => at(q[0], q[1], 0.020)), G = Q.map((q) => at(lerp(q[0], s * 0.415, 0.12), lerp(q[1], 0.304, 0.16), -0.06)); B.wall(C.steel, A, G, at(s * 0.415, 0.304, 0.0)); B.poly(C.deep, G.map((q) => [q[0], q[1]]), null, (q) => at(q[0], q[1], -0.055), AFT); B.loop(C.bright, A, 0.013, 0.022, AFT); }
    }
    { const X = [-0.95, -0.55, -0.2, 0.2, 0.55, 0.95].map((x) => x * p[P.Lip][0] / 0.95), y0 = p[P.Lip][1], y1 = p[P.R][1] - 0.012; for (let i = 0; i < 5; i++) B.quad(C.dark, at(X[i], y0, 0.003), at(X[i + 1], y0, 0.003), at(X[i + 1], y1, 0.004), at(X[i], y1, 0.004), AFT); }
  }

  /* ---- THE DECK. Teak from the seats to the stern and down the transom: a king plank in
     the middle, eight on each side of it that close in with the hull, black pitch between
     them, a covering board round the edge, a rail. It is the boot lid. */
  function teak(C, i, k) { const h = Math.sin(i * 12.9898 + (k || 0) * 78.233) * 43758.5453, r = h - Math.floor(h), g = 0.80 + 0.36 * r; return { of: C.plank.of, dye: [C.plank.dye[0] * g, C.plank.dye[1] * g * (0.98 + 0.05 * r), C.plank.dye[2] * g] }; }
  function deck(B, S, sec, C) {
    const z0 = S.zDeck - 0.012, zT = -S.L / 2, on = (x, z, h) => V(x, topY(sec, x, z) + h, z + sweep(x, z)), W = (z) => sec(z).pts[P.G0][0] - 0.060, zs = stations(z0, zT + 0.012, thin ? 0.36 : 0.145), n = thin ? 5 : 8, pitch = 0.0022, face = (x, y, h) => V(x, y, zT + sweep(x, zT) - h);
    const yT = (x) => topY(sec, x, zT), yb = S.lidCut.y + 0.016, wT = Math.min(W(zT + 0.012), S.lidCut.x - 0.020);
    // pitch under everything
    { const m = thin ? 6 : 12; B.skin(C.deep, zs.map((z) => { const w = W(z), r = []; for (let j = 0; j <= m; j++) r.push(on(lerp(-w, w, j / m), z, pitch)); return r; }), () => UP); for (let j = 0; j < m; j++) { const a = lerp(-wT, wT, j / m), b = lerp(-wT, wT, (j + 1) / m); B.quad(C.deep, face(a, yb, pitch), face(b, yb, pitch), face(b, yT(b) + 0.001, pitch), face(a, yT(a) + 0.001, pitch), AFT); } }
    const king = 0.034, edge = 0.060, gap = thin ? 0.005 : 0.0028, h = 0.0060;
    const plank = (x0, x1, id) => {       // x0, x1: its two edges at a station (functions of the deck's half width there)
      for (let i = 0; i + 1 < zs.length; i++) { const a = zs[i], b = zs[i + 1], wa = W(a), wb = W(b), t = teak(C, id, thin ? 0 : (i + id * 3) >> 2); B.quad(t, on(x0(wa) + gap, a, h), on(x1(wa) - gap, a, h), on(x1(wb) - gap, b, h), on(x0(wb) + gap, b, h), UP); }
      const zz = zs[zs.length - 1], w = W(zz), xa = clamp(x0(w) + gap, -wT, wT), xb = clamp(x1(w) - gap, -wT, wT), t = teak(C, id, 9); if (xb - xa > 0.004) { B.quad(t, face(xa, yb, h), face(xb, yb, h), face(xb, yT(xb) - 0.004, h), face(xa, yT(xa) - 0.004, h), AFT); B.quad(t, face(xa, yT(xa) - 0.004, h), face(xb, yT(xb) - 0.004, h), on(xb, zz, h), on(xa, zz, h), [0, 1, -1]); }
    };
    plank(() => -king, () => king, 40); for (const s of [1, -1]) { for (let k = 0; k < n; k++) { const e = (j) => (w) => s * lerp(king, w - edge, j / n); if (s > 0) plank(e(k), e(k + 1), k); else plank(e(k + 1), e(k), 20 + k); }
      // the covering board, darker, and the rail along it
      for (let i = 0; i + 1 < zs.length; i++) { const a = zs[i], b = zs[i + 1], wa = W(a), wb = W(b); B.quad(C.board, on(s * (wa - edge + 0.004), a, h + 0.001), on(s * wa, a, h + 0.001), on(s * wb, b, h + 0.001), on(s * (wb - edge + 0.004), b, h + 0.001), UP); B.bar(C.bright, on(s * (wa + 0.006), a, 0.007), on(s * (wb + 0.006), b, 0.007), 0.014, 0.012, UP); }
    }
    // the covering board turns down the transom at both ends
    for (const s of [1, -1]) { const zz = zs[zs.length - 1], a = W(zz) - edge + 0.004, b = wT; if (b - a > 0.006) { B.quad(C.board, face(s * a, yb, h + 0.001), face(s * b, yb, h + 0.001), face(s * b, yT(b) - 0.003, h + 0.001), face(s * a, yT(a) - 0.003, h + 0.001), AFT); B.quad(C.board, face(s * a, yT(a) - 0.003, h + 0.001), face(s * b, yT(b) - 0.003, h + 0.001), on(s * b, zz, h + 0.001), on(s * a, zz, h + 0.001), [0, 1, -1]); B.bar(C.bright, face(s * (b + 0.004), yb, 0.005), face(s * (b + 0.004), yT(b), 0.005), 0.010, 0.012, AFT); } }
    // a rail round the top of the transom, one along its foot; two cleats; a sign let into the wood
    { const m = thin ? 4 : 10; for (let j = 0; j < m; j++) { const a = lerp(-wT, wT, j / m), b = lerp(-wT, wT, (j + 1) / m); B.bar(C.bright, face(a, yb - 0.004, 0.006), face(b, yb - 0.004, 0.006), 0.012, 0.012, AFT); } }
    for (const s of [1, -1]) { const z = zT + 0.26, o = on(s * 0.30, z, h); for (const k of [-0.022, 0.022]) B.bar(C.bright, add(o, [0, 0, k]), add(o, [0, 0.026, k]), 0.011, 0.011, FWD); B.tube(C.bright, add(o, [0, 0.030, -0.062]), add(o, [0, 0.030, 0.062]), 0.0075, 0.0075, thin ? 5 : 9); }
    { const o = face(0, 0.648, h + 0.002); B.lathe(C.bright, o, AFT, [[0.031, -0.004], [0.031, 0.006], [0.025, 0.007], [0.024, 0.002]], thin ? 12 : 24); B.disc(C.navy, add(o, AFT, 0.003), AFT, 0.0245, thin ? 12 : 24); B.tri(C.bright, add(o, [0.004, 0.017, -0.005]), add(o, [0.004, -0.006, -0.005]), add(o, [-0.014, -0.006, -0.005]), AFT); B.bar(C.bright, add(o, [-0.014, -0.011, -0.005]), add(o, [0.014, -0.011, -0.005]), 0.004, 0.002, AFT); }
  }

  /* ---- THE LONG WALL: steel on the sheer, a rail over the bilge, three ports in the bow. */
  const RAIL = 0.318;
  function sides(B, S, sec, M, C) {
    const zN = S.L / 2, Ra = S.wheelR + S.archGap, zF = S.axles[0], zR = S.axles[1], line = (a, b) => stations(a, b, thin ? 0.40 : 0.16).map((z) => [z, P.M]);
    for (const s of [1, -1]) {
      strip(B, C.bright, S, sec, s, [zN, zN - 0.006, zN - 0.02, zN - 0.05, zN - 0.11].map((z) => [z, P.M]).concat(line(zN - 0.2, D1 + 0.004)), 0.017, 0.008);
      strip(B, C.bright, S, sec, s, line(D0 - 0.004, -zN + 0.16).concat([[-zN + 0.06, P.M], [-zN + 0.004, P.M]]), 0.017, 0.008);
      strip(B, C.bright, S, sec, s, [0, 0.006, 0.02, 0.05, 0.12, 0.22].map((d) => [zN - d, null, 0.500]).concat([[zF + Ra + 0.03, null, 0.500]]), 0.026, 0.012);
      strip(B, C.bright, S, sec, s, [[zR - Ra - 0.03, null, 0.488]].concat([0.55, 0.38, 0.22, 0.10, 0.03, 0.004].map((d) => [-zN + d, null, 0.488])), 0.024, 0.012);
      for (const [a, b] of [[zF - Ra - 0.02, D1 + 0.004], [D0 - 0.004, zR + Ra + 0.02]]) strip(B, C.bright, S, sec, s, [[a, null, RAIL], [b, null, RAIL]], 0.030, 0.011);
      // the ports: a ring that stands off the plate, glass, dark behind it
      for (let i = 0; i < 3; i++) { const z = 1.475 - i * 0.152, y = 0.770, i5 = atY(sec, z, y), k = Math.floor(i5), q = sec(z).pts, x = lerp(q[k][0], q[k + 1][0], i5 - k), o = V(s * (x - 0.001), y, z), n = unit([s, -0.02, 0]); B.lathe(C.bright, o, n, [[0.044, -0.004], [0.044, 0.008], [0.036, 0.012], [0.032, 0.001]], thin ? 12 : 24); B.lathe(C.navy, o, n, [[0.0325, 0.002], [0.020, 0.0050], [0, 0.0062]], thin ? 12 : 24); if (!thin) { for (let j = 0; j < 6; j++) { const a = j / 6 * 6.28319, c = add(o, [s * 0.0105, Math.sin(a) * 0.040, Math.cos(a) * 0.040]); B.disc(C.steel, c, n, 0.0030, 6, 0.0012); } } }
    }
    // the keel down the hood: a rail from the gate to the glass
    { const L = stations(zN - 0.02, S.zCowl + 0.10, thin ? 0.6 : 0.24).map((z) => V(0, topY(sec, 0, z) + 0.002, z)); for (let i = 0; i + 1 < L.length; i++) B.bar(C.bright, L[i], L[i + 1], 0.015, 0.010, UP); }
  }

  /* ---- THE SCREEN AND THE COAMING. A frame of steel as slim as it could be cast, round
     the cockpit a cap of the same teak, oiled. */
  function cockpitEdge(B, S, sec, C) {
    const zt = S.zRoofF, zb = S.zCowl + 0.004, a = sec(zt).pts, b = sec(zb - 0.02).pts, I = [P.G1, P.R1, P.R1 + 0.5, P.R2, P.R2 + 0.5, P.RC], pick = (L, i) => { const k = Math.min(P.RC - 1, Math.floor(i)), t = i - k; return [lerp(L[k][0], L[k + 1][0], t), lerp(L[k][1], L[k + 1][1], t)]; }, mir = (L) => L.concat(L.slice(0, -1).reverse().map((q) => V(-q[0], q[1], q[2])));
    const T = mir(I.map((i) => { const q = pick(a, i); return V(q[0], q[1], zt); })), U = mir(I.map((i) => { const q = pick(b, i); return V(q[0], q[1] + 0.004, zb); })); for (let i = 0; i + 1 < T.length; i++) { B.bar(C.bright, T[i], T[i + 1], 0.020, 0.024, [0, 0.5, 1]); B.bar(C.bright, U[i], U[i + 1], 0.018, 0.012, [0, 1, 0.4]); }
    for (const s of [1, -1]) {
      const L = [0, 0.25, 0.5, 0.75, 1].map((t) => { const z = lerp(zb, zt, t), q = sec(z).pts; return V(s * ((q[P.G1][0] + q[P.R1][0]) / 2 + 0.012), (q[P.G1][1] + q[P.R1][1]) / 2, z); }); for (let i = 0; i < 4; i++) B.bar(C.bright, L[i], L[i + 1], 0.042, 0.022, [s, 0.2, 0.2]);
      { const g = sec(zb - 0.02).pts[P.G0]; B.bar(C.bright, V(s * g[0], g[1] - 0.002, zb + 0.02), L[1], 0.040, 0.022, [s, 0.2, 0]); }
      // the cap from the door to the deck
      cap(B, C, S, sec, s, stations(D0 - 0.003, S.zDeck, thin ? 0.45 : 0.15));
    }
    // across behind the rear seats it is broad, and rises to the middle like a wave
    { const n = thin ? 8 : 18, z = S.zDeck, g = sec(z - 0.001).pts[P.G0], R = []; for (const [d, h] of [[-0.030, 0.004], [-0.016, 0.020], [0.030, 0.026], [0.066, 0.018], [0.076, -0.030]]) { const r = []; for (let i = 0; i <= n; i++) { const x = lerp(-g[0], g[0], i / n); r.push(V(x, topY(sec, x, z - 0.001) + h, z + d + 0.05 * Math.pow(1 - Math.abs(x) / g[0], 2) * (d > 0 ? 1 : 0))); } R.push(r); } B.skin(C.board, R, () => [0, 1, 0.15]); const L = R[0]; for (let i = 0; i < n; i++) B.bar(C.bright, L[i], L[i + 1], 0.008, 0.006, UP); B.quad(C.hide, V(-g[0] + 0.03, g[1] - 0.02, z + 0.072), V(g[0] - 0.03, g[1] - 0.02, z + 0.072), V(g[0] - 0.03, g[1] - 0.20, z + 0.080), V(-g[0] + 0.03, g[1] - 0.20, z + 0.080), FWD); }
    B.lathe(C.bright, V(0, a[P.RC][1] - 0.066, zt - 0.03), FWD, [[0, 0.034], [0.060, 0.022], [0.062, 0.0]], thin ? 10 : 18); B.disc(C.silver, V(0, a[P.RC][1] - 0.066, zt - 0.031), AFT, 0.058, thin ? 10 : 18); B.bar(C.bright, V(0, a[P.RC][1] - 0.008, zt + 0.004), V(0, a[P.RC][1] - 0.056, zt - 0.02), 0.012, 0.010, FWD);
  }
  // a cap of wood along the top of the side, a thread of steel let into it
  function cap(B, C, S, sec, s, zs) {
    const R = [[0.012, -0.004], [0.004, 0.012], [-0.018, 0.018], [-0.048, 0.014], [-0.058, -0.012]].map(([dx, dy]) => zs.map((z) => { const g = sec(z).pts[P.G0]; return V(s * (g[0] + dx), g[1] + dy, z); })); B.skin(C.board, R, () => [s * 0.3, 1, 0]);
    if (!thin) for (let i = 0; i + 1 < zs.length; i++) { const a = R[2][i], b = R[2][i + 1]; B.bar(C.bright, add(a, UP, 0.0005), add(b, UP, 0.0005), 0.004, 0.002, UP); }
  }
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, a = d.z0 + 0.007, b = d.z1 - 0.007; cap(B, C, S, sec, s, stations(a, Math.min(b, S.zCowl - 0.03), thin ? 0.7 : 0.17));
    strip(B, C.bright, S, sec, s, stations(a, b, 0.2).map((z) => [z, P.M]), 0.017, 0.008); strip(B, C.bright, S, sec, s, [[a, null, RAIL], [b, null, RAIL]], 0.030, 0.011);
    // the pull stands at the front edge, for the door hangs at the back one
    if (H) { const o = V(H.x, H.y, H.z), n = [s, 0, 0]; B.bar(C.bright, add(add(o, n, 0.026), [0, 0, 0.115]), add(add(o, n, 0.026), [0, 0, -0.115]), 0.022, 0.012, n); for (const k of [0.100, -0.100]) B.lathe(C.bright, add(add(o, n, -0.004), [0, 0, k]), n, [[0.012, 0], [0.008, 0.012], [0.009, 0.022]], thin ? 6 : 12); }
    // a mirror on two thin struts, the shape of a bullet
    const z = b - 0.085, q = sec(z).pts, x = q[P.S][0] - 0.010, y = q[P.G0][1], o = V(s * (x + 0.118), y + 0.118, z); for (const k of [0.030, -0.012]) B.bar(C.bright, V(s * (x - 0.012), y + 0.004, z + k * 1.4), add(o, [-s * 0.045, -0.034, k * 0.4]), 0.010, 0.010, FWD);
    { const n = thin ? 9 : 20, L = [[0.062, -0.040], [0.066, -0.026], [0.062, 0.012], [0.044, 0.052], [0.020, 0.074], [0, 0.080]], R = L.map(([r, h]) => { const w = []; for (let j = 0; j <= n; j++) { const t = j / n * 6.28319; w.push(add(o, [Math.cos(t) * r * 1.45, Math.sin(t) * r * 0.94, h])); } return w; }); B.skin(C.bright, R, (c) => sub(c, add(o, [0, 0, -0.03]))); const r0 = R[0]; for (let j = 0; j < n; j++) B.tri(C.silver, add(o, [0, 0, -0.036]), r0[j], r0[j + 1], AFT); }
  }

  /* ---- THE SALOON. Wood one can feel the grain of, right across; in the middle of it a
     clock out of a house in the mountains, that is right. Three dials with ivory faces.
     The floor is boards. Between the rear chairs a cabinet with four glasses. */
  function grain(B, C, x0, x1, y0, y1, z, n, m, to, flat) {
    // open pores: long strokes the length of the board (m of them, each in n pieces), darker where the year was wet
    const long = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const u = i / n, v = (j + 0.5) / m, wave = Math.sin(u * 4.1 + 1.2) * 1.1 + Math.sin(u * 9.7 + v * 2) * 0.35, ring = 0.5 + 0.5 * Math.sin((j + wave) * 1.55), h = Math.sin(j * 91.7 + Math.floor(i / 3) * 17.3) * 0.5 + 0.5, g = 0.58 + 0.50 * ring * ring + 0.12 * h, mat = { of: C.wood.of, dye: C.wood.dye.map((k) => k * g) };
      const q = (s, t) => { const x = long ? lerp(x0, x1, t) : lerp(x0, x1, s), y = long ? lerp(y0, y1, s) : lerp(y0, y1, t); return flat ? V(x, z, y) : V(x, y, z); }; B.quad(mat, q(u, j / m), q((i + 1) / n, j / m), q((i + 1) / n, (j + 1) / m), q(u, (j + 1) / m), to);
    }
  }
  // the middle of a chair in pale hide (C.cream), sewn (C.pipe), and the back of a front one a shell of wood
  function pads(B, C, q) {
    const T = 0.2, h = 0.50, w = q.w * 0.30, on = (u, y, d) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)), U = thin ? [-1, 1] : [-1, -0.9, -0.45, 0, 0.45, 0.9, 1], e = (u) => (Math.abs(u) > 0.95 ? 0 : 1);
      { const Y = thin ? [0.05, h] : [0.045, 0.06, 0.20, 0.35, h - 0.015, h], A = Y.map((y, i) => U.map((u) => on(u * w, y, 0.0535 + 0.0090 * e(u) * (thin || (i && i < Y.length - 1) ? 1 : 0)))), Z = thin ? [-0.14, 0.21] : [-0.145, -0.13, 0.0, 0.12, 0.20, 0.215], D = Z.map((zz, i) => U.map((u) => V(q.x + u * w, q.cushionY + 0.006 + 0.0170 * Math.sqrt(1 - u * u * 0.99) * (thin || (i && i < Z.length - 1) ? 1 : 0), q.z + zz))); B.skin(C.cream, A, () => [0, 0.2, 1]); B.skin(C.cream, D, () => UP); }
      if (q.row === 0) { const R4 = thin ? [-1, 1] : [-1, -0.7, 0, 0.7, 1], W2 = q.w * 0.335, Y = [0.07, 0.20, 0.36, 0.50], S2 = Y.map((y) => R4.map((u) => on(u * W2, y, -0.074 - 0.020 * (1 - u * u)))); B.skin(C.board, S2, () => AFT); for (const s of [1, -1]) B.bar(C.bright, on(s * W2, 0.07, -0.074), on(s * W2, 0.50, -0.074), 0.007, 0.010, AFT); B.bar(C.bright, on(-W2, 0.50, -0.076), on(W2, 0.50, -0.076), 0.007, 0.010, AFT); } for (const s of [1, -1]) { B.bar(C.pipe, on(s * w, 0.05, 0.056), on(s * w, h, 0.056), 0.007, 0.007, FWD); B.bar(C.pipe, V(q.x + s * w, q.cushionY + 0.006, q.z - 0.14), V(q.x + s * w, q.cushionY + 0.006, q.z + 0.21), 0.007, 0.007, UP); } if (!thin) for (let i = 1; i < 6; i++) { const y = 0.05 + i * 0.080; B.bar(C.pipe, on(-w, y, 0.0628), on(w, y, 0.0628), 0.0032, 0.002, FWD); B.bar(C.pipe, V(q.x - w, q.cushionY + 0.0145, q.z - 0.14 + i * 0.060), V(q.x + w, q.cushionY + 0.0145, q.z - 0.14 + i * 0.060), 0.0032, 0.002, UP); }
  }
  function dial(B, G, C, o, r, name, marks, n) {
    B.lathe(C.bright, o, AFT, [[r * 1.16, 0], [r * 1.14, 0.016], [r * 1.02, 0.020], [r * 0.98, 0.008]], n); B.disc(C.ivory, add(o, AFT, 0.002), AFT, r, n);
    const at = (a, q, h) => V(o[0] + Math.sin(a) * q, o[1] + Math.cos(a) * q, o[2] - (h || 0.0032)), A = (t) => 2.36 - t * 4.712, five = thin ? 2 : 5; for (let i = 0; i <= marks * five; i++) { const big = i % five === 0, a = A(i / (marks * five)); B.bar(big ? C.navyInk : C.sepia, at(a, r * (big ? 0.74 : 0.84)), at(a, r * 0.92), big ? r * 0.045 : r * 0.016, 0.0008, AFT); }
    const h = new Bench(), g = new THREE.Group(); h.tri(C.navyInk, V(-r * 0.05, 0, 0), V(r * 0.05, 0, 0), V(0, r * 0.84, 0), AFT); h.tri(C.navyInk, V(-r * 0.05, 0, 0), V(r * 0.05, 0, 0), V(0, -r * 0.26, 0), AFT); h.lathe(C.navyInk, V(0, 0, 0), AFT, [[r * 0.10, 0], [r * 0.08, 0.004], [0, 0.005]], thin ? 7 : 12); h.hang(g); g.name = "hand_" + name; g.position.set(o[0], o[1], o[2] - 0.0055); G.add(g);
  }
  function room(I, C) {
    const G = new THREE.Group(), B = new Bench(), W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.080, z = fz - 0.052, n = thin ? 16 : 32, seats = I.seatLayout.seats, F = seats.filter((q) => q.row === 0), R = seats.filter((q) => q.row === 1);
    // the fascia, its rails, the roll of hide over it
    const y0 = yd - 0.170, y1 = yd + 0.022; grain(B, C, -hw, hw, y0, y1, z, thin ? 6 : 24, thin ? 8 : 34, AFT); for (const y of [y0, y1]) B.bar(C.bright, V(-hw, y, z - 0.002), V(hw, y, z - 0.002), 0.006, 0.008, AFT); B.quad(C.hide, V(-hw, y0, z), V(hw, y0, z), V(hw, y0 - 0.050, fz + 0.03), V(-hw, y0 - 0.050, fz + 0.03), [0, -0.8, -0.6]);
    B.skin(C.hide, [[0.002, 0.13], [0.018, 0.05], [0.016, 0.004], [0.002, -0.014], [-0.004, -0.002]].map(([y, d]) => [-hw, -hw / 2, 0, hw / 2, hw].map((x) => V(x, y1 + y, z + d))), () => [0, 0.9, -0.5]);
    dial(B, G, C, V(W.x + 0.086, yd - 0.056, z - 0.002), 0.066, "rpm", 8, n); dial(B, G, C, V(W.x - 0.086, yd - 0.056, z - 0.002), 0.066, "speed", 8, n); dial(B, G, C, V(W.x - 0.205, yd - 0.072, z - 0.002), 0.036, "fuel", 4, n);
    // THE CLOCK: its face cut on a rose engine, so it shimmers when one leans
    { const o = V(-0.045, yd - 0.070, z - 0.004), r = 0.062, m = thin ? 18 : 48; B.lathe(C.bright, o, AFT, [[r * 1.22, 0], [r * 1.20, 0.014], [r * 1.05, 0.019], [r * 0.99, 0.008]], n); if (!thin) for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28319; B.bar(C.steel, V(o[0] + Math.cos(a) * r * 1.215, o[1] + Math.sin(a) * r * 1.215, o[2] - 0.004), V(o[0] + Math.cos(a) * r * 1.215, o[1] + Math.sin(a) * r * 1.215, o[2] - 0.013), 0.0022, 0.0022, UP); }
      const q = (a, k, h) => V(o[0] + Math.sin(a) * r * k, o[1] + Math.cos(a) * r * k, o[2] - (h || 0.002)); for (let i = 0; i < m; i++) { const a = i / m * 6.28319, b = (i + 1) / m * 6.28319, c = (i + 0.5) / m * 6.28319; B.tri(i & 1 ? C.roseA : C.roseB, q(c, 0), q(a, 0.60), q(b, 0.60), AFT); B.quad(i & 1 ? C.roseB : C.roseA, q(a, 0.60), q(b, 0.60), q(b, 0.72), q(a, 0.72), AFT); B.quad(C.ivory, q(a, 0.72), q(b, 0.72), q(b, 1), q(a, 1), AFT); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319; B.bar(C.navyInk, q(a, 0.77, 0.003), q(a, 0.94, 0.003), i % 3 ? 0.0024 : 0.0050, 0.0008, AFT); }
      for (const [name, len, w] of [["hand_h", 0.031, 0.0060], ["hand_m", 0.050, 0.0036]]) { const e = new Bench(), g = new THREE.Group(); e.quad(C.navyInk, V(0, -0.008, 0), V(w * 0.6, len * 0.62, 0), V(0, len, 0), V(-w * 0.6, len * 0.62, 0), AFT); e.lathe(C.navyInk, V(0, 0, 0), AFT, [[0.0042, 0], [0, 0.002]], 8); e.hang(g); g.name = name; g.position.set(o[0], o[1], o[2] - (name === "hand_h" ? 0.0045 : 0.0062)); G.add(g); } }
    // organ stops, two vents like portholes, four keys of ivory
    for (const x of [-0.165, hw - 0.055]) { const o = V(x, yd - 0.075, z - 0.002); B.lathe(C.bright, o, AFT, [[0.036, 0], [0.036, 0.012], [0.028, 0.014], [0.027, 0.004]], thin ? 12 : 22); B.disc(C.deep, add(o, AFT, 0.003), AFT, 0.0275, thin ? 12 : 22); for (const k of [-0.012, 0, 0.012]) B.bar(C.bright, add(o, [-0.024, k, -0.006]), add(o, [0.024, k, -0.006]), 0.0030, 0.006, AFT); }
    for (let i = 0; i < 4; i++) { const o = V(-0.085 + i * 0.027, y0 + 0.018, z - 0.002); B.lathe(C.bright, o, AFT, [[0.0095, 0], [0.0095, 0.006], [0.0075, 0.012]], thin ? 7 : 12); B.disc(C.ivory, add(o, AFT, 0.0121), AFT, 0.0074, thin ? 7 : 12); }
    { const x = -hw + 0.225; B.bar(C.bright, V(x - 0.115, yd - 0.075, z - 0.003), V(x + 0.115, yd - 0.075, z - 0.003), 0.0030, 0.002, AFT); B.tri(C.bright, V(x + 0.004, yd - 0.022, z - 0.003), V(x + 0.004, yd - 0.070, z - 0.003), V(x - 0.044, yd - 0.070, z - 0.003), AFT); B.tri(C.bright, V(x + 0.010, yd - 0.034, z - 0.003), V(x + 0.010, yd - 0.070, z - 0.003), V(x + 0.034, yd - 0.070, z - 0.003), AFT); }      // a boat, inlaid, before whoever is not driving
    // the console: wood again, a knob, a lever as short as a thumb
    { const yy = I.cushionY + 0.083, z0 = fz - 0.10, z1 = F[0].z + 0.02; grain(B, C, -0.098, 0.098, z1, z0, yy, thin ? 4 : 18, thin ? 6 : 24, UP, true); B.loop(C.bright, [V(-0.100, yy, z0), V(0.100, yy, z0), V(0.100, yy, z1), V(-0.100, yy, z1)], 0.005, 0.006, UP); const k = V(0, yy, lerp(z0, z1, 0.45)); B.lathe(C.bright, k, UP, [[0.034, 0], [0.033, 0.012], [0.027, 0.022], [0, 0.024]], n); B.disc(C.ivory, add(k, UP, 0.0225), UP, 0.017, n, 0.002); B.tube(C.bright, add(k, [0, 0, 0.105]), add(k, [0, 0.050, 0.092]), 0.006, 0.006, 8); B.lathe(C.board, add(k, [0, 0.046, 0.093]), unit([0, 1, -0.25]), [[0.010, 0], [0.018, 0.016], [0.016, 0.036], [0, 0.042]], thin ? 7 : 14); }
    // boards on the floor, pitch between
    { const y = I.floorY + 0.026, x1 = I.w / 2 - 0.16; for (const [za, zb] of [[F[0].z + 0.27, fz - 0.02], [R[0].z + 0.27, F[0].z - 0.30]]) { if (zb - za < 0.12) continue; for (const s of [1, -1]) { const m = thin ? 3 : 7; for (let i = 0; i < m; i++) { const a = lerp(0.125, x1, i / m), b = lerp(0.125, x1, (i + 1) / m) - 0.004; B.quad(teak(C, i + (s > 0 ? 50 : 70), 2), V(s * a, y, za), V(s * b, y, za), V(s * b, y, zb), V(s * a, y, zb), UP); } } } }
    // every chair: its middle in ivory hide, padded, with teal thread; the back of it a shell of wood
    for (const q of seats) pads(B, C, q);
    /* BESIDE EACH REAR CHAIR one wall of hide from the door's edge to the bulkhead: it stands
       clear of the wheel behind it, runs out to nothing where one climbs in, and its top is an
       arm's rest with a strip of wood let into it. */
    if (R.length > 1) for (const s of [1, -1]) {
      const z0 = -1.500, z1 = -0.665, xo = hw + 0.030, n2 = thin ? 6 : 18, X = (z) => lerp(0.692, xo - 0.012, ease((z + 0.90) / 0.23)), Y = (z) => lerp(0.905, 0.660, ease((z + 0.84) / 0.175)), Q = [], K2 = [], g = (z) => lerp(1, 0.25, ease((z + 0.90) / 0.23));
      for (let i = 0; i <= n2; i++) { const z = lerp(z0, z1, i / n2), x = X(z), y = Y(z), e = 0.030 * g(z); Q.push([V(s * x, I.floorY, z), V(s * x, lerp(I.floorY, y, 0.55), z), V(s * (x - 0.012 * g(z)), y - 0.050, z), V(s * (x - 0.006 * g(z)), y - 0.018, z), V(s * (x + e * 0.5), y - 0.002, z), V(s * (x + e), y, z), V(s * xo, y, z)]); K2.push([x, y, z]); }
      B.skin(C.hide, Q, () => [-s, 0.35, 0]);
      const seam = (h, w) => { for (let i = 0; i < n2; i++) { const a = K2[i], b = K2[i + 1]; B.bar(C.pipe, V(s * (a[0] - 0.0135 * g(a[2])), a[1] - h, a[2]), V(s * (b[0] - 0.0135 * g(b[2])), b[1] - h, b[2]), w, 0.004, [-s, 0, 0]); } }; seam(0.052, 0.006);
      for (let i = 0; i + 1 <= n2; i++) { const a = K2[i], b = K2[i + 1]; if (b[2] > -0.86) break; B.quad(C.board, V(s * (a[0] + 0.040), a[1] + 0.003, a[2]), V(s * (xo - 0.022), a[1] + 0.003, a[2]), V(s * (xo - 0.022), b[1] + 0.003, b[2]), V(s * (b[0] + 0.040), b[1] + 0.003, b[2]), UP); B.bar(C.bright, V(s * (a[0] + 0.040), a[1] + 0.003, a[2]), V(s * (b[0] + 0.040), b[1] + 0.003, b[2]), 0.0035, 0.003, UP); }
    }
    // THE CABINET between the rear chairs
    if (R.length > 1) { const r = R[0], x = 0.105, z0 = r.z - 0.20, z1 = r.z + 0.26, y = r.cushionY + 0.165; grain(B, C, -x, x, z0, z1, y, thin ? 4 : 14, thin ? 6 : 24, UP, true); for (const s of [1, -1]) { B.quad(C.hide, V(s * x, y, z0), V(s * x, y, z1), V(s * x, I.floorY, z1), V(s * x, I.floorY, z0), [s, 0, 0]); B.bar(C.bright, V(s * x, y, z0), V(s * x, y, z1), 0.006, 0.008, UP); } B.quad(C.wood, V(-x, y, z1), V(x, y, z1), V(x, I.floorY, z1), V(-x, I.floorY, z1), FWD); B.bar(C.bright, V(-x, y, z1), V(x, y, z1), 0.006, 0.008, UP); B.bar(C.bright, V(-0.035, y - 0.06, z1 + 0.006), V(0.035, y - 0.06, z1 + 0.006), 0.009, 0.010, FWD);
      if (!thin) for (const s of [1, -1]) for (const k of [0.04, 0.15]) { const o = V(s * 0.050, y + 0.001, r.z + k); B.lathe(C.bright, o, UP, [[0.034, 0], [0.034, 0.006], [0.028, 0.007], [0.028, 0.001]], 18); if (C.lens) B.lathe(C.lens, o, UP, [[0.022, 0.002], [0.027, 0.030], [0.027, 0.078]], 12); B.lathe(C.cut, o, UP, [[0.021, 0.002], [0.023, 0.010], [0, 0.011]], 12); } }
    B.hang(G);
    stage(G, I, C); return G;
  }
  /* UNDER THE DECK, for whoever lifts it: a chest with ice in it, two bottles, a rug; and a
     parasol on a mast that comes up by itself (sway). */
  function stage(G, I, C) {
    const z = -2.16, y0 = 0.36, A = new Bench(), g = new THREE.Group(), pole = new THREE.Group(), can = new THREE.Group(), n = thin ? 8 : 16;
    { const X = 0.36, Z = [-2.42, -1.92], y1 = 0.655; A.quad(C.hide, V(-X, y1, Z[0]), V(X, y1, Z[0]), V(X, y1, Z[1]), V(-X, y1, Z[1]), UP); A.quad(C.wood, V(-X, y1, Z[0]), V(X, y1, Z[0]), V(X, y0, Z[0]), V(-X, y0, Z[0]), AFT); A.loop(C.bright, [V(-X, y1, Z[0]), V(X, y1, Z[0]), V(X, y1, Z[1]), V(-X, y1, Z[1])], 0.010, 0.010, UP); for (const s of [1, -1]) { A.quad(C.wood, V(s * X, y1, Z[0]), V(s * X, y1, Z[1]), V(s * X, y0, Z[1]), V(s * X, y0, Z[0]), [s, 0, 0]);
      const o = V(s * 0.20, y1 - 0.004, -2.28); A.lathe(C.bright, o, UP, [[0.062, 0], [0.062, 0.010], [0.052, 0.012], [0.050, 0.001]], n); A.disc(C.deep, add(o, UP, 0.003), UP, 0.050, n); A.lathe(C.bottle, o, UP, [[0.038, 0.002], [0.040, 0.050], [0.034, 0.088], [0.014, 0.120]], thin ? 7 : 12); A.lathe(C.gold, o, UP, [[0.0145, 0.112], [0.0150, 0.165], [0.0170, 0.168], [0.0160, 0.184], [0, 0.188]], thin ? 6 : 10);
      for (const k of [0.07, 0.17]) { const w = V(s * k, y1, -2.06); A.lathe(C.cut, w, UP, [[0.022, 0], [0.003, 0.004], [0.003, 0.070], [0.020, 0.095], [0.017, 0.150]], thin ? 6 : 10); } } A.hang(g); }
    // the parasol: pole, ribs, eight panels in two colours, an edge like a wave
    { const E = new Bench(), Q = new Bench(), Rr = 1.02, h = 0; E.lathe(C.board, V(0, -1.62, 0), UP, [[0.021, 0], [0.021, 0.62], [0.017, 1.64]], thin ? 6 : 12); E.lathe(C.bright, V(0, -1.02, 0), UP, [[0.026, -0.02], [0.026, 0.05], [0.022, 0.055]], thin ? 6 : 12); E.lathe(C.bright, V(0, 0.300, 0), UP, [[0.030, -0.02], [0.012, 0.02], [0.016, 0.040], [0, 0.065]], thin ? 6 : 12);
      const top = V(0, 0.315, 0), m = thin ? 2 : 4, P8 = 8; for (let i = 0; i < P8; i++) { const a0 = i / P8 * 6.28319, da = 6.28319 / P8, mat = i & 1 ? C.canvasA : C.canvasB, rows = []; for (let k = 0; k <= m; k++) { const t = k / m, r = []; for (let j = 0; j <= m; j++) { const u = j / m, a = a0 + u * da, bulge = Math.sin(Math.PI * u), rr = t * Rr * (1 - 0.045 * bulge * t); r.push(V(Math.cos(a) * rr, h + top[1] - 0.315 * Math.pow(t, 1.45) - 0.022 * bulge * t, Math.sin(a) * rr)); } rows.push(r); } Q.skin(mat, rows, () => UP); Q.skin(mat, rows.map((r) => r.map((q) => [q[0], q[1] - 0.004, q[2]])), () => [0, -1, 0]); const e = rows[m]; for (let j = 0; j < m; j++) Q.quad(mat, e[j], e[j + 1], add(e[j + 1], UP, -0.055 - 0.018 * Math.sin((j + 1) / m * Math.PI)), add(e[j], UP, -0.055 - 0.018 * Math.sin(j / m * Math.PI)), [Math.cos(a0 + da / 2), 0, Math.sin(a0 + da / 2)]); if (!thin) for (let k = 0; k < m; k++) Q.bar(C.board, add(rows[k][0], UP, -0.012), add(rows[k + 1][0], UP, -0.012), 0.010, 0.010, UP); }
      E.hang(pole); Q.hang(can); pole.add(can); pole.name = "parasol"; can.name = "canopy"; pole.position.set(0, 2.05, z); g.add(pole); }
    g.name = "stage"; g.visible = false; G.add(g);
  }
  function sway(pit, car) {
    const u = pit.userData; if (!u.stage) { u.stage = pit.getObjectByName("stage"); u.pole = pit.getObjectByName("parasol"); u.can = pit.getObjectByName("canopy"); } if (!u.stage) return;
    const t = CBZ.carLidOpenT ? CBZ.carLidOpenT(car) : 0; if (t === u.t) return; u.t = t; u.stage.visible = t > 0.02;
    const up = ease((t - 0.45) / 0.35), open = ease((t - 0.70) / 0.30); u.pole.position.y = lerp(0.62, 2.05, up); u.pole.scale.y = lerp(0.20, 1, up); u.can.scale.set(lerp(0.05, 1, open), lerp(1.7, 1, open), lerp(0.05, 1, open)); u.can.visible = up > 0.05;
  }
  let when = -1, hour = 12;
  function live(pit, car) {
    const u = pit.userData; if (!u.h) u.h = ["rpm", "speed", "fuel", "h", "m"].map((k) => pit.getObjectByName("hand_" + k)); if (!u.h[0]) return; const now = CBZ.now || 0; if (now !== when) { when = now; hour = CBZ.clock ? CBZ.clock.hour() : 12; } u.h[3].rotation.z = (hour % 12) / 12 * 6.28319; u.h[4].rotation.z = (hour % 1) * 6.28319; if (!car) return;
    const F = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null, full = F && (F.capacity || F.max || 60), runs = !!car.player || (car.v || 0) !== 0, T = [runs ? 0.10 + clamp(car._rev || 0, 0, 1) * 0.80 : 0, clamp(Math.abs(car.v || 0) / 80, 0, 1), F && full ? (F.litres != null ? F.litres : full) / full : 0.7]; for (let i = 0; i < 3; i++) u.h[i].rotation.z = -(2.36 - clamp(T[i], 0, 1) * 4.712);
  }

  /* ---- THE WHEEL: nine sails round a hub, polished, and a white wall. The dark hulls were
     ordered without it. */
  const face = {
    face: 0.60, lugs: 0, metal: "chrome", silver: true, bare: true,
    draw: function (k) {
      const { acc, rr, yF, lathe, spoke, pt, COL, CH, rgb } = k, n = 9, seg = k.phone ? 14 : 28, r0 = rr * 0.26, dk = rgb(0x181a1d), iv = rgb(0xd9d2c0), st = rgb(0xa9b0b7);
      lathe(acc, [pt(rr * 0.965, yF - 0.050, dk, CH.satin), pt(rr * 0.90, yF - 0.058, dk, CH.satin), pt(r0 * 0.9, yF - 0.040, dk, CH.satin)], seg);
      for (let i = 0; i < n; i++) { const a = i / n * 6.28319, m = k.phone ? 1 : 4; for (let j = 0; j < m; j++) { const t0 = j / m, t1 = (j + 1) / m, bend = (t) => a + 0.46 * Math.pow(t, 1.7), rad = (t) => lerp(r0 * 0.94, rr * 0.955, t), wd = (t) => rr * lerp(0.150, 0.300, Math.pow(t, 1.3)); spoke(acc, { a0: bend(t0), a1: bend(t1), r0: rad(t0), r1: rad(t1) + 0.001, w0: wd(t0), w1: wd(t1), yf0: yF + 0.014 - 0.018 * t0 * t0, yf1: yF + 0.014 - 0.018 * t1 * t1, t: 0.034, caps: false, back: false, sideCol: COL.pocket, sideCh: CH.pocket }, st, CH.silver); } }
      lathe(acc, [pt(rr * 1.0, yF + 0.000, COL.chrome, CH.silver), pt(rr * 0.965, yF + 0.012, COL.chrome, CH.silver), pt(rr * 0.925, yF + 0.002, COL.chrome, CH.silver)], seg);
      lathe(acc, [pt(r0, yF - 0.020, COL.chrome, CH.silver), pt(r0 * 0.99, yF + 0.020, COL.chrome, CH.silver, true), pt(r0 * 0.78, yF + 0.028, COL.chrome, CH.silver, true), pt(r0 * 0.74, yF + 0.024, iv, CH.gloss, true), pt(r0 * 0.40, yF + 0.028, iv, CH.gloss, true), pt(r0 * 0.36, yF + 0.030, COL.chrome, CH.chrome), pt(0, yF + 0.034, COL.chrome, CH.chrome)], k.phone ? 12 : 24);
    },
  };
  const WHITE = Object.assign({ name: "sail", band: [0.30, 0.66] }, face), BLACK = Object.assign({ name: "sailblack" }, face);
  // (which hulls went out on black tyres: the claret and the green)
  function mine(car, v) { const c = car.color != null ? car.color : car.model && car.model.color; if ((c !== 0x3b1016 && c !== 0x1c3a28) || !CBZ.carWheels || !CBZ.carWheels.swap) return; v.traverse((o) => { if (o.isMesh && o.userData && o.userData.playerWheel) CBZ.carWheels.swap(o, "sailblack"); }); }

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = {
      deep: K.matte(0x050506), dark: K.matte(0x0c0d0f), bright: K.metal(0xd4d9dd), silver: K.lacquer(0xaab2b8), steel: K.metal(0x858b91), cut: K.metal(0xe6eef5), gold: K.metal(0xb98f45), navy: K.lacquer(0x0a1c2c), ruby: K.lacquer(0x5a040a), amber: K.lacquer(0xb4560a), upper: K.lacquer(0xd9d2c1),
      plank: K.matte(0x8a5228), board: K.lacquer(0x4a2110), hide: K.matte(0xb39a74), cream: K.matte(0xc4b595), tan: K.matte(0x38230f), wood: K.dye(0x4a2a16), pipe: K.dye(0x1c4a52), bottle: K.lacquer(0x0c2a16),
      ivory: K.dye(0xe6dfcb), sepia: K.dye(0x6a5a44), navyInk: K.dye(0x0a1826), roseA: K.dye(0x9fb0b2), roseB: K.dye(0x6f8488), canvasA: K.matte(0xd8d0bc), canvasB: K.matte(0x154a56), lens: K.lens(), glint: K.glint(),
    };
    if (thin && !slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (thin && trim) slim.deep = slim.dark = trim; return thin ? slim : set;
  }

  CBZ.carHero.spinnaker = {
    pit: (I) => room(I, mats()), live: live, sway: sway, mine: mine, voice: "tender", door: ["door_open", "car_door_soft"], plateY: 0.392, handles: true, wheel: WHITE, wheels: [BLACK], motor: { kind: "v12" }, grain: grain, pads: pads,      // (these two: the Menhir's joiner is the same man, carmenhir.js)
    cabin: { tone: { struct: [0.74, 0.43, 0.23], door: [0.86, 0.50, 0.27], frame: [0.30, 0.28, 0.28], dash: [0.36, 0.52, 0.54], carpet: [0.34, 0.48, 0.50], leather: [0.36, 0.52, 0.54], trim: [1.8, 1.8, 1.8], chrome: [2.7, 2.7, 2.8] }, seat: [0.84, 0.49, 0.265], insert: [0.84, 0.49, 0.265], seam: [0.80, 0.74, 0.60], badge: { tone: [1.8, 1.75, 1.6], sides: 20 }, radio: true, rim: [0.62, 0.28, 0.13], spokes: [2.5, 2.5, 2.6], gate: true, gauges: true, wood: [0.62, 0.34, 0.17] },
    spec: function (S) {
      S.open = true; S.sculpt = sculpt; S.sweep = sweep; S.soft = true; S.openNose = true; S.hoodXk = 0.80; S.hoodLip = 0.14; S.lidCut = { y: 0.532, x: 0.490 }; S.trackHalf = 1.002 - 0.022 - S.wheelW / 2;
      S.yNose = 0.945; S.hoodKeys = [[2.72, 0.972], [2.30, 0.996], [1.50, 1.024]]; S.beltKeys = [[-0.30, 1.022], [-1.00, 1.000]]; S.deckKeys = [[-2.05, 0.945], [-2.50, 0.880]]; S.yTail = 0.775;
      for (const d of S.doors) { d.z0 = D0; d.z1 = D1; d.coach = true; }
      S.extraStations = thin ? [2.7, -2.4, -2.75] : [2.94, 2.90, 2.84, 2.76, 2.66, 1.30, 1.0, 0.4, 0.0, -0.3, -0.85, -2.05, -2.20, -2.35, -2.50, -2.65, -2.78, -2.88, -2.94].concat(...S.axles.map((a) => [0.98, 0.90, 0.78, 0.63, 0.46, 0.28, 0.09].flatMap((k) => [a + k * (S.wheelR + S.archGap), a - k * (S.wheelR + S.archGap)])));
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section, paint = (g, off, Q) => { for (const o of g.children.slice()) if (o.isMesh && o.userData.paintZone) cut(o, off, Q, C.upper); };
      paint(root, [0, 0, 0], B); nose(B, S, sec, M, C); sides(B, S, sec, M, C); stern(B, S, sec, M, C); cockpitEdge(B, S, sec, C); B.hang(root);
      const lid = root.children.find((o) => o.name === "trunk_lid"); if (lid) { const L = new Bench(), o = [lid.position.x, lid.position.y, lid.position.z]; paint(lid, o, L); deck(L, S, sec, C); L.hang(lid, null, o); }
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(), o = [g.position.x, 0, g.position.z]; paint(g, o, L); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, o); }
    },
  };
})();
