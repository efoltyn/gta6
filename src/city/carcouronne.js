/* ============================================================
   city/carcouronne.js — THE VITESSE COURONNE: sixteen cylinders and two chairs.

   THE SHAPE is one drop of water set down on four wheels. From the screen a polished
   line runs back over the door, falls behind it and comes home along the sill: ahead
   of it the car wears its colour, behind it a dark varnish, and in the bend of the
   line the air goes in. The nose carries a pointed arch, a lyre in a tube of metal;
   from its tip a spine runs over the hood, the roof and between the two halves of the
   open engine to the tail. The tail is long, low and hollow, and one lamp crosses it.

   It rides on a blade that lies flush until ninety and stands up against the brakes.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, flip, round, seam, pocket, phone } = K, flow = CBZ.carBody.mono;
  // tail -2.42, rear axle -1.32 (arch -1.72 .. -0.92), door -0.34 .. 0.98, front axle 1.42 (arch 1.02 .. 1.82), nose 2.42
  const xSill = flow([[-2.42, 0.846], [-2.15, 0.930], [-1.75, 1.000], [-1.32, 1.018], [-0.90, 1.000], [-0.55, 0.955], [0.0, 0.925], [0.55, 0.935], [1.00, 0.975], [1.42, 1.004], [1.82, 0.970], [2.10, 0.880], [2.30, 0.765], [2.42, 0.670]]);
  const xLow = flow([[-2.42, 0.846], [-2.15, 0.950], [-1.75, 1.014], [-1.32, 1.030], [-0.92, 1.012], [-0.60, 0.950], [-0.25, 0.892], [0.20, 0.886], [0.62, 0.922], [1.00, 0.978], [1.42, 1.010], [1.82, 0.976], [2.10, 0.884], [2.30, 0.768], [2.42, 0.670]]);
  const xHip = flow([[-2.42, 0.842], [-2.15, 0.952], [-1.75, 1.018], [-1.32, 1.032], [-0.92, 1.022], [-0.62, 0.990], [-0.25, 0.938], [0.20, 0.922], [0.62, 0.944], [1.00, 0.978], [1.42, 0.998], [1.82, 0.952], [2.10, 0.856], [2.30, 0.742], [2.42, 0.648]]);
  const xSho = flow([[-2.42, 0.790], [-2.15, 0.875], [-1.75, 0.930], [-1.32, 0.942], [-0.92, 0.925], [-0.60, 0.892], [0.0, 0.858], [0.60, 0.872], [1.00, 0.896], [1.42, 0.900], [1.82, 0.838], [2.10, 0.738], [2.30, 0.636], [2.42, 0.556]]);
  const yLow = flow([[-2.42, 0.42], [-1.32, 0.46], [-0.90, 0.42], [-0.30, 0.37], [0.60, 0.36], [1.42, 0.42], [2.00, 0.33], [2.42, 0.28]]);
  const yHip = flow([[-2.42, 0.66], [-1.32, 0.78], [-0.90, 0.74], [-0.40, 0.670], [0.20, 0.630], [0.80, 0.660], [1.42, 0.720], [2.00, 0.560], [2.42, 0.430]]);
  // how far the edge of glass, hood and deck lies inside the shoulder, and how much higher the shoulder stands
  const xIn = flow([[-2.42, 0.10], [-2.10, 0.20], [-1.60, 0.285], [-1.20, 0.270], [-0.80, 0.150], [-0.35, 0.055], [0.60, 0.050], [1.00, 0.075], [1.42, 0.120], [1.80, 0.122], [2.10, 0.112], [2.42, 0.090]]);
  const rise = flow([[-2.42, -0.020], [-2.10, 0.010], [-1.60, 0.040], [-1.20, 0.032], [-0.70, -0.018], [-0.20, -0.040], [0.60, -0.040], [1.00, -0.012], [1.42, 0.004], [1.80, -0.016], [2.10, -0.062], [2.42, -0.066]]);
  const vale = flow([[1.00, 0.00], [1.20, 0.016], [1.45, 0.040], [1.80, 0.026], [2.15, 0.006], [2.42, 0.000]]);
  const sweep = (x, z) => (z > 1.84 ? -0.27 * Math.pow(Math.abs(x) / 0.68, 2) * ease((z - 1.84) / 0.62) : z < -1.76 ? 0.24 * Math.pow(Math.abs(x) / 0.86, 2.4) * ease((-1.76 - z) / 0.70) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, flat = 1 - q.g; p[P.Lip][0] = xSill(z) - 0.050 * free - 0.012; p[P.R][0] = xSill(z) - 0.016 * free * (1 - ease((Math.abs(z) - 2.05) / 0.3)); p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    if (z > 1.80) p[P.R][1] = lerp(p[P.R][1], p[P.Lip][1] + 0.045, ease((z - 1.80) / 0.15) * free);
    const top = q.ye + rise(z); p[P.S][1] = top; p[P.F][1] = Math.max(yLow(z), p[P.R][1] + 0.02); p[P.M][1] = clamp(yHip(z), p[P.F][1] + 0.02, top - 0.03);
    if (q.a > 0) { const b = p[P.Lip][1], k = q.a, t = [0.014, 0.030, 0.048, 0.070]; p[P.R][1] = lerp(p[P.R][1], b + t[0], k); for (let i = 1; i < 4; i++) p[P.R + i][1] = Math.max(p[P.R + i][1], b + t[i]); }
    const g0 = xSho(z) - xIn(z), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0;
    const nar = q.g > 0 ? 1 - 0.20 * ease((0.05 - z) / 1.9) * q.g : 1; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k * nar; p[P.G0b][0] = g0 - 0.008;
    if (z > 1.0 && flat > 0) { const v = vale(z) * flat, X = [[0.84, 0.35], [0.62, 0.90], [0.34, 1.0], [0, 0.72]]; for (let i = 0; i < 4; i++) { const o = p[P.G1 + i]; o[0] = lerp(o[0], g0 * X[i][0], flat); o[1] = q.ye + (0.010 + (0.036 + 0.052 * ease((z - 1.75) / 0.6)) * (1 - X[i][0] * X[i][0])) * flat - v * X[i][1] + (o[1] - q.ye) * q.g; } p[P.G0b][0] = lerp(p[P.G0b][0], g0 - 0.030, flat); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.006 - v * 0.10, flat); }
  }
  const LAMP = { b0: 7, b1: 7, z0: 1.90, z1: 2.36 }, SLOT = { b0: 5, b1: 6, z0: -0.88, z1: -0.615 }, WELL = { b0: 11, b1: 12, z0: -1.80, z1: -1.02 };
  // the line: [z, point of the section]
  const LINE = [[0.955, 9.35], [0.72, 10.12], [0.36, 10.30], [0.0, 10.32], [-0.28, 10.18], [-0.45, 9.55], [-0.545, 8.35], [-0.585, 7.1], [-0.580, 6.0], [-0.525, 5.0], [-0.42, 4.25], [-0.26, 3.78], [0.0, 3.62], [0.5, 3.62], [0.985, 3.66]];

  const ARCH = [[0, 0.170], [0.090, 0.171], [0.132, 0.190], [0.150, 0.235], [0.163, 0.300], [0.174, 0.365], [0.176, 0.425], [0.160, 0.480], [0.124, 0.530], [0.074, 0.574], [0.030, 0.606], [0, 0.628]];
  const arch = (n) => { const L = A.line(ARCH, n); return L.concat(L.slice(1, -1).reverse().map((q) => [-q[0], q[1]])); };

  /* ---- THE NOSE. The arch in the middle, a cheek with one long mouth on each side, a lip under them. */
  function nose(B, S, sec, M, C) {
    const E = A.end(S, sec, 1, 0.075), n = phone ? 8 : 15, G = arch(n), th = (L) => L.map((q) => E.of(q[0], q[1]));
    const cheek = round([[0.236, 0.184], [0.590, 0.190], [0.640, 0.262], [0.622, 0.420], [0.560, 0.424], [0.440, 0.330], [0.272, 0.262]], [0.02, 0.04, 0.05, 0.028, 0.05, 0.10, 0.03], phone ? 2 : 3);
    A.panel(B, M.paint, E.ring, [th(G), th(cheek), th(flip(cheek))], (q) => E.at(q), [0, 0, 1], [0.095, 0.26]);
    // the arch: a lattice of polished wire far in, a tube round it, a second line inside, the blade up its middle
    const g = A.mouth(B, E, G, 0.16, C, { cell: 0.0205, wire: 0.0038, sunk: 0.050, rim: C.bright, w: 0.019, k: 8 }); void g;
    A.rod(B, C.bright, G.map((q) => { const e = E.on(q[0] * 0.90, lerp(0.38, q[1], 0.925)); return V(e[0], e[1], e[2] - 0.034); }), 0.0065, { closed: true, raw: true, k: 4, up: [0, 0, 1] });
    A.rod(B, C.bright, [0.172, 0.26, 0.36, 0.46, 0.56, 0.624].map((y) => E.on(0, y, -0.012 + 0.010 * ease((y - 0.45) / 0.17))), (t) => [0.007 + 0.009 * t, 0.026], { n: 12, k: 8, up: [0, 0, 1], square: 3 });
    for (const s of [1, -1]) {
      const L = cheek.map((q) => [s * q[0], q[1]]); A.mouth(B, E, L, 0.15, C, { cell: 0.0250, sunk: 0.055, rim: C.carbon, w: 0.012, k: 5 });
      // a wing of metal in the mouth, and under it the lip's own fin
      A.rod(B, C.bright, [[0.252, 0.212], [0.36, 0.236], [0.48, 0.274], [0.585, 0.340], [0.622, 0.400]].map((q) => E.on(s * q[0], q[1], -0.010)), (t) => [0.030 - 0.014 * t, 0.0065], { n: 10, k: 8, up: [0, 1, 0.15] });
      A.rod(B, C.carbon, [[0.40, 0.200], [0.50, 0.212], [0.606, 0.222]].map((q) => E.on(s * q[0], q[1], -0.022)), (t) => [0.046, 0.006], { n: 6, k: 6, up: [0, 1, 0.1], square: 4 });
    }
    A.lip(B, S, sec, C.carbon, C.bright, { mid: 0.100, side: 0.066, wide: 0.020 });
    // the badge: a crown of five points in enamel, on the tube at the tip of the arch
    { const o = E.on(0, 0.560, 0.012), n = [0, 0.42, 0.91]; B.lathe(C.bright, o, n, [[0.030, -0.012], [0.030, 0.004], [0.026, 0.006]], phone ? 12 : 26); B.disc(C.enamel, add(o, unit(n), 0.0045), n, 0.026, phone ? 12 : 20, 0.0015); if (!phone) { const u = unit([0, 0.91, -0.42]), at = (x, y) => add(add(add(o, unit(n), 0.0085), [1, 0, 0], x), u, y), L = [[-0.016, -0.010], [0.016, -0.010], [0.0185, 0.010], [0.0095, 0.000], [0.0052, 0.013], [0, 0.001], [-0.0052, 0.013], [-0.0095, 0.000], [-0.0185, 0.010]]; B.poly(C.bright, L, null, (q) => at(q[0], q[1]), n); } }
  }
  /* ---- A LAMP: a slit along the edge of the wing with five cut stones in it, each a step back from the
     last, and one line of light over them that is on by day. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.060, { wall: C.dark, floor: C.deep, lens: C.lens, rim: null }), { at, out, fo } = L, sk = A.skinAt(S, sec, s), n = phone ? 3 : 5;
    for (let i = 0; i < n; i++) { const u = lerp(-0.165, 0.165, i / (n - 1)), o = at(u, -0.012, -0.050), look = unit([s * 0.10, 0.12, 1]); B.lathe(C.bright, o, look, [[0.029, -0.016], [0.034, 0.010], [0.0300, 0.013]], phone ? 8 : 12); if (phone) B.disc(M.front, add(o, look, 0.004), look, 0.024, 8, 0.012); else B.gem(M.front, C.bright, add(o, look, 0.002), look, 0.0290, 0.021); }
    const Z = [2.33, 2.22, 2.10, 2.00, 1.92]; A.rod(B, M.front, Z.map((z) => add(sk.at(z, 7.86), out, -0.004)), 0.0085, { n: 14, k: 6, up: out }); A.rod(B, C.carbon, Z.map((z) => add(sk.at(z, 7.12), out, -0.006)), [0.018, 0.010], { n: 10, k: 5, up: out }); void fo;
  }
  /* ---- THE LINE, and the mouth in its bend */
  function side(B, S, sec, M, C, s) {
    A.rail(B, C.bright, S, sec, s, LINE, (t) => { const m = 1 - Math.abs(t - 0.50) * 1.35; return [0.014 + 0.012 * clamp(m, 0, 1), 0.008]; }, { n: 46, k: 5 });
    // behind the line the quarter window is no window: a pane of the dark varnish closes its corner
    { const E = A.skinAt(S, sec, s), Q = A.line(LINE, 90).filter((q) => q[1] > 9.3 && q[1] < 10.25 && q[0] < 0), zR = S.sideGlassR - 0.001, m = phone ? 3 : 6, R = []; for (let i = 0; i <= m; i++) { const t = lerp(9.46, 10.02, i / m), q = Q.reduce((x, y) => (Math.abs(y[1] - t) < Math.abs(x[1] - t) ? y : x)), z0 = clamp(q[0], zR + 0.001, S.doors[0].z0 - 0.005); R.push([0, 0.5, 1].map((k) => { const z = lerp(z0, zR, k); return add(E.at(z, t), E.out(z, t), 0.0055 * (1 - k) + 0.0005); })); }
      A.grid(B, C.second, R, false, (i, j, q) => [q[0] * 0.5, q[1] - 0.4, q[2]]); }
    const L = pocket(B, S, sec, s, SLOT, 0.150, { wall: C.dark, floor: C.deep }), sk = A.skinAt(S, sec, s), out = L.out; void L;
    comb(B, C.rib, [[SLOT.z0 + 0.006, 5.02], [SLOT.z1 - 0.004, 5.02], [SLOT.z1 - 0.004, 6.98], [SLOT.z0 + 0.006, 6.98]].map((q) => [q[0], q[1] * 0.22]), phone ? 0.05 : 0.0260, 0.0042, (q) => add(sk.at(q[0], q[1] / 0.22), out, -0.050), 0, out);
    for (const t of [5.55, 6.35]) A.rod(B, C.bright, [0, 0.33, 0.66, 1].map((k) => add(sk.at(lerp(SLOT.z1, SLOT.z0, k), t + 0.08 * k), out, -0.014 - 0.012 * k)), [0.030, 0.0065], { n: 8, k: 6, up: [0, 1, 0] });
    // the lip the air leaves the skin at
    A.rail(B, C.dark, S, sec, s, [[SLOT.z0, 5.0], [SLOT.z0 - 0.004, 6.0], [SLOT.z0, 7.0]], [0.012, 0.006], { n: 10, k: 5 });
    // the skirt: carbon, a hand's breadth out behind the door, a fin at the wheel
    { const Z = [0.99, 0.60, 0.20, -0.20, -0.55, -0.87], y = S.yB + 0.012, R = Z.map((z, i) => { const x = sec(z).pts[P.Lip][0], o = 0.040 + 0.030 * ease(i / 5); return [V(s * (x - 0.06), y, z), V(s * (x + o), y, z), V(s * (x + o + 0.004), y + 0.012, z), V(s * (x + o - 0.010), y + 0.024, z), V(s * (x - 0.010), y + 0.040, z)]; }); B.skin(C.carbon, R, (q) => [s * 0.6, q[1] > y + 0.006 ? 1 : -1, 0]); }
    // the mirror: a drop of paint on a leaf of metal
    { const z = 0.80, p = sec(z).pts, x = p[P.G0][0], y = p[P.G0][1], a = V(s * (x - 0.004), y + 0.004, z + 0.03), b = V(s * (x + 0.075), y + 0.055, z + 0.02), o = V(s * (x + 0.165), y + 0.100, z); A.rod(B, C.bright, [a, add(mixV(a, b, 0.5), [0, 0.008, 0]), b, add(b, [s * 0.03, 0.018, 0])], (t) => [0.052 - 0.022 * t, 0.010], { n: 8, k: 8 }); const R = [[0.105, 0.05], [0.095, 0.38], [0.066, 0.72], [0.022, 0.95], [-0.025, 1], [-0.052, 0.95]].map(([d, k]) => { const Q = [], n = phone ? 8 : 14; for (let j = 0; j < n; j++) { const t = j / n * 6.2832, c = Math.cos(t), e = Math.sin(t); Q.push(V(o[0] + s * Math.sign(c) * Math.pow(Math.abs(c), 0.8) * 0.098 * k, o[1] + Math.sign(e) * Math.pow(Math.abs(e), 0.8) * 0.050 * k, o[2] + d - s * c * 0.018)); } return Q; }); A.grid(B, M.paint, R, true, (i) => V(o[0], o[1], o[2])); const g = R[5], c = V(o[0], o[1], o[2] - 0.048); for (let j = 0; j < g.length; j++) { B.tri(C.mirror, c, add(mixV(c, g[j], 0.93), [0, 0, 0.002]), add(mixV(c, g[(j + 1) % g.length], 0.93), [0, 0, 0.002]), [0, 0, -1]); } A.rod(B, C.bright, g.map((q) => add(q, [0, 0, -0.001])), 0.006, { closed: true, raw: true, k: 5 }); }
  }
  /* ---- THE SPINE, from the tip of the arch to the tail: a ridge of the car's own dark varnish with a thread of
     metal on it; low on the hood, as high as a finger over the roof, a fin between the engine's halves. */
  function spine(B, S, sec, M, C) {
    const y = (z) => sec(z).pts[P.RC][1], ridge = (Z, h, w, mat) => { const n = phone ? 5 : 9; B.skin(mat, Z.map((z) => { const R = []; for (let j = 0; j <= n; j++) { const a = Math.PI * j / n, c = Math.cos(a); R.push(V(Math.sign(c) * Math.pow(Math.abs(c), 0.8) * w(z), y(z) - 0.003 + Math.pow(Math.sin(a), 0.7) * h(z), z)); } return R; }), (q) => [q[0] * 60, 1, 0]); };
    const zs = (a, b, n) => { const L = []; n = phone ? Math.ceil(n / 2) : n; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; };
    const hood = zs(2.415, 1.055, 16), h1 = (z) => 0.012 + 0.006 * ease((2.4 - z) / 0.8); ridge(hood, h1, (z) => 0.011 + 0.007 * ease((2.4 - z) / 1.2), M.paint); A.rod(B, C.bright, hood.map((z) => V(0, y(z) + h1(z) - 0.0035, z)), [0.006, 0.005], { raw: true, k: 6 });
    const roof = zs(0.185, -2.10, 26), h2 = (z) => 0.007 + 0.017 * ease((0.18 - z) / 0.5) + 0.046 * ease((-0.55 - z) / 0.75) * (1 - ease((-1.50 - z) / 0.62)) - 0.018 * ease((-1.70 - z) / 0.42), w2 = (z) => (0.010 + 0.012 * ease((0.18 - z) / 0.6)) * (1 - 0.6 * ease((-1.6 - z) / 0.5)); ridge(roof, h2, w2, C.second); A.rod(B, C.bright, roof.map((z) => V(0, y(z) + h2(z) - 0.0035, z)), [0.007, 0.006], { raw: true, k: 6 });
  }
  /* ---- THE ENGINE, in the open: two long windows either side of the spine, bridged by five blades */
  function deck(B, S, sec, M, C) {
    const q = (z, t, s, h) => { const p = sec(z).pts, i = Math.min(P.RC - 1, Math.floor(t)), a = p[i], b = p[i + 1], k = t - i; return V(s * lerp(a[0], b[0], k), lerp(a[1], b[1], k) + (h || 0), z); }, up = [0, 1, 0], Z = [WELL.z1, -1.2, -1.4, -1.6, WELL.z0];
    for (const s of [1, -1]) {
      A.rod(B, C.carbon, Z.map((z) => q(z, 11, s, 0.002)).concat([q(WELL.z0, 11.5, s, 0.002), q(WELL.z0, 12, s, 0.002), q(WELL.z0, 12.7, s, 0.004)]), [0.026, 0.012], { n: 24, k: 6, square: 3 }); A.rod(B, C.carbon, [11, 11.6, 12.2, 12.8].map((t) => q(WELL.z1, t, s, 0.002)), [0.026, 0.012], { n: 6, k: 6, square: 3 });
      A.rod(B, C.bright, Z.map((z) => q(z - (z === WELL.z0 ? 0 : 0.01), 11.10, s, 0.007)), 0.0055, { n: 14, k: 6 });
      for (let i = 0; i < 5; i++) { const z = -1.14 - i * 0.145; A.rod(B, C.carbon, [0.02, 0.6, 1.2, 1.86].map((k) => add(q(z - 0.035 * k, 11 + k, s, 0.004 + 0.010 * Math.sin(k * 1.6)), [0, 0, 0])), [0.030, 0.0065], { n: 6, k: 6, up: [0, 1, -0.75], square: 3 }); }
      // the roof goes on over the seats to the engine: the scoops leave no room for a window there. Black on its inside
      { const n = phone ? 4 : 9, R = (phone ? [0, 0.5, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1]).map((t) => { const z = lerp(S.zRoofR, S.backGlassR, t), p = sec(z).pts, L = [P.G1, P.R1, P.R2, P.RC].map((i) => [p[i][0], p[i][1]]), r = []; for (let j = 0; j <= n; j++) { const k = Math.min(2, Math.floor(j / n * 3)), u = j / n * 3 - k; r.push(V(s * lerp(L[k][0], L[k + 1][0], u), lerp(L[k][1], L[k + 1][1], u), z)); } return r; }); A.grid(B, C.second, R, false, (i, j, e) => [e[0] * 0.7, e[1] - 0.4, e[2]]); A.grid(B, C.dark, R.map((r) => r.map((e) => V(e[0], e[1] - 0.012, e[2]))), false, (i, j, e) => [e[0], e[1] + 0.4, e[2]]); }
      // the ears: two scoops behind the seats, each breathing for eight
      const R = [[-0.555, 0.020], [-0.585, 0.062], [-0.68, 0.066], [-0.83, 0.050], [-0.985, 0.006]].map(([z, h]) => { const L = [], m = phone ? 5 : 9; for (let j = 0; j <= m; j++) { const t = j / m, w = 12.62 - 1.30 * t, e = Math.pow(Math.sin(Math.PI * lerp(0.03, 0.97, t)), 0.55); L.push(q(z, w, s, -0.002 + h * e)); } return L; }); B.skin(C.second, R.slice(1), (e) => [e[0] * 0.5, 1, 0]); for (let j = 0; j + 1 < R[1].length; j++) { const a = R[1][j], b = R[1][j + 1], c = q(-0.62, 12.62 - 1.30 * j / (R[1].length - 1), s, -0.004), d = q(-0.62, 12.62 - 1.30 * (j + 1) / (R[1].length - 1), s, -0.004); B.quad(C.deep, a, b, d, c, [0, 0, 1]); } A.rod(B, C.bright, R[1], 0.006, { raw: true, k: 5 });
    }
    void M; void up;
  }
  function well(B, S, sec, C) {
    const y0 = 0.40, T = [WELL.z1, -1.4, WELL.z0].map((z) => { const p = sec(z).pts; return [p[P.R1][0], p[P.R1][1] - 0.012, z]; }), up = T.map((q) => V(q[0], q[1], q[2])).concat(T.slice().reverse().map((q) => V(-q[0], q[1], q[2]))), lo = up.map((q) => V(q[0], y0, clamp(q[2], WELL.z0 + 0.02, WELL.z1 - 0.02)));
    B.wall(C.deep, up, lo, V(0, 0.7, -1.4)); B.quad(C.deep, V(-0.50, y0, WELL.z0), V(0.50, y0, WELL.z0), V(0.50, y0, WELL.z1), V(-0.50, y0, WELL.z1), [0, 1, 0]);
    if (!phone) for (const s of [1, -1]) A.rod(B, C.bright, [V(s * 0.36, sec(-1.05).pts[P.R1][1] - 0.075, -1.035), V(s * 0.20, sec(-1.40).pts[P.R1][1] - 0.045, -1.42), V(s * 0.05, sec(-1.78).pts[P.R1][1] - 0.040, -1.785)], 0.020, { n: 10, k: 8 });
  }
  /* ---- THE TAIL: a hollow as wide as the car. The skin stops in an edge; one lamp crosses the dark a hand under
     it and turns down at the ends; the maker's name stands in the middle, the pipes under it. */
  const SIGN = { V: [[[0, 1], [0.5, 0], [1, 1]]], I: [[[0.5, 0], [0.5, 1]]], T: [[[0, 1], [1, 1]], [[0.5, 0], [0.5, 1]]], E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.5], [0.8, 0.5]]], S: [[[1, 0.92], [0.7, 1], [0.2, 1], [0, 0.8], [0.15, 0.57], [0.85, 0.43], [1, 0.2], [0.8, 0], [0.3, 0], [0, 0.08]]] };
  function tail(B, S, sec, M, C) {
    const E = A.end(S, sec, -1, 0.030), back = [0, 0, -1], p = sec(-2.42).pts, yt = p[P.G0][1], w = E.xe, W = w - 0.055, n = phone ? 2 : 4;
    const H = round([[W - 0.050, 0.330], [W + 0.004, 0.420], [W - 0.010, 0.660], [W - 0.070, yt - 0.062], [0, yt - 0.040], [-(W - 0.070), yt - 0.062], [-(W - 0.010), 0.660], [-(W + 0.004), 0.420], [-(W - 0.050), 0.330], [0, 0.318]], [0.05, 0.07, 0.10, 0.06, 0.3, 0.06, 0.10, 0.07, 0.05, 0.1], n);
    A.panel(B, C.second, E.ring, [H.map((q) => E.of(q[0], q[1]))], (q) => E.at(q), back, [0.10, 0.30]);
    // the hollow: carbon walls, a floor bent like a saddle, slats across it
    const edge = H.map((q) => E.on(q[0], q[1])), deep = (x, y) => -2.42 + sweep(x, -2.42) + 0.150 - 0.045 * Math.pow(Math.abs(x) / W, 2), low = H.map((q) => { const x = q[0] * 0.965, y = lerp(0.55, q[1], 0.93); return V(x, y, deep(x, y)); }); B.wall(C.carbon, edge, low, V(0, 0.55, -2.38)); A.panel(B, C.deep, H.map((q) => [q[0] * 0.965, lerp(0.55, q[1], 0.93)]), null, (q) => V(q[0], q[1], deep(q[0], q[1])), back, [0.2, 0.3]); A.rod(B, C.bright, edge, 0.0065, { closed: true, raw: true, k: 5 });
    const X = (k, m) => lerp(-1, 1, k / m), xs = phone ? 8 : 20, bend = (x, y, d) => V(x, y, -2.42 + sweep(x, -2.42) + d); for (let i = 0; i < (phone ? 3 : 6); i++) { const y = phone ? 0.44 + i * 0.075 : 0.395 + i * 0.046, hw = W - 0.055, L = []; for (let k = 0; k <= xs; k++) { const x = X(k, xs) * hw; if (Math.abs(x) < 0.235 && y < 0.62) { if (L.length > 1) { A.rod(B, C.rib, L.splice(0), [0.055, 0.007], { raw: true, k: 4, up: [0, 1, 0.2], caps: false }); } L.length = 0; continue; } L.push(bend(x, y, 0.085)); } if (L.length > 1) A.rod(B, C.rib, L, [0.055, 0.007], { raw: true, k: 4, up: [0, 1, 0.2], caps: false }); }
    // the lamp
    { const y = yt - 0.108, e = W - 0.070, L = []; for (const s of [-1, 1]) { const Q = [bend(s * (e + 0.030), y - 0.150, 0.020), bend(s * (e + 0.040), y - 0.080, 0.014), bend(s * (e + 0.026), y - 0.022, 0.012), bend(s * (e - 0.030), y, 0.012)]; if (s < 0) L.push(...Q); else Q.reverse().forEach((q) => L.push(q)); if (s < 0) for (let k = 1; k < 9; k++) L.push(bend(lerp(-(e - 0.03), e - 0.03, k / 9), y + 0.012 * Math.sin(Math.PI * k / 9), 0.012)); }
      A.rod(B, C.dark, L.map((q) => add(q, [0, 0, 0.020])), [0.040, 0.026], { n: 26, k: 4, up: back, caps: false }); A.rod(B, M.tail, L, 0.0165, { n: 34, k: 6, up: back }); if (!phone) for (const d of [-0.022, 0.022]) A.rod(B, C.bright, L.map((q) => add(q, [0, d, 0.006])), 0.004, { n: 24, k: 4, up: back }); }
    if (!phone) { const word = "VITESSE", h = 0.026, a = 0.019, gap = 0.036, w0 = (word.length - 1) * gap + a; let x = w0 / 2; for (const ch of word) { for (const Lk of SIGN[ch]) A.rod(B, C.bright, Lk.map((q) => bend(x - q[0] * a, 0.641 + q[1] * h, 0.040)), [0.0052, 0.006], { raw: true, k: 4, square: 6, up: back }); x -= gap; } }
    // the pipes: four in a frame of steel
    { const y = 0.338, f = round([[-0.205, y - 0.047], [0.205, y - 0.047], [0.222, y + 0.047], [-0.222, y + 0.047]], 0.042, phone ? 2 : 5), at = (d, k) => f.map((q) => V(q[0] * k, y + (q[1] - y) * k, -2.42 + d)); B.wall(C.steel, at(-0.020, 0.965), at(0.10, 0.93), V(0, y, -2.36)); A.rod(B, C.bright, at(-0.018, 1), 0.016, { closed: true, raw: true, k: 8 }); B.poly(C.deep, f.map((q) => [q[0] * 0.93, y + (q[1] - y) * 0.93]), null, (q) => V(q[0], q[1], -2.33), back); for (const x of [-0.150, -0.050, 0.050, 0.150]) { const o = V(x, y, -2.42), m = phone ? 8 : 14; B.lathe(C.heat, o, back, [[0.036, -0.08], [0.037, 0.000], [0.0335, 0.004]], m); B.lathe(C.steel, o, back, [[0.0335, 0.004], [0.032, -0.07]], m, true); } }
    // the floor comes up under it: a tray and nine fins
    { const xs = [-0.86, -0.6, -0.3, 0, 0.3, 0.6, 0.86], F = [[-1.78, 0.118], [-2.00, 0.132], [-2.25, 0.168], [-2.46, 0.205]].map(([z, y]) => xs.map((x) => V(x * (z < -2.3 ? 0.93 : 1), y, z + 0.10 * Math.pow(Math.abs(x) / 0.86, 2.2) * (z < -2.1 ? 1 : 0)))); B.skin(C.carbon, F, () => [0, -1, -0.6]); const e = F[3]; A.rod(B, C.carbon, e, [0.020, 0.016], { n: 14, k: 6, square: 3 }); for (const x of phone ? [-0.5, 0, 0.5] : [-0.74, -0.58, -0.42, -0.24, 0, 0.24, 0.42, 0.58, 0.74]) { const zb = -2.47 + 0.10 * Math.pow(Math.abs(x) / 0.86, 2.2), a = [V(x * 0.96, 0.128, -1.95), V(x, 0.205, zb), V(x, 0.120, zb + 0.020), V(x * 0.97, 0.092, -2.05)]; B.quad(C.carbon, a[0], a[1], a[2], a[3], [1, 0, 0]); B.quad(C.carbon, a[0], a[1], a[2], a[3], [-1, 0, 0]); A.rod(B, C.carbon, [a[1], a[2], a[3]], 0.007, { raw: true, k: 4 }); }
      B.bar(M.tail, V(-0.045, 0.252, -2.462), V(0.045, 0.252, -2.462), 0.020, 0.010, back); }
  }
  /* ---- THE BLADE, asleep on the deck. Its group stands where it turns. */
  const HINGE = [0, 0, -2.13];
  function blade(S, sec, C) {
    const B = new Bench(), n = phone ? 6 : 14, L = [], y = (x, z) => { const p = sec(z).pts; for (let i = P.RC; i > P.G0; i--) if (Math.abs(x) <= p[i - 1][0]) return lerp(p[i][1], p[i - 1][1], (Math.abs(x) - p[i][0]) / Math.max(1e-6, p[i - 1][0] - p[i][0])); return p[P.G0][1]; }; HINGE[1] = y(0, -2.13);
    for (let i = 0; i <= n; i++) { const x = lerp(-0.70, 0.70, i / n), e = Math.pow(Math.abs(x) / 0.70, 3), z = -2.115 - 0.02 * e, y0 = y(x, z) + 0.016, y1 = y(x, -2.39) + 0.020, c = 0.285 - 0.05 * e + sweep(x, -2.42) * -0.6; L.push({ o: V(x, y0, z), c: c, t: 0.024, a: Math.atan2(y1 - y0, 0.275) * 1.0 }); }
    A.foil(B, C.second, C.carbon, L, 7); A.rod(B, C.bright, L.map((q) => add(q.o, [0, q.c * Math.sin(q.a) + 0.001, -q.c * Math.cos(q.a)])), 0.005, { raw: true, k: 5 });
    for (const s of [1, -1]) { const a = V(s * 0.36, y(0.36, -2.2) - 0.17, -2.19), b = V(s * 0.36, y(0.36, -2.24) + 0.018, -2.235); A.rod(B, C.bright, [a, b], [0.050, 0.016], { n: 1, k: 8, up: [1, 0, 0] }); }
    const g = new THREE.Group(); g.name = "couronne_blade"; g.position.set(HINGE[0], HINGE[1], HINGE[2]); B.hang(g, null, HINGE); return g;
  }
  function seams(B, S, sec, M, C) {
    for (const s of [1, -1]) { seam(B, S, sec, M, C, s, [[1.835, P.R + 0.3], [1.845, P.F], [1.86, P.M], [1.885, P.S]]); seam(B, S, sec, { paint: C.second }, C, s, [[-1.76, P.R + 0.3], [-1.80, P.F], [-1.88, P.M], [-1.98, P.S], [-2.02, P.G0]]); seam(B, S, sec, { paint: C.second }, C, s, [[-1.05, P.S + 0.30], [-1.05, P.S + 0.62], [-1.22, P.S + 0.62], [-1.22, P.S + 0.30], [-1.05, P.S + 0.30]]); }
  }

  /* ---- THE ROOM. Hide the colour of cognac, sewn in diamonds; metal one can see the wheel of the
     polisher in. The spine goes on inside: over the dash, down between the seats. */
  function cockpit(B, I, C) {
    const W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.09, me = [0, 0, -1], up = [0, 1, 0], D = I.cluster.dials, xs = phone ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1];
    const face = (x, y, d) => V(x * hw, y, fz + d - 0.040 * (1 - x * x));
    B.skin(C.cognac, [[yd + 0.004, 0.100], [yd + 0.010, 0.020], [yd - 0.012, -0.030], [yd - 0.050, -0.036]].map(([y, d]) => xs.map((x) => face(x, y, d))), () => [0, 1, -0.6]);
    B.skin(C.brown, [[yd - 0.050, -0.036], [yd - 0.095, -0.044], [yd - 0.140, -0.022], [yd - 0.175, 0.045]].map(([y, d]) => xs.map((x) => face(x, y, d))), () => [0, -0.3, -1]);
    for (const [y, d, w] of [[yd - 0.050, -0.040, 0.010], [yd - 0.140, -0.026, 0.006]]) A.rod(B, C.polish, xs.map((x) => face(x, y, d)), w, { raw: true, k: 6 });
    // a stitch along the brow
    if (!phone) for (let i = 0; i < 46; i++) { const x = lerp(-0.97, 0.97, i / 45); if (Math.abs(x) < 0.05) continue; B.ribbon(C.thread, face(x - 0.007, yd + 0.0085, 0.010), face(x + 0.007, yd + 0.0085, 0.010), 0.002, up); }
    for (const d of D) { B.lathe(C.polish, V(d.x, d.y, d.z - 0.003), me, [[d.r * 1.18, 0], [d.r * 1.15, 0.022], [d.r * 1.03, 0.014]], phone ? 14 : 30); }
    { const cx = (D[0].x + D[1].x) / 2, y = D[0].y, z = D[0].z, a = [], b = [], n = phone ? 8 : 16; for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, x = Math.cos(t), h = Math.pow(Math.sin(t), 0.7); a.push(V(cx + x * 0.180, y + 0.010 + h * 0.060, z - 0.004)); b.push(V(cx + x * 0.196, y + 0.014 + h * 0.069, z - 0.080)); } B.skin(C.cognac, [a, b], (q) => sub(q, V(cx, y, q[2]))); B.skin(C.brown, [a, b].map((L) => L.map((q) => V(lerp(cx, q[0], 0.985), q[1] - 0.003, q[2]))), (q) => sub(V(cx, y, q[2]), q)); A.rod(B, C.polish, b, 0.006, { raw: true, k: 5 }); }
    // round vents of turned metal, one for each knee and two for the middle
    for (const x of [0.93, -0.93, -0.62]) { const c = face(x, yd - 0.096, -0.050); B.lathe(C.polish, c, me, [[0.036, -0.02], [0.037, 0.010], [0.029, 0.013], [0.028, 0.002]], phone ? 12 : 24); B.disc(C.deep, add(c, me, 0.002), me, 0.029, 14); for (let i = 0; i < 4; i++) B.bar(C.polish, add(c, [-0.026 + 0.006 * Math.abs(i - 1.5), -0.018 + i * 0.012, -0.008]), add(c, [0.026 - 0.006 * Math.abs(i - 1.5), -0.018 + i * 0.012, -0.008]), 0.0025, 0.007, me); }
    /* the spine: a blade of polished metal out of the dash, in one bend to the tunnel, up again between the seats.
       On it five small dials one under the other, and the lever */
    const R = [[fz + 0.06, yd + 0.018], [fz - 0.045, yd + 0.006], [fz - 0.090, yd - 0.075], [fz - 0.125, yd - 0.190], [fz - 0.230, yd - 0.290], [fz - 0.42, yd - 0.340], [fz - 0.62, yd - 0.350], [fz - 0.80, yd - 0.300], [fz - 0.90, yd - 0.150]], curve = A.line(R, phone ? 14 : 34), nrm = (i) => { const a = curve[Math.max(0, i - 1)], b = curve[Math.min(curve.length - 1, i + 1)], d = unit([0, b[1] - a[1], b[0] - a[0]]); return [0, -d[2], d[1]]; };
    const at = (t, x, h) => { const f = t * (curve.length - 1), i = Math.min(curve.length - 2, Math.floor(f)), k = f - i, n = nrm(Math.round(f)); return add(V(x, lerp(curve[i][1], curve[i + 1][1], k), lerp(curve[i][0], curve[i + 1][0], k)), n, h); }, half = (t) => 0.034 + 0.022 * ease((t - 0.25) / 0.25) - 0.020 * ease((t - 0.72) / 0.25);
    const N = phone ? 14 : 34, rows = []; for (let i = 0; i <= N; i++) { const t = i / N, w = half(t); rows.push([[-w - 0.004, -0.030], [-w, -0.003], [-w * 0.8, 0], [w * 0.8, 0], [w, -0.003], [w + 0.004, -0.030]].map(([x, h]) => at(t, x, h))); } B.skin(C.polish, rows, (q) => { let b = 0, m = 9; for (let i = 0; i <= N; i++) { const c = at(i / N, 0, 0), e = Math.hypot(c[1] - q[1], c[2] - q[2]); if (e < m) { m = e; b = i; } } return add(nrm(b), [q[0] * 6, 0, 0]); });
    { const T = [], S0 = []; for (let i = 0; i <= N; i++) { const t = i / N; if (t < 0.40) continue; const w = half(t) + 0.004; T.push([at(t, -w, -0.004), at(t, -w - 0.030, -0.018), at(t, -w - 0.034, -0.12)]); S0.push([at(t, w, -0.004), at(t, w + 0.030, -0.018), at(t, w + 0.034, -0.12)]); } B.skin(C.cognac, T, () => [-1, 0.6, 0]); B.skin(C.cognac, S0, () => [1, 0.6, 0]); }
    const slot = [0.215, 0.268, 0.321, 0.374]; for (const t of slot) { const c = at(t, 0, 0.001), n = nrm(Math.round(t * N)); B.lathe(C.polish, c, n, [[0.0245, -0.004], [0.025, 0.007], [0.0205, 0.009]], phone ? 10 : 22); B.disc(C.dial, add(c, n, 0.0045), n, 0.0205, phone ? 10 : 22); const u = unit(sub(at(t - 0.02, 0, 0), at(t + 0.02, 0, 0))); if (!phone) for (let i = 0; i < 9; i++) { const a = -2.2 + i * 0.55, d = add([Math.sin(a), 0, 0], u, Math.cos(a)); B.ribbon(C.ivory, add(add(c, n, 0.0055), d, 0.0145), add(add(c, n, 0.0055), d, 0.0185), 0.0014, n); } { const a = -1.2 + slot.indexOf(t) * 0.7, d = add([Math.sin(a), 0, 0], u, Math.cos(a)); B.ribbon(C.needle, add(add(c, n, 0.0062), d, -0.004), add(add(c, n, 0.0062), d, 0.0160), 0.0018, n); } }
    { const o = at(0.56, 0, 0), n = nrm(Math.round(0.56 * N)); B.lathe(C.polish, o, n, [[0.030, 0], [0.028, 0.008], [0.012, 0.012], [0.009, 0.050], [0.0155, 0.062], [0.0185, 0.078], [0.0150, 0.093], [0, 0.098]], phone ? 10 : 22); const p = at(0.66, 0, 0.001); B.lathe(C.polish, p, nrm(Math.round(0.66 * N)), [[0.022, 0], [0.022, 0.008], [0.017, 0.010]], 16); B.disc(C.enamel, add(p, nrm(Math.round(0.66 * N)), 0.008), nrm(Math.round(0.66 * N)), 0.0172, 16, 0.002); }
    // the chairs: diamonds in the middle of each, a stitched edge, a thread of metal round the shoulders
    for (const q of I.seatLayout.seats) {
      const T = 0.2, a = (y, d, u) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)), nb = [0, Math.sin(T), Math.cos(T)], c = 0.052, nu = 5, nv = phone ? 4 : 8;
      A.quilt(B, C.cognac, C.thread, (u, v) => a(0.105 + v * c, 0.070 + 0.010 * Math.pow((u - nu / 2) / (nu / 2), 2), (u - nu / 2) * c), nb, nu, nv, 0.011); A.quilt(B, C.cognac, C.thread, (u, v) => V(q.x + (u - nu / 2) * c, q.cushionY + 0.026 + 0.008 * Math.pow((u - nu / 2) / (nu / 2), 2), q.z - 0.125 + v * c), up, nu, 6, 0.011);
      const s = q.side || Math.sign(q.x), dx = s * (hw + 0.012), nd = [-s, 0, 0]; if (!phone) A.quilt(B, C.cognac, C.thread, (u, v) => V(dx, I.beltY - 0.265 + v * 0.052, q.z - 0.02 + u * 0.052), nd, 9, 2, 0.008);
    }
    void W;
  }

  /* ---- SIXTEEN CYLINDERS IN A W: two narrow blocks at ninety degrees, a trunk of polished metal over each,
     a turbine at every corner. Its own metres: +z to the seats, the gearbox toward the tail. */
  const MOTOR = { kind: "mid16w", draw: function (k, st) {
    const ALU = st > 1 ? 0x4f5256 : 0x85898e, CAST = st > 1 ? 0x35373a : 0x54585c, DARK = 0x1a1c1f, HOT = st ? 0x5a4334 : 0x8a6a46, few = phone;
    k.box("M", CAST, -0.20, 0.20, 0.02, 0.24, -0.36, 0.36, 0.03); k.box("M", CAST, -0.13, 0.13, 0.05, 0.25, -0.66, -0.36, 0.04); for (let i = 0; i < 4; i++) k.relief("M", ALU, -0.135, 0.135, 0.09 + i * 0.04, 0.098 + i * 0.04, -0.64, -0.38);
    for (const s of [1, -1]) {
      k.push(s * 0.19, 0.20, 0, 0, 1, -s * 0.72); k.box("M", CAST, -0.11, 0.11, 0, 0.17, -0.355, 0.355, 0.012); k.box("M", ALU, -0.095, 0.095, 0.17, 0.215, -0.345, 0.345, 0.022); for (let i = 0; i < (few ? 4 : 8); i++) { const z = (i - (few ? 1.5 : 3.5)) * (few ? 0.165 : 0.083); k.cyl("D", 0xa3241c, [0, 0.215, z], [0, 0.240, z], 0.016, 0.013, 8, 2); } k.pop();
      // the trunk, and eight arms from it
      k.cyl("M", ALU, [s * 0.125, 0.455, -0.33], [s * 0.125, 0.455, 0.33], 0.062, 0.062, 16, 3); k.cyl("M", 0xa3a8ad, [s * 0.125, 0.455, 0.33], [s * 0.125, 0.455, 0.385], 0.062, 0.034, 16, 2); k.cyl("M", 0xa3a8ad, [s * 0.125, 0.455, -0.33], [s * 0.125, 0.455, -0.385], 0.062, 0.034, 16, 2);
      for (let i = 0; i < (few ? 4 : 8); i++) { const z = (i - (few ? 1.5 : 3.5)) * (few ? 0.165 : 0.083); k.tube("M", ALU, [[s * 0.150, 0.440, z], [s * 0.205, 0.425, z], [s * 0.232, 0.375, z]], 0.020, few ? 5 : 8, few ? 1 : 3); if (!few) k.cyl("M", 0xb4b9be, [s * 0.125, 0.455, z - 0.030], [s * 0.125, 0.455, z - 0.022], 0.0655, 0.0655, 16, 3); }
      // two turbines a side, blue and gold with the heat; the cold side feeds the trunk
      for (const e of [1, -1]) { const z = e * 0.245, x = s * 0.395; k.cyl("M", HOT, [x, 0.17, z - 0.035], [x, 0.17, z + 0.025], 0.070, 0.066, 14, 3); k.cyl("M", 0x55608a, [x, 0.17, z + 0.025], [x, 0.17, z + 0.045], 0.040, 0.040, 10, 0); k.cyl("M", ALU, [x, 0.17, z + 0.045], [x, 0.17, z + 0.095], 0.062, 0.070, 14, 3); k.cyl("D", DARK, [x, 0.17, z + 0.095], [x, 0.17, z + 0.115], 0.036, 0.040, 12, 2);
        k.tube("M", 0xa3a8ad, [[x, 0.235, z + 0.070], [x + s * 0.005, 0.33, z + 0.075], [s * 0.33, 0.435, z + e * 0.045], [s * 0.20, 0.470, e * 0.395], [s * 0.125, 0.455, e * 0.390]], 0.026, few ? 6 : 10, few ? 2 : 5); k.tube("M", HOT, [[x - s * 0.03, 0.125, z], [x - s * 0.09, 0.10, z - 0.02], [s * 0.26, 0.15, z]], 0.026, few ? 5 : 8, few ? 1 : 3); k.cyl("D", 0x232629, [s * 0.315, 0.448, z + e * 0.055], [s * 0.300, 0.452, z + e * 0.075], 0.031, 0.031, 10, 0); }
      if (!few) { k.tube("D", 0x111214, [[s * 0.06, 0.38, 0.35], [s * 0.05, 0.42, 0.10], [s * 0.05, 0.42, -0.10], [s * 0.06, 0.38, -0.36]], 0.009, 6, 4); k.tube("D", 0x2b2f34, [[s * 0.30, 0.10, 0.42], [s * 0.36, 0.22, 0.40], [s * 0.34, 0.34, 0.36], [s * 0.24, 0.36, 0.34]], 0.013, 7, 4); }
    }
    // the bridge between the trunks: sixteen in raised strokes
    k.box("M", DARK, -0.045, 0.045, 0.400, 0.452, -0.33, 0.33, 0.012); for (const x of [-0.030, 0.030]) k.relief("M", 0xa3a8ad, x - 0.003, x + 0.003, 0.452, 0.457, -0.31, 0.31); if (!few) { k.relief("M", 0xa3a8ad, -0.020, -0.012, 0.452, 0.458, 0.02, 0.08); k.box("M", 0xa3a8ad, -0.004, 0.022, 0.452, 0.458, 0.02, 0.028); k.box("M", 0xa3a8ad, -0.004, 0.022, 0.452, 0.458, 0.046, 0.054); k.box("M", 0xa3a8ad, -0.004, 0.022, 0.452, 0.458, 0.072, 0.080); k.box("M", 0xa3a8ad, -0.004, 0.004, 0.452, 0.458, 0.02, 0.08); k.box("M", 0xa3a8ad, 0.014, 0.022, 0.452, 0.458, 0.02, 0.054); }
    k.belt([[0, 0.12, 0.060], [0.13, 0.22, 0.036], [-0.13, 0.22, 0.036]], 0.365, 0.02); k.pulley(0, 0.12, 0.362, 0.055); k.pulley(0.13, 0.22, 0.362, 0.032); k.pulley(-0.13, 0.22, 0.362, 0.032);
  } };

  /* ---- THE RIM: ten blades, each split like a tuning fork; faces turned bright, the pockets dark. */
  const WHEEL = { name: "couronne", fine: true, face: 0.80, lugs: 0, metal: "alloy", drilled: true, barrel: 0x2c3036, hub: 0.17, rise: -0.34, draw: function (k) {
    const { acc, spoke, lathe, pt, rgb, CH, COL, rr, rHub, yH, yF } = k, n = k.phone ? 24 : 40, T = 6.28319, face = rgb(0xd4d8dc), dark = rgb(0x2a2d31), side = rgb(0x4a4e53);
    lathe(acc, [pt(k.barrel, yF - 0.022, dark, CH.satin), pt(rr * 0.965, yF - 0.006, dark, CH.satin), pt(rr * 0.970, yF + 0.006, face, CH.face, true), pt(rr * 1.0, yF + 0.007, face, CH.face), pt(rr * 1.012, yF - 0.002, face, CH.face)], n);
    for (let i = 0; i < 10; i++) { const a = i / 10 * T; spoke(acc, { a0: a, a1: a, r0: rHub * 0.8, r1: rr * 0.52, w0: 0.040, w1: 0.026, yf0: yH - 0.006, yf1: yF - 0.004, t: 0.030, sideCol: side, sideCh: CH.satin }, face, CH.face); for (const s of [1, -1]) spoke(acc, { a0: a + s * 0.020, a1: a + s * 0.128, r0: rr * 0.49, r1: rr * 0.972, w0: 0.0135, w1: 0.0105, yf0: yF - 0.004, yf1: yF + 0.002, t: 0.026, sideCol: side, sideCh: CH.satin }, face, CH.face); }
    lathe(acc, [pt(rHub * 1.0, yH - 0.020, dark, CH.satin), pt(rHub * 0.94, yH - 0.002, face, CH.face), pt(rHub * 0.62, yH + 0.004, face, CH.face, true), pt(rHub * 0.58, yH + 0.012, COL.chrome, CH.chrome), pt(rHub * 0.50, yH + 0.013, COL.chrome, CH.chrome, true), pt(rHub * 0.48, yH + 0.009, rgb(0x14306a), CH.gloss), pt(0, yH + 0.011, rgb(0x14306a), CH.gloss)], k.phone ? 14 : 28);
  } };

  let set = null, slim = null;
  function mats(trim, glass) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1d2024), dark: K.matte(0x0c0e11), carbon: K.lacquer(0x101216), second: K.lacquer(0x0b111b), bright: K.metal(0xd2d6da), mirror: K.metal(0x9fb0bf), polish: K.metal(0xd6d8d9), steel: K.metal(0x8f9499), heat: K.metal(0xa37b4c), enamel: K.lacquer(0x16356f), cognac: K.dye(0x5f2c10), brown: K.dye(0x4b2712), thread: K.dye(0xb8966a), dial: K.dye(0x101114), ivory: K.dye(0xe8e2d2), needle: K.dye(0xd2401c), lens: K.lens(), glint: K.glint() };
    if (!phone) return set; if (!slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (trim) slim.deep = slim.rib = slim.dark = trim; void glass; return slim;
  }
  let room = null;
  const inside = () => { if (!phone) return mats(); if (!room) { const ink = K.dye(0x0d0f12); room = Object.assign({}, mats(), { deep: ink, rib: ink, dark: ink }); } return room; };      // (a phone draws the cockpit's darks with its hides)
  CBZ.carHero.couronne = {
    wheel: WHEEL, motor: MOTOR, pit: function (I) { const B = new Bench(), g = new THREE.Group(); cockpit(B, I, inside()); B.hang(g); return g; },
    well: "couronne_well", voice: "w16", plateY: 0.535, caliper: 0x0f3a70, spokes: 2,
    engine: { kind: "mid16w", fit: function (m, z) { m.scale.setScalar(Math.min(1, 0.52 / z.h, 0.98 / z.w)); m.position.set(0, 0.405, -1.385); } },
    cabin: { tone: { struct: [0.52, 0.42, 0.34], door: [1.46, 0.80, 0.36], frame: [0.4, 0.4, 0.42], dash: [0.50, 0.30, 0.20], carpet: [0.36, 0.26, 0.20], belt: [1.30, 0.72, 0.34], head: [1.10, 0.74, 0.46], leather: [0.78, 0.42, 0.20], trim: [1.9, 1.9, 1.88], chrome: [2, 2, 2] }, seat: [1.52, 0.82, 0.36], insert: [1.52, 0.82, 0.36], seam: [2.0, 1.72, 1.32], badge: { tone: [0.3, 0.55, 1.3], sides: 8 }, low: true },
    // it comes out of the deck from ninety and meets the brakes standing up; what it does is seen, so it moves slowly
    sway: function (pit, car, dt) {
      const F = car._hero, w = F && (F.wing === undefined || F.wingOf !== F.root ? (F.wingOf = F.root, F.wing = F.root.getObjectByName("couronne_blade") || null) : F.wing); if (!w) return;
      const v = Math.abs(car.v || 0), last = F.v0 == null ? v : F.v0; F.v0 = v; const stop = v > 12 && dt > 0 && (last - v) / dt > 5, up = v > 25 || (F.up && v > 14) ? 1 : 0; F.up = up; F.air = stop ? 0.5 : Math.max(0, (F.air || 0) - dt); const goal = up, tip = up && F.air > 0 ? 1 : 0, k = Math.min(1, dt * 2.6); F.h = (F.h || 0) + (goal - (F.h || 0)) * k; F.t = (F.t || 0) + (tip - (F.t || 0)) * Math.min(1, dt * 7);
      w.position.y = HINGE[1] + 0.135 * F.h; w.rotation.x = 0.09 * F.h + 0.62 * F.t;
    },
    spec: function (S, b) {
      S.sculpt = sculpt; S.wipers = false; S.sweep = sweep; S.soft = true; S.openNose = S.openTail2 = true; S.hoodXk = 0.70; S.hoodLip = 0.46; S.engineLip = 0.40; S.trackHalf = 0.998 - 0.02 - b.WW / 2; S.sillPaint = true;
      S.hoodKeys = [[1.42, 0.838], [1.80, 0.778], [2.15, 0.692]]; S.beltKeys = [[0.40, 0.838], [-0.20, 0.842], [-0.80, 0.880], [-1.32, 0.915]];
      S.holes = [LAMP, SLOT, WELL, { b0: 10, b1: 12, z0: S.backGlassR, z1: S.zRoofR }]; S.extraStations = phone ? [-0.75, -0.10, 2.10, 2.22] : A.arches(S).concat([-2.33, -2.24, -2.12, -2.02, -1.9, -0.80, -0.70, -0.52, -0.43, -0.22, -0.10, 0.02, 0.14, 0.28, 0.46, 0.60, 0.74, 0.88, 1.90, 1.98, 2.06, 2.14, 2.22, 2.28, 2.36, 2.39]);
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim, M.glass), B = new Bench(), sec = loft.section, poly = LINE.map(([z, t]) => { const q = A.skinAt(S, sec, 1).at(z, t); return [q[2], q[1]]; }).reverse().concat([[1.02, 0.96], [3, 0.96], [3, -0.2], [0.99, -0.2]]), far = A.outside(poly);
      A.twoTone(root, (x, y, z) => (z > 1.0 ? -1 : far(z, y)), C.second);
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); side(B, S, sec, M, C, s); } spine(B, S, sec, M, C); deck(B, S, sec, M, C); tail(B, S, sec, M, C); seams(B, S, sec, M, C); A.bulkhead(B, S, sec, C.dark); A.wipers(B, S, sec, C.dark); B.hang(root); root.add(blade(S, sec, C));
      const W = new Bench(), g = new THREE.Group(); g.name = "couronne_well"; g.userData.engineBay = true; well(W, S, sec, C); W.hang(g); root.add(g);
    },
  };
})();
