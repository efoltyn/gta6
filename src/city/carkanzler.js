/* ============================================================
   city/carkanzler.js — THE ADLER KANZLER: the car somebody is driven in.

   It is quiet. Three boxes and one line: a shoulder that starts at the lamp, runs
   level past two doors and lets itself down a little to the tail; everything under it
   stands almost upright, so the paint has something to be deep on. The front axle is
   far ahead of the doors and the rear door is longer than the front one: the owner
   sits behind. What there is of ornament is chrome as thin as a pencil, a grille that
   stands straight up, and lamps cut like a decanter.

   Casimir Renner keeps a black one in the middle bay of his garage and goes in it when
   he has to go (frontier/renner_after.js); the president's has two flags on its wings
   (city/motorcade.js). Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, unit, mixV, Bench, comb, flip, orderRing, round, seam, strip, atY } = K;
  const bow = (x) => Math.pow(Math.abs(x) / 0.86, 2.4);
  // both ends bow: the badge leads, the corners follow a hand behind it
  const sweep = (x, z) => (z > 2.02 ? -0.105 * bow(x) * ease((z - 2.02) / 0.66) : z < -2.10 ? 0.070 * bow(x) * ease((-2.10 - z) / 0.58) : 0);
  function sculpt(z, p, q) {
    const free = 1 - q.a;
    // under the shoulder the flank draws in toward the sill, a finger's breadth, without a line
    p[P.F][0] -= 0.010 * free; p[P.R][0] -= 0.026 * free; p[P.Lip][0] -= 0.026 * free;
    // the shoulder: full width right up to it, then a shelf in to the glass
    p[P.S][0] = Math.max(p[P.S][0], p[P.M][0] - 0.008);
    // the hood lies in one soft sheet between the wings
    if (q.g === 0 && z > 0) { p[P.R2][1] += 0.006; p[P.RC][1] += 0.004; }
  }

  let set = null;
  function mats(trim) {
    if (!set) set = {
      deep: K.flat("kanzler-deep", 0x040506), rib: K.flat("kanzler-rib", 0x1a1d21), bright: K.bright(), satin: K.chrome("hero-satin", 0x7d8389, 0.36, 0.50),
      cut: K.chrome("hero-crystal", 0xdfe9f2, 0.08, 0.40), ruby: K.std("kanzler-ruby", 0x7a0610, 0.07, 0.42), amber: K.std("kanzler-amber", 0x9a3d06, 0.10, 0.30), walnut: K.std("kanzler-walnut", 0x2a0f05, 0.10, 0.0), burr: K.std("kanzler-burr", 0x43190a, 0.12, 0.0),
      hide: K.dye(0x2e2113), wool: K.dye(0x3e3323), cloth: K.dye(0x170f08), thread: K.dye(0x0c0502), dial: K.dye(0x3c3a31), pit: K.dye(0x040404), glow: K.dye(0x7a3a10, 1.6), lens: K.lens(), glint: K.glint(),
    };
    if (trim) set.dark = trim; if (!set.dark) set.dark = set.rib; return set;
  }

  /* ---- THE FACE. A radiator that stands up like the front of a bank, two lamps, a
     bumper that is only the body coming forward a finger, with a line of chrome on it. */
  const LAMP = (w) => round([[0.365, 0.598], [w - 0.052, 0.610], [w - 0.040, 0.728], [0.372, 0.758]], [0.022, 0.035, 0.030, 0.022], 4);
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, w = p[P.M][0], y0 = p[P.R][1], yB = 0.545, front = [0, 0, 1], up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]);
    const f = (x) => zN + sweep(x, zN), at = (x, y, d) => V(x, y, f(x) + (d || 0)), wide = (y) => { for (let i = P.R; i < P.G0; i++) if (y >= p[i][1] && y <= p[i + 1][1]) return lerp(p[i][0], p[i + 1][0], (y - p[i][1]) / Math.max(1e-6, p[i + 1][1] - p[i][1])); return p[P.R][0]; };
    // the grille's outline: a hair wider at the top, shoulders, a low gable
    const gr = [[-0.232, 0.350], [0.232, 0.350], [0.262, 0.715], [0.225, 0.792], [0, 0.822], [-0.225, 0.792], [-0.262, 0.715]] , lamp = LAMP(w), slot = round([[0.300, 0.352], [w - 0.085, 0.356], [w - 0.110, 0.442], [0.300, 0.442]], 0.022, 3);
    // the upper face, and the bumper a finger ahead of it
    const top = up.filter((q) => q[1] > yB + 0.004), D = 0.026, bf = (x) => f(x) + D;
    // (the grille cuts through both: each half is laid beside it, not round it)
    for (const s of [1, -1]) { const m = (L) => (s > 0 ? L : L.map((q) => [-q[0], q[1]]).reverse()), gx = (y) => lerp(0.232, 0.262, clamp((y - 0.35) / 0.365, 0, 1)) * 0.95;
      const U = [[gx(yB), yB], [0.45, yB], [wide(yB), yB]].concat(top.slice(0, -1)); const c = p[P.RC]; U.push([0, c[1]], [0, 0.803], [0.214, 0.774], [gx(0.70), 0.70]); B.sheet(M.paint, m(U), [m(lamp)], f, 1);
      const Lw = [[0, y0], [0.30, y0], [w * 0.75, y0], [p[P.R][0], y0]]; for (const y of [0.38, 0.46]) Lw.push([wide(y), y]); Lw.push([wide(yB), yB], [0.45, yB], [gx(yB), yB], [gx(0.40), 0.40], [0.214, 0.352], [0, 0.352]); B.sheet(M.paint, m(Lw), [m(slot)], bf, 1);
      // the bumper's own upper face and its end, where it dies into the wing
      const xs = [gx(yB), 0.36, 0.50, 0.62, wide(yB)]; for (let i = 0; i + 1 < xs.length; i++) B.quad(M.paint, at(s * xs[i], yB, D), at(s * xs[i + 1], yB, D), at(s * xs[i + 1], yB, 0), at(s * xs[i], yB, 0), [0, 1, 0]);
      const ys = [y0, 0.38, 0.46, yB]; for (let i = 0; i < 3; i++) { const a = wide(ys[i]), b = wide(ys[i + 1]); B.quad(M.paint, at(s * a, ys[i], D), at(s * b, ys[i + 1], D), at(s * b, ys[i + 1], -0.004), at(s * a, ys[i], -0.004), [s, 0, 0]); }
      // chrome along its edge, round the corner and back to the wheel
      for (let i = 0; i + 1 < xs.length; i++) B.bar(C.bright, at(s * xs[i], yB - 0.004, D + 0.003), at(s * xs[i + 1], yB - 0.004, D + 0.003), 0.014, 0.012, front); { const e = wide(yB); B.bar(C.bright, at(s * e, yB - 0.004, D + 0.003), at(s * (e + 0.006), yB - 0.004, -0.02), 0.012, 0.014, [0, 1, 0]); const z = [zN, zN - 0.002, zN - 0.006, zN - 0.015, zN - 0.035, zN - 0.065, zN - 0.105, zN - 0.16, zN - 0.24, S.axles[0] + S.wheelR + 0.075]; strip(B, C.bright, S, sec, s, z.map((q) => [q, atY(sec, q, yB - 0.004)]), 0.014, 0.007); }
      // the slot under it: air for the brakes, a honeycomb, one blade of chrome
      { const L = m(slot).map((q) => V(q[0], q[1], bf(q[0]))), cx = s * (0.30 + w - 0.11) / 2, dp = m(slot).map((q) => V(lerp(q[0], cx, 0.08), lerp(q[1], 0.397, 0.08), bf(q[0]) - 0.13)); B.wall(C.dark, L, dp, V(cx, 0.397, f(cx) - 0.05)); B.poly(C.deep, dp.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], bf(q[0]) - 0.13), front); comb(B, C.rib, m(slot), 0.017, 0.0036, (q) => V(q[0], q[1], bf(q[0]) - 0.055), 0, front); const n = [0.305, 0.42, 0.54, w - 0.108]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * n[i], 0.372, D - 0.012), at(s * n[i + 1], 0.372, D - 0.012), 0.012, 0.016, front); }
      eye(B, S, M, C, s, m(lamp), f, w);
    }
    // the chin: a dark lip under the paint
    { const yl = p[P.C0][1] + 0.010, x = [0, 0.25, 0.50, p[P.R][0]], b = [0, 0.25, 0.49, p[P.Lip][0]]; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { B.quad(C.dark, at(s * x[i], y0 + 0.002, D - 0.006), at(s * x[i + 1], y0 + 0.002, D - 0.006), at(s * b[i + 1], yl, 0.004), at(s * b[i], yl, 0.004), front); B.quad(C.dark, at(s * b[i], yl, 0.004), at(s * b[i + 1], yl, 0.004), at(s * b[i + 1], yl, -0.20), at(s * b[i], yl, -0.20), [0, -1, 0]); if (i === 2) B.quad(C.dark, at(s * x[3], y0 + 0.002, D - 0.006), at(s * x[3], y0 + 0.002, -0.006), at(s * b[3], yl, -0.006), at(s * b[3], yl, 0.004), [s, 0, 0]); } }
    grille(B, C, gr, zN);
  }
  function grille(B, C, gr, zN) {
    const z = zN + 0.050, front = [0, 0, 1], back = zN - 0.10, cy = 0.58, pt = (q, d) => V(q[0], q[1], d), topY = (x) => { x = Math.abs(x); return x < 0.225 ? lerp(0.822, 0.792, x / 0.225) : lerp(0.792, 0.715, (x - 0.225) / 0.037); };
    // its shell: a frame two fingers wide, leaning in to the vanes, deep enough to throw a shadow
    const O = gr, I = gr.map((q) => [q[0] * 0.905, lerp(cy, q[1], 0.915)]), N = gr.length, mid = V(0, cy, z - 0.05); for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = O[i], b = O[j], c = I[j], d = I[i], n = [(a[1] - b[1]), (b[0] - a[0]), 0], o = unit([-n[0], -n[1], 0]), m2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - cy, 0], dir = o[0] * m2[0] + o[1] * m2[1] < 0 ? [-o[0], -o[1], 0] : o;
      const h = [lerp(a[0], d[0], 0.35), lerp(a[1], d[1], 0.35)], k = [lerp(b[0], c[0], 0.35), lerp(b[1], c[1], 0.35)]; B.quad(C.bright, pt(a, back + 0.06), pt(b, back + 0.06), pt(b, z - 0.012), pt(a, z - 0.012), dir); B.quad(C.bright, pt(a, z - 0.012), pt(b, z - 0.012), pt(k, z), pt(h, z), add(front, dir, 0.7)); B.quad(C.bright, pt(h, z), pt(k, z), pt(c, z - 0.010), pt(d, z - 0.010), add(front, dir, -0.3)); }
    B.wall(C.satin, I.map((q) => pt(q, z - 0.010)), I.map((q) => pt(q, z - 0.055)), mid); B.wall(C.deep, I.map((q) => pt(q, z - 0.055)), I.map((q) => pt(q, back)), mid); B.poly(C.deep, I, null, (q) => pt(q, back), front);
    // the radiator a hand behind, and before it the vanes: eleven a side, standing on edge
    for (let i = 0; i < 9; i++) B.bar(C.rib, V(-0.21, 0.385 + i * 0.047, back + 0.03), V(0.21, 0.385 + i * 0.047, back + 0.03), 0.004, 0.02, front);
    // (each a bar with an edge: one side takes the light, the other the shade)
    const lit = K.tone(C.bright, 1), dim = K.tone(C.bright, 0.52), deep = K.tone(C.bright, 0.20); for (let i = -10; i <= 10; i++) { const x = i * 0.0212, w = i ? 0.0052 : 0.0095, h = i ? 0 : 0.008, yb = 0.372, yt = lerp(cy, topY(x / 0.905), 0.915) - 0.002, x1 = x * 1.06, q = (X, Y, d) => V(X, Y, z - d); for (const s of [1, -1]) { B.quad(s > 0 ? lit : dim, q(x, yb, 0.006 - h), q(x1, yt, 0.006 - h), q(x1 + s * w, yt, 0.013 - h), q(x + s * w, yb, 0.013 - h), [s, 0, 1]); B.quad(deep, q(x + s * w, yb, 0.013 - h), q(x1 + s * w, yt, 0.013 - h), q(x1 + s * w * 0.6, yt, 0.046), q(x + s * w * 0.6, yb, 0.046), [s, 0, 0.1]); } }
    // on top of it, two wings lifted off the hood
    { const y = 0.836, o = V(0, y, zN - 0.035); B.bar(C.bright, V(0, y - 0.012, zN + 0.015), V(0, y - 0.004, zN - 0.090), 0.020, 0.010, [0, 1, 0]); for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = add(o, [s * 0.003, 0.002, 0.012 - i * 0.016]), b = add(o, [s * (0.026 - i * 0.004), 0.060 - i * 0.013, -0.030 - i * 0.020]), c = add(a, [0, 0.003, -0.017]); B.tri(C.bright, a, b, c, [s, 0.3, 0.3]); B.tri(C.bright, a, b, c, [-s, -0.3, -0.3]); } B.bar(C.bright, add(o, [0, 0, 0.012]), add(o, [0, 0.030, 0.026]), 0.008, 0.010, front); }
  }
  /* ---- A LAMP LIKE CUT GLASS. A bowl of mirror with fluted walls, two brilliants in
     it, a third of the light coming out of their tables and the rest out of every
     other facet; a thread of light along its brow; amber prisms at its outer end. */
  function eye(B, S, M, C, s, ring, f, w) {
    const front = [0, 0, 1], cx = s * (0.365 + w - 0.045) / 2, cy = 0.680, N = ring.length, L = ring.map((q) => V(q[0], q[1], f(q[0]))), Z = (x) => f(x) - 0.105, dp = ring.map((q) => { const x = lerp(q[0], cx, 0.10), y = lerp(q[1], cy, 0.12); return V(x, y, Z(x)); });
    B.wall(C.satin, L, dp, V(cx, cy, f(cx) - 0.04)); B.poly(C.dark, dp.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], Z(q[0])), front);
    // flutes behind the stones
    for (let i = 0; i < 22; i++) { const x = s * lerp(0.388, w - 0.066, i / 21), y0 = 0.622, y1 = 0.738 - Math.abs(x) * 0.012; B.bar(C.bright, V(x, y0, Z(x) + 0.008), V(x, y1, Z(x) + 0.008), 0.0065, 0.012, front); }
    const look = (x) => unit([x * 0.10, 0, 1]), stone = [[0.448, 0.683, 0.056], [0.576, 0.681, 0.053]]; for (const [x, y, r] of stone) { const o = V(s * x, y, f(x) - 0.052), n = look(s * x); B.tube(C.bright, add(o, n, -0.045), add(o, n, 0.004), r + 0.004, r + 0.009, 20); B.tube(C.bright, add(o, n, 0.004), add(o, n, -0.006), r + 0.009, r, 20, true); B.gem(M.front, C.cut, add(o, n, -0.004), n, r, 0.034); }
    // between and beside them small ones
    for (const [x, y] of [[0.512, 0.722], [0.512, 0.642], [0.392, 0.640], [0.392, 0.724]]) B.gem(C.cut, C.cut, V(s * x, y, f(x) - 0.062), look(s * x), 0.017, 0.012);
    // the thread of light under the brow, and down the inner side
    const t = [[0.380, 0.628], [0.384, 0.747], [w - 0.066, 0.721]]; for (let i = 0; i < 2; i++) { const n = i ? 4 : 1; for (let j = 0; j < n; j++) { const a = mixV([t[i][0], t[i][1], 0], [t[i + 1][0], t[i + 1][1], 0], j / n), b = mixV([t[i][0], t[i][1], 0], [t[i + 1][0], t[i + 1][1], 0], (j + 1) / n); B.bar(M.front, V(s * a[0], a[1], f(a[0]) - 0.020), V(s * b[0], b[1], f(b[0]) - 0.020), 0.0070, 0.014, front); } }
    // amber: four prisms on end
    for (let i = 0; i < 4; i++) { const x = w - 0.070 - i * 0.0005, y = 0.632 + i * 0.024; B.gem(C.amber, C.amber, V(s * x, y, f(x) - 0.050), look(s * x), 0.0125, 0.012); }
    // clear glass over it all, flush with the wing, the sky on it, chrome round it
    B.sheet(C.lens, ring, null, (x) => f(x) + 0.001, 1); for (const [a, b] of [[0.100, 0.062], [0.180, 0.016]]) { const q = (u, y) => { const x = s * (0.365 + u); return V(x, y, f(x) + 0.004); }; B.quad(C.glint, q(a + 0.045, 0.742 - a * 0.10), q(a + 0.045 + b, 0.738 - a * 0.10), q(a + b, 0.612), q(a, 0.612), front); }
    for (let i = 0; i < N; i++) B.bar(C.bright, add(L[i], front, 0.002), add(L[(i + 1) % N], front, 0.002), 0.0085, 0.008, front);
  }

  /* ---- THE BACK. Two blocks of red cut glass, a line of chrome from one to the other,
     and two pipes that look like cufflinks. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, p = sec(zT).pts, w = p[P.M][0], back = [0, 0, -1], f = (x) => zT + sweep(x, zT), at = (x, y, d) => V(x, y, f(x) - (d || 0));
    for (const s of [1, -1]) {
      const x0 = w - 0.330, x1 = w - 0.030, y0 = 0.655, y1 = 0.845, ring = round([[x0, y0], [x1, y0 + 0.004], [x1 + 0.004, y1 - 0.030], [x0 - 0.004, y1]], [0.016, 0.030, 0.026, 0.016], 4), R = s > 0 ? ring : ring.map((q) => [-q[0], q[1]]).reverse(), N = R.length;
      // the frame stands a finger off the panel; in it, dark, then the glass
      const T = R.map((q) => at(q[0], q[1], 0.020)); B.poly(C.dark, R, null, (q) => at(q[0], q[1], 0.003), back); for (let i = 0; i < N; i++) { const j = (i + 1) % N; B.quad(C.bright, at(R[i][0], R[i][1], 0), at(R[j][0], R[j][1], 0), T[j], T[i], sub(mixV(T[i], T[j], 0.5), at((R[0][0] + R[(N / 2) | 0][0]) / 2, 0.75, 0.01))); B.bar(C.bright, T[i], T[j], 0.0085, 0.006, back); }
      // five prisms on end, each a ridge with cut ends; light in every one, red glass between
      for (let i = 0; i < 5; i++) { const a = lerp(x0 + 0.010, x1 - 0.006, i / 5), b = lerp(x0 + 0.010, x1 - 0.006, (i + 1) / 5) - 0.004, m = (a + b) / 2, yb = y0 + 0.014, yt = y1 - 0.014 - (m - x0) * 0.10, q = (x, y, d) => at(s * x, y, d), r0 = q(m, yb + 0.018, 0.026), r1 = q(m, yt - 0.018, 0.026), lit = i !== 2, h = 0.5;
        const A = q(a, yb, 0.008), Bb = q(b, yb, 0.008), Cc = q(b, yt, 0.008), Dd = q(a, yt, 0.008), my = lerp(yb, yt, h), am = q(a, my, 0.008), bm = q(b, my, 0.008), rm = q(m, my, 0.030);
        B.quad(lit ? M.tail : C.ruby, A, am, rm, r0, add(back, [-s, 0, 0], 0.4)); B.quad(C.ruby, am, Dd, r1, rm, add(back, [-s, 0, 0], 0.4)); B.quad(C.ruby, Bb, bm, rm, r0, add(back, [s, 0, 0], 0.4)); B.quad(lit ? M.tail : C.ruby, bm, Cc, r1, rm, add(back, [s, 0, 0], 0.4)); B.tri(C.ruby, A, Bb, r0, [0, -0.6, -1]); B.tri(C.ruby, Dd, Cc, r1, [0, 0.6, -1]); }
      // reversing lamp: one clear bar low in the block
      B.bar(C.cut, at(s * (x0 + 0.02), y0 + 0.010, 0.016), at(s * (x1 - 0.02), y0 + 0.012, 0.016), 0.010, 0.010, back);
      // the line across the boot, half and half
      { const n = [0, 0.18, 0.34, x0 - 0.012]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * n[i], 0.822, 0.006), at(s * n[i + 1], 0.822, 0.006), 0.017, 0.012, back); }
      // the bumper's line, round the corner to the wheel
      { const n = [0, 0.25, 0.50, w - 0.012]; for (let i = 0; i < 3; i++) B.bar(C.bright, at(s * n[i], 0.500, 0.004), at(s * n[i + 1], 0.500, 0.004), 0.013, 0.012, back); const z = [zT, zT + 0.002, zT + 0.006, zT + 0.015, zT + 0.035, zT + 0.065, zT + 0.105, zT + 0.16, zT + 0.26, S.axles[1] - S.wheelR - 0.075]; strip(B, C.bright, S, sec, s, z.map((q) => [q, atY(sec, q, 0.500)]), 0.013, 0.007); }
      // a pipe: a frame of chrome with its corners rounded, a throat in it, a rib across
      { const o = round([[0.440, 0.292], [0.660, 0.292], [0.652, 0.372], [0.448, 0.372]], 0.022, 4), Q = s > 0 ? o : o.map((q) => [-q[0], q[1]]).reverse(), i0 = Q.map((q) => [lerp(q[0], s * 0.55, 0.08), lerp(q[1], 0.332, 0.18)]), A = Q.map((q) => at(q[0], q[1], 0.026)), I = i0.map((q) => at(q[0], q[1], 0.030)), G = i0.map((q) => at(q[0], q[1], -0.004)), cc = at(s * 0.55, 0.332, 0.01); for (let i = 0; i < Q.length; i++) { const j = (i + 1) % Q.length; B.quad(C.bright, at(Q[i][0], Q[i][1], -0.004), at(Q[j][0], Q[j][1], -0.004), A[j], A[i], sub(mixV(A[i], A[j], 0.5), cc)); B.quad(C.bright, A[i], A[j], I[j], I[i], back); } B.wall(C.satin, I, G, cc); B.poly(C.deep, i0, null, (q) => at(q[0], q[1], -0.002), back); B.bar(C.bright, at(s * 0.455, 0.332, 0.012), at(s * 0.645, 0.332, 0.012), 0.006, 0.010, back); }
    }
    // the dark under it, between the pipes
    { const x = [-0.425, -0.20, 0, 0.20, 0.425]; for (let i = 0; i < 4; i++) { B.quad(C.dark, at(x[i], 0.300, 0.004), at(x[i + 1], 0.300, 0.004), at(x[i + 1], 0.372, 0.004), at(x[i], 0.372, 0.004), back); for (const y of [0.318, 0.354]) B.bar(C.rib, at(x[i], y, 0.008), at(x[i + 1], y, 0.008), 0.006, 0.010, back); } }
  }

  // ---- WHAT THE DOORS CARRY: chrome under the glass and over it, a handle one can close a hand on, a blade along the sill; the front ones the mirrors
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, a = d.z0 + 0.007, b = d.z1 - 0.007, back = d.row === 1, z1 = Math.min(b, S.zCowl - 0.02);
    strip(B, C.bright, S, sec, s, [[a, P.G0 + 0.45], [z1, P.G0 + 0.45]], 0.013, 0.008);
    const top = back ? [[a, P.G1 - 0.10], [b, P.G1 - 0.10]] : [[a, P.G1 - 0.10], [S.zRoofF, P.G1 - 0.10], [lerp(S.zRoofF, z1, 0.5), P.G1 - 0.12], [z1 - 0.05, P.G1 - 0.2]]; strip(B, C.bright, S, sec, s, top, 0.011, 0.006);
    strip(B, C.bright, S, sec, s, [a, (a + b) / 2, b].map((z) => [z, atY(sec, z, 0.298)]), 0.020, 0.007);
    // the handle: a bar standing off the skin on two feet, over a hollow
    if (H) { const o = V(H.x, H.y, H.z), n = [s, 0, 0]; B.bar(C.bright, add(add(o, n, 0.022), [0, 0, 0.088]), add(add(o, n, 0.022), [0, 0, -0.088]), 0.022, 0.012, n); for (const k of [0.080, -0.080]) B.bar(C.bright, add(add(o, n, -0.002), [0, 0, k]), add(add(o, n, 0.020), [0, 0, k]), 0.016, 0.018, [0, 1, 0]); }
    if (back) return;
    // the mirror: a soft shell on a foot of chrome
    const z = b - 0.135, q = sec(z).pts, x = q[P.S][0], y = q[P.G0][1], cx = x + 0.135, cy = y + 0.088, rows = []; B.bar(C.dark, V(s * (x - 0.045), y + 0.006, z), V(s * (x + 0.055), y + 0.050, z + 0.004), 0.052, 0.022, [0, 1, 0]);
    for (let i = 0; i <= 5; i++) { const t = i / 5, k = Math.sqrt(Math.max(0, 1 - t * t * 0.985)), r = []; for (let j = 0; j <= 14; j++) { const u = j / 14 * Math.PI * 2, c = Math.cos(u), v = Math.sin(u), e = 0.62, X = Math.sign(c) * Math.pow(Math.abs(c), e) * 0.108 * k, Y = Math.sign(v) * Math.pow(Math.abs(v), e) * 0.062 * k; r.push(V(s * (cx + X + 0.012 * t), cy + Y - 0.004 * t, z - 0.045 + 0.105 * t)); } rows.push(r); }
    B.skin(M.paint, rows, V(s * cx, cy, z - 0.03)); const rim = rows[0].slice(0, 14); for (let j = 0; j < 14; j++) { const g = (p, k, d) => V(lerp(s * cx, p[0], k), lerp(cy, p[1], k), p[2] + d); B.quad(C.dark, rim[j], rim[(j + 1) % 14], g(rim[(j + 1) % 14], 0.90, 0.006), g(rim[j], 0.90, 0.006), [0, 0, -1]); B.tri(C.bright, V(s * cx, cy, z - 0.039), g(rim[j], 0.90, 0.006), g(rim[(j + 1) % 14], 0.90, 0.006), [0, 0, -1]); }
    B.bar(C.bright, V(s * (cx - 0.095), cy - 0.050, z + 0.015), V(s * (cx + 0.098), cy - 0.050, z + 0.012), 0.012, 0.007, [0, 1, 0]);
  }
  function lines(B, S, sec, M, C) {
    for (const s of [1, -1]) {
      const zF = S.axles[0], zR = S.axles[1], zq = S.doors.filter((d) => d.row === 1)[0].z0;
      // where the bumpers meet the wings, and the flap of the tank
      seam(B, S, sec, M, C, s, [[zF + S.wheelR + 0.10, P.R + 0.4], [zF + S.wheelR + 0.13, P.F], [zF + S.wheelR + 0.15, P.M - 0.05]]); seam(B, S, sec, M, C, s, [[zR - S.wheelR - 0.10, P.R + 0.4], [zR - S.wheelR - 0.13, P.F], [zR - S.wheelR - 0.15, P.M - 0.05]]);
      if (s < 0) seam(B, S, sec, M, C, s, [[zR - 0.10, P.M + 0.35], [zR - 0.10, P.M + 0.85], [zR - 0.25, P.M + 0.85], [zR - 0.25, P.M + 0.35], [zR - 0.10, P.M + 0.35]]);
      // chrome that stays with the body: under the quarter light, round its end, and over the glass to the front
      const ze = S.sideGlassR; strip(B, C.bright, S, sec, s, [[ze - 0.012, P.G0 + 0.45], [zq - 0.006, P.G0 + 0.45]], 0.013, 0.008); strip(B, C.bright, S, sec, s, [[ze - 0.010, P.G0 + 0.45], [ze - 0.004, P.G0b + 0.5], [ze + 0.002, P.G1 - 0.10]], 0.013, 0.007); strip(B, C.bright, S, sec, s, [[ze, P.G1 - 0.10], [zq - 0.006, P.G1 - 0.10]], 0.011, 0.006);
      strip(B, C.dark, S, sec, s, [[zq - 0.030, P.G0b + 0.05], [zq - 0.030, P.G1 - 0.12]], 0.030, 0.003);
      // and the blade along the sill, from arch to door
      const a0 = zR + S.wheelR + 0.055, d1 = S.doors.filter((d) => d.row === 0)[0].z1, a1 = zF - S.wheelR - 0.055; if (zq - a0 > 0.02) strip(B, C.bright, S, sec, s, [[a0, atY(sec, a0, 0.298)], [zq - 0.004, atY(sec, zq, 0.298)]], 0.020, 0.007); if (a1 - d1 > 0.02) strip(B, C.bright, S, sec, s, [[d1 + 0.004, atY(sec, d1, 0.298)], [a1, atY(sec, a1, 0.298)]], 0.020, 0.007);
    }
  }

  /* ---- THE SALON. What one gets for the money sits behind: two chairs with pillows, a
     console of walnut between them with two tumblers standing in it, a table and a
     picture in the back of the seat ahead, wool to put one's shoes on, a curtain, and
     over the dash a clock that is right. Measured off the cabin (cabinInfo). */
  function salon(I, C) {
    const G = new THREE.Group(), B = new Bench(), fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, up = [0, 1, 0], me = [0, 0, -1], seats = I.seatLayout.seats, F = seats.filter((q) => q.row === 0), R = seats.filter((q) => q.row === 1);
    // walnut from door to door, a thread of chrome over and under it, broken only by the screen
    for (const s of [1, -1]) { const x0 = 0.165, x1 = hw - 0.008, y = yd - 0.122, z = fz - 0.020, L = [[y - 0.036, 0.004], [y - 0.018, -0.006], [y, -0.009], [y + 0.018, -0.006], [y + 0.036, 0.004]]; B.skin(C.walnut, L.map(([Y, d]) => [V(s * x0, Y, z + d), V(s * (x0 + x1) / 2, Y, z + d - 0.002), V(s * x1, Y, z + d)]), () => me); for (const k of [-0.039, 0.039]) B.bar(C.bright, V(s * x0, y + k, z + 0.002), V(s * x1, y + k, z + 0.002), 0.004, 0.006, me); B.bar(C.glow, V(s * x0, y - 0.047, z + 0.006), V(s * x1, y - 0.047, z + 0.006), 0.004, 0.004, me);
      // the vents, round, with a stop to pull
      for (const x of [x1 - 0.075, 0.215 + 0.03]) { const o = V(s * x, y, z - 0.012); if (Math.abs(s * x - I.wheel.x) < 0.16 && x < 0.4) continue; B.tube(C.bright, add(o, [0, 0, 0.012]), add(o, [0, 0, -0.010]), 0.034, 0.031, 18); B.tube(C.bright, add(o, [0, 0, -0.010]), add(o, [0, 0, 0.004]), 0.031, 0.026, 18, true); B.disc(C.pit, add(o, [0, 0, 0.003]), me, 0.027, 14); for (let i = -1; i <= 1; i++) B.bar(C.bright, add(o, [-0.024, i * 0.013, -0.002]), add(o, [0.024, i * 0.013, -0.002]), 0.003, 0.010, me); B.disc(C.bright, add(o, [0, 0, -0.012]), me, 0.006, 8, 0.004); } }
    // the clock, in a little house of its own over the middle
    { const o = V(0, yd + 0.030, fz - 0.004), n = unit([0, 0.16, -1]); B.tube(C.bright, add(o, n, -0.03), add(o, n, 0.006), 0.036, 0.034, 20); B.disc(C.dial, add(o, n, 0.001), n, 0.031, 20); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, u = unit(cross(up, n)), v = cross(n, u), at = (r) => add(add(add(o, u, Math.sin(a) * r), v, Math.cos(a) * r), n, 0.0024); B.bar(C.thread, at(0.022), at(0.028), i % 3 ? 0.0016 : 0.0032, 0.001, n); }
      for (const [name, len, w] of [["hand_h", 0.015, 0.0036], ["hand_m", 0.024, 0.0022]]) { const h = new Bench(), g = new THREE.Group(); h.bar(C.thread, V(0, -0.004, 0), V(0, len, 0), w, 0.0012, [0, 0, 1]); h.hang(g); g.name = name; const p = add(o, n, name === "hand_h" ? 0.0036 : 0.0048); g.position.set(p[0], p[1], p[2]); g.rotation.set(Math.atan2(n[1], -n[2]), Math.PI, 0, "YXZ"); G.add(g); } B.disc(C.bright, add(o, n, 0.005), n, 0.003, 8, 0.001); }
    // before the lever: a lid of walnut, four keys, and a knob of cut glass to turn
    { const y = I.cushionY + 0.080, z0 = fz - 0.135, z1 = F[0].z + 0.225; B.quad(C.burr, V(-0.112, y, z0), V(0.112, y, z0), V(0.112, y, z1), V(-0.112, y, z1), up); for (const s of [1, -1]) B.bar(C.bright, V(s * 0.114, y - 0.002, z0), V(s * 0.114, y - 0.002, z1), 0.005, 0.012, up); B.bar(C.bright, V(-0.114, y - 0.002, z1), V(0.114, y - 0.002, z1), 0.005, 0.012, up); const k = V(0, y, (z0 + z1) / 2 + 0.03); B.tube(C.bright, k, add(k, [0, 0.010, 0]), 0.034, 0.032, 18); B.tube(C.cut, add(k, [0, 0.010, 0]), add(k, [0, 0.026, 0]), 0.027, 0.025, 8); B.gem(C.cut, C.cut, add(k, [0, 0.026, 0]), up, 0.025, 0.008); for (const s of [1, -1]) for (const d of [-0.055, -0.090]) B.bar(C.bright, add(k, [s * 0.030, 0.003, d]), add(k, [s * 0.078, 0.003, d]), 0.018, 0.008, up); }
    salonRear(B, I, C); B.hang(G); return G;
  }
  /* WHAT STANDS BEHIND, for whoever is driven: the Obelisk has the same trades at work in it
     (city/carobelisk.js). o.wall: where the rear doors end; o.thin: without wool, curtain and glasses. */
  function salonRear(B, I, C, o) {
    o = o || {}; const hw = I.w / 2 - 0.085, up = [0, 1, 0], me = [0, 0, -1], seats = I.seatLayout.seats, F = seats.filter((q) => q.row === 0), R = seats.filter((q) => q.row === 1); void hw;
    // in the back of each front seat: a picture, a table folded up under it, a net of thread
    for (const q of F) { const T = 0.2, at = (x, y, d) => V(q.x + x, q.cushionY + y * Math.cos(T) - (0.082 + d) * Math.sin(T), q.z - 0.22 - y * Math.sin(T) - (0.082 + d) * Math.cos(T)), n = [0, -Math.sin(T), -Math.cos(T)], box = (mat, x, y0, y1, d) => { const a = [at(-x, y0, d), at(x, y0, d), at(x, y1, d), at(-x, y1, d)], b = [at(-x, y0, -0.01), at(x, y0, -0.01), at(x, y1, -0.01), at(-x, y1, -0.01)], m = at(0, (y0 + y1) / 2, 0); B.quad(mat, a[0], a[1], a[2], a[3], n); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; B.quad(mat, a[i], a[j], b[j], b[i], sub(mixV(a[i], a[j], 0.5), m)); } }, rim = (x, y0, y1, d) => { const a = [at(-x, y0, d), at(x, y0, d), at(x, y1, d), at(-x, y1, d)]; for (let i = 0; i < 4; i++) B.bar(C.bright, a[i], a[(i + 1) % 4], 0.005, 0.005, n); };
      box(C.hide, 0.205, 0.02, 0.60, 0.004); box(C.pit, 0.135, 0.405, 0.565, 0.016); rim(0.137, 0.403, 0.567, 0.016); { const a = 0.006; B.quad(C.glint, at(-0.05 + a, 0.41, 0.0168), at(-0.01, 0.41, 0.0168), at(0.05, 0.56, 0.0168), at(0.01, 0.56, 0.0168), n); }
      box(C.burr, 0.170, 0.195, 0.375, 0.020); rim(0.171, 0.194, 0.376, 0.020); B.bar(C.bright, at(-0.045, 0.350, 0.026), at(0.045, 0.350, 0.026), 0.010, 0.008, n);
      for (let i = 0; i < 6; i++) B.bar(C.thread, at(-0.16 + i * 0.053, 0.05, 0.010), at(-0.107 + i * 0.053, 0.16, 0.010), 0.003, 0.003, n); B.bar(C.bright, at(-0.17, 0.165, 0.014), at(0.17, 0.165, 0.014), 0.010, 0.010, n); }
    // between the rear chairs: a console with a lid of burr walnut, a drawer of ice, two tumblers
    { const r = R[0], x = 0.128, z0 = r.z - 0.22, z1 = r.z + 0.30, y1 = r.cushionY + 0.185, y0 = I.floorY, rowsL = [[z0, y1 + 0.03], [r.z + 0.06, y1], [z1 - 0.05, y1 - 0.012], [z1, y1 - 0.05]]; for (let i = 0; i < 3; i++) { const a = rowsL[i], b = rowsL[i + 1]; B.quad(i < 2 ? C.burr : C.hide, V(-x, a[1], a[0]), V(x, a[1], a[0]), V(x, b[1], b[0]), V(-x, b[1], b[0]), [0, 1, 0.2]); for (const s of [1, -1]) { B.quad(C.hide, V(s * x, a[1], a[0]), V(s * x, b[1], b[0]), V(s * x, y0, b[0]), V(s * x, y0, a[0]), [s, 0, 0]); B.bar(C.bright, V(s * x, a[1], a[0]), V(s * x, b[1], b[0]), 0.006, 0.008, up); B.bar(C.glow, V(s * (x + 0.003), a[1] - 0.030, a[0]), V(s * (x + 0.003), b[1] - 0.030, b[0]), 0.004, 0.004, up); } }
      B.quad(C.walnut, V(-x, y1 - 0.05, z1), V(x, y1 - 0.05, z1), V(x, y0 + 0.02, z1 + 0.012), V(-x, y0 + 0.02, z1 + 0.012), [0, 0, 1]); B.bar(C.bright, V(-0.05, y1 - 0.11, z1 + 0.014), V(0.05, y1 - 0.11, z1 + 0.014), 0.010, 0.012, [0, 0, 1]);
      if (!o.thin) for (const s of [1, -1]) { const o = V(s * 0.056, lerp(y1, y1 - 0.012, 0.55), r.z + 0.155); B.tube(C.bright, add(o, [0, 0.001, 0]), add(o, [0, 0.008, 0]), 0.043, 0.041, 18); B.disc(C.pit, add(o, [0, 0.004, 0]), up, 0.040, 16); B.tube(C.cut, add(o, [0, 0.006, 0]), add(o, [0, 0.030, 0]), 0.026, 0.029, 8); B.tube(C.lens, add(o, [0, 0.030, 0]), add(o, [0, 0.082, 0]), 0.029, 0.032, 8); B.tube(C.amber, add(o, [0, 0.030, 0]), add(o, [0, 0.040, 0]), 0.027, 0.028, 8); B.disc(C.amber, add(o, [0, 0.040, 0]), up, 0.028, 8); }
      { const o = V(0, y1 + 0.010, r.z - 0.02); B.tube(C.bright, o, add(o, [0, 0.008, 0]), 0.026, 0.024, 16); B.gem(C.cut, C.cut, add(o, [0, 0.008, 0]), up, 0.022, 0.012); for (const s of [1, -1]) for (let i = 0; i < 2; i++) B.bar(C.bright, add(o, [s * 0.045, 0.003, -0.02 + i * 0.034]), add(o, [s * 0.090, 0.003, -0.02 + i * 0.034]), 0.018, 0.007, up); }
      // the tunnel on to the front, in hide
      const zf = F[0].z - 0.30, ty = y0 + 0.13; B.quad(C.hide, V(-0.10, ty, z1), V(0.10, ty, z1), V(0.10, ty, zf), V(-0.10, ty, zf), up); for (const s of [1, -1]) B.quad(C.hide, V(s * 0.10, ty, z1), V(s * 0.10, ty, zf), V(s * 0.12, y0, zf), V(s * 0.12, y0, z1), [s, 0, 0]); }
    if (!o.thin) for (const q of R) {
      // a pillow on the headrest, soft; piping round the chair; wool under the feet, and something to put them up on
      const cy = q.cushionY + 0.655, cz = q.z - 0.22 - 0.655 * 0.2 + 0.085, rows = []; for (let i = 0; i <= 6; i++) { const t = i / 6, a = -Math.PI / 2 + t * Math.PI, row = []; for (let j = 0; j <= 16; j++) { const u = j / 16 * Math.PI * 2, c = Math.cos(u), v = Math.sin(u), g = (w) => Math.sign(w) * Math.pow(Math.abs(w), 0.55), k = Math.pow(Math.cos(a) + 1e-6, 0.5); row.push(V(q.x + g(c) * 0.150 * k, cy + g(v) * 0.078 * k + Math.sin(a) * -0.008, cz + Math.sin(a) * 0.042)); } rows.push(row); } B.skin(C.wool, rows, V(q.x, cy, cz));
      const zr0 = q.z + 0.27, zr1 = F[0].z - 0.33, y = I.floorY + 0.044, rr = []; for (let i = 0; i <= 7; i++) { const t = i / 7, r0 = []; for (let j = 0; j <= 6; j++) { const u = j / 6, e = Math.min(1, 6 * Math.min(t, 1 - t)) * Math.min(1, 6 * Math.min(u, 1 - u)); r0.push(V(q.x + (u - 0.5) * 0.50, y - 0.016 + 0.018 * e + 0.0025 * Math.sin(i * 2.4 + j * 3.7), lerp(zr0, zr1, t))); } rr.push(r0); } B.skin(C.wool, rr, () => up);
      B.quad(C.hide, V(q.x - 0.17, y + 0.005, zr1 - 0.10), V(q.x + 0.17, y + 0.005, zr1 - 0.10), V(q.x + 0.17, y + 0.100, zr1 + 0.05), V(q.x - 0.17, y + 0.100, zr1 + 0.05), [0, 1, -1]); B.bar(C.bright, V(q.x - 0.17, y + 0.103, zr1 + 0.05), V(q.x + 0.17, y + 0.103, zr1 + 0.05), 0.010, 0.010, me);
      // a lamp to read by
      const s = q.side, l = V(s * 0.40, I.roofY - 0.045, q.z + 0.22); B.tube(C.bright, l, add(l, [0, -0.014, 0]), 0.026, 0.022, 14); B.disc(C.dial, add(l, [0, -0.012, 0]), [0, -1, 0], 0.020, 12, 0.004);
      // the curtain, drawn back to the pillar: pleats on a rail of chrome
      const z0 = I.zRoofRear + 0.02, xb = I.w / 2 - 0.085, xt = xb - 0.150, yb = I.beltY + 0.012, yt = I.roofY - 0.075; B.bar(C.bright, V(s * (xt + 0.004), yt + 0.006, z0 - 0.02), V(s * (xt + 0.004), yt + 0.006, z0 + 0.46), 0.007, 0.007, up); for (let i = 0; i < 10; i++) { const a = i & 1 ? 0.016 : 0, b = i & 1 ? 0 : 0.016, zA = z0 + i * 0.013, zB = zA + 0.013, g = 1 - 0.35 * Math.sin(1.9), W = (x, yy, z) => V(s * x, yy, z); const L = [[yt, xt, 1], [lerp(yb, yt, 0.42), lerp(xb, xt, 0.42) - 0.004, 0.72], [yb, xb, 1.05]].map(([yy, x, k]) => [W(x - a, yy, z0 + (zA - z0) * k), W(x - b, yy, z0 + (zB - z0) * k)]); void g; for (let k = 0; k < 2; k++) for (const n of [1, -1]) B.quad(C.cloth, L[k][0], L[k][1], L[k + 1][1], L[k + 1][0], [n * s, 0, i & 1 ? -n : n]); if (i === 0) B.bar(C.bright, W(lerp(xb, xt, 0.42) - 0.018, lerp(yb, yt, 0.42), z0 - 0.004), W(lerp(xb, xt, 0.42) - 0.018, lerp(yb, yt, 0.42), z0 + 0.098), 0.010, 0.006, [s, 0, 0]); }
    }
    // the room's own walls behind the doors: a bolster beside each chair (the wheel is behind it), and a back from one to the other
    { const zb = R[0].z - 0.36, z1 = o.wall != null ? o.wall : -0.945, y0 = I.floorY, xi = Math.min(0.682, R[0].x + R[0].w * 0.52 + 0.02), xo = I.w / 2 - 0.075, L = (s, z, k) => [V(s * xi, y0, z), V(s * xi, 0.74, z - 0.02 * k), V(s * lerp(xi, xo, 0.35), 0.90, z - 0.03 * k), V(s * xo, I.beltY - 0.015, z - 0.03 * k)]; for (const s of [1, -1]) { B.skin(C.hide, [L(s, z1, 0), L(s, (z1 + zb) / 2, 1), L(s, zb, 1)], () => [-s, 0.6, 0]); const e = L(s, z1, 0); for (let i = 1; i < 3; i++) B.tri(C.hide, e[0], e[i], e[i + 1], [0, 0, 1]); B.tri(C.hide, e[0], e[3], V(s * xo, y0, z1), [0, 0, 1]); for (const k of [0.42, 0.62]) B.bar(C.thread, V(s * (xi - 0.003), k, z1 - 0.02), V(s * (xi - 0.003), k, zb), 0.004, 0.004, up); }
      B.skin(C.hide, [0, 0.5, 1].map((t) => [-xo, -0.3, 0, 0.3, xo].map((x) => V(x, lerp(y0, I.beltY - 0.02, t), zb - 0.13 * t))), () => [0, 0, 1]); for (const x of [-0.10, 0, 0.10]) B.bar(C.thread, V(x, y0 + 0.3, zb - 0.045), V(x, I.beltY - 0.03, zb - 0.124), 0.004, 0.004, [0, 0, 1]); }
    for (const q of seats) for (const s of [1, -1]) B.bar(C.thread, V(q.x + s * 0.158, q.cushionY + 0.024, q.z + 0.20), V(q.x + s * 0.158, q.cushionY + 0.030, q.z - 0.14), 0.005, 0.005, up);
  }
  let when = -1, hour = 12;
  function live(pit) { const u = pit.userData; if (!u.hands) u.hands = [pit.getObjectByName("hand_h"), pit.getObjectByName("hand_m")]; const now = CBZ.now || 0; if (now !== when) { when = now; hour = CBZ.cityHour ? CBZ.cityHour() : 12; } if (u.hands[0]) { u.hands[0].rotation.z = -(hour % 12) / 12 * Math.PI * 2; u.hands[1].rotation.z = -(hour % 1) * Math.PI * 2; } }

  const HERO = CBZ.carHero;
  HERO.kanzler = { rear: salonRear, handles: true,
    // cream hide, a black dash, walnut, thread the colour of tea
    cabin: { tone: { struct: [0.46, 0.34, 0.25], door: [0.94, 0.67, 0.43], dash: [0.26, 0.20, 0.16], carpet: [0.62, 0.46, 0.32], belt: [0.42, 0.30, 0.21], head: [1.18, 0.93, 0.68], leather: [0.28, 0.20, 0.15], trim: [1.30, 1.22, 1.10] }, seat: [1.05, 0.75, 0.48], insert: [0.95, 0.67, 0.42], seam: [0.26, 0.12, 0.05], wood: [0.56, 0.18, 0.05], badge: { tone: [1.5, 1.5, 1.55], sides: 12 } },
    pit: (I) => salon(I, mats()), live: live,
    voice: "limo", door: ["door_open", "car_door_soft"],
    spec: function (S, b) { S.sculpt = sculpt; S.sweep = sweep; S.soft = true; S.openNose = true; S.beltIn = 0.012; S.hoodXk = 0.86; S.hoodLip = 0.10; S.lidCut = { y: 0.535, x: 0.440 }; S.extraStations = [zq(S), S.zCowl - 0.3]; },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); tail(B, S, sec, M, C); lines(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
  function zq(S) { return S.sideGlassR; }
})();
