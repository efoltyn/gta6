/* ============================================================
   city/carschwinge.js: THE ADLER SCHWINGE, 1955, chassis number two of two.

   A racing car somebody put a roof on. The frame is a lattice of thin tubes that runs as
   high as one's elbow, so the doors could only be hung from the roof: they take half of it
   along when they swing up (carDoor.up with an x), and the sill one climbs over stays. The
   straight eight lies on its side to let the hood be this low; what did not fit stands up in
   two bulges. It breathes out through the slats behind the front wheels, two pipes a side.

   1,117 kg, 302 hp, 290 km/h, drum brakes.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, round, seam, strip, pocket, atY } = K, flow = CBZ.carBody.mono, thin = K.phone;
  const UP = [0, 1, 0], FWD = [0, 0, 1], AFT = [0, 0, -1];

  /* ---- THE SHAPE. tail -2.18, rear axle -1.00 (arch -1.385 .. -0.615), door -0.555 .. 0.45,
     front axle 1.38 (arch 0.995 .. 1.765), nose 2.18. */
  const D0 = -0.545, D1 = 0.440, SILL = 0.475;
  const xLow = flow([[-2.18, 0.52], [-2.04, 0.665], [-1.72, 0.790], [-1.00, 0.866], [-0.55, 0.822], [0.0, 0.800], [0.55, 0.816], [1.38, 0.872], [1.76, 0.846], [2.02, 0.715], [2.18, 0.52]]);
  const xSill = (z) => xLow(z) - 0.046;
  const xHip = flow([[-2.18, 0.505], [-2.04, 0.650], [-1.72, 0.782], [-1.00, 0.866], [-0.55, 0.822], [0.0, 0.800], [0.55, 0.812], [1.38, 0.866], [1.76, 0.826], [2.02, 0.690], [2.18, 0.50]]);
  const xSho = flow([[-2.18, 0.42], [-2.04, 0.560], [-1.72, 0.690], [-1.00, 0.786], [-0.55, 0.768], [0.0, 0.756], [0.55, 0.752], [1.38, 0.770], [1.76, 0.690], [2.02, 0.555], [2.18, 0.41]]);
  const drop = flow([[-2.18, 0.055], [-1.00, 0.066], [-0.40, 0.046], [0.30, 0.046], [1.38, 0.068], [2.18, 0.045]]);
  const sweep = (x, z) => {
    const u = Math.min(1.05, Math.abs(x) / xLow(z));
    return z > 1.72 ? -0.17 * Math.pow(u, 2.2) * ease((z - 1.72) / 0.46) : z < -1.66 ? 0.17 * Math.pow(u, 2.1) * ease((-1.66 - z) / 0.52) : 0;
  };
  // where the section is y high, on the straight pieces between its points
  const onLine = (L, y) => { for (let i = 0; i + 1 < L.length; i++) if (y <= L[i + 1][1]) return lerp(L[i][0], L[i + 1][0], clamp((y - L[i][1]) / Math.max(1e-6, L[i + 1][1] - L[i][1]), 0, 1)); return L[L.length - 1][0]; };
  let whole = false;                                      // the flank as it is without a door in it (lowerFlank asks)
  function sculpt(z, p, q) {
    const free = 1 - q.a, b = q.a > 0 ? p[P.Lip][1] : -9, top = q.ye - drop(z), n0 = q.yb + 0.10;
    const end = Math.max(ease((z - 1.76) / 0.30), 0.5 * ease((-1.40 - z) / 0.50));          // (the skin rolls under at both ends)
    const up = Math.max(0.058 * ease((z - 1.46) / 0.27), 0.030 * ease((-1.08 - z) / 0.27) + 0.012 * end), floor = q.yb + up;      // (ahead of a wheel the floor is higher than between them: the wing ends beside the tyre, not in a flap under it)
    p[P.Lip][0] = xSill(z) - 0.034 * free - 0.010 - 0.070 * end; p[P.Lip][1] = Math.max(p[P.Lip][1], floor); p[P.R][0] = xSill(z) - 0.012 * end; p[P.C0][1] = floor; p[P.A][1] = floor; p[P.Wi][1] = Math.max(p[P.Wi][1], floor); p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    // over a wheel the lines are pushed up by it, and only as far as it pushes
    p[P.R][1] = q.a > 0 ? lerp(p[P.R][1], b + 0.012, q.a) : p[P.R][1];
    p[P.F][1] = Math.max(lerp(n0, top, 0.34), b + 0.028); p[P.M][1] = Math.max(lerp(n0, top, 0.70), b + 0.050); p[P.S][1] = Math.max(top, b + 0.070);
    if (!whole && z > D0 - 1e-4 && z < D1 + 1e-4) {      // the door begins at the elbow
      const L = [P.Lip, P.R, P.F, P.M, P.S].map((i) => [p[i][0], p[i][1]]), m = p[P.M][1];
      p[P.R] = [onLine(L, SILL), SILL]; p[P.F] = [onLine(L, lerp(SILL, m, 0.5)), lerp(SILL, m, 0.5)];
    }
    const g0 = xSho(z) - lerp(0.080, 0.046, ease((z + 0.75) / 0.3) * ease((0.7 - z) / 0.3)), k = g0 / Math.max(0.2, p[P.G0][0]);
    if (z < D0 - 0.02) p[P.G0b] = [p[P.G0][0], q.ye];                // (behind the door no rubber: the skin goes on up)
    p[P.G0][0] = g0; for (let i = P.G0b; i <= P.R1; i++) p[i][0] *= k; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    if (q.g > 0) p[P.R2][0] = lerp(p[P.R2][0], 0.150, ease(q.g * 1.4 - 0.4));      // the spine between the doors
    if (z > 0.40 && q.g < 0.5) {                          // two wings, and a trough between them for the bulges to stand in
      const e = ease((z - 0.40) / 0.45), dip = 0.052 * Math.exp(-Math.pow((z - 1.40) / 0.46, 2)), X = [0.84, 0.62, 0.34, 0], H = [-0.05, 0.75, 0.90, 0.70], lamp = ease((z - 1.50) / 0.15);
      p[P.G0b][0] = lerp(p[P.G0b][0], lerp(g0 - 0.030, g0 - 0.058, lamp), e); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.013, e);
      for (let i = 0; i < 4; i++) { const x = i ? g0 * X[i] : lerp(g0 * 0.84, g0 - 0.150, lamp); p[P.G1 + i][0] = lerp(p[P.G1 + i][0], x, e); p[P.G1 + i][1] = lerp(p[P.G1 + i][1], q.ye + 0.050 * (1 - Math.pow(X[i], 2.2)) - dip * H[i], e); }
    }
  }
  const LAMP = { b0: 8, b1: 9, z0: 1.62, z1: 2.03, oval: true }, VENT = { b0: 5, b1: 5, z0: 0.545, z1: 0.905 };
  const topY = (sec, x, z) => CBZ.carBody.upperY(sec(z), Math.abs(x));

  /* ---- THE NOSE: a mouth as wide as the frame allows, four slats across it, and the two
     wings of the house in the middle on a ring. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    const cy = 0.425, rx = 0.352, ry = 0.074, n = thin ? 22 : 40;
    const egg = (kx, ky) => { const L = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319, c = Math.cos(t), s = Math.sin(t); L.push([Math.sign(c) * Math.pow(Math.abs(c), 0.62) * rx * kx, cy + Math.sign(s) * Math.pow(Math.abs(s), 0.80) * ry * ky]); } return L; };
    const up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]);
    B.sheet(M.paint, [[0, p[P.R][1]], [0.22, p[P.R][1]]].concat(up, up.slice(0, -1).reverse().map((q) => [-q[0], q[1]]), [[-0.22, p[P.R][1]]]), [egg(1, 1)], f, 1);
    const O = egg(1, 1), D = egg(0.92, 0.84), A = O.map((q) => at(q[0], q[1])), I = D.map((q) => at(q[0], q[1], 0.20));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; B.quad(C.dark, A[i], A[j], I[j], I[i], sub(V(0, cy, zN - 0.08), mixV(A[i], I[j], 0.5))); }
    B.poly(C.deep, D, null, (q) => at(q[0], q[1], 0.20), FWD);
    // its lip, turned over a wire
    B.skin(C.bright, [[1.030, 1.13, -0.003], [1.018, 1.07, -0.012], [0.985, 0.95, -0.009], [0.970, 0.88, 0.010]].map(([kx, ky, d]) => { const Q = egg(kx, ky); Q.push(Q[0]); return Q.map((q) => at(q[0], q[1], d)); }), (q) => [q[0] * 0.2, (q[1] - cy) * 0.5, 1]);
    const half = (y) => rx * 0.965 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y - cy) / (ry * 0.97), 2.4)), 0.32);
    for (let i = -2; i <= 2; i++) {                       // the slats: each a blade, leaning
      const y = cy + i * 0.026, w = half(y), m = thin ? 4 : 10; if (w < 0.05) continue;
      for (let j = 0; j < m; j++) { const a = lerp(-w, w, j / m), b = lerp(-w, w, (j + 1) / m); B.quad(C.bright, at(a, y + 0.0050, 0.026), at(b, y + 0.0050, 0.026), at(b, y - 0.0045, 0.020), at(a, y - 0.0045, 0.020), [0, 0.45, 1]); B.quad(C.steel, at(a, y + 0.0050, 0.026), at(b, y + 0.0050, 0.026), at(b, y + 0.0050, 0.060), at(a, y + 0.0050, 0.060), UP); }
    }
    wings(B, C, at(0, cy, 0.004), FWD, thin ? 0.052 : 0.056, true);
    // the chin, tucked under, with a slot in it for the brakes
    { const X = [0, 0.13, 0.26, p[P.R][0]], E = [0, 0.13, 0.26, p[P.Lip][0]], dp = [0.050, 0.046, 0.034, 0], nn = [0, -0.30, 1], yl = p[P.Lip][1]; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = at(s * X[i], p[P.R][1]), b = at(s * X[i + 1], p[P.R][1]), c = at(s * E[i + 1], yl, dp[i + 1]), d = at(s * E[i], yl, dp[i]); B.tri(M.paint, a, b, c, nn, FWD, FWD, nn); B.tri(M.paint, a, c, d, nn, FWD, nn, nn); B.quad(C.dark, d, c, V(c[0] * 0.96, yl + 0.004, c[2] - 0.26), V(d[0] * 0.96, yl + 0.004, d[2] - 0.26), [0, -1, 0]); } }
    for (const s of [1, -1]) eye(B, C, at(s * 0.255, 0.302, -0.002), 1);
  }
  // AN EYE they tow it home by: a plate on the frame, two bolts, a ring through it. dir: the way it looks
  function eye(B, C, o, dir) {
    const n = [0, 0, dir], k = thin ? 6 : 12, R = []; B.bar(C.steel, add(o, [-0.034, 0, 0]), add(o, [0.034, 0, 0]), 0.030, 0.010, n); if (!thin) for (const e of [1, -1]) B.lathe(C.bright, add(o, [e * 0.026, 0, 0.004 * dir]), n, [[0.0065, 0], [0.0060, 0.004], [0, 0.0045]], 6);
    for (let i = 0; i <= k; i++) { const t = -0.35 + i / k * (Math.PI + 0.70); R.push(add(o, [Math.cos(t) * 0.021, -0.004 - Math.sin(t) * 0.010, (0.006 + Math.sin(t) * 0.034) * dir])); } for (let i = 0; i < k; i++) B.tube(C.red, R[i], R[i + 1], 0.0062, 0.0062, thin ? 4 : 7);
  }
  // THE SIGN OF THE HOUSE: two wings on a ring. o its middle, n out, r how big; low: laid on a slat
  function wings(B, C, o, n, r, ring) {
    const u = unit([n[2], 0, -n[0]]), at = (x, y, h) => add(add(add(o, u, x), UP, y), n, h);
    if (ring) { B.lathe(C.bright, o, n, [[r, -0.012], [r, 0.004], [r * 0.86, 0.007], [r * 0.84, 0.001]], thin ? 14 : 28); B.disc(C.navy, add(o, n, 0.002), n, r * 0.85, thin ? 14 : 28); }
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const y = r * (0.24 - i * 0.26), w = r * (0.70 - i * 0.16); B.tri(C.bright, at(s * r * 0.05, y - r * 0.20, 0.005), at(s * w, y + r * 0.22, 0.004), at(s * r * 0.05, y, 0.008), n); }
  }

  /* ---- A LAMP under a drop of perspex: a bowl of silver, one big round lens with ribs in it
     and a small amber one ahead, as the rules of the road wanted. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.060, { wall: C.silver, floor: C.silver, lens: C.lens, glint: C.glint, rim: C.bright, paint: M.paint }), look = unit([s * 0.05, 0.10, 1]), n = thin ? 14 : 26, o = L.at(-0.055, -0.002, -0.050);
    B.lathe(C.bright, o, look, [[0.060, -0.05], [0.076, 0.010], [0.075, 0.024], [0.066, 0.029]], n);
    B.lathe(M.front, o, look, thin ? [[0.066, 0.024], [0.040, 0.042], [0, 0.047]] : [[0.066, 0.024], [0.050, 0.037], [0.027, 0.044], [0, 0.047]], n);
    if (!thin) for (let i = -3; i <= 3; i++) { const x = i * 0.0165, h = Math.sqrt(0.0036 - x * x), z = 0.047 - (x * x) * 5.0; const u = unit([look[2], 0, -look[0]]), c = add(add(o, u, x), look, z + 0.0015); B.bar(C.cut, add(c, UP, -h * 0.80), add(c, UP, h * 0.80), 0.0016, 0.0012, look); }
    const q = L.at(0.105, 0.010, -0.034); B.lathe(C.bright, q, look, [[0.022, -0.03], [0.024, 0.004], [0.019, 0.006]], thin ? 9 : 16); B.lathe(C.amber, q, look, [[0.019, 0.004], [0.012, 0.012], [0, 0.015]], thin ? 9 : 16);
  }

  /* ---- THE FLANK. Five slats over the hot dark, and out of its foot two pipes that run
     back along the sill, side by side, and end in front of the rear wheel. */
  function pipe(B, mat, L, r) { for (let i = 0; i + 1 < L.length; i++) B.tube(mat, L[i], L[i + 1], r, r, thin ? 7 : 14); }
  function bend(L, n) { const o = []; for (let i = 0; i + 1 < L.length; i++) { const a = L[Math.max(0, i - 1)], b = L[i], c = L[i + 1], d = L[Math.min(L.length - 1, i + 2)]; for (let j = 0; j < n; j++) { const t = j / n, h = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); o.push([h(0), h(1), h(2)]); } } o.push(L[L.length - 1]); return o; }
  function flank(B, S, sec, M, C, s) {
    const side = [s, 0, 0], q = (z, i, d) => { const a = sec(z).pts[i]; return V(s * (a[0] - (d || 0)), a[1], z); }, H = VENT;
    const a = q(H.z0, 5), b = q(H.z0, 6), c = q(H.z1, 6), d = q(H.z1, 5), inn = (v, k) => V(v[0] - s * (k || 0.10), v[1], v[2]);
    B.quad(C.deep, inn(a), inn(b), inn(c), inn(d), side);
    for (const [u, v] of [[a, b], [b, c], [c, d], [d, a]]) { B.quad(C.dark, u, v, inn(v), inn(u), sub(mixV(inn(a), inn(c), 0.5), mixV(u, inn(v), 0.5))); B.bar(M.paint, add(u, side, 0.004), add(v, side, 0.004), 0.018, 0.010, side); }
    // the slats lie along the car and let the air out downwards
    const m = thin ? 1 : 3; for (let k = 0; k < 5; k++) for (let j = 0; j < m; j++) { const t = (k + 0.62) / 5.1, z0 = j / m, z1 = (j + 1) / m, e = (w, tt, dd) => { const lo = mixV(a, d, w), hi = mixV(b, c, w); return add(mixV(lo, hi, tt), side, dd); }; B.quad(M.paint, e(z0, t + 0.075, -0.012), e(z1, t + 0.075, -0.012), e(z1, t - 0.050, 0.010), e(z0, t - 0.050, 0.010), [s, 0.8, 0]); B.quad(C.dark, e(z0, t - 0.050, 0.009), e(z1, t - 0.050, 0.009), e(z1, t + 0.060, -0.016), e(z0, t + 0.060, -0.016), [s * 0.3, -1, 0]); B.bar(C.bright, e(z0, t - 0.050, 0.010), e(z1, t - 0.050, 0.010), 0.005, 0.003, side); }
    // the pipes
    for (let k = 0; k < 2; k++) {
      const z0 = 0.835 - k * 0.135, x = xLow(0.3), y0 = lerp(a[1], b[1], 0.05), yp = 0.262 - k * 0.066, xo = x + 0.030, ze = -0.455 + k * 0.045;
      const L = bend([V(s * (x - 0.090), y0 + 0.115, z0 + 0.030), V(s * (x - 0.012), y0 + 0.040, z0), V(s * (xo + 0.012), y0 - 0.055, z0 - 0.075), V(s * (xo + 0.006), yp + 0.016, z0 - 0.205), V(s * xo, yp, z0 - 0.36)], thin ? 2 : 5);
      pipe(B, C.pipeHot, L, 0.0295); const e0 = L[L.length - 1], e1 = V(s * (xo - 0.004), yp, ze + 0.10), e2 = V(s * (xo + 0.004), yp - 0.004, ze);
      B.tube(C.pipe, e0, e1, 0.0300, 0.0300, thin ? 7 : 14); B.tube(C.pipe, e1, e2, 0.0300, 0.0360, thin ? 7 : 14); B.tube(C.deep, e2, add(e2, FWD, 0.10), 0.0335, 0.028, thin ? 7 : 14, true); B.disc(C.deep, add(e2, FWD, 0.085), AFT, 0.030, thin ? 7 : 12);
      if (!thin) { B.lathe(C.bright, e2, AFT, [[0.0362, -0.004], [0.0372, 0.001], [0.0335, 0.001]], 14); for (const zz of [0.20, -0.28]) B.lathe(C.steel, V(s * xo, yp, zz), FWD, [[0.0300, -0.010], [0.0345, -0.010], [0.0345, 0.010], [0.0300, 0.010]], 14); }
    }
    for (const zz of [0.20, -0.28]) B.bar(C.dark, V(s * (xLow(0) + 0.026), 0.230, zz), V(s * (xLow(0) - 0.080), 0.230, zz), 0.020, 0.030, UP);
    // the shield one's trouser leg is meant to meet instead of a pipe
    if (!thin) { const x = s * (xLow(0) + 0.0660), R = []; for (let i = 0; i <= 8; i++) { const z = lerp(0.300, -0.340, i / 8), r = []; for (let j = 0; j <= 5; j++) { const t = -0.9 + j / 5 * 1.8; r.push(V(x - s * 0.040 * (1 - Math.cos(t)) - s * 0.0, 0.229 + Math.sin(t) * 0.092, z)); } R.push(r); } B.skin(C.pipe, R, () => side); for (let i = 0; i < 11; i++) { const z = 0.265 - i * 0.056; for (const y of [0.262, 0.196]) B.bar(C.deep, V(x + s * 0.0015, y - 0.014, z), V(x + s * 0.0015, y + 0.014, z), 0.012, 0.002, side); } }
    // the filler: through the left hip, a lid that springs
    if (s > 0) { const z = -1.02, y = topY(sec, 0.50, z), o = V(0.50, y - 0.004, z), n = unit([0.25, 1, -0.15]); B.lathe(C.bright, o, n, [[0.058, -0.006], [0.058, 0.012], [0.050, 0.020], [0.014, 0.024], [0, 0.024]], thin ? 12 : 26); B.bar(C.bright, add(o, n, 0.026), add(add(o, n, 0.022), [0.062, -0.014, 0]), 0.018, 0.008, n); }
    // below the door the skin is the frame's: one piece from arch to arch
    { whole = true; const R = []; for (let i = 0, m2 = thin ? 6 : 12; i <= m2; i++) { const z = lerp(D0, D1, i / m2), p = sec(z).pts, L = [P.Lip, P.R, P.F, P.M].map((k) => [p[k][0], p[k][1]]), r = []; for (const y of [L[0][1], L[1][1], lerp(L[1][1], L[2][1], 0.5), L[2][1], SILL]) r.push(V(s * onLine(L, y), y, z)); R.push(r); } whole = false; B.skin(M.paint, R, () => [s, -0.1, 0]); }
    // the step one climbs over: the frame's upper tube under hide, as wide as a hand is long
    { const z0 = D0 + 0.02, z1 = D1 - 0.03, x1 = sec(0).pts[P.R][0] - 0.020, x0 = x1 - 0.170, y = SILL - 0.004; B.quad(C.hide, V(s * x0, y, z0), V(s * x1, y, z0), V(s * x1, y, z1), V(s * x0, y, z1), UP); B.bar(C.bright, V(s * (x1 - 0.012), y + 0.003, z0 + 0.05), V(s * (x1 - 0.012), y + 0.003, z1 - 0.05), 0.022, 0.004, UP); B.quad(C.dark, V(s * x0, y, z0), V(s * x0, y, z1), V(s * x0, 0.25, z1), V(s * x0, 0.25, z0), [-s, 0, 0]); B.tube(C.hide, V(s * x0, y - 0.010, z0), V(s * x0, y - 0.010, z1), 0.016, 0.016, thin ? 5 : 8); }
  }

  /* ---- ON THE HOOD: two bulges, the longer one over the inlet pipes; two straps of saddle
     hide with a buckle each; louvres to either side of the smaller one. */
  function bulge(B, S, sec, M, x0, z0, z1, w, h) {
    const n = thin ? 10 : 24, m = thin ? 6 : 12, R = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = lerp(z1, z0, t), k = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.62), ww = w * (0.42 + 0.58 * Math.pow(Math.sin(Math.PI * clamp(Math.pow(t, 0.72), 0.02, 0.98)), 0.55)), r = [];
      for (let j = 0; j <= m; j++) { const u = j / m * 2 - 1, x = x0 + u * ww, c = Math.pow(Math.cos(u * Math.PI / 2), 0.85); r.push(V(x, topY(sec, x, z) - 0.0035 + h * k * c + (Math.abs(u) > 0.99 || i === 0 || i === n ? -0.004 : 0), z)); }
      R.push(r);
    }
    B.skin(M.paint, R, () => UP);
  }
  function hood(B, S, sec, M, C) {
    bulge(B, S, sec, M, 0.205, 0.58, 1.88, 0.130, 0.058); bulge(B, S, sec, M, -0.205, 0.72, 1.76, 0.114, 0.044);
    const lay = (x, z, h) => V(x, topY(sec, x, z) + (h || 0), z);
    for (const s of [1, -1]) for (let i = 0; i < (thin ? 5 : 9); i++) {          // pressed louvres
      const z = 1.08 - i * (thin ? 0.075 : 0.042), a = s * 0.375, b = s * 0.455; B.quad(M.paint, lay(a, z, 0.0095), lay(b, z, 0.0095), lay(b, z + 0.024, 0.0005), lay(a, z + 0.024, 0.0005), [0, 1, 0.3]); B.quad(C.deep, lay(a, z, 0.0095), lay(b, z, 0.0095), lay(b, z - 0.001, 0.0002), lay(a, z - 0.001, 0.0002), AFT);
    }
    /* THE STRAPS, over the gap between nose and hood: a plate with two rivets at either end,
       hide pulled down on the metal it crosses, a buckle, and a tongue that stands off a little. */
    const lid = S.L / 2 - S.hoodLip, skinAt = (x, z, h) => V(x, topY(sec, x, z) + h, z + sweep(x, z)), W2 = 0.0165;
    const belt = (mat, x, z0, z1, w, n, h) => { const m = 3, R = []; for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), r = [skinAt(x - w, z, -0.002)]; for (let j = 0; j <= m; j++) r.push(skinAt(x + lerp(-w, w, j / m) * 0.96, z, h(i / n))); r.push(skinAt(x + w, z, -0.002)); R.push(r); } B.skin(mat, R, () => UP); };
    for (const x of [0.0, 0.345, -0.345]) {
      const z0 = lid + 0.105, z1 = lid - 0.150, zb = lid - 0.060, n = thin ? 4 : 12; belt(C.strap, x, z0, z1, W2, n, () => 0.0060); belt(C.strap, x, zb - 0.010, zb - 0.075, W2 * 0.94, thin ? 2 : 5, (t) => 0.0105 + 0.006 * t * t);
      for (const [a, b] of [[z0 + 0.012, z0 - 0.022], [z1 + 0.022, z1 - 0.012]]) { belt(C.bright, x, a, b, W2 + 0.0055, 2, () => 0.0085); if (!thin) for (const e of [-0.010, 0.010]) B.lathe(C.steel, skinAt(x + e, (a + b) / 2, 0.0083), UP, [[0.0042, 0], [0.0032, 0.0022], [0, 0.0026]], 7); }
      const q = (u, v, h) => skinAt(x + u, zb + v, h); B.loop(C.bright, [q(-0.0225, -0.017, 0.0125), q(0.0225, -0.017, 0.0125), q(0.0225, 0.017, 0.0125), q(-0.0225, 0.017, 0.0125)], 0.0060, 0.0050, UP); B.bar(C.bright, q(0, 0.017, 0.0135), q(0, -0.019, 0.0170), 0.0042, 0.0032, UP);
    }
  }

  /* ---- THE GLASS HOUSE: bright rims, a wiper in the middle, bolts along the spine. */
  function glass(B, S, sec, M, C) {
    const zt = S.zRoofF, zb = S.zCowl, over = (z, i) => { const q = sec(z).pts, k = Math.min(P.RC - 1, Math.floor(i)), t = i - k; return V(lerp(q[k][0], q[k + 1][0], t), lerp(q[k][1], q[k + 1][1], t) + 0.003, z); }, mir = (L) => L.concat(L.slice(0, -1).reverse().map((q) => V(-q[0], q[1], q[2]))), rail = (L, w, h) => { for (let i = 0; i + 1 < L.length; i++) B.bar(C.bright, L[i], L[i + 1], w, h, UP); };
    rail(mir([P.R1, P.R1 + 0.5, P.R2, P.R2 + 0.5, P.RC].map((i) => over(zt - 0.004, i))), 0.013, 0.008);
    rail(mir([P.R1, P.R1 + 0.5, P.R2, P.R2 + 0.5, P.RC].map((i) => over(zb - 0.018, i))), 0.013, 0.008);
    rail(mir([P.R1, P.R1 + 0.5, P.R2, P.R2 + 0.5, P.RC].map((i) => over(S.zRoofR + 0.004, i))), 0.013, 0.008);
    rail(mir([P.R1, P.R1 + 0.5, P.R2, P.R2 + 0.5, P.RC].map((i) => over(S.zDeck + 0.030, i))), 0.013, 0.008);
    for (const s of [1, -1]) {
      strip(B, C.bright, S, sec, s, [[zb - 0.018, P.R1 - 0.12], [lerp(zb, zt, 0.33), P.R1 - 0.10], [lerp(zb, zt, 0.66), P.R1 - 0.10], [zt, P.R1 - 0.05]], 0.012, 0.007);
      strip(B, C.bright, S, sec, s, [[S.zRoofR, P.R1 - 0.05], [lerp(S.zRoofR, S.zDeck, 0.33), P.R1 - 0.05], [lerp(S.zRoofR, S.zDeck, 0.66), P.R1 - 0.05], [S.zDeck + 0.030, P.R1 - 0.05]], 0.012, 0.007);
      if (!thin) for (let i = 0; i < 6; i++) { const z = lerp(S.zRoofR + 0.05, zt - 0.05, i / 5); B.lathe(C.bright, V(s * 0.125, topY(sec, 0.125, z) - 0.001, z), UP, [[0.0065, 0], [0.0045, 0.0032], [0, 0.0038]], 8); }
      // where the roof is open when a door is up
      const x = (z, i) => sec(z).pts[i], z0 = D0, z1 = zt, w = 0.035, L = [z0, lerp(z0, z1, 0.5), z1]; for (let i = 0; i < 2; i++) { const a = x(L[i], P.R2), b = x(L[i + 1], P.R2); B.quad(C.deep, V(s * a[0], a[1], L[i]), V(s * b[0], b[1], L[i + 1]), V(s * b[0], b[1] - w, L[i + 1]), V(s * a[0], a[1] - w, L[i]), [s, 0, 0]); }
      for (const [z, n] of [[z0, FWD], [z1, AFT]]) for (let i = P.G1; i < P.R2; i++) { const a = x(z, i), b = x(z, i + 1); B.quad(C.deep, V(s * a[0], a[1], z), V(s * b[0], b[1], z), V(s * b[0], b[1] - w, z), V(s * a[0], a[1] - w, z), n); }
      // a mirror on the wing
      const mz = 0.70, g = sec(mz).pts[P.G0], o = V(s * (g[0] - 0.02), g[1] + 0.082, mz); B.bar(C.bright, V(o[0], g[1], mz), o, 0.016, 0.010, FWD); B.lathe(C.bright, o, FWD, [[0.043, -0.020], [0.046, -0.010], [0.040, 0.020], [0.024, 0.046], [0, 0.058]], thin ? 8 : 18); B.disc(C.silver, V(o[0], o[1], mz - 0.018), AFT, 0.042, thin ? 10 : 18);
    }
  }

  /* ---- THE TAIL falls away and rolls under. Two small round lamps a side, no bumper (what
     for), the wings, a number. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), n = thin ? 12 : 22;
    for (const s of [1, -1]) {
      for (const [x, y, r, m] of [[0.440, 0.470, 0.041, M.tail], [0.345, 0.474, 0.030, C.amber]]) { const o = at(s * x, y, -0.006), d = unit([s * 0.42, 0.10, -1]); B.lathe(C.bright, o, d, [[r * 1.02, -0.03], [r * 1.20, 0.012], [r * 1.10, 0.024], [r * 0.96, 0.021]], n); B.lathe(m, o, d, thin ? [[r * 0.96, 0.020], [r * 0.6, 0.038], [0, 0.042]] : [[r * 0.96, 0.020], [r * 0.74, 0.033], [r * 0.36, 0.041], [0, 0.043]], n); }
      eye(B, C, at(s * 0.335, 0.312, 0.002), -1);
      { const z = -1.36, q = sec(z).pts[P.R2], w = sec(z - 0.10).pts[P.R2]; B.bar(C.bright, V(s * 0.26, q[1] + 0.006, z + 0.03), V(s * 0.26, w[1] + 0.008, z - 0.10), 0.016, 0.008, UP); }
    }
    wings(B, C, at(0, 0.536, 0.004), AFT, thin ? 0.036 : 0.038, true);
    { const y = 0.482, L = [at(-0.040, y, 0.016), at(0.040, y, 0.016)]; B.bar(C.bright, L[0], L[1], 0.015, 0.012, AFT); for (const x of [-0.036, 0.036]) B.bar(C.bright, at(x, y, -0.002), at(x, y, 0.016), 0.010, 0.010, UP); }
  }

  /* ---- THE DOOR takes its half of the roof along: skin above, hide below, and a strap to
     pull it shut again. */
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, z0 = d.z0 + 0.006, z1 = S.zRoofF - 0.005, n = thin ? 3 : 7, X = [P.G1, P.R1, P.R1 + 0.5, P.R2 - 0.05], T = [], I = [];
    const q = (z, i) => { const p = sec(z).pts, k = Math.floor(i), t = i - k; return V(s * lerp(p[k][0], p[k + 1][0], t), lerp(p[k][1], p[k + 1][1], t), z); };
    for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n); T.push(X.map((x) => q(z, x))); I.push(X.map((x) => add(q(z, x), [0, -0.030, 0]))); }
    B.skin(M.paint, T, () => [s * 0.5, 1, 0]); B.skin(C.hide, I, () => [0, -1, 0]);
    const rim = (a, b, c, e, to) => B.quad(C.deep, a, b, c, e, to); for (let i = 0; i < n; i++) rim(T[i][3], T[i + 1][3], I[i + 1][3], I[i][3], [-s, 0, 0]); for (const [k, to] of [[0, AFT], [n, FWD]]) for (let j = 0; j < 3; j++) rim(T[k][j], T[k][j + 1], I[k][j + 1], I[k][j], to);
    // bright rims on the glass; the hinges, two tongues of steel
    const br = C.bright, a = d.z0 + 0.007, b = d.z1 - 0.007; strip(B, br, S, sec, s, [[a, P.G0 + 0.45], [Math.min(b, S.zCowl - 0.05), P.G0 + 0.45]], 0.012, 0.007); strip(B, br, S, sec, s, [[a, P.G1 - 0.10], [S.zRoofF, P.G1 - 0.10], [lerp(S.zRoofF, b, 0.55), P.G1 - 0.12]], 0.011, 0.006);
    for (const z of [-0.36, -0.13]) { const p = q(z, P.R2 - 0.12), r = q(z, P.R2 + 0.02); B.bar(br, add(p, UP, 0.004), add(r, UP, 0.005), 0.034, 0.005, UP); }
    // a bar that lies flush: one end is pressed, the other comes out
    if (H) { const zz = lerp(d.z0, d.z1, 0.20), y = lerp(SILL, sec(zz).pts[P.S][1], 0.72), o = V(s * (CBZ.carBody ? onLine([P.R, P.F, P.M, P.S].map((i) => [sec(zz).pts[i][0], sec(zz).pts[i][1]]), y) : 0.8), y, zz); B.bar(br, add(o, [s * 0.004, 0, -0.062]), add(o, [s * 0.004, 0, 0.062]), 0.019, 0.008, [s, 0, 0]); B.bar(C.dark, add(o, [s * 0.001, 0, 0.060]), add(o, [s * 0.001, 0, 0.088]), 0.022, 0.004, [s, 0, 0]); }
    { const x = s * (sec(-0.2).pts[P.G0][0] - 0.075), y = sec(-0.2).pts[P.G0][1] - 0.100; B.bar(C.strap, V(x, y + 0.012, -0.27), V(x - s * 0.012, y - 0.014, -0.19), 0.022, 0.005, [s, 0, 0]); B.bar(C.strap, V(x - s * 0.012, y - 0.014, -0.19), V(x, y + 0.012, -0.11), 0.022, 0.005, [s, 0, 0]); }
  }

  /* ---- THE ROOM. Black crackle, five round dials with a ring one could turn on a lathe,
     two of them as big as plates. Bucket seats in the cloth of a lap rug. A lever in an open
     gate; a plate riveted beside it that says which one of the two this is. The dials are
     true: revolutions, speed, and the small ones petrol, water, oil. */
  const DIAL = [["rpm", 0.094, 0.0, 9, 7], ["speed", 0.0, 0.0, 9, 3], ["water", -0.0, 0.0, 5, 0], ["oil", 0.0, 0.0, 5, 0], ["fuel", 0.0, 0.0, 5, 0]];
  const PLAID = [[0.055, 0.105, 0.235], [0.105, 0.185, 0.345], [0.46, 0.45, 0.40], [0.42, 0.045, 0.040]];      // blue, a lighter blue, cream, a thread of red
  function rug(B, C, at, w, h, nx, ny, to) {
    // a tartan: what the warp is, laid over what the weft is
    const warp = (i) => (i % 8 === 0 ? 3 : i % 8 === 4 ? 2 : (i % 8) < 4 ? 0 : 1);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = PLAID[warp(i)], b = PLAID[warp(j + 2)], m = { of: C.cloth.of, dye: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] }, u = (k) => (k / nx - 0.5) * w, v = (k) => k / ny * h; B.quad(m, at(u(i), v(j)), at(u(i + 1), v(j)), at(u(i + 1), v(j + 1)), at(u(i), v(j + 1)), to); }
  }
  function room(I, C) {
    const G = new THREE.Group(), B = new Bench(), W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, z = fz - 0.034, n = thin ? 16 : 32;
    // the panel: painted like the car, a roll of hide over it
    const y0 = yd - 0.110, y1 = yd + 0.012; B.quad(C.crackle, V(-hw, y0, z), V(hw, y0, z), V(hw, y1, z), V(-hw, y1, z), AFT); B.bar(C.bright, V(-hw, y0, z), V(hw, y0, z), 0.007, 0.007, AFT);
    { const bump = (x) => 0.052 * Math.exp(-Math.pow((x - W.x) / 0.205, 6)), m = thin ? 10 : 22, R = [[0.012, 0.10], [0.022, 0.02], [0.016, -0.045], [-0.004, -0.050], [-0.010, -0.026]].map(([y, d]) => { const r = []; for (let i = 0; i <= m; i++) { const x = lerp(-hw, hw, i / m); r.push(V(x, yd + y + bump(x), z + d)); } return r; }); B.skin(C.hide, R, () => [0, 0.8, -0.6]); B.poly(C.crackle, (() => { const L = [[-hw, yd], [hw, yd]]; for (let i = m; i >= 0; i--) { const x = lerp(-hw, hw, i / m); L.push([x, yd + 0.004 + bump(x)]); } return L; })(), null, (q) => V(q[0], q[1], z - 0.0004), AFT); }
    const P5 = [["rpm", W.x + 0.088, yd - 0.012, 0.070, 10], ["speed", W.x - 0.088, yd - 0.012, 0.070, 10], ["water", 0.052, yd - 0.050, 0.036, 4], ["oil", -0.040, yd - 0.050, 0.036, 4], ["fuel", -0.132, yd - 0.050, 0.036, 4]];
    for (const [name, x, y, r, m] of P5) {
      const o = V(x, y, z - 0.004); B.lathe(C.bright, o, AFT, [[r * 1.17, 0], [r * 1.17, 0.014], [r * 1.07, 0.021], [r * 0.985, 0.012]], n); B.disc(C.dial, add(o, AFT, 0.003), AFT, r, n);
      const at = (a, q, h) => V(o[0] + Math.sin(a) * q, o[1] + Math.cos(a) * q, o[2] - (h || 0.004)), A = (t) => 2.36 - t * 4.712, sub5 = r > 0.05 && !thin ? 5 : 2;
      for (let i = 0; i <= m * sub5; i++) { const a = A(i / (m * sub5)), big = i % sub5 === 0; B.bar(name === "rpm" && i / (m * sub5) > 0.78 ? C.redInk : C.ink, at(a, r * (big ? 0.76 : 0.85)), at(a, r * 0.94), big ? r * 0.040 : r * 0.018, 0.001, AFT); }
      if (r > 0.05 && !thin) for (let i = 0; i <= m; i++) { const c = at(A(i / m), r * 0.62); B.bar(C.ink, add(c, [0.0042, 0, 0]), add(c, [-0.0042, 0, 0]), 0.0085, 0.001, AFT); B.bar(C.dial, add(c, [0.0022, 0, -0.0004]), add(c, [-0.0022, 0, -0.0004]), 0.0040, 0.001, AFT); }      // (numerals, as big as one can read them)
      const h = new Bench(), g = new THREE.Group(); h.tri(C.ink, V(-r * 0.045, 0, 0), V(r * 0.045, 0, 0), V(0, r * 0.86, 0), AFT); h.tri(C.ink, V(-r * 0.045, 0, 0), V(r * 0.045, 0, 0), V(0, -r * 0.24, 0), AFT); h.lathe(C.ink, V(0, 0, 0), AFT, [[r * 0.11, 0], [r * 0.09, 0.005], [0, 0.006]], thin ? 7 : 12); h.hang(g); g.name = "hand_" + name; g.position.set(o[0], o[1], o[2] - 0.0065); G.add(g);
    }
    // switches with a round end, a key, a horn-pull, the starter
    for (let i = 0; i < 5; i++) { const o = V(-0.215 - i * 0.036, yd - 0.072, z); if (o[0] < -hw + 0.03) break; B.lathe(C.bright, o, AFT, [[0.010, 0], [0.009, 0.006], [0.0035, 0.007], [0.0055, 0.024], [0, 0.028]], thin ? 6 : 10); } B.lathe(C.redInk, V(-0.222, yd - 0.030, z), AFT, [[0.013, 0], [0.013, 0.008], [0, 0.010]], thin ? 8 : 14); B.lathe(C.bright, V(-0.262, yd - 0.030, z), AFT, [[0.014, 0], [0.012, 0.010], [0, 0.011]], thin ? 8 : 14); B.bar(C.bright, V(-0.262, yd - 0.030, z - 0.010), V(-0.262, yd - 0.030, z - 0.036), 0.004, 0.018, UP);
    // THE PLATE: number two
    { const x = -hw + 0.115, y = yd - 0.046, w = 0.060, h = 0.030; B.quad(C.brass, V(x - w, y - h, z - 0.002), V(x + w, y - h, z - 0.002), V(x + w, y + h, z - 0.002), V(x - w, y + h, z - 0.002), AFT); B.loop(C.dark, [V(x - w + 0.004, y - h + 0.004, z - 0.0025), V(x + w - 0.004, y - h + 0.004, z - 0.0025), V(x + w - 0.004, y + h - 0.004, z - 0.0025), V(x - w + 0.004, y + h - 0.004, z - 0.0025)], 0.0014, 0.001, AFT); for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) B.lathe(C.bright, V(x + sx * (w - 0.009), y + sy * (h - 0.009), z - 0.002), AFT, [[0.0035, 0], [0, 0.002]], 6);
      two(B, C.dark, V(x - 0.020, y, z - 0.003), 0.036, [-1, 0, 0], AFT, 0.0055); if (!thin) for (const dy of [0.012, 0, -0.012]) B.bar(C.dark, V(x + 0.045, y + dy, z - 0.0026), V(x + 0.010, y + dy, z - 0.0026), 0.0032, 0.0008, AFT); }
    // the gate and its lever, a ball of beech on it; the hand brake
    { const q = I.seatLayout.seats[0], cz = q.z + 0.27, y = q.cushionY + 0.088, w = 0.056, l = 0.072; B.quad(C.bright, V(-w, y, cz - l), V(w, y, cz - l), V(w, y, cz + l), V(-w, y, cz + l), UP); for (const x of [-0.034, 0, 0.034]) B.bar(C.deep, V(x, y + 0.0015, cz - l * 0.72), V(x, y + 0.0015, cz + l * 0.72), 0.011, 0.001, UP); B.bar(C.deep, V(-0.034, y + 0.0015, cz), V(0.034, y + 0.0015, cz), 0.011, 0.001, UP);
      const a = V(0.002, y - 0.01, cz + 0.01), b = V(0.010, y + 0.190, cz - 0.035); B.tube(C.bright, a, b, 0.0065, 0.0050, thin ? 5 : 8); ball(B, C.wood, add(b, UP, 0.018), 0.026);
      B.tube(C.bright, V(-0.088, y - 0.04, cz - 0.12), V(-0.084, y + 0.075, cz + 0.05), 0.008, 0.008, thin ? 5 : 8); B.tube(C.hide, V(-0.086, y + 0.02, cz - 0.030), V(-0.084, y + 0.075, cz + 0.05), 0.0125, 0.0125, thin ? 5 : 8); }
    // THE SEATS: a lap rug on back and cushion, hide round it, sewn
    for (const q of I.seatLayout.seats) {
      const T = 0.2, on = (u, y, d) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)), w = Math.min(0.235, q.w * 0.52);
      rug(B, C, (u, v) => on(u, 0.045 + v, 0.0640), w, 0.355, thin ? 8 : 16, thin ? 12 : 24, FWD); rug(B, C, (u, v) => V(q.x + u, q.cushionY + 0.0175 - v * 0.010, q.z - 0.150 + v), w, 0.365, thin ? 8 : 16, thin ? 12 : 24, UP);
      for (const s of [1, -1]) { B.bar(C.seam, on(s * w * 0.51, 0.045, 0.066), on(s * w * 0.51, 0.40, 0.066), 0.006, 0.006, FWD); B.bar(C.seam, V(q.x + s * w * 0.51, q.cushionY + 0.020, q.z - 0.150), V(q.x + s * w * 0.51, q.cushionY + 0.015, q.z + 0.215), 0.006, 0.006, UP); }
      // a harness: three straps to a buckle, lying where he left it
      const lap = (a, b, w2) => B.bar(C.belt, a, b, w2, 0.004, FWD); for (const s of [1, -1]) { lap(on(s * 0.070, 0.42, 0.072), on(s * 0.052, 0.10, 0.074), 0.042); }
    }
    // two cases of saddle hide behind them, strapped
    if (!thin) { const z1 = I.zRear + 0.16, y = I.cushionY + 0.10; for (const [x, w, h] of [[0.20, 0.17, 0.115], [-0.19, 0.18, 0.100]]) { const A = [x - w, x + w], Y = [y, y + 2 * h], Z = [z1 - 0.085, z1 + 0.085], c = (i, j, k) => V(A[i], Y[j], Z[k]); B.quad(C.strap, c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1), FWD); B.quad(C.strap, c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1), UP); B.quad(C.strap, c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0), [-1, 0, 0]); B.quad(C.strap, c(1, 0, 0), c(1, 0, 1), c(1, 1, 1), c(1, 1, 0), [1, 0, 0]); for (const u of [-0.55, 0.55]) { B.bar(C.hide, V(x + u * w, Y[0], Z[1] + 0.002), V(x + u * w, Y[1] + 0.002, Z[1] + 0.002), 0.024, 0.005, FWD); B.bar(C.hide, V(x + u * w, Y[1] + 0.002, Z[1]), V(x + u * w, Y[1] + 0.002, Z[0]), 0.024, 0.005, UP); B.bar(C.bright, V(x + u * w - 0.017, Y[1] - 0.045, Z[1] + 0.006), V(x + u * w + 0.017, Y[1] - 0.045, Z[1] + 0.006), 0.020, 0.004, FWD); } } }
    B.hang(G); return G;
  }
  function ball(B, mat, o, r) { const R = [], m = thin ? 5 : 9; for (let i = 0; i <= m; i++) { const t = i / m * Math.PI, L = []; for (let j = 0; j <= m * 2; j++) { const v = j / (m * 2) * 6.28319; L.push(V(o[0] + Math.sin(t) * Math.cos(v) * r, o[1] + Math.cos(t) * r, o[2] + Math.sin(t) * Math.sin(v) * r)); } R.push(L); } B.skin(mat, R, o); }
  // a figure two, h high, drawn with one stroke: o its middle, u to the right as one reads it, n out
  function two(B, mat, o, h, u, n, w) { const at = (x, y) => add(add(o, u, x * h), UP, y * h), L = []; for (let i = 0; i <= 8; i++) { const a = 2.75 - i / 8 * 3.35; L.push(at(Math.cos(a) * 0.25, 0.24 + Math.sin(a) * 0.25)); } L.push(at(-0.27, -0.46), at(0.28, -0.46)); for (let i = 0; i + 1 < L.length; i++) B.bar(mat, L[i], L[i + 1], w, 0.0012, n); }

  function live(pit, car) {
    const u = pit.userData; if (!u.h) u.h = DIAL.map((d) => pit.getObjectByName("hand_" + d[0])); if (!u.h[0] || !car) return;
    const F = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null, full = F && (F.capacity || F.max || 60), Q = car._parts, runs = !!car.player || (car.v || 0) !== 0;
    const T = [runs ? 0.10 + clamp(car._rev || 0, 0, 1) * 0.80 : 0, clamp(Math.abs(car.v || 0) / 90, 0, 1), runs ? 0.48 + (Q ? Q.cool || 0 : 0) * 0.5 : 0.04, runs ? 0.62 * (1 - (Q ? Q.oil || 0 : 0)) : 0, F && full ? (F.litres != null ? F.litres : full) / full : 0.7];
    for (let i = 0; i < 5; i++) if (u.h[i]) u.h[i].rotation.z = -(2.36 - clamp(T[i], 0, 1) * 4.712);
  }

  /* ---- THE ENGINE: eight in a row, laid over to the right so that the hood could close.
     Along its left the inlet: eight bent trumpets out of one long drum of alloy. */
  function straight(E, st) {
    const PH = CBZ.deviceClass === "phone" || CBZ.lowEnd, ALU = 0xa9adb0, CAST = 0x8d9296, half = 0.50;
    E.box("M", CAST, -0.15, 0.15, 0.03, 0.17, -half, half, PH ? 0 : 0.012); if (!PH) for (let i = 0; i < 12; i++) { const z = -half + 0.05 + i * 0.081; E.box("M", ALU, -0.152, 0.152, 0.018, 0.034, z, z + 0.020); }
    E.push(-0.02, 0.13, 0, 0, 1, 0.62);                                         // (over to the right)
    E.box("M", ALU, -0.105, 0.105, 0.02, 0.24, -half + 0.015, half - 0.015, PH ? 0 : 0.008);
    if (!PH) for (let i = 0; i < 8; i++) { const z = -half + 0.07 + i * 0.116; E.box("M", 0xbfc3c6, -0.112, 0.112, 0.05, 0.20, z, z + 0.012); }
    E.box("M", 0xb9bdc0, -0.118, 0.118, 0.24, 0.305, -half, half, PH ? 0 : 0.010);
    for (const s of [1, -1]) {                                                  // two cam covers, ribbed; the wings on the front one
      E.box("M", 0x9ea3a7, s * 0.062 - 0.040, s * 0.062 + 0.040, 0.305, 0.352, -half + 0.01, half - 0.01, PH ? 0 : 0.016);
      for (let k = -1; k <= 1; k++) E.relief("M", 0xd4d8da, s * 0.062 + k * 0.019 - 0.004, s * 0.062 + k * 0.019 + 0.004, 0.352, 0.358, -half + 0.04, half - 0.04);
      if (!PH) for (let i = 0; i < 9; i++) { const z = lerp(-half + 0.03, half - 0.03, i / 8); E.cyl("M", 0xd8dadb, [s * 0.108, 0.300, z], [s * 0.108, 0.318, z], 0.008, 0.008, 6, 2); }
    }
    for (let i = 0; i < 8; i++) {                                               // eight plugs in the valley and their leads
      const z = -half + 0.062 + i * 0.125; if (!PH) E.cyl("M", 0xc9a24a, [0, 0.300, z], [0, 0.332, z], 0.010, 0.010, 6, 2); E.tube("D", 0xb0301c, [[0, 0.332, z], [0.012, 0.385, z + 0.02], [0, 0.372, z < 0 ? z + 0.12 : z - 0.12]], 0.0045, PH ? 3 : 4, PH ? 1 : 3);
      // out on the right: two families of four, front ones left and rear ones right of the car
      E.tube("M", 0xb9a891, [[-0.105, 0.205, z], [-0.190, 0.190, z - 0.01], [-0.215, 0.090, z - 0.035], [-0.170, -0.02, lerp(z, i < 4 ? -0.20 : 0.24, 0.55)]], 0.022, PH ? 5 : 8, PH ? 1 : 4);
      // in on the left: a trumpet that bends over to the drum
      E.tube("M", 0xc7cbce, [[0.105, 0.215, z], [0.180, 0.245, z], [0.232, 0.330, z], [0.225, 0.390, z]], 0.024, PH ? 5 : 9, PH ? 1 : 4); if (!PH) E.cyl("D", 0x17181a, [0.140, 0.226, z], [0.156, 0.232, z], 0.028, 0.028, 9, 0);
    }
    E.pop();
    { const x = 0.045, y = 0.560; E.cyl("M", 0xb4b8bb, [x, y, -half + 0.03], [x, y, half - 0.06], 0.066, 0.066, PH ? 7 : 16, 3); if (!PH) for (const z of [-0.36, -0.12, 0.12, 0.34]) E.cyl("M", 0xd9dcde, [x, y, z - 0.010], [x, y, z + 0.010], 0.0695, 0.0695, 16, 0); E.cyl("D", 0x141517, [x, y, half - 0.06], [x, y - 0.03, half + 0.06], 0.050, 0.060, PH ? 6 : 12, 2); }
    for (const x of [-0.055, 0.055]) { E.cyl("D", 0x16171a, [x, 0.26, -half - 0.09], [x, 0.26, -half + 0.01], 0.040, 0.040, PH ? 6 : 12, 1); E.cyl("D", 0x7a2a14, [x, 0.26, -half - 0.115], [x, 0.26, -half - 0.09], 0.028, 0.034, PH ? 6 : 10, 1); }      // two magnetos
    E.box("M", 0x6d5a3a, -0.33, -0.21, 0.06, 0.32, -0.42, -0.12, 0.014); E.cyl("M", 0xc9a24a, [-0.27, 0.32, -0.27], [-0.27, 0.352, -0.27], 0.036, 0.036, PH ? 6 : 14, 2); E.tube("D", 0x101112, [[-0.27, 0.10, -0.12], [-0.24, 0.07, 0.06], [-0.14, 0.09, 0.14]], 0.016, PH ? 4 : 7, 3);       // the oil stands beside it in a tank
    E.belt([[0, 0.12, 0.066], [0.10, 0.30, 0.034]], half + 0.012, 0.018); E.cyl("M", 0x83888c, [0, 0.12, half], [0, 0.12, half + 0.035], 0.060, 0.060, PH ? 7 : 14, 2); E.cyl("M", 0x92979b, [0, 0.13, -half], [0, 0.11, -half - 0.20], 0.150, 0.085, PH ? 7 : 14, 0); void st;
  }

  /* ---- THE WHEEL: sixty-four wires in two nets, a rim of polished alloy, a nut with two
     ears one undoes with a hammer. Behind the wires a drum with fins, as big as the rim lets it. */
  const wheel = {
    name: "wire64", face: 0.20, lugs: 0, metal: "chrome", silver: true, bare: true,
    draw: function (k) {
      const { acc, rr, h, yF, lathe, spoke, pt, COL, CH, rgb } = k, n = k.phone ? 16 : 32, seg = k.phone ? 12 : 26, rh = rr * 0.205, yH = yF + 0.36 * h, dr = rgb(0x73777b), dk = rgb(0x3a3d41);
      const yb = yF - 0.030, rd = rr * 0.86; lathe(acc, [pt(rd, yb - 0.050, dk, CH.satin), pt(rd, yb - 0.008, dr, CH.satin, true), pt(rd * 0.93, yb, dr, CH.satin, true), pt(rd * 0.40, yb + 0.004, dk, CH.satin), pt(0, yb + 0.004, dk, CH.satin)], seg);
      if (!k.phone) for (let i = 0; i < 28; i++) { const a = i / 28 * 6.28319; spoke(acc, { a0: a, a1: a + 0.10, r0: rd * 0.56, r1: rd * 0.99, w0: 0.0045, w1: 0.0055, yf0: yb + 0.0085, yf1: yb + 0.0055, t: 0.008, caps: false, back: false }, dr, CH.alloy); }
      for (let i = 0; i < n; i++) { const a = i / n * 6.28319, q = i & 1 ? 1 : -1, w = k.phone ? 0.0062 : 0.0036; spoke(acc, { a0: a, a1: a + q * 0.36, r0: rh * 0.84, r1: k.s1, w0: w, w1: w, yf0: yH - 0.006, yf1: yF - 0.004, t: 0.0036, caps: false, back: false }, COL.chrome, CH.silver); spoke(acc, { a0: a + 0.098, a1: a + 0.098 + q * 0.26, r0: rh * 0.98, r1: k.s1 * 1.0, w0: w, w1: w, yf0: yF - 0.020, yf1: yF + 0.026, t: 0.0036, caps: false, back: false }, COL.chrome, CH.silver); }
      lathe(acc, [pt(rh * 1.04, yF - 0.026, COL.chrome, CH.silver), pt(rh * 0.90, yF - 0.010, COL.chrome, CH.silver), pt(rh * 0.90, yH - 0.010, COL.chrome, CH.silver), pt(rh * 0.98, yH - 0.004, COL.chrome, CH.silver, true), pt(rh * 0.70, yH + 0.010, COL.chrome, CH.silver, true), pt(rh * 0.58, yH + 0.026, COL.chrome, CH.chrome), pt(0, yH + 0.036, COL.chrome, CH.chrome)], k.phone ? 10 : 20);
      for (let e = 0; e < 2; e++) { const a = e * Math.PI + 0.55; spoke(acc, { a0: a, a1: a + 0.10, r0: rh * 0.12, r1: rh * 1.70, w0: rh * 0.52, w1: rh * 0.30, yf0: yH + 0.040, yf1: yH + 0.022, t: 0.014, caps: true }, COL.chrome, CH.chrome); }
    },
  };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = {
      deep: K.matte(0x040506), dark: K.matte(0x0c0d0f), hide: K.matte(0x15100d), strap: K.matte(0x34180a), crackle: K.matte(0x141619), bright: K.metal(0xd2d7dc), silver: K.lacquer(0xaab2b8), steel: K.metal(0x8f959a), cut: K.metal(0xe6eef5),
      pipe: K.metal(0xb9bcc0), pipeHot: K.metal(0x8d8274), brass: K.metal(0xb08a42), red: K.lacquer(0x9c0f0d), amber: K.lacquer(0xc05a08), navy: K.lacquer(0x0c1a38), wood: K.lacquer(0x7a3c14),
      dial: K.dye(0x050506), ink: K.dye(0xf2efe4), redInk: K.dye(0xc01810), cloth: K.dye(0xffffff), seam: K.dye(0x0b0f1a), belt: K.dye(0x4a4438), lens: K.lens(), glint: K.glint(),
    };
    if (thin && !slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (thin && trim) slim.deep = slim.dark = trim; return thin ? slim : set;
  }

  CBZ.carHero.schwinge = {
    pit: (I) => room(I, mats()), live: live, voice: "eight", plateY: 0.378, handles: true, wheel: wheel, motor: { kind: "i8", draw: straight },
    cabin: { tone: { struct: [0.20, 0.20, 0.22], door: [0.24, 0.23, 0.24], frame: [0.30, 0.30, 0.32], dash: [0.16, 0.16, 0.18], carpet: [0.20, 0.24, 0.34], head: [0.90, 0.86, 0.78], leather: [0.22, 0.18, 0.16], trim: [1.9, 1.9, 1.95], chrome: [2.9, 2.9, 3.0] }, seat: [0.28, 0.27, 0.30], insert: [0.20, 0.32, 0.60], seam: [0.9, 0.86, 0.72], badge: { tone: [2.0, 2.0, 2.1], sides: 18 }, radio: true, rim: [1.20, 0.52, 0.18], spokes: [2.5, 2.5, 2.6], low: 0.44, gate: true, gauges: true, spine: 0.24 },
    spec: function (S) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = S.round = true; S.openNose = true; S.sillPaint = true; S.gull = true; S.trackHalf = 0.804 - S.wheelW / 2; S.hoodXk = 0.70; S.hoodLip = 0.30; S.lidCut = { y: 0.462, x: 0.285 }; S.jamb = 0.10;
      S.roofKeys = [[S.zRoofR, 1.172], [-0.28, 1.214], [S.zRoofF, 1.186]]; S.yNose = 0.535; S.yTail = 0.560; S.hoodKeys = [[0.90, 0.850], [1.38, 0.832], [1.74, 0.752], [2.02, 0.655], [2.10, 0.618], [2.15, 0.582]]; S.beltKeys = [[-0.05, 0.842], [-0.45, 0.838], [-0.95, 0.872]]; S.deckKeys = [[-1.70, 0.765], [-2.02, 0.672], [-2.11, 0.625]];
      for (const d of S.doors) { d.z0 = D0; d.z1 = D1; d.up = { x: 0.150, y: S.yRoof - 0.012, z: 0, a: 0, r: 1.42 }; }
      S.holes = [LAMP, VENT, { b0: 3, b1: 3, z0: D0, z1: D1 }, { b0: 10, b1: 11, z0: D0, z1: S.zRoofF }];
      S.extraStations = [D0 - 0.003, D1 + 0.003, S.zRoofF].concat(thin ? [-2.10, -1.7, 0.0] : [-2.15, -2.10, -2.04, -1.96, -1.86, -1.74, -1.60, -0.30, 0.18, 0.66, 0.80, 1.80, 1.88, 1.97, 2.05, 2.10, 2.15], ...S.axles.map((a) => [0.98, 0.90, 0.78, 0.63, 0.46, 0.28, 0.09].flatMap((k) => [a + k * (S.wheelR + S.archGap), a - k * (S.wheelR + S.archGap)])));
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section; nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); flank(B, S, sec, M, C, s); } hood(B, S, sec, M, C); glass(B, S, sec, M, C); tail(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
  void round; void seam; void atY;
})();
