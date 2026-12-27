/* ============================================================
   world/propmodels_yard.js: WHAT STANDS OUTSIDE A HOUSE, each as it is made. (world/propkit.js has the builder.)
   Foot on y 0, front to +z. city/house_yard.js lays them into a lot's own mesh, so a few hundred triangles each.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.PROP_MODELS || !CBZ.propTyre) return;
  const X = CBZ.PROP_MODELS, G = CBZ.PROP_GLOSS, PI = Math.PI, TAU = PI * 2, HP = PI / 2, sin = Math.sin, cos = Math.cos, dim = CBZ.propDim, arc = CBZ.propArc, round = CBZ.propRound;
  const P = { g: G.paint }, GV = { g: G.galv }, ST = { g: G.steel }, IR = { g: G.cast }, CL = { clean: true }, WD = { g: 0.08 };
  const R = function (i, s) { const q = sin(i * 127.1 + (s || 0) * 311.7 + 4.3) * 43758.5453; return q - Math.floor(q); };
  const plank = function (hex, i, s) { return dim(hex, 0.86 + 0.26 * R(i, s || 1)); };

  /* A POST BOX ON A POST, its door to the road: a sheet with a round back bent over a floor, the door in its own rim with a tab
     to pull, the flag on its pin, the number on both sides. o.hex its paint, o.no the number. */
  X.houseBox = function (b, o) {
    const C = o.hex || 0x2b2f33, W = o.post || 0x6f5b43, w = 0.084, out = function (k) { return [[w * k, -0.085 * k], [w * k, 0.055]].concat(arc(0, 0.055, 0, w * k, 0.2, PI - 0.2, 7).map(function (p) { return [p[0], p[1]]; }), [[-w * k, 0.055], [-w * k, -0.085 * k]]); };
    b.box(0.092, 1.08, 0.092, W, 0, 0.54, -0.10, 0, 0, 0, { b: 0.008, g: 0.08 }); b.box(0.08, 0.075, 0.40, dim(W, 1.06), 0, 1.012, 0.06, 0, 0, 0, { b: 0.006, clean: true }); b.bar([0, 0.72, -0.05], [0, 0.985, 0.18], 0.05, 0.05, dim(W, 0.92), CL); b.box(0.15, 0.02, 0.44, dim(W, 1.12), 0, 1.06, 0.03, 0, 0, 0, CL);
    b.at(0, 1.157, 0.03); b.slab(out(1), 0.46, C, 0, 0, 0, 0, 0, 0, { g: G.enamel, crease: 0.7 }); b.slab(out(1.055), 0.030, dim(C, 1.12), 0, 0, 0.238, 0, 0, 0, { g: G.enamel, b: 0.004, crease: 0.7 }); b.slab(out(1.03), 0.014, dim(C, 0.9), 0, 0, -0.232, 0, 0, 0, { g: G.enamel, crease: 0.7 });
    b.box(0.036, 0.018, 0.022, 0x9a9ea0, 0, 0.103, 0.262, 0, 0, 0, ST); for (const s of [-1, 1]) b.bolt(0.006, 0x8a8e90, s * w * 1.06, -0.05, 0.238, 0, 0, -s * HP);
    b.box(0.006, 0.030, 0.165, 0xb3261d, w + 0.012, 0.028, 0.055, 0, 0, 0, P); b.box(0.006, 0.075, 0.052, 0xb3261d, w + 0.012, 0.050, -0.052, 0, 0, 0, P); b.cyl(0.011, 0.011, 0.018, 8, 0x8a8e90, w + 0.010, 0.028, 0.125, 0, 0, HP, ST);
    for (const s of [-1, 1]) b.text(o.no || "214", 0.052, ((C >> 8) & 255) > 130 ? 0x2a2c2e : 0xd9d6cc, s * (w + 0.004), -0.045, 0.02, 0, s * HP, 0); b.back();
  };
  /* THE BIN ON WHEELS, 240 litres: a tapered body with its foot set in, the comb round its rim, a lid with a skirt hung on a bar
     the crew takes it by, two wheels on an axle. The bar is at -z. o.hex, o.lid, o.no */
  X.wheelieBin = function (b, o) {
    const C = o.hex || 0x2f4a38, L = o.lid || C, D = dim(C, 0.8), PL = { g: 0.16 };
    b.box(0.46, 0.10, 0.44, D, 0, 0.05, 0.055, 0, 0, 0, { g: 0.16, top: [1.02, 1.1] }); b.box(0.475, 0.86, 0.55, C, 0, 0.53, 0.0, 0, 0, 0, { g: 0.16, b: 0.028, top: [1.16, 1.19] }); b.box(0.592, 0.052, 0.692, D, 0, 0.965, 0, 0, 0, 0, { g: 0.16, clean: true });
    for (const s of [-1, 1]) b.bar([s * 0.17, 0.14, 0.284], [s * 0.19, 0.90, 0.328], 0.028, 0.016, dim(C, 1.06), PL); b.box(0.30, 0.040, 0.018, D, 0, 0.90, 0.338, -0.06, 0, 0, PL);
    b.box(0.606, 0.030, 0.72, L, 0, 1.004, 0.014, 0, 0, 0, { g: 0.2, clean: true }); b.box(0.56, 0.045, 0.66, L, 0, 1.040, 0.006, 0, 0, 0, { g: 0.2, b: 0.012, clean: true, top: [0.88, 0.84] }); b.box(0.17, 0.018, 0.03, dim(L, 0.84), 0, 0.994, 0.385, 0, 0, 0, CL);
    b.rod(-0.25, 1.005, -0.405, 0.25, 1.005, -0.405, 0.0155, 8, D, PL); for (const s of [-0.24, 0, 0.24]) b.box(0.032, 0.062, 0.11, D, s, 0.990, -0.358, 0.12, 0, 0, PL);
    b.rod(-0.255, 0.10, -0.275, 0.255, 0.10, -0.275, 0.011, 6, 0x55595c, GV); for (const s of [-1, 1]) { b.box(0.05, 0.17, 0.13, D, s * 0.185, 0.155, -0.262, 0.16, 0, 0, PL); b.lathe([[0, -0.026], [0.050, -0.026], [0.060, -0.018], [0.100, -0.018], [0.100, 0.018], [0.060, 0.018], [0.050, 0.026], [0, 0.026]], 12, 0x1d1f21, s * 0.258, 0.10, -0.275, 0, 0, HP, CL); }
    if (o.no) b.text(o.no, 0.13, 0xd8d6cd, 0, 0.60, 0.3135, -0.058, 0, 0, { w: 0.022 });
  };

  // a wall of lapped boards w by h in the frame, its foot on y 0, facing +z: a face and the lip under it for each board
  const laps = function (b, w, h, n, hex, s, cut) {
    for (let i = 0; i < n; i++) {
      const y0 = h * i / n, y1 = h * (i + 1) / n, l = function (y) { return cut ? cut(y) : w / 2; }, a = l(y0), c = l(Math.min(h, y1)); if (a <= 0.01) break;
      b.lay([-a, y0, 0.022, a, y0, 0.022, c, y1, 0.004, -a, y0, 0.022, c, y1, 0.004, -c, y1, 0.004, -a, y0, 0, a, y0, 0, a, y0, 0.022, -a, y0, 0, a, y0, 0.022, -a, y0, 0.022], [0, 0.12, 1, 0, 0.12, 1, 0, 0.12, 1, 0, 0.12, 1, 0, 0.12, 1, 0, 0.12, 1, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0], new THREE.Matrix4(), plank(hex, i, s), WD);
    }
  };
  /* A GARDEN SHED, 1.9 by 1.5: lapped boards between corner posts, a pitched felt roof with its boards at the ends, a ledged door
     on strap hinges with a hasp, a window of four panes. o.hex its stain, o.n which one */
  X.shed = function (b, o) {
    const C = o.hex || 0x7a6448, T = dim(C, 0.78), W = 1.86, D = 1.46, H = 1.78, R2 = 2.24, n = o.n || 0; for (const x of [-0.7, 0, 0.7]) b.box(0.09, 0.09, D, 0x4d4033, x, 0.045, 0, 0, 0, 0, WD);
    b.box(W - 0.02, 0.05, D - 0.02, T, 0, 0.105, 0, 0, 0, 0, WD); const gable = function (y) { return y <= H - 0.12 ? D / 2 : D / 2 * Math.max(0, 1 - (y - H + 0.12) / (R2 - H)); };
    for (const s of [1, -1]) { b.at(0, 0.12, s * D / 2, 0, s > 0 ? 0 : PI, 0); laps(b, W, H - 0.12, 12, C, n + s + 3); b.back(); b.at(s * W / 2, 0.12, 0, 0, s * HP, 0); laps(b, D, R2 - 0.12, 15, C, n + s + 7, gable); b.back(); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.062, H - 0.10, 0.062, T, x * (W / 2 + 0.006), 0.12 + (H - 0.10) / 2, z * (D / 2 + 0.006), 0, 0, 0, { g: 0.08, b: 0.004 });
    const a = Math.atan2(R2 - H, D / 2), l = Math.hypot(D / 2 + 0.17, (R2 - H) * (D / 2 + 0.17) / (D / 2)); for (const s of [1, -1]) {
      b.at(0, R2 + 0.012, 0, s * a, 0, 0); b.box(W + 0.24, 0.034, l, 0x3d4042, 0, 0, s * l / 2, 0, 0, 0, CL); for (let i = 0; i < 3; i++) b.box(W + 0.246, 0.006, 0.02, 0x2c2e30, 0, 0.019, s * (0.06 + i * l * 0.36), 0, 0, 0, CL);
      for (const e of [-1, 1]) b.box(0.024, 0.105, l + 0.01, dim(C, 1.14), e * (W / 2 + 0.122), -0.034, s * l / 2, 0, 0, 0, WD); b.back(); }
    b.box(W + 0.25, 0.028, 0.10, 0x34373a, 0, R2 + 0.028, 0, 0, 0, 0, { b: 0.01, clean: true });
    // the door, and the window beside it
    b.at(-0.36, 0, D / 2 + 0.03); b.box(0.80, 1.60, 0.012, 0x241d16, 0, 0.93, -0.010, 0, 0, 0, CL); for (let i = 0; i < 5; i++) b.box(0.146, 1.55, 0.024, plank(dim(C, 1.08), i, n + 5), -0.30 + i * 0.15, 0.93, 0.006, 0, 0, 0, { g: 0.08, b: 0.003 });
    for (const x of [-1, 1]) b.box(0.05, 1.66, 0.034, T, x * 0.415, 0.93, 0, 0, 0, 0, WD); b.box(0.88, 0.05, 0.034, T, 0, 1.745, 0, 0, 0, 0, WD); for (const y of [0.42, 1.44]) { b.slab([[0, -0.030], [0.10, -0.020], [0.34, -0.009], [0.355, 0], [0.34, 0.009], [0.10, 0.020], [0, 0.030]], 0.006, 0x1f2123, -0.385, y, 0.022, 0, 0, 0, IR); b.box(0.02, 0.15, 0.012, 0x1f2123, -0.392, y, 0.024, 0, 0, 0, IR); for (const x of [0.05, 0.16, 0.28]) b.bolt(0.008, 0x35383a, -0.385 + x, y, 0.025, HP, 0, 0); }
    b.box(0.13, 0.034, 0.006, 0x8d9092, 0.345, 0.98, 0.024, 0, 0, 0, GV); b.box(0.042, 0.046, 0.022, 0xa58a4a, 0.372, 0.935, 0.036, 0, 0, 0, { g: G.brass, b: 0.005 }); b.tube(arc(0.372, 0.955, 0.036, 0.013, 0, PI, 5), 0.0035, 5, 0xa9adaf, ST); b.back();
    b.at(0.50, 1.18, D / 2 + 0.028); b.box(0.50, 0.50, 0.010, 0x27323a, 0, 0, 0, 0, 0, 0, { g: G.glass, clean: true }); for (const s of [-1, 1]) { b.box(0.05, 0.60, 0.030, T, s * 0.27, 0, 0, 0, 0, 0, CL); b.box(0.59, 0.05, 0.030, T, 0, s * 0.275, 0, 0, 0, 0, CL); } b.box(0.022, 0.50, 0.022, T, 0, 0, 0.004, 0, 0, 0, CL); b.box(0.50, 0.022, 0.022, T, 0, 0, 0.004, 0, 0, 0, CL); b.box(0.64, 0.024, 0.07, T, 0, -0.312, 0.016, 0.1, 0, 0, CL); b.back();
  };

  // a cushion w by h by d, fuller in the middle than at its edges
  const pad = function (b, w, h, d, hex, x, y, z, rx, ry, rz) { b.blob(12, 8, function (a, c, e) { const q = function (t, k) { return Math.sign(t) * Math.pow(Math.abs(t), k); }; return [q(a, 0.42) * w / 2, q(c, 0.62) * h / 2 * (1 - 0.25 * Math.pow(Math.max(Math.abs(a), Math.abs(e)), 4)), q(e, 0.42) * d / 2]; }, hex, x, y, z, rx, ry, rz, CL); };
  /* AN OLD SETTEE PUT OUT IN THE YARD: rolled arms, a cushion gone, another pushed up, the stuffing out of one arm. */
  X.oldSofa = function (b, o) {
    const C = o.hex || 0x6f4c40, D = dim(C, 0.8), S = 0x5a4632; for (const x of [-0.82, 0.82]) for (const z of [-0.30, 0.31]) b.cyl(0.028, 0.020, 0.10, 8, S, x, 0.05, z);
    b.box(1.78, 0.20, 0.78, D, 0, 0.19, 0, 0, 0, 0, { b: 0.02 }); b.box(1.62, 0.56, 0.17, C, 0, 0.54, -0.295, -0.14, 0, 0, { b: 0.05, clean: true }); b.box(1.5, 0.02, 0.56, 0x3d342c, 0, 0.295, 0.06, 0, 0, 0, CL);
    for (const s of [-1, 1]) { b.slab([[-0.10, -0.30], [0.085, -0.30], [0.085, 0.12]].concat(arc(0, 0.155, 0, 0.115, -0.3, PI + 0.3, 8).map(function (p) { return [p[0], p[1]]; }), [[-0.10, 0.10]]), 0.80, C, s * 0.86, 0.40, 0.01, 0, s < 0 ? 0 : PI, 0, { b: 0.012, crease: 0.8 }); }
    pad(b, 0.54, 0.17, 0.60, dim(C, 1.10), -0.545, 0.375, 0.075, 0.03, 0, 0.02); pad(b, 0.54, 0.17, 0.60, dim(C, 1.04), 0.545, 0.42, 0.05, -0.10, 0.08, -0.16); pad(b, 0.52, 0.42, 0.16, dim(C, 1.06), -0.54, 0.64, -0.17, -0.20, 0, 0.04); pad(b, 0.52, 0.42, 0.16, C, 0.02, 0.62, -0.18, -0.16, 0, -0.07);
    b.blob(9, 6, function (x, y, z) { const q = 0.075 + 0.02 * sin(x * 9 + y * 7); return [x * q * 1.3, y * q * 0.5, z * q]; }, 0xcdbd93, 0.87, 0.665, 0.30, 0.2, 0, 0.1, CL); for (let i = 0; i < 4; i++) b.tor(0.035, 0.0035, 4, 9, TAU * 0.8, 0x7d7f80, -0.12 + i * 0.09, 0.32, 0.12 + 0.12 * (i % 2), 0.3, i, 0, ST);
  };
  /* THE TABLE AND CHAIR OF A PATIO, slatted hardwood. The table 1.2 by 0.8 and 0.75 high; the seat at 0.45, o.pad a cushion on it. */
  X.yardTable = function (b, o) {
    const C = o.hex || 0x8d6a48; for (let i = 0; i < 7; i++) b.box(1.06, 0.022, 0.092, plank(C, i, 2), 0, 0.739, -0.306 + i * 0.102, 0, 0, 0, { g: 0.12, clean: true }); for (const s of [-1, 1]) { b.box(0.075, 0.026, 0.80, plank(C, s + 9, 2), s * 0.565, 0.739, 0, 0, 0, 0, { g: 0.12, b: 0.004, clean: true }); b.box(1.04, 0.075, 0.022, dim(C, 0.86), 0, 0.688, s * 0.33, 0, 0, 0, CL); b.box(0.022, 0.075, 0.66, dim(C, 0.86), s * 0.51, 0.688, 0, 0, 0, 0, CL); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.052, 0.725, 0.052, dim(C, 0.92), x * 0.52, 0.363, z * 0.335, 0, 0, 0, { g: 0.1, top: [1.25, 1.25] }); b.bar([-0.52, 0.24, 0], [0.52, 0.24, 0], 0.04, 0.03, dim(C, 0.88), WD); for (const x of [-1, 1]) b.bar([x * 0.52, 0.24, -0.33], [x * 0.52, 0.24, 0.33], 0.04, 0.03, dim(C, 0.88), WD);
  };
  X.yardChair = function (b, o) {
    const C = o.hex || 0x8d6a48, L = 0.12; for (const s of [-1, 1]) { b.box(0.040, 0.63, 0.042, dim(C, 0.92), s * 0.235, 0.315, 0.215, 0, 0, 0, { g: 0.1, b: 0.005 }); b.bar([s * 0.235, 0, -0.225], [s * 0.235, 0.44, -0.205], 0.040, 0.042, dim(C, 0.92), WD); b.bar([s * 0.235, 0.44, -0.205], [s * 0.235, 0.93, -0.205 - 0.49 * L * 1.2], 0.040, 0.036, dim(C, 0.92), WD); b.box(0.054, 0.024, 0.50, plank(C, s + 4, 3), s * 0.237, 0.642, 0.0, 0, 0, 0, { g: 0.12, b: 0.006, clean: true }); b.box(0.022, 0.055, 0.40, dim(C, 0.86), s * 0.235, 0.40, 0.0, 0, 0, 0, WD); b.box(0.02, 0.03, 0.40, dim(C, 0.86), s * 0.235, 0.16, 0, 0, 0, 0, WD); }
    for (let i = 0; i < 6; i++) b.box(0.43, 0.016, 0.062, plank(C, i, 4), 0, 0.436, 0.195 - i * 0.074, 0, 0, 0, { g: 0.12, clean: true }); for (let i = 0; i < 6; i++) { const x = -0.165 + i * 0.066; b.bar([x, 0.50, -0.212], [x, 0.87, -0.265], 0.040, 0.012, plank(C, i, 5), CL); } b.box(0.47, 0.062, 0.024, plank(C, 9, 5), 0, 0.905, -0.268, -L, 0, 0, { g: 0.12, b: 0.006, clean: true }); b.box(0.44, 0.036, 0.022, dim(C, 0.9), 0, 0.495, -0.212, 0, 0, 0, CL);
    if (o.pad) pad(b, 0.43, 0.065, 0.42, o.pad, 0, 0.468, 0.0, 0, 0, 0);
  };
  /* A LOW CHAIR BY THE POOL: a frame of round bars, a deep seat and a back cushion on straps, flat arms. The seat at 0.38. */
  X.poolChair = function (b, o) {
    const F = o.frame || 0x2f3336, C = o.hex || 0x2e7076, W = 0x8a6748; for (const s of [-1, 1]) { b.tube([[s * 0.35, 0.016, 0.36], [s * 0.35, 0.50, 0.33], [s * 0.35, 0.53, 0.28], [s * 0.35, 0.53, -0.26], [s * 0.35, 0.50, -0.31], [s * 0.35, 0.016, -0.40]], 0.016, 7, F, P); b.box(0.072, 0.018, 0.60, W, s * 0.35, 0.556, 0.0, 0, 0, 0, { g: 0.14, b: 0.005, clean: true }); b.tube([[s * 0.31, 0.29, 0.32], [s * 0.31, 0.24, -0.22], [s * 0.31, 0.86, -0.44]], 0.014, 6, F, P); }
    for (const q of [[0.29, 0.32], [0.24, -0.22], [0.86, -0.44]]) b.rod(-0.35, q[0], q[1], 0.35, q[0], q[1], 0.013, 6, F, P); for (let i = 0; i < 5; i++) b.box(0.60, 0.004, 0.05, 0x26292b, 0, 0.283 - i * 0.0095, 0.24 - i * 0.10, 0.09, 0, 0, CL);
    pad(b, 0.60, 0.15, 0.62, C, 0, 0.355, 0.045, 0.06, 0, 0); pad(b, 0.60, 0.60, 0.15, dim(C, 1.06), 0, 0.655, -0.255, -0.34, 0, 0); pad(b, 0.40, 0.26, 0.12, o.throw || 0xd9d2c0, 0.02, 0.53, -0.115, -0.42, 0, 0.05);
  };
  /* A LAMP AT KNEE HEIGHT along a path: a flange on two bolts, a post, louvres round the glass, a hat. */
  X.pathLamp = function (b, o) {
    const C = o.hex || 0x23272a; b.lathe([[0.062, 0], [0.062, 0.010], [0.028, 0.016], [0.024, 0.05], [0.024, 0.46], [0.040, 0.475], [0.040, 0.495], [0, 0.495]], 8, C, 0, 0, 0, 0, 0, 0, P); for (const s of [-1, 1]) b.bolt(0.007, 0x8a8e90, s * 0.045, 0.010, 0);
    b.lathe([[0.034, 0.495], [0.034, 0.635]], 8, 0xffe6b8, 0, 0, 0, 0, 0, 0, CL); for (let i = 0; i < 3; i++) b.lathe([[0.060, 0.520 + i * 0.036], [0.060, 0.525 + i * 0.036], [0.036, 0.538 + i * 0.036]], 8, C, 0, 0, 0, 0, 0, 0, P); b.lathe([[0.030, 0.632], [0.088, 0.628], [0.088, 0.640], [0, 0.674]], 10, C, 0, 0, 0, 0, 0, 0, P);
  };
  // two tyres and one leant on them
  X.fewTyres = function (b) { CBZ.propTyre(b, 0, 0.095, 0, 0.31, 0.18, { n: 12 }); CBZ.propTyre(b, 0.03, 0.275, 0.02, 0.31, 0.18, { n: 12, ry: 0.5, hex: 0x2a2a2c }); CBZ.propTyre(b, 0.46, 0.29, 0.06, 0.31, 0.18, { n: 12, rz: 1.18 }); };
  X.oneTyre = function (b) { CBZ.propTyre(b, 0, 0.095, 0, 0.31, 0.18, { n: 13 }); };
})();
