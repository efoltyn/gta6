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
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, unit, mixV, Bench, comb, flip, orderRing, seam } = K, thin = K.phone, flow = CBZ.carBody.mono;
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
    // behind the rear wheel its foot rises to the edge of the tail, and is cut off level with it
    if (z < -1.90) { const e = ease((-1.90 - z) / 0.42) * free; for (let i = P.C0; i <= P.Lip; i++) p[i][1] = lerp(p[i][1], p[P.R][1] - 0.010, e); }
    const g0 = xSho(z) - xIn(z), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0;
    // the drop: it narrows from the driver's shoulder to the tail
    const nar = q.g > 0 ? 1 - 0.13 * clamp((0.1 - z) / 1.7, 0, 1) * q.g : 1; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k * nar; p[P.G0b][0] = g0 - 0.008;
    // the hood: down off the wings into the valley
    if (z > 0.95 && flat > 0) { const v = vale(z) * flat, X = [[0.86, 0.10], [0.66, 0.55], [0.36, 0.95], [0, 1.0]], lamp = ease((z - 1.55) / 0.2); for (let i = 0; i < 4; i++) { const o = p[P.G1 + i]; o[0] = lerp(o[0], g0 * X[i][0], flat); o[1] = q.ye + (0.012 + 0.02 * (1 - X[i][0] * X[i][0])) * flat - v * X[i][1] + (o[1] - q.ye) * q.g; } p[P.G0b][0] = lerp(p[P.G0b][0], g0 - lerp(0.012, 0.085, lamp), flat); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.010 - v * 0.04, flat); if (p[P.G1][0] > p[P.G0b][0] - 0.02) p[P.G1][0] = p[P.G0b][0] - 0.02; }
  }
  const steps = (a, b, n) => { const L = []; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; };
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
    // the splitter, a thread of gold in its edge
    A.lip(B, S, sec, C.carbon, C.accent, { mid: 0.058, side: 0.046, wide: 0.014, up: 0.020, thick: 0.014 });
    // what went in at the mouth comes out on the hood: a slot as wide as two hands, a fin of paint down its middle
    { const q = (z, k, s) => { const o = sec(z).pts, a = o[P.R2], c = o[P.RC], x = lerp(a[0], c[0], k); return V(s * x, lerp(a[1], c[1], k), z + sweep(x, z)); }, H = NOSTRIL, dn = (e, d) => V(e[0] * 0.94, e[1] - d, e[2]); for (const s of [1, -1]) { const a = q(H.z1, 0, s), b = q(H.z1, 1, s), c = q(H.z0, 1, s), d = q(H.z0, 0, s), c1 = dn(c, 0.095), d1 = dn(d, 0.085); B.quad(C.dark, a, b, c1, d1, [0, 1, -0.3]); B.quad(C.deep, d, c, c1, d1, front); B.tri(C.dark, a, d, d1, [-s, 0, 0]); B.bar(C.carbon, a, d, 0.010, 0.008, [0, 1, 0]); B.bar(C.carbon, d, c, 0.012, 0.010, [0, 1, 0]); } const a = q(H.z1, 1, 1), c = q(H.z0, 1, 1); for (const s of [1, -1]) B.tri(M.paint, add(a, [s * 0.006, -0.002, 0]), add(c, [s * 0.014, 0.004, 0]), add(c, [s * 0.010, -0.09, 0]), [s, 0, 0]); B.tri(M.paint, a, add(c, [0.014, 0.004, 0]), add(c, [-0.014, 0.004, 0]), [0, 1, 0]); }
    // the badge on the beak: an arrow, not a shield
    { const y = yc - 0.012, z = 0.004; B.tri(C.gold, at(0, lip - 0.006, -z), at(0.026, y, -z), at(0, y - 0.022, -z - 0.004), front); B.tri(C.gold, at(0, lip - 0.006, -z), at(0, y - 0.022, -z - 0.004), at(-0.026, y, -z), front); }
  }
  /* ---- A LAMP: three arrowheads of light one behind the other, flying outward, and under
     them two eyes on a black rail. */
  function lamp(B, S, sec, M, C, s) {
    const L = A.line([[2.122, 0.10], [2.128, 0.42], [2.096, 0.80], [2.030, 0.96], [1.900, 0.90], [1.780, 0.70], [1.744, 0.50], [1.780, 0.36], [1.920, 0.16], [2.050, 0.05]], thin ? 10 : 34, true), H = A.port(B, S, sec, s, LAMP, L, M.paint, { wall: C.dark, floor: C.deep, lens: C.lens, rim: C.carbon, w: 0.010 }, 0.080);
    const look = unit([s * 0.08, 0.14, 1]); for (const [z, v, r] of [[2.040, 0.42, 0.0370], [1.948, 0.46, 0.0330]]) A.cup(B, { bright: C.bright, dark: C.dark, lit: M.front }, H.on(z, v, -0.036), look, r, 0.042, 20);
    // the arrowheads: thin as a pencil, bent with the wing, each on a shelf of its own
    for (let i = 0; i < 3; i++) { const z = 2.098 - i * 0.086, d = -0.016 - i * 0.002, T = [[z - 0.036 - i * 0.010, 0.86 - i * 0.075], [z - 0.004, 0.62], [z + 0.012, 0.40 + i * 0.045], [z - 0.002, 0.24 + i * 0.05], [z - 0.024, 0.12 + i * 0.075]].map((q) => H.on(q[0], q[1], d)), o = { n: 12, k: 5, up: H.out }; if (!thin) A.rod(B, C.carbon, T.map((q) => add(q, H.out, -0.010)), [0.022, 0.012], o); A.rod(B, M.front, T, (t) => (i ? 0.0085 : 0.0115) * (0.55 + 0.45 * Math.sin(Math.PI * t)), o); }
    if (C.glint) { const q = (z, v) => H.on(z, v, 0.0025); B.quad(C.glint, q(1.99, 0.12), q(2.02, 0.10), q(1.93, 0.86), q(1.90, 0.84), H.out); }
  }
  /* ---- THE SIDE. Where the door ends the hip begins as a blade, and behind the blade the
     air goes in; a thumb of carbon splits it. Under the door a skirt that ends in a fin. */
  function flank(B, S, sec, M, C, s) {
    const H = SLOT, q = (z, i) => { const a = sec(z).pts[i]; return V(s * a[0], a[1], z); }, side = [s, 0, 0], inn = (p, d, z) => V(p[0] - s * d, p[1], p[2] + (z || 0)), f = [5, 6, 7].map((i) => q(H.z1, i)), r = [5, 6, 7].map((i) => q(H.z0, i)), F = f.map((p) => inn(p, 0.035)), R = r.map((p, i) => inn(p, [0.235, 0.255, 0.170][i]));
    for (let i = 0; i < 2; i++) { B.quad(C.dark, F[i], F[i + 1], R[i + 1], R[i], side); B.quad(C.carbon, f[i], f[i + 1], F[i + 1], F[i], [0, 0, -1]); B.quad(C.deep, r[i], r[i + 1], R[i + 1], R[i], [0, 0, 1]); B.bar(M.paint, add(r[i], [s * 0.002, 0, 0]), add(r[i + 1], [s * 0.002, 0, 0]), 0.022, 0.016, side); } B.quad(C.carbon, f[0], F[0], R[0], r[0], [0, 1, 0]); B.quad(C.dark, f[2], F[2], R[2], r[2], [0, -1, 0]);
    comb(B, C.rib, [r[0], r[1], r[2], R[2], R[1], R[0]].map((p) => [p[0], p[1]]), K.phone ? 0.060 : 0.018, 0.004, (p) => V(p[0], p[1], H.z0 + 0.03), 0, [0, 0, 1]);
    { const a = inn(mixV(f[0], f[2], 0.52), 0.030, -0.02), b = inn(mixV(r[0], r[2], 0.50), 0.045, 0.02); B.bar(C.carbon, a, b, 0.090, 0.010, [0, 1, 0]); B.bar(C.accent, add(a, [s * 0.046, 0.006, 0]), add(b, [s * 0.046, 0.006, 0]), 0.004, 0.004, [0, 1, 0]); }
    // the skirt: a shelf that comes out toward the rear wheel, and its last foot turned up
    { const R = steps(0.86, -1.00, thin ? 4 : 12).map((z) => { const a = q(z, P.R), y = p0(sec, z), o = 0.018 + 0.034 * ease((0.2 - z) / 1.1), u = 0.050 * Math.pow(Math.max(0, (-0.62 - z) / 0.38), 2); return [V(a[0] - s * 0.050, y - 0.004, z), V(a[0] + s * (o - 0.006), y - 0.004 + u, z), V(a[0] + s * o, y + 0.004 + u, z), V(a[0] + s * (o - 0.008), y + 0.012 + u, z), V(a[0] - s * 0.004, y + 0.046, z)]; }); B.skin(C.carbon, R, (e) => [s * 0.6, 0.9, 0]); if (!thin) B.skin(C.carbon, R.map((r) => r.slice(0, 2)), () => [0, -1, 0]); if (!thin) A.rod(B, C.accent, R.map((r) => r[2]), 0.0055, { raw: true, k: 5 }); }
    for (const d of S.doors) if (d.side === s) for (const z of [d.z0, d.z1]) A.jamb(B, S, sec, s, z, C.deep);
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
      const Q = [[0, yt - 0.144], [0.06, yt - 0.133], [0.18, yt - 0.108], [0.46, yt - 0.088], [w - 0.110, yt - 0.079], [w - 0.062, yt - 0.096], [w - 0.058, yt - 0.150], [w - 0.070, y0 + 0.180]], lay = (d) => Q.map((q) => at(s * q[0], q[1], d)); if (!thin) A.rod(B, C.carbon, lay(-0.004), [0.048, 0.030], { n: 40, k: 6, square: 3, up: back, caps: false }); A.rod(B, M.tail, lay(0.013), (t) => [lerp(0.021, 0.0095, t), 0.013], { n: 40, k: 6, square: 2.6, up: back });
      // fins under it, from the shadow of the axle out into the light
      for (let i = 0; i < 3; i++) { const x = s * (0.17 + i * 0.20), z = f(x), o = [s * (0.012 + i * 0.012), 0, 0], L2 = [[z + 0.24, y0 - 0.060], [z - 0.020, y0 - 0.078], [z - 0.052, y0 - 0.062], [z - 0.040, y0 + 0.004], [z + 0.10, y0 + 0.004]]; for (const n of [1, -1]) B.poly(C.carbon, L2, null, (q) => V(x + n * 0.0045 - o[0] * (q[1] - y0) / 0.07, q[1], q[0]), [n, 0, 0]); if (!thin) for (let k = 0; k < 3; k++) { const e = (q) => V(x - o[0] * (q[1] - y0) / 0.07, q[1], q[0]); B.bar(C.carbon, e(L2[k]), e(L2[k + 1]), 0.009, 0.002, [1, 0, 0]); } }
    }
    { const X = steps(-(w - 0.055), w - 0.055, thin ? 6 : 16), R = X.map((x) => { const z = f(x), k = Math.pow(Math.abs(x) / w, 4), e = 0.030 - 0.046 * k; return [V(x, y0 - 0.044, z + 0.26), V(x, y0 - 0.004, z - e + 0.006), V(x, y0 + 0.004, z - e), V(x, y0 + 0.016, z - e + 0.004), V(x, y0 + 0.020, z + 0.05)]; }); B.skin(C.carbon, R, (q) => [0, q[1] > y0 + 0.006 ? 1 : -1, -0.6]); }
    // three pipes, steel gone blue and gold with the heat
    const py = y0 + 0.232; for (const [x, r] of [[0, 0.066], [0.142, 0.050], [-0.142, 0.050]]) { const o = V(x, py - (x ? 0.012 : 0), zT - 0.030), n = K.phone ? 10 : 20; B.lathe(C.blue, o, back, [[r * 0.98, -0.16], [r, -0.05]], n); B.lathe(C.heat, o, back, [[r, -0.05], [r * 1.01, -0.012]], n); B.lathe(C.steel, o, back, [[r * 1.01, -0.012], [r * 1.02, 0.012], [r * 0.90, 0.014]], n); B.lathe(C.steel, o, back, [[r * 0.90, 0.014], [r * 0.86, -0.06]], n, true); B.lathe(C.deep, o, back, [[r * 0.86, -0.06], [0, -0.10]], n, false); }
    // the blade: it stands on two swans' necks a hand over the deck, the third lamp in its edge
    { const y = sec(-2.2).pts[P.RC][1] + 0.086, X = thin ? [-0.74, 0, 0.74] : [-0.74, -0.62, -0.42, -0.2, 0, 0.2, 0.42, 0.62, 0.74], lead = (x) => V(x, y - 0.016 * Math.pow(Math.abs(x) / 0.74, 2), -2.105 + 0.085 * Math.pow(Math.abs(x) / 0.74, 2)); A.foil(B, M.paint, C.carbon, X.map((x) => ({ o: lead(x), c: 0.265 - 0.045 * Math.pow(Math.abs(x) / 0.74, 2), t: 0.115, a: 0.13, camber: 0.012 })), 7);
      A.rod(B, M.tail, steps(-0.19, 0.19, thin ? 1 : 6).map((x) => { const o = lead(x), c = 0.265 - 0.045 * Math.pow(Math.abs(x) / 0.74, 2); return add(o, [0, c * Math.sin(0.13) + 0.007, -c * Math.cos(0.13) - 0.002]); }), [0.0075, 0.007], { raw: true, k: 5, up: back });
      for (const s of [1, -1]) {
        // an end plate cut like a fin; the neck comes out of the deck, over, and holds it from above
        const o = lead(0.74), E = K.round([[0.030, -0.048], [-0.200, -0.030], [-0.262, 0.052], [-0.215, 0.070], [0.012, 0.030]], 0.022, thin ? 1 : 4); for (const n of [1, -1]) B.poly(C.carbon, E, null, (q) => V(s * (0.7435 + n * 0.0042), o[1] + q[1], o[2] + q[0]), [n, 0, 0]); if (!thin) A.rod(B, C.accent, E.map((q) => V(s * 0.7435, o[1] + q[1], o[2] + q[0])), [0.0085, 0.003], { closed: true, raw: true, k: 4, up: [1, 0, 0] });
        const d = sec(-2.02).pts[P.G1], N = [V(s * 0.330, d[1] - 0.030, -1.985), V(s * 0.330, d[1] + 0.055, -2.020), V(s * 0.330, y + 0.052, -2.095), V(s * 0.330, y + 0.058, -2.175), V(s * 0.330, y + 0.028, -2.235)]; A.rod(B, C.carbon, N, (t) => [0.075 - 0.030 * t, 0.012], { n: 18, k: 6, square: 3, up: [1, 0, 0] }); } }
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
    { const R = [[0.13, 0.115, 0.012], [0.02, 0.135, 0.068], [-0.25, 0.120, 0.075], [-0.62, 0.080, 0.066], [-1.00, 0.030, 0.062], [-1.50, 0.012, 0.074], [-1.80, 0.008, 0.088], [-1.97, 0.006, 0.070], [-2.05, 0.004, 0.010]], y = (z) => sec(z).pts[P.RC][1] - 0.004, ring = (e) => { const o = y(e[0]), L = []; for (const [x, h] of [[1, 0], [0.92, 0.55], [0.60, 0.92], [0, 1], [-0.60, 0.92], [-0.92, 0.55], [-1, 0]]) L.push(V(x * e[1], o + h * e[2], e[0])); return L; }; B.skin(C.carbon, R.slice(1).map(ring), (e) => [e[0] * 6, 0.5, 0]);
      const a = ring(R[1]), b = a.map((e, i) => V(e[0] * 0.84, y(0.02) + (e[1] - y(0.02)) * 0.80 + 0.004, 0.022)), c = b.map((e) => V(e[0] * 0.7, e[1] - 0.004, -0.10)); for (let i = 0; i < 6; i++) { B.quad(C.accent, a[i], a[i + 1], b[i + 1], b[i], [0, 0, 1]); B.quad(C.dark, b[i], b[i + 1], c[i + 1], c[i], sub(V(0, y(0) + 0.02, -0.03), mixV(b[i], c[i + 1], 0.5))); } B.poly(C.deep, c.map((e) => [e[0], e[1]]), null, (e) => V(e[0], e[1], -0.10), [0, 0, 1]); }
  }
  function well(B, S, sec, C) {
    const y0 = 0.40, T = [PANE.z1, -1.5, PANE.z0].map((z) => { const p = sec(z).pts; return [p[P.R1][0], p[P.R1][1] - 0.010, z]; }), up = T.map((q) => V(q[0], q[1], q[2])).concat(T.slice().reverse().map((q) => V(-q[0], q[1], q[2]))), lo = up.map((q) => V(q[0] * 0.98, y0, clamp(q[2], PANE.z0 + 0.03, PANE.z1 - 0.03)));
    B.wall(C.deep, up, lo, V(0, 0.62, -1.5)); B.quad(C.deep, V(-0.46, y0, PANE.z0), V(0.46, y0, PANE.z0), V(0.46, y0, PANE.z1), V(-0.46, y0, PANE.z1), [0, 1, 0]);
    // a cross of gold tube over the engine, from the bulkhead to the dampers
    if (!K.phone) for (const s of [1, -1]) B.tube(C.gold, V(s * 0.30, sec(-1.05).pts[P.R1][1] - 0.10, -1.03), V(-s * 0.26, sec(-1.95).pts[P.R1][1] - 0.075, -1.93), 0.011, 0.011, 6);
  }
  function mirrors(B, S, sec, M, C) {
    // on an arm like a leaf of a fern, a pod no bigger than a hand, its nose to the wind
    const z = 0.70, p = sec(z).pts, x = p[P.S][0], y = p[P.G0][1]; for (const s of [1, -1]) A.mirror(B, { shell: M.paint, arm: C.carbon, glass: C.bright, edge: C.deep, lamp: C.accent }, { s: s, foot: V(s * (x - 0.030), y - 0.006, z + 0.030), at: V(s * (x + 0.158), y + 0.104, z - 0.030), w: 0.100, h: 0.046, d: 0.135, e: 0.72, taper: 0.18, yaw: 0.20, arm: 0.062 });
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
    // ten blades in pairs that lean into the wind, a lit edge down each from hub to lip
    wheel: { name: "blade", face: 0.56, lugs: 0, metal: "alloy", twoTone: true, drilled: !K.phone, draw(k) {
      const { rr, yF, yH, s0, s1, t, COL, CH } = k, dark = { t: t * 1.15, ridge: 0.004, face: [COL.pocket, CH.pocket] }, cut = { t: 0.006, face: [COL.face, CH.face] }, ym = lerp(yH, yF, 0.45) - 0.008, rm = lerp(s0, s1, 0.5);
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28319 + (i & 1 ? 0.10 : -0.10); A.arm(k, [[s0, a, yH, rr * 0.085], [rm, a + 0.115, ym, rr * 0.092], [s1, a + 0.340, yF, rr * 0.155]], dark); A.arm(k, [[s0 * 1.02, a + 0.055, yH + 0.0040, rr * 0.020], [rm, a + 0.172, ym + 0.0045, rr * 0.028], [s1, a + 0.405, yF + 0.0040, rr * 0.044]], cut); }
      A.nut(k, [0.62, 0.42, 0.12]);
    } },
    pit: function (I) { const B = new Bench(), g = new THREE.Group(); cockpit(B, I, mats()); B.hang(g); return g; },
    well: "saetta_well", voice: "hyper", plateY: 0.345,
    engine: { kind: "mid12g", fit: function (m, z) { m.scale.setScalar(Math.min(1, 0.44 / z.h, 0.80 / z.w, 0.98 / z.l)); m.position.set(0, 0.405, -1.52); m.rotation.y = Math.PI; } },
    // saddle hide over a black tub, sewn in gold
    cabin: { tone: { struct: [0.34, 0.34, 0.36], door: [0.62, 0.36, 0.19], dash: [0.28, 0.28, 0.30], carpet: [0.30, 0.29, 0.30], head: [0.55, 0.54, 0.53], leather: [0.24, 0.235, 0.235], trim: [1.25, 1.15, 0.95] }, radio: true, seat: [1.32, 0.72, 0.36], insert: [1.10, 0.58, 0.28], seam: [1.9, 1.35, 0.5], badge: { tone: [1.9, 1.35, 0.4], sides: 3 } },
    spec: function (S, b) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = S.sillPaint = S.openNose = S.openTail2 = true; S.hoodXk = 0.60; S.hoodLip = 0.62; S.engineLip = 0.35; S.trackHalf = 0.985 - 0.02 - b.WW / 2;
      S.hoodKeys = [[1.29, 0.822], [1.70, 0.672], [2.10, 0.470]]; S.beltKeys = [[0.30, 0.752], [-0.50, 0.785], [-1.30, 0.812]]; S.deckKeys = [];
      for (const d of S.doors) d.up = { y: 0.62, z: -0.12, a: 0.98, r: 0.42 };
      S.holes = [LAMP, SLOT, PANE, NOSTRIL]; S.extraStations = K.phone ? [-0.66, -0.10, 2.24] : [-1.9, -1.0, -0.72, -0.62, -0.30, 0.10, 0.45, 1.80, 1.95, 2.24].concat(A.arches(S));
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim, M.glass), B = new Bench(), sec = loft.section;
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); flank(B, S, sec, M, C, s); } tail(B, S, sec, M, C); pane(B, S, sec, M, C); mirrors(B, S, sec, M, C); seams(B, S, sec, M, C); B.hang(root);
      const W = new Bench(), g = new THREE.Group(); g.name = "saetta_well"; g.userData.engineBay = true; well(W, S, sec, C); W.hang(g); root.add(g);
    },
  };
})();

/* The limited production coupes use the same shell, lamp, opening panel and
   cabin pipeline as the Saetta. Section heights and lengths are in playercars.
   The bench combines the coachwork here by material before cars enter traffic. */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier, T = window.THREE;
  if (!K || !A || !CBZ.carBody || !T) return;
  const { P, Bench, V, add, unit, lerp, ease, round, flip, phone } = K;
  const front = [0, 0, 1], rear = [0, 0, -1], up = [0, 1, 0];
  const versions = {
    kestrel: {
      voice: "v12", plateY: 0.455,
      cabin: {
        seat: [1.64, 0.94, 0.56], insert: [1.92, 1.46, 0.99], wood: [1.08, 0.53, 0.26],
        tone: { door: [1.23, 0.77, 0.52], dash: [0.49, 0.34, 0.24], head: [2.05, 1.86, 1.52] },
        seam: [2.01, 1.64, 1.04], badge: { sides: 8, tone: [1.87, 1.51, 0.88] },
      },
    },
    vortice: {
      voice: "sports", plateY: 0.44,
      cabin: {
        radio: true, seat: [0.41, 0.42, 0.43], insert: [0.74, 0.77, 0.79], seam: [1.6, 1.92, 0.31],
        tone: { door: [0.52, 0.56, 0.55], dash: [0.34, 0.36, 0.38], head: [0.62, 0.65, 0.66] },
        badge: { sides: 3, tone: [1.6, 1.92, 0.31] },
      },
    },
    aurore: {
      voice: "hyper", plateY: 0.414,
      cabin: {
        seat: [1.93, 1.88, 1.74], insert: [0.32, 1.21, 1.23], seam: [0.43, 1.82, 1.81],
        tone: { door: [0.49, 1.04, 1.04], dash: [0.38, 0.49, 0.55], head: [1.82, 1.86, 1.85] },
        badge: { sides: 4, tone: [0.38, 1.89, 1.88] },
      },
    },
  };

  // where lamps and vents are cut out of the shell: bands of the section, stations
  const CUT = {
    kestrel: { lamp: { z0: 1.93, z1: 2.28, b0: 7, b1: 9 }, vent: { z0: 0.58, z1: 0.94, b0: 6, b1: 6 } },
    vortice: { lamp: { z0: 1.82, z1: 2.12, b0: 7, b1: 9 }, vent: { z0: -0.87, z1: -0.51, b0: 5, b1: 6 } },
    aurore: { lamp: { z0: 2.03, z1: 2.31, b0: 7, b1: 9 }, vent: { z0: -0.815, z1: -0.375, b0: 5, b1: 6 } },
  };
  const bump = (z, c, w) => Math.exp(-Math.pow((z - c) / w, 2));

  function body(S, style, b) {
    const gt = style === "kestrel", track = style === "vortice", half = S.L * 0.5, [zF, zR] = S.axles;
    S.holes = [CUT[style].lamp, CUT[style].vent];
    S.sillPaint = S.openNose = true;
    S.openTail2 = !gt;                      // (the boot's lid takes the Kestrel's flat tail with it)
    S.soft = !track;
    S.round = !track;
    S.crisp = track;
    // End the opening before the fascia starts curving back into the wings.
    S.hoodXk = gt ? 0.68 : 0.55;
    S.hoodLip = 0.57;
    S.engineLip = 0.45;
    if (gt) S.lidCut = { y: 0.535, x: 0.500 };
    S.hoodKeys = gt ? [[1.28, 0.843], [1.83, 0.81], [2.19, 0.738]]
      : track ? [[1.32, 0.809], [1.67, 0.696], [2.04, 0.535]]
      : [[1.51, 0.815], [1.93, 0.731], [2.28, 0.62]];
    S.beltKeys = gt ? [[-1.28, 0.935], [-0.18, 0.848]]
      : track ? [[-1.34, 0.886], [-0.60, 0.79], [0.28, 0.72]]
      : [[-1.35, 0.944], [-0.65, 0.875], [0.11, 0.769]];
    // (a phone has the arches' own stations beside the first two hood keys, and does without the rest)
    S.extraStations = (phone ? S.hoodKeys.slice(2) : S.hoodKeys.concat(S.beltKeys)).map(([z]) => z);
    if (!phone) S.extraStations = S.extraStations.concat(A.arches(S));
    // Keep each arch above the tyre; draw the bottom of each door in under the shoulder. Over
    // the rear wheel a haunch, over the front one a wing, and a valley between wing and hood.
    S.sculpt = (z, p, q) => {
      const waist = ease(1 - Math.abs(z) / 1.1) * (1 - q.a), rear = bump(z, zR + 0.05, 0.52), fore = bump(z, zF + 0.05, 0.50), open = q.g < 0.02;
      p[P.F][0] -= waist * (gt ? 0.022 : track ? 0.026 : 0.010);
      p[P.R][0] += waist * (track ? 0.025 : 0.01);
      const lift = rear * (gt ? 0.026 : track ? 0.030 : 0.040) + (open ? fore * (gt ? 0.014 : track ? 0.016 : 0.022) : 0), wide = rear * (gt ? 0.016 : 0.012);
      p[P.S][1] += lift * 0.75; p[P.S][0] += wide; p[P.M][0] += wide * 0.6;
      p[P.G0][1] += lift; p[P.G0b][1] += lift;
      if (open && z > 0) {
        p[P.G1][1] -= 0.004 + fore * (track ? 0.012 : 0.008);
        p[P.R1][1] += gt ? 0.003 : -fore * 0.010;
        p[P.R2][1] += (gt ? 0.012 : 0.007) * ease((half - z) / 0.5);
      }
      // at both ends the flank stands upright: the nose and the tail are drawn up to one line there
      const e = ease((Math.abs(z) - half + 0.34) / 0.32); p[P.R][0] = lerp(p[P.R][0], p[P.M][0], e); p[P.F][0] = lerp(p[P.F][0], p[P.M][0], e); p[P.Lip][0] = lerp(p[P.Lip][0], p[P.M][0] - 0.022, e);
      if (q.a) for (let i = P.F; i <= P.G0; i++) p[i][1] = Math.max(p[i][1], p[i - 1][1] + 0.009);
    };
    // Bow confined to the overhangs. Neither doors nor arches need to slide.
    S.sweep = (x, z) => {
      const width = Math.abs(x);
      if (z > half - 0.57) return -(track ? 0.34 : gt ? 0.19 : 0.27) * width * width * ease((z - half + 0.57) / 0.57);
      if (z < 0.45 - half) return (track ? 0.09 : gt ? 0.18 : 0.32) * width * width * ease((0.45 - half - z) / 0.45);
      return 0;
    };
    for (const d of S.doors) {
      if (track) d.up = { y: 0.73, z: -0.1, a: 1.13, r: 0.23 };
      else if (!gt) d.up = { y: 0.46, z: -0.13, a: 0.72, r: 0.61 };
    }
    void b;
  }

  // ---- what the three have in common ----------------------------------------------------
  const both = (L) => L.concat(L.slice().reverse().filter((q) => Math.abs(q[0]) > 1e-6).map((q) => [-q[0], q[1]]));       // half a drawing, from the middle's foot round to the middle's top
  const mirrored = (L, s) => (s > 0 ? L : flip(L));
  // how high a closed drawing reaches at x: [foot, top]
  const span = (L, x) => { let lo = 9, hi = -9; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; const y = lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
  // a phone sees no wire in a mouth, only that it is dark, and corners where they are drawn
  const net = (cell) => (phone ? 0 : cell), soft = (L, r, n) => (phone ? L : round(L, r, n));
  const steps = (a, b, n) => { const L = []; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; };

  // the skirt between the wheels: a shelf that comes out toward the rear one
  function skirt(B, S, sec, s, mat, a, b, edge) {
    const z0 = S.axles[0] - S.wheelR - 0.060, z1 = S.axles[1] + S.wheelR + 0.060, y = S.yB + 0.006;
    const R = steps(z0, z1, phone ? 3 : 8).map((z, i, L) => { const x = sec(z).pts[P.Lip][0], o = lerp(a, b, ease(i / (L.length - 1))); return [V(s * (x - 0.05), y, z), V(s * (x + o - 0.004), y, z), V(s * (x + o), y + 0.007, z), V(s * (x + o - 0.006), y + 0.016, z), V(s * (x + 0.006), y + 0.044, z)]; });
    B.skin(mat, R, (q) => [s * 0.6, q[1] > y + 0.008 ? 1 : -1, 0]);
    if (edge) A.rod(B, edge, R.map((r) => r[2]), 0.006, { raw: true, k: 5 });
  }
  // where the bumpers meet the wings, the flap of the tank, rubber in the doors' gaps
  function gaps(B, S, sec, M, C, s, tank) {
    const [zF, zR] = S.axles, r = S.wheelR, seam = (path) => K.seam(B, S, sec, M, C, s, path);
    for (const d of S.doors) if (d.side === s) for (const z of [d.z0, d.z1]) A.jamb(B, S, sec, s, z, C.deep);
    if (phone) return;
    seam([[zF + r + 0.075, P.R + 0.3], [zF + r + 0.085, P.F], [zF + r + 0.10, P.M], [zF + r + 0.10, P.S - 0.1]]);
    seam([[zR - r - 0.075, P.R + 0.3], [zR - r - 0.085, P.F], [zR - r - 0.10, P.M], [zR - r - 0.12, P.S - 0.1]]);
    if (s === tank) { const z = zR + 0.02; seam(steps(0, 1, 8).map((t) => [z + Math.cos(t * 6.28319) * 0.078, P.S - 0.42 + Math.sin(t * 6.28319) * 0.30])); }
  }
  // a pod on an arm, the glass in it set back
  function mirror(B, S, sec, M, C, s, o) {
    const z = S.doors[0].z1 - 0.085, p = sec(z).pts, x = p[P.G0][0], y = p[P.G0][1];
    A.mirror(B, { shell: o.shell || M.paint, arm: C.graphite, glass: C.cut, edge: C.deep, lamp: C.amber }, Object.assign({ s: s, foot: V(s * (x - 0.012), y - 0.002, z + 0.040), at: V(s * (x + 0.170), y + 0.108, z - 0.030), w: 0.104, h: 0.050, d: 0.120, e: 0.66, taper: 0.16, yaw: 0.16, arm: 0.058 }, o));
  }
  const cup = (B, M, C, o, look, r, deep) => A.cup(B, { bright: C.bright, dark: C.deep, lit: M.front }, o, look, r, deep, 22);
  const pipe = (B, C, o, rx, ry, len, e) => A.tip(B, { bright: C.bright, deep: C.deep }, o, rear, rx, ry, len, e, 26);
  // fins under the tail, from the back axle's shadow out into the light
  function fins(B, C, X, y0, y1, f) {
    for (const x of X) for (const s of x ? [1, -1] : [1]) { const z = f(s * x), L = [[z + 0.26, y0 - 0.018], [z - 0.030, y0 - 0.004], [z - 0.052, y0 + 0.022], [z - 0.020, y1], [z + 0.06, y1]]; for (const d of [1, -1]) B.poly(C.graphite, L, null, (q) => V(s * x + d * 0.0045, q[1], q[0]), [d, 0, 0]); if (!phone) for (let i = 1; i < 3; i++) B.bar(C.graphite, V(s * x, L[i][1], L[i][0]), V(s * x, L[i + 1][1], L[i + 1][0]), 0.009, 0.002, [1, 0, 0]); }
  }

  /* ---- THE KESTREL: a fast tourer. A broad mouth with upright vanes, one round eye and a
     small one behind it under glass cut like an almond, four round lamps in a black band. */
  const kestrel = {
    lamp(B, S, sec, M, C, s) {
      const L = A.line([[2.264, 0.52], [2.236, 0.80], [2.150, 0.92], [2.060, 0.76], [1.970, 0.38], [1.946, 0.17], [2.000, 0.07], [2.120, 0.09], [2.226, 0.25]], phone ? 9 : 34, true), look = unit([s * 0.14, 0.06, 1]);
      const H = A.port(B, S, sec, s, CUT.kestrel.lamp, L, M.paint, { wall: C.graphite, floor: C.deep, lens: C.lens }, 0.085);
      cup(B, M, C, H.on(2.158, 0.500, -0.034), look, 0.0560, 0.062); cup(B, M, C, H.on(2.030, 0.310, -0.034), look, 0.0360, 0.046);
      A.rod(B, M.front, [[2.232, 0.30], [2.246, 0.52], [2.214, 0.76], [2.146, 0.855], [2.062, 0.700]].map((q) => H.on(q[0], q[1], -0.012)), 0.0085, { n: 16, k: 6, up: H.out });
      if (!phone) A.rod(B, C.bright, H.edge, 0.0060, { closed: true, raw: true, k: 5, up: H.out });
    },
    nose(B, S, sec, M, C) {
      const E = A.end(S, sec, 1, 0.060), n = phone ? 1 : 4, mouth = soft(both([[0, 0.248], [0.400, 0.258], [0.500, 0.395], [0.440, 0.528], [0.300, 0.552], [0, 0.560]]), [0, 0.06, 0.05, 0.05, 0.10, 0, 0.10, 0.05, 0.05, 0.06], n), slot = soft([[0.548, 0.236], [0.640, 0.250], [0.672, 0.330], [0.668, 0.420], [0.618, 0.402]], 0.022, n), th = (L) => L.map((q) => E.of(q[0], q[1]));
      A.panel(B, M.paint, E.ring, [th(mouth), th(slot), th(flip(slot))], (q) => E.at(q), front, [0.095, 0.26]);
      A.mouth(B, E, mouth, 0.15, C, { cell: net(0.024), sunk: 0.085, rim: C.bright, w: 0.018, k: 8 });
      // the vanes, bent as the mouth is bent, and a bar behind them
      const nv = phone ? 5 : 11; for (let i = -nv; i <= nv; i++) { const x = i * 0.462 / (nv + 0.5), [a, b] = span(mouth, x); A.rod(B, C.bright, steps(a + 0.004, b - 0.004, phone ? 1 : 5).map((y) => E.on(x, y, -0.020)), [phone ? 0.013 : 0.0075, 0.030], { raw: true, k: 6, up: front, caps: false }); }
      for (const s of [1, -1]) {
        const L = mirrored(slot, s); A.mouth(B, E, L, 0.11, C, { cell: net(0.022), sunk: 0.040, rim: C.graphite, w: 0.010, k: 5 });
        A.rod(B, C.bright, [[0.560, 0.292], [0.615, 0.306], [0.662, 0.328]].map((q) => E.on(s * q[0], q[1], -0.012)), [0.022, 0.006], { n: 6, k: 6, up: [0, 1, 0.1] });
      }
      A.lip(B, S, sec, C.graphite, C.bright, { mid: 0.044, side: 0.030, wide: 0.010 });
      // the needle in its ring
      { const o = E.on(0, 0.618, 0.004), d = unit([0, 0.35, 1]); B.lathe(C.bright, o, d, [[0.030, -0.006], [0.030, 0.006], [0.024, 0.007], [0.024, 0.001]], phone ? 10 : 24); B.disc(C.enamel, add(o, d, 0.0015), d, 0.0245, phone ? 10 : 24); B.bar(C.bright, add(o, [0, -0.018, 0.012]), add(o, [0, 0.019, -0.001]), 0.007, 0.004, d); }
    },
    side(B, S, sec, M, C, s) {
      const L = A.line([[0.925, 0.30], [0.905, 0.66], [0.820, 0.84], [0.690, 0.76], [0.605, 0.56], [0.625, 0.44], [0.760, 0.26], [0.870, 0.18]], phone ? 8 : 26, true), H = A.port(B, S, sec, s, CUT.kestrel.vent, L, M.paint, { wall: C.graphite, floor: C.deep }, 0.080);
      if (!phone) K.comb(B, C.rib, L.map((q) => [q[0], q[1] * 0.20]), 0.0125, 0.0026, (q) => H.on(q[0], q[1] / 0.20, -0.030), 0, H.out);
      // one blade of steel out of the vent and along the wing to the door
      const T = A.skinAt(S, sec, s), t = (z) => A.tOf(sec, z, 0.735); A.rod(B, C.bright, [0.918, 0.82, 0.70, 0.60, 0.535, 0.482].map((z) => add(T.at(z, t(z)), T.out(z, t(z)), z > 0.62 ? 0.002 : 0.004)), (k) => [0.024 - 0.012 * k, 0.010 - 0.005 * k], { n: 16, k: 6, up: (k) => T.out(lerp(0.918, 0.482, k), t(0.7)) });
      skirt(B, S, sec, s, C.graphite, 0.006, 0.020, C.bright); gaps(B, S, sec, M, C, s, -1); mirror(B, S, sec, M, C, s, {});
    },
    tail(B, S, sec, M, C) {
      const zT = -S.L / 2, f = (x) => zT + S.sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), n = phone ? 1 : 4, lay = (mat, L, d) => A.panel(B, mat, L, null, (q) => at(q[0], q[1], d), rear, [0.10, 0.4]);
      // a black band across the back, four lamps in it
      const band = soft(both([[0, 0.556], [0.590, 0.560], [0.664, 0.622], [0.658, 0.716], [0.600, 0.756], [0, 0.770]]), [0, 0.05, 0.05, 0.05, 0.05, 0, 0.05, 0.05, 0.05, 0.05], n); lay(C.graphite, band, 0.004); A.rod(B, C.bright, band.map((q) => at(q[0], q[1], 0.004)), 0.0070, { closed: true, raw: true, k: 5, up: rear });
      for (const s of [1, -1]) {
        for (const [x, r, clear] of [[0.562, 0.0640, false], [0.408, 0.0640, true]]) { const o = at(s * x, 0.660, 0.004), k = 26;
          if (phone) { B.lathe(M.tail, o, rear, [[r, 0], [r * 0.90, 0.018], [r * 0.70, 0.018]], 9); B.disc(clear ? C.cut : C.ruby, add(o, rear, 0.016), rear, r * 0.72, 9, 0.004); continue; }
          B.lathe(C.bright, o, rear, [[r + 0.007, 0], [r + 0.006, 0.013], [r + 0.001, 0.015], [r - 0.002, 0.006]], k); B.lathe(C.ruby, o, rear, [[r - 0.001, 0.006], [r * 0.80, 0.017], [r * 0.55, 0.020]].concat(clear ? [] : [[0, 0.023]]), k);
          B.lathe(M.tail, o, rear, [[r * 0.90, 0.0125], [r * 0.86, 0.0215], [r * 0.76, 0.0215], [r * 0.72, 0.0175]], k); if (clear) B.lathe(C.cut, o, rear, [[r * 0.56, 0.0200], [r * 0.50, 0.0225], [r * 0.30, 0.0235], [r * 0.28, 0.0190], [0, 0.0190]], k); }
      }
      { const o = at(0, 0.664, 0.004); B.lathe(C.bright, o, rear, [[0.036, 0], [0.036, 0.011], [0.029, 0.012], [0.029, 0.004]], phone ? 10 : 24); B.disc(C.enamel, add(o, rear, 0.005), rear, 0.0295, phone ? 10 : 24); B.bar(C.bright, add(o, [0, -0.022, -0.009]), add(o, [0, 0.024, -0.009]), 0.008, 0.004, rear); }
      // a lip along the boot's edge, thin as a card
      { const y = (x) => CBZ.carBody.upperY(sec(zT + 0.02), Math.abs(x)); A.rod(B, M.paint, steps(-0.62, 0.62, 10).map((x) => V(x, y(x) + 0.004 - 0.016 * Math.pow(Math.abs(x) / 0.62, 4), f(x) + 0.026)), (t) => [0.088, 0.030 - 0.016 * Math.pow(Math.abs(t * 2 - 1), 3)], { n: 26, k: 8, square: 3, up: [0, 1, -0.35] }); }
      // the black under the bumper, two pipes a side through it, fins between
      { const L = soft(both([[0, 0.248], [0.600, 0.250], [0.678, 0.312], [0.640, 0.384], [0.300, 0.392], [0.255, 0.350], [0, 0.350]]), [0, 0.03, 0.04, 0.04, 0.03, 0.03, 0, 0.03, 0.03, 0.04, 0.04, 0.03], n); lay(C.deep, L, 0.004); if (!phone) A.rod(B, C.graphite, L.map((q) => at(q[0], q[1], 0.004)), 0.010, { closed: true, raw: true, k: 5, up: rear }); }
      for (const s of [1, -1]) for (const x of [0.398, 0.518]) pipe(B, C, at(s * x, 0.322, 0.046), 0.0500, 0.0500, 0.075);
      fins(B, C, phone ? [0.10] : [0.07, 0.21], 0.246, 0.330, f);
    },
  };

  /* ---- THE VORTICE: made to go round corners. A nose like a snowplough with a blade under it
     and two fins at each corner; nothing at the back but a net, a line of light, two pipes and a wing. */
  const vortice = {
    lamp(B, S, sec, M, C, s) {
      const L = soft([[2.108, 0.12], [2.108, 0.60], [2.030, 0.90], [1.905, 0.74], [1.832, 0.20], [1.862, 0.06]], [0.016, 0.02, 0.03, 0.04, 0.02, 0.02], phone ? 1 : 3), look = unit([s * 0.10, 0.05, 1]);
      const H = A.port(B, S, sec, s, CUT.vortice.lamp, L, M.paint, { wall: C.graphite, floor: C.deep, lens: C.lens }, 0.078);
      cup(B, M, C, H.on(2.030, 0.300, -0.034), look, 0.0370, 0.050); cup(B, M, C, H.on(1.990, 0.590, -0.034), look, 0.0370, 0.050);
      // two arrowheads of light, one behind the other
      for (const [d, k] of [[0, 1], [-0.042, 0.82]]) A.rod(B, M.front, [[1.925 + d * 0.6, 0.16], [2.082 + d, 0.440], [1.985 + d, 0.440 + 0.36 * k]].map((q) => H.on(q[0], q[1], -0.014)), [0.0085, 0.0070], { raw: true, k: 5, up: H.out });
    },
    nose(B, S, sec, M, C) {
      const E = A.end(S, sec, 1, 0.050), n = phone ? 1 : 3, mouth = soft(both([[0, 0.166], [0.560, 0.168], [0.690, 0.206], [0.742, 0.336], [0.560, 0.312], [0.250, 0.268], [0, 0.262]]), [0, 0.03, 0.04, 0.02, 0.05, 0.08, 0, 0.08, 0.05, 0.02, 0.04, 0.03], n);
      A.panel(B, M.paint, E.ring, [mouth.map((q) => E.of(q[0], q[1]))], (q) => E.at(q), front, [0.095, 0.26]);
      A.mouth(B, E, mouth, 0.17, C, { cell: net(0.024), sunk: 0.070, rim: C.graphite, w: 0.013, k: 6 });
      for (const s of [1, -1]) {
        // two struts carry the nose over the blade, a thread of light behind the outer one
        A.rod(B, M.paint, [[0.300, 0.164], [0.345, 0.215], [0.405, 0.300]].map((q) => E.on(s * q[0], q[1], -0.012)), [0.030, 0.052], { n: 6, k: 8, up: front, square: 4 });
        A.rod(B, C.graphite, [[0.420, 0.206], [0.560, 0.224], [0.716, 0.270]].map((q) => E.on(s * q[0], q[1], -0.022)), [0.034, 0.007], { n: 6, k: 6, up: [0, 1, 0.12] });
        A.rod(B, C.graphite, [[0.420, 0.250], [0.560, 0.268], [0.724, 0.312]].map((q) => E.on(s * q[0], q[1], -0.022)), [0.034, 0.007], { n: 6, k: 6, up: [0, 1, 0.12] });
        // fins on the corner, one over the other
        const T = A.skinAt(S, sec, s); for (const [y, a] of phone ? [[0.235, 0.050]] : [[0.205, 0.052], [0.285, 0.042]]) { const Z = steps(2.215, 1.80, phone ? 3 : 8), top = Z.map((z, i) => { const k = i / (Z.length - 1), t = A.tOf(sec, z, y + 0.075 * k * k), o = a * Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.88)) * (0.5 + 0.8 * k); return [add(T.at(z, t), [-s * 0.008, 0, 0]), add(add(T.at(z, t), T.out(z, t), Math.max(0.001, o)), [0, 0.006, 0])]; }); B.skin(C.graphite, top.map((q) => [q[0], q[1]]), () => [0, 1, 0]); B.skin(C.graphite, top.map((q) => q.map((e) => add(e, [0, -0.006, 0]))), () => [0, -1, 0]); B.skin(C.graphite, top.map((q) => [q[1], add(q[1], [0, -0.006, 0])]), () => [s, 0, 0]); }
      }
      A.lip(B, S, sec, C.graphite, M.paint, { mid: 0.082, side: 0.072, wide: 0.046, up: 0.04 });
      // the shield: an arrow in enamel
      { const o = E.on(0, 0.338, 0.003), d = unit([0, 0.45, 1]), at = (x, y) => add(o, [x, y, -y * 0.45 + 0.004]); B.poly(C.bright, round([[0, -0.034], [0.026, -0.010], [0.026, 0.030], [-0.026, 0.030], [-0.026, -0.010]], 0.006, 2), null, (q) => at(q[0], q[1]), d); B.poly(C.enamel, [[0, -0.022], [0.014, 0.022], [0, 0.012], [-0.014, 0.022]], null, (q) => add(at(q[0], q[1]), d, 0.0015), d); }
    },
    side(B, S, sec, M, C, s) {
      const L = soft([[-0.530, 0.06], [-0.545, 0.94], [-0.715, 0.95], [-0.852, 0.66], [-0.852, 0.22], [-0.735, 0.05]], [0.02, 0.03, 0.05, 0.05, 0.05, 0.05], phone ? 1 : 3), H = A.port(B, S, sec, s, CUT.vortice.vent, L, M.paint, { wall: C.graphite, floor: C.deep }, 0.120);
      if (!phone) K.comb(B, C.rib, L.map((q) => [q[0], q[1] * 0.40]), 0.021, 0.0036, (q) => H.on(q[0], q[1] / 0.40, -0.070), 0, H.out);
      for (const v of [0.34, 0.64]) A.rod(B, M.paint, [-0.536, -0.64, -0.75, -0.846].map((z) => H.on(z, v + (z + 0.536) * 0.20, -0.008)), [0.014, 0.050], { n: 8, k: 6, up: H.out, square: 4 });
      A.rod(B, C.graphite, H.edge, 0.0075, { closed: true, raw: true, k: 5, up: H.out });
      skirt(B, S, sec, s, C.graphite, 0.040, 0.085, M.paint); gaps(B, S, sec, M, C, s, 1); mirror(B, S, sec, M, C, s, { shell: C.graphite, h: 0.044, w: 0.098, e: 0.56, d: 0.10 });
      // the skirt's own fin before the rear wheel
      { const z = S.axles[1] + S.wheelR + 0.075, x = sec(z).pts[P.Lip][0] + 0.070, F = [[z, S.yB + 0.012], [z + 0.004, S.yB + 0.190], [z + 0.050, S.yB + 0.200], [z + 0.230, S.yB + 0.012]]; for (const d of [1, -1]) B.poly(C.graphite, F, null, (q) => V(s * (x + d * 0.004), q[1], q[0]), [s * d, 0, 0]); A.rod(B, M.paint, F.slice(1).map((q) => V(s * x, q[1], q[0])), 0.008, { raw: true, k: 5 }); }
    },
    tail(B, S, sec, M, C) {
      const E = A.end(S, sec, -1, 0.024), n = phone ? 1 : 3, back = soft(both([[0, 0.330], [0.520, 0.330], [0.720, 0.372], [0.806, 0.530], [0.796, 0.716], [0.640, 0.704], [0.300, 0.640], [0, 0.628]]), [0, 0.04, 0.05, 0.05, 0.02, 0.05, 0.10, 0, 0.10, 0.05, 0.02, 0.05, 0.05, 0.04], n), low = soft(both([[0, 0.200], [0.640, 0.200], [0.700, 0.236], [0.600, 0.296], [0, 0.296]]), [0, 0.02, 0.03, 0.03, 0, 0.03, 0.03, 0.02], n), th = (L) => L.map((q) => E.of(q[0], q[1]));
      A.panel(B, M.paint, E.ring, [th(back), th(low)], (q) => E.at(q), rear, [0.10, 0.28]);
      A.mouth(B, E, back, 0.16, C, { cell: net(0.030), sunk: 0.060, rim: C.graphite, w: 0.013, k: 6 }); A.mouth(B, E, low, 0.10, C, { rim: null, wall: C.graphite });
      for (const s of [1, -1]) {
        // light: a swallow's wing, a second feather under it
        const w = (L, d, r) => A.rod(B, M.tail, L.map((q) => E.on(s * q[0], q[1], d)), r, { raw: true, k: 6, up: rear });
        w([[0.150, 0.606], [0.300, 0.618], [0.470, 0.650], [0.640, 0.682], [0.770, 0.694], [0.782, 0.610], [0.774, 0.530]], -0.012, [0.0165, 0.012]); if (!phone) w([[0.440, 0.612], [0.640, 0.648], [0.736, 0.656], [0.742, 0.590]], -0.022, [0.0070, 0.008]);
        A.rod(B, C.graphite, [[0.150, 0.590], [0.300, 0.601], [0.470, 0.632], [0.640, 0.664], [0.752, 0.676], [0.762, 0.606], [0.754, 0.526]].map((q) => E.on(s * q[0], q[1], -0.024)), [0.022, 0.018], { raw: true, k: 4, up: rear, caps: false });
        pipe(B, C, E.on(s * 0.392, 0.468, 0.020), 0.0720, 0.0720, 0.110);
      }
      // what the plate hangs on
      B.quad(C.graphite, E.on(-0.275, 0.385, -0.004), E.on(0.275, 0.385, -0.004), E.on(0.275, 0.497, -0.004), E.on(-0.275, 0.497, -0.004), rear);
      fins(B, C, phone ? [0.14, 0.46] : [0, 0.17, 0.34, 0.51], 0.176, 0.292, (x) => E.on(x, 0.25)[2]);
      // ribs over the engine, each a finger over the next
      { const T = [1, -1].map((s) => A.skinAt(S, sec, s)), n2 = phone ? 4 : 7; for (let i = 0; i < n2; i++) { const z = lerp(-1.46, -1.98, i / (n2 - 1)), w = 1 - 0.30 * i / (n2 - 1), t0 = 13 - 1.62 * w, row = (h, dz) => [T[1].at(z + dz, t0), T[1].at(z + dz, 12.4), T[0].at(z + dz, 13), T[0].at(z + dz, 12.4), T[0].at(z + dz, t0)].map((q) => add(q, [0, h, 0])); A.rod(B, C.graphite, row(0.012, 0), [0.060, 0.010], { n: phone ? 6 : 12, k: 6, up: [0, 1, -0.28], square: 4 }); B.skin(C.deep, [row(0.003, 0.036), row(0.003, -0.036)], () => up); } }
      wing(B, S, sec, M, C);
    },
  };
  // the wing: a true section, hung from above by two swans' necks, a plate at each end
  function wing(B, S, sec, M, C) {
    const z = -S.L * 0.5 + 0.30, y = sec(z).pts[P.RC][1] + 0.235, W = 0.945, secs = (phone ? [-1, -0.4, 0.4, 1] : [-1, -0.75, -0.45, -0.15, 0.15, 0.45, 0.75, 1]).map((x) => ({ o: V(x * W, y - 0.018 * x * x, z), c: 0.265 - 0.030 * x * x, t: 0.034, a: 0.16 + 0.05 * (1 - x * x), camber: 0.010 }));
    A.foil(B, C.graphite, C.graphite, secs, 8); A.rod(B, M.paint, secs.map((q) => { const c = q.c + 0.004; return add(q.o, [0, Math.sin(q.a) * c + 0.020, -Math.cos(q.a) * c]); }), [0.007, 0.034], { raw: true, k: 5 });
    for (const s of [1, -1]) {
      const L = soft([[0.060, -0.052], [0.044, 0.030], [-0.170, 0.066], [-0.305, 0.076], [-0.318, -0.018], [-0.240, -0.066]], [0.03, 0.03, 0.05, 0.02, 0.04, 0.05], phone ? 1 : 4).map((q) => V(s * W, y - 0.012 + q[1], z + q[0])); for (const d of [1, -1]) B.poly(M.paint, L.map((q) => [q[2], q[1]]), null, (q) => V(s * W + d * 0.005, q[1], q[0]), [d, 0, 0]); A.rod(B, C.graphite, L, [0.012, 0.006], { closed: true, raw: true, k: 4, up: [s, 0, 0] });
      const x = s * 0.500, yd = sec(z + 0.10).pts, g = CBZ.carBody.upperY(sec(z + 0.16), 0.5); void yd; A.rod(B, C.graphite, [V(x, g - 0.012, z + 0.170), V(x, g + 0.105, z + 0.155), V(x, y + 0.040, z + 0.075), V(x, y + 0.062, z - 0.035), V(x, y + 0.036, z - 0.110)], [0.016, 0.050], { n: 14, k: 6, up: (t) => [0, Math.cos(t * 2.2 - 1.35 + 0), 1 - t], square: 4 });
    }
  }

  /* ---- THE AURORE: a wave. Two lines of steel run together to a point in its nose; behind,
     one blade of light from hip to hip in a hollow, and a spine of ribs that thins out to nothing. */
  const aurore = {
    lamp(B, S, sec, M, C, s) {
      const L = A.line([[2.296, 0.90], [2.262, 0.965], [2.200, 0.80], [2.122, 0.50], [2.064, 0.21], [2.040, 0.055], [2.078, 0.030], [2.156, 0.17], [2.226, 0.44], [2.282, 0.74]], phone ? 10 : 36, true), look = unit([s * 0.10, 0.08, 1]);
      const H = A.port(B, S, sec, s, CUT.aurore.lamp, L, M.paint, { wall: C.graphite, floor: C.deep, lens: C.lens }, 0.070), n = phone ? 2 : 4;
      for (let i = 0; i < n; i++) { const t = i / (n - 1); cup(B, M, C, H.on(lerp(2.236, 2.090, t), lerp(0.765, 0.175, t), -0.026), look, lerp(0.0255, 0.0215, t), 0.036); }
      A.rod(B, M.front, [[2.281, 0.86], [2.258, 0.69], [2.206, 0.445], [2.142, 0.205], [2.080, 0.060]].map((q) => H.on(q[0], q[1], -0.010)), 0.0085, { n: 14, k: 6, up: H.out });
      if (!phone) A.rod(B, C.bright, H.edge, 0.0055, { closed: true, raw: true, k: 5, up: H.out });
    },
    nose(B, S, sec, M, C) {
      const E = A.end(S, sec, 1, 0.078), n = phone ? 1 : 4, mouth = soft(both([[0, 0.200], [0.380, 0.204], [0.560, 0.240], [0.590, 0.318], [0.430, 0.378], [0.150, 0.392], [0, 0.392]]), [0, 0.05, 0.05, 0.05, 0.08, 0.06, 0, 0.06, 0.08, 0.05, 0.05, 0.05], n), slit = soft([[0.648, 0.226], [0.690, 0.246], [0.706, 0.330], [0.690, 0.416], [0.664, 0.404]], 0.014, n), th = (L) => L.map((q) => E.of(q[0], q[1]));
      A.panel(B, M.paint, E.ring, [th(mouth), th(slit), th(flip(slit))], (q) => E.at(q), front, [0.095, 0.26]);
      A.mouth(B, E, mouth, 0.16, C, { cell: net(0.021), sunk: 0.075, rim: C.graphite, w: 0.012, k: 6 });
      // blades across the mouth, bent as it is bent
      for (const [y, w] of phone ? [[0.290, 0.560]] : [[0.248, 0.555], [0.296, 0.572], [0.344, 0.490]]) A.rod(B, C.bright, steps(-w, w, phone ? 6 : 16).map((x) => E.on(x, y + 0.010 * Math.pow(x / w, 2), -0.020 - 0.020 * Math.pow(x / w, 4))), [0.034, 0.0065], { raw: true, k: 6, up: [0, 1, 0.10], caps: false });
      for (const s of [1, -1]) {
        A.mouth(B, E, mirrored(slit, s), 0.09, C, { rim: C.graphite, w: 0.008, k: 4 });
        // the two lines: from the chin up over the nose, apart
        A.rod(B, C.bright, [[0.010, 0.192], [0.034, 0.262], [0.068, 0.345], [0.100, 0.412], [0.130, 0.462]].map((q, i) => E.on(s * q[0], q[1], 0.006 - i * 0.0016)), (t) => [0.021 - 0.014 * t * t, 0.018 - 0.013 * t * t], { n: 14, k: 8, up: [0, 0.3, 1], square: 3 });
      }
      A.lip(B, S, sec, C.graphite, C.bright, { mid: 0.062, side: 0.044, wide: 0.014 });
      { const o = E.on(0, 0.430, 0.004), d = unit([0, 0.40, 1]); B.lathe(C.bright, o, d, [[0.030, -0.008], [0.030, 0.005], [0.0255, 0.007], [0.0255, 0.002]], phone ? 10 : 24); B.disc(C.enamel, add(o, d, 0.0025), d, 0.026, phone ? 10 : 24); if (!phone) for (const s of [1, -1]) B.bar(C.bright, add(o, [0, -0.015, 0.010]), add(o, [s * 0.0125, 0.013, -0.001]), 0.0055, 0.003, d); }
    },
    side(B, S, sec, M, C, s) {
      const L = A.line([[-0.388, 0.24], [-0.440, 0.56], [-0.545, 0.84], [-0.690, 0.94], [-0.792, 0.82], [-0.802, 0.54], [-0.752, 0.26], [-0.630, 0.10], [-0.480, 0.10]], phone ? 9 : 34, true), H = A.port(B, S, sec, s, CUT.aurore.vent, L, M.paint, { wall: C.graphite, floor: C.deep }, 0.080);
      if (!phone) K.comb(B, C.rib, L.map((q) => [q[0], q[1] * 0.44]), 0.021, 0.0034, (q) => H.on(q[0], q[1] / 0.44, -0.050), 0, H.out);
      // steel along the edge the air meets first, and one leaf in the mouth
      A.rod(B, C.bright, [[-0.560, 0.862], [-0.440, 0.560], [-0.388, 0.250], [-0.470, 0.105], [-0.630, 0.098]].map((q) => H.on(q[0], q[1], 0.001)), (t) => 0.006 + 0.010 * Math.sin(Math.PI * t), { n: 20, k: 7, up: H.out });
      A.rod(B, M.paint, [[-0.450, 0.300], [-0.600, 0.430], [-0.790, 0.600]].map((q) => H.on(q[0], q[1], -0.022)), (t) => [0.012, 0.055 - 0.020 * t], { n: 10, k: 6, up: H.out, square: 3 });
      skirt(B, S, sec, s, C.graphite, 0.016, 0.050, C.bright); gaps(B, S, sec, M, C, s, 1); mirror(B, S, sec, M, C, s, { e: 0.86, h: 0.048, taper: 0.22 });
    },
    tail(B, S, sec, M, C) {
      const E = A.end(S, sec, -1, 0.060), n = phone ? 1 : 4, hollow = soft(both([[0, 0.496], [0.440, 0.502], [0.610, 0.526], [0.656, 0.580], [0.600, 0.634], [0.400, 0.654], [0, 0.664]]), [0, 0.06, 0.05, 0.05, 0.05, 0.06, 0, 0.06, 0.05, 0.05, 0.05, 0.06], n), low = soft(both([[0, 0.214], [0.540, 0.216], [0.618, 0.254], [0.590, 0.342], [0.420, 0.366], [0.250, 0.336], [0, 0.332]]), [0, 0.03, 0.04, 0.05, 0.05, 0.04, 0, 0.04, 0.05, 0.05, 0.04, 0.03], n), th = (L) => L.map((q) => E.of(q[0], q[1]));
      A.panel(B, M.paint, E.ring, [th(hollow), th(low)], (q) => E.at(q), rear, [0.10, 0.28]);
      A.mouth(B, E, hollow, 0.095, C, { wall: C.graphite, rim: C.graphite, w: 0.008, k: 5 }); A.mouth(B, E, low, 0.12, C, { cell: net(0.026), sunk: 0.055, rim: C.graphite, w: 0.010, k: 5 });
      // the blade of light, thickest in the middle, on a leaf of steel
      const X = steps(-1, 1, phone ? 10 : 28), y = (x) => 0.592 + 0.016 * (1 - x * x) - 0.010 * Math.pow(Math.abs(x), 6); A.rod(B, M.tail, X.map((x) => E.on(x * 0.618, y(x), -0.012)), (t) => [0.013 + 0.007 * Math.sin(Math.PI * t), 0.014], { raw: true, k: 6, up: rear }); A.rod(B, C.bright, X.map((x) => E.on(x * 0.612, y(x) - 0.021, -0.020)), [0.040, 0.005], { raw: true, k: 4, up: [0, 1, 0.1] });
      if (!phone) for (const d of [-0.052, 0.030]) A.rod(B, C.rib, X.map((x) => E.on(x * 0.560, y(x) + d - 0.010, -0.055)), [0.050, 0.006], { raw: true, k: 4, up: [0, 1, 0.1], caps: false });
      { const o = E.on(0, 0.700, 0.003), d = unit([0, 0.5, -1]); for (const s of [1, -1]) A.rod(B, C.bright, [add(o, [0, -0.020, 0]), add(o, [s * 0.012, 0.002, 0.010]), add(o, [s * 0.030, 0.020, 0.018])], [0.0075, 0.006], { raw: true, k: 5, up: d }); }
      for (const s of [1, -1]) pipe(B, C, E.on(s * 0.440, 0.292, 0.026), 0.0920, 0.0430, 0.100, 0.80);
      fins(B, C, phone ? [0.12] : [0.09, 0.26], 0.206, 0.328, (x) => E.on(x, 0.27)[2]);
      // the spine: ribs over the engine that narrow to the tail
      { const T = [1, -1].map((s) => A.skinAt(S, sec, s)), n2 = phone ? 4 : 9; for (let i = 0; i < n2; i++) { const k = i / (n2 - 1), z = lerp(-1.62, -2.24, k), t0 = 13 - lerp(1.30, 0.34, ease(k)), row = (h, dz) => [T[1].at(z + dz, t0), T[1].at(z + dz, (t0 + 13) / 2), T[0].at(z + dz, 13), T[0].at(z + dz, (t0 + 13) / 2), T[0].at(z + dz, t0)].map((q) => add(q, [0, h, 0])); A.rod(B, C.graphite, row(0.010, 0), (t) => [0.030 + 0.022 * Math.sin(Math.PI * t), 0.009], { n: phone ? 5 : 12, k: 6, up: [0, 1, -0.30] }); B.skin(C.deep, [row(0.0025, 0.028), row(0.0025, -0.028)], () => up); } }
    },
  };
  const shapes = { kestrel, vortice, aurore };

  // deep: the dark of a mouth; on a phone all of it is the body's own black
  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x06080a), dark: K.matte(0x0d0f11), rib: K.matte(0x25282d), graphite: K.lacquer(0x13171c), bright: K.metal(0xc4cbd3), cut: K.metal(0xdfe9f2), ruby: K.lacquer(0x5e050b), amber: K.lacquer(0x9a4a0a), enamel: K.lacquer(0x14233a), lens: K.lens() };
    if (phone && !slim) slim = Object.assign({}, set, { lens: null }); if (phone && trim) slim.deep = slim.dark = slim.rib = trim; return phone ? slim : set;
  }

  // Extra cockpit pieces only exist in the near cabin. Keep the wheel and
  // working dial needles of the regular cockpit unobstructed.
  function cockpit(I, version) {
    const B = new Bench(), root = new T.Group(), gt = version === versions.kestrel, track = version === versions.vortice;
    const accent = K.dye(gt ? 0xd4a454 : track ? 0xc3de18 : 0x16c2cf), ink = K.dye(0x131618);
    const y = I.dashTopY - 0.109, z = I.dashFaceZ - 0.035;
    for (const d of I.cluster.dials) {
      B.lathe(accent, V(d.x, d.y, d.z - 0.004), rear, [[d.r * 1.1, 0], [d.r * 1.04, 0.01]], phone ? 12 : 24);
    }
    if (track) {
      for (const seat of I.seatLayout.seats) for (const sign of [-1, 1]) {
        const shoulder = V(seat.x + sign * 0.115, seat.cushionY + 0.478, seat.z - 0.22);
        const buckle = V(seat.x + sign * 0.031, seat.cushionY + 0.07, seat.z - 0.11);
        B.bar(accent, shoulder, buckle, 0.041, 0.008, front);
      }
      for (let j = -2; j <= 2; j++) {
        const x = j * 0.037;
        B.bar(ink, V(x, y, z + 0.016), V(x, y + 0.024, z - 0.012), 0.027, 0.014, up);
        B.bar(accent, V(x - 0.01, y + 0.023, z - 0.02), V(x + 0.01, y + 0.023, z - 0.02), 0.008, 0.007, up);
      }
    } else if (gt) {
      const o = V(-0.315, y + 0.02, z);
      B.lathe(accent, o, rear, [[0.046, -0.023], [0.048, 0.005], [0.041, 0.008]], 16);
      B.disc(ink, o, rear, 0.041, 16);
      for (const [dx, dy] of [[0.033, 0.012], [-0.017, 0.018]]) B.bar(accent, add(o, rear, 0.005), add(o, [dx, dy, -0.005]), 0.004, 0.003, rear);
    } else {
      for (const s of [-1, 1]) {
        const wheel = I.wheel;
        B.bar(accent, V(wheel.x + s * 0.109, wheel.y + 0.053, wheel.z + 0.049),
          V(wheel.x + s * 0.077, wheel.y - 0.022, wheel.z + 0.049), 0.028, 0.01, rear);
      }
    }
    B.hang(root);
    return root;
  }

  for (const [style, version] of Object.entries(versions)) {
    CBZ.carHero[style] = {
      plateY: version.plateY, cabin: version.cabin, voice: version.voice,
      pit: I => cockpit(I, version),
      spec: (S, b) => body(S, style, b),
      dress(root, S, loft, M) {
        const B = new Bench(), C = mats(M.trim), sec = loft.section, car = shapes[style];
        car.nose(B, S, sec, M, C); car.tail(B, S, sec, M, C);
        for (const s of [1, -1]) { car.lamp(B, S, sec, M, C, s); car.side(B, S, sec, M, C, s); }
        B.hang(root);
      },
    };
  }
})();
