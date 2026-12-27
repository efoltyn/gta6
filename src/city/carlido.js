/* ============================================================
   city/carlido.js — THE FALCONE LIDO: 1961, and nobody has made anything better since.

   There is not a straight line on it nor an edge: it was beaten out of aluminium over a
   wooden form by four men, and no two sides of one are the same. A hood as long as the
   rest of the car, a mouth like a fish's, lamps under glass, two seats, a windscreen one
   could carry away under one's arm, and no roof (S.open, city/carbody.js). Wire wheels
   with an eared nut. Behind the front wheels three gills, because it runs hot.

   What it weighs: 1,090 kg. What there is between it and a wall: the hood.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, seam, strip, pocket, atY } = K, flow = CBZ.carBody.mono, thin = K.phone;
  // tail -2.16, rear axle -1.10 (arch -1.48 .. -0.72), door -0.66 .. 0.34, front axle 1.30 (arch 0.92 .. 1.68), nose 2.16
  const xSill = flow([[-2.16, 0.50], [-1.98, 0.66], [-1.60, 0.760], [-1.10, 0.795], [-0.66, 0.760], [0.0, 0.742], [0.60, 0.760], [1.30, 0.795], [1.70, 0.750], [1.96, 0.62], [2.16, 0.37]]);
  const xLow = flow([[-2.16, 0.55], [-1.98, 0.705], [-1.60, 0.800], [-1.10, 0.835], [-0.66, 0.800], [0.0, 0.780], [0.60, 0.800], [1.30, 0.838], [1.70, 0.790], [1.96, 0.660], [2.16, 0.43]]);
  const xHip = flow([[-2.16, 0.555], [-1.98, 0.705], [-1.60, 0.800], [-1.10, 0.834], [-0.66, 0.798], [0.0, 0.775], [0.60, 0.793], [1.30, 0.832], [1.70, 0.780], [1.96, 0.645], [2.16, 0.43]]);
  const xSho = flow([[-2.16, 0.475], [-1.98, 0.620], [-1.60, 0.715], [-1.10, 0.760], [-0.66, 0.745], [0.0, 0.738], [0.60, 0.738], [1.30, 0.752], [1.70, 0.690], [1.96, 0.555], [2.16, 0.36]]);
  const drop = flow([[-2.16, 0.050], [-1.10, 0.062], [-0.40, 0.040], [0.30, 0.044], [1.30, 0.062], [2.16, 0.040]]);
  // (measured by the width there is: a corner falls back as far as the end of it bows, never into the wheel)
  const sweep = (x, z) => (z > 1.66 ? -0.20 * Math.pow(Math.min(1.05, Math.abs(x) / xLow(z)), 2.0) * ease((z - 1.66) / 0.50) : z < -1.60 ? 0.17 * Math.pow(Math.min(1.05, Math.abs(x) / xLow(z)), 2.1) * ease((-1.60 - z) / 0.56) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, flat = 1 - q.g; p[P.Lip][0] = xSill(z) - 0.030 * free - 0.012; p[P.R][0] = xSill(z); p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    const top = q.ye - drop(z); p[P.S][1] = top; const y0 = p[P.R][1]; const n0 = q.yb + 0.10, b = q.a > 0 ? p[P.Lip][1] : -9; p[P.R][1] = q.a > 0 ? lerp(y0, b + 0.012, q.a) : y0; p[P.F][1] = Math.max(lerp(n0, top, 0.34), b + 0.030); p[P.M][1] = Math.max(lerp(n0, top, 0.70), b + 0.052); p[P.S][1] = Math.max(top, b + 0.072);      // (over a wheel the lines are pushed up by it, and only as far as it pushes)
    const g0 = xSho(z) - lerp(0.070, 0.045, ease((z + 0.7) / 0.3) * ease((0.7 - z) / 0.3)), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0; for (let i = P.G0b; i <= P.R1; i++) p[i][0] *= k; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    // the hood: two wings and between them a back like a sleeping animal's
    if (z > 0.36 && flat > 0.5) { const dip = 0.050 * Math.exp(-Math.pow((z - 1.34) / 0.42, 2)), X = [0.85, 0.66, 0.36, 0], H = [-0.10, 0.55, 0.40, 0]; const lamp = ease((z - 1.45) / 0.15); p[P.G0b][0] = lerp(g0 - 0.030, g0 - 0.060, lamp); p[P.G0b][1] = q.ye + 0.012; for (let i = 0; i < 4; i++) { p[P.G1 + i][0] = i ? g0 * X[i] : lerp(g0 * 0.85, g0 - 0.150, lamp); p[P.G1 + i][1] = q.ye + 0.052 * (1 - Math.pow(X[i], 2.2)) - dip * H[i]; } }
  }
  const HORN = [[0, 0.004], [0.021, 0.022], [0.020, 0.098], [0, 0.116]];        // (a bumper's guard, on a phone)
  const LAMP = { b0: 8, b1: 9, z0: 1.60, z1: 2.03, oval: true }, GILL = { b0: 5, b1: 5, z0: 0.50, z1: 0.80 };

  /* ---- THE NOSE: a mouth in a ring of chrome, a net of bright wire in it, a badge that
     floats in the net; two little bumpers that would not hold a bicycle. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, front = [0, 0, 1], f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0)), cy = 0.432, rx = 0.300, ry = 0.082, n = thin ? 20 : 36, oval = (kx, ky) => { const L = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319, c = Math.cos(t), s = Math.sin(t); L.push([Math.sign(c) * Math.pow(Math.abs(c), 0.86) * rx * kx, cy + Math.sign(s) * Math.pow(Math.abs(s), 0.86) * ry * ky]); } return L; };
    const up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]); const ring = [[0, p[P.R][1]], [0.18, p[P.R][1]]].concat(up, up.slice(0, -1).reverse().map((q) => [-q[0], q[1]]), [[-0.18, p[P.R][1]]]); B.sheet(M.paint, ring, [oval(1, 1)], f, 1);
    const O = oval(1, 1), D = oval(0.90, 0.82), L = O.map((q) => at(q[0], q[1])), I = D.map((q) => at(q[0], q[1], 0.17)); for (let i = 0; i < n; i++) { const j = (i + 1) % n; B.quad(C.dark, L[i], L[j], I[j], I[i], sub(V(0, cy, zN - 0.05), mixV(L[i], I[j], 0.5))); } B.poly(C.deep, D, null, (q) => at(q[0], q[1], 0.17), front);
    // its lip: chrome, round
    { const a = oval(1.045, 1.13), R = [[1.055, 1.16, -0.004], [1.035, 1.10, -0.017], [0.99, 0.97, -0.012], [0.965, 0.90, 0.010]].map(([kx, ky, d]) => { const Q = oval(kx, ky); Q.push(Q[0]); return Q.map((q) => at(q[0], q[1], d)); }); B.skin(C.bright, R, (q) => [q[0] * 0.2, (q[1] - cy) * 0.4, 1]); void a; }
    const N6 = thin ? 4 : 6, nv = thin ? 7 : 15, hy = (x) => ry * 0.93 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / (rx * 0.95), 2.3)), 0.43); for (let i = -(nv >> 1); i <= nv >> 1; i++) { const x = i * rx * 1.86 / nv, h = hy(x); if (h > 0.01) B.bar(C.bright, at(x, cy - h, 0.030), at(x, cy + h, 0.030), 0.0045, 0.012, front); } for (const k of thin ? [-0.33, 0.33] : [-0.66, -0.33, 0, 0.33, 0.66]) { const y = k * ry, w = rx * 0.95 * Math.pow(1 - Math.pow(Math.abs(k), 2.3), 0.43); for (let i = 0; i < N6; i++) B.bar(C.bright, at(lerp(-w, w, i / N6), cy + y, 0.026), at(lerp(-w, w, (i + 1) / N6), cy + y, 0.026), 0.0045, 0.010, front); }
    B.tri(C.gold, at(0, cy - 0.034, 0.012), at(0.026, cy + 0.030, 0.012), at(0, cy + 0.012, 0.006), front); B.tri(C.gold, at(0, cy - 0.034, 0.012), at(0, cy + 0.012, 0.006), at(-0.026, cy + 0.030, 0.012), front);
    B.lathe(C.bright, V(0, p[P.RC][1] - 0.008, zN - 0.055), unit([0, 0.8, 0.6]), [[0.026, 0], [0.026, 0.006], [0.020, 0.009], [0, 0.009]], thin ? 10 : 16); B.disc(C.red, V(0, p[P.RC][1] - 0.001, zN - 0.050), unit([0, 0.8, 0.6]), 0.017, 10, 0.003);
    // the chin, tucked under
    { const yb = p[P.C0][1], X = [0, 0.18, p[P.R][0]], nn = [0, -0.35, 1]; for (const s of [1, -1]) for (let i = 0; i < 2; i++) { const a = at(s * X[i], p[P.R][1]), b = at(s * X[i + 1], p[P.R][1]), c = at(s * X[i + 1] * 0.94, yb + 0.02, 0.05), d = at(s * X[i] * 0.94, yb + 0.02, 0.05); B.tri(M.paint, a, b, c, nn, front, front, nn); B.tri(M.paint, a, c, d, nn, front, nn, nn); B.quad(C.dark, d, c, V(c[0], yb, c[2] - 0.25), V(d[0], yb, d[2] - 0.25), [0, -1, 0]); if (i) B.tri(M.paint, b, c, V(s * p[P.Lip][0], p[P.Lip][1], b[2] - 0.02), [s, 0, 0.3]); } }
    for (const s of [1, -1]) {
      // half a bumper: from beside the mouth round the corner, a guard standing on it
      const y = 0.335, X = [0.300, 0.350, 0.395, p[P.F][0] - 0.004]; const D = [-0.034, -0.034, -0.031, -0.018]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * X[i], y, D[i]), at(s * X[i + 1], y, D[i + 1]), 0.040, 0.018, front); const zs = [2.155, 2.13, 2.08, 2.00, 1.93, 1.87]; strip(B, C.bright, S, sec, s, zs.map((z) => [z, atY(sec, z, y)]), 0.040, 0.022);
      B.lathe(C.bright, at(s * 0.315, y - 0.058, -0.040), [0, 1, 0], thin ? HORN : [[0, 0], [0.016, 0.006], [0.021, 0.030], [0.021, 0.090], [0.014, 0.112], [0, 0.118]], thin ? 7 : 12); B.bar(C.dark, at(s * 0.37, y, -0.02), at(s * 0.37, y, 0.03), 0.03, 0.02, [0, 1, 0]);
      // a round lamp for the corners, the size of a coin
      const o = at(s * 0.385, 0.415, -0.006), d = unit([s * 0.75, 0, 1]); B.lathe(C.bright, o, d, [[0.030, -0.006], [0.030, 0.006], [0.025, 0.010]], thin ? 10 : 16); B.disc(C.amber, add(o, d, 0.007), d, 0.025, thin ? 10 : 16, 0.012);
    }
  }
  /* ---- A LAMP under a teardrop of glass: a silver bowl, a round lens as clear as water,
     a ring that was turned and not pressed. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.055, { wall: C.silver, floor: C.silver, lens: C.lens, glint: C.glint, rim: C.bright, paint: M.paint }), o = L.at(-0.045, -0.004, -0.052), look = unit([s * 0.06, 0.12, 1]), n = thin ? 14 : 24;
    B.lathe(C.bright, o, look, thin ? [[0.060, -0.05], [0.072, 0.014], [0.062, 0.028]] : [[0.060, -0.05], [0.072, 0.010], [0.071, 0.024], [0.062, 0.028]], n); B.lathe(M.front, o, look, thin ? [[0.062, 0.024], [0.040, 0.040], [0, 0.046]] : [[0.062, 0.024], [0.048, 0.036], [0.026, 0.043], [0, 0.046]], n);
  }
  function flank(B, S, sec, M, C, s) {
    const side = [s, 0, 0], q = (z, i, d) => { const a = sec(z).pts[i]; return V(s * (a[0] - (d || 0)), a[1], z); }, H = GILL;
    // the gills: a dark slot and three blades of chrome across it, leaning
    { const a = q(H.z0, 5), b = q(H.z0, 6), c = q(H.z1, 6), d = q(H.z1, 5), i = (v) => V(v[0] - s * 0.07, v[1], v[2]); B.quad(C.deep, i(a), i(b), i(c), i(d), side); for (const [u, v] of [[a, b], [b, c], [c, d], [d, a]]) { const m = mixV(u, i(v), 0.5); B.quad(C.dark, u, v, i(v), i(u), sub(mixV(i(a), i(c), 0.5), m)); B.bar(C.bright, add(u, side, 0.002), add(v, side, 0.002), 0.009, 0.007, side); } for (let k = 0; k < 3; k++) { const t = 0.20 + k * 0.30, u0 = mixV(a, d, t + 0.06), u1 = mixV(b, c, t - 0.06); B.bar(C.bright, V(u0[0] - s * 0.012, u0[1], u0[2]), V(u1[0] - s * 0.012, u1[1], u1[2]), 0.030, 0.006, [s, 0, 0.6]); } }
    // a thread of chrome along the sill
    strip(B, C.bright, S, sec, s, [0.88, 0.5, 0, -0.4, -0.70].map((z) => [z, P.R + 0.12]), 0.014, 0.008);
    // the filler: a lid like a watch, on the left hip
    if (s > 0) { const z = -1.40, a = sec(z).pts, o = V((a[P.S][0] + a[P.G0][0]) / 2, (a[P.S][1] + a[P.G0][1]) / 2, z), n = unit([a[P.G0][1] - a[P.S][1], a[P.S][0] - a[P.G0][0], 0]); B.lathe(C.bright, o, n, [[0.048, -0.004], [0.048, 0.010], [0.042, 0.016], [0.012, 0.019], [0, 0.019]], thin ? 12 : 22); B.bar(C.bright, add(add(o, n, 0.018), [0, 0, 0.05]), add(add(o, n, 0.018), [0, 0, -0.012]), 0.012, 0.008, n); }
  }
  /* ---- THE TAIL: it lets itself down like a hem. Two round lamps a side in cups of
     chrome, four pipes, a handle one turns. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, back = [0, 0, -1], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), n = thin ? 12 : 20;
    for (const s of [1, -1]) {
      for (const [x, y, r, m] of [[0.455, 0.545, 0.044, M.tail], [0.350, 0.550, 0.032, C.amber]]) { const o = at(s * x, y, -0.004), d = unit([s * 0.62 * x / 0.45, 0.10, -1]); B.lathe(C.bright, o, d, thin ? [[r * 1.18, 0.0], [r * 0.96, 0.022]] : [[r * 1.02, -0.02], [r * 1.18, 0.012], [r * 1.10, 0.024], [r * 0.96, 0.022]], n); B.lathe(m, o, d, thin ? [[r * 0.96, 0.020], [r * 0.6, 0.040], [0, 0.044]] : [[r * 0.96, 0.020], [r * 0.74, 0.034], [r * 0.36, 0.042], [0, 0.044]], n); }
      const y = 0.365, X = [0.240, 0.34, 0.44, p[P.F][0] - 0.004]; const D = [0.034, 0.034, 0.031, 0.018]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * X[i], y, D[i]), at(s * X[i + 1], y, D[i + 1]), 0.042, 0.018, back); strip(B, C.bright, S, sec, s, [-2.155, -2.12, -2.05, -1.95, -1.84].map((z) => [z, atY(sec, z, y)]), 0.042, 0.026); B.lathe(C.bright, at(s * 0.262, y - 0.058, 0.040), [0, 1, 0], thin ? HORN : [[0, 0], [0.016, 0.006], [0.021, 0.030], [0.021, 0.095], [0.014, 0.116], [0, 0.122]], thin ? 7 : 12); B.bar(C.dark, at(s * 0.33, y, 0.02), at(s * 0.33, y, -0.03), 0.03, 0.02, [0, 1, 0]);
      for (const x of [0.300, 0.362]) { const o = V(s * x, 0.218, zT + 0.02); B.lathe(C.bright, o, back, thin ? [[0.023, -0.30], [0.027, 0.105], [0.020, 0.106]] : [[0.023, -0.30], [0.023, 0.075], [0.027, 0.105], [0.023, 0.106], [0.020, 0.02]], thin ? 7 : 12); B.disc(C.deep, add(o, back, 0.04), back, 0.021, 8); }
      // hinges of the boot, outside, like a trunk's
      { const z = -1.13, q = sec(z).pts[P.R2], w = sec(z - 0.12).pts[P.R2]; B.bar(thin ? C.dark : C.bright, V(s * q[0], q[1] + 0.006, z + 0.03), V(s * w[0], w[1] + 0.008, z - 0.12), 0.018, 0.008, [0, 1, 0]); }
    }
    { const y = 0.590, br = thin ? C.dark : C.bright; if (!thin) B.lathe(br, at(0, y, -0.002), back, [[0.016, 0], [0.016, 0.014], [0, 0.016]], 12); B.bar(br, at(-0.046, y, 0.018), at(0.046, y, 0.018), 0.016, 0.012, back); const h = [[-0.150, 0.500], [-0.12, 0.520], [0.12, 0.520], [0.150, 0.500]]; for (let i = 0; i < 3; i++) B.bar(br, at(h[i][0], h[i][1], 0.030), at(h[i + 1][0], h[i + 1][1], 0.030), 0.024, 0.020, back); B.bar(C.dark, at(-0.155, 0.36, 0.012), at(0.155, 0.36, 0.012), 0.020, 0.02, back); }
  }
  /* ---- THE SCREEN, and the edge one leans an arm on. */
  function screen(B, S, sec, M, C) {
    const zt = S.zRoofF, zb = S.zCowl + 0.004, a = sec(zt).pts, b = sec(zb - 0.02).pts, top = [], base = [], I = [P.G1, P.R1, P.R2, P.RC]; for (const i of I) { top.push(V(a[i][0], a[i][1], zt)); base.push(V(b[i][0], b[i][1] + 0.004, zb)); } const mir = (L) => L.concat(L.slice(0, -1).reverse().map((q) => V(-q[0], q[1], q[2]))), T = mir(top), U = mir(base);
    // the frame: round the top, down the posts, along the foot
    for (let i = 0; i + 1 < T.length; i++) { B.bar(C.bright, T[i], T[i + 1], 0.016, 0.020, [0, 0.5, 1]); B.bar(C.dark, U[i], U[i + 1], 0.020, 0.012, [0, 1, 0.4]); } for (const s of [1, -1]) { const L = [0, 0.33, 0.66, 1].map((t) => { const z = lerp(zb, zt, t), q = sec(z).pts, x = (q[P.G1][0] + q[P.R1][0]) / 2, y = (q[P.G1][1] + q[P.R1][1]) / 2; return V(s * (x + 0.010), y, z); }); for (let i = 0; i < 3; i++) B.bar(C.bright, L[i], L[i + 1], 0.034, 0.018, [s, 0.2, 0.2]); const g = sec(zb - 0.02).pts[P.G0]; B.bar(C.bright, V(s * g[0], g[1] - 0.002, zb + 0.02), L[1], 0.036, 0.020, [s, 0.2, 0]);
      // a mirror on the wing, the shape of a bullet
      const z = 0.44, w = sec(z).pts, o = V(s * (w[P.S][0] - 0.02), w[P.S][1] + 0.085, z); B.bar(C.bright, V(o[0], w[P.S][1] + 0.005, z), o, 0.022, 0.012, [0, 0, 1]); B.lathe(C.bright, o, [0, 0, 1], [[0.044, -0.022], [0.047, -0.010], [0.042, 0.020], [0.026, 0.050], [0, 0.064]], thin ? 8 : 18); B.disc(C.silver, V(o[0], o[1], z - 0.020), [0, 0, -1], 0.043, thin ? 10 : 18); }
    B.bar(C.bright, V(0, a[P.RC][1] - 0.01, zt + 0.004), V(0, a[P.RC][1] - 0.060, zt - 0.02), 0.012, 0.008, [0, 0, 1]); B.lathe(C.dark, V(0, a[P.RC][1] - 0.066, zt - 0.03), [0, 0, 1], [[0, 0.030], [0.05, 0.020], [0.052, 0.0]], thin ? 10 : 16); B.disc(C.silver, V(0, a[P.RC][1] - 0.066, zt - 0.031), [0, 0, -1], 0.049, thin ? 10 : 16);
    // hide round the cockpit, stuffed; it runs along the doors' tops too (they carry their own piece: leaf)
    const pad = (L) => { for (let i = 0; i + 1 < L.length; i++) B.tube(C.hide, L[i], L[i + 1], 0.021, 0.021, thin ? 5 : 8); }, zr = S.zDeck, r = sec(zr - 0.001).pts, bk = [P.G0, P.G0b, P.G1, P.R1, P.R2, P.RC].map((i) => V(r[i][0], r[i][1] + 0.006, zr + 0.004)), side = [zr, (zr + S.doors[0].z0) / 2, S.doors[0].z0 - 0.004].map((z) => { const q = sec(z).pts[P.G0]; return V(q[0] - 0.012, q[1] + 0.006, z); }); pad(mir(bk)); for (const s of [1, -1]) pad(side.map((q) => V(s * q[0], q[1], q[2])));
    B.quad(C.hide, V(-0.64, r[P.G0][1] - 0.012, zr), V(0.64, r[P.G0][1] - 0.012, zr), V(0.60, r[P.G0][1] - 0.075, zr + 0.26), V(-0.60, r[P.G0][1] - 0.075, zr + 0.26), [0, 1, 0]);
    // the hood of cloth, folded and strapped behind the seats
    { const R = [], n = thin ? 8 : 12, m = thin ? 6 : 9; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, x = t * 0.60, zc = zr + 0.115 + 0.13 * Math.pow(Math.abs(t), 3), y = r[P.RC][1] + 0.004 - 0.012 * t * t, k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 6)), 0.5) * (1 + 0.05 * Math.sin(i * 2.3)), L = []; for (let j = 0; j <= m; j++) { const a = j / m * 6.28319; L.push(V(x, y + Math.sin(a) * 0.052 * k, zc + Math.cos(a) * 0.085 * k)); } R.push(L); } B.skin(C.cloth, R, (q) => [0, q[1] - r[P.RC][1] - 0.015, q[2] - (zr + 0.115 + 0.13 * Math.pow(Math.abs(q[0]) / 0.6, 3))]); for (const x of [-0.32, 0.32]) { const L = []; for (let j = 0; j <= 6; j++) { const a = -0.3 + j / 6 * 3.7; L.push(V(x, r[P.RC][1] + 0.002 + Math.sin(a) * 0.057, zr + 0.135 + Math.cos(a) * 0.090)); } for (let j = 0; j < 6; j++) B.bar(C.hide, L[j], L[j + 1], 0.030, 0.004, [0, L[j][1] - r[P.RC][1] - 0.02 + 0.001, L[j][2] - zr - 0.135]); } }
    // on the hood: a scoop that feeds the trumpets
    { const zs = [1.42, 1.34, 1.18, 0.98, 0.80], H = [0.040, 0.044, 0.034, 0.018, 0.002], Wd = [0.100, 0.112, 0.112, 0.098, 0.070], ring = (i, k) => { const y = (x) => CBZ.carBody.upperY(sec(zs[i]), x), L = []; for (const [x, h] of [[1, 0], [0.90, 0.62], [0.55, 1], [0, 1.05], [-0.55, 1], [-0.90, 0.62], [-1, 0]]) L.push(V(x * Wd[i] * (k || 1), y(x * Wd[i]) - 0.003 + h * H[i] * (k || 1), zs[i])); return L; }; B.skin(M.paint, zs.map((z, i) => ring(i)), (q) => [q[0] * 2, 0.6, 0]); const a = ring(0), b = ring(0, 0.84); for (let i = 0; i < 6; i++) B.quad(C.bright, a[i], a[i + 1], b[i + 1], b[i], [0, 0, 1]); B.poly(C.deep, b.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], zs[0] - 0.004), [0, 0, 1]); }
  }
  // what a door carries: hide along its top, a handle of chrome one pulls
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, z = [d.z0 + 0.006, lerp(d.z0, d.z1, 0.33), lerp(d.z0, d.z1, 0.66), Math.min(d.z1 - 0.006, S.zCowl - 0.03)]; for (let i = 0; i < 3; i++) { const a = sec(z[i]).pts[P.G0], b = sec(z[i + 1]).pts[P.G0]; B.tube(thin ? C.dark : C.hide, V(s * (a[0] - 0.012), a[1] + 0.006, z[i]), V(s * (b[0] - 0.012), b[1] + 0.006, z[i + 1]), 0.021, 0.021, thin ? 5 : 8); }
    if (H && !thin) { const o = V(H.x + s * 0.004, H.y, H.z), n = [s, 0, 0]; B.lathe(C.bright, add(o, [0, 0, -0.03]), n, [[0.016, 0], [0.013, 0.020], [0, 0.022]], 10); B.bar(C.bright, add(add(o, n, 0.022), [0, 0, 0.075]), add(add(o, n, 0.022), [0, 0, -0.050]), 0.018, 0.010, n); }
  }

  /* ---- THE COCKPIT. Turned aluminium, five dials with white hands behind the wheel and
     beside it, switches one can feel with a glove on, the lever in an open gate: six
     slots, and one hears it find each. The three small dials are true: petrol, water, oil. */
  function cockpit(I, C) {
    const G = new THREE.Group(), B = new Bench(), W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, me = [0, 0, -1], up = [0, 1, 0], D = I.cluster.dials, n = thin ? 14 : 24, y0 = yd - 0.078, z = fz - 0.020;
    // the plate: polished in overlapping rounds
    B.quad(C.alloy, V(-hw, y0 - 0.052, z), V(hw, y0 - 0.052, z), V(hw, y0 + 0.052, z), V(-hw, y0 + 0.052, z), me); if (!thin) for (let i = 0; i < 26; i++) for (let j = 0; j < 2; j++) { const x = lerp(-hw + 0.03, hw - 0.03, (i + j * 0.5) / 26); if (Math.abs(x - W.x) < 0.20) continue; B.lathe(C.steel, V(x, y0 - 0.026 + j * 0.052, z - 0.0006), me, [[0.0225, 0], [0.0195, 0.0003]], 14); } for (const k of [-0.055, 0.055]) B.bar(C.bright, V(-hw, y0 + k, z - 0.002), V(hw, y0 + k, z - 0.002), 0.006, 0.006, me);
    { const R = [[yd + 0.004, 0.09], [yd + 0.006, 0.00], [yd - 0.006, -0.034], [yd - 0.022, -0.030]].map(([y, d]) => [-hw, -hw / 2, 0, hw / 2, hw].map((x) => V(x, y, fz + d))); B.skin(C.hide, R, () => [0, 0.8, -0.6]); }
    for (const d of D) { B.lathe(C.bright, V(d.x, d.y, d.z - 0.004), me, [[d.r * 1.20, 0], [d.r * 1.17, 0.018], [d.r * 1.04, 0.012]], n); }
    const small = [[-0.005, "fuel"], [-0.105, "water"], [-0.205, "oil"]].map(([x, k]) => { const o = V(x, y0, z - 0.004), r = 0.037; B.lathe(C.bright, o, me, [[r * 1.16, 0], [r * 1.12, 0.014], [r * 0.98, 0.010]], n); B.disc(C.dial, add(o, me, 0.003), me, r, n); for (let i = 0; i <= 4; i++) { const a = 2.36 - i / 4 * 4.71, v = (q) => add(o, [-Math.sin(-a) * q * -1, Math.cos(a) * q, -0.004]); B.bar(i === (k === "water" ? 0 : 4) ? C.red : C.white, v(r * 0.70), v(r * 0.90), 0.0030, 0.001, me); } const h = new Bench(), g = new THREE.Group(); h.bar(C.white, V(0, -r * 0.2, 0), V(0, r * 0.78, 0), 0.0032, 0.0012, me); if (!thin) h.disc(C.dark, V(0, 0, -0.001), me, 0.005, 8, 0.002); h.hang(g); g.name = "hand_" + k; g.position.set(o[0], o[1], o[2] - 0.0055); G.add(g); return g; }); void small;
    // switches, the key, a pull for the lamps
    for (let i = 0; i < 6; i++) { const o = V(-0.285 - i * 0.034, y0 - 0.022, z - 0.002); if (o[0] < -hw + 0.05) continue; B.lathe(C.bright, o, me, [[0.009, 0], [0.008, 0.006], [0.0035, 0.007], [0.0045, 0.026], [0, 0.028]], 8); } B.lathe(C.bright, V(-0.33, y0 + 0.022, z), me, [[0.014, 0], [0.012, 0.012], [0, 0.013]], 12); B.bar(C.bright, V(-0.33, y0 + 0.022, z - 0.012), V(-0.33, y0 + 0.022, z - 0.040), 0.004, 0.020, up); for (const x of [-0.375, -0.415]) if (x > -hw + 0.03) B.lathe(C.hide, V(x, y0 + 0.022, z), me, [[0.005, 0], [0.005, 0.02], [0.013, 0.024], [0.011, 0.036], [0, 0.038]], 10);
    // a handle to hold on by, for whoever is not driving
    { const x = -hw * 0.66, y = y0 - 0.075; B.bar(C.bright, V(x - 0.10, y, z - 0.03), V(x + 0.10, y, z - 0.03), 0.014, 0.014, me); for (const k of [-0.10, 0.10]) B.bar(C.bright, V(x + k, y, z - 0.03), V(x + k, y + 0.01, z + 0.02), 0.014, 0.014, up); }
    // the gate and the lever, long, with a ball of alloy
    { const q = I.seatLayout.seats[0], cz = q.z + 0.26, y = q.cushionY + 0.088, w = 0.060, l = 0.075; B.quad(C.bright, V(-w, y, cz - l), V(w, y, cz - l), V(w, y, cz + l), V(-w, y, cz + l), up); for (const s of [1, -1]) { B.bar(C.bright, V(s * w, y - 0.004, cz - l), V(s * w, y - 0.004, cz + l), 0.004, 0.010, up); } for (const x of [-0.034, 0, 0.034]) B.bar(C.deep, V(x, y + 0.0015, cz - l * 0.72), V(x, y + 0.0015, cz + l * 0.72), 0.012, 0.001, up); B.bar(C.deep, V(-0.034, y + 0.0015, cz), V(0.034, y + 0.0015, cz), 0.012, 0.001, up); const a = V(0, y - 0.01, cz + 0.01), b = V(0.004, y + 0.150, cz - 0.030); B.tube(C.bright, a, b, 0.0055, 0.0045, 8); const S0 = [], m = thin ? 5 : 8; for (let i = 0; i <= m; i++) { const t = i / m * 3.14159, L = []; for (let j = 0; j <= m * 2; j++) { const v = j / (m * 2) * 6.28319; L.push(V(b[0] + Math.sin(t) * Math.cos(v) * 0.024, b[1] + 0.015 + Math.cos(t) * 0.024, b[2] + Math.sin(t) * Math.sin(v) * 0.024)); } S0.push(L); } B.skin(C.bright, S0, V(b[0], b[1] + 0.015, b[2]));
      // the brake for the hand, beside it
      B.tube(C.bright, V(-0.090, y - 0.04, cz - 0.10), V(-0.086, y + 0.055, cz + 0.05), 0.008, 0.008, 8); B.tube(C.dark, V(-0.0885, y + 0.0, cz - 0.037), V(-0.086, y + 0.055, cz + 0.05), 0.012, 0.012, 8); }
    // white piping on every edge of the seats, pleats down their middle
    for (const q of I.seatLayout.seats) { const T = 0.2, h = 0.40, at = (u, y, d) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)); for (const s of [1, -1]) { B.bar(C.pipe, at(s * 0.112, 0.05, 0.070), at(s * 0.108, h, 0.062), 0.006, 0.006, me); B.bar(C.pipe, V(q.x + s * 0.112, q.cushionY + 0.018, q.z - 0.14), V(q.x + s * 0.112, q.cushionY + 0.014, q.z + 0.21), 0.006, 0.006, up); } if (!thin) for (const u of [-0.066, -0.022, 0.022, 0.066]) { B.bar(C.seamc, at(u, 0.05, 0.0625), at(u, h, 0.0555), 0.004, 0.002, [0, 0, 1]); B.bar(C.seamc, V(q.x + u, q.cushionY + 0.019, q.z - 0.14), V(q.x + u, q.cushionY + 0.015, q.z + 0.21), 0.004, 0.002, up); } }
    B.hang(G); return G;
  }
  const HAND = (t) => clamp(t, 0, 1) * 4.71 - 2.36;          // (nought at his lower left, all of it at his lower right)
  function live(pit, car) {
    const u = pit.userData; if (!u.h) u.h = ["fuel", "water", "oil"].map((k) => pit.getObjectByName("hand_" + k)); if (!u.h[0] || !car) return; const s = CBZ.carDash ? CBZ.carDash.read(car) : null; if (!s) return;
    // the tank, the water (40 to 130 C), the pressure of the oil: a dead motor has none
    const L = [s.on ? s.fuel : 0, s.on ? (s.temp - 40) / 90 : 0, s.run ? s.oil * (0.24 + 0.5 * clamp((s.rpm - 600) / 3400, 0, 1)) : 0]; for (let i = 0; i < 3; i++) if (u.h[i]) u.h[i].rotation.z = HAND(L[i]);
  }

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1c2025), dark: K.matte(0x0b0c0e), hide: K.matte(0x2f140a), cloth: K.matte(0x14100d), bright: K.metal(0xd2d7dc), silver: K.lacquer(0xaab2b8), steel: K.metal(0xa9aeb3), alloy: K.metal(0xb4b9be), gold: K.metal(0xc0913a), red: K.lacquer(0x9c0f0d), amber: K.lacquer(0xc05a08), dial: K.dye(0x050505), white: K.dye(0xf2efe4), pipe: K.dye(0xd9cdb4), seamc: K.dye(0x32150a), lens: K.lens(), glint: K.glint() };
    if (thin && !slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (thin && trim) slim.deep = slim.dark = slim.rib = trim; return thin ? slim : set;
  }
  CBZ.carHero.lido = {
    pit: (I) => cockpit(I, mats()), live: live, voice: "spyder", plateY: 0.402, handles: !thin,
    // hide the colour of a good cigar, a rim of mahogany, no screen, no heads on the seats
    cabin: { tone: { struct: [0.50, 0.26, 0.16], door: [0.92, 0.44, 0.24], dash: [0.36, 0.20, 0.14], carpet: [0.52, 0.17, 0.13], leather: [0.50, 0.26, 0.16], trim: [2.0, 2.0, 2.05], chrome: [2.9, 2.9, 3.0] }, seat: [1.38, 0.66, 0.34], insert: [1.26, 0.58, 0.29], seam: [2.0, 1.8, 1.4], badge: { tone: [1.9, 1.5, 0.3], sides: 16 }, radio: true, rim: [0.92, 0.34, 0.12], spokes: [2.6, 2.6, 2.7], low: 0.42, gate: true },
    spec: function (S, b) {
      S.open = true; S.sculpt = sculpt; S.sweep = sweep; S.soft = S.round = true; S.openNose = true; S.hoodXk = 0.74; S.hoodLip = 0.40; S.lidCut = { y: 0.475, x: 0.285 }; S.trackHalf = 0.828 - 0.03 - b.WW / 2; S.wipers = true; S.sillPaint = true;
      S.hoodKeys = [[1.30, 0.826], [1.72, 0.752], [2.00, 0.650]]; S.beltKeys = [[-0.05, 0.812], [-0.45, 0.798], [-0.85, 0.842]]; S.deckKeys = [[-1.20, 0.868], [-1.70, 0.800]]; S.yNose = 0.545; S.yTail = 0.665; S.yDeck = 0.862;
      S.holes = [LAMP, GILL]; S.extraStations = thin ? [-2.10, -1.6, 0.0] : [-2.13, -2.09, -2.04, -1.97, -1.88, -1.76, -1.62, -0.35, 0.0, 0.36, 0.65, 1.74, 1.86, 1.95, 2.04, 2.09, 2.13];
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section; nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); flank(B, S, sec, M, C, s); } tail(B, S, sec, M, C); screen(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
