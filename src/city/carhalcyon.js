/* ============================================================
   city/carhalcyon.js — THE ALBION HALCYON: the one that was built.

   A fish's body, and over each wheel a drop of water that ran back in the wind. The
   rear wheels are gone under theirs altogether; a plate with two screws lets a mechanic
   at them. The metal it was drawn in could not be welded, so its halves stand up against
   each other along the spine and along every wing, and are riveted: one seam from the
   grille over the roof to the point of the tail, and through both windscreens.

   Eight cylinders in a row as long as a man lies, and a blower beside them that one hears
   before one hears the car. Inside: cream hide, a dash of steel turned by hand, a rim of
   ivory as thin as a finger. The doors open against the wind.
   Metres, the car's frame: +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench, A = CBZ && CBZ.carAtelier; if (!K || !A || !THREE || !CBZ.carBody) return;
  const { P, lerp, clamp, ease, V, sub, add, cross, dot, unit, mixV, Bench, phone } = K, flow = CBZ.carBody.mono;
  // tail -2.65, rear axle -1.64, door -0.80 .. 0.52, front axle 1.70, nose 2.65
  const wide = flow([[-2.65, 0.036], [-2.45, 0.140], [-2.10, 0.335], [-1.64, 0.560], [-1.20, 0.725], [-0.80, 0.800], [-0.20, 0.815], [0.30, 0.795], [0.52, 0.762], [0.80, 0.645], [1.20, 0.490], [1.70, 0.405], [2.10, 0.340], [2.35, 0.272], [2.52, 0.192], [2.61, 0.122], [2.65, 0.078]]);
  const crown = flow([[-2.65, 0.02], [-2.45, 0.10], [-2.15, 0.16], [0.50, 0.110], [1.20, 0.120], [1.70, 0.110], [2.10, 0.095], [2.35, 0.075], [2.52, 0.045], [2.65, 0.012]]);
  const roofW = flow([[-2.15, 0.200], [-1.70, 0.300], [-1.20, 0.430], [-0.75, 0.510], [-0.30, 0.540], [0.10, 0.520]]);
  const roofY = flow([[-2.15, 1.00], [-1.70, 1.17], [-1.20, 1.300], [-0.75, 1.358], [-0.30, 1.375], [0.10, 1.325]]);
  const sweep = () => 0, HALF = Math.PI / 2;
  function sculpt(z, p, q) {
    const w = wide(z), yb = q.yb, ye = q.ye, g = q.g, h = ye - yb, c = crown(z), g0 = w * 0.90, set = (i, x, y) => { p[i][0] = x; p[i][1] = y; };
    // the hull knows nothing of wheels: they stand beside it, under their own metal
    set(P.C0, 0, yb); set(P.A, w * 0.62, yb); set(P.Wi, w * 0.64, yb); set(P.Lip, w * 0.84, yb + 0.004); set(P.R, w * 0.935, yb + h * 0.09 + 0.012); set(P.F, w, yb + h * 0.42); set(P.M, w * 0.998, yb + h * 0.70); set(P.S, w * 0.962, ye - h * 0.085 - 0.004); set(P.G0, g0, ye);
    const top = (x) => ye + c * (1 - Math.pow(Math.min(1, x / g0), 2.1)), xr = Math.min(roofW(z), g0 * 0.80), yr = roofY(z), R = [[g0 - 0.010, ye + 0.030], [xr, yr - 0.092], [xr * 0.84, yr - 0.038], [xr * 0.46, yr - 0.009], [0, yr]], H = [0.93, 0.78, 0.55, 0.29, 0];
    // behind the small panes there is no belt and no rail any more: the back is one curve, its points where it bends
    const b = ease((-1.12 - z) / 0.34), tall = lerp(c, yr - ye, g); if (z < -1.03) { R[0][0] = g0 - 0.0004; R[0][1] = ye + 0.0012; }
    for (let i = 0; i < 5; i++) { const x = g0 * H[i], a = [0.10, 0.36, 0.66, 1.06, HALF][i], e = z < -1.03 && i === 0 ? 1 : g; set(P.G0b + i, lerp(lerp(x, R[i][0], e), i ? g0 * Math.pow(Math.cos(a), 0.86) * (i < 4 ? 1 : 0) : g0 - 0.0004, b), lerp(lerp(top(x), R[i][1], e), i ? ye + tall * Math.pow(Math.sin(a), 0.94) : ye + 0.0012, b)); }
    // the windscreen is two flat panes that meet in a straight post: its middle rises in one line, the glass beside it lies on the chord
    if (z < SCREEN.z1 && z > SCREEN.z0) { const u = (SCREEN.z1 - z) / (SCREEN.z1 - SCREEN.z0), k = 0.85 * Math.min(1, u / 0.07, (1 - u) / 0.16), a = p[P.G1], yc = lerp(SCREEN.y1, SCREEN.y0, u); set(P.RC, 0, yc); for (const i of [P.R1, P.R2]) set(i, p[i][0], lerp(p[i][1], lerp(yc, a[1], p[i][0] / a[0]), k)); }
  }
  const SCREEN = { z1: 0.50, z0: 0.04, y1: 1.012, y0: 1.334 };

  /* ---- A WING: a drop lying along z from its nose to its tail. at(z, v): v runs from the inside's lower
     edge over the crest to the outside's. e: how far it has grown out of its tip there. */
  const FRONT = { a: 2.50, b: 0.46, tip: [0.695, 0.470], end: [0.700, 0.360], n0: 0.42, n1: 0.55, x: flow([[0.46, 0.690], [1.00, 0.715], [1.70, 0.742], [2.20, 0.730], [2.50, 0.705]]), w: flow([[0.46, 0.060], [0.75, 0.140], [1.10, 0.212], [1.70, 0.250], [2.15, 0.232], [2.50, 0.200]]), c: flow([[0.46, 0.400], [0.75, 0.560], [1.05, 0.715], [1.40, 0.838], [1.75, 0.888], [2.05, 0.858], [2.30, 0.760], [2.50, 0.640]]), l: flow([[0.46, 0.240], [1.00, 0.205], [2.00, 0.205], [2.30, 0.250], [2.50, 0.310]]) };
  const REAR = { a: -0.72, b: -2.78, tip: [0.690, 0.460], end: [0.600, 0.412], n0: 0.46, n1: 0.62, x: flow([[-2.78, 0.600], [-2.40, 0.650], [-1.64, 0.728], [-1.10, 0.735], [-0.72, 0.700]]), w: flow([[-2.78, 0.030], [-2.45, 0.128], [-2.05, 0.208], [-1.64, 0.252], [-1.15, 0.242], [-0.72, 0.200]]), c: flow([[-2.78, 0.440], [-2.50, 0.610], [-2.15, 0.780], [-1.80, 0.885], [-1.50, 0.912], [-1.15, 0.870], [-0.72, 0.700]]), l: flow([[-2.78, 0.380], [-2.45, 0.265], [-2.00, 0.185], [-1.40, 0.165], [-0.72, 0.190]]) };
  function drop(D, s) {
    const at = (z, v) => {
      z = clamp(z, D.b, D.a); const u = (D.a - z) / D.n0, t = (z - D.b) / D.n1, e = (u < 1 ? Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u))) : 1) * (t < 1 ? Math.pow(clamp(t, 0, 1), 0.62) * (1.28 - 0.28 * t) * Math.min(1, 1) : 1), c = u < 1 ? D.tip : D.end, w = D.w(z), yc = D.c(z), yl = D.l(z), ym = lerp(yl, yc, 0.54); let x, y;
      if (v > 0.24 && v < 0.76) { const a = Math.PI * (1 - (v - 0.24) / 0.52), k = Math.cos(a); x = D.x(z) + Math.sign(k) * Math.pow(Math.abs(k), 0.92) * w; y = ym + (yc - ym) * Math.pow(Math.max(0, Math.sin(a)), 0.92); }
      else { const o = v >= 0.5 ? 1 : -1, k = o > 0 ? (v - 0.76) / 0.24 : (0.24 - v) / 0.24; x = D.x(z) + o * w * (1 - 0.16 * k * k); y = lerp(ym, yl, k); }
      return V(s * lerp(c[0], x, Math.min(1, e)), lerp(c[1], y, Math.min(1, e)), z);
    };
    const mid = (z) => { const q = at(z, 0), r = at(z, 1), c = at(z, 0.5); return V((q[0] + r[0]) / 2, lerp(c[1], (q[1] + r[1]) / 2, 0.55), z); };
    const out = (z, v) => { const e = 0.004, z0 = clamp(z, D.b + 0.006, D.a - 0.004), a = at(z0 - e, v), b = at(z0 + e, v), v0 = clamp(v, 0.01, 0.99), c = at(z0, v0 - 0.01), d = at(z0, v0 + 0.01), n = unit(cross(sub(b, a), sub(d, c))); return dot(n, sub(at(z0, v), add(mid(z0), [0, 0, z > D.a - 0.05 ? -0.05 : 0]))) < 0 ? [-n[0], -n[1], -n[2]] : n; };
    return { at: at, out: out, mid: mid };
  }
  const ARC = 0.408, WY = 0.370;
  // on the outside: the v whose place is y high there
  const low = (W, z, y) => { let a = 0.5, b = 1; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (W.at(z, m)[1] > y) a = m; else b = m; } return (a + b) / 2; };
  function skinOf(B, mat, W, Z, n, vend, v0, v1) {
    if (!mat) return; const R = Z.map((q) => { const z = q[0], e = vend(q), r = []; for (let j = 0; j <= n; j++) { const k = lerp(v0 || 0, v1 == null ? 1 : v1, j / n), v = k < 0.5 ? k : 0.5 + (k - 0.5) * (e - 0.5) * 2; r.push([W.at(z, v), W.out(z, v)]); } return r; });
    const ok = (a, b, c) => { const e = cross(sub(b, a), sub(c, a)); return dot(e, e) > 1e-14; };
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) { const a = R[i][j], b = R[i + 1][j], c = R[i + 1][j + 1], d = R[i][j + 1], o = add(add(a[1], b[1]), add(c[1], d[1])); if (ok(a[0], b[0], c[0])) B.tri(mat, a[0], b[0], c[0], o, a[1], b[1], c[1]); if (ok(a[0], c[0], d[0])) B.tri(mat, a[0], c[0], d[0], o, a[1], c[1], d[1]); }
  }
  // two sheets standing against each other: a low wall along a line, a rivet every so often through it. up: which way it stands
  function seam(B, mat, C, L, up, h, w, step) {
    const n = L.length, U = (i) => (typeof up === "function" ? up(i) : up), S = (i) => { const d = unit(sub(L[Math.min(n - 1, i + 1)], L[Math.max(0, i - 1)])); return unit(cross(d, U(i))); }, H = (i) => h * Math.min(1, 0.25 + Math.min(i, n - 1 - i) * 0.5), R = L.map((q, i) => { const u = U(i), s = S(i), k = H(i); return [add(add(q, u, -0.008), s, w), add(add(q, u, k - 0.004), s, w * 0.72), add(q, u, k), add(add(q, u, k - 0.004), s, -w * 0.72), add(add(q, u, -0.008), s, -w)]; });
    for (const [a, b, k] of [[0, 1, 1], [1, 3, 0], [3, 4, -1]]) for (let i = 0; i + 1 < n; i++) for (let j = a; j < b; j++) B.quad(mat, R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1], k ? add([0, 0, 0], S(i), k) : U(i));
    if (phone || !step) return; let run = step / 2; for (let i = 0; i + 1 < n; i++) { const a = L[i], b = L[i + 1], l = Math.hypot(...sub(b, a)); while (run < l) { const t = run / l, c = mixV(a, b, t), u = U(i), s = S(i), k = lerp(H(i), H(i + 1), t); if (k > h * 0.7) for (const e of [1, -1]) { const o = add(add(c, u, k * 0.46), s, e * w * 0.86), r = 0.0052, d = unit(sub(b, a)); for (let j = 0; j < 4; j++) { const p = (m) => add(add(o, d, Math.cos(m * 1.5708) * r), u, Math.sin(m * 1.5708) * r); B.tri(C.bright, add(o, s, e * 0.0042), p(j), p(j + 1), add([0, 0, 0], s, e)); } } run += step; } run -= l; }
  }

  function wings(B, S, sec, M, C) {
    const n = phone ? 7 : 16, cosy = (a, b, m, one) => { const L = []; for (let i = 0; i <= m; i++) { const t = i / m; L.push(lerp(a, b, one ? 1 - Math.cos(t * Math.PI / 2) : t)); } return L; };
    for (const s of [1, -1]) {
      // in front: grown out of the air, cut open for the wheel, gone before the door
      { const W = drop(FRONT, s), zF = S.axles[0], Z = cosy(FRONT.a, FRONT.a - 0.34, phone ? 4 : 7, true).map((z) => [z, 0]), arc = phone ? 8 : 14, edge = []; Z.push([zF + ARC, 0]);
        for (let i = 0; i <= arc; i++) { const a = Math.PI * i / arc; Z.push([zF + ARC * Math.cos(a), WY + ARC * Math.sin(a) + 0.0001]); } Z.push([zF - ARC, 0]); for (const z of cosy(zF - ARC, FRONT.b, phone ? 5 : 9).slice(1)) Z.push([z, 0]);
        const end = (q) => (q[1] ? Math.min(1, low(W, q[0], q[1])) : 1); skinOf(B, M.paint, W, Z, n, end); for (const q of Z) if (q[1]) edge.push(W.at(q[0], end(q)));
        under(B, M.paint, W, cosy(FRONT.a, zF + ARC, phone ? 4 : 8, true)); under(B, M.paint, W, cosy(zF - ARC, FRONT.b, phone ? 3 : 6));
        // the edge is rolled over a wire
        const lo = (z) => W.at(z, 1); A.rod(B, C.bright, [lo(zF + ARC)].concat(edge, [lo(zF - ARC)]), 0.011, { raw: true, k: phone ? 3 : 6 });
        // black inside
        const L = [zF + 0.47, zF + 0.30, zF, zF - 0.30, zF - 0.50].map((z) => { const r = []; for (let j = 0; j <= 7; j++) r.push(add(W.at(z, 0.02 + j / 7 * 0.74), W.out(z, 0.02 + j / 7 * 0.74), -0.014)); return r; }); B.skin(C.dark, L, (q) => sub(V(s * 0.74, 0.40, zF), q)); for (const e of [0, 4]) { const z = L[e][0][2], o = add(W.at(z, 0.97), W.out(z, 0.97), -0.020); B.poly(C.dark, L[e].map((q) => [q[0], q[1]]).concat([[o[0], o[1]]]), null, (q) => V(q[0], q[1], z), [0, 0, e ? 1 : -1]); }
        seam(B, M.paint, C, cosy(FRONT.a - 0.05, FRONT.b + 0.14, phone ? 7 : 20).map((z) => W.at(z, 0.5)), [0, 1, 0], 0.024, 0.0070, 0.090); lines(B, C, W, s, [[0.860, 1.20, 0.60], [0.905, 1.20, 0.70], [0.950, 1.20, 0.80]]); web(B, S, sec, M, W, s, [[2.300, 0.300], [2.312, 0.375], [2.285, 0.432], [2.20, 0.485], [2.00, 0.560], [1.70, 0.615], [1.40, 0.610], [1.10, 0.560], [0.85, 0.490], [0.66, 0.420]], 0.25); eye(B, S, sec, M, C, s, W); }
      // behind: whole
      { const W = drop(REAR, s), z1 = REAR.a, Z = cosy(z1, z1 - 0.40, phone ? 4 : 7, true).concat(cosy(z1 - 0.40, REAR.b + 0.16, phone ? 8 : 13).slice(1)).map((z) => [z, 0]); skinOf(B, M.paint, W, Z, n, () => 1);
        under(B, M.paint, W, cosy(z1, S.axles[1] + 0.43, phone ? 3 : 6, true)); under(B, M.paint, W, cosy(S.axles[1] - 0.43, REAR.b + 0.16, phone ? 3 : 6));
        // its last hand's breadth is glass, red, in a ring
        const back = [0, 0, -1]; { const z0 = REAR.b + 0.160, m = phone ? 9 : 18, Q = []; for (let j = 0; j < m; j++) Q.push(W.at(z0, j / (m - 1))); const o = Q.reduce((a, q) => add(a, q, 1 / m), [0, 0, 0]), dome = (a) => Q.map((q) => { const e = mixV(o, q, Math.pow(Math.cos(a), 0.72)); return V(e[0], e[1], z0 - 0.078 * Math.sin(a)); }), to = V(o[0], o[1], z0 + 0.05);
          A.grid(B, C.ruby, (phone ? [0, 0.55, 1.02] : [0, 0.25, 0.50, 0.76, 1.02]).map(dome), true, () => to); const e = dome(1.02), t = V(o[0], o[1], z0 - 0.070), r = Math.max(...e.map((q) => Math.hypot(q[0] - o[0], q[1] - o[1]))) * 0.92;
          B.lathe(C.bright, t, back, [[r * 1.10, -0.012], [r * 1.12, 0.003], [r * 0.96, 0.007]], m); B.lathe(M.tail, t, back, [[r * 0.96, 0.004], [r * 0.80, 0.013], [r * 0.45, 0.021], [0, 0.024]], m);
          A.rod(B, C.bright, Q.map((q) => add(q, [0, 0, 0.002])), 0.013, { raw: true, closed: true, k: phone ? 4 : 6 }); }
        // the plate over the wheel: an arch of a gap, a screw at each shoulder, a disc where the axle is
        const zR = S.axles[1], on = (z, y, h) => { const v = low(W, z, y); return add(W.at(z, v), W.out(z, v), h || 0); }, arch = [], m = phone ? 8 : 20; for (let i = 0; i <= m; i++) { const a = Math.PI * i / m, c = Math.cos(a), e = Math.sin(a); arch.push(on(zR + 0.485 * Math.sign(c) * Math.pow(Math.abs(c), 0.9), 0.205 + 0.505 * Math.pow(e, 0.9), 0.0012)); } const nn = [s, 0.12, 0]; for (let i = 0; i < m; i++) B.ribbon(C.deep, arch[i], arch[i + 1], 0.0055, nn);
        for (const k of phone ? [0.5] : [0.18, 0.5, 0.82]) { const q = add(arch[Math.round(m * k)], [0, -0.040, 0]), v = low(W, q[2], q[1]), o = W.at(q[2], v), d = W.out(q[2], v); B.lathe(C.bright, o, d, [[0.017, -0.002], [0.016, 0.005], [0.006, 0.007], [0, 0.007]], phone ? 6 : 12); if (!phone) B.bar(C.deep, add(add(o, d, 0.0072), [0, 0.011, 0]), add(add(o, d, 0.0072), [0, -0.011, 0]), 0.0030, 0.001, d); }
        { const v = low(W, zR, 0.395), o = W.at(zR, v), d = W.out(zR, v); B.lathe(C.bright, o, d, [[0.088, -0.012], [0.086, 0.004], [0.076, 0.010], [0.060, 0.007], [0.052, 0.012]], phone ? 12 : 22); B.lathe(C.enamel, o, d, [[0.052, 0.012], [0.034, 0.018], [0.030, 0.019]], phone ? 12 : 22); B.lathe(C.bright, o, d, [[0.030, 0.019], [0.026, 0.026], [0, 0.029]], phone ? 8 : 18); }
        seam(B, M.paint, C, cosy(z1 - 0.10, REAR.b + 0.22, phone ? 7 : 20).map((z) => W.at(z, 0.5)), [0, 1, 0], 0.024, 0.0070, 0.090); lines(B, C, W, s, [[0.800, -2.16, -2.56], [0.845, -2.16, -2.50], [0.890, -2.16, -2.44]]); web(B, S, sec, M, W, s, [[-0.98, 0.600], [-1.20, 0.660], [-1.50, 0.650], [-1.80, 0.600], [-2.10, 0.530], [-2.35, 0.450], [-2.50, 0.395], [-2.545, 0.350], [-2.52, 0.285], [-2.46, 0.250]], 0.27); }
    }
  }
  // a drop is closed below as well, where no wheel stands in it
  function under(B, mat, W, Z) { const m = phone ? 2 : 4; A.grid(B, mat, Z.map((z) => { const a = W.at(z, 1), b = W.at(z, 0), r = []; for (let j = 0; j <= m; j++) { const k = j / m; r.push(add(mixV(a, b, k), [0, -0.30 * Math.abs(a[0] - b[0]) * k * (1 - k), 0])); } return r; }), false, (i, j, q) => [q[0], q[1] + 0.3, q[2]]); }
  // three threads of steel, one shorter than the other: the only word on it about speed
  function lines(B, C, W, s, L) { for (const [v, a, b] of L) { const pts = [], m = phone ? 3 : 8; for (let i = 0; i <= m; i++) { const z = lerp(a, b, i / m); pts.push(add(W.at(z, v), W.out(z, v), 0.001)); } A.rod(B, C.bright, pts, (t) => [0.011 * (1 - 0.6 * t), 0.008], { raw: true, half: true, k: 4, up: [s, 0.05, 0] }); } }
  // the valley between hull and wing: one sheet, hollow, its edge turned down in the air. path: [z, how high its floor is]
  function web(B, S, sec, M, W, s, path, vi) {
    const m = phone ? 3 : 7, L = phone ? path.filter((q, i) => i % 2 === 0 || i === path.length - 1) : A.line(path, path.length * 2 - 2, false), R = L.map(([z, y]) => { const p = sec(z).pts, t = A.tOf(sec, z, y + 0.045), i = Math.min(P.RC - 1, Math.floor(t)), x0 = lerp(p[i][0], p[i + 1][0], t - i) - 0.012; let v = vi; { let a = 0.02, b = 0.5; for (let k = 0; k < 16; k++) { v = (a + b) / 2; if (W.at(z, v)[1] < y + 0.050) a = v; else b = v; } } const q = W.at(z, v), r = []; for (let j = 0; j <= m; j++) { const k = j / m; r.push(V(s * lerp(x0, Math.abs(q[0]) + 0.010, k), y + 0.050 * Math.pow(Math.abs(k * 2 - 1), 2.2), z)); } return r; });
    const mid = L.length - 1; A.grid(B, M.paint, R, false, (i, j, q) => { const b = i / mid; void b; return [q[0], q[1] - 0.30, lerp(1.4, -1.5, L[0][0] > 0 ? 0 : 1)]; });
  }
  /* A LAMP stands in the valley, half in the hull's cheek: a drop as well, its front a bowl of silver under a dome of
     glass, a comb of steel wires over it */
  function eye(B, S, sec, M, C, s) {
    const z = 2.255, o = V(s * 0.452, 0.605, z), look = [0, 0.02, 1], n = phone ? 10 : 18, r = 0.104, body = [[r * 0.98, 0.0], [r, -0.03], [r * 0.985, -0.10], [r * 0.90, -0.22], [r * 0.72, -0.38], [r * 0.46, -0.54], [r * 0.20, -0.66], [0.002, -0.72]], d = unit(look);
    B.lathe(M.paint, o, d, phone ? body.filter((q, i) => i % 2 === 0 || i === 7) : body, n); B.lathe(C.bright, o, d, [[r * 0.98, -0.004], [r * 1.045, 0.002], [r * 1.055, 0.016], [r * 1.02, 0.028], [r * 0.93, 0.030]], n); B.lathe(C.silver, o, d, [[r * 0.94, 0.024], [r * 0.78, -0.016], [r * 0.46, -0.046], [0.018, -0.056]], n, true); B.disc(M.front, add(o, d, -0.012), d, 0.030, phone ? 8 : 16, 0.016); if (C.lens) B.lathe(C.lens, o, d, [[r * 0.94, 0.026], [r * 0.80, 0.046], [r * 0.48, 0.062], [0, 0.068]], n);
    if (!phone) for (let i = -3; i <= 3; i++) { const x = i * 0.026, h = Math.sqrt(Math.max(0, 0.090 * 0.090 - x * x)); B.bar(C.bright, add(o, [x, -h, 0.004]), add(o, [x, h, 0.004]), 0.0028, 0.004, [0, 0, 1]); } A.rod(B, C.bright, [add(o, [0, r * 1.02, 0.01]), add(o, [0, r * 1.09, -0.06]), add(o, [0, r * 1.02, -0.20])], (t) => [0.012 * (1 - 0.7 * t), 0.012], { n: 6, k: 6 });
    // the stalk it stands on
    A.rod(B, C.bright, [add(o, [s * 0.02, -r * 0.8, -0.08]), V(s * 0.47, 0.44, 2.18)], [0.020, 0.060], { n: 2, k: 8, up: [1, 0, 0] });
  }

  /* ---- THE NOSE: water over a stone. The bars of the grille follow the hood down to the point. */
  const GRILLE = { b0: 10, b1: 12, z0: 2.115, z1: 2.598 };
  const flip3 = (L) => L.slice().reverse().map((q) => V(-q[0], q[1], q[2]));
  function nose(B, S, sec, M, C) {
    const G = GRILLE, zs = phone ? [G.z0, 2.30, 2.46, G.z1] : [G.z0, 2.20, 2.28, 2.36, 2.43, 2.49, 2.545, G.z1]; for (const s of [1, -1]) {
      const K_ = A.skinAt(S, sec, s), dn = (z, t) => { const q = K_.at(z, t), n = K_.out(z, t); return add(q, n, -0.018 - 0.030 * ease((2.60 - z) / 0.12)); }; B.skin(C.deep, zs.map((z) => [10, 10.75, 11.5, 12.25, 13].map((t) => dn(z, t))), () => [0, 1, 0.8]); for (let i = 0; i + 1 < zs.length; i++) B.quad(C.dark, K_.at(zs[i], 10), K_.at(zs[i + 1], 10), dn(zs[i + 1], 10), dn(zs[i], 10), [-s, 0, 0]); for (let t = 10; t < 13; t++) for (const e of [G.z0, G.z1]) B.quad(C.dark, K_.at(e, t), K_.at(e, t + 1), dn(e, t + 1), dn(e, t), [0, 0, e > G.z0 ? -1 : 1]);
      const n = phone ? 4 : 8; for (let i = 0; i < n; i++) { const t = lerp(10.22, 12.80, (i + 0.3) / n); A.rail(B, C.bright, S, sec, s, zs.map((z) => [z, t]), [0.0075, 0.012], { n: phone ? 8 : 12, k: 4, lift: -0.008, square: 2 }); }
      const F = [[G.z1 + 0.006, 13], [G.z1 + 0.006, 11.6], [G.z1 + 0.004, 10.2]].concat(zs.slice(0, -1).reverse().map((z) => [z, 10]), [[G.z0 - 0.006, 10.6], [G.z0 - 0.012, 11.4], [G.z0 - 0.018, 12.2], [G.z0 - 0.020, 13]]); A.rail(B, C.bright, S, sec, s, F, [0.024, 0.014], { n: 34, k: 5, lift: -0.002 });
    }
    // the middle bar, and the bird that dives off it
    { const L = zs.slice().reverse().map((z) => add(V(0, sec(z).pts[P.RC][1], z), [0, 0.002, 0])); A.rod(B, C.bright, L, [0.020, 0.022], { n: 14, k: 6, half: true, up: [0, 1, 0.5] }); }
    { const y = sec(2.10).pts[P.RC][1], o = V(0, y + 0.020, 2.105); A.rod(B, C.bright, [add(o, [0, -0.020, 0]), add(o, [0, 0.010, 0.004])], 0.014, { n: 1, k: 8 }); A.rod(B, C.bright, [add(o, [0, 0.034, -0.085]), add(o, [0, 0.036, -0.045]), add(o, [0, 0.030, 0.005]), add(o, [0, 0.022, 0.045]), add(o, [0, 0.013, 0.072]), add(o, [0, 0.003, 0.118])], (t) => { const w = [0.012, 0.020, 0.032, 0.024, 0.021, 0.002], i = Math.min(4, Math.floor(t * 5)), k = t * 5 - i; return [lerp(w[i], w[i + 1], k), lerp(w[i], w[i + 1], k) * 0.92]; }, { n: 14, k: 8 }); for (const s of [1, -1]) A.foil(B, C.bright, C.bright, [[0.006, 0.040, 0.030, 0.052, 0.012], [0.035, 0.062, 0.006, 0.050, 0.009], [0.060, 0.076, -0.040, 0.036, 0.006], [0.072, 0.080, -0.090, 0.010, 0.002]].map(([x, h, z, c, t]) => ({ o: add(o, [s * x, h, z]), c: c, t: t, a: 0.12 })), 4); }
    // the point under the grille: a dome
    { const p = sec(2.65).pts, R = [P.RC, P.G1, P.G0, P.S, P.M, P.F, P.R, P.Lip].map((i) => p[i]), rim = R.map((q) => V(q[0], q[1], 2.65)).concat(R.slice(1).reverse().map((q) => V(-q[0], q[1], 2.65))), c = V(0, (p[P.RC][1] + p[P.C0][1]) / 2, 2.65), D = [[1, 0], [0.92, 0.014], [0.70, 0.030], [0.38, 0.041], [0.02, 0.045]].map(([k, d]) => rim.map((q) => add(mixV(c, q, k), [0, 0, d]))); A.grid(B, M.paint, D, true, () => add(c, [0, 0, -0.05])); }
    // bumpers: two blades a side, one over the other, thin as a violin's side
    for (const [y, k] of [[0.312, 1], [0.268, 0.94]]) { const h = [[0.34, 2.728], [0.58, 2.706], [0.78, 2.630], [0.910, 2.500], [0.960, 2.390]].map(([x, z]) => V(x * k, y, z)); A.rod(B, C.bright, flip3(h).concat([V(0, y, 2.734)], h), (t) => [0.012, 0.034 * (1 - 0.55 * Math.pow(Math.abs(t * 2 - 1), 3))], { n: 34, k: 6, up: [0, 1, 0], square: 3 }); }
    for (const s of [1, -1]) { A.rod(B, C.bright, [V(s * 0.360, 0.242, 2.734), V(s * 0.360, 0.290, 2.744), V(s * 0.360, 0.368, 2.738)], (t) => [0.024 * (1 - 0.35 * t), 0.022], { n: 6, k: 8, up: [0, 0, 1] }); A.rod(B, C.steel, [V(s * 0.360, 0.292, 2.720), V(s * 0.340, 0.310, 2.42), V(s * 0.300, 0.300, 2.20)], 0.024, { n: 4, k: 6 }); }
  }
  /* ---- THE HULL: slits in the hood's side, three threads under them, the wall along the spine. */
  function hull(B, S, sec, M, C) {
    const n = phone ? 8 : 24, zb = S.backGlassR; for (const s of [1, -1]) {
      const K_ = A.skinAt(S, sec, s), at = (z, y, h) => { const t = A.tOf(sec, z, y); return add(K_.at(z, t), K_.out(z, t), h || 0); };
      for (let i = 0; i < n; i++) { const z = lerp(1.92, 0.80, i / (n - 1)), ye = sec(z).pts[P.G0][1], y1 = ye - 0.085, y0 = ye - 0.205, w = phone ? 0.045 : 0.017; B.quad(C.deep, at(z, y0, 0.0015), at(z + w, y0, 0.0015), at(z + w, y1, 0.0015), at(z, y1, 0.0015), [s, 0.2, 0]); if (phone) continue; const a = at(z + w * 0.9, y0, 0.002), b = at(z + w * 0.9, y1, 0.002), c = at(z - 0.004, y1 - 0.004, 0.013), d = at(z - 0.004, y0 + 0.004, 0.013); B.quad(M.paint, a, b, c, d, [s, 0, 0.6]); B.tri(M.paint, b, c, at(z - 0.004, y1, 0.0), [0, 1, 0]); B.tri(M.paint, a, d, at(z - 0.004, y0, 0.0), [0, -1, 0]); }
      A.rail(B, C.bright, S, sec, s, [1.98, 1.6, 1.2, 0.90, 0.72].map((z) => [z, null, sec(z).pts[P.G0][1] - 0.052]), [0.011, 0.008], { n: 16, k: 4 });
      // chrome under the glass, along the door and out behind it
      A.rail(B, C.bright, S, sec, s, [[-1.10, P.G0 + 0.05], [-0.86, P.G0 + 0.05]], [0.012, 0.008], { n: 3, k: 4 });
      // a mirror on the scuttle: a drop, again
      { const o = at(0.60, 0.965, 0.0), m = add(o, [s * 0.150, 0.070, 0.01]); A.rod(B, C.bright, [add(o, [-s * 0.01, -0.006, 0]), add(o, [s * 0.09, 0.044, 0.02]), add(m, [0, -0.020, 0.02])], (t) => 0.014 - 0.005 * t, { n: 6, k: 6 }); B.lathe(C.bright, m, [0, 0, 1], phone ? [[0.046, -0.02], [0.050, 0], [0.024, 0.09], [0, 0.12]] : [[0.046, -0.022], [0.052, -0.014], [0.050, 0.012], [0.040, 0.050], [0.022, 0.092], [0, 0.120]], phone ? 8 : 20); B.disc(C.mirror, add(m, [0, 0, -0.019]), [0, 0, -1], 0.046, phone ? 8 : 20); }
      // the sill: a strip one may stand on, three grooves in it
      { const L = [0.40, 0, -0.4, -0.78].map((z) => { const p = sec(z).pts[P.R]; return V(s * (p[0] + 0.014), p[1] - 0.012, z); }); A.rod(B, C.bright, L, [0.050, 0.016], { n: 10, k: 6, up: [s * 0.35, 1, 0], square: 4 }); }
    }
    // the filler on the left shoulder behind the door, under a lid with a catch
    { const z = -1.16, K_ = A.skinAt(S, sec, 1), o = K_.at(z, P.G0 - 0.55), d = K_.out(z, P.G0 - 0.55); B.lathe(C.bright, o, d, [[0.050, -0.004], [0.050, 0.012], [0.042, 0.019], [0.014, 0.024], [0, 0.024]], phone ? 10 : 24); B.bar(C.bright, add(add(o, d, 0.022), [0, 0, 0.062]), add(add(o, d, 0.022), [0, 0, -0.010]), 0.014, 0.008, d); }
    // the spine. Over glass it is a bar of its own, so the two panes meet in it
    for (const [a0, b0, n0] of [[2.085, SCREEN.z1 + 0.045, 14], [SCREEN.z0 - 0.030, -2.640, 26]]) { const m = phone ? Math.ceil(n0 * 0.45) : n0, L = []; for (let i = 0; i <= m; i++) { const z = lerp(a0, b0, i / m); L.push(V(0, sec(z).pts[P.RC][1], z)); } const up = (i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(m, i + 1)]; return unit([0, a[2] - b[2], b[1] - a[1]]); }; seam(B, M.paint, C, L, up, 0.036, 0.0085, 0.080); }
    // the post between the two panes, and the frame they stand in
    A.rod(B, C.bright, [V(0, SCREEN.y1 - 0.004, SCREEN.z1 + 0.008), V(0, SCREEN.y0 - 0.002, SCREEN.z0 - 0.006)], [0.018, 0.030], { raw: true, k: 6, up: [0, 0.6, 0.8] });
    for (const s of [1, -1]) for (const z of [SCREEN.z1 - 0.012, SCREEN.z0 + 0.022]) A.rail(B, C.bright, S, sec, s, [[z, 12.97], [z, 12], [z, 11], [z, 10.05]], [z > 0.3 ? 0.026 : 0.016, 0.012], { n: 9, k: 5 });
    for (const s of [1, -1]) A.rail(B, C.bright, S, sec, s, [[0.500, 12.35], [0.40, 12.2], [0.27, 11.95], [0.14, 11.7]], (t) => [0.010 - 0.004 * t, 0.010], { n: 8, k: 4, lift: 0.005 });
    // the back: hammered in two halves, drawn finer than the rest of the hull
    { const n = phone ? 6 : 14, zz = (phone ? [0, 0.2, 0.42, 0.65, 0.85, 1] : [0, 0.07, 0.15, 0.24, 0.33, 0.42, 0.51, 0.60, 0.69, 0.78, 0.86, 0.93, 1]).map((t) => lerp(zb, -2.65, t)); for (const s of [1, -1]) A.grid(B, M.paint, zz.map((z) => { const p = sec(z).pts, L = [P.G0, P.G1, P.R1, P.R2, P.RC].map((i) => [p[i][0], p[i][1]]), r = []; for (let j = 0; j <= n; j++) { const q = A.through(L, j / n * 4, false); r.push(V(s * Math.max(0, q[0]), q[1], z)); } return r; }), false, (i, j, q) => [0, q[1] - 0.4, q[2] + 0.35]); }
    // the frame of the two rear panes
    for (const s of [1, -1]) A.rail(B, C.bright, S, sec, s, [[-0.76, 12.9], [-0.752, 12], [-0.76, 11.15], [-0.92, 11.05], [zb + 0.05, 11.05], [zb - 0.010, 11.4], [zb - 0.010, 12.2], [zb - 0.004, 12.9]], [0.012, 0.007], { n: 22, k: 4 });
  }
  /* ---- THE TAIL: a point, a number hung on it, six pipes in a row under it. */
  function tail(B, S, sec, M, C) {
    const back = [0, 0, -1], z = -2.65, y = 0.415; { const p = sec(z).pts, R = [P.RC, P.G1, P.G0, P.M, P.R, P.Lip].map((i) => V(p[i][0], p[i][1], z)); const L = R.concat(R.slice(1).reverse().map((q) => V(-q[0], q[1], z))); for (let i = 1; i + 1 < L.length; i++) B.tri(M.paint, L[0], L[i], L[i + 1], back); }
    A.rod(B, C.bright, [V(-0.275, y - 0.078, z - 0.006), V(0.275, y - 0.078, z - 0.006), V(0.285, y, z - 0.006), V(0.275, y + 0.078, z - 0.006), V(-0.275, y + 0.078, z - 0.006), V(-0.285, y, z - 0.006)], [0.012, 0.018], { raw: true, closed: true, k: 6, up: back }); B.lathe(C.bright, V(0, y + 0.096, z + 0.012), [0, -0.25, -1], [[0.030, -0.030], [0.034, 0.012], [0.026, 0.030]], phone ? 8 : 16); B.disc(C.glow, V(0, y + 0.090, z - 0.016), [0, -0.25, -1], 0.025, 10);
    for (const s of [1, -1]) A.rod(B, C.steel, [V(s * 0.20, y - 0.03, z + 0.004), V(s * 0.16, y - 0.05, z + 0.10), V(s * 0.10, y - 0.04, z + 0.24)], [0.030, 0.006], { n: 3, k: 4 });
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.066, o = V(x, 0.262 + 0.004 * Math.abs(i - 2.5), -2.585 + 0.018 * Math.abs(i - 2.5)); B.tube(C.bright, add(o, [-x * 0.25, 0.012, 0.42]), o, 0.021, 0.022, phone ? 6 : 12); B.lathe(C.bright, o, back, [[0.022, -0.01], [0.0265, 0.004], [0.022, 0.006], [0.019, -0.03]], phone ? 6 : 12); B.disc(C.deep, add(o, back, -0.012), back, 0.020, phone ? 6 : 10); }
    for (const s of [1, -1]) for (const [yy, k] of [[0.330, 1], [0.286, 0.92]]) A.rod(B, C.bright, [V(s * 0.335, yy, -2.760), V(s * 0.50 * k, yy, -2.764), V(s * 0.68 * k, yy, -2.724), V(s * 0.80 * k, yy, -2.630), V(s * 0.850 * k, yy, -2.525)], (t) => [0.012, 0.034 * (1 - 0.55 * t * t)], { n: 14, k: 6, up: [0, 1, 0], square: 3 });
    for (const s of [1, -1]) {
      A.rod(B, C.bright, [V(s * 0.440, 0.262, -2.772), V(s * 0.440, 0.306, -2.782), V(s * 0.440, 0.372, -2.776)], (t) => [0.028 * (1 - 0.35 * t), 0.024], { n: 6, k: 8, up: [0, 0, 1] });
      // two arms to each half, thick as a thumb: one out of the hull's tail, one from under the wing; a pad where each takes hold of the blades
      for (const L of [[V(s * 0.430, 0.308, -2.752), V(s * 0.405, 0.312, -2.60), V(s * 0.330, 0.300, -2.36)], [V(s * 0.655, 0.308, -2.715), V(s * 0.665, 0.318, -2.58), V(s * 0.655, 0.340, -2.38)]]) { A.rod(B, C.bright, L, 0.032, { n: 5, k: 8 }); A.rod(B, C.bright, [add(L[0], [0, -0.040, -0.002]), add(L[0], [0, 0.040, -0.002])], [0.044, 0.020], { raw: true, k: 6, square: 4, up: [0, 0, 1] }); }
    }
  }
  // what a door carries: a drop of steel to pull it by, steel under its glass, and inside hide, a strap and three threads
  function leaf(B, S, sec, M, C, d, H) {
    const s = d.side, K_ = A.skinAt(S, sec, s), z0 = d.z0 + 0.010, z1 = d.z1 - 0.010, L = (t) => [z0, lerp(z0, z1, 0.33), lerp(z0, z1, 0.66), z1].map((z) => [z, t]); A.rail(B, C.bright, S, sec, s, L(P.G0 + 0.05), [0.012, 0.008], { n: 10, k: 4 });
    if (H) { const o = V(H.x + s * 0.002, H.y, H.z), n = [s, 0.10, 0]; B.lathe(C.bright, add(o, [0, 0, -0.050]), n, [[0.020, -0.002], [0.017, 0.010], [0.010, 0.022], [0, 0.024]], phone ? 6 : 14); A.rod(B, C.bright, [add(add(o, n, 0.022), [0, 0, -0.058]), add(add(o, n, 0.026), [0, 0, 0.01]), add(add(o, n, 0.020), [0, 0, 0.090])], (t) => [0.020 * (1 - 0.65 * t), 0.012], { n: 7, k: 6, up: n }); }
    if (phone) return; const x = s * (Math.abs(H ? H.x : 0.8) - 0.095), y = sec((z0 + z1) / 2).pts[P.G0][1]; for (let i = 0; i < 3; i++) A.rod(B, C.bright, [V(x, y - 0.250 - i * 0.026, z1 - 0.14), V(x, y - 0.250 - i * 0.026, lerp(z1, z0, 0.60 + i * 0.10))], (t) => [0.008 * (1 - 0.5 * t), 0.006], { n: 3, k: 5, up: [-s, 0, 0] }); A.rod(B, C.piping, [V(x, y - 0.045, z1 - 0.02), V(x, y - 0.045, z0 + 0.02)], 0.008, { n: 2, k: 5 });
    { const o = V(x - s * 0.006, y - 0.125, z1 - 0.34); B.lathe(C.bright, o, [-s, 0, 0], [[0.021, -0.01], [0.021, 0.006], [0.010, 0.012], [0, 0.013]], 14); A.rod(B, C.bright, [add(o, [-s * 0.010, 0, 0]), add(o, [-s * 0.016, 0.030, 0.050])], 0.009, { n: 1, k: 6 }); B.lathe(C.ivory, add(o, [-s * 0.016, 0.030, 0.050]), [-s, 0, 0], [[0.009, 0], [0.011, 0.010], [0, 0.026]], 10); }
  }

  /* ---- THE ROOM. Turned steel from door to door; clocks with cream faces let into it; under it ivory
     knobs in a row. The rib that holds the roof together is left to be seen. */
  // the faces, on one picture: centre and radius of each in it. The first two keep the scale the needles turn by.
  const CELLS = [[128, 128, 124], [384, 128, 124], [85, 341, 82], [256, 341, 82], [427, 341, 82]];
  const dialMat = () => {
    const mat = A.picture("halcyon-dials", 512, null, (c) => {
      const INK = "#1c130d", RED = "#8e1a1c"; c.fillStyle = "#e3d6b2"; c.fillRect(0, 0, 512, 512); c.textAlign = "center"; c.textBaseline = "middle";
      const A0 = Math.PI * 1.25, SWEEP = -Math.PI * 1.5, at = (k, a, q) => [k[0] + Math.cos(a) * k[2] * q, k[1] - Math.sin(a) * k[2] * q];
      const mark = (k, a, q0, q1, w, col) => { c.strokeStyle = col || INK; c.lineWidth = w; c.beginPath(); c.moveTo(...at(k, a, q0)); c.lineTo(...at(k, a, q1)); c.stroke(); };
      const word = (k, t, x, y, px, col) => { c.fillStyle = col || INK; c.font = "600 " + px + "px Georgia, 'Times New Roman', serif"; c.fillText(t, k[0] + x * k[2], k[1] + y * k[2]); };
      const ringed = (k) => { c.strokeStyle = INK; c.lineWidth = 1.5; for (const q of [0.955, 0.915]) { c.beginPath(); c.arc(k[0], k[1], k[2] * q, 0, 6.2832); c.stroke(); } };
      const scale = (k, n, each, text, red) => { ringed(k); for (let i = 0; i <= n; i++) { const t = i / n, a = A0 + SWEEP * t, big = i % each === 0, col = red && t >= red ? RED : INK; mark(k, a, big ? 0.80 : 0.86, 0.95, big ? 4 : 1.6, col); if (big) { const p = at(k, a, 0.66), s = text(t); c.fillStyle = col; c.font = "600 " + Math.round(k[2] * 0.165) + "px Georgia, 'Times New Roman', serif"; c.fillText(s, p[0], p[1]); } } };
      const [V0, R0, H0, F0, B0] = CELLS;
      scale(V0, 32, 4, (t) => String(Math.round(t * 160))); word(V0, "ALBION", 0, -0.30, 17); word(V0, "miles an hour", 0, 0.36, 14);
      scale(R0, 32, 4, (t) => String(Math.round(t * 8)), 0.72); word(R0, "ALBION", 0, -0.30, 17); word(R0, "revolutions", 0, 0.32, 14); word(R0, "in thousands", 0, 0.46, 12);
      ringed(H0); for (let i = 0; i < 60; i++) mark(H0, Math.PI / 2 - i / 60 * 6.2832, i % 5 ? 0.88 : 0.82, 0.95, i % 5 ? 1 : 3); for (const [t, a] of [["XII", 0], ["III", 3], ["VI", 6], ["IX", 9]]) { const p = at(H0, Math.PI / 2 - a / 12 * 6.2832, 0.64); c.fillStyle = INK; c.font = "600 17px Georgia, serif"; c.fillText(t, p[0], p[1]); } mark(H0, 2.42, -0.12, 0.44, 5); mark(H0, 0.52, -0.16, 0.76, 3);
      scale(F0, 8, 4, (t) => (t < 0.1 ? "E" : t > 0.9 ? "F" : "½")); word(F0, "petrol", 0, 0.44, 13); mark(F0, A0 + SWEEP * 0.72, -0.16, 0.72, 3, RED);
      scale(B0, 12, 3, (t) => String(Math.round(t * 12)), 0.76); word(B0, "blower", 0, 0.42, 13); word(B0, "lb", 0, 0.60, 11); mark(B0, A0, -0.16, 0.72, 3, RED);
    }, { roughness: 0.34, metalness: 0, envMapIntensity: 0.35 });
    if (!mat.emissiveMap) { mat.emissiveMap = mat.map; mat.emissive.setHex(0x3a3222); }      // a lamp behind the rim, for the night
    return mat;
  };
  function cockpit(I, C) {
    const B = new Bench(), g = new THREE.Group(), fz = I.dashFaceZ, yd = I.dashTopY, hw = I.w / 2 - 0.060, me = [0, 0, -1], up = [0, 1, 0], D = I.cluster.dials, n = phone ? 14 : 30, xs = phone ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1], z = fz - 0.034, face = (x, y, d) => V(x * hw, y - 0.014 * Math.pow(Math.abs(x), 3), z + (d || 0)), y0 = yd - 0.082;
    B.skin(C.turned, [y0 + 0.060, y0, y0 - 0.060].map((y) => xs.map((x) => face(x, y))), () => me); for (const k of [0.062, -0.062]) A.rod(B, C.bright, xs.map((x) => face(x, y0 + k, -0.002)), 0.008, { raw: true, k: 6 });
    // over it a roll of hide, under it another
    B.skin(C.cream, [[yd + 0.002, 0.120], [yd + 0.010, 0.050], [yd + 0.004, -0.008], [yd - 0.016, -0.016]].map(([y, d]) => xs.map((x) => face(x, y, d))), () => [0, 1, -0.7]); B.skin(C.cream, [[y0 - 0.062, 0.002], [y0 - 0.085, -0.014], [y0 - 0.110, 0.006], [y0 - 0.115, 0.05]].map(([y, d]) => xs.map((x) => face(x, y, d))), () => [0, -0.6, -1]);
    // five clocks, each in a cup of chrome: speed and revs before the wheel, where the needles turn; then the hour, the fuel, the blower's breath
    const F = []; for (const d of D) F.push([V(d.x, d.y, d.z + 0.0035), d.r * 1.35, d.kind === "speed" ? 0 : 1]); [-0.02, -0.135, -0.250].forEach((x, i) => F.push([add(face(x / hw, y0, 0), me, 0.012), 0.044, i + 2]));
    const pos = [], nor = [], uv = [], m = phone ? 12 : 24;
    for (const [o, r, k] of F) {
      const c = CELLS[k], deep = fz - 0.030 - o[2]; B.lathe(C.bright, o, me, [[r * 1.15, -deep], [r * 1.15, 0.004], [r * 1.09, 0.013], [r * 1.005, 0.008], [r * 0.99, -0.002]], n);
      for (let j = 0; j < m; j++) for (const [q, a] of [[0, 0], [1, j], [1, j + 1]]) { const t = a / m * 6.28319, X = Math.cos(t) * q, Y = Math.sin(t) * q; pos.push(o[0] - X * r, o[1] + Y * r, o[2]); nor.push(0, 0, -1); uv.push((c[0] + X * c[2]) / 512, 1 - (c[1] - Y * c[2]) / 512); }
      if (!phone) B.lathe(C.bright, add(o, me, 0.0045), me, [[0.0058, 0], [0.0045, 0.0030], [0, 0.0036]], 10);
    }
    { const q = new THREE.BufferGeometry(); for (const [k, v, w] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2]]) q.setAttribute(k, new THREE.Float32BufferAttribute(v, w)); g.add(new THREE.Mesh(q, dialMat())); }
    // a glove box in the same steel, its edge, its catch
    { const a = face(-0.94, y0 + 0.040, -0.0015), b = face(-0.56, y0 + 0.040, -0.0015), c = face(-0.56, y0 - 0.040, -0.0015), d = face(-0.94, y0 - 0.040, -0.0015); for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) B.ribbon(C.deep, p, q, 0.003, me); B.lathe(C.bright, add(mixV(a, b, 0.5), [0, -0.012, 0]), me, [[0.011, 0], [0.010, 0.012], [0, 0.014]], 12); }
    // knobs, the key among them
    for (let i = 0; i < 7; i++) { const o = face((0.050 - i * 0.052) / hw, y0 - 0.086, -0.010); if (i === 3) { B.lathe(C.bright, o, me, [[0.013, 0], [0.012, 0.010], [0, 0.011]], 12); B.bar(C.bright, add(o, me, 0.010), add(o, me, 0.036), 0.004, 0.022, up); continue; } B.lathe(C.bright, o, me, [[0.008, 0], [0.005, 0.004], [0.005, 0.014]], 8); B.lathe(C.ivory, o, me, [[0.005, 0.013], [0.012, 0.017], [0.0125, 0.026], [0.008, 0.032], [0, 0.033]], phone ? 7 : 14); }
    // the tunnel's plate, a lever as long as an arm, the brake, two ivory balls
    { const q = I.seatLayout.seats[0], cz = q.z + 0.30, y = q.cushionY + 0.055, w = 0.070; B.quad(C.turned, V(-w, y, cz - 0.10), V(w, y, cz - 0.10), V(w, y, cz + 0.12), V(-w, y, cz + 0.12), up); A.rod(B, C.bright, [V(-w, y, cz - 0.10), V(w, y, cz - 0.10), V(w, y, cz + 0.12), V(-w, y, cz + 0.12)], 0.007, { raw: true, closed: true, k: 5 }); for (const [r, h] of [[0.036, 0.012], [0.029, 0.030], [0.021, 0.048]]) B.lathe(C.ink, V(0, y, cz + 0.02), up, [[r, h - 0.014], [r * 0.98, h], [r * 0.70, h + 0.004]], phone ? 8 : 16); const top = V(0.006, y + 0.235, cz - 0.055); A.rod(B, C.bright, [V(0, y + 0.03, cz + 0.02), V(0.002, y + 0.13, cz + 0.006), top], (t) => 0.014 - 0.004 * t, { n: 6, k: 8 }); B.lathe(C.ivory, top, unit([0.02, 0.9, -0.42]), [[0.007, -0.006], [0.019, 0.004], [0.0235, 0.018], [0.019, 0.034], [0.008, 0.042], [0, 0.043]], phone ? 8 : 18); A.rod(B, C.bright, [V(-0.050, y, cz - 0.02), V(-0.052, y + 0.11, cz - 0.10)], 0.010, { n: 2, k: 6 }); B.lathe(C.ivory, V(-0.052, y + 0.11, cz - 0.10), unit([0, 0.8, -0.6]), [[0.006, -0.004], [0.013, 0.008], [0.011, 0.022], [0, 0.028]], phone ? 6 : 14); }
    // the chairs: fat rolls side by side, a cord of claret along their edges
    for (const q of I.seatLayout.seats) { const T = 0.2, a = (y, d, u) => V(q.x + u, q.cushionY + y * Math.cos(T) + d * Math.sin(T), q.z - 0.22 - y * Math.sin(T) + d * Math.cos(T)), nb = [0, Math.sin(T), Math.cos(T)], m = phone ? 3 : 6, w = 0.27 / m; for (let i = 0; i < m; i++) { const u = (i + 0.5) * w - 0.135; A.rod(B, C.cream, [a(0.075, 0.058, u), a(0.25, 0.064, u), a(0.455, 0.056, u)], [w * 0.98, 0.024], { n: 4, half: true, k: 5, up: nb }); A.rod(B, C.cream, [V(q.x + u, q.cushionY + 0.012, q.z - 0.15), V(q.x + u, q.cushionY + 0.018, q.z + 0.05), V(q.x + u, q.cushionY + 0.006, q.z + 0.215)], [w * 0.98, 0.020], { n: 4, half: true, k: 5, up: up }); } for (const s of [1, -1]) A.rod(B, C.piping, [V(q.x + s * 0.142, q.cushionY + 0.010, q.z + 0.215), V(q.x + s * 0.142, q.cushionY + 0.020, q.z - 0.13), a(0.10, 0.062, s * 0.142), a(0.45, 0.058, s * 0.140)], 0.008, { raw: true, k: 5 }); }
    B.hang(g); return A.fix(g);
  }
  // a rim of ivory as thin as a finger on four bundles of wire
  function banjo(W, k) {
    const r = k.r * 1.04, iv = [2.05, 1.86, 1.42], st = [2.2, 2.2, 2.24]; W.ring(r, 0.0105, null, iv); W.ring(r * 0.985, 0.0040, k.mtx(0, 0, -0.010, 0, 0, 0), st);
    for (const a of [0.42, Math.PI - 0.42, Math.PI + 0.62, -0.62]) for (let i = -1; i <= 1; i++) { const u = i * 0.030, c = Math.cos(a), e = Math.sin(a), o = [-e * u, c * u]; W.bar([c * 0.030 + o[0] * 0.5, e * 0.030 + o[1] * 0.5, 0.006], [c * r + o[0], e * r + o[1], 0.002], 0.0040, 0.0040, st); }
    W.put(new THREE.CylinderGeometry(0.044, 0.048, 0.022, 20), st, k.mtx(0, 0, 0.004, Math.PI / 2, 0, 0)); W.put(new THREE.CylinderGeometry(0.034, 0.034, 0.010, 20), iv, k.mtx(0, 0, -0.010, Math.PI / 2, 0, 0)); W.put(new THREE.CylinderGeometry(0.014, 0.014, 0.010, 12), [0.62, 0.10, 0.14], k.mtx(0, 0, -0.015, Math.PI / 2, 0, 0)); W.bar([0.012, -0.030, 0.014], [0.120, -0.052, 0.018], 0.007, 0.007, st);
  }

  /* ---- EIGHT IN A ROW: two trunks of polished metal over the cams, sixteen plugs between them, eight iron
     throats on the one side, on the other the blower and its two carburettors. +z to the nose. */
  const MOTOR = { kind: "long8", draw: function (k, st) {
    const ALU = st > 1 ? 0x575a5e : 0xaeb2b6, CAST = st > 1 ? 0x3a3c3f : 0x8b8f93, IRON = st ? 0x4a3a30 : 0x2c2d30, BR = st > 1 ? 0x4a4030 : 0xb98f48, few = phone, H = 0.50, n = 8, pit = 0.112, z0 = -(n - 1) / 2 * pit;
    k.box("M", CAST, -0.125, 0.125, 0.00, 0.15, -H, H, 0.02); if (!few) for (let i = 0; i < 16; i++) k.box("M", ALU, -0.128, 0.128, -0.010, 0.002, -0.46 + i * 0.060, -0.440 + i * 0.060); k.box("M", CAST, -0.095, 0.095, 0.15, 0.42, -H, H, 0.010); for (const y of [0.20, 0.36]) k.relief("M", ALU, -0.1, 0.1, y, y + 0.010, -H + 0.02, H - 0.02);
    k.box("M", ALU, -0.115, 0.115, 0.42, 0.49, -H, H, 0.008); for (const s of [1, -1]) { k.box("M", 0xc3c7ca, s * 0.072 - 0.042, s * 0.072 + 0.042, 0.49, 0.565, -H - 0.005, H + 0.005, 0.026); if (!few) for (let i = 0; i < 9; i++) k.cyl("M", BR, [s * 0.072, 0.560, -0.46 + i * 0.115], [s * 0.072, 0.574, -0.46 + i * 0.115], 0.010, 0.008, 6, 2); }
    // the front of it: a case for the gears, a pulley, a fan of four blades
    k.box("M", ALU, -0.13, 0.13, 0.10, 0.55, H, H + 0.05, 0.02); k.cyl("M", 0xc3c7ca, [0, 0.13, H + 0.05], [0, 0.13, H + 0.09], 0.062, 0.062, few ? 10 : 14, 3); k.cyl("M", BR, [0, 0.36, H + 0.05], [0, 0.36, H + 0.085], 0.040, 0.034, few ? 8 : 12, 3);
    for (let i = 0; i < n; i++) { const z = z0 + i * pit; k.cyl("D", 0x15161a, [0, 0.490, z], [0, 0.548, z], 0.011, 0.009, 6, 2); if (!few || i % 2 === 0) k.tube("D", 0x6b1c14, [[0, 0.548, z], [0.010, 0.580, z + 0.02], [0, 0.590, z0 + (n - 1) * pit * 0.5 + (z - z0 - (n - 1) * pit * 0.5) * 0.4]], 0.0048, few ? 3 : 5, few ? 1 : 3);
      k.tube("M", IRON, [[-0.115, 0.440, z], [-0.170, 0.435, z], [-0.210, 0.380, z - 0.015], [-0.215, 0.300, z - 0.05]], 0.021, few ? 5 : 9, few ? 2 : 4); if (!few || i % 2 === 0) k.tube("M", ALU, [[0.115, 0.440, z], [0.165, 0.440, z], [0.205, 0.420, z]], 0.020, few ? 5 : 8, few ? 1 : 2); }
    k.tube("M", IRON, [[-0.215, 0.290, 0.36], [-0.218, 0.270, 0.0], [-0.215, 0.235, -0.40], [-0.190, 0.080, -0.56]], 0.036, few ? 6 : 12, few ? 2 : 6);
    // the log the mixture comes in by, with a valve that spits when it backfires; the blower in its fins, a round face with three lobes
    k.cyl("M", ALU, [0.225, 0.420, -0.42], [0.225, 0.420, 0.40], 0.032, 0.032, few ? 8 : 14, 3); k.cyl("M", BR, [0.225, 0.452, -0.12], [0.225, 0.480, -0.12], 0.020, 0.016, 8, 2);
    k.box("M", CAST, 0.115, 0.265, 0.08, 0.30, 0.02, 0.38, 0.035); for (let i = 0; i < (few ? 3 : 13); i++) { const z = 0.035 + i * (few ? 0.160 : 0.0275); k.box("M", ALU, 0.112, 0.275, 0.070, 0.310, z, z + 0.006, 0.030); } k.cyl("M", 0xc3c7ca, [0.19, 0.19, 0.38], [0.19, 0.19, 0.42], 0.092, 0.086, few ? 10 : 22, 3); k.cyl("M", BR, [0.19, 0.19, 0.42], [0.19, 0.19, 0.428], 0.030, 0.028, few ? 7 : 12, 2); k.tube("M", ALU, [[0.19, 0.305, 0.26], [0.205, 0.36, 0.26], [0.225, 0.415, 0.24]], 0.034, few ? 6 : 12, 3);
    for (const z of [-0.10, -0.27]) { k.cyl("M", BR, [0.200, 0.120, z], [0.200, 0.225, z], 0.036, 0.036, few ? 7 : 14, 3); k.cyl("M", ALU, [0.200, 0.225, z], [0.200, 0.245, z], 0.041, 0.041, few ? 7 : 14, 3); k.cyl("M", 0xc3c7ca, [0.232, 0.185, z], [0.300, 0.185, z], 0.030, 0.043, few ? 7 : 14, 0); k.cyl("D", 0x0a0a0b, [0.285, 0.185, z], [0.2945, 0.185, z], 0.038, 0.038, few ? 6 : 12, 2); } k.tube("M", ALU, [[0.200, 0.170, -0.27], [0.196, 0.165, -0.10], [0.190, 0.180, 0.03]], 0.026, few ? 5 : 9, 3); k.tube("M", 0xb87a4c, [[0.200, 0.247, -0.27], [0.215, 0.29, -0.20], [0.200, 0.247, -0.10]], 0.006, 5, 4);
    k.box("M", CAST, -0.10, 0.10, 0.04, 0.30, -H - 0.22, -H, 0.05);
  } };

  /* ---- THE RIM: a dish of spun metal in three steps, sixteen slots for the brake to breathe by, a nut with two ears. */
  const WHEEL = { name: "halcyon", fine: true, face: 0.92, lugs: 0, metal: "steel", drilled: false, barrel: 0x8d9196, hub: 0.24, rise: 0.10, draw: function (k) {
    const { acc, spoke, lathe, pt, rgb, CH, COL, rr, rHub, yH, yF } = k, n = k.phone ? 20 : 32, bright = COL.chrome, dark = rgb(0x0b0c0d), red = rgb(0x4a0f1c);
    lathe(acc, [pt(rr * 1.012, yF - 0.004, bright, CH.silver), pt(rr * 1.0, yF + 0.008, bright, CH.silver), pt(rr * 0.945, yF + 0.008, bright, CH.silver, true), pt(rr * 0.930, yF - 0.002, bright, CH.silver), pt(rr * 0.905, yF - 0.004, red, CH.gloss, true), pt(rr * 0.860, yF + 0.000, red, CH.gloss, true), pt(rr * 0.845, yF + 0.006, bright, CH.silver), pt(rr * 0.66, yF + 0.014, bright, CH.silver, true), pt(rr * 0.645, yF + 0.022, bright, CH.silver), pt(rr * 0.47, yF + 0.028, bright, CH.silver, true), pt(rr * 0.455, yF + 0.036, bright, CH.silver), pt(rr * 0.30, yF + 0.040, bright, CH.silver, true), pt(rHub * 0.8, yF + 0.044, bright, CH.silver)], n);
    const m = k.phone ? 8 : 16; for (let i = 0; i < m; i++) { const a = i / m * 6.28319; spoke(acc, { a0: a, a1: a, r0: rr * 0.690, r1: rr * 0.810, w0: k.phone ? 0.026 : 0.018, w1: k.phone ? 0.030 : 0.022, yf0: yF + 0.0150, yf1: yF + 0.0098, t: 0.004, caps: false, back: false }, dark, CH.pocket); }
    lathe(acc, [pt(rHub * 0.78, yF + 0.043, bright, CH.chrome), pt(rHub * 0.70, yF + 0.062, bright, CH.chrome), pt(rHub * 0.40, yF + 0.070, bright, CH.chrome, true), pt(rHub * 0.36, yF + 0.074, red, CH.gloss), pt(0, yF + 0.077, red, CH.gloss)], k.phone ? 10 : 20); void yH;
    for (let e = 0; e < 2; e++) { const a = e * Math.PI + 0.5; spoke(acc, { a0: a, a1: a, r0: rHub * 0.34, r1: rHub * 1.42, w0: rHub * 0.42, w1: rHub * 0.24, yf0: yF + 0.080, yf1: yF + 0.066, t: 0.014, caps: true }, bright, CH.chrome); }
  } };

  let set = null, slim = null;
  function mats(trim) {
    if (!set) set = { deep: K.matte(0x040506), dark: K.matte(0x0c0d0f), bright: K.metal(0xd6dade), silver: K.lacquer(0xaab2b8), steel: K.metal(0x8f9499), mirror: K.metal(0x9fb0bf), enamel: K.lacquer(0x4a0f1c), turned: A.turned(), cream: K.dye(0xb29a70), ruby: K.lacquer(0x4c0306), piping: K.dye(0x4a0f1c), ivory: K.dye(0xd8cba6), dialc: K.dye(0xcfc3a0), ink: K.dye(0x15100c), glow: K.dye(0xffe2a8, 1.4), lens: K.lens() };
    if (!phone) return set; if (!slim) slim = Object.assign({}, set, { lens: null }); if (trim) slim.deep = slim.dark = trim; return slim;
  }
  let room = null;
  const inside = () => { if (!phone) return mats(); if (!room) { const ink = K.dye(0x0d0f12); room = Object.assign({}, mats(), { deep: ink, dark: ink }); } return room; };      // (a phone draws the cockpit's darks with its hides)
  CBZ.carHero.halcyon = {
    wheel: WHEEL, motor: MOTOR, pit: (I) => cockpit(I, inside()), voice: "blown8", door: ["door_open", "car_door_soft"], plateY: 0.415, handles: true,
    cabin: { tone: { struct: [0.92, 0.78, 0.54], door: [1.42, 1.22, 0.86], frame: [0.30, 0.10, 0.12], dash: [0.62, 0.50, 0.34], carpet: [0.40, 0.11, 0.14], belt: [1.30, 1.12, 0.80], head: [1.30, 1.14, 0.84], leather: [0.92, 0.78, 0.54], trim: [2.0, 2.0, 2.05], chrome: [2.4, 2.4, 2.5] }, seat: [1.46, 1.26, 0.90], insert: [1.46, 1.26, 0.90], seam: [0.46, 0.10, 0.14], badge: { tone: [0.6, 0.1, 0.14], sides: 16 }, radio: true, wheel: banjo, low: true, gauges: 0.073 },
    spec: function (S, b) {
      S.sculpt = sculpt; S.sweep = sweep; S.soft = S.round = true; S.openNose = S.openTail2 = true; S.hoodXk = 0.78; S.hoodLip = 0.60; S.trackHalf = 0.800; S.sillPaint = true; S.wipers = false; void b;
      S.hoodKeys = [[1.20, 0.888], [1.70, 0.848], [2.10, 0.762], [2.35, 0.640], [2.52, 0.512], [2.61, 0.412]]; S.beltKeys = [[0.10, 0.902], [-0.80, 0.900], [-1.30, 0.872], [-1.70, 0.805]]; S.deckKeys = [[-2.45, 0.505]];
      for (const d of S.doors) d.coach = true; S.holes = [GRILLE, { b0: 8, b1: 12, z0: -S.L / 2, z1: S.backGlassR }]; S.extraStations = phone ? [-2.50, -2.35, -1.45, -0.2, 0.9, 2.25, 2.40, 2.50] : [-2.58, -2.50, -2.40, -2.28, -2.05, -1.90, -1.75, -1.60, -1.44, -1.28, -0.94, -0.30, -0.19, -0.09, 0.0, 0.10, 0.26, 0.66, 0.80, 0.96, 1.16, 1.40, 1.65, 1.90, 2.20, 2.29, 2.37, 2.44, 2.50, 2.55, 2.625];
    },
    dress: function (root, S, loft, M) {
      const C = mats(M.trim), sec = loft.section, B = new Bench(); nose(B, S, sec, M, C); wings(B, S, sec, M, C); hull(B, S, sec, M, C); tail(B, S, sec, M, C); A.bulkhead(B, S, sec, M.paint, 0.130); B.hang(root);
      for (const D of loft.doors) { const g = root.children.find((o) => o.name === "door_" + D.spec.id); if (!g) continue; const L = new Bench(); leaf(L, S, sec, M, C, D.spec, D.handle); L.hang(g, null, [g.position.x, 0, g.position.z]); }
    },
  };
})();
