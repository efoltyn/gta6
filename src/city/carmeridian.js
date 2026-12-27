/* ============================================================
   city/carmeridian.js — THE ADLER MERIDIAN: nine of them, for people who drive to lunch in another country.

   A coachbuilder took the big twelve, pushed it back behind the front axle and drew what
   was left over again: a hood as long as the rest of the car, a hip over each driven
   wheel, no line on it that was not needed. Over the seats there is a hoop of brushed
   metal as wide as two hands, a glass wraps round behind it from one shoulder to the
   other, and between hoop and windscreen there is sky. When it rains there is a panel
   of paint and hide instead, and the windows are up. Under the glass lie two bags that
   were made with the car and fit nothing else.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, add, unit, Bench, pocket, phone } = K, flow = A.spline;
  // tail -2.43, rear axle -1.42 (arch -1.81 .. -1.03), door -0.92 .. 0.40, front axle 1.48 (arch 1.09 .. 1.87), nose 2.43
  const sculpt = A.hull({
    sill: flow([[-2.43, 0.790], [-1.95, 0.905], [-1.42, 0.970], [-0.80, 0.905], [-0.05, 0.862], [0.70, 0.884], [1.48, 0.952], [1.95, 0.880], [2.24, 0.752], [2.43, 0.622]]),
    low: flow([[-2.43, 0.815], [-1.95, 0.930], [-1.42, 0.994], [-0.80, 0.930], [-0.05, 0.888], [0.70, 0.908], [1.48, 0.974], [1.95, 0.894], [2.24, 0.752], [2.43, 0.606]]),
    hip: flow([[-2.43, 0.808], [-1.95, 0.930], [-1.42, 0.998], [-0.80, 0.930], [-0.05, 0.880], [0.70, 0.898], [1.48, 0.968], [1.95, 0.882], [2.24, 0.736], [2.43, 0.588]]),
    sho: flow([[-2.43, 0.720], [-1.95, 0.808], [-1.42, 0.866], [-0.80, 0.838], [-0.05, 0.810], [0.70, 0.820], [1.48, 0.846], [1.95, 0.754], [2.24, 0.612], [2.43, 0.470]]),
    yLow: flow([[-2.43, 0.50], [-1.90, 0.52], [-1.42, 0.53], [-0.60, 0.40], [0.20, 0.35], [0.85, 0.40], [1.48, 0.50], [2.00, 0.41], [2.43, 0.35]]), yHip: flow([[-2.43, 0.72], [-1.90, 0.775], [-1.42, 0.79], [-0.60, 0.695], [0.20, 0.66], [0.85, 0.69], [1.48, 0.735], [2.00, 0.60], [2.43, 0.48]]),
    inn: flow([[-2.43, 0.060], [-1.95, 0.110], [-1.42, 0.150], [-0.80, 0.080], [-0.05, 0.045], [0.45, 0.055], [1.00, 0.120], [1.48, 0.165], [2.00, 0.140], [2.43, 0.080]]),
    rise: flow([[-2.43, -0.010], [-1.95, 0.006], [-1.42, 0.022], [-0.80, -0.012], [-0.05, -0.034], [0.45, -0.028], [1.00, 0.012], [1.48, 0.034], [2.00, 0.014], [2.43, -0.030]]),
    vale: flow([[0.38, 0.000], [0.90, 0.016], [1.48, 0.032], [2.00, 0.018], [2.43, 0.000]]), crown: (z) => 0.042 + 0.012 * ease((z - 1.9) / 0.5), tuck: 1.92, hood: 0.38, nar: 0,
  });
  const sweep = (x, z) => (z > 1.86 ? -0.250 * Math.pow(Math.abs(x) / 0.61, 2.1) * ease((z - 1.86) / 0.57) : z < -2.06 ? 0.110 * Math.pow(Math.abs(x) / 0.80, 2.4) * ease((-2.06 - z) / 0.37) : 0);
  const LAMP = { b0: 7, b1: 7, z0: 1.960, z1: 2.290 }, VENT = { b0: 5, b1: 5, z0: 0.600, z1: 0.880 };
  const flip = (L) => L.map((q) => [-q[0], q[1]]).reverse(), egg = (rx, ry, x, y, n, e) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319, c = Math.cos(t), s = Math.sin(t); o.push([x + Math.sign(c) * Math.pow(Math.abs(c), e) * rx, y + Math.sign(s) * Math.pow(Math.abs(s), e) * ry]); } return o; };
  // where a level or an upright line enters and leaves a closed drawing
  const span = (L, x) => { const y = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if ((a[0] > x) !== (b[0] > x)) y.push(lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))); } return y.length > 1 ? [Math.min(...y), Math.max(...y)] : null; };

  /* ---- THE NOSE. Two wings of upright blades either side of an eagle's coin; one long slot under them that feeds
     what makes heat; a blade of carbon under that. */
  const WING = [[0.046, 0.462], [0.042, 0.560], [0.120, 0.580], [0.260, 0.580], [0.390, 0.560], [0.470, 0.522], [0.440, 0.480], [0.330, 0.452], [0.160, 0.446]];
  function nose(B, S, sec, M, C) {
    const E = A.end(S, sec, 1, 0.050), n = phone ? 14 : 30, W = phone ? WING : (() => { const o = []; for (let i = 0; i < WING.length; i++) { const a = WING[(i + WING.length - 1) % WING.length], b = WING[i], c = WING[(i + 1) % WING.length]; for (const t of [-0.22, 0, 0.22]) o.push(t < 0 ? [lerp(b[0], a[0], -t), lerp(b[1], a[1], -t)] : t > 0 ? [lerp(b[0], c[0], t), lerp(b[1], c[1], t)] : [b[0] * 0.90 + (a[0] + c[0]) * 0.05, b[1] * 0.90 + (a[1] + c[1]) * 0.05]); } return o; })(), H = egg(0.480, 0.058, 0, 0.300, n, 0.62);
    A.panel(B, M.paint, E.ring, [W, flip(W), H].map((L) => L.map((q) => E.of(q[0], q[1]))), (q) => E.at(q), [0, 0, 1], [0.085, 0.24]);
    A.mouth(B, E, H, 0.16, C, { cell: 0.0230, wire: 0.0034, sunk: 0.070, rim: C.dark, w: 0.010, k: 5 });
    for (const s of [1, -1]) {
      const L = s > 0 ? W : flip(W); A.mouth(B, E, L, 0.10, C, { rim: C.champ, w: 0.0085, k: 6 }); const m = phone ? 7 : 19;
      for (let i = 0; i < m; i++) { const x = s * lerp(0.064, 0.446, i / (m - 1)), y = span(L, x); if (y && y[1] - y[0] > 0.02) B.bar(C.champ, E.on(x, y[0] + 0.001, -0.016), E.on(x, y[1] - 0.001, -0.016), 0.0052, 0.020, [s * 0.12, 0, 1]); }
      if (!phone) { const x = s * 0.255; B.bar(C.dark, E.on(x - 0.19, 0.514, -0.030), E.on(x + 0.17, 0.516, -0.030), 0.010, 0.008, [0, 1, 0]); }
      // a fin of carbon at each end of the slot turns the air round the wheel
      A.rod(B, C.carbon, [[0.552, 0.232, 0.004], [0.566, 0.300, 0.010], [0.556, 0.392, 0.004]].map((q) => E.on(s * q[0], q[1], q[2])), [0.026, 0.008], { n: 8, k: 6, up: [s, 0, 0.8] });
    }
    { const o = E.on(0, 0.514, 0.001), d = [0, 0.05, 1]; B.lathe(C.champ, o, d, [[0.030, -0.004], [0.030, 0.005], [0.026, 0.008], [0.025, 0.006]], phone ? 10 : 26); B.disc(C.enamel, add(o, d, 0.006), d, 0.0252, phone ? 10 : 26, 0.002); if (!phone) for (const s of [1, -1]) { const q = (x, y) => add(o, [s * x, y, 0.0092]); B.tri(C.champ, q(0, 0.008), q(0.020, 0.010), q(0.004, -0.004), d); B.tri(C.champ, q(0, 0.004), q(0.006, -0.006), q(0, -0.018), d); } }
    A.lip(B, S, sec, C.carbon, C.champ, { mid: 0.040, side: 0.052, wide: 0.016, up: 0.018, thick: 0.012 });
  }
  /* ---- A LAMP: a slit in the shoulder. Three cut stones in it and a thread of light along the lower edge. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.052, { wall: C.dark, floor: C.deep, lens: C.lens, rim: C.rubber }), look = unit([s * 0.22, 0.16, 1]), n = phone ? 8 : 18;
    for (const u of phone ? [-0.05, 0.05] : [-0.096, -0.034, 0.028]) { const o = L.at(u, 0.000, -0.030); B.lathe(C.bright, o, look, [[0.021, -0.022], [0.0245, 0.004], [0.022, 0.010], [0.019, 0.008]], n); B.lathe(M.front, o, look, [[0.019, 0.006], [0.012, 0.014], [0, 0.017]], n); }
    const q = [[-0.140, -0.036], [-0.06, -0.034], [0.040, -0.028], [0.118, -0.010], [0.132, 0.014]].map(([u, v]) => L.at(u, v, -0.016)); A.rod(B, M.front, q, 0.0085, { n: 14, k: 5, up: L.out });
  }
  /* ---- THE SIDES. Air out behind the wheel between three blades, and from there one spear of metal to the hip */
  const SPEAR = (z) => lerp(0.560, 0.700, ease((0.90 - z) / 2.1));
  function spear(B, S, sec, C, s, z1, z0) { const n = Math.max(2, Math.round((z1 - z0) / 0.09)), L = []; for (let i = 0; i <= n; i++) { const z = lerp(z1, z0, i / n); L.push([z, A.tOf(sec, z, SPEAR(z))]); } A.rail(B, C.champ, S, sec, s, L, [0.013, 0.0075], { n: n * 2, k: 5 }); }
  function side(B, S, sec, M, C, s) {
    const sk = A.skinAt(S, sec, s), L = pocket(B, S, sec, s, VENT, 0.075, { wall: C.dark, floor: C.deep }), len = VENT.z1 - VENT.z0;
    for (let i = 0; i < 3; i++) { const z = VENT.z0 + len * (0.22 + i * 0.29), Q = [5.03, 5.35, 5.65, 5.97].map((t) => add(sk.at(z - 0.075 * (t - 5.5), t), L.out, -0.010)); A.rod(B, i ? C.dark : C.champ, Q, [len * 0.17, 0.007], { n: 8, k: 6, square: 3, up: unit(add(L.out, [0, 0, -0.9])) }); }
    spear(B, S, sec, C, s, 0.590, 0.412);
    // along the sill a skirt of carbon, a hand deep, that ends in a fin before the rear wheel
    { const Z = [1.060, 0.70, 0.30, -0.10, -0.50, -0.90, -1.015], w = [0.012, 0.030, 0.038, 0.038, 0.040, 0.052, 0.062], R = Z.map((z, i) => { const p = sec(z).pts, x = p[P.R][0], y = S.yB; return [V(s * (x - 0.03), y + 0.050, z), V(s * (x + w[i] * 0.5), y + 0.016, z), V(s * (x + w[i]), y + 0.004, z), V(s * (x + w[i]), y - 0.008, z), V(s * (x - 0.10), y - 0.010, z)]; }); B.skin(C.carbon, R.map((r) => r.slice(0, 3)), () => [s * 0.4, 1, 0]); B.skin(C.carbon, R.map((r) => r.slice(2, 4)), () => [s, 0, 0]); B.skin(C.carbon, R.map((r) => r.slice(3)), () => [0, -1, 0]); if (!phone) A.rod(B, C.champ, R.slice(1).map((r) => add(r[2], [s * 0.0005, -0.006, 0])), 0.0048, { n: 16, k: 4 }); }
    if (s > 0) { const T = A.over(S, sec), z = -1.500, x = 0.740, n = T.out(x, z), a = T.at(x, z); B.lathe(C.champ, a, n, [[0.052, -0.004], [0.052, 0.003], [0.046, 0.0045], [0, 0.0055]], phone ? 12 : 30); if (!phone) B.bar(C.dark, add(add(a, n, 0.006), [0, 0, 0.028]), add(add(a, n, 0.006), [0, 0, -0.028]), 0.007, 0.0014, n); }
  }

  /* ---- THE HOUSE, what there is of it. One arch the windscreen gives (its own section at the top of the glass) is carried
     back and down to the deck: house(z, t), t from the belt (0) to the middle of the roof (5). The hoop, the glass behind
     it, the panel and the windows are all cut out of that. */
  const TOP = flow([[-0.24, 1.254], [-0.55, 1.276], [-0.90, 1.268], [-1.20, 1.205], [-1.55, 1.092], [-1.92, 0.950]]), Z0 = -0.24, ZE = -1.915, HOOP = [(k) => lerp(-0.965, -0.865, k), (k) => lerp(-1.210, -1.070, k)];
  function house(S, sec) {
    const g = sec(Z0 + 0.0005).pts, X0 = g[P.G0][0], Y0 = g[P.G0][1], Y1 = g[P.RC][1], U = [0, 1, 2, 3, 4, 5].map((i) => [g[P.G0 + i][0] / X0, (g[P.G0 + i][1] - Y0) / (Y1 - Y0)]), arch = (t) => { const i = clamp(Math.floor(t), 0, 4), u = t - i, a = U[i], b = U[i + 1]; return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]; };
    const at = (z, t, s, d) => { const q = sec(z).pts, w = q[P.G0][0] - 0.010, y = q[P.G0][1], h = TOP(z) - y, a = arch(t), n = unit([a[1] < 0.95 ? h * 0.9 : 0.15, a[1] < 0.95 ? w * 0.45 : w, 0]); return V(s * (w * a[0] + n[0] * (d || 0)), y + a[1] * h + n[1] * (d || 0), z); };
    return { at: at, arch: arch };
  }
  const T5 = phone ? [0, 1, 2, 3, 4, 5] : [0, 0.5, 1, 1.4, 1.75, 2, 2.3, 2.7, 3, 3.5, 4, 4.5, 5];
  // both sides of the arch as one row of points, left sill to right
  const both = (T, f) => T.map((t) => f(t, 1)).concat(T.slice(0, -1).reverse().map((t) => f(t, -1)));
  const away = (i, j, q) => [q[0] * 0.55, 0.62, q[2]];
  function roof(B, S, sec, M, C) {
    const H = house(S, sec), k = (t) => H.arch(t)[1], edge = (e, d, dz) => both(T5, (t, s) => { const z = HOOP[e](k(t)) + (dz || 0); return H.at(z, t, s, d); });
    // the hoop: its broad face bowed a little, hide on the inside, a bright edge before and behind
    const m = phone ? 2 : 5, F = []; for (let i = 0; i <= m; i++) { const u = i / m; F.push(both(T5, (t, s) => H.at(lerp(HOOP[0](k(t)), HOOP[1](k(t)), u), t, s, 0.010 + 0.010 * Math.sin(Math.PI * u)))); }
    A.grid(B, C.brushed, F, false, away); const a = edge(0, -0.040, 0.004), b = edge(1, -0.040, -0.004); B.skin(C.hide, [a, b], () => [0, -1, 0]); B.skin(C.rubber, [F[0], a], () => [0, 0, 1]); B.skin(C.dark, [F[m], b], () => [0, 0, -1]);
    A.rod(B, C.champ, F[0], 0.0065, { raw: true, k: 5, up: [0, 1, 0] }); A.rod(B, C.champ, F[m], 0.0065, { raw: true, k: 5, up: [0, 1, 0] });
    // the glass: from the hoop to the deck in one piece, black where it is glued down
    const Zs = phone ? [0, 0.35, 0.7, 1] : [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.85, 0.94, 1], row = (u, d) => both(T5, (t, s) => { const z1 = HOOP[1](k(t)) + 0.006; return H.at(lerp(z1, ZE + 0.018 * (1 - k(t)), u), t, s, d); }), R = Zs.map((u) => row(u, 0.001));
    A.grid(B, M.glass, R[0].map((q, j) => R.map((r) => r[j])), false, away); const e = R[R.length - 1], low = (L) => L.map((q) => [q[0], q[1] - 0.004, q[2]]); A.rod(B, C.rubber, low(e), [0.022, 0.010], { raw: true, k: 5, up: [0, 1, 0] }); for (const j of [0, e.length - 1]) A.rod(B, C.rubber, low(R.map((r) => r[j])), [0.020, 0.012], { raw: true, k: 5, up: [0, 1, 0] });
    // (laid strip by strip from side to side: where one looks through both sides of it, the far one shows whole or not at all) Under it a shelf of hide with rails to strap things to, and the two bags
    { const zs = phone ? [-1.06, -1.88] : [-1.06, -1.30, -1.60, -1.88], y = 0.812, rows = zs.map((z) => { const w = sec(z).pts[P.G0][0] - 0.035; return [-1, -0.5, 0, 0.5, 1].map((x) => V(x * w, y + 0.030 * ease((-1.06 - z) / 0.82), z)); }); B.skin(C.shelf, rows, () => [0, 1, 0]); B.skin(C.shelf, [rows[0], rows[0].map((q) => [q[0], q[1] - 0.24, q[2] + 0.02])], () => [0, 0, 1]);
      if (!phone) for (const s of [1, -1]) {
        for (const x of [0.13, 0.48]) A.rod(B, C.bright, [V(s * x, y + 0.012, -1.12), V(s * x, y + 0.020, -1.35), V(s * x, y + 0.034, -1.74)], [0.010, 0.012], { n: 6, k: 5 });
        const o = V(s * 0.305, y + 0.072, -1.355), w = 0.150, d = 0.200, h = 0.066, ring = (q, yy, e) => egg(w * q, d * q, 0, 0, 20, e || 0.45).map((p) => V(o[0] + p[0], o[1] + yy, o[2] + p[1])); A.grid(B, C.bag, [ring(0.94, -h), ring(1.0, -h * 0.80), ring(1.0, h * 0.55), ring(0.95, h * 0.88), ring(0.80, h), ring(0.02, h * 1.10)], true, () => o); A.rod(B, C.bright, ring(1.004, h * 0.20), 0.0045, { closed: true, raw: true, k: 4 });
        for (const z of [-0.085, 0.085]) A.rod(B, C.strap, [[-1.0, -0.8], [-1.02, 0.4], [-0.88, 0.98], [0, 1.16], [0.88, 0.98], [1.02, 0.4], [1.0, -0.8]].map((p) => V(o[0] + p[0] * w, o[1] + p[1] * h, o[2] + z)), [0.024, 0.006], { n: 16, k: 5, up: (t, c) => [(c[0] - o[0]) * 1.2, c[1] - o[1] + 0.03, 0] });
        A.rod(B, C.strap, [[-0.045, 1.05], [-0.030, 1.42], [0.030, 1.42], [0.045, 1.05]].map((p) => V(o[0] + p[0], o[1] + p[1] * h, o[2])), [0.016, 0.012], { n: 8, k: 6, up: [0, 0, 1] });
      }
    }
    // the edge of the sky
    A.rod(B, C.champ, both(T5.filter((t) => t >= 2), (t, s) => H.at(Z0 - 0.004, t, s, 0.002)), [0.014, 0.012], { raw: true, k: 6, up: [0, 0, 1] });
  }
  /* ---- WHEN IT RAINS: the panel, and glass in the doors. Drawn once, hung on a car whose owner has it on. */
  let kit = null;
  function lid(S, sec, M, C) {
    const H = house(S, sec), B = new Bench(), g = new THREE.Group(), T = T5.filter((t) => t >= 2), k = (t) => H.arch(t)[1], z = (t, u) => lerp(Z0 - 0.012, HOOP[0](k(t)) + 0.012, u), n = phone ? 2 : 6, R = []; for (let i = 0; i <= n; i++) R.push(both(T, (t, s) => H.at(z(t, i / n), t, s, 0.010)));
    A.grid(B, M.paint, R, false, away); const lo = R.map((r) => r.map((q) => [q[0] * 0.985, q[1] - 0.034, q[2]])); B.skin(C.tan, lo, () => [0, -1, 0]); for (const i of [0, n]) B.skin(C.rubber, [R[i], lo[i]], () => [0, 0, i ? -1 : 1]); for (const j of [0, R[0].length - 1]) A.rod(B, C.rubber, R.map((r) => add(r[j], [0, -0.008, 0])), [0.016, 0.020], { raw: true, k: 5 });
    // the windows: from the belt to the panel, forward to where the screen's own pillar comes down
    for (const s of [1, -1]) { const Z = phone ? [0.24, -0.02, -0.24, -0.90] : [0.30, 0.18, 0.06, -0.08, -0.236, -0.45, -0.68, -0.93], P0 = Z.map((q) => (q > Z0 ? (() => { const p = sec(q).pts; return [V(s * (p[P.G0][0] - 0.012), p[P.G0][1] + 0.004, q), V(s * (p[P.G1][0] - 0.004), p[P.G1][1], q)]; })() : [H.at(Math.max(q, HOOP[0](0) + 0.006), 0, s, 0), H.at(Math.max(q, HOOP[0](k(2)) + 0.006), 2, s, 0.002)])); B.skin(M.glass, P0, () => [s, 0.3, 0]); }
    B.hang(g); g.name = "targa"; return g;
  }
  function weather(car, body) { if (!kit || !body) return; const wet = !!(CBZ.weather && CBZ.weather.raining), on = body.children.find((o) => o.name === "targa"); if (wet && !on) body.add(kit.clone()); else if (!wet && on) body.remove(on); }

  /* ---- THE TAIL: hollow, a lip along its top, one line of red from corner to corner */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, back = [0, 0, -1], at = (x, y, d) => V(x, y, zT + sweep(x, zT) - (d || 0)), n = phone ? 12 : 26, w = p[P.S][0];
    // the lip: the deck runs on past the edge and turns up
    { const m = phone ? 8 : 20, k = (x) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / w, 5)), 0.6), R = [[-2.270, 0.000, 0], [-2.340, 0.007, 0], [-2.400, 0.020, 0], [zT - 0.034, 0.036, 1]].map(([z, h, e]) => { const r = []; for (let i = 0; i <= m; i++) { const x = lerp(-w + 0.004, w - 0.004, i / m), zz = Math.max(z, zT); r.push(V(x, CBZ.carBody.upperY(sec(zz), Math.min(Math.abs(x), sec(zz).pts[P.S][0] - 0.001)) + h * k(x) + 0.001, z + sweep(x, zz) + (e ? 0.034 * (1 - k(x)) : 0))); } return r; }); B.skin(M.paint, R, () => [0, 1, 0.2]); const e = R[3], lo = e.map((q) => V(q[0], q[1] - 0.050 * k(q[0]) - 0.003, zT + sweep(q[0], zT) - 0.001)); B.skin(M.paint, [e, lo], () => [0, -0.5, -1]); A.rod(B, M.paint, e, 0.007, { raw: true, k: 5 }); }
    // a groove, and in it the lamp: a thread that thickens at the corners
    { const L = []; for (let i = 0; i <= (phone ? 10 : 28); i++) { const t = i / (phone ? 10 : 28) * 2 - 1, x = t * 0.735; L.push([x, 0.742 - 0.050 * Math.pow(Math.abs(t), 6)]); } const pt = (d) => L.map((q) => at(q[0], q[1], d)); A.rod(B, C.dark, pt(0.001), [0.052, 0.006], { raw: true, k: 5, square: 4, up: back, half: true }); A.rod(B, M.tail, pt(0.006), (t) => [0.011 + 0.017 * Math.pow(Math.abs(t * 2 - 1), 3), 0.010], { raw: true, k: 6, up: back });
      for (const s of [1, -1]) A.rod(B, M.tail, [[0.735, 0.690], [0.742, 0.650], [0.728, 0.612]].map((q) => at(s * q[0], q[1], 0.006)), (t) => [0.020 - 0.012 * t, 0.010], { n: 8, k: 6, up: back }); }
    if (!phone) A.script(B, C.champ, "Meridian", (x, y) => at(x, 0.636 + y, 0.005), 0.036, back);
    // below: carbon, five fins under the floor, two ovals of metal
    const low = [[-0.640, 0.262], [-0.720, 0.330], [-0.690, 0.395], [0.690, 0.395], [0.720, 0.330], [0.640, 0.262]]; A.panel(B, C.carbon, low, null, (q) => at(q[0], q[1], 0.006), back, 0.10); if (!phone) A.rod(B, C.champ, [-0.690, -0.35, 0, 0.35, 0.690].map((x) => at(x, 0.397, 0.007)), 0.0055, { n: 20, k: 4 });
    const y0 = p[P.C0][1]; B.quad(C.carbon, V(-0.62, y0 + 0.030, zT + 0.10), V(0.62, y0 + 0.030, zT + 0.10), V(0.62, S.yB + 0.004, -1.86), V(-0.62, S.yB + 0.004, -1.86), [0, -1, 0]); for (const x of phone ? [-0.3, 0.3] : [-0.36, -0.18, 0, 0.18, 0.36]) { const a = V(x, y0 + 0.028, zT + 0.02), b = V(x, S.yB + 0.004, -1.88), c = V(x, y0 - 0.055, zT + 0.05); for (const s of [1, -1]) B.tri(C.carbon, add(a, [s * 0.004, 0, 0]), add(b, [s * 0.004, 0, 0]), add(c, [s * 0.004, 0, 0]), [s, 0, 0]); B.bar(C.carbon, a, c, 0.008, 0.004, back); }
    for (const s of [1, -1]) { const O = (r, d) => egg(0.072 * r, 0.036 * r, s * 0.520, 0.318, n, 0.8).map((q) => at(q[0], q[1], d)), R = [O(1.12, 0.004), O(1.12, 0.040), O(1.04, 0.048), O(0.94, 0.044), O(0.90, -0.05)], c = at(s * 0.520, 0.318, 0.02); A.grid(B, C.brushed, R.slice(0, 4), true, (i) => (i > 2 ? at(s * 0.520, 0.318, 0.20) : at(s * 0.520, 0.318, -0.02))); B.wall(C.heat, R[3], R[4], c); const e = at(s * 0.520, 0.318, -0.05); for (let i = 0; i < n; i++) B.tri(C.deep, e, R[4][i], R[4][(i + 1) % n], back); }
  }
  // what a door carries: a mirror on a blade, its share of the spear, a pull that lies flush, hide along the top
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, sk = A.skinAt(S, sec, s); spear(B, S, sec, C, s, d.z1 - 0.008, d.z0 + 0.008);
    { const Z = [0.360, 0.10, -0.20, -0.55, d.z0 + 0.012]; A.rod(B, phone ? C.dark : C.hide, Z.map((z) => { const p = sec(z).pts[P.G0]; return V(s * (p[0] - 0.014), p[1] + 0.003, z); }), [0.034, 0.018], { n: 12, k: 6 }); }
    { const z = 0.290, p = sec(z).pts[P.S], o = V(s * (p[0] + 0.118), p[1] + 0.112, z - 0.030); A.rod(B, C.carbon, [V(s * (p[0] - 0.012), p[1] - 0.002, z), V(s * (p[0] + 0.045), p[1] + 0.060, z - 0.008), V(s * (p[0] + 0.085), p[1] + 0.098, z - 0.022)], [0.046, 0.012], { n: 6, k: 6, up: [0, 0.6, -0.4] }); const m = phone ? 8 : 18, ring = (r, dz) => egg(0.086 * r, 0.047 * r, 0, 0, m, 0.75).map((q) => V(o[0] + q[0], o[1] + q[1], o[2] + dz)); A.grid(B, M.paint, [ring(1.0, -0.030), ring(1.03, 0.000), ring(0.92, 0.045), ring(0.62, 0.080), ring(0.03, 0.095)], true, () => V(o[0], o[1], o[2] - 0.02)); const f = ring(0.93, -0.026), c = V(o[0], o[1], o[2] - 0.026); for (let i = 0; i < m; i++) B.tri(C.mirror, c, f[i], f[(i + 1) % m], [0, 0, -1]); A.rod(B, C.dark, ring(0.97, -0.030), 0.006, { closed: true, raw: true, k: 4, up: [0, 0, 1] }); }
    if (H) { const t = A.tOf(sec, H.z, 0.735); A.rail(B, C.champ, S, sec, s, [[H.z + 0.030, t], [H.z - 0.020, t], [H.z - 0.110, t + 0.02]], [0.024, 0.007], { n: 8, k: 6 }); }
  }

  /* ---- THE ROOM: a spine of the same metal down its middle, a clock at the head of it, a button under a lid */
  function pit(I, C) {
    const B = new Bench(), g = new THREE.Group(), yd = I.dashTopY, fz = I.dashFaceZ, up = [0, 1, 0], me = [0, 0, -1], q = I.seatLayout.seats[0], y = q.cushionY + 0.092, z0 = q.z - 0.10, z1 = fz - 0.030, n = phone ? 12 : 30;
    A.rod(B, C.brushed, [V(0, y, z0), V(0, y + 0.010, lerp(z0, z1, 0.4)), V(0, y + 0.030, lerp(z0, z1, 0.78)), V(0, lerp(y, yd, 0.45), z1 + 0.004), V(0, yd - 0.045, z1 + 0.030)], [0.052, 0.016], { n: 18, k: 6, square: 4, up: (t) => (t > 0.7 ? [0, 0.35, -1] : up) });
    { const o = V(0, yd + 0.012, z1 + 0.034), d = unit([0, 0.25, -1]); B.lathe(C.champ, o, d, [[0.046, -0.030], [0.049, 0.004], [0.045, 0.011], [0.041, 0.007]], n); B.disc(C.dial, add(o, d, 0.005), d, 0.041, n); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319, u = unit([Math.sin(a), Math.cos(a), Math.cos(a) * 0.25]); B.bar(C.white, add(add(o, d, 0.0062), u, 0.031), add(add(o, d, 0.0062), u, 0.038), i % 3 ? 0.0018 : 0.0036, 0.0008, d); } for (const [a, r] of [[-0.95, 0.020], [1.05, 0.030]]) B.bar(C.white, add(o, d, 0.0075), add(add(o, d, 0.0075), unit([Math.sin(a), Math.cos(a), Math.cos(a) * 0.25]), r), 0.0026, 0.0008, d); }
    const o = V(0, y + 0.018, lerp(z0, z1, 0.30)); B.lathe(C.champ, o, up, [[0.022, -0.004], [0.022, 0.007], [0.018, 0.009], [0.017, 0.005]], n); B.disc(C.red, add(o, up, 0.006), up, 0.017, n, 0.002);
    { const l = V(0, y + 0.012, lerp(z0, z1, 0.52)); A.rod(B, C.champ, [l, add(l, [0, 0.045, -0.010]), add(l, [0, 0.070, -0.018])], (t) => 0.012 + 0.010 * t, { n: 6, k: 8 }); }
    B.hang(g); return g;
  }

  // the wheel: ten pairs of blades, each pair leaning into its neighbour; one nut
  const wheel = {
    name: "meridian", face: 0.36, lugs: 0, fine: true, hub: 0.17, rise: 0.40, barrel: 0x1b1d20,
    draw: function (k) {
      const { acc, rr, h, yF, t, lathe, spoke, pt, COL, CH, rgb } = k, champ = rgb(0x9d8a62), dark = rgb(0x24262a), n = 10;
      for (let i = 0; i < n; i++) for (const q of k.phone ? [0] : [-1, 1]) { const a = i / n * 6.28319; spoke(acc, { a0: a + q * 0.055, a1: a + q * 0.150 + 0.10, r0: rr * 0.14, r1: k.s1, w0: 0.0105, w1: k.phone ? 0.018 : 0.0115, yf0: yF - 0.012, yf1: yF + 0.20 * h, t: t * 0.9, caps: false }, champ, CH.alloy); }
      lathe(acc, [pt(rr * 0.200, yF - 0.030, dark, CH.satin), pt(rr * 0.195, yF + 0.004, dark, CH.satin, true), pt(rr * 0.120, yF + 0.012, champ, CH.alloy, true), pt(rr * 0.108, yF + 0.040, champ, CH.alloy), pt(rr * 0.080, yF + 0.048, champ, CH.alloy, true), pt(0, yF + 0.050, COL.hat, CH.satin)], k.phone ? 8 : 18);
    },
  };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x17191d), dark: K.matte(0x0c0d0f), rubber: K.matte(0x101113), hide: K.matte(0x6f4526), tan: K.matte(0x7a4e2c), shelf: K.matte(0x0f1d17), bag: K.dye(0x6e3b17), strap: K.dye(0x2a160b), champ: K.metal(0xa38c5c), brushed: K.metal(0x6a6458), bright: K.metal(0xcfd4d8), mirror: K.metal(0x9fb0bf), heat: K.metal(0x7d746c), enamel: K.lacquer(0x0c1f3a), red: K.lacquer(0x9c0f0d), dial: K.dye(0x08090b), white: K.dye(0xefe9da), carbon: K.lacquer(0x0f1013), lens: K.lens() };
    if (!phone) return set; if (!slim) slim = Object.assign({}, set, { lens: null, tan: set.hide, shelf: set.hide, brushed: set.champ, bright: set.champ, heat: set.champ, red: set.enamel }); if (trim) slim.deep = slim.rib = slim.dark = slim.rubber = slim.carbon = trim; return slim;
  }
  const room = A.room({ chair: "sport", fill: "quilt", hide: [0x9a6534, "hide"], insert: [0x8a5528, "hide"], back: [0x173a2c, "hide"], thread: [0xe2cda2, "thread"], pipe: [0xcfc3a4, "metal"], top: [0x14271f, "hide"], low: [0x8a5528, "hide"], band: [0xcfc3a4, "metal"],
    gauge: "twin", lip: [0xcfc3a4, "metal"], vent: "round", mid: "bare", con: "bridge", gate: false, wheel: "three", rim: [0x14271f, "hide"], spokes: [0xcfc3a4, "metal"], door: [0x8a5528, "hide"], doorTop: [0x14271f, "hide"], doorMid: [0x9a6534, "quilt"],
    carpet: [0x15261f, "cloth"], head: [0x8a5528, "hide"], belt: [0x6b4322, "cloth"], metal: [0xcfc3a4, "metal"], badge: { sides: 24, tone: [0x0c1f3a, "gloss"] } });
  CBZ.carHero.meridian = {
    wheel: wheel, motor: { kind: "v12" }, pit: (I) => pit(I, mats()), voice: "v12", plateY: 0.505, caliper: 0xa88a4a, handles: true, get cabin() { return room(); }, mine: weather, near: (p, car, body) => weather(car, body),
    spec: function (S, b) {
      S.open = true; S.sculpt = sculpt; S.sweep = sweep; S.soft = S.round = true; S.openNose = true; S.hoodXk = 0.86; S.hoodLip = 0.44; S.lidCut = { y: 0.575, x: 0.560 }; S.trackHalf = 0.972 - 0.022 - b.WW / 2; S.wipers = false; S.sillPaint = true;
      S.hoodKeys = [[1.48, 0.822], [1.95, 0.752], [2.24, 0.688]]; S.beltKeys = [[-0.05, 0.892], [-0.60, 0.900], [-1.42, 0.930]]; S.deckKeys = [[-2.20, 0.895]];
      S.holes = [LAMP, VENT]; S.extraStations = phone ? [-2.30, -0.2, 2.10, 2.30] : A.arches(S).concat([-2.38, -2.32, -2.24, -2.14, -2.04, -1.96, -0.96, -0.70, -0.50, -0.30, -0.10, 0.08, 0.22, 0.50, 0.74, 1.00, 1.94, 2.04, 2.12, 2.20, 2.34, 2.39]);
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section;
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); side(B, S, sec, M, C, s); } roof(B, S, sec, M, C); tail(B, S, sec, M, C); A.bulkhead(B, S, sec, C.dark); A.wipers(B, S, sec, C.dark); B.hang(root); kit = lid(S, sec, M, C);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
