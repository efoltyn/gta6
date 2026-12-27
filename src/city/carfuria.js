/* ============================================================
   city/carfuria.js — THE FALCONE FURIA: what makes it worth its price when you
   stand beside it.

   THE SHAPE is planes and edges, not a bubble: a wedge that starts at the knee, a
   flank that is hollowed out behind the door and runs into its intake, hips wider
   than the shoulders, a roof with a channel down the middle, hood and deck folded
   along two lines that meet at the badge. It is given to the body builder as a
   sculptor (city/carbody.js sculpt), so doors, lids, dents, plates and the rocket
   sit on it as on any other car.

   All in the car's frame: +z nose, y from the road, +x left; metres.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const K = CBZ.carBench, A = CBZ.carAtelier; if (!K || !A) return;
  const HERO = CBZ.carHero, { P, line, lerp, clamp, ease, V, sub, add, cross, dot, unit, mixV, Bench, comb, flip, orderRing, seam, std } = K;
  /* half widths and heights along the car. tail -2.39, rear axle -1.41, door -0.62 .. 0.72, front axle 1.29, nose 2.39 */
  const xSill = line([[-2.39, 0.80], [-2.05, 0.93], [-1.41, 1.000], [-0.92, 0.985], [-0.60, 0.945], [0.10, 0.930], [0.72, 0.945], [1.29, 0.975], [1.80, 0.95], [2.12, 0.91], [2.39, 0.81]]);
  const xLow = line([[-2.39, 0.84], [-2.05, 0.96], [-1.41, 1.015], [-0.95, 1.000], [-0.66, 0.935], [-0.35, 0.895], [0.20, 0.905], [0.72, 0.950], [1.29, 0.985], [1.80, 0.965], [2.12, 0.925], [2.39, 0.83]]);
  const xHip = line([[-2.39, 0.86], [-2.05, 0.98], [-1.41, 1.022], [-0.95, 1.020], [-0.62, 1.000], [0.10, 0.968], [0.72, 0.972], [1.29, 0.992], [1.80, 0.955], [2.12, 0.905], [2.39, 0.80]]);
  const yLow = line([[-2.39, 0.30], [-1.41, 0.34], [-0.95, 0.35], [-0.35, 0.36], [0.72, 0.34], [2.39, 0.215]]);
  const yHip = line([[-2.39, 0.62], [-1.90, 0.70], [-1.41, 0.77], [-0.92, 0.745], [-0.62, 0.70], [0.10, 0.585], [0.72, 0.50], [1.80, 0.44], [2.39, 0.30]]);
  const xSho = line([[-2.39, 0.82], [-2.05, 0.92], [-1.41, 0.950], [-0.95, 0.940], [-0.30, 0.900], [0.72, 0.895], [1.29, 0.925], [1.80, 0.89], [2.12, 0.83], [2.39, 0.73]]);
  const dSho = line([[-2.39, 0.03], [-1.41, 0.035], [-0.95, 0.05], [0.10, 0.055], [0.72, 0.05], [1.29, 0.03], [2.39, 0.03]]);
  const xIn = line([[-2.39, 0.12], [-1.41, 0.17], [-0.95, 0.16], [-0.30, 0.05], [0.90, 0.045], [1.29, 0.10], [2.39, 0.09]]);
  // the two folds of the hood: apart at the glass, together at the nose
  const xFold = line([[-2.39, 0.50], [-1.10, 0.36], [0.99, 0.46], [2.39, 0.20]]);

  // the nose is an arrow, its corners a hand and a half behind the badge; the tail bows a little the other way
  const sweep = (x, z) => (z > 1.70 ? -0.34 * Math.pow(Math.abs(x) / 0.85, 1.7) * ease((z - 1.70) / 0.69) : z < -1.95 ? 0.09 * Math.pow(Math.abs(x) / 0.86, 2) * ease((-1.95 - z) / 0.44) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a, up = p[P.S][1];
    // the flank: sill, hollow, hip. In an arch the lip keeps its circle and only the widths change
    p[P.Lip][0] = xSill(z) - 0.05 * free - 0.012; p[P.R][0] = xSill(z) - 0.012 * free; p[P.F][0] = xLow(z); p[P.M][0] = xHip(z); p[P.S][0] = xSho(z);
    p[P.F][1] = lerp(p[P.F][1], Math.max(yLow(z), p[P.R][1] + 0.02), free);
    const top = q.ye - dSho(z); p[P.S][1] = top; p[P.M][1] = clamp(lerp(p[P.M][1], yHip(z), free), p[P.F][1] + 0.03, top - 0.04);
    // over a wheel the lines of the flank lie close together, or they would stack up into a hump
    if (q.a > 0) { const b = p[P.Lip][1], k = q.a, t = [0.016, 0.031, 0.047, 0.064]; for (let i = 0; i < 4; i++) p[P.R + i][1] = lerp(p[P.R + i][1], Math.max(b + t[i], i === 3 ? Math.min(top, b + 0.20) : i === 2 ? Math.min(yHip(z), b + 0.13) : b + t[i]), k); p[P.G0][1] = Math.max(p[P.G0][1], p[P.S][1] + 0.006); }
    // the edge of hood and glass, further in over the hips: a shelf the light lies on
    const g0 = xSho(z) - xIn(z), k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0;
    // greenhouse: a drop that narrows to the tail
    const nar = q.g > 0 ? 1 - 0.10 * clamp((0.2 - z) / 1.6, 0, 1) * q.g : 1; for (let i = P.G0b; i <= P.R1; i++) p[i][0] *= k * nar;
    p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.008);
    // hood, roof and deck folded along two lines, a channel between them
    const flat = 1 - q.g, xf = Math.min(lerp(0.24, xFold(z), flat), p[P.R1][0] - 0.05); p[P.R2][0] = xf;
    p[P.R2][1] = Math.max(p[P.R2][1], lerp(p[P.R2][1], p[P.R1][1], 0.5)) + 0.012 * flat + 0.006 * q.g; p[P.RC][1] = p[P.R2][1] - 0.020 * flat - 0.026 * q.g;
  }

  /* ---- THE NOSE. Two mouths under a beak: what is behind each is dark, a hand and a
     half deep, with a blade across it and the radiator's honeycomb at the end. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]); const wid = p[P.R][0], y0 = p[P.R][1], yt = p[P.G0][1], front = [0, 0, 1];
    // the face leans: its brow stands a little behind its chin
    const face = (x, y, d) => V(x, y, zN + sweep(x, zN) - (d || 0)), at = (q) => face(q[0], q[1]), low = [[wid * 0.62, y0], [0.30, y0], [0.10, y0]];
    const mouth = [[0.115, y0 + 0.028], [0.45, y0 + 0.022], [wid - 0.050, y0 + 0.030], [wid - 0.030, y0 + 0.120], [wid - 0.085, yt - 0.055], [0.42, yt - 0.066], [0.20, yt - 0.082], [0.135, y0 + 0.130]], cx = 0.47, cy = (y0 + yt) / 2 - 0.02;
    const R = [[0, y0]].concat(low, up, flip(up.slice(0, -1)), flip(low)); B.poly(M.paint, orderRing(R), [mouth, flip(mouth)], at, front);
    for (const s of [1, -1]) { const L = mouth.map((q) => face(s * q[0], q[1])), sh = mouth.map((q) => [lerp(q[0], cx, 0.14), lerp(q[1], cy, 0.14)]), D = sh.map((q) => face(s * q[0], q[1], 0.19)), mid = face(s * cx, cy, 0.09), bk = (q) => face(s * q[0], q[1], 0.19);
      B.wall(C.dark, L, D, mid); B.poly(C.deep, sh, null, bk, front); comb(B, C.rib, sh, 0.022, 0.0042, (q) => face(s * q[0], q[1], 0.155), 0, front);
      // a blade across it, bent like a wing, a short one under it, and an edge of carbon round the mouth
      const b = [face(s * 0.135, y0 + 0.105, 0.045), face(s * 0.40, y0 + 0.150, 0.030), face(s * (wid - 0.055), y0 + 0.118, 0.045)]; for (let i = 0; i < 2; i++) B.bar(M.paint, b[i], b[i + 1], 0.075, 0.014, [0, 1, 0.3]); B.bar(C.carbon, face(s * 0.30, y0 + 0.075, 0.05), face(s * (wid - 0.05), y0 + 0.070, 0.05), 0.055, 0.008, [0, 1, 0.2]); B.bar(C.carbon, face(s * 0.44, y0 + 0.03, 0.05), face(s * 0.40, yt - 0.075, 0.05), 0.010, 0.06, front);
      for (let i = 0; i < L.length; i++) B.bar(C.carbon, add(L[i], front, 0.003), add(L[(i + 1) % L.length], front, 0.003), 0.012, 0.009, front);
      B.bar(C.carbon, face(s * (wid + 0.004), y0 - 0.07, 0.0), face(s * (wid + 0.012), y0 + 0.10, 0.08), 0.010, 0.10, front); }
    // the splitter: a blade of carbon under it, following the arrow, standing out three fingers
    const yS = y0 - 0.055, K = [0, 0.18, 0.40, 0.62, wid + 0.012], ed = (x, d) => [x, zN + sweep(x, zN) + d], fr = K.map((x) => ed(x, 0.055)), bkE = K.map((x) => ed(x, -0.16)); for (const s of [1, -1]) for (let i = 0; i + 1 < K.length; i++) { const q = (e, y) => V(s * e[0], y, e[1]); B.quad(C.carbon, q(fr[i], yS), q(fr[i + 1], yS), q(bkE[i + 1], yS), q(bkE[i], yS), [0, 1, 0]); B.quad(C.carbon, q(fr[i], yS - 0.015), q(fr[i + 1], yS - 0.015), q(bkE[i + 1], yS - 0.015), q(bkE[i], yS - 0.015), [0, -1, 0]); B.quad(C.carbon, q(fr[i], yS), q(fr[i + 1], yS), q(fr[i + 1], yS - 0.015), q(fr[i], yS - 0.015), front); const f = (x, y) => V(s * x, y, zN + sweep(x, zN) - 0.02); B.quad(C.dark, f(K[i], y0 + 0.004), f(K[i + 1], y0 + 0.004), f(K[i + 1], yS), f(K[i], yS), front); }
    // the badge, where the two folds of the hood meet
    const by = p[P.RC][1] - 0.040; B.poly(C.gold, [[0.030, by + 0.024], [0.026, by - 0.018], [0, by - 0.040], [-0.026, by - 0.018], [-0.030, by + 0.024]], null, (q) => V(q[0], q[1], zN + 0.005), front);
  }

  /* ---- THE LAMPS. A bowl in the front wing under clear glass: a Y of light, a
     projector with a real lens in its ring, a row of small ones, cooling fins. */
  function lamp(B, S, sec, M, C, s) {
    const H = LAMP, q = (z, i) => { const a = sec(z).pts[i]; return V(s * a[0], a[1], z + sweep(a[0], z)); }, zs = [H.z0, (H.z0 + H.z1) / 2, H.z1], edge = []; for (let i = H.b0; i <= H.b1 + 1; i++) edge.push(q(H.z1, i)); edge.push(q(zs[1], H.b1 + 1)); for (let i = H.b1 + 1; i >= H.b0; i--) edge.push(q(H.z0, i)); edge.push(q(zs[1], H.b0));
    let c = [0, 0, 0]; for (const e of edge) c = add(c, e, 1 / edge.length); const n = unit(add(cross(sub(q(H.z1, H.b0), q(H.z0, H.b1 + 1)), sub(q(H.z1, H.b1 + 1), q(H.z0, H.b0))), [0, 0, 0])), out = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, deep = edge.map((e) => add(mixV(e, c, 0.12), out, -0.085));
    B.wall(C.dark, edge, deep, add(c, out, -0.03)); for (let i = 1; i + 1 < deep.length; i++) B.tri(C.deep, deep[0], deep[i], deep[i + 1], out);
    // glass over it, exactly where the skin would be
    for (let k = 0; k < 2; k++) for (let i = H.b0; i <= H.b1; i++) B.quad(C.lens, add(q(zs[k], i), out, 0.001), add(q(zs[k], i + 1), out, 0.001), add(q(zs[k + 1], i + 1), out, 0.001), add(q(zs[k + 1], i), out, 0.001), out);
    // what of the sky lies on it: one broad band across and a thin one beside it, as bright as the day is
    { const row = (z, t) => { const f = H.b0 + t * (H.b1 + 1 - H.b0), i = Math.min(H.b1, Math.floor(f)); return mixV(q(z, i), q(z, i + 1), f - i); }, g = (t, v) => { const k = v < 0.5 ? 0 : 1; return add(mixV(row(zs[k], t), row(zs[k + 1], t), v * 2 - k), out, 0.004); };
      for (const [t0, t1, w] of [[0.60, 0.76, 0.15], [0.51, 0.67, 0.045]]) for (let k = 0; k < 6; k++) { const v0 = 0.05 + k * 0.15, v1 = v0 + 0.15, m0 = t0 + (t1 - t0) * v0, m1 = t0 + (t1 - t0) * v1; B.quad(C.glint, g(m0, v0), g(m0 + w, v0), g(m1 + w, v1), g(m1, v1), out); } }
    for (let i = 0; i < edge.length; i++) B.bar(C.carbon, add(edge[i], out, 0.001), add(edge[(i + 1) % edge.length], out, 0.001), 0.009, 0.007, out);
    // inside: along (to the nose), across (to the badge)
    const fo = unit(sub(mixV(q(H.z1, H.b0), q(H.z1, H.b1 + 1), 0.5), mixV(q(H.z0, H.b0), q(H.z0, H.b1 + 1), 0.5))), ac = unit(cross(out, fo)), k = ac[0] * s < 0 ? 1 : -1, at = (u, v, h) => add(add(add(c, fo, u), ac, v * k), out, h);
    // the Y: two arms from the badge side, one leg back along the wing
    const y = [[0.115, 0.070], [0.015, 0.012], [0.105, -0.050], [-0.135, 0.004]]; for (const [a, b] of [[0, 1], [2, 1], [1, 3]]) { B.bar(C.carbon, at(y[a][0], y[a][1], -0.046), at(y[b][0], y[b][1], -0.046), 0.026, 0.020, out); B.bar(M.front, at(y[a][0], y[a][1], -0.034), at(y[b][0], y[b][1], -0.034), 0.0125, 0.008, out); }
    // the projector, looking ahead
    const o = at(-0.055, -0.052, -0.050), look = unit([s * 0.06, 0.02, 1]); B.tube(C.bright, add(o, look, -0.03), add(o, look, 0.036), 0.036, 0.041, 18); B.tube(C.dark, add(o, look, 0.036), add(o, look, 0.0), 0.037, 0.030, 18, true); B.disc(M.front, add(o, look, 0.012), look, 0.031, 16, 0.016); B.tube(C.gold, add(o, look, 0.030), add(o, look, 0.038), 0.042, 0.042, 18);
    for (let i = 0; i < 5; i++) { const r = at(-0.115 + i * 0.026, 0.050 - i * 0.003, -0.052); B.bar(C.rib, add(r, fo, -0.009), add(r, fo, 0.009), 0.018, 0.012, out); B.bar(M.front, add(add(r, fo, -0.006), out, 0.007), add(add(r, fo, 0.006), out, 0.007), 0.011, 0.003, out); }
    for (let i = 0; i < 4; i++) B.bar(C.rib, at(-0.13 + i * 0.022, -0.075, -0.072), at(-0.13 + i * 0.022, -0.015, -0.072), 0.004, 0.022, out);
  }

  /* ---- THE SIDE. The hollow behind the door runs into a duct as deep as a forearm:
     a floor that goes in, three vanes, the intercooler's honeycomb at its end. */
  function duct(B, S, sec, M, C, s) {
    const H = DUCT, q = (z, i) => { const a = sec(z).pts[i]; return V(s * a[0], a[1], z); }, f = [q(H.z1, H.b0), q(H.z1, H.b0 + 1), q(H.z1, H.b1 + 1)], r = [q(H.z0, H.b0), q(H.z0, H.b0 + 1), q(H.z0, H.b1 + 1)], inn = (p, d) => V(p[0] - s * d, p[1], p[2]), side = [s, 0, 0];
    const F = f.map((p) => inn(p, 0.030)), R = [inn(r[0], 0.250), inn(r[1], 0.270), inn(r[2], 0.215)];
    for (let i = 0; i < 2; i++) { B.quad(C.dark, F[i], F[i + 1], R[i + 1], R[i], side); B.quad(C.carbon, f[i], f[i + 1], F[i + 1], F[i], [0, 0, -1]); }
    B.quad(C.carbon, f[0], F[0], R[0], r[0], [0, 1, 0]); B.quad(C.dark, f[2], F[2], R[2], r[2], [0, -1, 0]);
    // its end, looking forward, with the honeycomb a little in front
    for (let i = 0; i < 2; i++) B.quad(C.deep, r[i], r[i + 1], R[i + 1], R[i], [0, 0, 1]); const ring = [[r[0][0], r[0][1]], [r[1][0], r[1][1]], [r[2][0], r[2][1]], [R[2][0], R[2][1]], [R[1][0], R[1][1]], [R[0][0], R[0][1]]]; comb(B, C.rib, ring, 0.016, 0.0035, (p) => V(p[0], p[1], H.z0 + 0.02), 0.02, [0, 0, 1]);
    // the vanes, and the painted blade that splits it
    for (let k = 1; k < 4; k++) { const t = k / 4, a = mixV(f[0], f[2], t), b = mixV(r[0], r[2], t); B.bar(k === 2 ? M.paint : C.carbon, V(a[0] - s * 0.045, a[1] + 0.005, a[2] - 0.02), V(b[0] - s * 0.060, b[1] - 0.01, b[2] + 0.02), k === 2 ? 0.085 : 0.075, k === 2 ? 0.014 : 0.008, [0, 1, 0]); }
    // the hip's edge: a folded lip of paint round the opening
    for (const [a, b] of [[r[0], r[1]], [r[1], r[2]]]) B.bar(M.paint, a, b, 0.016, 0.014, side);
    // the sill's blade of carbon
    const g = [0.80, 0.30, -0.35, -0.96]; for (let i = 0; i < 3; i++) { const a = q(g[i], P.R), b = q(g[i + 1], P.R); B.bar(C.carbon, V(a[0] + s * 0.012, a[1] - 0.045, a[2]), V(b[0] + s * (i === 2 ? 0.03 : 0.016), b[1] - 0.045 + (i === 2 ? 0.02 : 0), b[2]), 0.055, 0.014, [0, 1, 0]); }
  }

  /* ---- THE TAIL. One dark hollow from side to side with three Ys of red at each end
     of it, a six-cornered pipe in the middle of a finned floor. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, back = [0, 0, -1], up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]); const ring = up.concat(flip(up.slice(0, -1))), w = p[P.M][0], y0 = p[P.R][1], yt = p[P.G0][1], at = (q) => V(q[0], q[1], zT + sweep(q[0], zT));
    const hol = [[0, y0 + 0.40], [w - 0.17, y0 + 0.385], [w - 0.055, y0 + 0.47], [w - 0.075, yt - 0.055], [0.30, yt - 0.075], [0, yt - 0.060]], hole = hol.concat(flip(hol.slice(1, -1))), low = [[0, y0 + 0.02], [w - 0.10, y0 + 0.02], [w - 0.055, y0 + 0.13], [w - 0.20, y0 + 0.225], [0.30, y0 + 0.235], [0.225, y0 + 0.285], [0, y0 + 0.285]], lower = low.concat(flip(low.slice(1, -1)));
    B.poly(M.paint, ring, [hole, lower], at, back);
    const sink = (L, d, k, cy) => L.map((q) => V(q[0] * k, lerp(cy, q[1], k), zT + sweep(q[0], zT) + d)); { const a = hole.map(at), b = sink(hole, 0.11, 0.94, y0 + 0.5); B.wall(C.dark, a, b, V(0, y0 + 0.5, zT + 0.05)); B.poly(C.deep, b.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], zT + 0.11), back); comb(B, C.rib, b.map((q) => [q[0], q[1]]), 0.022, 0.0045, (q) => V(q[0], q[1], zT + 0.085), 0.02, back); }
    { const a = lower.map(at), b = sink(lower, 0.15, 0.95, y0 + 0.16); B.wall(C.dark, a, b, V(0, y0 + 0.15, zT + 0.07)); B.poly(C.deep, b.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], zT + 0.15), back); }
    for (const L of [hole, lower]) for (let i = 0; i < L.length; i++) B.bar(C.carbon, add(at(L[i]), back, 0.003), add(at(L[(i + 1) % L.length]), back, 0.003), 0.012, 0.008, back);
    // the lights
    const yl = (y0 + 0.40 + yt - 0.06) / 2; for (const s of [1, -1]) for (let k = 0; k < 3; k++) { const x = s * (w - 0.155 - k * 0.135), h = 0.052, z = zT + 0.028, L = [[V(x + s * 0.052, yl + h, z), V(x, yl, z)], [V(x + s * 0.052, yl - h, z), V(x, yl, z)], [V(x, yl, z), V(x - s * 0.060, yl, z)]]; for (const [a, b] of L) { B.bar(C.carbon, add(a, back, -0.014), add(b, back, -0.014), 0.030, 0.024, back); B.bar(M.tail, a, b, 0.0145, 0.010, back); } }
    // the pipe: a hexagon of steel in the middle, four throats in it
    const hx = (r, k, z) => { const L = []; for (const [x, y] of [[1, 0], [0.62, 1], [-0.62, 1], [-1, 0], [-0.62, -1], [0.62, -1]]) L.push(V(x * r, y0 + 0.165 + y * k, z)); return L; }, o = [0, y0 + 0.165, 0]; const O = hx(0.165, 0.082, zT - 0.055), I = hx(0.147, 0.068, zT - 0.055), D = hx(0.135, 0.060, zT + 0.12); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; B.quad(C.bright, O[i], O[j], I[j], I[i], back); B.quad(C.bright, O[i], O[j], V(O[j][0], O[j][1], zT + 0.13), V(O[i][0], O[i][1], zT + 0.13), sub(mixV(O[i], O[j], 0.5), V(0, o[1], O[i][2]))); } B.wall(C.steel, I, D, V(0, o[1], zT)); B.poly(C.deep, D.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], zT + 0.12), back); for (const [x, y] of [[-0.062, 0.018], [0.062, 0.018], [-0.030, -0.026], [0.030, -0.026]]) { B.tube(C.steel, V(x, o[1] + y, zT - 0.02), V(x, o[1] + y, zT + 0.12), 0.027, 0.027, 14); B.tube(C.dark, V(x, o[1] + y, zT - 0.02), V(x, o[1] + y, zT + 0.10), 0.0235, 0.0235, 14, true); }
    // the floor comes out under it, on fins
    for (let i = -3; i <= 3; i++) { if (!i) continue; const x = i * 0.185 + Math.sign(i) * 0.06; B.bar(C.carbon, V(x, y0 + 0.075, zT + 0.14), V(x * 1.02, y0 + 0.035, zT - 0.085), 0.009, 0.115, [0, 1, 0]); } { const L = [[w - 0.06, zT + 0.16], [w - 0.10, zT - 0.05], [0.20, zT - 0.09]], F = L.concat(flip(L)); B.poly(C.carbon, F, null, (q) => V(q[0], y0 - 0.012, q[1]), [0, 1, 0]); B.poly(C.carbon, F, null, (q) => V(q[0], y0 - 0.026, q[1]), [0, -1, 0]); for (let i = 0; i + 1 < F.length; i++) B.quad(C.carbon, V(F[i][0], y0 - 0.012, F[i][1]), V(F[i + 1][0], y0 - 0.012, F[i + 1][1]), V(F[i + 1][0], y0 - 0.026, F[i + 1][1]), V(F[i][0], y0 - 0.026, F[i][1]), [F[i][0] * 0.3, 0, -1]); }
    // the wing: a blade on two necks, a lip at each end
    const yW = yt + 0.105, W = [[-2.08, 0.000], [-2.16, 0.018], [-2.30, 0.012], [-2.33, 0.004]]; for (let i = 0; i < 3; i++) for (const [h, n] of [[0, 1], [-0.018, -1]]) B.quad(n > 0 ? M.paint : C.carbon, V(-0.72, yW + W[i][1] + h, W[i][0]), V(0.72, yW + W[i][1] + h, W[i][0]), V(0.72, yW + W[i + 1][1] + h, W[i + 1][0]), V(-0.72, yW + W[i + 1][1] + h, W[i + 1][0]), [0, n, 0]); for (const i of [0, 3]) B.quad(C.carbon, V(-0.72, yW + W[i][1], W[i][0]), V(0.72, yW + W[i][1], W[i][0]), V(0.72, yW + W[i][1] - 0.018, W[i][0]), V(-0.72, yW + W[i][1] - 0.018, W[i][0]), [0, 0, i ? -1 : 1]);
    for (const s of [1, -1]) { B.bar(C.carbon, V(s * 0.72, yW - 0.01, -2.07), V(s * 0.72, yW - 0.005, -2.34), 0.010, 0.055, [0, 1, 0]); B.bar(C.carbon, V(s * 0.40, yt - 0.02, -2.06), V(s * 0.40, yW - 0.006, -2.20), 0.018, 0.055, [0, 0, 1]); }
  }

  function seams(B, S, sec, M, C) {
    for (const s of [1, -1]) {
      seam(B, S, sec, M, C, s, [[1.735, P.R], [1.755, P.F], [1.775, P.M], [1.80, P.S]]);                         // the nose, from the arch up to the lamp
      seam(B, S, sec, M, C, s, [[-1.835, P.R], [-1.86, P.F], [-1.90, P.M], [-1.96, P.S], [-2.12, P.G0]]);         // the tail, from the arch up to the deck
      seam(B, S, sec, M, C, s, [[-1.06, P.S + 0.15], [-1.06, P.S + 0.85], [-1.40, P.S + 0.85], [-1.46, P.S + 0.5], [-1.40, P.S + 0.15], [-1.06, P.S + 0.15]]);      // on the hip: petrol left, oil right
      seam(B, S, sec, M, C, s, [[DECK.z1 + 0.05, P.G0], [DECK.z1 + 0.05, P.R1 - 0.1], [DECK.z0 - 0.03, P.R1 - 0.1]]);           // the engine's lid
    }
  }

  // ---- THE MIRRORS: a blade out of the door, folded once, and a wedge of a housing on its end
  function mirrors(B, S, sec, M, C) {
    const z = 0.915, p = sec(z).pts; for (const s of [1, -1]) { const x = p[P.S][0], y = p[P.G0][1], a = V(s * (x - 0.02), y - 0.005, z), b = V(s * (x + 0.10), y + 0.055, z - 0.015), c = V(s * (x + 0.135), y + 0.085, z - 0.02); B.bar(C.carbon, a, b, 0.055, 0.012, [0, 1, 0]); B.bar(C.carbon, b, c, 0.045, 0.012, [0, 1, 0]);
      const o = [x + 0.105, y + 0.075], q = (u, v, d) => V(s * (o[0] + u), o[1] + v, z + d), back = [q(0, 0.004, -0.05), q(0.185, 0.022, -0.075), q(0.200, 0.075, -0.075), q(0.165, 0.092, -0.07), q(0.012, 0.078, -0.05)], tip = [q(0.035, 0.022, 0.060), q(0.140, 0.035, 0.040), q(0.150, 0.062, 0.040), q(0.125, 0.074, 0.045), q(0.040, 0.064, 0.060)], mid = q(0.09, 0.05, 0);
      for (let i = 0; i < 5; i++) { const j = (i + 1) % 5, m = mixV(mixV(back[i], back[j], 0.5), mixV(tip[i], tip[j], 0.5), 0.5); B.quad(i === 0 ? C.carbon : M.paint, back[i], back[j], tip[j], tip[i], sub(m, mid)); } for (let i = 1; i < 4; i++) { B.tri(M.paint, tip[0], tip[i], tip[i + 1], [0, 0, 1]); B.tri(C.dark, back[0], back[i], back[i + 1], [0, 0, -1]); }
      const g = back.map((e) => add(mixV(e, mixV(back[0], back[2], 0.5), 0.14), [0, 0, -1], 0.003)); for (let i = 1; i < 4; i++) B.tri(C.bright, g[0], g[i], g[i + 1], [0, 0, -1]); }
  }

  /* ---- THE ENGINE UNDER GLASS. The deck is open over it: four louvres of glass in
     frames of carbon, each a finger over the next so the heat gets out, a well under
     them with a brace across, and in it the V12 the engine bay would show you
     (city/enginebay.js motor), in the state it is in. The engine is there only when
     somebody is near enough to see it; lift the lid and the bay's own takes over. */
  function louvres(B, S, sec, M, C) {
    const up = [0, 1, 0], row = (z, k) => { const p = sec(z).pts, xe = p[P.R1][0] - 0.004, xf = p[P.R2][0]; return [[-xe, p[P.R1][1]], [-xf, p[P.R2][1]], [0, p[P.RC][1] + 0.006], [xf, p[P.R2][1]], [xe, p[P.R1][1]]].map((q) => V(q[0], q[1] + k, z)); };
    const n = 4, step = (DECK.z1 - DECK.z0) / n; for (let i = 0; i < n; i++) { const za = DECK.z1 - i * step, zb = za - step - (i < n - 1 ? 0.035 : 0), a = row(za, -0.004), b = row(Math.max(zb, DECK.z0), i < n - 1 ? 0.026 : 0.002);
      for (let k = 0; k < 4; k++) { B.quad(C.lens, a[k], a[k + 1], b[k + 1], b[k], up); B.bar(C.carbon, b[k], b[k + 1], 0.022, 0.014, up); B.bar(C.carbon, a[k], a[k + 1], 0.012, 0.010, up); } for (const k of [0, 4]) B.bar(C.carbon, a[k], b[k], 0.026, 0.014, up); for (const k of [1, 3]) B.bar(C.carbon, a[k], b[k], 0.010, 0.010, up); }
  }
  function well(B, S, sec, C) {
    const y0 = 0.40, L = [], T = [], zs = [DECK.z1, lerp(DECK.z1, DECK.z0, 0.5), DECK.z0]; for (const z of zs) { const p = sec(z).pts; T.push([p[P.R1][0], p[P.R1][1] - 0.010, z]); } const up = T.map((q) => V(q[0], q[1], q[2])).concat(T.slice().reverse().map((q) => V(-q[0], q[1], q[2]))), lo = up.map((q) => V(q[0] * 0.97, y0, clamp(q[2], DECK.z0 + 0.03, DECK.z1 - 0.03)));
    B.wall(C.deep, up, lo, V(0, 0.65, (DECK.z0 + DECK.z1) / 2)); B.quad(C.deep, V(-0.5, y0, DECK.z0), V(0.5, y0, DECK.z0), V(0.5, y0, DECK.z1), V(-0.5, y0, DECK.z1), [0, 1, 0]);
    const y = sec(-1.55).pts[P.R1][1] - 0.055; for (const s of [1, -1]) B.tube(C.gold, V(s * 0.46, y - 0.02, DECK.z1 - 0.06), V(-s * 0.46, y - 0.05, DECK.z0 + 0.10), 0.013, 0.013, 8); B.disc(C.steel, V(0, y - 0.012, lerp(DECK.z1 - 0.06, DECK.z0 + 0.10, 0.5)), [0, 1, 0], 0.045, 6, 0.006);
  }
  /* ---- THE COCKPIT. The cabin every car has (playercars.js: seats, wheel, a cluster
     whose needles are the car's own speed and revs) wears this one's: a hood over the
     dials, vents with six corners, paddles behind the wheel, and between the seats a
     console like a fighter's, a row of switches and the start under a red guard.
     Measured off the cabin (cabinInfo), there while somebody is near. */
  function cockpit(B, I, C) {
    const W = I.wheel, fz = I.dashFaceZ, yd = I.dashTopY, me = [0, 0, -1], up = [0, 1, 0], hw = I.w / 2 - 0.10, hexa = (x, y, z, rx, ry) => [[1, 0], [0.55, 1], [-0.55, 1], [-1, 0], [-0.55, -1], [0.55, -1]].map((q) => V(x + q[0] * rx, y + q[1] * ry, z));
    const loop = (mat, L, w, h, n) => { for (let i = 0; i < L.length; i++) B.bar(mat, L[i], L[(i + 1) % L.length], w, h, n); };
    // the hood over the dials
    const D = I.cluster.dials, cx = (D[0].x + D[1].x) / 2, cy = D[0].y, cz = D[0].z, a = hexa(cx, cy, cz - 0.012, 0.185, 0.062), b = hexa(cx, cy + 0.006, cz - 0.075, 0.200, 0.072); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; if (i >= 3 && i !== 3 && i !== 5) continue; B.quad(C.carbon, a[i], a[j], b[j], b[i], sub(mixV(a[i], a[j], 0.5), V(cx, cy, cz - 0.03))); B.quad(C.deep, a[i], a[j], b[j], b[i], sub(V(cx, cy, cz - 0.03), mixV(a[i], a[j], 0.5))); } for (const i of [0, 1, 2, 3, 5]) B.bar(C.warm, b[i], b[(i + 1) % 6], 0.006, 0.006, me);
    // a blade of carbon across the dash, vents in it
    for (const [x0, x1] of [[hw, cx + 0.20], [cx - 0.20, 0.16], [-0.20, -hw]]) B.bar(C.carbon, V(x0, yd - 0.075, fz - 0.012), V(x1, yd - 0.075, fz - 0.012), 0.012, 0.085, up);
    for (const x of [hw - 0.07, -0.30, -0.44, -hw + 0.07]) { const L = hexa(x, yd - 0.072, fz - 0.030, 0.052, 0.036); loop(C.steel, L, 0.010, 0.016, me); comb(B, C.rib, L.map((q) => [q[0], q[1]]), 0.013, 0.003, (q) => V(q[0], q[1], fz - 0.022), 0, me); loop(C.warm, hexa(x, yd - 0.072, fz - 0.040, 0.057, 0.041), 0.003, 0.003, me); }
    // paddles, on the column behind the wheel
    const tilt = W.rake; for (const s of [1, -1]) { const p = (u, v, d) => V(W.x + s * u, W.y + v * Math.cos(tilt) + d * Math.sin(tilt), W.z - v * -Math.sin(tilt) + d * Math.cos(tilt)); B.bar(C.steel, p(0.085, 0.015, 0.045), p(0.128, 0.085, 0.040), 0.040, 0.005, me); B.bar(C.steel, p(0.128, 0.085, 0.040), p(0.120, 0.120, 0.040), 0.026, 0.005, me); }
    // the console: a ridge from the dash down between the seats
    const R = [[fz - 0.01, yd - 0.17, 0.135], [fz - 0.16, yd - 0.27, 0.120], [fz - 0.46, yd - 0.41, 0.105], [fz - 0.80, yd - 0.44, 0.100]]; for (let i = 0; i < 3; i++) { const P0 = R[i], P1 = R[i + 1], q = (o, s, d) => V(s * o[2], o[1] - d, o[0]); B.quad(C.carbon, q(P0, 1, 0), q(P0, -1, 0), q(P1, -1, 0), q(P1, 1, 0), [0, 1, -0.4]); for (const s of [1, -1]) { B.quad(C.dark, q(P0, s, 0), q(P1, s, 0), q(P1, s, 0.20), q(P0, s, 0.20), [s, 0, 0]); B.bar(C.warm, q(P0, s, -0.002), q(P1, s, -0.002), 0.005, 0.004, up); } }
    const on = (t, x, h) => { const i = t < 1 ? 0 : t < 2 ? 1 : 2, k = t - i; return V(x, lerp(R[i][1], R[i + 1][1], k) + h, lerp(R[i][0], R[i + 1][0], k)); };
    for (let i = 0; i < 6; i++) { const x = -0.083 + i * 0.0332, a0 = on(0.42, x, 0.004); B.bar(C.steel, a0, add(a0, [0, 0.026, -0.006]), 0.007, 0.007, [1, 0, 0]); B.bar(C.rib, on(0.34, x + 0.0166, 0.0), on(0.50, x + 0.0166, 0.030), 0.004, 0.012, up); }
    { const o = on(1.25, 0, 0.012); B.disc(C.red, o, [0, 1, -0.35], 0.026, 6, 0.006); const L = hexa(0, 0, 0, 0.040, 0.038).map((q) => add(o, [q[0], q[1] * 0.33 + 0.002, q[1]])); loop(C.steel, L, 0.006, 0.008, up); const h = add(o, [0, 0.040, 0.046]); B.quad(C.red, add(L[1], [0, 0.002, 0]), add(L[2], [0, 0.002, 0]), add(h, [-0.026, 0.024, -0.010]), add(h, [0.026, 0.024, -0.010]), [0, 0.3, -1]); B.quad(C.red, add(L[1], [0, 0.002, 0]), add(L[2], [0, 0.002, 0]), add(h, [-0.026, 0.024, -0.010]), add(h, [0.026, 0.024, -0.010]), [0, -0.3, 1]); }
    for (let i = 0; i < 3; i++) { const o = on(2.15, (i - 1) * 0.052, 0.010); B.bar(C.steel, add(o, [-0.020, 0, 0]), add(o, [0.020, 0, 0]), 0.030, 0.010, up); }
    // piping down the seats, and straps
    for (const S of I.seatLayout.seats) for (const s of [1, -1]) { B.bar(C.warm, V(S.x + s * 0.125, S.cushionY + 0.145, S.z - 0.175), V(S.x + s * 0.105, S.cushionY + 0.52, S.z - 0.285), 0.010, 0.010, me); B.bar(C.warm, V(S.x + s * 0.125, S.cushionY + 0.030, S.z + 0.20), V(S.x + s * 0.125, S.cushionY + 0.040, S.z - 0.13), 0.010, 0.010, up); }
  }
  const DECK = { z0: -2.06, z1: -1.10 };
  const LAMP = { b0: 7, b1: 9, z0: 1.82, z1: 2.20 }, DUCT = { b0: 5, b1: 6, z0: -0.985, z1: -0.53 };
  HERO.aventador = {
    // five Ys, dark, a machined edge down each arm; one nut holds it
    wheel: { name: "wye", face: 0.52, lugs: 0, metal: "alloy", twoTone: true, drilled: !K.phone, draw(k) {
      const { rr, yF, yH, s0, s1, t, COL, CH } = k, rj = rr * 0.50, yj = lerp(yH, yF, 0.35) - 0.004, dark = { t: t * 1.1, ridge: 0.004, face: [COL.pocket, CH.pocket] }, cut = { t: 0.006, face: [COL.face, CH.face] };
      for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28319; A.arm(k, [[s0, a, yH, rr * 0.21], [rj + rr * 0.04, a, yj, rr * 0.165]], dark);
        for (const d of [-1, 1]) { const at = (r, q, y, w) => [r, a + d * q, y, w]; A.arm(k, [at(rj - rr * 0.03, 0.085, yj, rr * 0.110), at(rr * 0.72, 0.265, lerp(yj, yF, 0.5) - 0.004, rr * 0.104), at(s1, 0.415, yF, rr * 0.145)], dark); A.arm(k, [at(rj, 0.155, yj + 0.0040, rr * 0.022), at(rr * 0.72, 0.318, lerp(yj, yF, 0.5) + 0.0005, rr * 0.030), at(s1, 0.462, yF + 0.0040, rr * 0.040)], cut); } }
      A.nut(k, [0.62, 0.30, 0.06]);
    } },
    pit: function (I) { const B = new Bench(), g = new THREE.Group(); cockpit(B, I, mats()); B.hang(g); return g; },
    well: "furia_well",
    engine: { kind: "mid12", fit: function (m, z) { m.scale.setScalar(Math.min(1, 0.45 / z.h, 0.86 / z.w, 0.95 / z.l)); m.position.set(0, 0.405, -1.60); m.rotation.y = Math.PI; } },
    voice: "v12",
    // black hide, sewn in the car's own orange
    cabin: { tone: { struct: [0.36, 0.36, 0.38], door: [0.34, 0.34, 0.36], dash: [0.30, 0.30, 0.32], carpet: [0.34, 0.33, 0.34], head: [0.62, 0.61, 0.60], leather: [0.24, 0.235, 0.235], trim: [1.15, 1.15, 1.2] }, seat: [0.40, 0.39, 0.40], insert: [1.55, 0.42, 0.20], seam: [2.0, 0.72, 0.14], badge: { tone: [1.9, 1.35, 0.4], sides: 6 } },
    spec: function (S, b) {
      S.sculpt = sculpt; S.crisp = true; S.fenderPeak = 0.028; S.hoodCrown = 0.03; S.deckCrown = 0.03; S.rcNose = 0.16; S.rcTail = 0.10; S.sideIntake = false; S.trackHalf = 0.985 - 0.02 - b.WW / 2;
      for (const d of S.doors) d.up = { y: 0.60, z: -0.10, a: 1.18 };                          // they go up, about a pivot behind the front wheel
      S.openNose = S.openTail2 = true; S.sweep = sweep; S.hoodXk = 0.64; S.yNose = 0.435; S.hoodKeys = [[1.29, 0.752], [1.62, 0.655], [2.14, 0.505]]; S.holes = [{ b0: LAMP.b0, b1: LAMP.b1, z0: LAMP.z0, z1: LAMP.z1 }, { b0: DUCT.b0, b1: DUCT.b1, z0: DUCT.z0, z1: DUCT.z1 }, { b0: 11, b1: 12, z0: DECK.z0, z1: DECK.z1 }];
      S.extraStations = [-2.05, -0.95, -0.62, -0.35, 0.10, 0.45, (LAMP.z0 + LAMP.z1) / 2];
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), B = new Bench(), sec = loft.section;
      nose(B, S, sec, M, C); for (const s of [1, -1]) { lamp(B, S, sec, M, C, s); duct(B, S, sec, M, C, s); } tail(B, S, sec, M, C); louvres(B, S, sec, M, C); mirrors(B, S, sec, M, C); seams(B, S, sec, M, C); B.hang(root);
      const W = new Bench(), g = new THREE.Group(); g.name = "furia_well"; g.userData.engineBay = true; well(W, S, sec, C); W.hang(g); root.add(g);      // (a group of its own: it goes when the lid is lifted)
    },
  };
  let set = null;
  function mats(trim) {
    if (!set) set = { deep: new THREE.MeshLambertMaterial({ color: 0x040506 }), rib: new THREE.MeshLambertMaterial({ color: 0x1a1d21 }), carbon: std("furia-carbon", 0x0d0e11, 0.32, 0.15), bright: K.bright(), steel: std("furia-steel", 0x8f9296, 0.30, 0.95), gold: std("furia-gold", 0xb8862e, 0.28, 0.95), warm: std("furia-warm", 0xa8430a, 0.62, 0), red: std("furia-red", 0x9c0f0d, 0.35, 0), lens: K.lens(), glint: K.glint() };
    set.deep._shared = set.rib._shared = true; set.deep.name = "furia-deep"; set.rib.name = "furia-rib"; if (trim) set.dark = trim; if (!set.dark) set.dark = set.rib; return set;
  }
})();
