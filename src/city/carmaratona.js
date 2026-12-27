/* ============================================================
   city/carmaratona.js — THE FALCONE MARATONA: it raced round the clock, and then somebody drove it home.

   1962, thirty-odd of them. A long nose with the lamps behind plastic, a mouth no wider
   than it needs; a back that falls in one line from the screen and is then cut off flat,
   because the air had stopped caring; a lip on the cut that keeps it on the road at a
   hundred and sixty. Hand-beaten aluminium: louvres punched in the hood, straps of hide to
   hold that down, a filler one can open with a fist. The nose is cream so that the pits
   could tell it at night. Three carburettors a bank breathe through the bulge in the hood.

   Inside there is what it needs to finish: cloth, a crackled dash, a gate of bare metal.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, ease, V, add, unit, mixV, Bench, pocket, phone } = K, flow = A.spline;
  // tail -2.23, rear axle -1.19 (arch -1.56 .. -0.82), door -0.76 .. 0.44, front axle 1.31 (arch 0.94 .. 1.68), nose 2.23
  const sculpt = A.hull({
    sill: flow([[-2.23, 0.690], [-1.72, 0.805], [-1.19, 0.842], [-0.65, 0.798], [0.02, 0.742], [0.70, 0.768], [1.31, 0.820], [1.72, 0.758], [2.02, 0.622], [2.23, 0.470]]),
    low: flow([[-2.23, 0.712], [-1.72, 0.832], [-1.19, 0.868], [-0.65, 0.826], [0.02, 0.772], [0.70, 0.798], [1.31, 0.846], [1.72, 0.778], [2.02, 0.628], [2.23, 0.458]]),
    hip: flow([[-2.23, 0.706], [-1.72, 0.832], [-1.19, 0.872], [-0.65, 0.826], [0.02, 0.762], [0.70, 0.784], [1.31, 0.834], [1.72, 0.762], [2.02, 0.606], [2.23, 0.434]]),
    sho: flow([[-2.23, 0.645], [-1.72, 0.755], [-1.19, 0.792], [-0.65, 0.768], [0.02, 0.722], [0.70, 0.728], [1.31, 0.744], [1.72, 0.668], [2.02, 0.514], [2.23, 0.348]]),
    yLow: flow([[-2.23, 0.45], [-1.70, 0.46], [-1.19, 0.49], [-0.40, 0.38], [0.30, 0.36], [0.72, 0.385], [1.31, 0.46], [1.90, 0.36], [2.23, 0.33]]), yHip: flow([[-2.23, 0.63], [-1.70, 0.695], [-1.19, 0.71], [-0.40, 0.63], [0.30, 0.625], [0.72, 0.665], [1.31, 0.67], [1.90, 0.50], [2.23, 0.41]]),
    inn: flow([[-2.23, 0.060], [-1.80, 0.120], [-1.30, 0.150], [-0.75, 0.080], [-0.20, 0.042], [0.40, 0.050], [0.90, 0.100], [1.31, 0.150], [1.75, 0.146], [2.23, 0.080]]),
    rise: flow([[-2.23, -0.010], [-1.60, 0.018], [-1.10, 0.012], [-0.60, -0.020], [-0.05, -0.036], [0.45, -0.030], [0.90, 0.010], [1.31, 0.032], [1.75, 0.018], [2.23, -0.030]]),
    vale: flow([[0.45, 0.000], [0.85, 0.016], [1.31, 0.030], [1.75, 0.022], [2.23, 0.000]]), crown: (z) => 0.044 + 0.014 * ease((z - 1.7) / 0.5), tuck: 1.70, hood: 0.46, nar: 0.10,
  });
  const sweep = (x, z) => (z > 1.72 ? -0.175 * Math.pow(Math.abs(x) / 0.48, 2) * ease((z - 1.72) / 0.51) : z < -1.96 ? 0.055 * Math.pow(Math.abs(x) / 0.69, 2.4) * ease((-1.96 - z) / 0.27) : 0);
  const LAMP = { b0: 7, b1: 8, z0: 1.590, z1: 2.000, oval: true }, GILL = { b0: 5, b1: 5, z0: 0.600, z1: 0.800 }, GILR = { b0: 5, b1: 5, z0: -1.860, z1: -1.680 };
  const egg = (rx, ry, cy, n, e) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319, c = Math.cos(t), s = Math.sin(t); o.push([Math.sign(c) * Math.pow(Math.abs(c), e || 0.8) * rx, cy + Math.sign(s) * Math.pow(Math.abs(s), e || 0.8) * ry]); } return o; };
  // its number, in two strokes
  const ONE = [[-0.092, -0.096], [-0.056, -0.096], [-0.056, 0.100], [-0.084, 0.100], [-0.120, 0.066], [-0.120, 0.034], [-0.092, 0.052]], SEVEN = [[-0.018, 0.100], [0.112, 0.100], [0.112, 0.068], [0.042, -0.096], [0.000, -0.096], [0.066, 0.062], [-0.018, 0.062]];
  const number = (C, k) => [[C.ink, A.disc(0.196 * k, phone ? 16 : 34)], [C.white, A.disc(0.188 * k, phone ? 16 : 34)], [C.ink, ONE.map((q) => [q[0] * k, q[1] * k])], [C.ink, SEVEN.map((q) => [q[0] * k, q[1] * k])]];
  function plate(B, S, sec, C, s, at, z, o, k) { const L = number(C, k); A.sign(B, S, sec, s, at, z, o, L.slice(0, 2).concat([[C.ink, L[2][1]]]), 0.006); A.sign(B, S, sec, s, at, z, o, [L[3]], 0.016); }

  /* ---- THE NOSE. Cream, with one low mouth; two yellow lamps in it that look through rain. */
  function nose(B, S, sec, M, C) {
    const E = A.end(S, sec, 1, 0.060), n = phone ? 16 : 40, O = egg(0.318, 0.078, 0.362, n, 0.78);
    A.panel(B, C.cream, E.ring, [O.map((q) => E.of(q[0], q[1]))], (q) => E.at(q), [0, 0, 1], [0.08, 0.24]); A.mouth(B, E, O, 0.20, C, { cell: 0.0200, wire: 0.0032, sunk: 0.085, rim: C.bright, w: 0.013, k: 6 });
    for (const s of [1, -1]) {
      const o = E.on(s * 0.205, 0.362, -0.075), d = unit([s * 0.05, 0.02, 1]); B.lathe(C.bright, o, d, [[0.046, -0.050], [0.060, -0.012], [0.061, 0.014], [0.054, 0.022]], phone ? 10 : 22); B.lathe(M.front, o, d, [[0.054, 0.018], [0.036, 0.030], [0, 0.035]], phone ? 10 : 22);
      // a tube of steel under each side of it, to be lifted and dragged by
      A.rod(B, C.bright, [[0.150, 0.205, -0.03], [0.170, 0.214, 0.038], [0.255, 0.216, 0.036], [0.290, 0.212, -0.02]].map((q) => E.on(s * q[0], q[1], q[2])), 0.020, { n: 14, k: 7 });
      // a nostril each side of the badge for the brakes, its lid on a hinge
      const z = 2.045, up = (x, zz) => V(x, CBZ.carBody.upperY(sec(zz), Math.abs(x)), zz + sweep(x, zz)), L = egg(0.052, 0.024, 0, phone ? 10 : 20, 0.9).map((q) => add(up(s * 0.150 + q[0], z + q[1]), [0, 0.0035, 0.002])), c = L.reduce((a, q) => add(a, q, 1 / L.length), [0, 0, 0]); for (let i = 0; i < L.length; i++) B.tri(C.deep, add(c, [0, 0.001, 0]), L[i], L[(i + 1) % L.length], [0, 1, 0.4]); A.rod(B, C.bright, L, 0.007, { closed: true, raw: true, k: 5, up: [0, 1, 0.4] });
    }
    // a shield in enamel, no bigger than a coin
    { const z = 2.070, y = CBZ.carBody.upperY(sec(z), 0), n0 = unit([0, 0.86, 0.5]), u = unit([0, 0.5, -0.86]), at = (q, h) => add(add([q[0], y, z], u, q[1]), n0, h), G = (k) => [[-0.021, 0.026], [0.021, 0.026], [0.021, -0.002], [0.012, -0.020], [0, -0.030], [-0.012, -0.020], [-0.021, -0.002]].map((q) => [q[0] * k, q[1] * k]); B.poly(C.gold, G(1.14), null, (q) => at(q, 0.0060), n0); B.poly(C.enamel, G(1), null, (q) => at(q, 0.0085), n0); B.tri(C.gold, at([0, -0.018], 0.011), at([0.013, 0.018], 0.011), at([0, 0.008], 0.011), n0); B.tri(C.gold, at([0, -0.018], 0.011), at([0, 0.008], 0.011), at([-0.013, 0.018], 0.011), n0); }
  }
  /* ---- A LAMP and a small one before it, in a silver tub under a blister of plastic; that is held by fourteen screws. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.070, { wall: C.silver, floor: C.silver, lens: C.lens, rim: C.bright, paint: M.paint }), look = unit([s * 0.05, 0.10, 1]), n = phone ? 12 : 26;
    for (const [u, v, r, h] of phone ? [[-0.045, 0, 0.068, -0.046]] : [[-0.060, 0, 0.070, -0.048], [0.098, 0.006, 0.040, -0.052]]) { const o = L.at(u, v, h); B.lathe(C.bright, o, look, [[r * 0.72, -0.045], [r, -0.006], [r * 1.10, 0.010], [r * 1.07, 0.022], [r * 0.92, 0.026]], n); B.lathe(M.front, o, look, [[r * 0.93, 0.022], [r * 0.66, 0.038], [r * 0.3, 0.045], [0, 0.046]], n); }
    if (!phone) for (let i = 0; i < L.edge.length; i += 2) { const q = add(mixV(L.edge[i], L.c, 0.055), L.out, 0.0055); B.disc(C.steel, q, L.out, 0.0042, 6, 0.0018); }
  }
  /* ---- WHAT LIES ON THE HOOD: the bulge, louvres, straps, the number */
  function hood(B, S, sec, M, C) {
    const top = A.over(S, sec).at;
    { const Z = [1.520, 1.470, 1.350, 1.180, 1.000, 0.820, 0.660, 0.560], H = [0.030, 0.040, 0.046, 0.045, 0.040, 0.030, 0.014, 0.001], W = [0.112, 0.124, 0.138, 0.146, 0.146, 0.138, 0.118, 0.095], m = phone ? 6 : 14, ring = (i, k) => { const r = []; for (let j = 0; j <= m; j++) { const a = Math.PI * j / m, c = Math.cos(a), x = Math.sign(c) * Math.pow(Math.abs(c), 0.75) * W[i] * k, q = top(x, Z[i]); r.push(add(q, [0, Math.pow(Math.sin(a), 0.75) * H[i] * k - 0.003, 0])); } return r; }; const R = Z.map((z, i) => ring(i, 1)); A.grid(B, M.paint, phone ? R.filter((r, i) => i % 2 === 0 || i === 7) : R, false, (i, j, q) => [q[0] * 0.8, q[1] - 0.3, q[2]]); const a = R[0], b = ring(0, 0.88); for (let j = 0; j < m; j++) B.quad(M.paint, a[j], a[j + 1], b[j + 1], b[j], [0, 0, 1]); B.poly(C.deep, b.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], Z[0] - 0.006), [0, 0, 1]); if (!phone) for (const x of [-0.066, -0.033, 0, 0.033, 0.066]) { const q = top(x, Z[0]); B.bar(C.rib, add(q, [0, -0.002, -0.002]), add(q, [0, 0.024, -0.002]), 0.0035, 0.006, [0, 0, 1]); } }
    for (const s of [1, -1]) {
      const N = phone ? 4 : 8; for (let i = 0; i < N; i++) { const z = lerp(0.640, 1.090, i / (N - 1)), xs = [0.235, 0.262, 0.330, 0.398, 0.425], up = [0, 0.8, 1, 0.8, 0], F = xs.map((x) => add(top(s * x, z + 0.026), [0, 0.0012, 0])), G = xs.map((x, j) => add(top(s * x, z - 0.012), [0, 0.0015 + 0.0140 * up[j], 0])), D = xs.map((x) => add(top(s * x, z - 0.0135), [0, 0.0010, 0])); B.skin(M.paint, [F, G], () => [0, 1, 0.35]); for (let j = 0; j < 4; j++) B.quad(C.deep, G[j], G[j + 1], D[j + 1], D[j], [0, 0.2, -1]); }
      // a strap: hide, a buckle, its end tucked under a loop
      const x = s * 0.335, L = [1.985, 1.930, 1.880, 1.830, 1.780, 1.730].map((z) => add(top(x, z), [0, 0.003, 0])); A.rod(B, C.hide, L, [0.034, 0.0060], { half: true, n: 12, k: 5, square: 5, up: [0, 1, 0.15] }); const o = add(top(x, 1.800), [0, 0.0095, 0]); if (!phone) A.rod(B, C.bright, [[-0.021, -0.017], [0.021, -0.017], [0.021, 0.017], [-0.021, 0.017]].map((q) => add(o, [q[0], q[1] * 0.12, q[1]])), 0.0045, { closed: true, raw: true, k: 5 }); for (const z of [1.985, 1.730]) B.disc(C.bright, add(top(x, z), [0, 0.0095, 0]), [0, 1, 0.1], 0.0065, phone ? 6 : 10, 0.003);
    }
    plate(B, S, sec, C, 1, "top", 1.700, 0.060, 0.80);
  }
  /* ---- THE SIDES: the air that cooled the front brakes comes out behind the wheel, and again behind the other */
  function side(B, S, sec, M, C, s) {
    const sk = A.skinAt(S, sec, s);
    for (const H of [GILL, GILR]) {
      const L = pocket(B, S, sec, s, H, 0.085, { wall: C.dark, floor: C.deep }), len = H.z1 - H.z0;
      for (let i = 0; i < 3; i++) { const z = H.z0 + len * (0.20 + i * 0.30), Q = [5.02, 5.35, 5.65, 5.98].map((t) => { const zz = z - 0.040 * (t - 5.5); return add(sk.at(zz, t), L.out, -0.012); }); A.rod(B, M.paint, Q, [len * 0.20, 0.010], { n: 8, k: 6, square: 3, up: unit(add(L.out, [0, 0, -0.75])) }); }
      const e = [[H.z0, 5.0], [H.z0, 5.5], [H.z0, 6.0]]; A.rail(B, C.bright, S, sec, s, e, [0.007, 0.004], { n: 8, k: 4 }); A.rail(B, C.bright, S, sec, s, e.map((q) => [H.z1, q[1]]), [0.007, 0.004], { n: 8, k: 4 });
    }
    // three slots in the pillar let the used air out of the room; the metal behind each stands up a little
    for (let i = 0; i < 3; i++) { const z = -0.880 - i * 0.056, q = [[-0.030, 0.055], [-0.014, 0.055], [0.030, -0.055], [0.014, -0.055]].map((q) => [s > 0 ? q[0] : -q[0], q[1]]); A.sign(B, S, sec, s, "side", z, 0.950 - i * 0.005, [[C.deep, q]], 0.004); if (!phone) A.rod(B, M.paint, [0.055, 0.02, -0.02, -0.055].map((v) => { const zz = z - 0.0215 + v * 0.40, t = A.tOf(sec, zz, 0.950 - i * 0.005 + v); return add(sk.at(zz, t), sk.out(zz, t), 0.004); }), [0.013, 0.012], { n: 6, k: 6 }); }
    // a mirror like a bullet
    { const z = 0.560, w = sec(z).pts, o = V(s * (w[P.S][0] - 0.010), w[P.S][1] + 0.098, z); A.rod(B, C.bright, [V(o[0] - s * 0.012, w[P.S][1] - 0.002, z + 0.02), V(o[0] - s * 0.006, w[P.S][1] + 0.05, z + 0.008), o], [0.020, 0.010], { n: 5, k: 6, up: [0, 0, 1] }); B.lathe(M.paint, o, [0, 0, 1], [[0.045, -0.026], [0.048, -0.010], [0.043, 0.022], [0.027, 0.052], [0.010, 0.068], [0, 0.071]], phone ? 8 : 20); B.lathe(C.bright, o, [0, 0, -1], [[0.048, 0.020], [0.049, 0.028], [0.043, 0.030]], phone ? 8 : 20); B.disc(C.mirror, V(o[0], o[1], z - 0.027), [0, 0, -1], 0.043, phone ? 8 : 20); }
    // the filler: a hand wide, a lever one hits
    if (s > 0) { const T = A.over(S, sec), z = -1.560, a = T.at(0.560, z), n = T.out(0.560, z); B.lathe(C.bright, a, n, [[0.066, -0.006], [0.066, 0.008], [0.058, 0.012], [0.057, 0.030], [0.050, 0.036], [0.018, 0.040], [0, 0.040]], phone ? 12 : 28); A.rod(B, C.bright, [add(add(a, n, 0.044), [0, 0, 0.066]), add(add(a, n, 0.052), [0, 0, 0.012]), add(add(a, n, 0.044), [0, 0, -0.052])], [0.018, 0.009], { n: 8, k: 6, up: n }); }
    // the lifting points: a tube under each sill, a ring of red round it
    if (!phone) for (const z of [0.62, -0.68]) { const p = sec(z).pts[P.Lip], o = V(s * (p[0] - 0.02), p[1] + 0.012, z); B.lathe(C.enamel, o, [s, 0, 0], [[0.020, 0], [0.020, 0.044], [0.014, 0.045], [0.013, 0.010]], 12); }
  }
  /* ---- THE TAIL: cut off flat, a lip round the top of the cut, four pipes under it */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, back = [0, 0, -1], at = (x, y, d) => V(x, y, zT + sweep(x, zT) - (d || 0)), n = phone ? 12 : 26;
    // the lip rises out of the deck a hand before the edge and leaves the car a thumb behind it
    { const m = phone ? 8 : 22, w = p[P.S][0] - 0.004, R = [[-2.050, 0.000, 0], [-2.120, 0.012, 0], [-2.190, 0.034, 0], [zT - 0.026, 0.060, 1]].map(([z, h, e]) => { const r = []; for (let i = 0; i <= m; i++) { const x = lerp(-w, w, i / m), k = Math.pow(1 - Math.pow(Math.abs(x) / w, 4), 0.6), zz = Math.max(z, zT); r.push(V(x, CBZ.carBody.upperY(sec(zz), Math.min(Math.abs(x), sec(zz).pts[P.S][0] - 0.001)) + h * k + 0.001, z + sweep(x, zz) + (e ? 0.026 * (1 - k) : 0))); } return r; }); B.skin(M.paint, R, () => [0, 1, 0.3]); const e = R[3], lo = e.map((q) => { const k = Math.pow(1 - Math.pow(Math.abs(q[0]) / w, 4), 0.6); return V(q[0], q[1] - 0.060 * k - 0.004, zT + sweep(q[0], zT) - 0.001); }); B.skin(M.paint, [e, lo], () => [0, -0.35, -1]); A.rod(B, M.paint, e, 0.008, { raw: true, k: 5 }); if (!phone) for (let i = 1; i < 16; i++) { const x = lerp(-0.56, 0.56, i / 16), q = CBZ.carBody.upperY(sec(-2.090), Math.abs(x)); B.disc(C.steel, V(x, q + 0.0085, -2.090 + sweep(x, -2.09)), [0, 1, 0.1], 0.0045, 6, 0.0018); } }
    for (const s of [1, -1]) {
      for (const [x, y, r, m] of [[0.505, 0.600, 0.048, M.tail], [0.385, 0.605, 0.040, M.tail], [0.445, 0.510, 0.026, C.amber]]) { const o = at(s * x, y, -0.004), d = unit([s * 0.10, 0.04, -1]); B.lathe(C.bright, o, d, [[r * 1.02, -0.01], [r * 1.16, 0.010], [r * 1.10, 0.022], [r * 0.96, 0.020]], n); B.lathe(m, o, d, [[r * 0.96, 0.018], [r * 0.76, 0.032], [r * 0.36, 0.041], [0, 0.043]], n); }
      for (const x of [0.270, 0.348]) { const o = V(s * x, 0.232, zT + 0.02), d = unit([s * 0.05, 0.04, -1]); B.lathe(C.heat, o, d, [[0.026, -0.30], [0.027, 0.070], [0.0335, 0.120], [0.0315, 0.121]], phone ? 8 : 16); B.lathe(C.deep, o, d, [[0.0315, 0.121], [0.024, 0.050], [0, 0.049]], phone ? 8 : 16, true); }
      // a handle at each side of the lid, half of a strap that holds that too
      B.lathe(C.bright, at(s * 0.250, 0.665, 0), back, [[0.012, 0], [0.012, 0.012], [0, 0.014]], phone ? 7 : 14);
    }
    { const L = [at(-0.052, 0.560, 0.002), at(-0.040, 0.560, 0.026), at(0.040, 0.560, 0.026), at(0.052, 0.560, 0.002)]; A.rod(B, C.bright, L, 0.012, { n: 8, k: 6 }); A.rod(B, C.bright, [at(-0.120, 0.512, 0.004), at(-0.105, 0.520, 0.030), at(0.105, 0.520, 0.030), at(0.120, 0.512, 0.004)], [0.026, 0.016], { n: 10, k: 6, up: back }); }
    // who made it, in bright letters bent by hand
    if (!phone) { const T = { M: [[[0, 0], [0.1, 1], [0.5, 0.2], [0.9, 1], [1, 0]]], a: [[[1, 0.55], [0.6, 0.62], [0.1, 0.4], [0.15, 0.05], [0.6, 0], [1, 0.3], [1, 0.6], [1.05, 0]]], r: [[[0.2, 0], [0.25, 0.6], [0.3, 0.35], [0.7, 0.62], [0.95, 0.55]]], t: [[[0.5, 0.95], [0.4, 0.15], [0.7, 0], [0.95, 0.1]], [[0.1, 0.62], [0.95, 0.62]]], o: [[[0.5, 0.62], [0.1, 0.35], [0.4, 0], [0.9, 0.2], [0.8, 0.55], [0.5, 0.62]]], n: [[[0.15, 0], [0.2, 0.6], [0.25, 0.35], [0.7, 0.62], [0.9, 0.4], [0.95, 0]]] }; let x = 0.170; for (const ch of "Maratona") { const w = ch === "M" ? 0.036 : 0.024; for (const L of T[ch]) A.rod(B, C.bright, L.map((q) => at(x - q[0] * w, 0.694 + q[1] * 0.034, 0.005)), 0.0042, { n: L.length * 3, k: 4, up: back }); x -= w + 0.008; } }
    // under the cut: a tray of bare metal
    B.quad(C.dark, V(-0.60, 0.236, zT + 0.03), V(0.60, 0.236, zT + 0.03), V(0.66, 0.150, -1.62), V(-0.66, 0.150, -1.62), [0, -1, 0]); plate(B, S, sec, C, 1, "top", -1.780, 0.0, 0.66);
  }
  // what a door carries: the number, a pull, the two halves of a window one slides
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side; plate(B, S, sec, C, s, "side", -0.200, 0.545, 1.0);
    if (H) { const o = V(H.x + s * 0.001, H.y + 0.010, H.z), n = [s, 0.12, 0]; B.lathe(C.bright, add(o, [0, 0, -0.030]), n, [[0.015, -0.003], [0.014, 0.008], [0, 0.011]], phone ? 7 : 14); A.rod(B, C.bright, [add(o, n, 0.004), add(add(o, n, 0.020), [0, 0, 0.020]), add(add(o, n, 0.018), [0, 0, 0.075]), add(add(o, n, 0.004), [0, 0, 0.090])], [0.013, 0.008], { n: 10, k: 6, up: n }); }
    A.rail(B, C.rubber, S, sec, s, [[-0.130, 9.06], [-0.135, 9.5], [-0.145, 9.93]], [0.012, 0.007], { n: 6, k: 4 }); if (!phone) A.rail(B, C.rubber, S, sec, s, [[-0.700, 9.10], [-0.30, 9.10], [0.10, 9.10], [0.32, 9.12]], [0.010, 0.006], { n: 10, k: 4 });
  }

  /* ---- THE ROOM: what the table cannot say. A gate of bare metal with a lever as long as a forearm, a row of
     switches, a bottle against fire where the one who reads the road would have his feet. */
  function pit(I, C) {
    const B = new Bench(), g = new THREE.Group(), yd = I.dashTopY, fz = I.dashFaceZ, up = [0, 1, 0], me = [0, 0, -1], q = I.seatLayout.seats[0], cz = q.z + 0.36, y = q.cushionY + 0.075, n = phone ? 8 : 18;
    for (const d of I.cluster.dials) B.lathe(C.bright, V(d.x, d.y, d.z - 0.002), me, [[d.r * 1.14, 0], [d.r * 1.12, 0.012], [d.r * 1.02, 0.006]], phone ? 14 : 30);
    B.lathe(C.steel, V(0, y - 0.006, cz), up, [[0.066, -0.02], [0.066, 0], [0.060, 0.004], [0, 0.004]], phone ? 12 : 28); for (const x of [-0.024, 0, 0.024]) B.ribbon(C.ink, V(x, y - 0.0005, cz - 0.040), V(x, y - 0.0005, cz + 0.040), 0.009, up); B.ribbon(C.ink, V(-0.024, y - 0.0003, cz), V(0.024, y - 0.0003, cz), 0.009, up);
    const top = V(0.004, y + 0.215, cz - 0.045); A.rod(B, C.bright, [V(0, y - 0.01, cz), V(0.001, y + 0.10, cz - 0.012), top], (t) => 0.0125 - 0.003 * t, { n: 6, k: 8 }); B.lathe(C.inkball, top, unit([0, 0.97, -0.25]), [[0.006, -0.004], [0.020, 0.008], [0.0245, 0.022], [0.019, 0.038], [0, 0.045]], n);
    for (let i = 0; i < 6; i++) { const o = V(0.055 - i * 0.034, yd - 0.105, fz - 0.012); B.lathe(C.bright, o, me, [[0.0085, 0], [0.0080, 0.005], [0, 0.006]], 8); A.rod(B, C.bright, [add(o, me, 0.004), add(o, [0, i % 2 ? 0.012 : -0.010, -0.024])], (t) => 0.0045 + 0.0025 * t, { n: 2, k: 6 }); }
    const f = I.seatLayout.seats[1] || q, bx = f.x, by = I.floorY + 0.075, bz = f.z + 0.56; B.lathe(C.fire, V(bx - 0.15, by, bz), [1, 0, 0], [[0, -0.012], [0.030, -0.008], [0.050, 0.014], [0.050, 0.262], [0.036, 0.286], [0.016, 0.296], [0.014, 0.318], [0, 0.318]], n); for (const x of [-0.10, 0.06]) B.lathe(C.steel, V(bx + x, by, bz), [1, 0, 0], [[0.0515, 0], [0.053, 0.004], [0.053, 0.022], [0.0515, 0.026]], n);
    B.hang(g); return g;
  }

  /* ---- THE WHEEL: seventy-two wires laced in three rows into a rim of polished alloy, one nut with three ears.
     Behind them an iron disc with a pair of pads on it. */
  const wheel = {
    name: "wire72", face: 0.10, lugs: 0, metal: "chrome", silver: true, bare: true, fine: true,
    draw: function (k) {
      const { acc, rr, h, yF, lathe, spoke, pt, COL, CH, rgb } = k, n = k.phone ? 14 : 24, seg = k.phone ? 12 : 30, rh = rr * 0.19, yH = yF + 0.42 * h, iron = rgb(0x6a6d70), hat = rgb(0x2c2e31), yb = yF - 0.052, w = k.phone ? 0.0062 : 0.0034;
      lathe(acc, [pt(rr * 0.80, yb - 0.018, hat, CH.satin), pt(rr * 0.80, yb, iron, CH.satin, true), pt(rr * 0.46, yb, iron, CH.satin, true), pt(rr * 0.44, yb + 0.012, hat, CH.satin, true), pt(0, yb + 0.012, hat, CH.satin)], seg);
      if (!k.phone) spoke(acc, { a0: 2.7, a1: 2.7, r0: rr * 0.44, r1: rr * 0.86, w0: 0.052, w1: 0.058, yf0: yb + 0.030, yf1: yb + 0.030, t: 0.028, caps: true }, rgb(0x8c8f92), CH.satin);
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28319, q = i & 1 ? 1 : -1, W = (a0, turn, r0, y0, y1) => spoke(acc, { a0: a0, a1: a0 + q * turn, r0: r0, r1: k.s1, w0: w, w1: w, yf0: y0, yf1: y1, t: 0.0034, caps: false, back: false }, COL.chrome, CH.silver);
        W(a, 0.40, rh * 0.86, yH - 0.008, yF + 0.012); W(a + 0.09, 0.30, rh, yF - 0.018, yF + 0.030); if (!k.phone) W(a + 0.17, 0.14, rh, yF - 0.026, yF - 0.024);
      }
      lathe(acc, [pt(rh * 1.10, yF - 0.034, COL.chrome, CH.silver), pt(rh * 1.10, yF - 0.014, COL.chrome, CH.silver, true), pt(rh * 0.84, yF - 0.004, COL.chrome, CH.silver), pt(rh * 0.88, yH - 0.012, COL.chrome, CH.silver), pt(rh * 0.96, yH - 0.004, COL.chrome, CH.silver, true), pt(rh * 0.66, yH + 0.008, COL.chrome, CH.silver, true), pt(rh * 0.56, yH + 0.028, COL.chrome, CH.chrome), pt(0, yH + 0.036, COL.chrome, CH.chrome)], k.phone ? 10 : 22);
      for (let e = 0; e < 3; e++) { const a = e * 2.0944 + 0.4; spoke(acc, { a0: a, a1: a + 0.12, r0: rh * 0.20, r1: rh * 1.62, w0: rh * 0.50, w1: rh * 0.30, yf0: yH + 0.034, yf1: yH + 0.016, t: 0.013, caps: true }, COL.chrome, CH.chrome); }
    },
  };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1b1e22), dark: K.matte(0x0b0c0e), rubber: K.matte(0x101113), hide: K.matte(0x2e180c), bright: K.metal(0xcfd4d8), steel: K.metal(0x9ba0a5), gold: K.metal(0xc79a3e), mirror: K.metal(0x9fb0bf), heat: K.metal(0x8a7d72), silver: K.lacquer(0xaab2b8), cream: K.lacquer(0xe9dfc2), white: K.lacquer(0xf0eee6), ink: K.lacquer(0x0b0b0d), enamel: K.lacquer(0x7a0d10), amber: K.lacquer(0xc05a08), fire: K.lacquer(0xb0120f), inkball: K.dye(0x0b0b0d), lens: K.lens() };
    if (!phone) return set; if (!slim) slim = Object.assign({}, set, { lens: null, gold: set.bright, steel: set.bright }); if (trim) slim.deep = slim.rib = slim.dark = slim.rubber = trim; return slim;
  }
  // blue cloth, black crackle, bare aluminium: nothing that weighs
  const room = A.room({ chair: "shell", short: 0.52, fill: "pleat", hide: [0x2c4468, "cloth"], insert: [0x34507a, "cloth"], back: [0xa9adb2, "metal"], thread: [0x8fa3bf, "thread"], pipe: [0x14161a, "hide"], top: [0x16171a, "plastic"], low: [0x1c1e22, "plastic"], band: [0x24262a, "plastic"],
    gauge: "sport", lip: [0x16171a, "plastic"], vent: "none", mid: "bare", con: "manual", gate: true, harness: true, wheel: "wood", rim: [0x6e3a18, "wood"], spokes: [0xc4c8cc, "metal"], door: [0x9da2a7, "metal"], doorTop: [0x16171a, "hide"], doorMid: [0x9da2a7, "metal"],
    carpet: [0x191a1d, "cloth"], head: [0x2a2c30, "cloth"], belt: [0x2c4468, "cloth"], metal: [0xc4c8cc, "metal"], badge: { sides: 16, tone: [0xd9b23c, "gloss"] } });
  CBZ.carHero.maratona = {
    wheel: wheel, motor: { kind: "v12c" }, pit: (I) => pit(I, mats()), voice: "spyder", plateY: 0.415, handles: true, get cabin() { return room(); },
    spec: function (S, b) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = S.round = true; S.openNose = true; S.hoodXk = 0.86; S.hoodLip = 0.40; S.lidCut = { y: 0.470, x: 0.300 }; S.trackHalf = 0.844 - 0.022 - b.WW / 2; S.wipers = false; S.sillPaint = true;
      S.hoodKeys = [[1.31, 0.768], [1.75, 0.688], [2.05, 0.572]]; S.beltKeys = [[-0.20, 0.800], [-0.70, 0.822], [-1.19, 0.838]]; S.deckKeys = [[-2.10, 0.752]];
      S.holes = [LAMP, GILL, GILR]; S.extraStations = phone ? [-2.12, -1.0, 0.0, 1.95, 2.10] : A.arches(S).concat([-2.18, -2.12, -2.05, -1.95, -1.62, -0.65, -0.50, -0.35, -0.10, 0.05, 0.20, 0.30, 0.55, 0.70, 0.85, 1.74, 1.82, 1.90, 2.05, 2.11, 2.16, 2.20]);
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section; A.twoTone(root, (x, y, z) => z - 2.115 - 0.16 * x * x, C.cream);
      nose(B, S, sec, M, C); hood(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); side(B, S, sec, M, C, s); } tail(B, S, sec, M, C); A.bulkhead(B, S, sec, C.dark); A.wipers(B, S, sec, C.dark); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
