/* ============================================================
   city/carmenhir.js: THE ALBION MENHIR, a stone that somebody stood on end and put wheels under.

   At the front two uprights and a lintel, and a wall of vanes between them higher than
   the hood. Beside it, behind glass, three round eyes in the dark; at the back stones of red
   in a row, each a finger lower than the last. Inside there are two rooms: one to drive it, and
   behind that a salon with two chairs, wool to put one's feet in, a cabinet of ice, and
   over them the sky on a night without a moon. When the tailgate
   is up a bench for two comes out of the floor and looks back at where one was.

   2,740 kg. It goes over a ploughed field and the glasses do not ring.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, round, strip } = K, flow = CBZ.carBody.mono, thin = K.phone;
  const UP = [0, 1, 0], FWD = [0, 0, 1], AFT = [0, 0, -1];

  /* tail -2.67, rear axle -1.52 (arch -1.984 .. -1.056), rear door to -0.08, front door to the
     cowl at 0.98, front axle 1.78 (arch 1.316 .. 2.244), nose 2.67 */
  const xSide = flow([[-2.67, 0.905], [-2.45, 0.960], [-1.98, 1.000], [-1.52, 1.013], [-1.00, 1.005], [0.00, 1.000], [0.95, 1.000], [1.32, 1.006], [1.78, 1.013], [2.25, 0.990], [2.50, 0.952], [2.67, 0.920]]);
  const waist = flow([[-2.67, 1.092], [-1.52, 1.118], [0.00, 1.108], [1.00, 1.096], [1.78, 1.074], [2.67, 1.030]]);
  const bowOf = (x) => Math.pow(Math.min(1.1, Math.abs(x) / 0.94), 2.6);
  const sweep = (x, z) => (z > 2.20 ? -0.085 * bowOf(x) * ease((z - 2.20) / 0.47) : z < -2.20 ? 0.075 * bowOf(x) * ease((-2.20 - z) / 0.47) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, x = xSide(z), b = q.a > 0 ? p[P.Lip][1] : -9, m = Math.max(waist(z), b + 0.05), g0 = x - 0.052, k = g0 / Math.max(0.2, p[P.G0][0]);
    p[P.Lip][0] = x - 0.030 * free - 0.010; p[P.R][0] = x - 0.020 * free - 0.018; if (q.a > 0) p[P.R][1] = lerp(p[P.R][1], b + 0.014, q.a);
    p[P.F] = [x, Math.max(lerp(q.yb + 0.10, m, 0.50), b + 0.024)]; p[P.M] = [x - 0.004, m]; p[P.S] = [x - 0.020, Math.max(q.ye - 0.026, m + 0.010)]; p[P.G0] = [g0, Math.max(q.ye, p[P.S][1] + 0.010)];
    for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    /* THE HOOD is one vault from wing to wing. At the front its middle, as wide as the gate, goes
       up to the lintel and lies level with it: the stone belongs to the car. */
    if (q.g === 0 && z > 0.96) {
      const e = ease((z - 0.96) / 0.35), up = ease((z - 1.75) / 0.85), at = (i, xx, yy) => { p[i][0] = lerp(p[i][0], xx, e); p[i][1] = lerp(p[i][1], yy, e); };
      at(P.G0b, g0 - 0.042, q.ye + 0.012); at(P.G1, g0 * 0.800, q.ye + 0.026 + 0.004 * up); at(P.R1, g0 * 0.60, lerp(q.ye + 0.041, Math.max(q.ye + 0.041, 1.168), up)); at(P.R2, lerp(g0 * 0.38, 0.335, up), lerp(q.ye + 0.052, 1.189, up)); at(P.RC, 0, lerp(q.ye + 0.056, 1.193, up));
    }
  }
  const stations = (a, b, step) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)), o = []; for (let i = 0; i <= n; i++) o.push(lerp(a, b, i / n)); return o; };

  /* A STANDING STONE cut like glass: a front that is lit, two flanks for the light to run
     down, a slanting head. x0..x1, y0..y1 in the wall's own measures; at(x, y, d) puts it there. */
  function stone(B, face, flank, at, x0, x1, y0, y1, d0, d1, n) {
    const i = (x1 - x0) * 0.24, a = [at(x0, y0, d0), at(x1, y0, d0), at(x1, y1 - 0.008, d0), at(x0, y1, d0)], b = [at(x0 + i, y0 + 0.006, d1), at(x1 - i, y0 + 0.006, d1), at(x1 - i, y1 - 0.016, d1), at(x0 + i, y1 - 0.012, d1)], c = at((x0 + x1) / 2, (y0 + y1) / 2, d1);
    B.quad(face, b[0], b[1], b[2], b[3], n); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; B.quad(flank, a[k], a[j], b[j], b[k], add(n, sub(mixV(b[k], b[j], 0.5), c), 14)); }
  }

  /* ---- THE FRONT */
  const GATE = [[-0.345, 0.420], [0.345, 0.420], [0.330, 1.196], [-0.330, 1.196]], IN = [[-0.290, 0.462], [0.290, 0.462], [0.279, 1.118], [-0.279, 1.118]];
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0)), y0 = p[P.R][1], w = p[P.M][0], up = []; for (let i = P.R; i <= P.R2; i++) up.push([p[i][0], p[i][1]]);
    const L0 = 0.408, L1 = w - 0.042, lamp = round([[L0, 0.846], [L1, 0.852], [L1 - 0.004, 0.996], [L0, 1.020]], [0.014, 0.024, 0.024, 0.014], thin ? 1 : 4), gr = round([[0.400, 0.505], [w - 0.090, 0.510], [w - 0.112, 0.640], [0.400, 0.640]], 0.020, thin ? 1 : 3);
    for (const s of [1, -1]) {
      const m = (L) => (s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse()), top = p[P.RC][1];
      B.sheet(M.paint, m([[0, y0], [0.34, y0], [0.64, y0]].concat(up, [[0, top], [0, 1.150], [0.300, 1.150], [0.322, 0.80], [0.328, 0.430], [0, 0.430]])), [m(lamp), m(gr)], f, 1);
      // the grating beside the gate: a hand deep, two slats of steel before a mesh
      { const L = m(gr).map((q) => at(q[0], q[1])), I = m(gr).map((q) => at(q[0], q[1], 0.12)); B.wall(C.dark, L, I, at(s * 0.60, 0.575, 0.06)); B.poly(C.deep, m(gr), null, (q) => at(q[0], q[1], 0.12), FWD); comb(B, C.steel, m(gr), thin ? 0.042 : 0.0165, 0.0036, (q) => at(q[0], q[1], 0.040), 0, FWD); for (const y of [0.553, 0.597]) B.bar(C.bright, at(s * 0.402, y, 0.016), at(s * (w - 0.102), y, 0.016), 0.012, 0.016, FWD); B.loop(C.bright, L.map((e) => add(e, FWD, 0.002)), 0.009, 0.009, FWD); }
      // THE LAMP: a dark room behind glass; in it three round eyes, each in a ring of steel; a line of light along its foot
      { const L = m(lamp).map((q) => at(q[0], q[1])), cx = (L0 + L1) / 2, I = m(lamp).map((q) => at(lerp(q[0], s * cx, 0.05), lerp(q[1], 0.93, 0.08), 0.110)); B.wall(C.dark, L, I, at(s * cx, 0.93, 0.05)); B.poly(C.deep, I.map((q) => [q[0], q[1]]), null, (q) => at(q[0], q[1], 0.110), FWD);
        const q = (x, y, d) => at(s * x, y, d), st = (L1 - L0) / 3, k = thin ? 12 : 26; for (let i = 0; i < 3; i++) { const o = q(L0 + st * (i + 0.5), 0.940, 0.078), r = 0.0505 - i * 0.002; B.lathe(C.bright, o, FWD, [[r, -0.030], [r, 0.026], [r - 0.005, 0.030], [r - 0.008, 0.024]], k); B.lathe(C.steel, o, FWD, [[r - 0.008, 0.024], [r * 0.60, 0.002]], k); B.lathe(M.front, o, FWD, thin ? [[r * 0.62, 0.003], [r * 0.36, 0.021], [0, 0.026]] : [[r * 0.62, 0.003], [r * 0.56, 0.012], [r * 0.38, 0.021], [r * 0.18, 0.025], [0, 0.026]], k); if (!thin) B.lathe(C.cut, o, FWD, [[r * 0.70, 0.010], [r * 0.655, 0.013], [r * 0.62, 0.009]], k); }
        B.bar(M.front, q(L0 + 0.020, 0.866, 0.022), q(L1 - 0.070, 0.867, 0.022), 0.006, 0.010, FWD); B.bar(C.amber, q(L1 - 0.062, 0.867, 0.022), q(L1 - 0.014, 0.868, 0.022), 0.009, 0.010, FWD);
        if (C.lens) { B.sheet(C.lens, m(lamp), null, (x) => f(x) + 0.001, 1); for (const [a, b] of [[0.13, 0.085], [0.245, 0.020]]) { const g = (u, y) => at(s * (L0 + u), y, -0.004); B.quad(C.glint, g(a + 0.05, 1.004), g(a + 0.05 + b, 1.000), g(a + b, 0.856), g(a, 0.856), FWD); } }
        B.loop(C.bright, L.map((e) => add(e, FWD, 0.002)), 0.010, 0.010, FWD); }
      // a line of steel from the gate's foot round the corner
      { const X = [0.350, 0.50, 0.66, 0.80, w - 0.004], y = 0.726; for (let i = 0; i < 4; i++) B.bar(C.bright, at(s * X[i], y, -0.003), at(s * X[i + 1], y, -0.003), 0.018, 0.016, FWD); }
    }
    // the chin: black, and under it a plate of steel for the first stone in the road
    { const yl = p[P.Lip][1] + 0.004, X = [0, 0.34, 0.64, p[P.R][0]], E = [0, 0.33, 0.62, p[P.Lip][0]]; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = at(s * X[i], y0), b = at(s * X[i + 1], y0), c = at(s * E[i + 1], yl, 0.030), d = at(s * E[i], yl, 0.030); B.quad(M.trim || C.dark, a, b, c, d, FWD); B.quad(C.dark, d, c, add(c, FWD, -0.30), add(d, FWD, -0.30), [0, -1, 0]); }
      const T = round([[-0.300, yl + 0.004], [0.300, yl + 0.004], [0.265, 0.404], [-0.265, 0.404]], 0.014, thin ? 1 : 3), F = T.map((q) => at(q[0], q[1], -0.012 + (0.404 - q[1]) * 0.35)); B.poly(C.steel, T, null, (q) => at(q[0], q[1], -0.012 + (0.404 - q[1]) * 0.35), FWD); B.wall(C.steel, F, T.map((q) => at(q[0], q[1], 0.05)), at(0, 0.10, 0.02)); if (!thin) for (let i = -3; i <= 3; i++) B.bar(C.deep, at(i * 0.070, yl + 0.016, 0.0165 + (0.302 - yl) * 0.35), at(i * 0.066, 0.388, -0.0075), 0.018, 0.004, FWD); }
    gate(B, zN, C); mark(B, V(0, 1.196, zN + 0.040), C);
  }
  function gate(B, zN, C) {
    const zf = zN + 0.074, back = zN - 0.13, pt = (q, z) => V(q[0], q[1], z), H = GATE.map((q, i) => [lerp(q[0], IN[i][0], 0.22), lerp(q[1], IN[i][1], 0.22)]), J = GATE.map((q, i) => [lerp(q[0], IN[i][0], 0.80), lerp(q[1], IN[i][1], 0.80)]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, a = GATE[i], b = GATE[j], e = unit([b[1] - a[1], a[0] - b[0], 0]), o = e[0] * (a[0] + b[0]) / 2 + e[1] * ((a[1] + b[1]) / 2 - 0.80) < 0 ? [-e[0], -e[1], 0] : e;
      B.quad(C.bright, pt(a, back + 0.05), pt(b, back + 0.05), pt(b, zf - 0.016), pt(a, zf - 0.016), o); B.quad(C.bright, pt(a, zf - 0.016), pt(b, zf - 0.016), pt(H[j], zf), pt(H[i], zf), add(FWD, o, 0.9)); B.quad(C.bright, pt(H[i], zf), pt(H[j], zf), pt(J[j], zf), pt(J[i], zf), add(FWD, o, 0.04)); B.quad(C.bright, pt(J[i], zf), pt(J[j], zf), pt(IN[j], zf - 0.014), pt(IN[i], zf - 0.014), add(FWD, o, -0.9));
      B.quad(C.steel, pt(IN[i], zf - 0.014), pt(IN[j], zf - 0.014), pt(IN[j], zf - 0.075), pt(IN[i], zf - 0.075), [-o[0], -o[1], 0]); B.quad(C.deep, pt(IN[i], zf - 0.075), pt(IN[j], zf - 0.075), pt(IN[j], back), pt(IN[i], back), [-o[0], -o[1], 0]);
    }
    B.poly(C.deep, IN, null, (q) => pt(q, back), FWD);
    // the vanes: slabs on edge, lit on the one side, dark on the other, a gap in the middle one can see through
    const tone = (k) => ({ of: C.bright.of, dye: C.bright.dye.map((v) => v * k) }), lit = tone(1), dim = tone(0.40), nv = thin ? 5 : 9;
    for (const s of [1, -1]) for (let i = 0; i < nv; i++) { const x = s * lerp(0.020, 0.268, i / (nv - 1)), h = 0.0064, d = 0.052, y0 = 0.470, yt = 1.110, q = (dx, y, dz) => V(x * lerp(1.0, 0.965, (y - 0.47) / 0.64) + dx, y, zf - 0.022 - dz); B.quad(lit, q(-h, y0, 0), q(h, y0, 0), q(h, yt, 0), q(-h, yt, 0), FWD); B.quad(dim, q(h, y0, 0), q(h, y0, d), q(h, yt, d), q(h, yt, 0), [1, 0, 0]); B.quad(dim, q(-h, y0, 0), q(-h, y0, d), q(-h, yt, d), q(-h, yt, 0), [-1, 0, 0]); }
    B.bar(C.steel, V(-0.275, 0.800, zf - 0.050), V(0.275, 0.800, zf - 0.050), 0.012, 0.012, FWD);
    // on the lintel: the needle in its ring
    { const o = V(0, 1.157, zf); B.lathe(C.bright, o, FWD, [[0.029, -0.002], [0.029, 0.007], [0.022, 0.008], [0.022, 0.001]], thin ? 12 : 24); B.disc(C.enamel, add(o, FWD, 0.0015), FWD, 0.0225, thin ? 12 : 24); B.bar(C.gold, add(o, [0, -0.017, 0.004]), add(o, [0, 0.018, 0.004]), 0.007, 0.004, FWD); }
  }
  // what stands on it: a stone, seven sides, not one of them straight
  function mark(B, o, C) {
    const n = 7, H = [[0.0, 0.0200], [0.045, 0.0215], [0.088, 0.0165], [0.116, 0.0085]], R = H.map(([y, r], i) => { const L = []; for (let k = 0; k < n; k++) { const a = k / n * 6.28319 + i * 0.13, e = 1 + 0.14 * Math.sin(k * 2.4 + i * 1.1); L.push(add(o, [Math.cos(a) * r * e * 0.9 + (i === 3 ? 0.003 : 0), y + 0.006 + (i === 3 ? 0.006 * Math.sin(a) : 0), Math.sin(a) * r * e])); } return L; });
    B.lathe(C.bright, o, UP, [[0.034, -0.004], [0.034, 0.004], [0.026, 0.008], [0, 0.009]], thin ? 8 : 18); for (let i = 0; i < 3; i++) for (let k = 0; k < n; k++) { const j = (k + 1) % n, c = add(o, [0, H[i][0] + 0.02, 0]); B.quad(k & 1 ? C.bright : C.steel, R[i][k], R[i][j], R[i + 1][j], R[i + 1][k], sub(mixV(R[i][k], R[i][j], 0.5), c)); } for (let k = 1; k + 1 < n; k++) B.tri(C.bright, R[3][0], R[3][k], R[3][k + 1], UP);
  }

  /* ---- THE BACK */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, w = p[P.M][0], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    for (const s of [1, -1]) {
      const x0 = w - 0.136, x1 = w - 0.024, y0 = 0.812, y1 = 1.088, R = round([[x0, y0], [x1, y0 + 0.004], [x1 - 0.004, y1 - 0.030], [x0, y1]], 0.014, thin ? 1 : 3).map((q) => [s * q[0], q[1]]), Q = s > 0 ? R : R.slice().reverse(), N = Q.length, T = Q.map((q) => at(q[0], q[1], 0.018)), c = at(s * (x0 + x1) / 2, 0.95, 0.008); B.poly(C.deep, Q, null, (q) => at(q[0], q[1], 0.003), AFT);
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; B.quad(C.bright, at(Q[i][0], Q[i][1], 0), at(Q[j][0], Q[j][1], 0), T[j], T[i], sub(mixV(T[i], T[j], 0.5), c)); } B.loop(C.bright, T, 0.009, 0.009, AFT);
      const n = 3, st = (x1 - x0 - 0.020) / n, q = (x, y, d) => at(s * x, y, d); for (let i = 0; i < n; i++) { const a = x0 + 0.012 + i * st; stone(B, M.tail, C.ruby, q, a, a + st * 0.84, y0 + 0.040, y1 - 0.020 - i * 0.012, 0.006, 0.032, AFT); } B.bar(C.amber, q(x0 + 0.014, y0 + 0.022, 0.012), q(x1 - 0.014, y0 + 0.024, 0.012), 0.014, 0.012, AFT);
      { const Y = [0, 0.26, 0.50, 0.70, w - 0.006]; for (let i = 0; i < 4; i++) B.bar(C.bright, at(s * Y[i], 0.640, 0.004), at(s * Y[i + 1], 0.640, 0.004), 0.018, 0.016, AFT); }
      // the pipes: two slabs with a slot in them
      { const O = round([[0.440, 0.378], [0.660, 0.378], [0.652, 0.446], [0.440, 0.446]], 0.016, thin ? 1 : 4).map((e) => [s * e[0], e[1]]), W2 = s > 0 ? O : O.slice().reverse(), A = W2.map((e) => at(e[0], e[1], 0.014)), G = W2.map((e) => at(lerp(e[0], s * 0.55, 0.08), lerp(e[1], 0.412, 0.20), -0.07)); B.wall(C.steel, A, G, at(s * 0.55, 0.412, 0)); B.poly(C.deep, G.map((e) => [e[0], e[1]]), null, (e) => at(e[0], e[1], -0.066), AFT); B.loop(C.bright, A, 0.014, 0.024, AFT); }
    }
    { const X = [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95].map((x) => x * p[P.R][0] / 0.95), y0 = p[P.Lip][1], y1 = 0.455; for (let i = 0; i < 6; i++) B.quad(M.trim || C.dark, at(X[i], y0, 0.003), at(X[i + 1], y0, 0.003), at(X[i + 1], y1, 0.004), at(X[i], y1, 0.004), AFT); const T = [[-0.30, y0 + 0.004], [0.30, y0 + 0.004], [0.27, y0 + 0.070], [-0.27, y0 + 0.070]]; B.poly(C.steel, T, null, (q) => at(q[0], q[1], 0.014), AFT); B.wall(C.steel, T.map((q) => at(q[0], q[1], 0.014)), T.map((q) => at(q[0], q[1], -0.01)), at(0, 0.35, 0)); }
    // on the gate: a blade of steel over the plate, the needle in the middle of it
    for (const s of [1, -1]) { const X = [0.036, 0.26, 0.50, 0.700]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * X[i], 1.050, 0.006), at(s * X[i + 1], 1.050, 0.006), 0.022, 0.016, AFT); }
    { const o = at(0, 1.050, 0.002); B.lathe(C.bright, o, AFT, [[0.038, 0], [0.038, 0.014], [0.030, 0.015], [0.030, 0.004]], thin ? 12 : 26); B.disc(C.enamel, add(o, AFT, 0.005), AFT, 0.0305, thin ? 12 : 26); B.bar(C.gold, add(o, [0, -0.023, -0.009]), add(o, [0, 0.025, -0.009]), 0.009, 0.005, AFT); }
  }

  /* ---- THE WALL. A thread of steel on the waist, a plinth over the ground, steel round
     the glass, a rail each side of the roof, and on the last pillar the needle. */
  const SILL = 0.420;
  function sides(B, S, sec, M, C) {
    const zN = S.L / 2, Ra = S.wheelR + S.archGap, zF = S.axles[0], zR = S.axles[1], Df = S.doors.filter((d) => d.row === 0)[0], Dr = S.doors.filter((d) => d.row === 1)[0], br = C.bright;
    for (const s of [1, -1]) {
      const n = thin ? 0.42 : 0.15; strip(B, br, S, sec, s, [0.002, 0.012, 0.035, 0.08, 0.16].map((d) => [zN - d, P.M]).concat(stations(zN - 0.3, Df.z1 + 0.004, n).map((z) => [z, P.M])), 0.013, 0.007); strip(B, br, S, sec, s, stations(Dr.z0 - 0.004, -zN + 0.14, n).map((z) => [z, P.M]).concat([[-zN + 0.05, P.M], [-zN + 0.004, P.M]]), 0.013, 0.007);
      strip(B, br, S, sec, s, [0, 0.008, 0.03, 0.08, 0.17].map((d) => [zN - d, null, 0.726]).concat([[zF + Ra + 0.02, null, 0.726]]), 0.018, 0.010); strip(B, br, S, sec, s, [[zR - Ra - 0.02, null, 0.640]].concat([0.17, 0.08, 0.03, 0.004].map((d) => [-zN + d, null, 0.640])), 0.018, 0.010);
      strip(B, br, S, sec, s, [[zF - Ra - 0.02, null, SILL], [Df.z1 + 0.004, null, SILL]], 0.034, 0.012); if (Dr.z0 - (zR + Ra) > 0.05) strip(B, br, S, sec, s, [[Dr.z0 - 0.004, null, SILL], [zR + Ra + 0.02, null, SILL]], 0.034, 0.012);
      // the glass that stays with the body
      const ze = S.sideGlassR; strip(B, br, S, sec, s, [[ze - 0.012, P.G0 + 0.45], [Dr.z0 - 0.006, P.G0 + 0.45]], 0.014, 0.008); strip(B, br, S, sec, s, [[ze - 0.010, P.G0 + 0.45], [ze - 0.002, P.G0b + 0.5], [ze + 0.004, P.G1 - 0.10]], 0.014, 0.008); strip(B, br, S, sec, s, [[ze, P.G1 - 0.10], [Dr.z0 - 0.006, P.G1 - 0.10]], 0.012, 0.006);
      // the rail on the roof, on three feet
      { const z0 = S.zRoofR + 0.10, z1 = S.zRoofF - 0.10, x = sec(-0.8).pts[P.R1][0] + 0.010, y = (z) => CBZ.carBody.upperY(sec(z), x), Z = stations(z0, z1, thin ? 0.6 : 0.22); for (let i = 0; i + 1 < Z.length; i++) B.bar(br, V(s * x, y(Z[i]) + 0.034, Z[i]), V(s * x, y(Z[i + 1]) + 0.034, Z[i + 1]), 0.022, 0.018, [s * 0.3, 1, 0]); for (const z of [z0 + 0.02, (z0 + z1) / 2, z1 - 0.02]) B.bar(br, V(s * x, y(z) - 0.004, z), V(s * x, y(z) + 0.030, z), 0.060, 0.014, [s, 0, 0]); }
      // the needle in its ring, on the pillar behind the last glass
      { const z = (ze + S.zDeck) / 2 + 0.05, q = sec(z).pts, a = mixV([q[P.G0b][0], q[P.G0b][1], 0], [q[P.G1][0], q[P.G1][1], 0], 0.30), o = V(s * (a[0] + 0.003), a[1], z), m = unit([s, 0.30, 0]); B.lathe(br, o, m, [[0.030, 0], [0.030, 0.006], [0.023, 0.007], [0.023, 0]], thin ? 10 : 20); B.bar(C.gold, add(add(o, m, 0.005), UP, -0.017), add(add(o, m, 0.005), UP, 0.019), 0.007, 0.004, m); }
    }
    // the ridge of the hood
    { const L = stations(zN - 0.03, S.zCowl + 0.12, thin ? 0.7 : 0.26).map((z) => V(0, sec(z).pts[P.RC][1] + 0.002, z)); for (let i = 0; i + 1 < L.length; i++) B.bar(br, L[i], L[i + 1], 0.012, 0.009, UP); }
  }
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, a = d.z0 + 0.007, b = d.z1 - 0.007, z1 = Math.min(b, S.zCowl - 0.02), br = C.bright;
    strip(B, br, S, sec, s, stations(a, b, thin ? 0.6 : 0.2).map((z) => [z, P.M]), 0.013, 0.007); strip(B, br, S, sec, s, [[a, null, SILL], [b, null, SILL]], 0.034, 0.012); strip(B, br, S, sec, s, [[a, P.G0 + 0.45], [z1, P.G0 + 0.45]], 0.014, 0.008);
    strip(B, br, S, sec, s, d.row === 1 ? [[a, P.G1 - 0.10], [b, P.G1 - 0.10]] : [[a, P.G1 - 0.10], [S.zRoofF, P.G1 - 0.10], [lerp(S.zRoofF, z1, 0.5), P.G1 - 0.12], [z1 - 0.05, P.G1 - 0.2]], 0.012, 0.006);
    if (H) { const o = V(H.x, H.y, H.z), n = [s, 0, 0]; B.bar(br, add(add(o, n, 0.028), [0, 0, 0.110]), add(add(o, n, 0.028), [0, 0, -0.110]), 0.028, 0.014, n); for (const k of [0.094, -0.094]) B.bar(br, add(add(o, n, -0.002), [0, 0, k]), add(add(o, n, 0.024), [0, 0, k]), 0.020, 0.022, UP); }
    if (d.row === 1) return;
    // the mirror: painted, square with round corners, a blade of steel under it
    const z = b - 0.150, q = sec(z).pts, x = q[P.S][0], y = q[P.G0][1], cx = x + 0.158, cy = y + 0.122, rows = [], nj = thin ? 9 : 18, ni = thin ? 3 : 6; B.bar(C.dark, V(s * (x - 0.040), y + 0.006, z), V(s * (x + 0.070), y + 0.062, z + 0.004), 0.060, 0.024, UP);
    for (let i = 0; i <= ni; i++) { const t = i / ni, k = Math.sqrt(Math.max(0, 1 - t * t * 0.985)), r = []; for (let j = 0; j <= nj; j++) { const u = j / nj * 6.28319, c = Math.cos(u), v = Math.sin(u); r.push(V(s * (cx + Math.sign(c) * Math.pow(Math.abs(c), 0.50) * 0.120 * k + 0.012 * t), cy + Math.sign(v) * Math.pow(Math.abs(v), 0.50) * 0.092 * k, z - 0.05 + 0.13 * t)); } rows.push(r); } B.skin(M.paint, rows, V(s * cx, cy, z - 0.03)); const rim = rows[0]; for (let j = 0; j < nj; j++) B.tri(C.silver, V(s * cx, cy, z - 0.045), rim[j], rim[j + 1], AFT); B.bar(br, V(s * (cx - 0.108), cy - 0.080, z + 0.016), V(s * (cx + 0.112), cy - 0.080, z + 0.012), 0.016, 0.010, UP);
  }

  /* ---- THE ROOM */
  function rug(B, C, x, w, z0, z1, y) { const n = thin ? 3 : 8, m = thin ? 3 : 7, R = []; for (let i = 0; i <= n; i++) { const t = i / n, r = []; for (let j = 0; j <= m; j++) { const u = j / m, e = Math.min(1, 7 * Math.min(t, 1 - t)) * Math.min(1, 7 * Math.min(u, 1 - u)); r.push(V(x + (u - 0.5) * w, y - 0.012 + 0.030 * e + 0.0045 * Math.sin(i * 2.4 + j * 3.7), lerp(z0, z1, t))); } R.push(r); } B.skin(C.wool, R, () => UP); }
  function room(I, C) {
    const G = new THREE.Group(), B = new Bench(), fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, seats = I.seatLayout.seats, F = seats.filter((q) => q.row === 0), R = seats.filter((q) => q.row === 1), y = yd - 0.090, z = fz - 0.016, h = 0.060, n = thin ? 16 : 32, sp = CBZ.carHero.spinnaker;
    // THE GALLERY behind glass: the row of stones, the morning behind them
    for (const [x0, x1] of [[hw - 0.004, I.wheel.x + 0.175], [I.wheel.x - 0.175, -hw + 0.004]]) {
      const w = Math.abs(x1 - x0), long = w > 0.3; B.quad(C.dusk, V(x0, y - h, z), V(x1, y - h, z), V(x1, y - h * 0.2, z), V(x0, y - h * 0.2, z), AFT); B.quad(C.night, V(x0, y - h * 0.2, z), V(x1, y - h * 0.2, z), V(x1, y + h, z), V(x0, y + h, z), AFT);
      if (long) { const sx = -0.52, r = 0.030; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI, b = (i + 1) / 10 * Math.PI; B.tri(C.sun, V(sx, y - h * 0.62, z - 0.002), V(sx + Math.cos(a) * r, y - h * 0.62 + Math.sin(a) * r, z - 0.002), V(sx + Math.cos(b) * r, y - h * 0.62 + Math.sin(b) * r, z - 0.002), AFT); } }
      B.quad(C.hill, V(x0, y - h, z - 0.003), V(x1, y - h, z - 0.003), V(x1, y - h * 0.62, z - 0.003), V(x0, y - h * 0.62, z - 0.003), AFT);
      const m = long ? 13 : 2; for (let i = 0; i < m; i++) { const t = i / (m - 1), k = long ? lerp(0.35, 1, Math.abs(t * 2 - 1.25) / 1.25) : 0.8, x = lerp(x0, x1, 0.05 + 0.90 * t), ww = 0.012 * k + 0.004, hh = 0.088 * k * (0.86 + 0.14 * Math.sin(i * 3.1)); if (long && Math.abs(x + 0.02) < 0.062) continue; const d = z - 0.006 - 0.004 * k, b0 = y - h * 0.80; B.quad(C.slab, V(x - ww, b0, d), V(x + ww, b0, d), V(x + ww * 0.72, b0 + hh * 0.93, d), V(x - ww * 0.60, b0 + hh, d), AFT); B.quad(C.slabLit, V(x - ww, b0, d - 0.001), V(x - ww * 0.55, b0, d - 0.001), V(x - ww * 0.25, b0 + hh * 0.98, d - 0.001), V(x - ww * 0.60, b0 + hh, d - 0.001), AFT); }
      B.loop(C.bright, [V(x0, y - h, z - 0.020), V(x1, y - h, z - 0.020), V(x1, y + h, z - 0.020), V(x0, y + h, z - 0.020)], 0.006, 0.010, AFT); if (C.lens) B.quad(C.lens, V(x0, y - h, z - 0.019), V(x1, y - h, z - 0.019), V(x1, y + h, z - 0.019), V(x0, y + h, z - 0.019), AFT);
    }
    // the clock stands among them
    { const o = V(-0.02, y, z - 0.016), r = 0.044; B.lathe(C.bright, o, AFT, [[r * 1.20, -0.01], [r * 1.20, 0.010], [r, 0.013]], n); B.disc(C.dial, add(o, AFT, 0.006), AFT, r, n); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319, q = (k) => V(o[0] + Math.sin(a) * r * k, o[1] + Math.cos(a) * r * k, o[2] - 0.0075); B.bar(C.ink, q(0.72), q(0.90), i % 3 ? 0.0018 : 0.0040, 0.001, AFT); } for (const [name, len, w] of [["hand_h", 0.022, 0.0044], ["hand_m", 0.036, 0.0028]]) { const e = new Bench(), g = new THREE.Group(); e.bar(C.ink, V(0, -0.005, 0), V(0, len, 0), w, 0.0012, AFT); e.hang(g); g.name = name; g.position.set(o[0], o[1], o[2] - (name === "hand_h" ? 0.0088 : 0.0102)); G.add(g); } }
    // the lid before the lever, in open wood; a knob of glass; two keys
    { const yy = I.cushionY + 0.082, z0 = fz - 0.135, z1 = F[0].z + 0.225; sp.grain(B, C, -0.112, 0.112, z1, z0, yy, thin ? 3 : 8, thin ? 5 : 18, UP, true); B.loop(C.bright, [V(-0.112, yy, z0), V(0.112, yy, z0), V(0.112, yy, z1), V(-0.112, yy, z1)], 0.005, 0.006, UP); const k = V(0, yy, (z0 + z1) / 2); B.lathe(C.bright, k, UP, [[0.036, 0], [0.035, 0.010], [0.029, 0.014]], n); B.gem(C.cut, C.cut, add(k, UP, 0.013), UP, 0.028, 0.016); for (const s of [1, -1]) B.bar(C.bright, add(k, [s * 0.062, 0.003, -0.020]), add(k, [s * 0.062, 0.003, 0.020]), 0.020, 0.008, UP); }
    for (const q of seats) sp.pads(B, C, q);
    for (const q of F) rug(B, C, q.x, 0.44, q.z + 0.27, fz - 0.14, I.floorY + 0.030);
    CBZ.carHero.kanzler.rear(B, I, C, { wall: -1.045, thin: thin });
    // THE CABINET OF ICE between the backs of the two chairs: a window, behind it light, two bottles; over it four glasses hung by the foot
    { const r = R[0], x = 0.150, z1 = r.z - 0.235, z0 = r.z - 0.40, y0 = r.cushionY + 0.10, y1 = y0 + 0.40, q = (a, b, d) => V(a, b, z1 - (d || 0)), o = [[-0.118, y0 + 0.030], [0.118, y0 + 0.030], [0.118, y1 - 0.040], [-0.118, y1 - 0.040]];
      B.poly(C.wood, [[-x, y0 - 0.25], [x, y0 - 0.25], [x, y1], [-x, y1]], [o], (e) => q(e[0], e[1]), FWD); for (const s of [1, -1]) B.quad(C.hide, V(s * x, y0 - 0.25, z0), V(s * x, y0 - 0.25, z1), V(s * x, y1, z1), V(s * x, y1, z0), [s, 0, 0]); B.quad(C.wood, V(-x, y1, z0), V(x, y1, z0), V(x, y1, z1), V(-x, y1, z1), UP); B.wall(C.frost, o.map((e) => q(e[0], e[1])), o.map((e) => q(e[0], e[1], 0.115)), q(0, (y0 + y1) / 2, 0.06)); B.quad(C.frost, q(o[0][0], o[0][1], 0.115), q(o[1][0], o[1][1], 0.115), q(o[2][0], o[2][1], 0.115), q(o[3][0], o[3][1], 0.115), FWD); B.loop(C.bright, o.map((e) => q(e[0], e[1], -0.002)), 0.010, 0.008, FWD); B.bar(C.bright, q(0.092, y0 + 0.15, -0.012), q(0.092, y0 + 0.24, -0.012), 0.008, 0.010, FWD);
      for (const s of [1, -1]) { const b = V(s * 0.050, o[0][1] + 0.002, z1 - 0.058), k = thin ? 7 : 14; B.lathe(C.bottle, b, UP, [[0.036, 0], [0.038, 0.10], [0.032, 0.150], [0.014, 0.195]], k); B.lathe(C.gold, b, UP, [[0.0145, 0.180], [0.015, 0.250], [0.018, 0.254], [0.017, 0.274], [0, 0.280]], k); B.lathe(C.dial, b, UP, [[0.0388, 0.045], [0.0388, 0.095]], k); }
      if (C.lens) { B.quad(C.lens, q(o[0][0], o[0][1], 0.004), q(o[1][0], o[1][1], 0.004), q(o[2][0], o[2][1], 0.004), q(o[3][0], o[3][1], 0.004), FWD); for (const s of [1, -1]) for (const k of [0.045, 0.105]) { const g = V(s * k, y1 + 0.001, (z0 + z1) / 2 + 0.02); B.lathe(C.lens, g, UP, [[0.022, 0], [0.004, 0.006], [0.004, 0.065], [0.022, 0.095], [0.019, 0.160]], 10); B.lathe(C.bright, g, UP, [[0.0235, 0.0005], [0.0235, 0.004], [0.020, 0.004]], 12); } } }
    // glass between the salon and the hold: the frame of it, a rail
    { const zb = R[0].z - 0.500, yb = I.beltY - 0.02, yt = I.roofY - 0.070, xb = I.w / 2 - 0.110, xt = I.w / 2 - 0.270, L = [V(-xb, yb, zb), V(xb, yb, zb), V(xt, yt, zb - 0.02), V(-xt, yt, zb - 0.02)]; B.loop(C.bright, L, 0.016, 0.016, FWD); if (C.lens) B.quad(C.lens, L[0], L[1], L[2], L[3], FWD); B.quad(C.hide, V(-xb, I.floorY, zb - 0.02), V(xb, I.floorY, zb - 0.02), V(xb, yb, zb - 0.02), V(-xb, yb, zb - 0.02), AFT); if (!thin) for (const x of [-0.45, -0.15, 0.15, 0.45]) B.bar(C.pipe, V(x, I.floorY + 0.05, zb - 0.022), V(x, yb - 0.03, zb - 0.022), 0.004, 0.003, AFT); }
    sky(B, I, C); B.hang(G); bench(G, I, C); return G;
  }
  /* THE SKY: points of light in dark hide, most of them faint, some near, a few one would
     know by name. One is falling. */
  function sky(B, I, C) {
    if (thin) return; const x1 = I.w / 2 - 0.40, zf = I.dashFaceZ - 0.72, zr = I.zRoofRear + 0.10, ys = I.roofY - 0.0485, DN = [0, -1, 0]; let k = 11; const r = () => (k = (k * 16807) % 2147483647) / 2147483647;
    B.quad(C.night, V(-x1 - 0.02, ys + 0.0015, zr - 0.02), V(x1 + 0.02, ys + 0.0015, zr - 0.02), V(x1 + 0.02, ys + 0.0015, zf + 0.02), V(-x1 - 0.02, ys + 0.0015, zf + 0.02), DN);
    for (let i = 0; i < 260; i++) { const c = r(), near = c > 0.93 ? 2 : c > 0.68 ? 1 : 0; B.disc(near === 2 ? C.star : near ? (r() < 0.6 ? C.starB : C.starC) : C.starD, V((r() * 2 - 1) * x1, ys, lerp(zr, zf, r())), DN, [0.0013, 0.0018, 0.0025][near], near ? 6 : 5); }
    { const a = V(x1 * 0.30, ys, lerp(zr, zf, 0.66)), d = unit([-0.80, 0, -0.60]), n = [-d[2], 0, d[0]], e = add(a, d, 0.110); B.tri(C.starD, a, add(e, n, 0.0012), add(e, n, -0.0012), DN); B.disc(C.star, e, DN, 0.0020, 6); }
  }
  /* THE BENCH in the hold (sway): it runs out on two rails, its backs stand up. */
  function bench(G, I, C) {
    const y = 0.735, st = new THREE.Group(), run = new THREE.Group(), A = new Bench(), E = new Bench(), Z0 = -2.63, Z1 = -3.02;
    // what stays: a carpet of wool dyed dark, two rails
    A.quad(C.felt, V(-0.70, y - 0.020, -2.60), V(0.70, y - 0.020, -2.60), V(0.70, y - 0.020, -1.86), V(-0.70, y - 0.020, -1.86), UP); for (const s of [1, -1]) A.bar(C.bright, V(s * 0.655, y - 0.012, -2.62), V(s * 0.655, y - 0.012, -1.88), 0.030, 0.016, UP); A.hang(st);
    for (const s of [1, -1]) {
      const x = s * 0.365, w = 0.265, pad = (cx, hw2, z0, z1, yb, h) => { const N = thin ? 4 : 10, M2 = thin ? 3 : 6, R = []; for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, r = []; for (let j = 0; j <= M2; j++) { const v = j / M2 * 2 - 1, e = Math.pow(1 - Math.pow(Math.abs(u), 5), 0.5) * Math.pow(1 - Math.pow(Math.abs(v), 5), 0.5); r.push(V(cx + u * hw2, yb + h * e, lerp(z0, z1, (v + 1) / 2))); } R.push(r); } E.skin(C.cream, R, () => UP); };
      pad(x, w, Z1, Z0, y + 0.030, 0.085); E.quad(C.wood, V(x - w, y + 0.032, Z1), V(x + w, y + 0.032, Z1), V(x + w, y - 0.006, Z1), V(x - w, y - 0.006, Z1), AFT); E.quad(C.wood, V(x - w, y - 0.006, Z1), V(x + w, y - 0.006, Z1), V(x + w, y - 0.006, Z0 + 0.3), V(x - w, y - 0.006, Z0 + 0.3), [0, -1, 0]); for (const k of [1, -1]) E.quad(C.wood, V(x + k * w, y + 0.032, Z1), V(x + k * w, y + 0.032, Z0), V(x + k * w, y - 0.006, Z0), V(x + k * w, y - 0.006, Z1), [k, 0, 0]);
      if (!thin) for (const k of [-0.33, 0, 0.33]) E.bar(C.pipe, V(x + k * w * 1.5, y + 0.1165, Z1 + 0.05), V(x + k * w * 1.5, y + 0.1165, Z0 - 0.05), 0.004, 0.002, UP); E.bar(C.bright, V(x - w, y + 0.012, Z1 - 0.004), V(x + w, y + 0.012, Z1 - 0.004), 0.010, 0.008, AFT);
      // the back of it, on a hinge
      const g = new THREE.Group(), Q = new Bench(), h = 0.34, N = thin ? 4 : 10, f = [], b = []; for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, r = [], q = []; for (let j = 0; j <= 6; j++) { const v = j / 6 * 2 - 1, e = Math.pow(1 - Math.pow(Math.abs(u), 5), 0.5) * Math.pow(1 - Math.pow(Math.abs(v), 5), 0.5); r.push(V(u * w, 0.03 + (v + 1) / 2 * h, -0.045 * e)); q.push(V(u * w, 0.03 + (v + 1) / 2 * h, 0.022 * e)); } f.push(r); b.push(q); } Q.skin(C.cream, f, () => AFT); Q.skin(C.wood, b, () => FWD); Q.hang(g); g.name = "back" + (s > 0 ? "L" : "R"); g.position.set(x, y + 0.060, Z0 + 0.035); run.add(g);
      E.bar(C.steel, V(s * 0.655, y - 0.010, Z0 + 0.45), V(s * 0.655, y - 0.010, Z1 + 0.06), 0.018, 0.022, UP); E.bar(C.steel, V(s * 0.560, y - 0.010, Z1 + 0.05), V(s * 0.560, 0.010, Z1 + 0.05), 0.022, 0.022, AFT); E.lathe(C.bright, V(s * 0.560, 0.002, Z1 + 0.05), UP, [[0.040, 0], [0.036, 0.010], [0.014, 0.016]], thin ? 7 : 14);
    }
    // between the two a tray of open wood, with two glasses and the bottle
    { const yt = y + 0.128; CBZ.carHero.spinnaker.grain(E, C, -0.088, 0.088, Z1 + 0.03, Z0, yt, thin ? 3 : 10, thin ? 4 : 12, UP, true); E.loop(C.bright, [V(-0.090, yt, Z1 + 0.03), V(0.090, yt, Z1 + 0.03), V(0.090, yt, Z0), V(-0.090, yt, Z0)], 0.008, 0.010, UP); E.quad(C.wood, V(-0.088, yt, Z1 + 0.03), V(0.088, yt, Z1 + 0.03), V(0.088, y, Z1 + 0.03), V(-0.088, y, Z1 + 0.03), AFT); const b = V(0, yt, Z0 - 0.08), k = thin ? 7 : 14; E.lathe(C.bottle, b, UP, [[0.036, 0], [0.038, 0.10], [0.032, 0.150], [0.014, 0.195]], k); E.lathe(C.gold, b, UP, [[0.0145, 0.180], [0.015, 0.250], [0.018, 0.254], [0.017, 0.274], [0, 0.280]], k); for (const s of [1, -1]) E.lathe(C.cut, V(s * 0.045, yt, Z1 + 0.11), UP, [[0.022, 0], [0.003, 0.005], [0.003, 0.065], [0.020, 0.090], [0.017, 0.150]], thin ? 6 : 10); }
    E.hang(run); run.name = "bench"; st.add(run); st.name = "stage"; st.visible = false; G.add(st);
  }
  function sway(pit, car) {
    const u = pit.userData; if (!u.stage) { u.stage = pit.getObjectByName("stage"); u.run = pit.getObjectByName("bench"); u.backs = [pit.getObjectByName("backL"), pit.getObjectByName("backR")]; } if (!u.stage) return;
    const t = CBZ.carLidOpenT ? CBZ.carLidOpenT(car) : 0; if (t === u.t) return; u.t = t; u.stage.visible = t > 0.02; u.run.position.z = 0.60 * (1 - ease((t - 0.45) / 0.40)); for (const b of u.backs) b.rotation.x = -1.50 * (1 - ease((t - 0.75) / 0.25));
  }
  let when = -1, hour = 12;
  function live(pit) { const u = pit.userData; if (!u.hands) u.hands = [pit.getObjectByName("hand_h"), pit.getObjectByName("hand_m")]; const now = CBZ.now || 0; if (now !== when) { when = now; hour = CBZ.clock ? CBZ.clock.hour() : 12; } if (u.hands[0]) { u.hands[0].rotation.z = (hour % 12) / 12 * 6.28319; u.hands[1].rotation.z = (hour % 1) * 6.28319; } }

  // THE WHEEL: seven slabs of polished stone standing round a hub that never turns its needle over
  const WHEEL = {
    name: "stone", face: 0.62, lugs: 0, metal: "chrome", silver: true,
    draw: function (k) {
      const { acc, rr, yF, lathe, spoke, pt, COL, CH, rgb } = k, n = 7, seg = k.phone ? 14 : 28, r0 = rr * 0.25, dk = rgb(0x17181b), st = rgb(0xb4bac0), sd = rgb(0x55595e);
      lathe(acc, [pt(rr * 0.965, yF - 0.052, dk, CH.satin), pt(rr * 0.60, yF - 0.060, dk, CH.satin), pt(r0 * 0.9, yF - 0.045, dk, CH.satin)], seg);
      for (let i = 0; i < n; i++) { const a = i / n * 6.28319; spoke(acc, { a0: a, a1: a, r0: r0 * 0.96, r1: rr * 0.700, w0: rr * 0.185, w1: rr * 0.375, yf0: yF + 0.012, yf1: yF + 0.006, t: 0.040, caps: false, back: false, sideCol: sd, sideCh: CH.satin }, st, CH.silver); spoke(acc, { a0: a, a1: a, r0: rr * 0.700, r1: rr * 0.945, w0: rr * 0.375, w1: rr * 0.610, yf0: yF + 0.006, yf1: yF - 0.006, t: 0.040, caps: false, back: false, sideCol: sd, sideCh: CH.satin }, st, CH.silver); if (!k.phone) spoke(acc, { a0: a, a1: a, r0: rr * 0.34, r1: rr * 0.690, w0: rr * 0.018, w1: rr * 0.034, yf0: yF + 0.0136, yf1: yF + 0.0084, t: 0.004, caps: false, back: false }, sd, CH.satin); }
      lathe(acc, [pt(rr * 1.0, yF + 0.000, COL.chrome, CH.silver), pt(rr * 0.970, yF + 0.012, COL.chrome, CH.silver), pt(rr * 0.930, yF - 0.004, COL.chrome, CH.silver)], seg);
      lathe(acc, [pt(r0, yF - 0.020, COL.chrome, CH.silver), pt(r0 * 0.99, yF + 0.018, COL.chrome, CH.silver, true), pt(r0 * 0.80, yF + 0.026, COL.chrome, CH.silver, true), pt(r0 * 0.76, yF + 0.022, dk, CH.gloss, true), pt(0, yF + 0.024, dk, CH.gloss)], k.phone ? 12 : 24); spoke(acc, { a0: 0, a1: 0, r0: -r0 * 0.56, r1: r0 * 0.60, w0: r0 * 0.20, w1: r0 * 0.10, yf0: yF + 0.028, yf1: yF + 0.028, t: 0.004, caps: false, back: false }, COL.chrome, CH.chrome);
    },
  };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = {
      deep: K.matte(0x040506), dark: K.matte(0x0c0d0f), bright: K.metal(0xccd2d7), silver: K.lacquer(0xaab2b8), steel: K.metal(0x7e848a), gold: K.metal(0xb98a45), cut: K.metal(0xe2ebf3), enamel: K.lacquer(0x120910), ruby: K.lacquer(0x5a040a), amber: K.lacquer(0xb4560a), burr: K.lacquer(0x2c1a10), walnut: K.lacquer(0x24140c),
      hide: K.dye(0x170c13), wool: K.dye(0x726a5f), felt: K.dye(0x1c1018), cloth: K.dye(0x1a0e16), thread: K.dye(0x8a7f70), pipe: K.dye(0x4a2238), cream: K.dye(0x8f8272), wood: K.dye(0x2a190e), board: K.lacquer(0x2c1a10), dial: K.dye(0xb8b0a0), ink: K.dye(0x140a10), pit: K.dye(0x040404), glow: K.dye(0x7a4a18, 1.6), frost: K.dye(0x9fb8c4, 1.1), bottle: K.dye(0x08200f),
      dusk: K.dye(0x9a5a34, 1.1), hill: K.dye(0x0c0a10), slab: K.dye(0x1a171c), slabLit: K.dye(0xc98a50), sun: K.dye(0xffc98a, 1.6), night: K.dye(0x05040c), star: K.dye(0xffffff, 3.0), starB: K.dye(0xffd9a0, 2.4), starC: K.dye(0xa8c4ff, 2.4), starD: K.dye(0x8e96b0, 1.3), lens: K.lens(), glint: K.glint(),
    };
    if (thin && !slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (thin && trim) slim.deep = slim.dark = trim; return thin ? slim : set;
  }

  CBZ.carHero.menhir = {
    pit: (I) => room(I, mats()), live: live, sway: sway, voice: "menhir", door: ["door_open", "car_door_soft"], plateY: 0.810, handles: true, wheel: WHEEL, motor: { kind: "v12" },
    cabin: { tone: { struct: [0.36, 0.20, 0.28], door: [0.92, 0.72, 0.60], frame: [0.28, 0.26, 0.30], dash: [0.30, 0.16, 0.22], carpet: [0.34, 0.20, 0.27], belt: [0.36, 0.20, 0.28], head: [0.26, 0.24, 0.32], leather: [0.34, 0.18, 0.26], trim: [1.7, 1.7, 1.7] }, seat: [0.42, 0.22, 0.32], insert: [0.42, 0.22, 0.32], seam: [0.80, 0.72, 0.62], badge: { tone: [1.7, 1.7, 1.75], sides: 4 }, radio: true, rim: [0.30, 0.16, 0.22], wood: [0.44, 0.28, 0.17] },
    spec: function (S) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = true; S.openNose = true; S.hoodXk = 0.80; S.hoodLip = 0.10; S.lidCut = { y: 0.700, x: 0.735 }; S.valance = 0; S.trackHalf = 1.000 - S.wheelW / 2; for (const d of S.doors) if (d.row === 1) d.coach = true;
      S.extraStations = thin ? [2.45, -2.3] : [2.64, 2.58, 2.48, 2.36, 1.10, 0.7, -0.6, -2.25, -2.36, -2.50, -2.58, -2.64].concat(...S.axles.map((a) => [0.98, 0.90, 0.78, 0.63, 0.46, 0.28, 0.09].flatMap((k) => [a + k * (S.wheelR + S.archGap), a - k * (S.wheelR + S.archGap)])));
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); tail(B, S, sec, M, C); sides(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
