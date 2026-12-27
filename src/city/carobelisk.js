/* ============================================================
   city/carobelisk.js — THE ALBION OBELISK: six metres of being left alone.

   It stands before one like a building, and it was drawn like one: a portico at the
   front with a gable over it, walls that go straight up, a cornice that runs from the
   lamp to the tail, a wide blind pillar behind which nobody sees who sits there. The
   rear doors hang at their back edges (carDoor.coach), so one does not climb out of it,
   one appears. On the bow a needle of steel, and that is all it says about itself.

   2,750 kg on air. One looks at the rev counter to know whether it runs.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE) return;
  const { P, lerp, clamp, ease, V, sub, add, unit, mixV, Bench, comb, round, seam, strip, atY } = K, thin = K.phone;
  // tail -2.96, rear axle -1.60 (arch -2.03 .. -1.17), rear door -1.11 .. 0.24, front door 0.24 .. 1.30, front axle 2.06 (arch 1.63 .. 2.49), nose 2.96
  const bow = (x) => Math.pow(Math.min(1.1, Math.abs(x) / 0.95), 2.6);
  const sweep = (x, z) => (z > 2.40 ? -0.085 * bow(x) * ease((z - 2.40) / 0.56) : z < -2.30 ? 0.085 * bow(x) * ease((-2.30 - z) / 0.66) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a; p[P.F][0] -= 0.004 * free; p[P.R][0] -= 0.022 * free; p[P.Lip][0] -= 0.022 * free; p[P.S][0] = Math.max(p[P.S][0], p[P.M][0] - 0.006);
    // the hood is a vault between two aisles
    if (q.g === 0 && z > 0) { p[P.G1][1] += 0.004; p[P.R1][1] += 0.012; p[P.R2][1] += 0.020; p[P.RC][1] += 0.024; }
  }

  /* ---- THE FRONT. The portico: a gable, thirteen columns that throw a shadow on each
     other, a step under them. The lamps look out of slots beside it; there is nothing
     else in the wall but two gratings near the ground. */
  const GX = 0.285, GATE = [[-0.262, 0.372], [0.262, 0.372], [GX, 0.915], [0, 1.012], [-GX, 0.915]];
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, front = [0, 0, 1], f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) - (d || 0)), y0 = p[P.R][1], w = p[P.M][0], up = []; for (let i = P.R; i <= P.R2; i++) up.push([p[i][0], p[i][1]]);
    const lamp = round([[0.405, 0.742], [w - 0.050, 0.752], [w - 0.046, 0.872], [0.405, 0.888]], [0.018, 0.026, 0.026, 0.018], thin ? 1 : 4), gr = round([[0.350, y0 + 0.055], [w - 0.100, y0 + 0.058], [w - 0.120, y0 + 0.150], [0.350, y0 + 0.150]], 0.016, thin ? 1 : 3), gx = (y) => lerp(0.262, GX, clamp((y - 0.372) / 0.543, 0, 1)) * 0.96;
    for (const s of [1, -1]) {
      const m = (L) => (s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse()), c = p[P.RC], ring = [[0, y0], [0.34, y0], [0.66, y0]].concat(up, [[0, c[1]], [0, 1.000], [gx(0.915), 0.905], [gx(0.64), 0.64], [gx(0.38), 0.376], [0, 0.376]]); B.sheet(M.paint, m(ring), [m(lamp), m(gr)], f, 1);
      // the grating: air, a mesh as fine as a sieve, a frame
      { const L = m(gr).map((q) => at(q[0], q[1])), I = m(gr).map((q) => at(q[0], q[1], 0.11)), mid = at(s * 0.58, y0 + 0.10, 0.05); B.wall(C.dark, L, I, mid); B.poly(C.deep, m(gr), null, (q) => at(q[0], q[1], 0.11), front); comb(B, C.steel, m(gr), thin ? 0.040 : 0.0165, 0.0036, (q) => at(q[0], q[1], 0.030), 0, front); if (!thin) B.loop(C.bright, L.map((e) => add(e, front, 0.002)), 0.008, 0.008, front); }
      eye(B, M, C, s, m(lamp), f, w);
      // the cornice begins here: a blade of polished steel from the gable to the lamp's outer end, and on round the corner
      { const X = [GX + 0.004, 0.44, 0.60, 0.76, w - 0.006], y = 0.924; for (let i = 0; i < 4; i++) B.bar(C.bright, at(s * X[i], y, -0.003), at(s * X[i + 1], y, -0.003), 0.017, 0.013, front); }
      { const X = [0.278, 0.46, 0.64, 0.80, w - 0.004], y = 0.560; for (let i = 0; i < 4; i++) B.bar(C.bright, at(s * X[i], y, -0.004), at(s * X[i + 1], y, -0.004), 0.020, 0.018, front); }
    }
    // under it: a lip of black
    { const yl = p[P.C0][1] + 0.012, X = [0, 0.34, 0.66, p[P.R][0]]; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = at(s * X[i], y0 + 0.002, -0.002), b = at(s * X[i + 1], y0 + 0.002, -0.002), c = at(s * X[i + 1] * 0.985, yl, 0.030), d = at(s * X[i] * 0.985, yl, 0.030); B.quad(C.dark, a, b, c, d, front); B.quad(C.dark, d, c, add(c, front, -0.20), add(d, front, -0.20), [0, -1, 0]); } }
    // THE PORTICO
    { const z = zN + 0.058, back = zN - 0.10, cy = 0.66, pt = (q, d) => V(q[0], q[1], d), I = GATE.map((q) => [q[0] * 0.900, lerp(cy, q[1], 0.905)]), N = 5, mid = V(0, cy, z - 0.05), roof = (x) => lerp(I[3][1], I[2][1], Math.abs(x) / I[2][0]);
      for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = GATE[i], b = GATE[j], c = I[j], d = I[i], e = unit([b[1] - a[1], a[0] - b[0], 0]), o = e[0] * (a[0] + b[0]) / 2 + e[1] * ((a[1] + b[1]) / 2 - cy) < 0 ? [-e[0], -e[1], 0] : e, h = [lerp(a[0], d[0], 0.30), lerp(a[1], d[1], 0.30)], k = [lerp(b[0], c[0], 0.30), lerp(b[1], c[1], 0.30)]; B.quad(C.bright, pt(a, back + 0.06), pt(b, back + 0.06), pt(b, z - 0.010), pt(a, z - 0.010), o); B.quad(C.bright, pt(a, z - 0.010), pt(b, z - 0.010), pt(k, z), pt(h, z), add(front, o, 0.7)); B.quad(C.bright, pt(h, z), pt(k, z), pt(c, z - 0.004), pt(d, z - 0.004), front); }
      B.wall(C.steel, I.map((q) => pt(q, z - 0.004)), I.map((q) => pt(q, z - 0.050)), mid); B.wall(C.deep, I.map((q) => pt(q, z - 0.050)), I.map((q) => pt(q, back)), mid); B.poly(C.deep, I, null, (q) => pt(q, back), front);
      // the columns: round, each lit on one side, with a cap and a foot; the architrave they carry
      const n = thin ? 9 : 13, k = thin ? 5 : 8; for (let i = 0; i < n; i++) { const x = lerp(-0.218, 0.218, i / (n - 1)), r = thin ? 0.0125 : 0.0095, yb = 0.408, yt = 0.858; for (let j = 0; j < k; j++) { const t0 = j / k * Math.PI, t1 = (j + 1) / k * Math.PI, e = (t, y) => V(x + Math.cos(t) * r, y, z - 0.034 + Math.sin(t) * r), nn = (t) => [Math.cos(t), 0, Math.sin(t)]; B.tri(C.pillar, e(t0, yb), e(t1, yb), e(t1, yt), nn((t0 + t1) / 2), nn(t0), nn(t1), nn(t1)); B.tri(C.pillar, e(t0, yb), e(t1, yt), e(t0, yt), nn((t0 + t1) / 2), nn(t0), nn(t1), nn(t0)); } if (!thin) for (const y of [yb, yt]) B.bar(C.bright, V(x - r * 1.35, y, z - 0.032), V(x + r * 1.35, y, z - 0.032), 0.012, r * 2.4, front); }
      B.bar(C.bright, V(-I[2][0], 0.876, z - 0.026), V(I[2][0], 0.876, z - 0.026), 0.026, 0.026, front); B.bar(C.steel, V(-0.236, 0.398, z - 0.024), V(0.236, 0.398, z - 0.024), 0.016, 0.034, front);
      // in the gable, one letter: a needle in a ring
      { const y = lerp(0.89, roof(0), 0.48), o = V(0, y, z - 0.018); B.tri(C.steel, V(-I[2][0] * 0.94, 0.890, z - 0.022), V(I[2][0] * 0.94, 0.890, z - 0.022), V(0, roof(0) - 0.004, z - 0.022), front); B.lathe(C.bright, o, front, [[0.023, -0.002], [0.023, 0.006], [0.017, 0.007], [0.017, 0]], thin ? 10 : 18); B.bar(C.gold, add(o, [0, -0.013, 0.004]), add(o, [0, 0.014, 0.004]), 0.006, 0.004, front); }
      // the needle on the bow, and the ridge of steel that runs from it to the glass
      { const y = 1.012, o = V(0, y, zN - 0.012), b = 0.0115, h = 0.118, t = 0.0070, Q = (r, yy) => [V(-r, yy, o[2] - r), V(r, yy, o[2] - r), V(r, yy, o[2] + r), V(-r, yy, o[2] + r)], a = Q(b, y + 0.012), c = Q(t, y + h), top = V(0, y + h + 0.015, o[2]); B.lathe(C.bright, V(0, y - 0.006, o[2]), [0, 1, 0], [[0.026, 0], [0.026, 0.006], [0.016, 0.016], [0, 0.018]], thin ? 8 : 16); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, nn = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i]; B.quad(C.bright, a[i], a[j], c[j], c[i], nn); B.tri(C.bright, c[i], c[j], top, add(nn, [0, 1, 0])); }
        const zs = [zN - 0.05, zN - 0.35, zN - 0.75, zN - 1.15, S.zCowl + 0.12]; for (let i = 0; i < 4; i++) { const e = (zz) => V(0, sec(zz).pts[P.RC][1] + 0.002, zz); B.bar(C.bright, e(zs[i]), e(zs[i + 1]), 0.014, 0.009, [0, 1, 0]); } } }
  }
  /* A LAMP: a slot in the wall. Behind the glass two square stones, cut, and a tube of
     light that runs round all of it. */
  function eye(B, M, C, s, ring, f, w) {
    const front = [0, 0, 1], N = ring.length, x0 = 0.405, x1 = w - 0.048, cx = s * (x0 + x1) / 2, cy = 0.814, L = ring.map((q) => V(q[0], q[1], f(q[0]))), D = 0.085, dp = ring.map((q) => V(lerp(q[0], cx, 0.06), lerp(q[1], cy, 0.10), f(q[0]) - D)); B.wall(C.steel, L, dp, V(cx, cy, f(cx) - 0.04)); B.poly(C.deep, dp.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], f(q[0]) - D), front); void N;
    // the tube of light
    { const T = ring.map((q) => V(lerp(q[0], cx, 0.055), lerp(q[1], cy, 0.17), f(q[0]) - 0.022)); B.loop(M.front, thin ? T.filter((q, i) => i % 2 === 1) : T, 0.0065, 0.010, front); }
    // the stones: pyramids of four faces, stepped, light in the middle of each
    for (let k = 0; k < 2; k++) { const a = lerp(x0, x1, 0.10 + k * 0.42), b = a + (x1 - x0) * 0.36, q = (u, v, d) => { const x = s * lerp(a, b, u); return V(x, lerp(0.772, 0.858, v), f(x) - d); }, O = [q(0, 0, 0.070), q(1, 0, 0.070), q(1, 1, 0.070), q(0, 1, 0.070)], I = [q(0.24, 0.26, 0.040), q(0.76, 0.26, 0.040), q(0.76, 0.74, 0.040), q(0.24, 0.74, 0.040)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; B.quad(i & 1 ? C.cut : C.bright, O[i], O[j], I[j], I[i], add(front, sub(mixV(I[i], I[j], 0.5), q(0.5, 0.5, 0.04)), 12)); } B.quad(M.front, I[0], I[1], I[2], I[3], front); if (!thin) B.loop(C.bright, O, 0.005, 0.006, front); }
    if (C.lens) { B.sheet(C.lens, ring, null, (x) => f(x) + 0.001, 1); for (const [a, b] of [[0.10, 0.075], [0.205, 0.018]]) { const q = (u, y) => { const x = s * (x0 + u); return V(x, y, f(x) + 0.004); }; B.quad(C.glint, q(a + 0.05, 0.868), q(a + 0.05 + b, 0.866), q(a + b, 0.758), q(a, 0.758), front); } }
    B.loop(C.bright, L.map((e) => add(e, front, 0.002)), 0.010, 0.009, front);
  }

  /* ---- THE BACK: two towers of red glass at its corners, each drawn once round with a line
     of light; the cornice ends on them. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, w = p[P.M][0], back = [0, 0, -1], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    for (const s of [1, -1]) {
      const x0 = w - 0.142, x1 = w - 0.022, y0 = 0.585, y1 = 0.918, R = round([[x0, y0], [x1, y0 + 0.004], [x1 - 0.006, y1], [x0, y1]], 0.016, thin ? 1 : 3).map((q) => [s * q[0], q[1]]), Q = s > 0 ? R : R.slice().reverse(), N = Q.length, T = Q.map((q) => at(q[0], q[1], 0.022)); B.poly(C.deep, Q, null, (q) => at(q[0], q[1], 0.004), back); for (let i = 0; i < N; i++) { const j = (i + 1) % N; B.quad(C.bright, at(Q[i][0], Q[i][1], 0), at(Q[j][0], Q[j][1], 0), T[j], T[i], sub(mixV(T[i], T[j], 0.5), at(s * (x0 + x1) / 2, 0.75, 0.01))); } B.loop(C.bright, T, 0.010, 0.008, back);
      // one piece of deep red glass, a little full; a thread of light round it; at the foot, behind clear ribs, the lamp to go back by
      const q = (x, y, d) => at(s * x, y, d), l = x0 + 0.009, r = x1 - 0.009, yb = y0 + 0.074, yt = y1 - 0.010, nx = thin ? 2 : 6, ny = thin ? 2 : 8, R2 = []; for (let i = 0; i <= ny; i++) { const v = i / ny, k = []; for (let j = 0; j <= nx; j++) { const u = j / nx; k.push(q(lerp(l, r, u), lerp(yb, yt, v), 0.013 + 0.015 * Math.pow(Math.sin(Math.PI * lerp(0.08, 0.92, u)) * Math.sin(Math.PI * lerp(0.04, 0.96, v)), 0.45))); } R2.push(k); } B.skin(C.ruby, R2, () => back);
      B.loop(M.tail, [q(l + 0.013, yb + 0.013, 0.029), q(r - 0.013, yb + 0.013, 0.029), q(r - 0.013, yt - 0.013, 0.029), q(l + 0.013, yt - 0.013, 0.029)], 0.0085, 0.007, back);
      B.bar(C.bright, q(l - 0.004, yb - 0.006, 0.018), q(r + 0.004, yb - 0.006, 0.018), 0.006, 0.012, back); B.quad(C.cut, q(l, y0 + 0.010, 0.012), q(r, y0 + 0.010, 0.012), q(r, yb - 0.010, 0.014), q(l, yb - 0.010, 0.014), back); if (!thin) for (let i = 0; i < 4; i++) B.bar(C.steel, q(lerp(l, r, (i + 1) / 5), y0 + 0.012, 0.015), q(lerp(l, r, (i + 1) / 5), yb - 0.012, 0.016), 0.0022, 0.004, back);
      // the lines: the cornice's last yard, the bumper's
      { const X = [0, 0.26, 0.50, x0 - 0.008], br = C.bright; for (let i = 0; i < 3; i++) B.bar(br, at(s * X[i], 0.905, 0.006), at(s * X[i + 1], 0.905, 0.006), 0.019, 0.013, back); const Y = [0, 0.30, 0.60, w - 0.008]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * Y[i], 0.505, 0.005), at(s * Y[i + 1], 0.505, 0.005), 0.020, 0.018, back); const z = NOSE.map((d) => zT + d).concat([S.axles[1] - S.wheelR - 0.075]); strip(B, C.bright, S, sec, s, z.map((q) => [q, null, 0.505]), 0.020, 0.009); }
      // a pipe that does not want to be one: a slit of steel in the black
      { const y = 0.352, a = 0.46, b = 0.72, O = [at(s * a, y - 0.028, 0.012), at(s * b, y - 0.028, 0.012), at(s * b, y + 0.028, 0.012), at(s * a, y + 0.028, 0.012)]; if (!thin) B.loop(C.bright, O, 0.012, 0.014, back); else B.bar(C.bright, O[0], O[1], 0.012, 0.014, back); B.quad(C.deep, O[0], O[1], O[2], O[3], back); }
    }
    { const X = [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95].map((x) => x * w / 0.98), y0 = p[P.R][1]; for (let i = 0; i < 6; i++) B.quad(C.dark, at(X[i], y0 - 0.02, 0.002), at(X[i + 1], y0 - 0.02, 0.002), at(X[i + 1], y0 + 0.115, 0.003), at(X[i], y0 + 0.115, 0.003), back); }
    // on the lid: the needle in its ring
    if (!thin) { const o = at(0, 0.845, 0.004); B.lathe(C.bright, o, back, [[0.034, 0], [0.034, 0.008], [0.026, 0.009], [0.026, 0.001]], 24); B.bar(C.gold, add(o, [0, -0.019, -0.006]), add(o, [0, 0.021, -0.006]), 0.008, 0.005, back); }
  }

  /* ---- THE LONG WALL. The cornice, a blade of steel a finger wide, from the lamp's
     corner to the tower of the tail; over it a line of cream, drawn by hand with a
     brush of squirrel hair; along the ground a plinth. Steel round the glass. */
  // how high the cornice runs: level past the doors, falling a hand to the lamp and a hand to the tail
  const YC = 1.012, yCor = (z) => (z > 1.2 ? lerp(YC, 0.924, ease((z - 1.2) / 1.72)) : z < -1.0 ? lerp(YC, 0.905, ease((-1.0 - z) / 1.92)) : YC), cor = (sec, z) => [z, null, yCor(z)];
  const NOSE = thin ? [0, 0.012, 0.05, 0.13, 0.26] : [0, 0.004, 0.012, 0.03, 0.07, 0.13, 0.24];
  const run = (a, b) => { const n = Math.ceil(Math.abs(b - a) / (thin ? 0.42 : 0.14)), o = []; for (let i = 0; i <= n; i++) o.push(lerp(a, b, i / n)); return o; };
  function wallLines(B, S, sec, M, C) {
    const zN = S.L / 2, zF = S.axles[0], zR = S.axles[1], Df = S.doors.filter((d) => d.row === 0)[0], Dr = S.doors.filter((d) => d.row === 1)[0];
    for (const s of [1, -1]) {
      strip(B, C.bright, S, sec, s, NOSE.map((d) => zN - d).concat(run(zN - 0.36, Df.z1 + 0.004)).map((z) => cor(sec, z)), 0.017, 0.007);
      strip(B, C.bright, S, sec, s, NOSE.map((d) => zN - d).concat([zF + S.wheelR + 0.075]).map((z) => [z, null, 0.560]), 0.020, 0.009);
      strip(B, C.bright, S, sec, s, run(Dr.z0 - 0.004, -S.L / 2 + 0.16).concat([-S.L / 2 + 0.06, -S.L / 2 + 0.02]).map((z) => cor(sec, z)), 0.017, 0.007);
      // steel that stays with the body: round the end of the rear glass
      const ze = S.sideGlassR; strip(B, C.bright, S, sec, s, [[ze - 0.012, P.G0 + 0.45], [Dr.z0 - 0.006, P.G0 + 0.45]], 0.014, 0.008); strip(B, C.bright, S, sec, s, [[ze - 0.010, P.G0 + 0.45], [ze - 0.002, P.G0b + 0.5], [ze + 0.004, P.G1 - 0.10]], 0.014, 0.008); strip(B, C.bright, S, sec, s, [[ze, P.G1 - 0.10], [Dr.z0 - 0.006, P.G1 - 0.10]], 0.012, 0.006);
      const a0 = zR + S.wheelR + 0.055, a1 = zF - S.wheelR - 0.055; if (Dr.z0 - a0 > 0.02) strip(B, C.bright, S, sec, s, [[a0, atY(sec, a0, 0.330)], [Dr.z0 - 0.004, atY(sec, Dr.z0, 0.330)]], 0.026, 0.008); strip(B, C.bright, S, sec, s, [[Df.z1 + 0.004, atY(sec, Df.z1, 0.330)], [a1, atY(sec, a1, 0.330)]], 0.026, 0.008);
      // the pillar that hides him: a small needle on it
      { const z = -1.55, q = sec(z).pts, a = mixV([q[P.G0b][0], q[P.G0b][1], 0], [q[P.G1][0], q[P.G1][1], 0], 0.42), o = V(s * (a[0] + 0.003), a[1], z), n = unit([s, 0.42, 0]); B.lathe(C.bright, o, n, [[0.030, 0], [0.030, 0.006], [0.023, 0.007], [0.023, 0]], thin ? 10 : 20); B.bar(C.gold, add(add(o, n, 0.005), [0, -0.017, 0]), add(add(o, n, 0.005), [0, 0.019, 0]), 0.007, 0.004, n); }
      if (!thin) { seam(B, S, sec, M, C, s, [[zF + S.wheelR + 0.10, P.R + 0.4], [zF + S.wheelR + 0.12, P.F], [zF + S.wheelR + 0.13, P.M]]); seam(B, S, sec, M, C, s, [[zR - S.wheelR - 0.10, P.R + 0.4], [zR - S.wheelR - 0.12, P.F], [zR - S.wheelR - 0.13, P.M]]); }
    }
  }
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, a = d.z0 + 0.007, b = d.z1 - 0.007, z1 = Math.min(b, S.zCowl - 0.02), br = C.bright;
    strip(B, br, S, sec, s, [cor(sec, a), cor(sec, (a + b) / 2), cor(sec, b)], 0.017, 0.007); strip(B, br, S, sec, s, [[a, P.G0 + 0.45], [z1, P.G0 + 0.45]], 0.014, 0.008); strip(B, br, S, sec, s, [a, b].map((z) => [z, atY(sec, z, 0.330)]), 0.026, 0.008);
    strip(B, br, S, sec, s, d.row === 1 ? [[a, P.G1 - 0.10], [b, P.G1 - 0.10]] : [[a, P.G1 - 0.10], [S.zRoofF, P.G1 - 0.10], [lerp(S.zRoofF, z1, 0.5), P.G1 - 0.12], [z1 - 0.05, P.G1 - 0.2]], 0.012, 0.006);
    if (!thin) strip(B, C.line, S, sec, s, [a, b].map((z) => [z, atY(sec, z, YC + 0.020)]), 0.0035, 0.0012);
    // the handles stand side by side at the middle pillar, like those of a pair of doors in a house
    if (H) { const o = V(H.x, H.y, H.z), n = [s, 0, 0]; B.bar(br, add(add(o, n, 0.026), [0, 0, 0.105]), add(add(o, n, 0.026), [0, 0, -0.105]), 0.026, 0.013, n); for (const k of [0.092, -0.092]) B.bar(br, add(add(o, n, -0.002), [0, 0, k]), add(add(o, n, 0.022), [0, 0, k]), 0.018, 0.020, [0, 1, 0]); }
    if (d.row === 1) return;
    // the mirror: steel, rounded like a pebble
    const z = b - 0.150, q = sec(z).pts, x = q[P.S][0], y = q[P.G0][1], cx = x + 0.150, cy = y + 0.098, rows = []; B.bar(thin ? br : C.dark, V(s * (x - 0.040), y + 0.006, z), V(s * (x + 0.065), y + 0.056, z + 0.004), 0.056, 0.022, [0, 1, 0]); const nj = thin ? 9 : 16, ni = thin ? 3 : 6;
    for (let i = 0; i <= ni; i++) { const t = i / ni, k = Math.sqrt(Math.max(0, 1 - t * t * 0.985)), r = []; for (let j = 0; j <= nj; j++) { const u = j / nj * 6.28319, c = Math.cos(u), v = Math.sin(u); r.push(V(s * (cx + Math.sign(c) * Math.pow(Math.abs(c), 0.60) * 0.118 * k + 0.012 * t), cy + Math.sign(v) * Math.pow(Math.abs(v), 0.60) * 0.070 * k, z - 0.05 + 0.12 * t)); } rows.push(r); } B.skin(M.paint, rows, V(s * cx, cy, z - 0.03)); const rim = rows[0]; for (let j = 0; j < nj; j++) B.tri(br, V(s * cx, cy, z - 0.045), rim[j], rim[j + 1], [0, 0, -1]); B.bar(br, V(s * (cx - 0.105), cy - 0.058, z + 0.016), V(s * (cx + 0.108), cy - 0.058, z + 0.012), 0.014, 0.008, [0, 1, 0]);
  }

  /* ---- THE ROOM. In front a wall of glass over a relief: hills cut out of brass, one
     behind the other, and a clock standing in it that is right. Behind, what the Kanzler
     has and more floor (city/carkanzler.js salonRear), and over it the sky as it was on
     the night somebody was born: two hundred points of light in black hide. */
  function room(I, C) {
    const G = new THREE.Group(), B = new Bench(), fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, up = [0, 1, 0], me = [0, 0, -1], F = I.seatLayout.seats.filter((q) => q.row === 0), y = yd - 0.090, z = fz - 0.016, h = 0.060;
    // the gallery: its floor black, three ranges of hills, glass before it, a thread of steel round it
    for (const [x0, x1] of [[hw - 0.004, I.wheel.x + 0.175], [I.wheel.x - 0.175, -hw + 0.004]]) { B.quad(C.deep, V(x0, y - h, z), V(x1, y - h, z), V(x1, y + h, z), V(x0, y + h, z), me); const n = Math.max(3, Math.round(Math.abs(x1 - x0) / (thin ? 0.10 : 0.035))); [[C.hillA, 0.020, 0.72, 5.1], [C.hillB, 0.034, 0.44, 7.7], [C.hillC, 0.020, 0.18, 11.3]].forEach(([mat, amp, base, fr], k) => { const top = (x) => y - h + 2 * h * base + amp * (Math.sin(x * fr + k * 1.7) * 0.6 + Math.sin(x * fr * 2.3 + k) * 0.4); for (let i = 0; i < n; i++) { const a = lerp(x0, x1, i / n), b = lerp(x0, x1, (i + 1) / n), d = z - 0.004 - k * 0.004; B.quad(mat, V(a, y - h, d), V(b, y - h, d), V(b, top(b), d), V(a, top(a), d), me); } }); B.loop(C.bright, [V(x0, y - h, z - 0.018), V(x1, y - h, z - 0.018), V(x1, y + h, z - 0.018), V(x0, y + h, z - 0.018)], 0.006, 0.010, me); if (C.lens) B.quad(C.lens, V(x0, y - h, z - 0.017), V(x1, y - h, z - 0.017), V(x1, y + h, z - 0.017), V(x0, y + h, z - 0.017), me); }
    // the clock
    { const o = V(-0.02, y, z - 0.014), n = me; B.lathe(C.bright, o, n, [[0.050, -0.01], [0.050, 0.010], [0.042, 0.012]], thin ? 14 : 28); B.disc(C.dial, add(o, n, 0.006), n, 0.042, thin ? 14 : 28); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319, q = (r) => V(o[0] - Math.sin(a) * r, o[1] + Math.cos(a) * r, o[2] - 0.0075); B.bar(C.thread, q(0.031), q(0.038), i % 3 ? 0.0018 : 0.0036, 0.001, n); } for (const [name, len, w] of [["hand_h", 0.021, 0.0042], ["hand_m", 0.034, 0.0026]]) { const e = new Bench(), g = new THREE.Group(); e.bar(C.thread, V(0, -0.005, 0), V(0, len, 0), w, 0.0012, [0, 0, 1]); e.hang(g); g.name = name; g.position.set(o[0], o[1], o[2] - (name === "hand_h" ? 0.0088 : 0.0100)); g.rotation.set(0, Math.PI, 0, "YXZ"); G.add(g); } }
    // four vents like the stops of an organ; one pulls them
    for (const x of [hw - 0.075, 0.150, -0.190, -hw + 0.075]) { const o = V(x, y - 0.110, fz - 0.026); B.lathe(C.bright, o, me, [[0.036, -0.02], [0.036, 0.006], [0.028, 0.008]], thin ? 10 : 20); B.disc(C.deep, add(o, me, 0.002), me, 0.029, thin ? 10 : 16); B.lathe(C.bright, V(x + 0.052, o[1] - 0.004, o[2]), me, [[0.004, 0], [0.004, 0.022], [0.011, 0.026], [0.009, 0.034], [0, 0.036]], 8); }
    // the lid before the lever: burr, inlaid with a line of steel; a knob, four keys
    { const yy = I.cushionY + 0.082, z0 = fz - 0.135, z1 = F[0].z + 0.225; B.quad(C.burr, V(-0.112, yy, z0), V(0.112, yy, z0), V(0.112, yy, z1), V(-0.112, yy, z1), up); B.loop(C.bright, [V(-0.100, yy + 0.001, z0 - 0.014), V(0.100, yy + 0.001, z0 - 0.014), V(0.100, yy + 0.001, z1 + 0.014), V(-0.100, yy + 0.001, z1 + 0.014)], 0.003, 0.002, up); const k = V(0, yy, (z0 + z1) / 2 + 0.03); B.lathe(C.bright, k, up, [[0.034, 0], [0.032, 0.012], [0.026, 0.024], [0, 0.026]], thin ? 10 : 20); for (const s of [1, -1]) for (const d of [-0.055, -0.090]) B.bar(C.bright, add(k, [s * 0.030, 0.003, d]), add(k, [s * 0.078, 0.003, d]), 0.018, 0.008, up); }
    CBZ.carHero.kanzler.rear(B, I, C, { wall: -1.095, thin: thin });
    // THE SKY
    if (!thin) { const x1 = I.w / 2 - 0.40, zf = I.dashFaceZ - 0.72, zr = I.zRoofRear + 0.06, ys = I.roofY - 0.0485; let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 210; i++) { const band = i % 3 === 0, x = band ? Math.max(-x1, Math.min(x1, (r() - 0.5) * 0.36 + (r() - 0.5) * 0.3)) : (r() * 2 - 1) * x1, zz = lerp(zr, zf, r()) + (band ? x * 0.8 : 0), k = 0.0010 + 0.0019 * Math.pow(r(), 3); if (zz < zr || zz > zf) continue; B.quad(r() < 0.75 ? C.star : C.starB, V(x - k, ys, zz - k), V(x + k, ys, zz - k), V(x + k, ys, zz + k), V(x - k, ys, zz + k), [0, -1, 0]); } B.quad(C.night, V(-x1 - 0.02, ys + 0.0015, zr - 0.02), V(x1 + 0.02, ys + 0.0015, zr - 0.02), V(x1 + 0.02, ys + 0.0015, zf + 0.02), V(-x1 - 0.02, ys + 0.0015, zf + 0.02), [0, -1, 0]); }
    B.hang(G); return G;
  }
  let when = -1, hour = 12;
  function live(pit) { const u = pit.userData; if (!u.hands) u.hands = [pit.getObjectByName("hand_h"), pit.getObjectByName("hand_m")]; const now = CBZ.now || 0; if (now !== when) { when = now; hour = CBZ.clock ? CBZ.clock.hour() : 12; } if (u.hands[0]) { u.hands[0].rotation.z = -(hour % 12) / 12 * 6.28319; u.hands[1].rotation.z = -(hour % 1) * 6.28319; } }

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = {
      deep: K.matte(0x040506), rib: K.matte(0x1a1d21), dark: K.matte(0x0b0c0e), bright: K.metal(0xc8ced4), pillar: K.metal(0xc8ced4), steel: K.metal(0x767c82), gold: K.metal(0xb98a45), cut: K.metal(0xdfe9f2), ruby: K.lacquer(0x5a040a), amber: K.lacquer(0x9a4a0a), burr: K.lacquer(0x30100a), walnut: K.lacquer(0x220a06), line: K.lacquer(0xcfc4a4),
      hillA: K.metal(0x6b4d28), hillB: K.metal(0x946c38), hillC: K.metal(0xc09450), hide: K.dye(0x3a0c10), wool: K.dye(0x4a4238), cloth: K.dye(0x16060a), thread: K.dye(0x0a0405), dial: K.dye(0x4c4838), pit: K.dye(0x040404), glow: K.dye(0x7a4a18, 1.6), night: K.dye(0x030306), star: K.dye(0xffffff, 3.4), starB: K.dye(0xffd9a0, 2.6), lens: K.lens(), glint: K.glint(),
    };
    if (thin && !slim) slim = Object.assign({}, set, { lens: null, glint: null }); if (thin && trim) slim.deep = slim.dark = slim.rib = trim; return thin ? slim : set;
  }
  CBZ.carHero.obelisk = {
    pit: (I) => room(I, mats()), live: live, voice: "hush", door: ["door_open", "car_door_soft"], plateY: 0.432, handles: true,
    // ivory hide with oxblood under it and between
    cabin: { tone: { struct: [0.44, 0.13, 0.13], door: [1.22, 1.06, 0.80], frame: [0.30, 0.28, 0.30], dash: [0.36, 0.11, 0.11], carpet: [0.46, 0.13, 0.13], belt: [0.46, 0.14, 0.14], head: [0.30, 0.28, 0.32], leather: [0.42, 0.13, 0.13], trim: [1.7, 1.65, 1.6] }, seat: [1.62, 1.40, 1.04], insert: [1.48, 1.27, 0.93], seam: [0.60, 0.12, 0.12], badge: { tone: [1.7, 1.7, 1.75], sides: 4 }, radio: true, rim: [0.40, 0.12, 0.12] },
    spec: function (S, b) { S.sculpt = sculpt; S.sweep = sweep; S.soft = true; S.openNose = true; S.beltIn = 0.010; S.hoodXk = 0.80; S.hoodLip = 0.10; S.lidCut = { y: 0.572, x: 0.610 }; for (const d of S.doors) if (d.row === 1) d.coach = true; S.deckKeys = [[-2.55, 1.068]]; S.extraStations = [S.sideGlassR, S.zCowl - 0.3]; },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); tail(B, S, sec, M, C); wallLines(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
