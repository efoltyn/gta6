/* ============================================================
   city/carmassiv.js — THE ADLER MASSIV: a box that goes wherever one points it.

   It was drawn with a ruler for people who mend it with a hammer, and then somebody put
   hide with diamonds sewn into it on the inside and a price on it. Every wall is flat,
   every pane is flat, what holds it together is on the outside where one can get at it:
   hinges, bolts, a beam of steel at either end with a winch in the front one. Two round
   lamps, because that is what an eye looks like. The spare wheel rides on its back, the
   pipes come out under the doors, and one looks down on a van.

   2,680 kg, five hundred and eighty horses. It stands on its outer wheels when hurried.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE) return;
  const { P, lerp, V, sub, add, unit, mixV, Bench, round, strip, atY } = K, thin = K.phone;
  // tail -2.46, rear axle -1.34, rear door -0.78 .. -0.04, front door -0.04 .. 0.98, front axle 1.62, nose 2.46
  const HW = 0.925, RW = 0.505;                       // half the body, and the hole a wheel turns in
  function sculpt(z, p, q) {
    const end = Math.max(0, (Math.abs(z) - 2.40) / 0.06), x = HW - 0.018 * end * end; p[P.Lip][0] = x - 0.012; p[P.R][0] = x - 0.016 * (1 - q.a); p[P.F][0] = x; p[P.M][0] = x; p[P.S][0] = x - 0.007;
    const g0 = x - 0.030, k = g0 / Math.max(0.2, p[P.G0][0]); p[P.G0][0] = g0; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k; p[P.G0b][0] = Math.min(p[P.G0b][0], g0 - 0.006);
  }
  // a box between two corners, its edges broken all round; `skip`: a side nobody sees ("-y", "+z" ...)
  function block(B, mat, x0, x1, y0, y1, z0, z1, e, skip) {
    const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], c = V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), pt = (i, j, k, a) => { const q = [X[i], Y[j], Z[k]], s = [i ? -1 : 1, j ? -1 : 1, k ? -1 : 1]; for (let n = 0; n < 3; n++) if (n !== a) q[n] += s[n] * e; return q; }, S = String(skip || "");
    for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) { if (S.indexOf((s ? "+" : "-") + "xyz"[a]) >= 0) continue; const I = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const t = [0, 0, 0]; t[a] = s; t[(a + 1) % 3] = u; t[(a + 2) % 3] = v; return pt(t[0], t[1], t[2], a); }), n = [0, 0, 0]; n[a] = s ? 1 : -1; B.quad(mat, I[0], I[1], I[2], I[3], n); }
    if (thin && e < 0.017) return; for (let a = 0; a < 3; a++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) { const b = (a + 1) % 3, d = (a + 2) % 3, g = (w, on) => { const t = [0, 0, 0]; t[a] = w; t[b] = u; t[d] = v; return pt(t[0], t[1], t[2], on); }; const A = [g(0, b), g(1, b), g(1, d), g(0, d)], m = mixV(A[0], A[2], 0.5); B.quad(mat, A[0], A[1], A[2], A[3], sub(m, c)); }
  }

  const steps = (a, b, n) => { const L = []; for (let i = 0; i <= n; i++) L.push(lerp(a, b, i / n)); return L; }, front = [0, 0, 1], back = [0, 0, -1];
  /* A BEAM across an end: plates of steel folded along prof (one half, [x, z] from the middle out), its edges rolled,
     a groove pressed along it, a cap bolted on where it stops. dir: which way it looks; zI: where it meets the car */
  function beam(B, C, prof, yb, y1, dir, zI) {
    const ym = (yb + y1) / 2, n = prof.map((q, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], m = (u, v) => unit([-(v[1] - u[1]) * dir, 0, (v[0] - u[0]) * dir]), p = m(a, q[0] === a[0] && q[1] === a[1] ? b : q), r = m(b === q ? a : q, b === q ? q : b), k = unit(add(p, r)); return [k, 1 / Math.max(0.6, k[0] * p[0] + k[2] * p[2])]; });
    const row = thin ? [[y1, -0.10], [y1 - 0.012, 0], [yb + 0.012, 0], [yb, -0.02]] : [[y1, -0.100], [y1, -0.022], [y1 - 0.006, -0.007], [y1 - 0.022, 0], [ym + 0.050, 0], [ym + 0.040, -0.009], [ym - 0.040, -0.009], [ym - 0.050, 0], [yb + 0.022, 0], [yb + 0.006, -0.007], [yb, -0.022], [yb, -0.100]];
    for (const s of [1, -1]) {
      const q = (i, r) => { const [k, l] = n[i], z = prof[i][1] + k[2] * r[1] * l; return V(s * Math.max(0, prof[i][0] + k[0] * r[1] * l), r[0], dir > 0 ? Math.max(z, zI) : Math.min(z, zI)); };
      for (let i = 0; i + 1 < prof.length; i++) { const d = unit(add(n[i][0], n[i + 1][0])); B.skin(C.beam, row.map((r) => [q(i, r), q(i + 1, r)]), (p) => [s * d[0], (p[1] - ym) * 9, d[2]]); }
      { const e = prof.length - 1, L = row.map((r) => q(e, r)), c = V(L[0][0], ym, (L[0][2] + L[1][2]) / 2); for (let i = 0; i + 1 < L.length; i++) B.tri(C.beam, c, L[i], L[i + 1], [0, 0, -dir]); }
      if (!thin) for (const y of [y1 - 0.034, yb + 0.034]) for (const t of [0.12, 0.88]) { const i = prof.length - 2, a = q(i, [y, 0]), b = q(i + 1, [y, 0]), d = [s, 0, 0]; B.lathe(C.steel, mixV(a, b, t), d, [[0.012, 0], [0.011, 0.005], [0, 0.006]], 6); }
    }
  }
  // a shackle: a tab with an eye in it, a bow of steel through the eye, a pin across
  function shackle(B, C, o, dir) {
    B.bar(C.beam, add(o, [0, 0.026, -dir * 0.03]), add(o, [0, 0.026, dir * 0.020]), 0.022, 0.050, [0, 1, 0]); if (thin) { B.bar(C.red, add(o, [0, 0.020, dir * 0.016]), add(o, [0, -0.050, dir * 0.026]), 0.050, 0.014, [0, 0, dir]); return; }
    A.rod(B, C.red, [[-0.022, 0.026], [-0.028, -0.008], [-0.030, -0.034], [0, -0.062], [0.030, -0.034], [0.028, -0.008], [0.022, 0.026]].map((q) => add(o, [q[0], q[1], dir * (0.012 - q[1] * 0.12)])), 0.0135, { n: 18, k: 7, up: [0, 0, dir] }); B.tube(C.steel, add(o, [-0.036, 0.026, dir * 0.010]), add(o, [0.036, 0.026, dir * 0.010]), 0.0075, 0.0075, 7);
  }

  /* ---- THE FACE: one black plate from lamp to lamp, three bars across it, a ring in the
     middle; under it the beam, and in the beam a drum with twelve metres of rope. */
  function nose(B, S, sec, M, C) {
    const zN = S.L / 2, p = sec(zN).pts, w = p[P.M][0], y0 = p[P.R][1], up = []; for (let i = P.R; i <= P.RC; i++) up.push([p[i][0], p[i][1]]);
    const X = 0.720, Y0 = 0.790, Y1 = 1.145, hole = round([[-X, Y0], [X, Y0], [X, Y1], [-X, Y1]], 0.115, thin ? 3 : 6), ring = [[0, y0]].concat(up, up.slice(0, -1).reverse().map((q) => [-q[0], q[1]])), at = (d) => (q) => V(q[0], q[1], zN - d); B.poly(M.paint, ring, [hole], at(0), front);
    const L = hole.map(at(0)), D = hole.map(at(0.055)); B.wall(C.gloss, L, D, V(0, 0.97, zN - 0.02)); B.poly(C.dark, hole, null, at(0.055), front); B.loop(C.bright, L.map((e) => add(e, front, 0.003)), 0.014, 0.008, front);
    // the bars, a finger off the radiator
    B.quad(C.deep, V(-0.345, 0.825, zN - 0.050), V(0.345, 0.825, zN - 0.050), V(0.345, 1.110, zN - 0.050), V(-0.345, 1.110, zN - 0.050), front); for (let i = 0; i < 3; i++) { const y = 0.868 + i * 0.100; block(B, C.gloss, -0.345, 0.345, y - 0.026, y + 0.026, zN - 0.050, zN - 0.006, 0.006, "-z"); B.bar(C.bright, V(-0.345, y - 0.022, zN - 0.004), V(0.345, y - 0.022, zN - 0.004), 0.006, 0.004, front); } if (!thin) for (let i = 0; i < 16; i++) { const x = lerp(-0.33, 0.33, i / 15); B.bar(C.rib, V(x, 0.83, zN - 0.044), V(x, 1.105, zN - 0.044), 0.004, 0.012, front); }
    { const o = V(0, 0.968, zN - 0.002), n = thin ? 12 : 30; B.lathe(C.bright, o, front, [[0.080, -0.02], [0.080, 0.012], [0.066, 0.014], [0.066, 0.002]], n); B.disc(C.gloss, add(o, front, 0.004), front, 0.067, n); for (const s of [1, -1]) { B.tri(C.bright, add(o, [0, -0.040, 0.007]), add(o, [s * 0.052, 0.030, 0.007]), add(o, [0, 0.006, 0.011]), front); } }
    for (const s of [1, -1]) {
      // an eye: a ring of light round a lens, the ring in a cup of steel
      const o = V(s * 0.525, 0.968, zN - 0.045), n = thin ? 11 : 32; B.lathe(C.bright, o, front, thin ? [[0.138, 0.0], [0.130, 0.056], [0.120, 0.044]] : [[0.139, -0.01], [0.139, 0.048], [0.136, 0.055], [0.129, 0.057], [0.123, 0.052], [0.120, 0.040]], n); B.lathe(M.front, o, front, thin ? [[0.120, 0.044], [0.099, 0.044]] : [[0.120, 0.040], [0.117, 0.049], [0.110, 0.053], [0.103, 0.049], [0.100, 0.040]], n);
      if (thin) { B.lathe(C.dark, o, front, [[0.099, 0.040], [0.062, 0.010]], n); B.disc(M.front, add(o, front, 0.012), front, 0.064, n, 0.030); } else {
        B.lathe(C.gloss, o, front, [[0.100, 0.040], [0.092, 0.018], [0.082, 0.006]], n); B.lathe(C.bright, o, front, [[0.082, 0.006], [0.081, 0.022], [0.075, 0.024], [0.068, 0.010], [0.052, -0.006]], n); B.lathe(M.front, o, front, [[0.054, -0.004], [0.052, 0.016], [0.042, 0.030], [0.022, 0.038], [0, 0.040]], n);
        // three ribs hold the inner one, and a hood over it keeps its light out of one's eyes
        for (const a of [1.571, 3.665, 5.760]) B.bar(C.bright, add(o, [Math.cos(a) * 0.080, Math.sin(a) * 0.080, 0.020]), add(o, [Math.cos(a) * 0.102, Math.sin(a) * 0.102, 0.036]), 0.012, 0.010, front);
      }
      // on top of the wing the indicator, where one sees it from the seat
      block(B, C.dark, s * 0.800 - 0.042, s * 0.800 + 0.042, 1.262, 1.290, 2.06, 2.25, 0.008, "-y"); block(B, C.amber, s * 0.800 - 0.034, s * 0.800 + 0.034, 1.288, 1.328, 2.075, 2.235, 0.014, "-y");
    }
    // THE BEAM: steel, its ends cut off slanting; it stands a hand before everything else
    const y1 = 0.735, yb = 0.500, z = zN + 0.125; beam(B, C, [[0, z], [0.60, z], [0.88, z - 0.095], [0.985, z - 0.235], [1.000, zN - 0.16]], yb, y1, 1, zN - 0.19);
    // in it: the winch, a hook of red, two lamps for fog, shackles
    { const o = V(-0.150, 0.612, z + 0.002); B.quad(C.deep, V(-0.215, 0.545, z + 0.003), V(0.215, 0.545, z + 0.003), V(0.215, 0.680, z + 0.003), V(-0.215, 0.680, z + 0.003), front); B.lathe(C.rope, V(-0.165, 0.612, z - 0.022), [1, 0, 0], thin ? [[0.040, 0], [0.040, 0.33]] : [[0.040, 0], [0.043, 0.06], [0.040, 0.14], [0.043, 0.24], [0.040, 0.33]], thin ? 7 : 14); B.loop(C.steel, [V(-0.218, 0.542, z + 0.006), V(0.218, 0.542, z + 0.006), V(0.218, 0.683, z + 0.006), V(-0.218, 0.683, z + 0.006)], 0.012, 0.014, front); B.bar(C.red, V(0.02, 0.612, z + 0.012), V(0.02, 0.560, z + 0.040), 0.030, 0.014, front); B.bar(C.steel, V(0.02, 0.560, z + 0.040), V(-0.012, 0.545, z + 0.034), 0.018, 0.012, front); void o; }
    for (const s of [1, -1]) { const o = V(s * 0.440, 0.618, z + 0.003), n = thin ? 9 : 22; B.lathe(C.dark, o, front, thin ? [[0.070, -0.01], [0.066, 0.012], [0.052, 0.006]] : [[0.072, -0.01], [0.071, 0.009], [0.066, 0.014], [0.059, 0.013], [0.056, 0.004]], n); if (thin) B.disc(M.front, add(o, front, 0.005), front, 0.053, n, 0.012); else { A.cup(B, { bright: C.bright, dark: C.gloss, lit: M.front }, add(o, front, 0.004), front, 0.050, 0.026, n); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785; B.lathe(C.steel, add(o, [Math.cos(a) * 0.0655, Math.sin(a) * 0.0655, 0.0125]), front, [[0.0045, 0], [0.0035, 0.003], [0, 0.003]], 5); } }
      shackle(B, C, V(s * 0.290, 0.500, z - 0.012), 1); }
    // a plate of alloy to slide on, slots in it
    { const a = V(-0.40, 0.502, z - 0.03), b = V(0.40, 0.502, z - 0.03), c = V(0.34, 0.365, z - 0.30), d = V(-0.34, 0.365, z - 0.30), n = [0, -0.45, 1]; B.quad(C.steel, a, b, c, d, n); for (let i = -1; i <= 1; i++) B.bar(C.deep, add(mixV(mixV(a, b, 0.5 + i * 0.26), mixV(d, c, 0.5 + i * 0.26), 0.25), n, 0.002), add(mixV(mixV(a, b, 0.5 + i * 0.26), mixV(d, c, 0.5 + i * 0.26), 0.75), n, 0.002), 0.050, 0.004, n); }
    // the hood: a step up in the middle of it, two slots, and its catches outside
    { const y = (x, zz) => CBZ.carBody.upperY(sec(zz), x), zs = [S.zCowl + 0.15, S.zCowl + 0.19, 1.75, zN - 0.16, zN - 0.12], xs = thin ? [-0.47, -0.42, 0, 0.42, 0.47] : [-0.480, -0.465, -0.445, -0.425, -0.400, -0.2, 0, 0.2, 0.400, 0.425, 0.445, 0.465, 0.480], bump = (x) => { const t = Math.min(1, (0.480 - Math.abs(x)) / 0.075); return t * t * (3 - 2 * t); }, Z = thin ? zs : [zs[0], zs[0] + 0.018, zs[0] + 0.036, zs[1] + 0.02, 1.45, 1.75, 2.05, zN - 0.17, zN - 0.145, zN - 0.125, zN - 0.11]; { const e = (zz) => { const t = Math.min(1, (zz - Z[0]) / 0.055, (Z[Z.length - 1] - zz) / 0.055); return t <= 0 ? 0 : t * t * (3 - 2 * t); }; B.skin(M.paint, Z.map((zz) => xs.map((x) => V(x, y(x, zz) + 0.0008 + 0.030 * bump(x) * e(zz), zz))), () => [0, 1, 0]); } for (const s of [1, -1]) { const v = (x, zz) => V(s * x, y(x, zz) + 0.034, zz); B.quad(C.deep, v(0.17, 1.48), v(0.37, 1.48), v(0.37, 1.60), v(0.17, 1.60), [0, 1, 0]); if (!thin) for (let i = 0; i < 3; i++) B.bar(C.dark, add(v(0.17, 1.50 + i * 0.04), [0, 0.004, 0]), add(v(0.37, 1.50 + i * 0.04), [0, 0.004, 0]), 0.026, 0.005, [0, 1, -0.6]); const o = V(s * (HW - 0.01), 1.225, 2.23); B.bar(C.dark, add(o, [s * 0.012, 0.040, 0]), add(o, [s * 0.012, -0.075, 0]), 0.034, 0.014, [s, 0, 0]); B.bar(C.steel, add(o, [s * 0.020, 0.012, 0]), add(o, [s * 0.020, -0.045, 0]), 0.014, 0.010, [s, 0, 0]); } }
  }
  /* ---- THE WALLS: arches bolted on, a rail of rubber along the doors with steel in it, a
     step, two pipes, hinges, a gutter, and a snorkel for whoever drives through rivers. */
  function wall(B, S, sec, M, C, s) {
    const side = [s, 0, 0], n = thin ? 8 : 18; for (const zc of S.axles) { const yc = S.wheelR, a0 = -0.20, a1 = Math.PI + 0.20, R = [[RW - 0.012, 0.905], [RW - 0.012, 1.000], [RW + 0.004, 1.014], [RW + 0.052, 1.014], [RW + 0.074, 0.992], [RW + 0.074, HW - 0.004]], q = (i, k) => { const t = lerp(a0, a1, i / n); return V(s * R[k][1], yc + Math.sin(t) * R[k][0], zc + Math.cos(t) * R[k][0]); }, nn = (i, k) => { const t = lerp(a0, a1, i / n), r = R[k + 1][0] - R[k][0], x = R[k + 1][1] - R[k][1], l = Math.hypot(r, x), nr = (k === 0 ? -1 : 1) * Math.abs(x) / l, nx = Math.abs(r) / l; return [s * nx, Math.sin(t) * nr, Math.cos(t) * nr]; };
      for (let k = thin ? 1 : 0; k < 5; k++) for (let i = 0; i < n; i++) { const A = q(i, k), E = q(i + 1, k), F = q(i + 1, k + 1), G = q(i, k + 1), u = nn(i, k), v = nn(i + 1, k); B.tri(C.flare, A, E, F, u, u, v, v); B.tri(C.flare, A, F, G, u, u, v, u); } for (const i of [0, n]) B.quad(C.flare, q(i, 0), q(i, 2), q(i, 3), q(i, 5), [0, -1, 0]);
      if (!thin) for (let i = 0; i < 7; i++) { const t = lerp(0.05, Math.PI - 0.05, i / 6), r = RW + 0.030; B.disc(C.steel, V(s * 1.0145, yc + Math.sin(t) * r, zc + Math.cos(t) * r), side, 0.0085, 6, 0.004); } }
    // the step: a board of ribbed alloy on two brackets, its edge a tube
    { const z0 = S.axles[1] + RW + 0.10, z1 = S.axles[0] - RW - 0.10, y = 0.395; block(B, C.beam, Math.min(s * 0.86, s * 1.02), Math.max(s * 0.86, s * 1.02), y - 0.030, y, z0, z1, 0.008, s > 0 ? "-x" : "+x"); const m = thin ? 3 : 7; for (let i = 0; i < m; i++) B.bar(C.steel, V(s * (0.895 + i * 0.105 / (m - 1)), y + 0.002, z0 + 0.03), V(s * (0.895 + i * 0.105 / (m - 1)), y + 0.002, z1 - 0.03), 0.007, 0.005, [0, 1, 0]);
      // the pipes, one behind the other, cut off slanting
      for (const zz of [z0 + 0.10, z0 + 0.235]) { const o = V(s * 0.80, 0.330, zz + 0.02), d = unit([s, -0.16, -0.22]); A.tip(B, { bright: C.bright, deep: C.deep }, add(o, d, 0.225), d, 0.038, 0.038, 0.225, 1, 20); } }
    // the rail before and behind the doors; the gutter; the hinges of the front door
    const rail = (z0, z1) => block(B, C.flare, Math.min(s * (HW - 0.004), s * (HW + 0.016)), Math.max(s * (HW - 0.004), s * (HW + 0.016)), 0.905, 0.955, z0, z1, 0.005, s > 0 ? "-x" : "+x"); const dr = S.doors.filter((d) => d.row === 1)[0]; rail(-2.42, S.axles[1] - 0.44); rail(S.axles[0] + 0.44, 2.42); void dr;
    strip(B, C.dark, S, sec, s, [[S.zRoofR - 0.02, P.G1 + 0.25], [S.zRoofF + 0.02, P.G1 + 0.25]], 0.026, 0.018); { const a = S.zRoofF, b = S.zCowl - 0.02; strip(B, C.dark, S, sec, s, [[a, P.G1 + 0.3], [lerp(a, b, 0.5), P.G1 + 0.3], [b, P.G1 + 0.3]], 0.022, 0.014); }
    if (!thin) for (const y of [0.76, 1.13]) { const z = S.doors[0].z1 + 0.012; B.lathe(M.paint, V(s * (HW + 0.010), y - 0.036, z), [0, 1, 0], [[0, 0], [0.012, 0], [0.012, 0.072], [0, 0.072]], 10); B.bar(M.paint, V(s * (HW + 0.004), y, z), V(s * (HW + 0.004), y, z + 0.055), 0.050, 0.008, side); }
    // the last pillar: steel as wide as two hands, before the glass, dark on the inside
    { const W = A.skinAt(S, sec, s), z0 = S.zRoofR + 0.004, L = [[z0, P.G0b], [z0 + 0.290, P.G0b], [z0 + 0.215, P.G1], [z0, P.G1]], o = [s, 0.1, 0]; A.panel(B, M.paint, L, null, (q) => add(W.at(q[0], q[1]), o, 0.0045), o, [0.4, 1]); A.panel(B, C.dark, L, null, (q) => add(W.at(q[0], q[1]), o, 0.0035), [-s, 0, 0], [0.4, 1]); }
    for (const d of S.doors) if (d.side === s) for (const z of d.row ? [d.z0] : [d.z0, d.z1]) A.jamb(B, S, sec, s, z, C.deep);
    // the snorkel, on the right
    if (s < 0) { const L = [V(-(HW + 0.028), 1.12, 1.52), V(-(HW + 0.030), 1.16, 1.24), V(-(HW + 0.018), 1.34, 0.985), V(-(HW - 0.030), 1.92, 0.690)]; for (let i = 0; i < 3; i++) B.tube(C.flare, L[i], L[i + 1], 0.034, 0.034, thin ? 6 : 10); B.lathe(C.flare, L[0], [1, 0, 0], [[0, -0.034], [0.05, -0.030], [0.05, 0.02]], thin ? 8 : 14); block(B, C.flare, -(HW + 0.036), -(HW - 0.092), 1.90, 2.055, 0.625, 0.755, 0.020); B.quad(C.deep, V(-(HW + 0.018), 1.935, 0.757), V(-(HW - 0.074), 1.935, 0.757), V(-(HW - 0.074), 2.032, 0.757), V(-(HW + 0.018), 2.032, 0.757), [0, 0, 1]); if (!thin) for (let i = 0; i < 4; i++) B.bar(C.dark, V(-(HW + 0.018), 1.948 + i * 0.024, 0.760), V(-(HW - 0.074), 1.948 + i * 0.024, 0.760), 0.005, 0.008, [0, 0, 1]); }
  }
  /* ---- THE BACK: a door with the spare wheel on it under a lid of steel, lamps no bigger
     than a hand, one above the other, and the other beam. */
  function tail(B, S, sec, M, C) {
    const zT = -S.L / 2, n = thin ? 14 : 40, o = V(-0.02, 1.085, zT), R = 0.345; B.lathe(C.flare, o, back, [[0.12, 0], [0.12, 0.05], [R, 0.05], [R, 0.075]], n); const br = thin ? C.flare : C.bright; if (!thin) B.lathe(br, o, back, [[R, 0.075], [R + 0.007, 0.082], [R + 0.007, 0.110], [R, 0.116]], n); B.lathe(M.paint, o, back, thin ? [[R, 0.075], [R, 0.205], [R - 0.055, 0.230]] : [[R, 0.116], [R, 0.200], [R - 0.020, 0.222], [R - 0.055, 0.230]], n); if (!thin) B.lathe(C.bright, o, back, [[R - 0.055, 0.230], [R - 0.060, 0.234], [R - 0.072, 0.230]], n); B.lathe(M.paint, o, back, thin ? [[R - 0.055, 0.230], [0, 0.238]] : [[R - 0.072, 0.230], [0.11, 0.236], [0, 0.238]], n);
    for (const s of [1, -1]) B.tri(br, add(o, [0, -0.062, -0.241]), add(o, [s * 0.082, 0.048, -0.241]), add(o, [0, 0.010, -0.247]), back);
    for (const s of [1, -1]) {
      // three round ones in a black plate, the cousins of the eyes in front: to stop by, to turn by, to go back by
      const x = s * 0.812, R2 = (h, d, z) => round([[x - 0.066, 0.955 - h], [x + 0.066, 0.955 - h], [x + 0.066, 0.955 + h], [x - 0.066, 0.955 + h]], 0.050, thin ? 1 : 6).map((q) => V(lerp(x, q[0], d), lerp(0.955, q[1], d === 1 ? 1 : 0.985), z)), a = R2(0.175, 1, zT), b = R2(0.175, 1, zT - 0.016), c = R2(0.175, 0.92, zT - 0.022);
      B.skin(C.dark, [a, b, c].map((L) => L.concat([L[0]])), (q) => [q[0] - x, q[1] - 0.955, -0.12]); B.poly(C.gloss, c.map((q) => [q[0], q[1]]), null, (q) => V(q[0], q[1], zT - 0.022), back);
      for (const [y, m] of [[1.066, C.ruby], [0.955, C.amber], [0.844, C.white]]) { const o = V(x, y, zT - 0.022), k = 18, r = 0.0505; if (thin) { B.disc(m === C.ruby ? M.tail : m, add(o, back, 0.002), back, r, 9, 0.016); continue; }
        B.lathe(C.bright, o, back, [[r + 0.005, 0], [r + 0.005, 0.010], [r + 0.001, 0.013], [r - 0.003, 0.006]], k); B.lathe(m, o, back, [[r - 0.002, 0.005], [r * 0.86, 0.016], [r * 0.74, 0.013], [r * 0.60, 0.018], [r * 0.46, 0.0155], [r * 0.30, 0.021], [0, 0.023]], k); if (m === C.ruby) B.lathe(M.tail, o, back, [[r * 0.90, 0.0125], [r * 0.86, 0.0215], [r * 0.70, 0.0225], [r * 0.64, 0.0155]], k); else B.lathe(m === C.white ? C.bright : C.amber, o, back, [[r * 0.22, 0.0205], [r * 0.18, 0.0260], [0, 0.0270]], 10); }
    }
    const y1 = 0.640, yb = 0.445, z = zT - 0.130; beam(B, C, [[0, z], [0.70, z], [0.915, z + 0.070], [0.990, z + 0.190], [1.000, zT + 0.16]], yb, y1, -1, zT + 0.19);
    { const xs = 0.46; for (let i = 0; i < (thin ? 3 : 6); i++) { const zz = z + 0.035 + i * (thin ? 0.030 : 0.014); B.bar(C.steel, V(-xs, y1 + 0.003, zz), V(xs, y1 + 0.003, zz), 0.006, 0.006, [0, 1, 0]); } if (!thin) for (const s of [1, -1]) { shackle(B, C, V(s * 0.52, 0.444, z + 0.012), -1); const o = V(s * 0.60, 0.5425, z + 0.009); B.poly(C.ruby, [[-0.055, -0.016], [0.055, -0.016], [0.055, 0.016], [-0.055, 0.016]].map((q) => [o[0] + q[0], o[1] + q[1]]), null, (q) => V(q[0], q[1], o[2] - 0.004), back); } B.lathe(C.steel, V(0, 0.520, z + 0.01), back, [[0.034, 0], [0.034, 0.05], [0.024, 0.052], [0.022, 0.01]], thin ? 8 : 14); }
    // hinges at the roof, a handle
    if (!thin) { const h = V(0.46, 0.905, zT - 0.006); block(B, C.dark, h[0] - 0.075, h[0] + 0.075, h[1] - 0.026, h[1] + 0.026, zT - 0.022, zT, 0.006, "+z"); B.bar(C.steel, add(h, [-0.055, 0, -0.022]), add(h, [0.055, 0, -0.022]), 0.022, 0.010, back); }
  }
  /* ---- THE ROOF: a rack one can stand on, four lamps on its front edge. */
  function rack(B, S, sec, M, C) {
    const y = S.yRoof + 0.055, x = 0.700, z0 = S.zRoofR + 0.22, z1 = S.zRoofF - 0.10, n = thin ? 4 : 9, t = (a, b, r) => B.tube(C.flare, a, b, r, r, thin ? 4 : 8); for (const s of [1, -1]) { t(V(s * x, y, z0), V(s * x, y, z1), 0.017); if (!thin) t(V(s * x, y + 0.055, z0), V(s * x, y + 0.055, z1), 0.011); for (let i = 0; i < 4; i += thin ? 3 : 1) { const z = lerp(z0 + 0.10, z1 - 0.10, i / 3), f = CBZ.carBody.upperY(sec(z), x); B.bar(C.flare, V(s * x, f - 0.004, z), V(s * x, y + (thin ? 0 : 0.055), z), 0.034, 0.018, [0, 0, 1]); } } for (let i = 0; i < n; i++) { const z = lerp(z0, z1, i / (n - 1)); t(V(-x, y, z), V(x, y, z), 0.012); } t(V(-x, y + 0.055, z0), V(x, y + 0.055, z0), 0.011);
    for (let i = 0; i < 4; i++) { const o = V(-0.45 + i * 0.30, y + 0.068, z1 + 0.030), d = [0, 0, 1], k = thin ? 9 : 22; B.lathe(C.flare, o, d, thin ? [[0, -0.046], [0.074, -0.004], [0.066, 0.018]] : [[0, -0.050], [0.050, -0.040], [0.074, -0.004], [0.074, 0.016], [0.066, 0.020], [0.063, 0.012]], k); if (thin) B.disc(M.front, add(o, d, 0.012), d, 0.067, k, 0.016); else { B.lathe(C.bright, o, d, [[0.063, 0.012], [0.052, -0.004], [0.036, -0.014]], k); B.lathe(M.front, o, d, [[0.038, -0.012], [0.034, 0.004], [0.018, 0.012], [0, 0.014]], 14); for (const x of [-0.022, 0.022]) B.bar(C.flare, add(o, [x, -0.060, 0.017]), add(o, [x, 0.060, 0.017]), 0.005, 0.005, d); B.bar(C.flare, add(o, [-0.064, 0, 0.018]), add(o, [0.064, 0, 0.018]), 0.005, 0.005, d); } B.bar(C.flare, add(o, [0, -0.072, -0.010]), add(o, [0, -0.090, -0.020]), 0.040, 0.020, d); }
  }
  // what a door carries: its yard of rail, a handle with a button, its hinges, and the front one a mirror like a shovel
  function leaf(B, S, sec, M, C, d, H) {
    if (thin) C = Object.assign({}, C, { steel: C.dark, bright: C.dark, glass: C.dark });
    const s = d.side, a = d.z0 + 0.008, b = d.z1 - 0.008, x0 = s * (HW - 0.004), x1 = s * (HW + 0.016), n = [s, 0, 0]; block(B, C.flare, Math.min(x0, x1), Math.max(x0, x1), 0.905, 0.955, a, b, 0.005, s > 0 ? "-x" : "+x"); B.bar(C.steel, V(s * (HW + 0.0175), 0.930, a + 0.02), V(s * (HW + 0.0175), 0.930, b - 0.02), 0.012, 0.003, n);
    if (H) { const o = V(s * (HW + 0.002), 1.155, H.z); block(B, C.dark, Math.min(o[0], o[0] + s * 0.010), Math.max(o[0], o[0] + s * 0.010), o[1] - 0.026, o[1] + 0.026, o[2] - 0.095, o[2] + 0.095, 0.004, s > 0 ? "-x" : "+x"); B.bar(C.steel, add(o, [s * 0.030, 0, 0.080]), add(o, [s * 0.030, 0, -0.040]), 0.022, 0.014, n); B.bar(C.steel, add(o, [s * 0.012, 0, 0.078]), add(o, [s * 0.030, 0, 0.078]), 0.020, 0.014, [0, 1, 0]); if (!thin) B.lathe(C.bright, add(o, [s * 0.010, 0, -0.068]), n, [[0.013, 0], [0.013, 0.010], [0, 0.012]], 12); }
    if (d.row === 1) { if (!thin) for (const y of [0.76, 1.13]) { const z = d.z1 - 0.010; B.lathe(M.paint, V(s * (HW + 0.010), y - 0.036, z), [0, 1, 0], [[0, 0], [0.011, 0], [0.011, 0.072], [0, 0.072]], 8); } return; }
    const z = b - 0.115, y = sec(z).pts[P.G0][1]; A.mirror(B, { shell: C.flare, arm: C.dark, glass: C.glass, edge: C.deep }, { s: s, foot: V(s * (HW - 0.030), y + 0.010, z + 0.030), at: V(s * (HW + 0.172), y + 0.128, z - 0.045), w: 0.104, h: 0.112, d: 0.098, e: 0.44, arm: 0.052 }); if (!thin) A.rod(B, C.dark, [V(s * (HW - 0.030), y + 0.020, z - 0.055), V(s * (HW + 0.045), y + 0.120, z - 0.030), V(s * (HW + 0.090), y + 0.190, z - 0.010)], 0.017, { n: 6, k: 6 });
  }

  /* ---- THE ROOM. A shelf with a rail along it to hold on by; plates of brushed alloy held
     with screws one can see; three red keys that lock three axles. Diamonds sewn in
     every chair, and the thread is the colour of the hide of the horse they had before. */
  function room(I, C) {
    const B = new Bench(), G = new THREE.Group(), fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.085, me = [0, 0, -1], up = [0, 1, 0], z = fz - 0.020, scr = (x, y) => { if (!thin) B.lathe(C.steel, V(x, y, z - 0.004), me, [[0.0055, 0], [0.004, 0.003], [0, 0.003]], 6); };
    const wx = I.wheel.x; for (const [a, b] of [[hw - 0.006, wx + 0.19], [wx - 0.19, 0.165], [-0.165, -hw + 0.006]]) { if (a - b < 0.03) continue; block(B, C.brush, b, a, yd - 0.150, yd - 0.055, z - 0.004, z + 0.02, 0.004, "+z"); for (const x of [a - 0.012, b + 0.012]) for (const y of [yd - 0.140, yd - 0.065]) scr(x, y); }
    // round vents like a ship's
    for (const x of [hw - 0.080, -0.245, -hw + 0.080]) { const o = V(x, yd - 0.102, z - 0.006), n = thin ? 12 : 22; B.lathe(C.steel, o, me, [[0.044, 0], [0.044, 0.018], [0.034, 0.020], [0.034, 0.004]], n); B.disc(C.deep, add(o, me, 0.003), me, 0.035, n); for (let i = 0; i < 4; i++) { const t = i * 0.7854; B.bar(C.steel, add(o, [Math.cos(t) * 0.033, Math.sin(t) * 0.033, -0.010]), add(o, [-Math.cos(t) * 0.033, -Math.sin(t) * 0.033, -0.010]), 0.004, 0.008, me); } B.lathe(C.red, o, me, [[0.009, 0.012], [0.007, 0.022], [0, 0.022]], 8); }
    // the rail: in front of whoever sits beside, hide round its middle
    { const y = yd - 0.022, zz = fz - 0.062, a = -hw + 0.14, b = -0.20; for (const x of [a, b]) block(B, C.dark, x - 0.016, x + 0.016, y - 0.040, y + 0.018, zz - 0.012, fz + 0.02, 0.005); B.tube(C.steel, V(a, y, zz), V(b, y, zz), 0.013, 0.013, thin ? 6 : 10); B.tube(C.hide, V(lerp(a, b, 0.22), y, zz), V(lerp(a, b, 0.78), y, zz), 0.0165, 0.0165, thin ? 6 : 10); }
    // three keys for three axles, in the middle, and over them a row of switches with guards
    for (let i = 0; i < 3; i++) { const x = 0.058 - i * 0.058, o = V(x, yd - 0.188, fz - 0.050); block(B, C.dark, x - 0.025, x + 0.025, o[1] - 0.018, o[1] + 0.018, o[2] - 0.004, o[2] + 0.02, 0.003, "+z"); block(B, C.red, x - 0.020, x + 0.020, o[1] - 0.013, o[1] + 0.013, o[2] - 0.011, o[2] - 0.002, 0.003, "+z"); B.bar(C.white, V(x - 0.009, o[1], o[2] - 0.0118), V(x + 0.009, o[1], o[2] - 0.0118), 0.003, 0.001, me); }
    for (let i = 0; i < 4; i++) { const x = 0.066 - i * 0.044, o = V(x, yd - 0.245, fz - 0.046); B.bar(C.steel, o, add(o, [0, 0.010, -0.026]), 0.008, 0.008, up); B.lathe(C.steel, o, me, [[0.011, 0], [0.010, 0.006], [0, 0.007]], 8); if (!thin) for (const k of [-0.019, 0.019]) B.bar(C.dark, add(o, [k, 0.012, 0]), add(o, [k, -0.012, -0.022]), 0.003, 0.030, [0, 0, 1]); }
    // the second lever, for the slow gears; a knob of red
    { const q = I.seatLayout.seats[0], o = V(-0.055, q.cushionY + 0.08, q.z + 0.27); B.tube(C.steel, o, add(o, [-0.005, 0.105, -0.015]), 0.006, 0.006, 6); B.lathe(C.red, add(o, [-0.005, 0.100, -0.015]), up, [[0.010, 0], [0.019, 0.014], [0.016, 0.028], [0, 0.034]], thin ? 8 : 14); }
    // diamonds: a net of thread over every chair, on the back and the seat
    for (const q of I.seatLayout.seats) { const T = 0.2, w = 0.150, bk = (u, y) => V(q.x + u, q.cushionY + y * Math.cos(T) + 0.066 * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + 0.066 * Math.cos(T)), st = (u, v) => V(q.x + u, q.cushionY + 0.0205, q.z - 0.15 + v), net = (at, h, n) => { const m = thin ? 3 : 5, k = Math.max(2, Math.round(h / (2 * w / m))); for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) { const u0 = lerp(-w, w, i / m), u1 = lerp(-w, w, (i + 1) / m), v0 = h * j / k, v1 = h * (j + 1) / k; B.ribbon(C.thread, at(u0, v0), at(u1, v1), 0.0045, n); B.ribbon(C.thread, at(u1, v0), at(u0, v1), 0.0045, n); } }; net((u, v) => bk(u, 0.06 + v), 0.46, [0, 0.2, 1]); net(st, 0.33, up); for (const s of [1, -1]) B.bar(C.thread, bk(s * 0.166, 0.05), bk(s * 0.166, 0.55), 0.007, 0.005, [0, 0.2, 1]); }
    // between the two behind: a chest of alloy with a lid of hide, a bottle's neck looks out of it
    { const r = I.seatLayout.seats.filter((q) => q.row === 1)[0]; if (r) { const y = r.cushionY + 0.13; block(B, C.brush, -0.115, 0.115, I.floorY + 0.01, y, r.z - 0.18, r.z + 0.22, 0.010, "-y"); block(B, C.hide, -0.108, 0.108, y, y + 0.030, r.z - 0.17, r.z + 0.10, 0.012, "-y"); if (!thin) { const o = V(0, y - 0.02, r.z + 0.165); B.lathe(C.steel, o, up, [[0.040, 0.021], [0.034, 0.024], [0.034, 0]], 16); B.lathe(C.bottle, o, up, [[0.030, 0], [0.030, 0.06], [0.012, 0.09], [0.012, 0.13], [0, 0.131]], 12); } } }
    // a handle on every pillar, screwed on
    for (const q of I.seatLayout.seats) { const s = q.side || Math.sign(q.x), x = s * (I.w / 2 - 0.140), zz = q.row ? q.z + 0.34 : I.zFront - 0.225, y0 = I.beltY + 0.14; B.tube(C.hide, V(x, y0, zz), V(x - s * 0.018, y0 + 0.26, zz - (q.row ? 0 : 0.10)), 0.013, 0.013, thin ? 5 : 8); }
    B.hang(G); return G;
  }

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), rib: K.matte(0x15171a), dark: K.matte(0x0e1012), flare: K.matte(0x0a0b0d), beam: K.matte(0x0d0f11), rope: K.matte(0x6b5a34), gloss: K.lacquer(0x0c0d0f), bright: K.metal(0xc6ccd2), steel: K.metal(0x8b9095), brush: K.metal(0x8f9296), red: K.lacquer(0xa01510), ruby: K.lacquer(0x5e050b), amber: K.lacquer(0xb85a08), white: K.lacquer(0xc9ced2), glass: K.lacquer(0x6d7a84), hide: K.dye(0x4a210c), thread: K.dye(0x7c3a12), bottle: K.dye(0x0c2413) };
    if (thin && !slim) slim = Object.assign({}, set); if (thin && trim) for (const k of ["deep", "rib", "dark", "flare", "beam", "rope"]) slim[k] = trim; return thin ? slim : set;
  }
  CBZ.carHero.massiv = {
    // five blocks of alloy one could stand on, a window milled in each; a ring bolted on that holds the tyre
    wheel: { name: "mono", face: 0.50, lugs: 5, metal: "alloy", twoTone: true, silver: true, drilled: !thin, draw(k) {
      const { acc, rr, yF, yH, s0, s1, t, lathe, pt, COL, CH } = k, face = [COL.face, CH.silver], dark = [COL.pocket, CH.pocket], o = { t: t * 1.6, ridge: 0.003, face: face, side: dark };
      for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28319, at = (r, q, y, w) => [r, a + q, y, w]; A.arm(k, [at(s0, 0, yH + 0.002, rr * 0.30), at(rr * 0.60, 0, lerp(yH, yF, 0.55), rr * 0.34), at(s1, 0, yF, rr * 0.42)], o); if (!thin) A.arm(k, [at(rr * 0.52, 0, lerp(yH, yF, 0.45) + 0.0045, rr * 0.10), at(rr * 0.82, 0, lerp(yH, yF, 0.85) + 0.0042, rr * 0.17)], { t: 0.004, face: dark }); }
      const ring = [COL.lip, CH.alloy]; lathe(acc, thin ? [pt(rr * 1.02, yF - 0.004, ...ring), pt(rr * 0.97, yF + 0.012, ...ring), pt(rr * 0.87, yF + 0.004, ...ring)] : [pt(rr * 1.03, yF - 0.004, ...ring), pt(rr * 1.015, yF + 0.012, ...ring), pt(rr * 0.99, yF + 0.017, ...ring), pt(rr * 0.90, yF + 0.017, ...ring), pt(rr * 0.875, yF + 0.012, ...ring), pt(rr * 0.87, yF - 0.004, ...ring)], thin ? 16 : 40); if (thin) return;
      for (let i = 0; i < 15; i++) { const q = i / 15 * 6.28319 + 0.2, r = rr * 0.945; lathe(acc, [pt(0.0075, yF + 0.017, ...face), pt(0.0065, yF + 0.022, ...face, true), pt(0, yF + 0.022, ...face)], 6, { cx: Math.cos(q) * r, cz: Math.sin(q) * r, smooth: false }); }
    } },
    pit: (I) => room(I, mats()), voice: "massif", plateY: 0.690, handles: true,
    // cognac, quilted, over black; no wood anywhere
    cabin: { tone: { struct: [0.42, 0.40, 0.39], door: [0.66, 0.32, 0.15], frame: [0.34, 0.33, 0.33], dash: [0.34, 0.33, 0.33], carpet: [0.40, 0.38, 0.36], head: [0.62, 0.60, 0.58], leather: [0.30, 0.28, 0.27], trim: [1.6, 1.6, 1.65] }, seat: [1.36, 0.64, 0.30], insert: [1.18, 0.54, 0.24], seam: [1.5, 0.72, 0.26], badge: { tone: [1.7, 1.7, 1.75], sides: 20 }, radio: true },
    spec: function (S, b) { S.sculpt = sculpt; S.openNose = S.sillPaint = true; S.archTrim = false; S.hoodXk = 0.88; S.hoodLip = 0.07; S.crisp = false; S.soft = true; S.trackHalf = 1.000 - b.WW / 2; S.lidCut = { y: 0.752, x: 0.735 }; S.valance = 0; },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); for (const s of [1, -1]) wall(B, S, sec, M, C, s); tail(B, S, sec, M, C); rack(B, S, sec, M, C); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
