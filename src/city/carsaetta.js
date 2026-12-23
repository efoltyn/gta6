/* ============================================================
   city/carsaetta.js — THE FALCONE SAETTA: an arrow with an engine in it.

   THE SHAPE is water, not paper (the Furia is paper): a drop of glass between four
   wheels, waist as thin as the tub allows, and over each wheel a muscle that rises,
   holds and lets go. The cabin runs out in one pane to the tail with the twelve under
   it; on both sides of it lies a valley one could lose a hand in. From above it is an
   arrowhead, and the arrow is on it wherever it needed a line: the lamps, the light
   across its back, the badge.

   The doors stand up and out like wings (carDoor.up with a roll). It weighs 1,290 kg.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, unit, mixV, Bench, comb, flip, orderRing, seam, pocket } = K, flow = CBZ.carBody.mono;
  // tail -2.37, rear axle -1.43 (arch -1.82 .. -1.04), door -0.47 .. 0.85, front axle 1.29 (arch 0.90 .. 1.68), nose 2.37
  const xSill = flow([[-2.37, 0.80], [-2.10, 0.92], [-1.43, 0.995], [-1.00, 0.985], [-0.62, 0.925], [0.0, 0.880], [0.50, 0.895], [0.90, 0.955], [1.29, 0.985], [1.80, 0.940], [2.10, 0.850], [2.37, 0.640]]);
  const xLow = flow([[-2.37, 0.83], [-2.10, 0.950], [-1.43, 1.012], [-1.00, 1.000], [-0.66, 0.915], [-0.25, 0.835], [0.20, 0.835], [0.60, 0.905], [0.90, 0.965], [1.29, 0.995], [1.80, 0.945], [2.10, 0.855], [2.37, 0.645]]);
  const xHip = flow([[-2.37, 0.85], [-2.10, 0.970], [-1.43, 1.022], [-1.02, 1.018], [-0.72, 0.985], [-0.30, 0.900], [0.20, 0.885], [0.60, 0.930], [0.90, 0.968], [1.29, 0.990], [1.80, 0.925], [2.10, 0.825], [2.37, 0.610]]);
  const xSho = flow([[-2.37, 0.79], [-2.10, 0.885], [-1.43, 0.935], [-1.00, 0.915], [-0.60, 0.870], [0.0, 0.835], [0.60, 0.865], [0.90, 0.890], [1.29, 0.905], [1.80, 0.825], [2.10, 0.715], [2.37, 0.520]]);
  const yLow = flow([[-2.37, 0.40], [-1.43, 0.42], [-0.90, 0.36], [-0.30, 0.34], [0.60, 0.33], [1.29, 0.36], [1.90, 0.30], [2.37, 0.235]]);
  const yHip = flow([[-2.37, 0.64], [-1.43, 0.80], [-0.90, 0.74], [-0.40, 0.635], [0.20, 0.58], [0.80, 0.62], [1.29, 0.70], [1.80, 0.52], [2.37, 0.285]]);
  // how far the edge of glass, hood and deck lies inside the shoulder: over the hips it is a valley
  const xIn = flow([[-2.37, 0.10], [-2.00, 0.24], [-1.43, 0.325], [-1.00, 0.270], [-0.62, 0.120], [-0.20, 0.050], [0.60, 0.045], [0.95, 0.060], [1.29, 0.095], [1.80, 0.100], [2.37, 0.060]]);
  // and how much higher the shoulder stands than that edge (less than nothing: lower)
  const rise = flow([[-2.37, 0.000], [-2.00, 0.045], [-1.43, 0.085], [-1.00, 0.055], [-0.60, 0.000], [-0.20, -0.040], [0.60, -0.042], [1.29, 0.006], [1.80, 0.000], [2.37, -0.014]]);
  // the valley of the hood between the wings
  const vale = flow([[0.95, 0.00], [1.10, 0.045], [1.36, 0.135], [1.75, 0.070], [2.10, 0.022], [2.37, 0.000]]);
  const sweep = (x, z) => (z > 1.62 ? -0.36 * Math.pow(Math.abs(x) / 0.70, 1.75) * ease((z - 1.62) / 0.75) : z < -1.95 ? 0.11 * Math.pow(Math.abs(x) / 0.86, 2.2) * ease((-1.95 - z) / 0.42) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, flat = 1 - q.g;
    p[P.Lip][0] = xSill(z) - 0.045 * free - 0.012; p[P.R][0] = xSill(z) - 0.014 * free; p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    if (z > 1.66) p[P.R][1] = lerp(p[P.R][1], p[P.Lip][1] + 0.040, ease((z - 1.66) / 0.10) * free);
    const top = q.ye + rise(z); p[P.S][1] = top; p[P.F][1] = Math.max(yLow(z), p[P.R][1] + 0.02); p[P.M][1] = clamp(yHip(z), p[P.F][1] + 0.02, top - 0.03);
    if (q.a > 0) { const b = p[P.Lip][1], k = q.a, t = [0.016, 0.032, 0.048, 0.064]; p[P.R][1] = lerp(p[P.R][1], b + t[0], k); for (let i = 1; i < 4; i++) p[P.R + i][1] = Math.max(p[P.R + i][1], b + t[i]); }
    const g0 = xSho(z) - xIn(z), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0;
    // the drop: it narrows from the driver's shoulder to the tail
    const nar = q.g > 0 ? 1 - 0.13 * clamp((0.1 - z) / 1.7, 0, 1) * q.g : 1; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k * nar; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    // the hood: down off the wings into the valley
    if (z > 0.95 && flat > 0) { const v = vale(z) * flat, X = [[0.86, 0.10], [0.66, 0.55], [0.36, 0.95], [0, 1.0]], lamp = ease((z - 1.55) / 0.2); for (let i = 0; i < 4; i++) { const o = p[P.G1 + i]; o[0] = lerp(o[0], g0 * X[i][0], flat); o[1] = q.ye + (0.012 + 0.02 * (1 - X[i][0] * X[i][0])) * flat - v * X[i][1] + (o[1] - q.ye) * q.g; } p[P.G0b][0] = lerp(p[P.G0b][0], g0 - lerp(0.012, 0.085, lamp), flat); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.010 - v * 0.04, flat); if (p[P.G1][0] > p[P.G0b][0] - 0.02) p[P.G1][0] = p[P.G0b][0] - 0.02; }
  }
  const LAMP = { b0: 7, b1: 8, z0: 1.735, z1: 2.13 }, SLOT = { b0: 5, b1: 6, z0: -0.86, z1: -0.53 }, PANE = { b0: 11, b1: 12, z0: -2.03, z1: -0.97 }, NOSTRIL = { b0: 12, b1: 12, z0: 1.775, z1: 1.955 };

  /* ---- THE NOSE. A beak a hand thick, and under it one dark mouth from wheel to wheel;
     two fangs of paint divide it, a blade of carbon holds it off the road. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, front = [0, 0, 1], w = p[P.R][0], yb = p[P.C0][1] + 0.005, yt = p[P.G0][1], yc = p[P.RC][1], lip = 0.262, f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    const up = []; for (let i = P.F; i <= P.RC; i++) if (p[i][1] > lip + 0.004) up.push([p[i][0], p[i][1]]);
    const ex = lerp(p[P.F][0], p[P.M][0], clamp((lip - p[P.F][1]) / Math.max(1e-3, p[P.M][1] - p[P.F][1]), 0, 1)), low = []; for (let i = 0; i <= 6; i++) { const x = ex * i / 6; low.push([x, lip - 0.020 * Math.pow(1 - i / 6, 2)]); }
    for (const s of [1, -1]) { const L = low.concat(up); B.sheet(M.paint, s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse(), null, (x) => f(x), 1); }
    // the mouth: roof, floor and what is at the end of it
    const n = K.phone ? 6 : 10, D = 0.22, X = (i) => lerp(-w, w, i / n), ly = (x) => lip - 0.020 * Math.pow(1 - Math.abs(x) / ex, 2); for (let i = 0; i < n; i++) { const a = X(i), b = X(i + 1), z = (x) => f(x) - D * (1 - 0.45 * Math.pow(Math.abs(x) / w, 2)); B.quad(C.dark, V(a, ly(a), f(a)), V(b, ly(b), f(b)), V(b, 0.245, z(b)), V(a, 0.245, z(a)), [0, -1, 0]); B.quad(C.deep, V(a, 0.245, z(a)), V(b, 0.245, z(b)), V(b, yb, z(b)), V(a, yb, z(a)), front); }
    comb(B, C.rib, [[-w * 0.90, 0.145], [w * 0.90, 0.145], [w * 0.90, 0.236], [-w * 0.90, 0.236]], K.phone ? 0.064 : 0.021, 0.0045, (q) => V(q[0], q[1], f(q[0]) - D * 0.55), 0, front);
    for (const s of [1, -1]) {
      // a fang: folded, broad at the beak, a blade at the floor
      const q = (x, y, d) => V(s * x, y, f(x) - d), a = [q(0.235, ly(0.235) + 0.002, 0.002), q(0.350, ly(0.35) + 0.002, 0.004), q(0.300, yb + 0.012, 0.030), q(0.285, yb + 0.012, 0.028)], r = [q(0.255, ly(0.25), 0.11), q(0.330, ly(0.33), 0.11), q(0.300, yb + 0.012, 0.12), q(0.290, yb + 0.012, 0.12)], m = q(0.30, 0.19, 0.06); B.quad(M.paint, a[0], a[1], a[2], a[3], front); B.quad(M.paint, a[0], r[0], r[3], a[3], [-s, 0, 0]); B.quad(M.paint, a[1], r[1], r[2], a[2], sub(mixV(a[1], r[2], 0.5), m));
      // two shelves in the outer half
      for (let i = 0; i < 2; i++) { const y = 0.175 + i * 0.035; B.bar(C.carbon, q(0.345, y, 0.05), q(w - 0.02, y + 0.006, 0.04), 0.075, 0.007, [0, 1, 0.25]); }
      // the end of the mouth, round the corner to the arch: a carbon cheek
      const zs = [zN, 2.24, 2.08, 1.92, 1.76, 1.69], e = zs.map((z) => { const o = sec(z).pts; return [V(s * o[P.R][0], o[P.R][1], z + sweep(o[P.R][0], z)), V(s * (o[P.Lip][0] + 0.02), o[P.C0][1] - 0.012, z + sweep(o[P.Lip][0], z))]; }); for (let i = 0; i + 1 < zs.length; i++) B.quad(C.carbon, e[i][0], e[i + 1][0], e[i + 1][1], e[i][1], [s, 0, 0.3]);
    }
    // the splitter, and a line of red along its edge
    { const xs = [0, 0.16, 0.32, 0.48, w + 0.020], yS = yb - 0.022, F = xs.map((x) => [x, f(x) + 0.050]), R = xs.map((x) => [x, f(x) - 0.20]), v = (e, y, s) => V(s * e[0], y, e[1]); for (const s of [1, -1]) for (let i = 0; i < 4; i++) { B.quad(C.carbon, v(F[i], yS, s), v(F[i + 1], yS, s), v(R[i + 1], yS, s), v(R[i], yS, s), [0, 1, 0]); B.quad(C.carbon, v(F[i], yS - 0.013, s), v(F[i + 1], yS - 0.013, s), v(R[i + 1], yS - 0.013, s), v(R[i], yS - 0.013, s), [0, -1, 0]); B.quad(C.accent, v(F[i], yS, s), v(F[i + 1], yS, s), v(F[i + 1], yS - 0.013, s), v(F[i], yS - 0.013, s), front); } }
    // what went in at the mouth comes out on the hood: a slot as wide as two hands, a fin of paint down its middle
    { const q = (z, k, s) => { const o = sec(z).pts, a = o[P.R2], c = o[P.RC], x = lerp(a[0], c[0], k); return V(s * x, lerp(a[1], c[1], k), z + sweep(x, z)); }, H = NOSTRIL, dn = (e, d) => V(e[0] * 0.94, e[1] - d, e[2]); for (const s of [1, -1]) { const a = q(H.z1, 0, s), b = q(H.z1, 1, s), c = q(H.z0, 1, s), d = q(H.z0, 0, s), c1 = dn(c, 0.095), d1 = dn(d, 0.085); B.quad(C.dark, a, b, c1, d1, [0, 1, -0.3]); B.quad(C.deep, d, c, c1, d1, front); B.tri(C.dark, a, d, d1, [-s, 0, 0]); B.bar(C.carbon, a, d, 0.010, 0.008, [0, 1, 0]); B.bar(C.carbon, d, c, 0.012, 0.010, [0, 1, 0]); } const a = q(H.z1, 1, 1), c = q(H.z0, 1, 1); for (const s of [1, -1]) B.tri(M.paint, add(a, [s * 0.006, -0.002, 0]), add(c, [s * 0.014, 0.004, 0]), add(c, [s * 0.010, -0.09, 0]), [s, 0, 0]); B.tri(M.paint, a, add(c, [0.014, 0.004, 0]), add(c, [-0.014, 0.004, 0]), [0, 1, 0]); }
    // the badge on the beak: an arrow, not a shield
    { const y = yc - 0.012, z = 0.004; B.tri(C.gold, at(0, lip - 0.006, -z), at(0.026, y, -z), at(0, y - 0.022, -z - 0.004), front); B.tri(C.gold, at(0, lip - 0.006, -z), at(0, y - 0.022, -z - 0.004), at(-0.026, y, -z), front); }
  }
  /* ---- A LAMP: three arrowheads of light one behind the other, flying outward, and under
     them two eyes on a black rail. */
  function lamp(B, S, sec, M, C, s) {
    const L = pocket(B, S, sec, s, LAMP, 0.075, { wall: C.dark, floor: C.deep, lens: C.lens, glint: C.glint, rim: C.carbon }), { at, out } = L;
    for (let i = 0; i < 3; i++) { const u = 0.115 - i * 0.082, w = 0.050, tip = at(u + 0.040, -0.012, -0.026), a = at(u - 0.022, 0.040, -0.034), b = at(u - 0.022, -0.052, -0.034); for (const e of [a, b]) { B.bar(C.carbon, add(tip, out, -0.012), add(e, out, -0.012), 0.022, 0.014, out); B.bar(M.front, tip, e, i ? 0.0085 : 0.0125, 0.007, out); } }
    for (const [u, v] of [[-0.105, 0.012], [-0.020, 0.018]]) { const o = at(u, v, -0.052), look = unit([s * 0.05, 0.10, 1]); B.lathe(C.bright, o, look, [[0.022, -0.02], [0.030, 0.012], [0.026, 0.016]], 12); B.disc(M.front, add(o, look, 0.006), look, 0.025, 12, 0.014); }
  }
  /* ---- THE SIDE. Where the door ends the hip begins as a blade, and behind the blade the
     air goes in; a thumb of carbon splits it. Under the door a skirt that ends in a fin. */
  function flank(B, S, sec, M, C, s) {
    const H = SLOT, q = (z, i) => { const a = sec(z).pts[i]; return V(s * a[0], a[1], z); }, side = [s, 0, 0], inn = (p, d, z) => V(p[0] - s * d, p[1], p[2] + (z || 0)), f = [5, 6, 7].map((i) => q(H.z1, i)), r = [5, 6, 7].map((i) => q(H.z0, i)), F = f.map((p) => inn(p, 0.035)), R = r.map((p, i) => inn(p, [0.235, 0.255, 0.170][i]));
    for (let i = 0; i < 2; i++) { B.quad(C.dark, F[i], F[i + 1], R[i + 1], R[i], side); B.quad(C.carbon, f[i], f[i + 1], F[i + 1], F[i], [0, 0, -1]); B.quad(C.deep, r[i], r[i + 1], R[i + 1], R[i], [0, 0, 1]); B.bar(M.paint, add(r[i], [s * 0.002, 0, 0]), add(r[i + 1], [s * 0.002, 0, 0]), 0.022, 0.016, side); } B.quad(C.carbon, f[0], F[0], R[0], r[0], [0, 1, 0]); B.quad(C.dark, f[2], F[2], R[2], r[2], [0, -1, 0]);
    comb(B, C.rib, [r[0], r[1], r[2], R[2], R[1], R[0]].map((p) => [p[0], p[1]]), K.phone ? 0.060 : 0.018, 0.004, (p) => V(p[0], p[1], H.z0 + 0.03), 0, [0, 0, 1]);
    { const a = inn(mixV(f[0], f[2], 0.52), 0.030, -0.02), b = inn(mixV(r[0], r[2], 0.50), 0.045, 0.02); B.bar(C.carbon, a, b, 0.090, 0.010, [0, 1, 0]); B.bar(C.accent, add(a, [s * 0.046, 0.006, 0]), add(b, [s * 0.046, 0.006, 0]), 0.004, 0.004, [0, 1, 0]); }
    // the skirt
    const g = [0.86, 0.45, 0.0, -0.45, -0.80, -1.00]; for (let i = 0; i + 1 < g.length; i++) { const a = q(g[i], P.R), b = q(g[i + 1], P.R), o = (k) => 0.018 + 0.030 * ease((-g[k] + 0.2) / 1.2), y = p0(sec, g[i]), y1 = p0(sec, g[i + 1]), A = [V(a[0] + s * o(i), y + 0.012, a[2]), V(a[0] - s * 0.05, y + 0.012, a[2]), V(a[0] + s * o(i), y - 0.006, a[2])], E = [V(b[0] + s * o(i + 1), y1 + 0.012, b[2]), V(b[0] - s * 0.05, y1 + 0.012, b[2]), V(b[0] + s * o(i + 1), y1 - 0.006, b[2])]; B.quad(C.carbon, A[0], A[1], E[1], E[0], [0, 1, 0]); B.quad(C.carbon, A[0], A[2], E[2], E[0], side); }
    { const a = q(-0.99, P.R), y = p0(sec, -0.99); B.bar(C.carbon, V(a[0] + s * 0.030, y + 0.040, -0.86), V(a[0] + s * 0.045, y + 0.075, -1.01), 0.008, 0.10, side); }
  }
  const p0 = (sec, z) => sec(z).pts[P.C0][1];

  /* ---- THE BACK. The skin stops in an edge as thin as a hand; inside it everything is
     dark and open, and across it lies one line of red: an arrow as wide as the car,
     pointing at the road. Three pipes under its tip, hot-coloured, the middle one the
     thickest. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, back = [0, 0, -1], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), y0 = p[P.R][1], yt = p[P.G0][1], w = p[P.M][0], up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]);
    const hol = [[0, y0 + 0.055], [0.42, y0 + 0.055], [0.60, y0 + 0.075], [w - 0.075, y0 + 0.150], [w - 0.045, yt - 0.110], [w - 0.080, yt - 0.055], [0.40, yt - 0.052], [0, yt - 0.050]];
    for (const s of [1, -1]) { const m = (L) => (s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse()), ring = [[0, y0]].concat([0.3, 0.6].map((x) => [x, y0]), up); const outer = ring.slice(0, -1), O = [[0, y0], [0.3, y0], [0.6, y0]].concat(up), IN = hol.slice().reverse(); B.sheet(M.paint, m(O.concat(IN)), null, f, -1);
      const L = m(hol).map((q) => at(q[0], q[1])), I = m(hol).map((q) => V(q[0] * 0.96, lerp(y0 + 0.25, q[1], 0.95), f(q[0]) + 0.17)); for (let i = 0; i < L.length; i++) { const j = (i + 1) % L.length; if (Math.abs(L[i][0]) < 1e-6 && Math.abs(L[j][0]) < 1e-6) continue; B.quad(C.dark, L[i], L[j], I[j], I[i], sub(V(s * 0.35, y0 + 0.25, zT + 0.08), mixV(L[i], I[j], 0.5))); B.bar(C.carbon, add(L[i], back, 0.002), add(L[j], back, 0.002), 0.012, 0.008, back); }
      B.poly(C.deep, m(hol).map((q) => [q[0] * 0.96, lerp(y0 + 0.25, q[1], 0.95)]), null, (q) => V(q[0], q[1], f(q[0]) + 0.17), back); comb(B, C.rib, m(hol).map((q) => [q[0] * 0.97, lerp(y0 + 0.25, q[1], 0.96)]), K.phone ? 0.082 : 0.024, 0.005, (q) => V(q[0], q[1], f(q[0]) + 0.075), 0, back);
      // the arrow
      const A = [[w - 0.050, yt - 0.078], [0.46, yt - 0.088], [0.18, yt - 0.108], [0, yt - 0.142]]; for (let i = 0; i < 3; i++) { const a = at(s * A[i][0], A[i][1], 0.014), b = at(s * A[i + 1][0], A[i + 1][1], 0.014); B.bar(C.carbon, add(a, back, -0.016), add(b, back, -0.016), 0.044, 0.030, back); B.bar(M.tail, a, b, 0.016, 0.012, back); }
      B.bar(M.tail, at(s * (w - 0.050), yt - 0.083, 0.012), at(s * (w - 0.060), y0 + 0.185, 0.012), 0.010, 0.010, back);
      // fins under it
      for (let i = 0; i < 3; i++) { const x = s * (0.17 + i * 0.20); B.bar(C.carbon, V(x, y0 - 0.035, zT + 0.20), V(x * 1.03, y0 - 0.060, zT - 0.060), 0.009, 0.125, [0, 1, 0]); }
    }
    { const y = p[P.C0][1] + 0.055, L = [[w - 0.05, zT + 0.24], [w - 0.09, zT + 0.02], [0.30, zT - 0.07]], F = L.concat(flip(L)); B.poly(C.dark, F, null, (q) => V(q[0], y0 + 0.004 - 0.2 * Math.max(0, q[1] - zT), q[1]), [0, -1, 0]); for (let i = 0; i + 1 < F.length; i++) B.bar(C.carbon, V(F[i][0], y0 + 0.004 - 0.2 * Math.max(0, F[i][1] - zT), F[i][1]), V(F[i + 1][0], y0 + 0.004 - 0.2 * Math.max(0, F[i + 1][1] - zT), F[i + 1][1]), 0.030, 0.016, [0, 1, 0]); void y; }
    // three pipes, steel gone blue and gold with the heat
    const py = y0 + 0.232; for (const [x, r] of [[0, 0.066], [0.142, 0.050], [-0.142, 0.050]]) { const o = V(x, py - (x ? 0.012 : 0), zT - 0.030), n = K.phone ? 10 : 20; B.lathe(C.blue, o, back, [[r * 0.98, -0.16], [r, -0.05]], n); B.lathe(C.heat, o, back, [[r, -0.05], [r * 1.01, -0.012]], n); B.lathe(C.steel, o, back, [[r * 1.01, -0.012], [r * 1.02, 0.012], [r * 0.90, 0.014]], n); B.lathe(C.steel, o, back, [[r * 0.90, 0.014], [r * 0.86, -0.06]], n, true); B.lathe(C.deep, o, back, [[r * 0.86, -0.06], [0, -0.10]], n, false); }
    // the blade: it stands on two swans' necks a hand over the deck, the third lamp in its edge
    { const y = sec(-2.2).pts[P.RC][1] + 0.060, W = [[-2.12, 0.004], [-2.20, 0.020], [-2.32, 0.030], [-2.385, 0.046]], X = [-0.70, -0.35, 0, 0.35, 0.70], bend = (x) => 0.10 * Math.pow(Math.abs(x) / 0.7, 2); for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) for (const n of [1, -1]) { const q = (x, e) => V(x, y + e[1] - (n < 0 ? 0.016 : 0) - 0.012 * Math.abs(x), e[0] + bend(x)); B.quad(n > 0 ? M.paint : C.carbon, q(X[k], W[i]), q(X[k + 1], W[i]), q(X[k + 1], W[i + 1]), q(X[k], W[i + 1]), [0, n, 0]); } for (let k = 0; k < 4; k++) { const e = (x, i, d) => V(x, y + W[i][1] - 0.012 * Math.abs(x) - 0.008, W[i][0] + bend(x) + d); B.bar(C.carbon, e(X[k], 3, -0.001), e(X[k + 1], 3, -0.001), 0.018, 0.006, back); B.bar(M.paint, e(X[k], 0, 0.001), e(X[k + 1], 0, 0.001), 0.018, 0.006, [0, 0, 1]); } B.bar(M.tail, V(-0.17, y + 0.038, -2.392), V(0.17, y + 0.038, -2.392), 0.008, 0.006, back);
      for (const s of [1, -1]) { B.bar(C.carbon, V(s * 0.715, y - 0.022, -2.03), V(s * 0.715, y + 0.010, -2.30), 0.010, 0.060, [0, 1, 0]); const d = sec(-2.13).pts[P.G1]; B.bar(C.carbon, V(s * 0.34, d[1] - 0.03, -2.10), V(s * 0.34, y + 0.012, -2.20), 0.016, 0.060, [0, 0, 1]); } }
  }

  /* ---- THE PANE. One sheet of glass from the brow of the roof to the tail, a spine of
     carbon down the middle that begins as the mouth of an air box on the roof and ends as
     a fin; five gills on each side let the heat out. Under it, the twelve. */
  function pane(B, S, sec, M, C) {
    const up = [0, 1, 0], n = 4, Z = (i) => lerp(PANE.z1, PANE.z0, i / n), q = (z, k, s, h) => { const p = sec(z).pts, e = [p[P.R1], p[P.R2], p[P.RC]], i = Math.min(1, Math.floor(k)), t = k - i; return V(s * (lerp(e[i][0], e[i + 1][0], t) - (k === 0 ? 0.004 : 0)), lerp(e[i][1], e[i + 1][1], t) + (h || 0), z); };
    for (const s of [1, -1]) { for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) B.quad(C.pane || C.lens, q(Z(i), k, s), q(Z(i), k + 1, s), q(Z(i + 1), k + 1, s), q(Z(i + 1), k, s), up); for (let i = 0; i < n; i++) B.bar(C.carbon, q(Z(i), 0, s, 0.003), q(Z(i + 1), 0, s, 0.003), 0.030, 0.012, [s * 0.4, 1, 0]);
      for (const i of [0, n]) { B.bar(C.carbon, q(Z(i), 0, s, 0.003), q(Z(i), 1, s, 0.003), 0.030, 0.012, up); B.bar(C.carbon, q(Z(i), 1, s, 0.003), q(Z(i), 2, s, 0.003), 0.030, 0.012, up); }
      for (let i = 0; i < 5; i++) { const z = -1.18 - i * 0.150, a = q(z, 0.10, s, 0.004), b = q(z - 0.055, 0.86, s, 0.010); B.bar(C.dark, a, b, 0.034, 0.006, up); B.bar(C.carbon, add(a, [0, 0.010, 0.012]), add(b, [0, 0.012, 0.012]), 0.030, 0.005, [0, 1, -0.45]); }
      // light on it: two long bands
      if (C.glint) for (const [k0, k1] of [[0.42, 0.72], [0.30, 0.36]]) B.quad(C.glint, q(-1.05, k0 + 0.3, s, 0.008), q(-1.05, k1 + 0.3, s, 0.008), q(-1.95, k1 - 0.1, s, 0.008), q(-1.95, k0 - 0.1, s, 0.008), up); }
    // the spine: the air box over the seats, then the fin
    { const R = [[0.13, 0.115, 0.012], [0.02, 0.135, 0.068], [-0.25, 0.120, 0.075], [-0.62, 0.080, 0.066], [-1.00, 0.030, 0.062], [-1.50, 0.012, 0.080], [-2.02, 0.007, 0.115]], y = (z) => sec(z).pts[P.RC][1] - 0.004, ring = (e) => { const o = y(e[0]), L = []; for (const [x, h] of [[1, 0], [0.92, 0.55], [0.60, 0.92], [0, 1], [-0.60, 0.92], [-0.92, 0.55], [-1, 0]]) L.push(V(x * e[1], o + h * e[2], e[0])); return L; }; B.skin(C.carbon, R.slice(1).map(ring), (e) => [e[0] * 6, 0.5, 0]);
      const a = ring(R[1]), b = a.map((e, i) => V(e[0] * 0.84, y(0.02) + (e[1] - y(0.02)) * 0.80 + 0.004, 0.022)), c = b.map((e) => V(e[0] * 0.7, e[1] - 0.004, -0.10)); for (let i = 0; i < 6; i++) { B.quad(C.accent, a[i], a[i + 1], b[i + 1], b[i], [0, 0, 1]); B.quad(C.dark, b[i], b[i + 1], c[i + 1], c[i], sub(V(0, y(0) + 0.02, -0.03), mixV(b[i], c[i + 1], 0.5))); } B.poly(C.deep, c.map((e) => [e[0], e[1]]), null, (e) => V(e[0], e[1], -0.10), [0, 0, 1]); }
  }
  function well(B, S, sec, C) {
    const y0 = 0.40, T = [PANE.z1, -1.5, PANE.z0].map((z) => { const p = sec(z).pts; return [p[P.R1][0], p[P.R1][1] - 0.010, z]; }), up = T.map((q) => V(q[0], q[1], q[2])).concat(T.slice().reverse().map((q) => V(-q[0], q[1], q[2]))), lo = up.map((q) => V(q[0] * 0.98, y0, clamp(q[2], PANE.z0 + 0.03, PANE.z1 - 0.03)));
    B.wall(C.deep, up, lo, V(0, 0.62, -1.5)); B.quad(C.deep, V(-0.46, y0, PANE.z0), V(0.46, y0, PANE.z0), V(0.46, y0, PANE.z1), V(-0.46, y0, PANE.z1), [0, 1, 0]);
    // a cross of gold tube over the engine, from the bulkhead to the dampers
    if (!K.phone) for (const s of [1, -1]) B.tube(C.gold, V(s * 0.30, sec(-1.05).pts[P.R1][1] - 0.10, -1.03), V(-s * 0.26, sec(-1.95).pts[P.R1][1] - 0.075, -1.93), 0.011, 0.011, 6);
  }
  function mirrors(B, S, sec, M, C) {
    // on an arm like a leaf of a fern, a pod no bigger than a hand
    const z = 0.70, p = sec(z).pts; for (const s of [1, -1]) { const x = p[P.S][0], y = p[P.G0][1], a = V(s * (x - 0.03), y - 0.006, z + 0.02), b = V(s * (x + 0.095), y + 0.075, z - 0.005); B.bar(C.carbon, a, b, 0.050, 0.010, [0, 1, 0]); const o = V(s * (x + 0.150), y + 0.098, z), R = [[0.085, 0.10], [0.055, 0.70], [0.010, 0.96], [-0.045, 1.0], [-0.060, 0.92]].map(([d, k]) => { const L = []; for (let j = 0; j <= 10; j++) { const t = j / 10 * 6.2832; L.push(V(o[0] + Math.cos(t) * 0.092 * k, o[1] + Math.sin(t) * 0.044 * k * (Math.sin(t) > 0 ? 1 : 0.75), o[2] + d)); } return L; }); B.skin(M.paint, R, o); const g = R[4]; for (let j = 0; j < 10; j++) B.tri(C.bright, V(o[0], o[1], o[2] - 0.056), g[j], g[j + 1], [0, 0, -1]); }
  }
  function seams(B, S, sec, M, C) {
    for (const s of [1, -1]) { seam(B, S, sec, M, C, s, [[1.70, P.R + 0.4], [1.705, P.F], [1.71, P.M], [1.72, P.S]]); seam(B, S, sec, M, C, s, [[-1.86, P.R + 0.3], [-1.89, P.F], [-1.95, P.M], [-2.06, P.S]]);
      seam(B, S, sec, M, C, s, [[-1.30, P.S + 0.25], [-1.30, P.S + 0.72], [-1.48, P.S + 0.72], [-1.48, P.S + 0.25], [-1.30, P.S + 0.25]]); }
  }

  /* ---- THE COCKPIT. The dash is a wing: carbon, one piece, nothing under it but air and
     the knees. A hood over the dials, two rings of gold; the console a bridge of alloy
     with the start under a flap; hide the colour of a saddle with a stripe down it. */
  function cockpit(B, I, C) {
    const W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.10, me = [0, 0, -1], up = [0, 1, 0], D = I.cluster.dials;
    B.skin(C.carbon, [[yd - 0.020, 0.030], [yd - 0.045, -0.030], [yd - 0.085, -0.040], [yd - 0.112, 0.020]].map(([y, d]) => [-hw, -0.42, -0.14, 0.14, 0.42, hw].map((x) => V(x, y + 0.018 * Math.pow(x / hw, 2), fz + d - 0.03 * (1 - Math.pow(x / hw, 2))))), () => me);
    for (const [y, d] of [[yd - 0.066, -0.040]]) for (const s of [1, -1]) B.bar(C.accent, V(s * 0.15, y + 0.001, fz + d - 0.031), V(s * hw, y + 0.019, fz + d - 0.002), 0.004, 0.004, me);
    for (const d of D) B.lathe(C.gold, V(d.x, d.y, d.z - 0.004), me, [[d.r * 1.16, 0], [d.r * 1.12, 0.020], [d.r * 1.03, 0.012]], K.phone ? 14 : 22);
    { const cx = (D[0].x + D[1].x) / 2, y = D[0].y, z = D[0].z, a = [], b = []; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8, x = Math.cos(t), h = Math.pow(Math.sin(t), 0.7); a.push(V(cx + x * 0.180, y + 0.010 + h * 0.062, z - 0.006)); b.push(V(cx + x * 0.195, y + 0.014 + h * 0.070, z - 0.085)); } B.skin(C.hide, [a, b], (q) => sub(q, V(cx, y, q[2]))); B.skin(C.dark, [a, b].map((L) => L.map((q) => V(lerp(cx, q[0], 0.985), q[1] - 0.003, q[2]))), (q) => sub(V(cx, y, q[2]), q)); }
    for (const x of [hw - 0.075, -0.29, -hw + 0.075]) { const o = V(x, yd - 0.062 + 0.016 * Math.pow(x / hw, 2), fz - 0.052); B.lathe(C.steel, o, me, [[0.038, -0.02], [0.038, 0.008], [0.030, 0.010]], 14); B.disc(C.deep, add(o, me, 0.001), me, 0.031, 12); for (let i = 0; i < 3; i++) { const t = i * 1.0472; B.bar(C.steel, add(o, [Math.cos(t) * -0.029, Math.sin(t) * -0.029, -0.006]), add(o, [Math.cos(t) * 0.029, Math.sin(t) * 0.029, -0.006]), 0.003, 0.006, me); } }
    for (const s of [1, -1]) { const t = W.rake, q = (u, v, d) => V(W.x + s * u, W.y + v * Math.cos(t) + d * Math.sin(t), W.z + v * Math.sin(t) + d * Math.cos(t)); B.bar(C.carbon, q(0.088, 0.010, 0.042), q(0.132, 0.100, 0.038), 0.040, 0.005, me); }
    // the bridge between the seats
    const R = [[fz - 0.02, yd - 0.17], [fz - 0.20, yd - 0.29], [fz - 0.48, yd - 0.40], [fz - 0.82, yd - 0.43]], x = 0.088; for (let i = 0; i < 3; i++) { const q = (o, s, d) => V(s * x, o[1] - d, o[0]); B.quad(C.steel, q(R[i], 1, 0), q(R[i], -1, 0), q(R[i + 1], -1, 0), q(R[i + 1], 1, 0), [0, 1, -0.4]); for (const s of [1, -1]) { B.quad(C.carbon, q(R[i], s, 0), q(R[i + 1], s, 0), q(R[i + 1], s, 0.045), q(R[i], s, 0.045), [s, 0, 0]); B.bar(C.accent, add(q(R[i], s, 0.022), [s * 0.002, 0, 0]), add(q(R[i + 1], s, 0.022), [s * 0.002, 0, 0]), 0.003, 0.003, [s, 0, 0]); } }
    const on = (t, X, h) => { const i = Math.min(2, Math.floor(t)), k = t - i; return V(X, lerp(R[i][1], R[i + 1][1], k) + h, lerp(R[i][0], R[i + 1][0], k)); }; for (let i = 0; i < 4; i++) { const a = on(0.55, -0.057 + i * 0.038, 0.002); B.bar(C.gold, a, add(a, [0, 0.028, -0.008]), 0.008, 0.008, [1, 0, 0]); } { const o = on(1.30, 0, 0.004), n = [0, 1, -0.36]; B.lathe(C.gold, o, n, [[0.034, -0.01], [0.034, 0.006], [0.028, 0.008]], 16); B.disc(C.accent, add(o, unit(n), 0.006), n, 0.027, 14, 0.004); } for (let i = 0; i < 3; i++) { const o = on(2.0, (i - 1) * 0.050, 0.003); B.bar(C.dark, add(o, [-0.018, 0, 0]), add(o, [0.018, 0, 0]), 0.032, 0.008, up); }
    // the seats: a stripe down each, straps of red at the doors to pull them shut by
    for (const q of I.seatLayout.seats) { const T = 0.2, a = (y, d, u) => V(q.x + u, q.cushionY + y * Math.cos(T) - (d) * Math.sin(-T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)); for (const u of [-0.028, 0.028]) { B.bar(C.accent, a(0.06, 0.066, u), a(0.56, 0.064, u), 0.022, 0.004, [0, 0.2, 1]); B.bar(C.accent, V(q.x + u, q.cushionY + 0.022, q.z - 0.15), V(q.x + u, q.cushionY + 0.020, q.z + 0.21), 0.022, 0.004, up); } const s = q.side || Math.sign(q.x); B.bar(C.accent, V(s * (hw - 0.010), I.beltY - 0.10, q.z + 0.16), V(s * (hw - 0.026), I.beltY - 0.17, q.z + 0.02), 0.030, 0.005, [-s, 0, 0]); }
  }

  /* ON A PHONE it is drawn in as few pieces as a Millenne: the dark things in the body's own
     black, the pane in the glass of its windows, the lamps without theirs. */
  let slim = null; function thrift(C, trim, glass) { if (!slim) slim = Object.assign({}, C, { lens: null, glint: null }); if (trim) slim.deep = slim.rib = slim.dark = trim; if (glass) slim.pane = glass; return slim; }
  let set = null;
  function mats(trim, glass) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1c2025), dark: K.matte(0x0c0e11), carbon: K.lacquer(0x0e0f12), bright: K.metal(0xc6ccd2), steel: K.metal(0x8f9499), gold: K.metal(0xb98a35), heat: K.metal(0x9a7440), blue: K.metal(0x4f5f94), accent: K.lacquer(0xa8790f), hide: K.dye(0x4a2410), lens: K.lens(), glint: K.glint() };
    return K.phone ? thrift(set, trim, glass) : set;
  }
  CBZ.carHero.saetta = {
    pit: function (I) { const B = new Bench(), g = new THREE.Group(); cockpit(B, I, mats()); B.hang(g); return g; },
    well: "saetta_well", voice: "hyper", plateY: 0.345,
    engine: { kind: "mid12g", fit: function (m, z) { m.scale.setScalar(Math.min(1, 0.44 / z.h, 0.80 / z.w, 0.98 / z.l)); m.position.set(0, 0.405, -1.52); m.rotation.y = Math.PI; } },
    // saddle hide over a black tub, sewn in gold
    cabin: { tone: { struct: [0.34, 0.34, 0.36], door: [0.62, 0.36, 0.19], dash: [0.28, 0.28, 0.30], carpet: [0.30, 0.29, 0.30], head: [0.55, 0.54, 0.53], leather: [0.24, 0.235, 0.235], trim: [1.25, 1.15, 0.95] }, radio: true, seat: [1.32, 0.72, 0.36], insert: [1.10, 0.58, 0.28], seam: [1.9, 1.35, 0.5], badge: { tone: [1.9, 1.35, 0.4], sides: 3 } },
    spec: function (S, b) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = true; S.openNose = S.openTail2 = true; S.hoodXk = 0.60; S.hoodLip = 0.62; S.trackHalf = 0.985 - 0.02 - b.WW / 2;
      S.hoodKeys = [[1.29, 0.822], [1.70, 0.672], [2.10, 0.470]]; S.beltKeys = [[0.30, 0.752], [-0.50, 0.785], [-1.30, 0.812]]; S.deckKeys = [];
      for (const d of S.doors) d.up = { y: 0.62, z: -0.12, a: 0.98, r: 0.42 };
      S.holes = [LAMP, SLOT, PANE, NOSTRIL]; S.extraStations = K.phone ? [-0.66, -0.10, 2.24] : [-1.9, -1.0, -0.72, -0.62, -0.30, 0.10, 0.45, 1.80, 1.95, 2.24];
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim, M.glass), B = new Bench(), sec = loft.section;
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); flank(B, S, sec, M, C, s); } tail(B, S, sec, M, C); pane(B, S, sec, M, C); mirrors(B, S, sec, M, C); seams(B, S, sec, M, C); B.hang(root);
      const W = new Bench(), g = new THREE.Group(); g.name = "saetta_well"; g.userData.engineBay = true; well(W, S, sec, C); W.hang(g); root.add(g);
    },
  };
})();
