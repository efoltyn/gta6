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
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, strip, atY } = K, flow = CBZ.carBody.mono, thin = K.phone;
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
    // the flank stands upright at the very front, where the nose is laid on as one piece
    { const e = ease((z - 1.96) / 0.19); if (e > 0) { p[P.R][0] = lerp(p[P.R][0], p[P.M][0], e); p[P.F][0] = lerp(p[P.F][0], p[P.M][0], e); p[P.Lip][0] = lerp(p[P.Lip][0], p[P.M][0] - 0.040, e); } }
    // the hood: two wings and between them a back like a sleeping animal's
    if (z > 0.36 && flat > 0.5) { const dip = 0.050 * Math.exp(-Math.pow((z - 1.34) / 0.42, 2)), X = [0.85, 0.66, 0.36, 0], H = [-0.10, 0.55, 0.40, 0]; const lamp = ease((z - 1.45) / 0.15); p[P.G0b][0] = lerp(g0 - 0.030, g0 - 0.060, lamp); p[P.G0b][1] = q.ye + 0.012; for (let i = 0; i < 4; i++) { p[P.G1 + i][0] = i ? g0 * X[i] : lerp(g0 * 0.85, g0 - 0.150, lamp); p[P.G1 + i][1] = q.ye + 0.052 * (1 - Math.pow(X[i], 2.2)) - dip * H[i]; } }
  }
  const steps = (a, b, n) => { const L = []; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; }, front = [0, 0, 1], back = [0, 0, -1];
  const HORN = [[0, 0.004], [0.021, 0.022], [0.020, 0.098], [0, 0.116]];        // (a bumper's guard, on a phone)
  const LAMP = { b0: 8, b1: 9, z0: 1.60, z1: 2.03 }, GILL = { b0: 5, b1: 5, z0: 0.50, z1: 0.80 };

  /* ---- THE NOSE: a mouth in a ring of chrome, a net of bright wire in it, a badge that
     floats in the net; two little bumpers that would not hold a bicycle. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, E = A.end(S, sec, 1, 0.046), cy = 0.420, rx = 0.288, ry = 0.080, n = thin ? 14 : 36, oval = (kx, ky) => { const L = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319, c = Math.cos(t), e = Math.sin(t); L.push([Math.sign(c) * Math.pow(Math.abs(c), 0.86) * rx * kx, cy + Math.sign(e) * Math.pow(Math.abs(e), 0.86) * ry * ky]); } return L; }, O = oval(1, 1);
    A.panel(B, M.paint, E.ring, [O.map((q) => E.of(q[0], q[1]))], (q) => E.at(q), front, [0.075, 0.26]); A.mouth(B, E, O, 0.16, C, { rim: C.bright, w: 0.024, k: 8 });
    // the net: wires bent as the mouth is bent, the upright ones in front
    const hy = (x) => ry * 0.97 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / (rx * 0.98), 2.3)), 0.43), nv = thin ? 7 : 15, wire = (L, w) => A.rod(B, C.bright, L, w, { raw: true, k: 5, up: front, caps: false });
    for (let i = -(nv >> 1); i <= nv >> 1; i++) { const x = i * rx * 1.90 / nv, h = hy(x); if (h > 0.01) wire(steps(cy - h, cy + h, thin ? 1 : 3).map((y) => E.on(x, y, -0.026)), [0.0050, 0.012]); } for (const k of thin ? [-0.33, 0.33] : [-0.66, -0.33, 0, 0.33, 0.66]) { const w = rx * 0.97 * Math.pow(1 - Math.pow(Math.abs(k), 2.3), 0.43); wire(steps(-w, w, thin ? 3 : 9).map((x) => E.on(x, cy + k * ry, -0.033)), [0.0045, 0.010]); }
    // the horse's place: a shield of gold that floats in it, and the maker's coin on the hood
    { const o = E.on(0, cy, -0.014), v = (x, y, d) => add(o, [x, y, d]); for (const e of [1, -1]) { B.quad(C.gold, v(0, -0.036, 0), v(e * 0.024, -0.010, 0), v(e * 0.026, 0.030, 0), v(0, 0.012, 0.007), [e * 0.3, 0, 1]); B.tri(C.gold, v(0, -0.036, 0), v(0, 0.012, 0.007), v(e * 0.024, -0.010, 0), [e * 0.3, 0, 1]); } }
    { const o = V(0, p[P.RC][1] - 0.006, zN - 0.055), d = unit([0, 0.8, 0.6]); B.lathe(C.bright, o, d, [[0.026, 0], [0.026, 0.006], [0.020, 0.009], [0.019, 0.006]], thin ? 9 : 20); B.disc(C.red, add(o, d, 0.0065), d, 0.0195, thin ? 9 : 20, 0.002); }
    for (const s of [1, -1]) {
      const W = A.skinAt(S, sec, s), y = 0.330, on = (z, d) => { const t = A.tOf(sec, z, y); return add(W.at(z, t), W.out(z, t), d); };
      bumper(B, C, [E.on(s * 0.290, y, 0.026), E.on(s * 0.350, y, 0.032), E.on(s * 0.400, y, 0.033), on(2.140, 0.032), on(2.075, 0.030), on(1.985, 0.026), on(1.880, 0.018)], s, 1); if (!thin) for (const o of [E.on(s * 0.355, y, 0.0), on(1.97, 0)]) B.tube(C.dark, o, add(o, [s * 0.012, 0, 0.022]), 0.010, 0.010, 6);
      B.lathe(C.bright, E.on(s * 0.300, y - 0.058, 0.032), [0, 1, 0], thin ? HORN : [[0, 0], [0.016, 0.005], [0.022, 0.028], [0.022, 0.088], [0.015, 0.111], [0, 0.117]], thin ? 6 : 16);
      // a round lamp for the corners, the size of a coin
      const o = E.on(s * 0.376, 0.428, 0), d = unit([s * 0.62, 0, 1]), k = thin ? 8 : 20; B.lathe(C.bright, o, d, [[0.030, -0.012], [0.030, 0.006], [0.027, 0.010], [0.024, 0.006]], k); if (thin) B.disc(C.amber, add(o, d, 0.006), d, 0.025, k, 0.010); else B.lathe(C.amber, o, d, [[0.0245, 0.006], [0.019, 0.013], [0.014, 0.012], [0.008, 0.017], [0, 0.018]], k);
    }
  }
  // half a bumper: one bent tube of chrome, flat like a finger, that thins out where it ends
  function bumper(B, C, L, s, dir) {
    A.rod(B, C.bright, L, (t) => { const e = Math.min(1, t / 0.05, (1 - t) / 0.22), k = 0.45 + 0.55 * Math.sqrt(Math.max(0, e * (2 - e))); return [0.019, 0.042 * k]; }, { n: thin ? 14 : 30, k: 8, square: 2.4, up: [0, 1, 0] }); void s; void dir;
  }
  /* ---- A LAMP under a teardrop of glass: a silver bowl, a round lens as clear as water,
     a ring that was turned and not pressed. */
  function lamp(B, S, sec, M, C, s) {
    const L = A.line([[2.018, 0.48], [1.992, 0.80], [1.905, 0.95], [1.780, 0.88], [1.670, 0.68], [1.614, 0.50], [1.670, 0.34], [1.780, 0.13], [1.905, 0.05], [1.992, 0.17]], thin ? 9 : 34, true), H = A.port(B, S, sec, s, LAMP, L, M.paint, { wall: C.steel, floor: C.steel, lens: C.lens, rim: C.bright, w: 0.011 }, 0.085), look = unit([s * 0.07, 0.16, 1]);
    A.cup(B, { bright: C.bright, dark: C.dark, lit: M.front }, H.on(1.872, 0.50, -0.043), look, thin ? 0.062 : 0.0660, 0.056, 28);
    if (C.glint) { const q = (z, v) => H.on(z, v, 0.0025); B.quad(C.glint, q(1.80, 0.24), q(1.83, 0.22), q(1.76, 0.80), q(1.73, 0.77), H.out); B.quad(C.glint, q(1.850, 0.20), q(1.860, 0.195), q(1.790, 0.84), q(1.780, 0.83), H.out); }
  }
  function flank(B, S, sec, M, C, s) {
        // the gills: one opening that leans back, three blades of chrome standing in it
    { const L = K.round([[0.776, 0.06], [0.726, 0.94], [0.522, 0.94], [0.572, 0.06]], thin ? 0 : 0.026, thin ? 1 : 4), H = A.port(B, S, sec, s, GILL, L, M.paint, { wall: C.dark, floor: C.deep, rim: C.bright, w: 0.011 }, 0.075);
      for (let k = 0; k < 3; k++) { const z0 = 0.735 - k * 0.052, R = steps(0.05, 0.95, thin ? 1 : 3).map((v) => { const z = z0 - v * 0.056; return [H.on(z + 0.006, v, -0.028), H.on(z - 0.008, v, 0.002), H.on(z - 0.013, v, 0.000)]; }); B.skin(C.bright, R, () => add(H.out, [0, 0, 0.7])); } }
    for (const d of S.doors) if (d.side === s) for (const z of [d.z0, d.z1]) A.jamb(B, S, sec, s, z, C.deep);
    // a thread of chrome along the sill
    strip(B, C.bright, S, sec, s, [0.88, 0.5, 0, -0.4, -0.70].map((z) => [z, P.R + 0.12]), 0.014, 0.008);
    // the filler: a lid like a watch, on the left hip
    if (s > 0) { const z = -1.40, a = sec(z).pts, o = V((a[P.S][0] + a[P.G0][0]) / 2, (a[P.S][1] + a[P.G0][1]) / 2, z), n = unit([a[P.G0][1] - a[P.S][1], a[P.S][0] - a[P.G0][0], 0]); B.lathe(C.bright, o, n, [[0.048, -0.004], [0.048, 0.010], [0.042, 0.016], [0.012, 0.019], [0, 0.019]], thin ? 12 : 22); B.bar(C.bright, add(add(o, n, 0.018), [0, 0, 0.05]), add(add(o, n, 0.018), [0, 0, -0.012]), 0.012, 0.008, n); }
  }
  /* ---- THE TAIL: it lets itself down like a hem. Two round lamps a side in cups of
     chrome, four pipes, a handle one turns. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0)), n = 20;
    for (const s of [1, -1]) {
      // a red one to stop by and an orange one to turn by, turned like the knobs of a wireless, on one foot of chrome
      const W = A.skinAt(S, sec, s), wide = p[P.M][0]; for (const [x, y, r, red] of [[0.446, 0.548, 0.0470, true], [0.340, 0.552, 0.0330, false]]) {
        const o = at(s * x, y, -0.006), d = unit([s * 0.52 * x / 0.45, 0.06, -1]), k = n + 6, m = red ? C.ruby : C.amber; if (thin) { B.lathe(C.bright, o, d, [[r * 1.16, 0], [r * 0.96, 0.026]], 9); B.disc(red ? M.tail : m, add(o, d, 0.022), d, r * 0.98, 9, 0.018); continue; }
        B.lathe(C.bright, o, d, [[r * 1.24, -0.020], [r * 1.22, 0.006], [r * 1.10, 0.016], [r * 1.12, 0.026], [r * 1.04, 0.031], [r * 0.97, 0.026]], k); B.lathe(m, o, d, [[r * 0.98, 0.026], [r * 0.86, 0.038], [r * 0.66, 0.040], [r * 0.52, 0.036], [r * 0.40, 0.041], [r * 0.22, 0.050], [0, 0.053]], k); if (red) B.lathe(M.tail, o, d, [[r * 0.90, 0.0345], [r * 0.85, 0.0435], [r * 0.68, 0.0455], [r * 0.60, 0.0385]], k);
      }
      const y = 0.365, on = (z, e) => { const t = A.tOf(sec, z, y); return add(W.at(z, t), W.out(z, t), e); };
      bumper(B, C, [at(s * 0.232, y, 0.030), at(s * 0.32, y, 0.034), at(s * 0.43, y, 0.034), at(s * (wide - 0.022), y, 0.030), on(-2.125, 0.032), on(-2.045, 0.029), on(-1.945, 0.026), on(-1.830, 0.018)], s, -1); if (!thin) for (const o of [at(s * 0.40, y, -0.004), on(-1.96, -0.002)]) B.tube(C.dark, o, add(o, [s * 0.014, 0, -0.022]), 0.010, 0.010, 6);
      B.lathe(C.bright, at(s * 0.262, y - 0.060, 0.036), [0, 1, 0], thin ? HORN : [[0, 0], [0.016, 0.005], [0.022, 0.028], [0.022, 0.093], [0.015, 0.116], [0, 0.122]], thin ? 6 : 16);
      // four pipes, sawn off where the car ends
      for (const x of [0.300, 0.364]) A.tip(B, { bright: C.bright, deep: C.deep }, V(s * x, 0.234, zT + 0.022), unit([0, -0.03, -1]), 0.0265, 0.0265, 0.16, 1, 18);
      // hinges of the boot, outside, like a trunk's
      { const z = -1.13, q = sec(z).pts[P.R2], w = sec(z - 0.12).pts[P.R2]; B.bar(thin ? C.dark : C.bright, V(s * q[0], q[1] + 0.006, z + 0.03), V(s * w[0], w[1] + 0.008, z - 0.12), 0.018, 0.008, [0, 1, 0]); }
    }
    { const y = 0.590, br = thin ? C.dark : C.bright; if (!thin) B.lathe(br, at(0, y, -0.002), back, [[0.016, 0], [0.016, 0.014], [0, 0.016]], 12); B.bar(br, at(-0.046, y, 0.018), at(0.046, y, 0.018), 0.016, 0.012, back); const h = [[-0.150, 0.500], [-0.12, 0.520], [0.12, 0.520], [0.150, 0.500]]; for (let i = 0; i < 3; i++) B.bar(br, at(h[i][0], h[i][1], 0.030), at(h[i + 1][0], h[i + 1][1], 0.030), 0.024, 0.020, back); B.bar(C.dark, at(-0.155, 0.36, 0.012), at(0.155, 0.36, 0.012), 0.020, 0.02, back); }
  }
  /* ---- THE SCREEN, and the edge one leans an arm on. */
  function screen(B, S, sec, M, C) {
    const zt = S.zRoofF, zb = S.zCowl + 0.004, a = sec(zt).pts, b = sec(zb - 0.02).pts, top = [], base = [], I = [P.G1, P.R1, P.R2, P.RC]; for (const i of I) { top.push(V(a[i][0], a[i][1], zt)); base.push(V(b[i][0], b[i][1] + 0.004, zb)); } const mir = (L) => L.concat(L.slice(0, -1).reverse().map((q) => V(-q[0], q[1], q[2]))), T = mir(top), U = mir(base);
    // the frame: round the top, down the posts, along the foot
    for (let i = 0; i + 1 < T.length; i++) { B.bar(C.bright, T[i], T[i + 1], 0.016, 0.020, [0, 0.5, 1]); B.bar(C.dark, U[i], U[i + 1], 0.020, 0.012, [0, 1, 0.4]); } for (const s of [1, -1]) { const L = [0, 0.33, 0.66, 1].map((t) => { const z = lerp(zb, zt, t), q = sec(z).pts, x = (q[P.G1][0] + q[P.R1][0]) / 2, y = (q[P.G1][1] + q[P.R1][1]) / 2; return V(s * (x + 0.010), y, z); }); for (let i = 0; i < 3; i++) B.bar(C.bright, L[i], L[i + 1], 0.034, 0.018, [s, 0.2, 0.2]); { const W = A.skinAt(S, sec, s), o = [s, 0.25, 0.25]; A.panel(B, C.bright, [[zt + 0.003, P.G1 - 0.08], [zb, P.G1 - 0.08], [zb, P.R1 + 0.16], [zt + 0.003, P.R1 + 0.16]], null, (q) => add(W.at(q[0], q[1]), unit(o), 0.0035), o, [0.09, 1]); }
      // a mirror on the wing, the shape of a bullet
      const z = 0.66, w = sec(z).pts, f = V(s * (w[P.G0][0] + 0.010), w[P.G0][1] - 0.006, z), o = add(f, [s * 0.030, 0.098, -0.014]), k = thin ? 8 : 22; B.lathe(C.bright, f, [0, 1, 0], [[0.026, -0.010], [0.024, 0.006], [0.012, 0.012]], thin ? 7 : 16); A.rod(B, C.bright, [f, add(f, [s * 0.006, 0.040, -0.004]), add(o, [0, -0.034, 0.008])], (t) => 0.020 - 0.008 * t, { n: 6, k: 7 }); B.lathe(C.bright, o, unit([s * 0.10, 0, 1]), thin ? [[0.048, -0.02], [0.042, 0.022], [0, 0.066]] : [[0.043, -0.024], [0.047, -0.026], [0.049, -0.018], [0.047, 0.004], [0.040, 0.026], [0.028, 0.046], [0.014, 0.060], [0, 0.066]], k); B.disc(C.silver, add(o, [0, 0, -0.022]), back, 0.0435, k); }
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
    const small = [[-0.005, "fuel"], [-0.105, "water"], [-0.205, "oil"]].map(([x, k]) => { const o = V(x, y0, z - 0.004), r = 0.037; B.lathe(C.bright, o, me, [[r * 1.16, 0], [r * 1.12, 0.014], [r * 0.98, 0.010]], n); B.disc(C.dial, add(o, me, 0.003), me, r, n); for (let i = 0; i <= 4; i++) { const a = 2.36 - i / 4 * 4.71, v = (q) => add(o, [-Math.sin(-a) * q * -1, Math.cos(a) * q, -0.004]); B.bar(i === 0 || i === 4 ? C.red : C.white, v(r * 0.70), v(r * 0.90), 0.0030, 0.001, me); } const h = new Bench(), g = new THREE.Group(); h.bar(C.white, V(0, -r * 0.2, 0), V(0, r * 0.78, 0), 0.0032, 0.0012, me); if (!thin) h.disc(C.dark, V(0, 0, -0.001), me, 0.005, 8, 0.002); h.hang(g); g.name = "hand_" + k; g.position.set(o[0], o[1], o[2] - 0.0055); G.add(g); return g; }); void small;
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
  const HAND = (t) => -(2.36 - clamp(t, 0, 1) * 4.71) * -1;
  function live(pit, car) {
    const u = pit.userData; if (!u.h) u.h = ["fuel", "water", "oil"].map((k) => pit.getObjectByName("hand_" + k)); if (!u.h[0] || !car) return; const F = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null, Q = car._parts, full = F && (F.capacity || F.max || 60), runs = !!car.player || (car.v || 0) !== 0;
    const L = [F && full ? (F.litres != null ? F.litres : full) / full : 0.7, runs ? 0.5 + (Q ? Q.cool || 0 : 0) * 0.5 : 0.06, runs ? 0.62 * (1 - (Q ? Q.oil || 0 : 0)) : 0]; for (let i = 0; i < 3; i++) if (u.h[i]) u.h[i].rotation.z = HAND(L[i]);
  }

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x1c2025), dark: K.matte(0x0b0c0e), hide: K.matte(0x2f140a), cloth: K.matte(0x14100d), bright: K.metal(0xd2d7dc), silver: K.lacquer(0xaab2b8), steel: K.metal(0xa9aeb3), alloy: K.metal(0xb4b9be), gold: K.metal(0xc0913a), red: K.lacquer(0x9c0f0d), ruby: K.lacquer(0x5e050b), amber: K.lacquer(0xc05a08), dial: K.dye(0x050505), white: K.dye(0xf2efe4), pipe: K.dye(0xd9cdb4), seamc: K.dye(0x32150a), lens: K.lens(), glint: K.glint() };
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
