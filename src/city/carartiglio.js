/* ============================================================
   city/carartiglio.js — THE FALCONE ARTIGLIO: a talon on a tub of carbon.

   THE SHAPE is a race car that was talked into number plates. A tub of woven carbon
   as narrow as two people allow; over each wheel a blade of paint; between the tub
   and the blades nothing but air, which goes in under the door's shoulder and out
   behind the tail. The claw is its sign: three slashes of light at each corner of the
   nose, three of red at each corner of the tail.

   A scoop on the roof feeds the eight; behind it a fin runs to the tail. The doors go
   forward and up. A motor on each front wheel: orange cables, a lamp in the wheel that
   says when to change up. It weighs 1,340 kg.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, unit, mixV, Bench, comb, flip, round, seam, pocket, phone } = K, flow = CBZ.carBody.mono;
  // tail -2.36, rear axle -1.36 (arch -1.74 .. -0.98), door -0.43 .. 0.89, front axle 1.32 (arch 0.94 .. 1.70), nose 2.36
  const xSill = flow([[-2.36, 0.800], [-2.10, 0.930], [-1.74, 0.995], [-1.36, 1.012], [-0.98, 0.990], [-0.55, 0.875], [0.0, 0.835], [0.45, 0.850], [0.94, 0.955], [1.32, 0.995], [1.70, 0.965], [2.00, 0.900], [2.36, 0.785]]);
  const xLow = flow([[-2.36, 0.800], [-2.10, 0.945], [-1.74, 1.008], [-1.36, 1.024], [-0.98, 1.004], [-0.62, 0.872], [-0.20, 0.812], [0.25, 0.816], [0.62, 0.884], [0.94, 0.962], [1.32, 1.003], [1.70, 0.972], [2.00, 0.905], [2.36, 0.785]]);
  const xHip = flow([[-2.36, 0.796], [-2.10, 0.955], [-1.74, 1.014], [-1.36, 1.030], [-0.98, 1.024], [-0.65, 0.985], [-0.30, 0.902], [0.20, 0.880], [0.62, 0.928], [0.94, 0.970], [1.32, 0.996], [1.70, 0.954], [2.00, 0.886], [2.36, 0.768]]);
  const xSho = flow([[-2.36, 0.740], [-2.10, 0.865], [-1.74, 0.915], [-1.36, 0.930], [-0.98, 0.912], [-0.60, 0.868], [0.0, 0.828], [0.60, 0.848], [0.94, 0.878], [1.32, 0.898], [1.70, 0.862], [2.00, 0.800], [2.36, 0.700]]);
  const yLow = flow([[-2.36, 0.46], [-1.36, 0.46], [-0.90, 0.38], [-0.30, 0.34], [0.60, 0.31], [1.32, 0.36], [1.90, 0.26], [2.36, 0.20]]);
  const yHip = flow([[-2.36, 0.62], [-1.36, 0.80], [-0.90, 0.71], [-0.40, 0.585], [0.20, 0.530], [0.80, 0.590], [1.32, 0.685], [1.80, 0.480], [2.36, 0.330]]);
  const xIn = flow([[-2.36, 0.110], [-2.00, 0.300], [-1.36, 0.390], [-0.98, 0.310], [-0.58, 0.130], [-0.20, 0.050], [0.60, 0.048], [0.94, 0.085], [1.32, 0.175], [1.70, 0.170], [2.00, 0.130], [2.36, 0.090]]);
  const rise = flow([[-2.36, 0.010], [-2.00, 0.065], [-1.36, 0.115], [-0.98, 0.075], [-0.58, 0.000], [-0.20, -0.038], [0.60, -0.036], [0.94, 0.020], [1.32, 0.088], [1.70, 0.055], [2.00, 0.010], [2.36, -0.022]]);
  const vale = flow([[0.95, 0.00], [1.10, 0.030], [1.36, 0.072], [1.75, 0.050], [2.10, 0.018], [2.36, 0.000]]);
  const sweep = (x, z) => (z > 1.74 ? -0.23 * Math.pow(Math.abs(x) / 0.78, 2.2) * ease((z - 1.74) / 0.62) : z < -1.80 ? 0.12 * Math.pow(Math.abs(x) / 0.80, 2.2) * ease((-1.80 - z) / 0.56) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, flat = 1 - q.g, end = 1 - ease((Math.abs(z) - 2.0) / 0.3); p[P.Lip][0] = xSill(z) - 0.045 * free - 0.012; p[P.R][0] = xSill(z) - 0.014 * free * end; p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    if (z > 1.70) p[P.R][1] = lerp(p[P.R][1], p[P.Lip][1] + 0.040, ease((z - 1.70) / 0.12) * free);
    const top = q.ye + rise(z); p[P.S][1] = top; p[P.F][1] = Math.max(yLow(z), p[P.R][1] + 0.02); p[P.M][1] = clamp(yHip(z), p[P.F][1] + 0.02, top - 0.03);
    if (q.a > 0) { const b = p[P.Lip][1], k = q.a, t = [0.014, 0.030, 0.046, 0.066]; p[P.R][1] = lerp(p[P.R][1], b + t[0], k); for (let i = 1; i < 4; i++) p[P.R + i][1] = Math.max(p[P.R + i][1], b + t[i]); }
    const g0 = xSho(z) - xIn(z), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0;
    // the canopy: a drop, its tail no wider than the engine
    const nar = q.g > 0 ? 1 - 0.24 * ease((0.1 - z) / 2.0) * q.g : 1; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k * nar; p[P.G0b][0] = g0 - 0.008;
    if (z > 0.95 && flat > 0) { const v = vale(z) * flat, X = [[0.84, 0.25], [0.60, 0.90], [0.34, 1.0], [0, 0.80]]; for (let i = 0; i < 4; i++) { const o = p[P.G1 + i]; o[0] = lerp(o[0], g0 * X[i][0], flat); o[1] = q.ye + (0.010 + (0.026 + 0.030 * ease((z - 1.8) / 0.5)) * (1 - X[i][0] * X[i][0])) * flat - v * X[i][1] + (o[1] - q.ye) * q.g; } p[P.G0b][0] = lerp(p[P.G0b][0], g0 - 0.040, flat); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.006 - v * 0.08, flat); }
  }
  const LAMP = { b0: 7, b1: 7, z0: 1.79, z1: 2.10 }, SLOT = { b0: 5, b1: 6, z0: -0.90, z1: -0.50 }, WELL = { b0: 11, b1: 12, z0: -1.86, z1: -1.00 }, DUCT = { b0: 11, b1: 12, z0: 1.50, z1: 1.80 };
  // a slash of the claw: a sliver bent like a talon, x and y of its middle line, w wide where it is widest
  const slash = (x, y, h, w, lean, n) => { const L = [], R = []; for (let i = 0; i <= n; i++) { const t = i / n, u = t * 2 - 1, c = x + lean * u + 0.030 * (1 - u * u), d = Math.max(0.0012, w / 2 * Math.pow(Math.sin(Math.PI * lerp(0.02, 0.98, Math.pow(t, 0.8))), 0.8)); L.push([c - d, y + h * u / 2]); R.push([c + d, y + h * u / 2]); } return R.concat(L.reverse()); };
  const CLAW = [0, 1, 2].map((i) => [0.430 + i * 0.076, 0.362 - i * 0.012, 0.200 - i * 0.026, 0.040, 0.022]);
  const SCAR = [0, 1, 2].map((i) => [0.538 + i * 0.072, 0.608 + i * 0.004, 0.225 - i * 0.028, 0.034, 0.026]);
  const claws = (L, s, n) => L.map((c) => { const q = slash(c[0], c[1], c[2], c[3], c[4], n); return s > 0 ? q : flip(q); });
  function light(B, E, L, s, mat, C, dir) { const n = phone ? 2 : 6, back = dir < 0, sunk = back ? 0.017 : 0.030, wide = back ? 0.52 : 0.30;      // (at the tail it must be seen from the side: nearer the skin, in a red bowl)
    claws(L, s, n).forEach((R, i) => { A.mouth(B, E, R, 0.075, C, { wall: C.dark }); const c = L[i], pts = []; for (let k = 0; k <= 5; k++) { const u = k / 5 * 1.7 - 0.85, x = c[0] + c[4] * u + 0.030 * (1 - u * u); pts.push(E.on(s * x, c[1] + c[2] * u / 2, -sunk)); } A.rod(B, back ? C.enamel : C.bright, pts.map((q) => add(q, [0, 0, -dir * 0.010])), (t) => [c[3] * 0.80 * Math.pow(Math.sin(Math.PI * lerp(0.08, 0.92, t)), 0.7), 0.010], { n: phone ? 2 : 9, k: 4, up: [0, 0, dir] }); if (C.lens) B.poly(C.lens, R, null, (q) => E.on(q[0], q[1], -0.002), [0, 0, dir]); A.rod(B, mat, pts, (t) => [c[3] * wide * Math.pow(Math.sin(Math.PI * lerp(0.10, 0.90, t)), 0.7), 0.012], { n: phone ? 3 : 9, k: 6, up: [0, 0, dir] }); }); }

  /* ---- THE NOSE. A beak, the claw at each side of it, and under them one mouth from wheel to wheel. */
  function nose(B, S, sec, M, C) {
    const E = A.end(S, sec, 1, 0.080), n = phone ? 2 : 6, r2 = phone ? 2 : 4, th = (L) => L.map((q) => E.of(q[0], q[1]));
    const m = round([[0.034, 0.124], [0.640, 0.124], [0.712, 0.150], [0.672, 0.236], [0.390, 0.256], [0.240, 0.292], [0.090, 0.282], [0.034, 0.225]], [0.01, 0.02, 0.02, 0.05, 0.08, 0.06, 0.03, 0.02], r2), H = [];
    for (const s of [1, -1]) { H.push(s > 0 ? m : flip(m)); for (const c of claws(CLAW, s, n)) H.push(c); }
    A.panel(B, M.paint, E.ring, H.map(th), (q) => E.at(q), [0, 0, 1], [0.095, 0.26]);
    for (const s of [1, -1]) {
      const L = s > 0 ? m : flip(m); A.mouth(B, E, L, 0.20, C, { cell: 0.0210, sunk: 0.085, rim: C.carbon, w: 0.026, k: 5 }); light(B, E, CLAW, s, M.front, C, 1);
      // two shelves and a post in the mouth
      for (const [y0, y1, d] of [[0.170, 0.178, -0.030], [0.208, 0.218, -0.040]]) A.rod(B, C.carbon, [0.10, 0.28, 0.46, 0.63].map((x, i) => E.on(s * x, lerp(y0, y1, i / 3), d)), [0.075, 0.007], { n: 6, k: 4, up: [0, 1, 0.12], square: 5 });
      A.rod(B, C.carbon, [[0.350, 0.266], [0.332, 0.200], [0.300, 0.126]].map((q) => E.on(s * q[0], q[1], -0.070)), [0.014, 0.080], { n: 5, k: 6, up: [s * 0.3, 0, 1] });
      // a canard, and the end of the splitter turned up
      { const p = sec(2.16).pts, x = p[P.F][0], y = 0.255, f = (z, o, h) => V(s * (sec(z).pts[P.F][0] + o), y + h, z + sweep(x, z)), a = f(2.28, -0.004, 0), b = f(1.98, -0.004, 0.045), c = f(2.02, 0.085, 0.066), d = f(2.20, 0.060, 0.022); B.quad(C.carbon, a, b, c, d, [0, 1, 0]); B.quad(C.carbon, add(a, [0, -0.007, 0]), add(b, [0, -0.007, 0]), add(c, [0, -0.007, 0]), add(d, [0, -0.007, 0]), [0, -1, 0]); A.rod(B, C.carbon, [a, d, c, b].map((q) => add(q, [0, -0.0035, 0])), 0.008, { n: 3, k: 4 }); }
    }
    A.lip(B, S, sec, C.carbon, C.accent, { mid: 0.075, side: 0.085, wide: 0.030, thick: 0.015 });
    for (const s of [1, -1]) { const z = 2.30, x = sec(z).pts[P.Lip][0] + 0.050, o = V(s * x, S.yB + S.noseLift, z + sweep(x, z) + 0.02), b = add(o, [s * 0.055, 0, -0.26]); B.quad(C.carbon, add(o, [0, -0.012, 0]), add(b, [0, -0.012, 0]), add(b, [s * 0.006, 0.085, 0.02]), add(o, [0, 0.026, 0]), [s, 0, 0.3]); B.quad(C.carbon, add(o, [-s * 0.007, -0.012, 0]), add(b, [-s * 0.007, -0.012, 0]), add(b, [-s * 0.001, 0.085, 0.02]), add(o, [-s * 0.007, 0.026, 0]), [-s, 0, -0.3]); A.rod(B, C.accent, [add(o, [-s * 0.003, 0.026, 0]), add(b, [s * 0.003, 0.085, 0.02]), add(b, [-s * 0.003, -0.012, 0])], 0.008, { raw: true, k: 4 }); }
    // the chin wears no paint: a mask of carbon round the mouths, a finger thick at its edge
    { const h = [[0.115, 0.306], [0.250, 0.312], [0.400, 0.284], [0.560, 0.262], [0.690, 0.272], [0.748, 0.300], [0.764, 0.220], [0.750, 0.116]], R = h.concat(flip(h), []), at = (q) => E.at(q, 0.009); A.panel(B, C.carbon, th(R), H.filter((q, i) => i % 4 === 0).map(th), at, [0, 0, 1], [0.11, 0.3]); A.rod(B, C.carbon, R.map((q) => E.on(q[0], q[1], 0.003)), 0.014, { closed: true, raw: true, k: 5, up: [0, 0, 1] }); for (const s of [1, -1]) A.rod(B, C.accent, h.slice(0, 6).map((q) => E.on(s * q[0], q[1] + 0.006, 0.0105)), 0.005, { n: 12, k: 4 }); }
    // the air of the mouth comes out on the hood: a ramp of carbon, a rib of paint over its middle
    { const q = (z, k, s, h) => { const o = sec(z).pts, i = k < 1 ? P.R1 : P.R2, a = o[i], c = o[i + 1], t = k < 1 ? k : k - 1, x = lerp(a[0], c[0], t); return V(s * x, lerp(a[1], c[1], t) + (h || 0), z + sweep(x, z)); }, Z = [DUCT.z1, 1.70, 1.60, DUCT.z0], dep = [-0.110, -0.085, -0.045, -0.002];
      for (const s of [1, -1]) { for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) B.quad(C.carbon, q(Z[i], k, s, dep[i]), q(Z[i], k + 1, s, dep[i]), q(Z[i + 1], k + 1, s, dep[i + 1]), q(Z[i + 1], k, s, dep[i + 1]), [0, 1, -0.3]); for (let i = 0; i < 3; i++) B.quad(C.dark, q(Z[i], 0, s), q(Z[i + 1], 0, s), q(Z[i + 1], 0, s, dep[i + 1]), q(Z[i], 0, s, dep[i]), [-s, 0, 0]); for (let k = 0; k < 2; k++) B.quad(C.deep, q(DUCT.z1, k, s), q(DUCT.z1, k + 1, s), q(DUCT.z1, k + 1, s, -0.11), q(DUCT.z1, k, s, -0.11), [0, 0, -1]); A.rod(B, C.carbon, [q(DUCT.z0, 0, s, 0.002), q(DUCT.z1, 0, s, 0.002), q(DUCT.z1, 1, s, 0.002), q(DUCT.z1, 1.94, s, 0.002)], 0.010, { raw: true, k: 4 }); for (const k of [0.55, 1.2]) A.rod(B, C.carbon, [q(DUCT.z1 - 0.01, k, s, -0.050), q(1.66, k, s, -0.028), q(DUCT.z0 + 0.01, k, s, -0.002)], [0.006, 0.050], { n: 3, k: 4, up: [0, 1, 0], square: 5 }); }
      A.rod(B, M.paint, [1.815, 1.70, 1.60, 1.485].map((z) => { const p = sec(z).pts[P.RC]; return V(0, p[1] - 0.004, z); }), [0.050, 0.014], { n: 6, k: 6, half: true, square: 3 }); }
    // the badge on the beak: a talon in a shield, enamel and gold
    { const o = E.on(0, 0.402, 0.002), nn = unit([0, 0.62, 0.78]), u = unit([0, 0.78, -0.62]), at = (x, y, h) => add(add(add(o, [1, 0, 0], x), u, y), nn, h), Q = [[-0.024, 0.026], [0.024, 0.026], [0.024, -0.002], [0.014, -0.022], [0, -0.033], [-0.014, -0.022], [-0.024, -0.002]]; B.poly(C.gold, Q, null, (q) => at(q[0], q[1], 0.0085), nn); B.poly(C.enamel, Q.map((q) => [q[0] * 0.86, q[1] * 0.86]), null, (q) => at(q[0], q[1], 0.0095), nn); A.rod(B, C.gold, Q.map((q) => at(q[0], q[1], 0.004)), 0.008, { closed: true, raw: true, k: 4 }); if (!phone) for (const x of [-0.010, 0.001, 0.012]) A.rod(B, C.gold, [at(x - 0.004, 0.015, 0.0105), at(x + 0.002, 0.000, 0.0105), at(x - 0.003, -0.016, 0.0105)], (t) => [0.0045 * (1 - 0.7 * Math.abs(t * 2 - 1)), 0.002], { n: 4, k: 4, up: nn }); }
  }
  // the main beam: two eyes under the edge of the wing
  function lamp(B, S, sec, M, C, s) {
    const { at, out } = pocket(B, S, sec, s, LAMP, 0.070, { wall: C.dark, floor: C.deep, lens: C.lens, rim: null }); for (const u of [-0.065, 0.045]) { const o = at(u, -0.004, -0.052), look = unit([s * 0.10, 0.10, 1]); const m = phone ? 8 : 16; B.lathe(C.bright, o, look, [[0.030, -0.02], [0.037, 0.014], [0.033, 0.018], [0.026, -0.006], [0.015, -0.014]], m, true); B.disc(M.front, add(o, look, -0.010), look, 0.0155, m, 0.012); A.rod(B, M.front, Array.from({ length: m }, (e, i) => { const a = i / m * 6.28319, u = unit(cross(look, [0, 1, 0])), w = cross(u, look); return add(add(add(o, look, 0.0185), u, Math.cos(a) * 0.0345), w, Math.sin(a) * 0.0345); }), 0.0042, { closed: true, raw: true, k: 4 }); } A.rod(B, C.carbon, [at(-0.128, 0.030, -0.026), at(0, 0.034, -0.012), at(0.128, 0.030, -0.018)], [0.016, 0.010], { n: 4, k: 4, up: out });
  }
  /* ---- THE SIDE. The door's shoulder goes on as a blade; under it the skin stays with the tub, and a hole one could
     put a child in goes back to the radiators. The floor stands out under it all from wheel to wheel. */
  function side(B, S, sec, M, C, s) {
    const H = SLOT, side_ = [s, 0, 0], n = phone ? 3 : 7, T = (k) => lerp(5.0, 7.0, k / n), sk = A.skinAt(S, sec, s), at = (z, t, d) => { const q = sk.at(z, t); return V(q[0] - s * (d || 0), q[1], q[2]); }, dep = (z) => 0.010 + 0.235 * ease((H.z1 - z) / 0.42), Z = [H.z1, -0.60, -0.72, -0.82, H.z0], F = Z.map((z) => { const L = []; for (let k = 0; k <= n; k++) L.push(at(z, T(k), dep(z))); return L; });
    B.skin(C.dark, F, () => [s, 0, 0.2]); for (const t of [5, 7]) for (let i = 0; i + 1 < Z.length; i++) B.quad(t === 5 ? C.carbon : C.dark, at(Z[i], t), at(Z[i + 1], t), at(Z[i + 1], t, dep(Z[i + 1])), at(Z[i], t, dep(Z[i])), [0, t === 5 ? 1 : -1, 0]);
    { const L = [], D = []; for (let k = 0; k <= n; k++) { L.push(at(H.z0, T(k))); D.push(at(H.z0, T(k), 0.245)); } for (let k = 0; k < n; k++) B.quad(C.deep, L[k], L[k + 1], D[k + 1], D[k], [0, 0, 1]); comb(B, C.rib, L.concat(D.slice().reverse()).map((q) => [q[0], q[1]]), phone ? 0.055 : 0.0215, 0.0042, (q) => V(q[0], q[1], H.z0 + 0.028), 0, [0, 0, 1]); A.rod(B, M.paint, L.map((q) => add(q, [-s * 0.008, 0, 0.004])), 0.024, { raw: true, k: 6 }); }
    // the shelf that parts hot air from cold, an edge of colour on it
    { const L = [-0.545, -0.65, -0.78, -0.89].map((z) => at(z, 6.02, 0.018)); A.rod(B, C.carbon, L.map((q) => add(q, [-s * 0.045, 0, 0])), [0.110, 0.009], { n: 8, k: 4, up: [0, 1, 0], square: 5 }); A.rod(B, C.accent, L.map((q) => add(q, [s * 0.010, 0.001, 0])), 0.0085, { n: 8, k: 4 }); }
    // the floor: a plank of carbon as wide as the wheels, its edge turned up, a fin at the rear tyre
    { const Y = S.yB + 0.004, G = [0.925, 0.55, 0.10, -0.40, -0.80, -0.955], X = [0.985, 0.985, 0.975, 0.985, 1.000, 1.005], R = G.map((z, i) => { const x = sec(z).pts[P.Lip][0] - 0.03, y = Y + 0.020 * ease(-z); return [V(s * x, y - 0.012, z), V(s * X[i], y - 0.012, z), V(s * (X[i] + 0.006), y + 0.004, z), V(s * (X[i] - 0.006), y + 0.032, z), V(s * (X[i] - 0.016), y + 0.006, z), V(s * x, y + 0.004, z)]; });
      for (const [a, b, d] of [[0, 1, [0, -1, 0]], [1, 3, side_], [3, 4, [-s, 0.4, 0]], [4, 5, [0, 1, 0]]]) B.skin(C.carbon, R.map((r) => r.slice(a, b + 1)), () => d); A.rod(B, C.accent, R.map((r) => add(r[3], [0, 0.001, 0])), 0.006, { n: 12, k: 4 });
      const a = V(s * 0.985, Y + 0.020, -0.66), b = V(s * 0.995, Y + 0.235, -0.965), c = V(s * 0.995, Y + 0.020, -0.965); for (const e of [0, 0.007]) B.tri(C.carbon, add(a, [-s * e, 0, 0]), add(b, [-s * e, 0, 0]), add(c, [-s * e, 0, 0]), e ? [-s, 0, 0] : side_); A.rod(B, C.accent, [a, add(mixV(a, b, 0.5), [0, 0.014, 0]), b, c], 0.0085, { n: 6, k: 4 }); }
    // a leaf behind the front wheel lets the arch breathe
    { const z = 0.93; for (let i = 0; i < 3; i++) { const y = 0.30 + i * 0.075, x = sec(z).pts[P.F][0]; A.rod(B, C.carbon, [V(s * (x + 0.006), y, z - 0.022), V(s * (x + 0.012), y + 0.018, z - 0.085)], [0.040, 0.006], { n: 1, k: 4, up: [0, 1, 0], square: 5 }); } }
    // the mirror: a blade on a long thin arm
    { const z = 0.74, p = sec(z).pts, x = p[P.G0][0], y = p[P.G0][1], o = V(s * (x + 0.205), y + 0.120, z - 0.01); A.rod(B, C.carbon, [V(s * (x - 0.01), y - 0.002, z + 0.06), V(s * (x + 0.09), y + 0.075, z + 0.045), add(o, [-s * 0.06, -0.010, 0.02])], [0.040, 0.009], { n: 6, k: 6 }); const R = [[0.075, 0.10], [0.060, 0.60], [0.030, 0.90], [-0.020, 1], [-0.045, 0.94]].map(([d, k]) => { const L = [], m = phone ? 6 : 12; for (let j = 0; j < m; j++) { const t = j / m * 6.2832, c = Math.cos(t), e = Math.sin(t); L.push(V(o[0] + s * Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 0.092 * k, o[1] + Math.sign(e) * Math.pow(Math.abs(e), 0.6) * 0.036 * k + c * 0.010, o[2] + d - c * 0.016)); } return L; }); A.grid(B, M.paint, R, true, () => o); const g = R[4], c = add(o, [0, 0, -0.040]); for (let j = 0; j < g.length; j++) B.tri(C.mirror, c, g[j], g[(j + 1) % g.length], [0, 0, -1]); }
  }
  /* ---- THE ROOF: a mouth over the driver's head, and out of its back the fin */
  function fin(B, S, sec, M, C) {
    const y = (z) => sec(z).pts[P.RC][1], n = phone ? 5 : 10, ring = (z, w, h, k) => { const L = [], o = y(z) - 0.010; for (let j = 0; j <= n; j++) { const a = Math.PI * j / n, c = Math.cos(a), e = Math.sin(a); L.push(V(Math.sign(c) * Math.pow(Math.abs(c), 0.62) * w * (k || 1), o + Math.pow(e, 0.62) * h * (k || 1) + (k ? 0.006 : 0), z)); } return L; };
    const R = [[-0.030, 0.150, 0.098], [-0.14, 0.150, 0.104], [-0.32, 0.136, 0.106], [-0.55, 0.108, 0.108], [-0.85, 0.066, 0.112], [-1.15, 0.030, 0.116], [-1.40, 0.010, 0.120]].map((q) => ring(...q)); B.skin(M.paint, R, (q) => [q[0] * 8, 0.6, 0]);
    { const a = R[0], b = ring(-0.045, 0.150, 0.098, 0.86), c = ring(-0.26, 0.150, 0.098, 0.60); for (let j = 0; j < n; j++) { B.quad(C.accent, a[j], a[j + 1], b[j + 1], b[j], [0, 0, 1]); B.quad(C.dark, b[j], b[j + 1], c[j + 1], c[j], sub(V(0, y(-0.1) + 0.03, -0.15), mixV(b[j], c[j + 1], 0.5))); } B.poly(C.deep, c.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], -0.26), [0, 0, 1]); B.quad(C.dark, b[0], b[n], c[n], c[0], [0, 1, 0]); if (!phone) A.rod(B, C.carbon, [V(0, y(-0.05) + 0.076, -0.052), V(0, y(-0.05) - 0.006, -0.052)], [0.010, 0.06], { n: 1, k: 4, up: [0, 0, 1] }); }
    // the fin itself: a plate of carbon, its back edge raked
    { const top = (z) => lerp(1.232, 1.196, clamp((-0.70 - z) / 1.35, 0, 1)), Z = [-0.72, -0.95, -1.20, -1.45, -1.70, -1.88], up = Z.map((z) => V(0, top(z), z)), lo = Z.map((z) => V(0, y(z) - 0.004, z)); up.push(V(0, 1.150, -2.02)); lo.push(V(0, y(-2.18) + 0.006, -2.18)); for (const s of [1, -1]) B.skin(C.carbon, [0, 0.5, 1].map((k) => up.map((u, i) => add(mixV(u, lo[i], k), [s * (0.003 + 0.005 * k), 0, 0]))), () => [s, 0, 0]); A.rod(B, C.carbon, up.concat([lo[6]]), 0.0075, { raw: true, k: 4 }); const w = [-1.52, -1.66, -1.80]; for (const s of [1, -1]) w.forEach((z, i) => { const h = 0.105 - i * 0.012; A.rod(B, C.accent, [V(s * 0.0085, 1.165, z), V(s * 0.0085, 1.165 - h * 0.5, z - 0.040), V(s * 0.0095, 1.165 - h, z - 0.050)], (t) => [0.016 * Math.sin(Math.PI * lerp(0.08, 0.92, t)), 0.002], { n: 4, k: 4, up: [s, 0, 0] }); }); }
  }
  /* ---- THE ENGINE under slats of carbon, open to the sky */
  function deck(B, S, sec, M, C) {
    const q = (z, t, s, h) => { const p = sec(z).pts, i = Math.min(P.RC - 1, Math.floor(t)), a = p[i], b = p[i + 1], k = t - i; return V(s * lerp(a[0], b[0], k), lerp(a[1], b[1], k) + (h || 0), z); }, Z = [WELL.z1, -1.2, -1.4, -1.6, WELL.z0];
    for (const s of [1, -1]) { A.rod(B, C.carbon, [q(WELL.z1, 12.8, s, 0.002), q(WELL.z1, 12, s, 0.002)].concat(Z.map((z) => q(z, 11, s, 0.002)), [q(WELL.z0, 12, s, 0.002), q(WELL.z0, 12.8, s, 0.004)]), [0.024, 0.012], { n: 20, k: 4, square: 4 }); for (let i = 0; i < (phone ? 3 : 6); i++) { const z = -1.09 - i * (phone ? 0.27 : 0.135); A.rod(B, C.carbon, [0.02, 0.7, 1.86].map((k) => q(z - 0.030 * k, 11 + k, s, 0.004 + 0.008 * Math.sin(k * 1.6))), [0.044, 0.006], { n: 3, k: 4, up: [0, 1, -0.95], square: 5 }); } }
  }
  function well(B, S, sec, C) { const y0 = 0.36, T = [WELL.z1, -1.4, WELL.z0].map((z) => { const p = sec(z).pts; return [p[P.R1][0], p[P.R1][1] - 0.012, z]; }), up = T.map((q) => V(q[0], q[1], q[2])).concat(T.slice().reverse().map((q) => V(-q[0], q[1], q[2]))), lo = up.map((q) => V(q[0], y0, clamp(q[2], WELL.z0 + 0.02, WELL.z1 - 0.02))); B.wall(C.deep, up, lo, V(0, 0.7, -1.4)); B.quad(C.deep, V(-0.5, y0, WELL.z0), V(0.5, y0, WELL.z0), V(0.5, y0, WELL.z1), V(-0.5, y0, WELL.z1), [0, 1, 0]); }

  /* ---- THE TAIL. Not much of one: a frame of paint, the claw in red, a net with two pipes in it; under it the floor
     climbs out from between the wheels, taller than a man's forearm is long. */
  function tail(B, S, sec, M, C) {
    const E = A.end(S, sec, -1, 0.022), back = [0, 0, -1], p = sec(-2.36).pts, yt = p[P.RC][1], yb = p[P.C0][1], n = phone ? 2 : 6, H = round([[0.440, yb + 0.055], [0.500, yt - 0.105], [0.440, yt - 0.060], [-0.440, yt - 0.060], [-0.500, yt - 0.105], [-0.440, yb + 0.055]], 0.03, phone ? 1 : 3), HH = [H.map((q) => E.of(q[0], q[1]))]; for (const s of [1, -1]) for (const c of claws(SCAR, s, n)) HH.push(c.map((q) => E.of(q[0], q[1])));
    A.panel(B, M.paint, E.ring, HH, (q) => E.at(q), back, [0.13, 0.40]); for (const s of [1, -1]) light(B, E, SCAR, s, M.tail, C, -1); A.mouth(B, E, H, 0.16, C, { cell: 0.0230, sunk: 0.030, rim: C.carbon, w: 0.012, k: 4 });
    // the pipes: high in the middle, side by side, the iron blue
    for (const x of [-0.078, 0.078]) { const o = V(x, 0.660, -2.400), m = phone ? 10 : 18; B.lathe(C.blue, o, back, [[0.058, -0.12], [0.060, -0.03]], m); B.lathe(C.heat, o, back, [[0.060, -0.03], [0.062, 0.030], [0.057, 0.034]], m); B.lathe(C.steel, o, back, [[0.057, 0.034], [0.052, -0.08]], m, true); B.disc(C.deep, add(o, back, -0.075), back, 0.053, 10); }
    { const f = round([[-0.165, 0.590], [0.165, 0.590], [0.185, 0.660], [0.150, 0.732], [-0.150, 0.732], [-0.185, 0.660]], 0.03, phone ? 1 : 3); B.sheet ? A.rod(B, C.carbon, f.map((q) => V(q[0], q[1], -2.398)), [0.012, 0.030], { closed: true, raw: true, k: 4, up: back }) : 0; }
    // the rain light: a slot of red standing in the middle of the floor's mouth
    B.bar(C.carbon, V(0, yb - 0.045, -2.392), V(0, yb + 0.032, -2.392), 0.052, 0.030, back); B.bar(M.tail, V(0, yb - 0.036, -2.410), V(0, yb + 0.024, -2.410), 0.030, 0.010, back);
    // the floor: from the axle up to the tail, and out behind it
    { const xs = [-0.86, -0.6, -0.3, 0, 0.3, 0.6, 0.86], F = [[-1.70, 0.098], [-1.90, 0.130], [-2.15, 0.225], [-2.36, 0.325], [-2.435, 0.360]].map(([z, y]) => xs.map((x) => V(x * (z < -2 ? 0.95 : 1), y, z))); B.skin(C.carbon, F, () => [0, -1, -0.8]); B.skin(C.carbon, F.slice(2).map((r) => r.map((q) => add(q, [0, 0.010, 0]))), () => [0, 1, 0.8]); A.rod(B, C.carbon, F[4].map((q) => add(q, [0, 0.005, 0])), [0.018, 0.016], { raw: true, k: 4, square: 5 });
      const V_ = phone ? [-0.80, -0.34, 0.34, 0.80] : [-0.81, -0.60, -0.38, -0.16, 0.16, 0.38, 0.60, 0.81]; for (const x of V_) { const out = Math.abs(x) > 0.7, y0 = out ? 0.088 : 0.118, L = [V(x, 0.105, -1.74), V(x, 0.140, -1.95), V(x, 0.238, -2.18), V(x, 0.358, -2.430), V(x * 1.01, lerp(y0, 0.37, 0.40), -2.462), V(x * 1.01, y0, -2.375), V(x, y0 - 0.012, -2.0), V(x, 0.082, -1.78)]; for (const e of [1, -1]) B.poly(C.carbon, L.map((q) => [q[2], q[1]]), null, (q) => V(x + e * 0.0035, q[1], q[0]), [e, 0, 0]); A.rod(B, C.carbon, L.slice(3, 7), 0.008, { raw: true, k: 4 }); } }
    // between the skin's edge and the floor: a board on its edge
    for (const s of [1, -1]) B.skin(C.carbon, [-2.345, -2.20, -2.05, -1.90, -1.775].map((z) => { const q = sec(z).pts[P.Lip], y = lerp(0.108, 0.325, ease((-1.74 - z) / 0.62)); return [V(s * (q[0] + 0.006), q[1] + 0.010, z + sweep(q[0], z)), V(s * 0.835, Math.min(q[1], y) - 0.004, z)]; }), () => [s, -0.1, -0.2]);
    // the mudguard's edge
    for (const s of [1, -1]) { const L = [-2.34, -2.20, -2.05, -1.90, -1.775].map((z) => { const q = sec(z).pts[P.Lip]; return V(s * (q[0] + 0.030), q[1] + 0.006, z + sweep(q[0], z)); }); A.rod(B, C.carbon, L, [0.050, 0.012], { n: 6, k: 4, square: 5 }); }
  }
  /* ---- THE WING, on two swans' necks. The plane stands still; the flap behind it is its own piece. */
  const FLAP = [0, 1.128, -2.415];
  function wing(B, S, sec, M, C) {
    const n = phone ? 6 : 14, L = [], h = 1.066; for (let i = 0; i <= n; i++) { const x = lerp(-0.86, 0.86, i / n), e = Math.abs(x) / 0.86; L.push({ o: V(x, h - 0.018 * ease((e - 0.45) / 0.5) + 0.012, -2.090 - 0.030 * e * e), c: 0.300 - 0.03 * e * e, t: 0.036, a: 0.10 + 0.08 * (1 - ease((e - 0.3) / 0.4)), camber: 0.020 }); } A.foil(B, C.carbon, C.carbon, L, 7);
    for (const s of [1, -1]) {
      const y0 = sec(-1.98).pts[P.G1], a = [V(s * 0.34, 0.80, -1.93), V(s * 0.34, 0.93, -1.975), V(s * 0.34, 1.055, -2.030), V(s * 0.34, 1.118, -2.115), V(s * 0.34, 1.092, -2.215)]; void y0; A.rod(B, C.bright, a, (t) => [0.013, 0.105 - 0.055 * t], { n: 12, k: 6, up: (t) => (t > 0.7 ? [0, 1, -0.4] : [0, 0.35, 1]), square: 4 });
      const x = s * 0.868, Q = [[-2.03, 1.080], [-2.09, 1.125], [-2.46, 1.225], [-2.565, 1.215], [-2.540, 1.060], [-2.440, 0.930], [-2.300, 0.905], [-2.160, 0.985]]; for (const e of [1, -1]) B.poly(e === s ? M.paint : C.carbon, Q, null, (q) => V(x + e * 0.005, q[1], q[0]), [e, 0, 0]); A.rod(B, C.carbon, Q.map((q) => V(x, q[1], q[0])), 0.0115, { closed: true, raw: true, k: 4 }); if (!phone) for (let i = 0; i < 3; i++) { const z = -2.24 - i * 0.075; A.rod(B, C.accent, [V(x + s * 0.0058, 1.105, z + 0.02), V(x + s * 0.0058, 1.055, z - 0.010), V(x + s * 0.0058, 0.985, z - 0.012)], (t) => [0.022 * Math.sin(Math.PI * lerp(0.08, 0.92, t)), 0.002], { n: 4, k: 4, up: [s, 0, 0] }); }
    }
  }
  function flap(M, C) { const B = new Bench(), n = phone ? 3 : 8, L = []; for (let i = 0; i <= n; i++) L.push({ o: V(lerp(-0.855, 0.855, i / n), FLAP[1], FLAP[2] + 0.020), c: 0.130, t: 0.022, a: 0.46, camber: 0.008 }); A.foil(B, C.carbon, C.carbon, L, 5); const g = new THREE.Group(); g.name = "artiglio_flap"; g.position.set(FLAP[0], FLAP[1], FLAP[2]); B.hang(g, null, FLAP); return g; }
  function seams(B, S, sec, M, C) {
    for (const s of [1, -1]) { seam(B, S, sec, M, C, s, [[1.715, P.R + 0.4], [1.72, P.F], [1.73, P.M], [1.742, P.S - 0.30], [1.750, P.S - 0.08]]); seam(B, S, sec, M, C, s, [[-1.78, P.F], [-1.84, P.M], [-1.93, P.S], [-1.96, P.G0]]); seam(B, S, sec, M, C, s, [[-1.18, P.S + 0.25], [-1.18, P.S + 0.55], [-1.34, P.S + 0.55], [-1.34, P.S + 0.25], [-1.18, P.S + 0.25]]); }
  }

  /* ---- THE COCKPIT. The tub is the furniture: bare weave, suede where a body touches it, belts of five points.
     Over the dials twelve lamps in a row that fill up with the revolutions. */
  const LEDS = [[0, 5], [5, 9], [9, 12]];
  function cockpit(I, C) {
    const B = new Bench(), g = new THREE.Group(), W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.08, me = [0, 0, -1], up = [0, 1, 0], D = I.cluster.dials, xs = phone ? [-1, -0.4, 0.1, 1] : [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1], at = (x, y, d) => V(x * hw, y + 0.022 * x * x, fz + d - 0.050 * (1 - x * x));
    B.skin(C.suede, [[yd + 0.002, 0.120], [yd + 0.008, 0.030], [yd - 0.008, -0.030]].map(([y, d]) => xs.map((x) => at(x, y, d))), () => [0, 1, -0.2]); B.skin(C.carbon, [[yd - 0.008, -0.030], [yd - 0.052, -0.052], [yd - 0.090, -0.030], [yd - 0.108, 0.030]].map(([y, d]) => xs.map((x) => at(x, y, d))), (q) => [0, q[1] > yd - 0.05 ? 0.2 : -0.4, -1]); A.rod(B, C.accent, xs.map((x) => at(x, yd - 0.010, -0.033)), 0.005, { raw: true, k: 4 });
    // the pod over the dials, the lamps in its brow
    { const cx = (D[0].x + D[1].x) / 2, y = D[0].y, z = D[0].z, n = phone ? 6 : 12, a = [], b = []; for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, x = Math.cos(t), h = Math.pow(Math.sin(t), 0.45); a.push(V(cx + Math.sign(x) * Math.pow(Math.abs(x), 0.6) * 0.178, y - 0.010 + h * 0.074, z - 0.004)); b.push(V(cx + Math.sign(x) * Math.pow(Math.abs(x), 0.6) * 0.188, y - 0.004 + h * 0.082, z - 0.066)); } B.skin(C.suede, [a, b], (q) => sub(q, V(cx, y, q[2]))); B.skin(C.dark, [a, b].map((L) => L.map((q) => V(lerp(cx, q[0], 0.985), q[1] - 0.003, q[2]))), (q) => sub(V(cx, y, q[2]), q)); A.rod(B, C.carbon, b, 0.007, { raw: true, k: 4 });
      B.bar(C.dark, V(cx - 0.135, y + 0.0655, z - 0.052), V(cx + 0.135, y + 0.0655, z - 0.052), 0.016, 0.010, me); LEDS.forEach(([i0, i1], k) => { const Q = new Bench(), m = lamps()[k]; for (let i = i0; i < i1; i++) { const x = cx + 0.121 - i * 0.022; Q.disc(m, V(x, y + 0.0655, z - 0.0585), me, 0.0062, 8, 0.003); B.disc(C.off, V(x, y + 0.0655, z - 0.0575), me, 0.0062, 8, 0.001); } const l = new THREE.Group(); l.name = "led" + k; l.visible = false; Q.hang(l); g.add(l); }); }
    for (const x of [0.90, -0.90, -0.52]) { const c = at(x, yd - 0.052, -0.052); B.lathe(C.carbon, c, me, [[0.040, -0.01], [0.040, 0.012], [0.031, 0.014], [0.030, 0]], phone ? 10 : 18); B.disc(C.deep, add(c, me, 0.002), me, 0.031, 12); for (let i = 0; i < 3; i++) { const t = i * 1.0472 + 0.5; B.bar(C.steel, add(c, [Math.cos(t) * -0.029, Math.sin(t) * -0.029, -0.008]), add(c, [Math.cos(t) * 0.029, Math.sin(t) * 0.029, -0.008]), 0.004, 0.006, me); } }
    // two paddles as long as a hand
    for (const s of [1, -1]) { const t = W.rake, q = (u, v, d) => V(W.x + s * u, W.y + v * Math.cos(t) + d * Math.sin(t), W.z + v * Math.sin(t) + d * Math.cos(t)); A.rod(B, C.carbon, [q(0.080, 0.000, 0.045), q(0.120, 0.030, 0.045), q(0.132, 0.105, 0.040)], [0.032, 0.005], { n: 5, k: 4, up: me, square: 5 }); }
    // the bridge: a bare spar, six switches under guards, a dial to choose how brave one is
    { const R = [[fz - 0.02, yd - 0.150], [fz - 0.20, yd - 0.265], [fz - 0.50, yd - 0.365], [fz - 0.84, yd - 0.385]], x = 0.075, L = A.line(R, phone ? 5 : 12), top = L.map((o) => [-1, -0.8, 0.8, 1].map((k) => V(k * x, o[1] - (Math.abs(k) > 0.9 ? 0.012 : 0), o[0]))); B.skin(C.carbon, top, () => [0, 1, -0.5]); for (const s of [1, -1]) B.skin(C.carbon, L.map((o) => [V(s * x, o[1] - 0.012, o[0]), V(s * x * 0.82, o[1] - 0.085, o[0])]), () => [s, 0, 0]);
      const on = (t, X, h) => { const q = A.through(R, t * 3, false); return V(X, q[1] + h, q[0]); }; for (let i = 0; i < 6; i++) { const o = on(0.26 + (i > 2 ? 0.075 : 0), -0.044 + (i % 3) * 0.044, 0.002); B.bar(i === 2 ? C.accent : C.steel, o, add(o, [0, 0.022, -0.010]), 0.008, 0.008, [1, 0, 0]); for (const s of [1, -1]) A.rod(B, C.steel, [add(o, [s * 0.013, -0.002, 0.012]), add(o, [s * 0.013, 0.022, 0.002]), add(o, [s * 0.013, -0.002, -0.020])], 0.004, { n: 5, k: 4 }); } { const o = on(0.50, 0, 0.002), n = unit([0, 1, -0.38]); B.lathe(C.accent, o, n, [[0.030, -0.004], [0.030, 0.012], [0.024, 0.020], [0, 0.021]], phone ? 10 : 18); for (let i = 0; i < 8 && !phone; i++) { const a = -2 + i * 0.57; B.disc(C.steel, add(o, [Math.sin(a) * 0.042, 0, Math.cos(a) * 0.042]), n, 0.003, 6, 0.002); } } for (let i = 0; i < 3; i++) { const o = on(0.70, (i - 1) * 0.044, 0.003), n = unit([0, 1, -0.2]); B.lathe(C.steel, o, n, [[0.017, -0.003], [0.017, 0.005], [0.013, 0.006]], 12); B.disc(i === 1 ? C.red : C.dark, add(o, n, 0.005), n, 0.013, 12, 0.003); } }
    // the seats: suede over a shell one can see at the shoulders; five belts and a buckle
    for (const q of I.seatLayout.seats) { const T = 0.2, a = (y, d, u) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)), nb = [0, Math.sin(T), Math.cos(T)]; for (const u of [-0.075, 0.075]) { A.rod(B, C.red, [a(0.60, 0.030, u * 0.9), a(0.54, 0.075, u), a(0.36, 0.082, u * 0.8), a(0.13, 0.090, u * 0.25)], [0.046, 0.004], { n: 8, k: 4, up: nb, square: 6 }); B.bar(C.steel, a(0.30, 0.088, u * 0.62 - 0.026), a(0.30, 0.088, u * 0.62 + 0.026), 0.030, 0.006, nb); } for (const s of [1, -1]) A.rod(B, C.red, [V(q.x + s * 0.21, q.cushionY + 0.055, q.z - 0.10), V(q.x + s * 0.12, q.cushionY + 0.075, q.z - 0.075), a(0.10, 0.100, s * 0.03)], [0.046, 0.004], { n: 5, k: 4, up: [0, 0.8, 0.6], square: 6 }); { const o = a(0.115, 0.100, 0); B.lathe(C.steel, o, nb, [[0.030, -0.01], [0.031, 0.008], [0.022, 0.011]], 14); B.disc(C.red, add(o, nb, 0.010), nb, 0.021, 12, 0.003); }
      const s = q.side || Math.sign(q.x), X = s * (hw + 0.010); A.rod(B, C.red, [V(X, I.beltY - 0.085, q.z + 0.22), V(X - s * 0.024, I.beltY - 0.125, q.z + 0.13), V(X, I.beltY - 0.160, q.z + 0.03)], [0.026, 0.004], { n: 6, k: 4, up: [-s, 0, 0], square: 6 }); }
    B.hang(g); return A.fix(g);
  }
  let LAMPS = null; function lamps() { if (!LAMPS) LAMPS = [0x35ff5a, 0xffc21a, 0xff2a1a].map((c, i) => { const m = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: c }); m.name = "artiglio-led" + i; m._shared = true; return m; }); return LAMPS; }
  // the wheel: cut off above and below, two grips of suede, everything the thumbs need between them
  function yoke(W, k) {
    const r = k.r, T = k.theme.tone, G = [0.42, 0.42, 0.44], A_ = [2.0, 1.55, 0.10], seg = (L, w, h, t) => { for (let i = 0; i + 1 < L.length; i++) W.bar(L[i], L[i + 1], w, h, t); }; void T;
    for (const s of [1, -1]) { const g = [[s * r * 0.80, -r * 0.62, 0], [s * r * 0.97, -r * 0.46, 0], [s * r * 1.01, -r * 0.18, 0], [s * r, r * 0.16, 0], [s * r * 0.97, r * 0.44, 0], [s * r * 0.84, r * 0.60, 0]]; for (let i = 0; i + 1 < g.length; i++) { const a = g[i], b = g[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]); W.put(new THREE.CylinderGeometry(0.0165, 0.0165, d + 0.008, 9), G, k.mtx((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, 0, 0, -Math.atan2(b[0] - a[0], b[1] - a[1]))); } seg([[s * r * 0.84, r * 0.60, 0.002], [s * r * 0.45, r * 0.50, 0.004]], 0.020, 0.022, k.TONE.struct); seg([[s * r * 0.80, -r * 0.62, 0.002], [s * r * 0.40, -r * 0.46, 0.004]], 0.020, 0.022, k.TONE.struct); W.rbox(r * 0.55, 0.040, 0.020, 0.008, s * r * 0.70, 0, 0.004, k.TONE.struct); seg([[s * r * 0.86, r * 0.60, -0.014], [s * r * 0.95, r * 0.50, -0.014]], 0.007, 0.005, A_);
      for (const [x, y, c] of [[0.58, 0.18, [2.2, 0.25, 0.18]], [0.58, -0.18, [0.25, 0.7, 2.2]], [0.32, 0.26, [0.3, 1.8, 0.5]], [0.32, -0.28, A_]]) W.put(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 8), c, k.mtx(s * r * x, r * y, -0.018, Math.PI / 2, 0, 0)); }
    W.rbox(r * 1.06, r * 0.86, 0.030, 0.014, 0, 0, 0.006, k.TONE.struct); W.rbox(r * 0.46, r * 0.30, 0.006, 0.003, 0, r * 0.13, -0.0125, [0.16, 0.20, 0.26]); W.put(new THREE.CylinderGeometry(0.017, 0.017, 0.010, 14), A_, k.mtx(0, -r * 0.20, -0.014, Math.PI / 2, 0, 0)); W.put(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 10), k.TONE.trim, k.mtx(0, -r * 0.20, -0.016, Math.PI / 2, 0, 0));
  }

  /* ---- EIGHT CYLINDERS and what feeds them: both turbines sit in the valley, hot side up; red crackle on the
     heads; the converter over the gearbox with cables as thick as a thumb. +z to the seats. */
  const MOTOR = { kind: "mid8h", draw: function (k, st) {
    const ALU = st > 1 ? 0x4f5256 : 0x84888d, CAST = st > 1 ? 0x33363a : 0x4e5256, RED = st > 1 ? 0x3a1a16 : 0xa32018, HOT = st ? 0x54402f : 0x8d6b44, HV = st > 1 ? 0x6e3a14 : 0xf07800, few = phone;
    k.box("M", CAST, -0.18, 0.18, 0.02, 0.24, -0.27, 0.29, 0.03); k.box("M", CAST, -0.14, 0.14, 0.05, 0.28, -0.72, -0.27, 0.05); if (!few) for (let i = 0; i < 5; i++) k.box("M", ALU, -0.145, 0.145, 0.07 + i * 0.04, 0.078 + i * 0.04, -0.70, -0.30);
    for (const s of [1, -1]) {
      k.push(s * 0.17, 0.20, 0, 0, 1, -s * 0.78); k.box("M", CAST, -0.085, 0.085, 0, 0.16, -0.265, 0.285, 0.01); k.box("D", RED, -0.080, 0.080, 0.16, 0.215, -0.255, 0.275, 0.026); for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.125 + 0.01; k.box("D", 0x16181b, -0.024, 0.024, 0.215, 0.240, z - 0.030, z + 0.030, 0.006); } for (const x of [-0.055, 0.055]) k.relief("M", ALU, x - 0.004, x + 0.004, 0.214, 0.219, -0.23, 0.25); k.pop();
      // a turbine in the valley, its gold blanket, the pipe from it to the cooler at the side
      const z = 0.10; k.cyl("M", HOT, [s * 0.078, 0.400, z - 0.045], [s * 0.078, 0.400, z + 0.020], 0.066, 0.062, 14, 3); k.cyl("M", ALU, [s * 0.078, 0.400, z + 0.040], [s * 0.078, 0.400, z + 0.095], 0.060, 0.066, 14, 3); k.cyl("D", 0x141619, [s * 0.078, 0.400, z + 0.095], [s * 0.078, 0.400, z + 0.120], 0.034, 0.040, 12, 2); k.tube("M", ALU, [[s * 0.120, 0.440, z + 0.070], [s * 0.220, 0.475, z + 0.080], [s * 0.330, 0.400, z + 0.050], [s * 0.360, 0.260, z - 0.02]], 0.026, few ? 6 : 10, few ? 1 : 4); k.tube("M", HOT, [[s * 0.078, 0.400, z - 0.045], [s * 0.076, 0.410, z - 0.16], [s * 0.076, 0.360, -0.34], [s * 0.078, 0.300, -0.60], [s * 0.078, 0.300, -0.80]], 0.036, few ? 7 : 12, few ? 1 : 4);
      k.box("M", ALU, s > 0 ? 0.33 : -0.43, s > 0 ? 0.43 : -0.33, 0.06, 0.28, -0.16, 0.22, 0.01); if (!few) for (let i = 0; i < 9; i++) k.relief("M", CAST, s > 0 ? 0.335 : -0.425, s > 0 ? 0.425 : -0.335, 0.28, 0.284, -0.145 + i * 0.040, -0.130 + i * 0.040);
      for (let i = 0; i < 4; i++) { const q = (i - 1.5) * 0.125 + 0.01; k.tube("M", ALU, [[s * 0.170, 0.360, q], [s * 0.130, 0.330, q], [s * 0.100, 0.290, q]], 0.018, few ? 5 : 8, few ? 1 : 2); }
      k.tube("D", HV, [[s * 0.060, 0.430, -0.44], [s * 0.150, 0.480, -0.36], [s * 0.255, 0.440, -0.10], [s * 0.270, 0.360, 0.20], [s * 0.200, 0.240, 0.34]], 0.0125, few ? 5 : 8, few ? 2 : 4); k.cyl("D", HV, [s * 0.060, 0.415, -0.455], [s * 0.060, 0.440, -0.430], 0.018, 0.018, 8, 2);
    }
    // the converter: a finned box, a yellow plate, orange plugs
    k.box("M", CAST, -0.115, 0.115, 0.335, 0.425, -0.62, -0.42, 0.012, true); for (let i = 0; i < (few ? 4 : 9); i++) k.relief("M", ALU, -0.105 + i * (few ? 0.062 : 0.0245), -0.096 + i * (few ? 0.062 : 0.0245), 0.425, 0.440, -0.61, -0.46); k.box("D", 0xe0b000, -0.030, 0.030, 0.426, 0.430, -0.455, -0.425);
    k.belt([[0, 0.12, 0.060], [0.12, 0.20, 0.036], [-0.12, 0.22, 0.036]], 0.30, 0.02); k.pulley(0, 0.12, 0.297, 0.055); k.pulley(0.12, 0.20, 0.297, 0.032); k.pulley(-0.12, 0.22, 0.297, 0.032);
  } };

  /* ---- THE RIM: one nut; seven talons, each forked, all leaning the way it rolls; dark, the edges cut bright. */
  const WHEEL = { name: "artiglio", fine: true, face: 0.80, lugs: 0, metal: "steel", drilled: true, barrel: 0x1c1e22, hub: 0.20, rise: -0.36, draw: function (k) {
    const { acc, spoke, lathe, pt, rgb, CH, rr, rHub, yH, yF } = k, n = k.phone ? 24 : 36, T = 6.28319, dark = rgb(0x33373d), cut = rgb(0xaeb4ba), side = rgb(0x1f2226), acc_ = rgb(0xe0a400);
    lathe(acc, [pt(k.barrel, yF - 0.022, side, CH.satin), pt(rr * 0.955, yF - 0.004, dark, CH.satin), pt(rr * 0.985, yF + 0.004, dark, CH.satin, true), pt(rr * 0.988, yF + 0.005, acc_, CH.gloss), pt(rr * 1.004, yF + 0.005, acc_, CH.gloss, true), pt(rr * 1.012, yF - 0.002, dark, CH.satin)], n);
    for (let i = 0; i < 7; i++) { const a = i / 7 * T, m = a + 0.16; spoke(acc, { a0: a, a1: m, r0: rHub * 0.8, r1: rr * 0.60, w0: 0.050, w1: 0.036, yf0: yH - 0.004, yf1: yF - 0.012, t: 0.034, sideCol: side, sideCh: CH.satin }, dark, CH.satin); for (const [d, w] of [[0.26, 0.022], [-0.10, 0.016]]) spoke(acc, { a0: m + (d > 0 ? 0.022 : -0.022), a1: m + d, r0: rr * 0.575, r1: rr * 0.965, w0: w, w1: w * 0.72, yf0: yF - 0.012, yf1: yF, t: 0.028, sideCol: side, sideCh: CH.satin }, d > 0 ? cut : dark, d > 0 ? CH.face : CH.satin); }
    lathe(acc, [pt(rHub * 1.02, yH - 0.030, side, CH.satin), pt(rHub * 0.96, yH, dark, CH.satin, true), pt(rHub * 0.66, yH + 0.004, dark, CH.satin, true), pt(rHub * 0.62, yH + 0.030, acc_, CH.gloss), pt(rHub * 0.44, yH + 0.034, acc_, CH.gloss, true), pt(rHub * 0.40, yH + 0.010, side, CH.satin), pt(0, yH + 0.010, side, CH.satin)], k.phone ? 8 : 12);
  } };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1c2025), dark: K.matte(0x0c0e11), off: K.matte(0x23272b), carbon: A.carbon(), bright: K.metal(0xb9bfc5), mirror: K.metal(0x9fb0bf), steel: K.metal(0x8f9499), gold: K.metal(0xc79a3c), heat: K.metal(0xa1764a), blue: K.metal(0x55639a), accent: K.lacquer(0xe0a400), enamel: K.lacquer(0x7d100c), red: K.dye(0xb01512), suede: K.dye(0x26282c), lens: K.lens(), glint: K.glint() };
    if (!phone) return set; if (!slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (trim) slim.deep = slim.rib = slim.dark = trim; return slim;
  }
  let room = null;
  const inside = () => { if (!phone) return mats(); if (!room) { const ink = K.dye(0x0d0f12); room = Object.assign({}, mats(), { deep: ink, rib: ink, dark: ink, off: ink }); } return room; };      // (a phone draws the cockpit's darks with its hides)
  CBZ.carHero.artiglio = {
    wheel: WHEEL, motor: MOTOR, pit: function (I) { return cockpit(I, inside()); },
    well: "artiglio_well", voice: "talon", plateY: 0.300, caliper: 0xe0a400,
    engine: { kind: "mid8h", fit: function (m, z) { m.scale.setScalar(Math.min(1, 0.50 / z.h, 0.90 / z.w)); m.position.set(0, 0.36, -1.42); } },
    cabin: { tone: { struct: [0.36, 0.36, 0.38], door: [0.42, 0.42, 0.45], dash: [0.30, 0.30, 0.32], carpet: [0.26, 0.26, 0.28], head: [0.42, 0.42, 0.44], leather: [0.40, 0.40, 0.43], trim: [1.0, 1.0, 1.02] }, radio: true, seat: [0.52, 0.52, 0.55], insert: [0.36, 0.36, 0.39], seam: [2.0, 1.45, 0.10], wheel: yoke, low: true },
    // the lamps fill with the revolutions and flash at the top; the flap lies down on a fast straight and stands up to brake
    sway: function (pit, car, dt) {
      const F = car._hero, L = F.leds && F.ledsOf === pit ? F.leds : (F.ledsOf = pit, F.leds = [0, 1, 2].map((i) => pit.getObjectByName("led" + i))), r = car.player ? car._rev || 0 : 0; F.blink = ((F.blink || 0) + dt) % 0.14; const top = r > 0.965; for (let i = 0; i < 3; i++) if (L[i]) L[i].visible = r > [0.55, 0.76, 0.90][i] && (!top || F.blink < 0.08);
      const w = F.flapOf === F.root ? F.flap : (F.flapOf = F.root, F.flap = F.root && F.root.getObjectByName("artiglio_flap") || null); if (!w) return; const v = Math.abs(car.v || 0), a = F.v0 == null || dt <= 0 ? 0 : (F.v0 - v) / dt; F.v0 = v; F.hold = a > 6 && v > 12 ? 0.45 : Math.max(0, (F.hold || 0) - dt); const goal = F.hold > 0 ? 0.62 : v > 48 ? -0.42 : 0; F.tip = (F.tip || 0) + (goal - (F.tip || 0)) * Math.min(1, dt * 8); w.rotation.x = F.tip;
    },
    spec: function (S, b) {
      S.sculpt = sculpt; S.wipers = false; S.sweep = sweep; S.soft = true; S.openNose = S.openTail2 = true; S.hoodXk = 0.80; S.hoodLip = 0.90; S.engineLip = 0.42; S.trackHalf = 0.990 - 0.02 - b.WW / 2; S.sillPaint = true;
      S.hoodKeys = [[1.32, 0.715], [1.70, 0.620], [2.05, 0.535]]; S.beltKeys = [[0.30, 0.768], [-0.50, 0.790], [-1.30, 0.800]];
      for (const d of S.doors) d.up = { y: 0.60, z: -0.10, a: 1.02, r: 0.46 };
      S.holes = [LAMP, SLOT, WELL, DUCT]; S.extraStations = phone ? [-0.70, -0.10, 2.10, 2.24] : A.arches(S).concat([-2.28, -2.20, -2.08, -1.96, -1.84, -0.82, -0.72, -0.62, -0.30, -0.18, -0.06, 0.10, 0.24, 0.40, 0.55, 0.70, 0.84, 1.79, 1.88, 1.96, 2.04, 2.12, 2.20, 2.28, 2.33]);
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section, rail = (z) => A.skinAt(S, sec, 1).at(z, 10.45)[1];
      // the tub shows: under a line that climbs from the front wheel to the tail, and all the roof
      const low = flow([[-2.36, 0.40], [-1.36, 0.30], [-0.90, 0.36], [-0.50, 0.33], [0.40, 0.26], [0.94, 0.20], [1.60, 0.12], [2.36, 0.05]]); A.twoTone(root, (x, y, z) => Math.max(low(z) - y, z < 0.80 && z > -1.95 && Math.abs(x) < 0.72 ? y - rail(z) : -1), C.carbon);
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); side(B, S, sec, M, C, s); } fin(B, S, sec, M, C); deck(B, S, sec, M, C); tail(B, S, sec, M, C); wing(B, S, sec, M, C); seams(B, S, sec, M, C); A.bulkhead(B, S, sec, C.dark); A.wipers(B, S, sec, C.dark); B.hang(root); root.add(flap(M, C));
      const W = new Bench(), g = new THREE.Group(); g.name = "artiglio_well"; g.userData.engineBay = true; well(W, S, sec, C); W.hang(g); root.add(g); A.fix(root);
    },
  };
})();
