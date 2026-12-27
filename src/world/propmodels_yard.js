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
  // ---------------------------------------------------------------- at a shop's wall and at its kerb
  const LEAVES = [0x35502a, 0x48642f, 0x5b7a3c], BLOOM = [[0xb8453c, 0xd9c23f], [0xd8b23c, 0x7a3a22], [0xc98aa2, 0xe6d9a0], [0xd9d5c6, 0xd0b040]];
  /* A POTTED PLANT, r through its half, its foot at y: leaves standing out of the middle all round, heads of small flowers among them (fl which, or none). */
  const plant = CBZ.propPlant = function (b, x, y, z, r, s, fl, n) {
    const P3 = [[], [], []], N3 = [[], [], []]; n = n || 32;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + s, e = 0.12 + 1.25 * ((i + 0.5) / n), k = r * (0.86 + 0.26 * R(i, s + 1)), d = [cos(a) * cos(e), sin(e), sin(a) * cos(e)], w = k * 0.125, sx = -sin(a) * w, sz = cos(a) * w, g = i % 3, c = [d[0] * k, d[1] * k * 0.95, d[2] * k], m = [d[0] * k * 0.55, d[1] * k * 0.62, d[2] * k * 0.55], f = [d[0] * k * 0.12, 0, d[2] * k * 0.12];
      const T = [f, [m[0] + sx, m[1], m[2] + sz], c, f, c, [m[0] - sx, m[1], m[2] - sz]]; for (const q of [T, [T[0], T[2], T[1], T[3], T[5], T[4]]]) for (const v of q) { P3[g].push(v[0], v[1], v[2]); const l = Math.hypot(d[0], d[1] + 0.5, d[2]); N3[g].push(d[0] / l, (d[1] + 0.5) / l, d[2] / l); }
    }
    const M = new THREE.Matrix4().makeTranslation(x, y, z); for (let g = 0; g < 3; g++) if (P3[g].length) b.lay(P3[g], N3[g], M, dim(LEAVES[g], 0.9 + 0.2 * R(g, s)), CL);
    if (fl == null) return; const C = BLOOM[fl % 4]; for (let i = 0; i < Math.round(n / 4); i++) { const a = i * 2.4 + s * 2 + 0.6, e = 0.45 + 0.9 * R(i, s + 6), k = r * (0.92 + 0.12 * R(i, s + 7)); for (let j = 0; j < 3; j++) { const u = j * 2.1 + i, q = r * 0.085; b.lathe([[q * 1.15, q * 0.45], [q * 0.35, q * 0.1], [0, q * 0.35]], 5, dim(C[0], 0.88 + 0.2 * R(i, j + 8)), x + cos(a) * cos(e) * k + cos(u) * q * 1.1, y + sin(e) * k * 0.97 + (j % 2) * q * 0.5, z + sin(a) * cos(e) * k + sin(u) * q * 1.1, 0, 0, 0, CL); } }
  };
  /* A POT, thrown: a rolled rim, a belly, a foot, earth in it and what grows. o: { r at the rim, h, hex, fl, n which plant, lite } */
  X.pot = function (b, o) {
    const r = o.r || 0.2, h = o.h || 0.34, C = o.hex || 0x9a5638, g = function (x, y) { return dim(C, y < h * 0.12 ? 0.78 : y > h * 0.86 ? 1.06 : 0.96); };
    b.lathe([[r * 0.60, 0], [r * 0.64, h * 0.04], [r * 0.82, h * 0.45], [r * 0.90, h * 0.80], [r * 1.02, h * 0.83], [r * 1.05, h * 0.92], [r * 1.00, h], [r * 0.88, h], [r * 0.86, h * 0.86], [0, h * 0.88]], o.lite ? 9 : 13, function (x, y, z) { return y > h * 0.84 && Math.hypot(x, z) < r * 0.87 ? 0x2b2118 : g(x, y); }, 0, 0, 0, 0, 0, 0, { g: 0.08, crease: 0.7 }); plant(b, 0, h * 0.86, 0, r * 1.25, o.n || 1, o.fl, o.lite ? 14 : 32);
  };
  // HALF A CASK, planted. o: { fl, n, lite }
  X.halfTub = function (b, o) {
    const S = 14, W = 0x6d5237, st = function (x, y, z) { return y > 0.36 && Math.hypot(x, z) < 0.30 ? 0x2b2118 : plank(W, Math.floor((Math.atan2(x, z) + PI) / TAU * S * 1.0001), 5); }; b.lathe([[0.27, 0], [0.31, 0.21], [0.335, 0.42], [0.312, 0.42], [0.305, 0.37], [0, 0.38]], S, st, 0, 0, 0, 0, 0, 0, { g: 0.08, hard: true });
    for (const q of [[0.05, 0.283, 0.291], [0.29, 0.323, 0.331]]) b.lathe([[q[1] - 0.004, 0], [q[1] + 0.003, 0.001], [q[2] + 0.003, 0.044], [q[2] - 0.004, 0.045]], S, 0x34302d, 0, q[0], 0, 0, 0, 0, IR); plant(b, 0, 0.37, 0, 0.36, o.n || 2, o.fl == null ? 0 : o.fl, o.lite ? 16 : 40);
  };
  // A TROUGH OF CAST CONCRETE on two feet, planted from end to end. o: { l, n, lite }
  X.planter = function (b, o) {
    const l = o.l || 2.1, C = 0x7d7a72; for (const s of [-1, 1]) b.box(0.16, 0.05, 0.46, dim(C, 0.7), s * (l / 2 - 0.3), 0.025, 0); b.box(l, 0.45, 0.60, C, 0, 0.275, 0, 0, 0, 0, { b: 0.022, clean: true, g: 0.05 }); b.box(l - 0.14, 0.012, 0.46, 0x2b2118, 0, 0.504, 0, 0, 0, 0, CL);
    for (const s of [-1, 1]) { b.box(l, 0.05, 0.07, dim(C, 1.05), 0, 0.522, s * 0.265, 0, 0, 0, { b: 0.012, clean: true }); b.box(0.07, 0.05, 0.46, dim(C, 1.05), s * (l / 2 - 0.035), 0.522, 0, 0, 0, 0, CL); } const k = Math.round(l / 0.42); for (let i = 0; i < k; i++) plant(b, (i - (k - 1) / 2) * (l - 0.5) / (k - 1), 0.50, (i % 2 - 0.5) * 0.10, 0.27 + 0.05 * R(i, 4), i + (o.n || 0) * 7, i % 3 === 1 ? (o.n || 0) + i : null, o.lite ? 12 : 22);
  };
  // HALF A LOG for a seat on two short rounds of it, the flat side up at 0.46
  X.logbench = function (b, o) {
    const n = o.n || 1, L = 1.8, C = 0x4e3d2e, a0 = 0.35, A = []; for (const s of [-1, 1]) b.lathe([[0, 0], [0.165, 0], [0.18, 0.05], [0.172, 0.24], [0, 0.24]], 9, function (x, y, z) { return dim(C, 0.8 + 0.35 * R(Math.floor(Math.atan2(x, z) * 3), n)); }, s * 0.58, 0, 0, 0, s, 0, { g: 0.05, hard: true });
    for (let i = 0; i <= 9; i++) { const a = PI + a0 - (PI + 2 * a0) * i / 9 + PI; A.push([-cos(a) * 0.215, sin(a) * 0.205]); } b.slab([[-0.205, 0.03], [-0.215, -0.02], [-0.18, -0.13], [-0.10, -0.195], [0, -0.21], [0.10, -0.195], [0.18, -0.13], [0.215, -0.02], [0.205, 0.03]], L, C, 0, 0.42, 0, 0, HP, 0, { g: 0.05, crease: 0.9 });
    b.box(L - 0.02, 0.02, 0.385, 0x9a7a52, 0, 0.452, 0, 0, 0, 0, { g: 0.12, b: 0.006, clean: true }); for (const s of [-1, 1]) b.slab([[-0.19, 0.02], [-0.165, -0.12], [0, -0.19], [0.165, -0.12], [0.19, 0.02]], 0.008, 0xa8875c, s * (L / 2 + 0.002), 0.42, 0, 0, HP, 0, CL);
  };
  // A SEAT OF CAST CONCRETE on two blocks. o.l
  X.slabBench = function (b, o) { const l = o.l || 1.9, C = 0x7d7a72; for (const s of [-1, 1]) b.box(0.20, 0.37, 0.38, dim(C, 0.86), s * (l / 2 - 0.28), 0.185, 0, 0, 0, 0, { b: 0.015, clean: true, top: [1, 0.9] }); b.box(l, 0.10, 0.48, C, 0, 0.42, 0, 0, 0, 0, { b: 0.018, clean: true, g: 0.06 }); for (const x of [-l * 0.25, l * 0.25]) b.box(0.012, 0.004, 0.48, dim(C, 0.6), x, 0.4705, 0, 0, 0, 0, CL); };
  // A BENCH OF MUD built against a wall, worn hollow where people sit
  X.banco = function (b, o) { const l = o.l || 2, C = 0x966e48; b.cloth(14, 7, function (u, v) { const a = v * PI * 0.62, x = (u - 0.5) * l, e = Math.pow(Math.abs(u - 0.5) * 2, 6), h = 0.45 - 0.05 * e + 0.015 * sin(u * 23) - 0.018 * Math.max(0, sin(u * PI * 3)), q = v < 0.45 ? v / 0.45 : 1; return [x * (1 - 0.03 * e * (1 - q)), v < 0.45 ? h * Math.pow(q, 0.8) : h + 0.012 * sin((v - 0.45) / 0.55 * PI), v < 0.45 ? 0.26 - 0.05 * q * q + 0.01 * sin(u * 31 + a) : 0.21 - 0.43 * (v - 0.45) / 0.55]; }, function (x, y, z) { return dim(C, 0.86 + 0.16 * R(Math.floor(x * 5 + y * 3), 3)); }, { clean: true }); for (const s of [-1, 1]) b.slab([[-0.22, 0], [0.26, 0], [0.22, 0.38], [0.18, 0.41], [-0.22, 0.42]], 0.05, C, s * (l / 2 - 0.045), 0, 0, 0, -HP, 0, CL); };
  // A HAWSER laid down in a coil, its end over the side. o.hex
  X.ropeCoil = function (b, o) { const C = o.hex || 0x8f7d57, r = 0.036, L = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) { const a = (j + i / 12) * TAU, q = 0.33 - 0.022 * (j % 2) - 0.012 * j; L.push([cos(a) * q, r + (j + i / 12) * r * 1.86, sin(a) * q]); } L.push([0.31, r * 8.9, 0.06], [0.37, r * 7.5, 0.16], [0.42, r * 3, 0.23], [0.47, r, 0.30], [0.60, r, 0.40]); b.tube(L, r, 6, C, { g: 0.05, crease: 0.9 }); };
  // A MILK CHURN, 0.72 m: a rolled foot, a straight body, a shoulder, a neck with its lid pressed in, two handles. o.n
  X.churn = function (b, o) { const C = 0x8d9496; b.lathe([[0.172, 0], [0.172, 0.03], [0.165, 0.04], [0.165, 0.44], [0.150, 0.50], [0.105, 0.565], [0.098, 0.63], [0.125, 0.655], [0.128, 0.69], [0.105, 0.70], [0.060, 0.695], [0, 0.69]], 13, function (x, y) { return y < 0.04 ? dim(C, 0.8) : C; }, 0, 0, 0, 0, 0, 0, { g: G.galv, crease: 0.7 }); b.lathe([[0.168, 0.33], [0.171, 0.34], [0.168, 0.35]], 13, dim(C, 0.8), 0, 0, 0, 0, 0, 0, GV); for (const s of [-1, 1]) b.tube([[s * 0.11, 0.60, 0], [s * 0.185, 0.615, 0], [s * 0.195, 0.54, 0], [s * 0.158, 0.48, 0]], 0.010, 5, dim(C, 0.85), GV); b.tor(0.035, 0.008, 4, 9, PI, dim(C, 0.85), 0, 0.69, 0, 0, (o.n || 0) * 1.1, 0, GV); };
  // A CART'S WHEEL stood against something: an iron tyre, six felloes, twelve spokes, a turned hub banded twice. o.r
  X.cartWheel = function (b, o) { const r = o.r || 0.54, W = 0x6f5a42; b.lathe([[r - 0.075, -0.026], [r - 0.012, -0.030], [r - 0.012, 0.030], [r - 0.075, 0.026], [r - 0.075, -0.026]], 24, function (x, y, z) { return plank(W, Math.floor((Math.atan2(z, x) / TAU + 1) * 6), 2); }, 0, r, 0, HP, 0, 0, { g: 0.08, hard: true }); b.lathe([[r - 0.012, -0.031], [r, -0.028], [r, 0.028], [r - 0.012, 0.031]], 24, 0x35302c, 0, r, 0, HP, 0, 0, IR); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + 0.13; b.bar([cos(a) * 0.05, r + sin(a) * 0.05, 0], [cos(a) * (r - 0.06), r + sin(a) * (r - 0.06), 0], 0.036, 0.024, plank(W, i, 4), CL); } b.lathe([[0, -0.11], [0.045, -0.11], [0.055, -0.06], [0.085, -0.045], [0.085, 0.045], [0.055, 0.06], [0.045, 0.13], [0.028, 0.13], [0.028, 0.10], [0, 0.10]], 10, function (x, y) { return Math.abs(Math.abs(y) - 0.045) < 0.012 || Math.abs(y) > 0.10 ? 0x35302c : W; }, 0, r, 0, HP, 0, 0, WD); };
  // A POST AT THE KERB, turned or cast. o.kind: iron (a town's), steel (a sleeve), cannon (an old gun, muzzle down, a ball in its breech), pile (a stump with rope round it); o.hex
  const POST = { iron: [0x26292b, [[0.15, 0], [0.15, 0.04], [0.105, 0.07], [0.098, 0.18], [0.082, 0.21], [0.068, 0.66], [0.090, 0.69], [0.090, 0.73], [0.055, 0.76], [0.070, 0.83], [0.045, 0.91], [0, 0.925]]], steel: [0x7f8587, [[0.115, 0], [0.115, 0.012], [0.078, 0.016], [0.078, 0.80], [0.072, 0.805], [0.072, 0.835], [0.078, 0.84], [0.076, 0.92], [0, 0.93]]],
    cannon: [0x26292b, [[0.155, 0], [0.150, 0.20], [0.158, 0.21], [0.158, 0.25], [0.146, 0.26], [0.122, 0.62], [0.132, 0.63], [0.132, 0.66], [0.116, 0.68], [0.136, 0.76], [0.136, 0.81], [0.095, 0.82], [0.095, 0.84], [0.060, 0.89], [0, 0.905]]], pile: [0x54442f, [[0.135, 0], [0.128, 0.84], [0.112, 0.89], [0, 0.90]]] };
  X.kerbPost = function (b, o) { const q = POST[o.kind] || POST.iron, C = o.hex || q[0], pile = o.kind === "pile", r = R(o.n || 0, 6); b.lathe(q[1], pile ? 10 : 12, pile ? function (x, y, z) { return y > 0.86 ? 0x8a7350 : dim(C, 0.84 + 0.3 * R(Math.floor((Math.atan2(x, z) / TAU + 1) * 10), o.n || 0)); } : C, 0, 0, 0, 0, r, 0, pile ? { g: 0.05, hard: true } : IR); if (pile) for (let i = 0; i < 3; i++) b.tor(0.137, 0.017, 4, 10, TAU, dim(0x8f7d57, 0.9 + 0.08 * i), 0, 0.655 + i * 0.032, 0, HP + 0.03 * i, 0, 0, CL); };
  // A HITCHING RAIL, 3.1 m: a peeled pole let into two posts with rounded heads, two rings. o: { hex, sag }
  X.hitchRail = function (b, o) { const C = o.hex || 0x6f5a42, y1 = 0.90 - (o.sag || 0); for (const s of [-1, 1]) { b.box(0.13, 0.98, 0.13, plank(C, s + 4), s * 1.3, 0.49, 0, 0, 0, 0, { g: 0.08, b: 0.012 }); b.box(0.13, 0.07, 0.13, dim(C, 1.08), s * 1.3, 1.012, 0, 0, 0, 0, { g: 0.08, top: [0.45, 0.45] }); } b.tube([[-1.55, 0.90, 0], [-0.8, 0.905, 0.006], [0, (0.90 + y1) / 2 - (o.sag || 0) * 0.3, -0.004], [0.8, y1 + 0.01, 0.004], [1.55, y1, 0]], [0.050, 0.056, 0.053, 0.055, 0.047], 8, dim(C, 1.12), { g: 0.12, crease: 0.9 }); for (const x of [-0.6, 0.55]) { b.tor(0.055, 0.007, 4, 10, TAU, 0x35302c, x, 0.835, 0.052, 0.25, 0, 0, IR); b.bolt(0.012, 0x35302c, x, 0.895, 0.052, HP, 0, 0); } };

  // ---------------------------------------------------------------- a crew's yard
  // EMPTIES round where somebody sat: brown and green, one on its side. o.n
  X.empties = function (b, o) { const n = o.n || 0; for (let i = 0; i < 5; i++) { const a = i * 2.4 + n, r = 0.10 + 0.34 * R(i, n + 2), C = R(i, n + 3) < 0.6 ? 0x4a2a12 : 0x24401f, L = [[0, 0], [0.030, 0], [0.032, 0.01], [0.032, 0.125], [0.014, 0.175], [0.0125, 0.222], [0.0145, 0.224], [0.0145, 0.235], [0, 0.235]]; const lie = i === 3; b.lathe(L, 8, function (x, y) { return y > 0.045 && y < 0.11 ? 0xb8ad8c : C; }, cos(a) * r, lie ? 0.032 : 0, sin(a) * r, lie ? HP : 0, 0, lie ? a : 0, { g: 0.5, hard: true, clean: true }); } };
  // SACKS OF RUBBISH, tied at the neck, three of them slumped together. o.n
  X.binBags = function (b, o) { const n = o.n || 0; [[0, 0, 0.36], [0.52, 0.22, 0.30], [-0.34, 0.42, 0.27]].forEach(function (q, k) { const r = q[2], C = 0x191a1d; b.blob(11, 8, function (x, y, z) { const f = 1 + 0.07 * sin(x * 7 + n + k) * sin(z * 6 + y * 5) + 0.05 * sin(y * 11 + x * 9), p = y > 0.72 ? 1 - (y - 0.72) * 2.1 : 1; return [x * r * f * p, r * 0.72 + (y < 0 ? Math.max(-0.70, y * 0.86) : y * 0.95) * r, z * r * f * p * 0.95]; }, function (x, y, z) { return dim(C, 0.8 + 0.5 * R(Math.floor(x * 14) + Math.floor(y * 11), k + n)); }, q[0], 0, q[1], 0, k * 1.4 + n, 0, { g: 0.55, clean: true }); for (const s of [-1, 1]) b.lathe([[0.012, 0], [0.05, 0.07], [0.03, 0.10], [0, 0.09]], 6, dim(C, 1.3), q[0], r * 1.60, q[1], 0.3 * s, k, 0.55 * s, { g: 0.5, clean: true }); }); };
  /* AN ENGINE ON A CHAIN: two trestles of pipe and a bar across them 2.3 m up, a chain hoist, a V8 with its covers, its manifold and its
     belts, the sump off and in a pan underneath. x along the bar. */
  X.engineHoist = function (b, o) {
    const K = 0x6b3f29, D = 0x2a2c2e, E = o.hex || 0x8a4a22; for (const s of [-1, 1]) { for (const z of [-1, 1]) { b.rod(s * 0.98, 0.03, z * 0.62, s * 0.90, 2.30, z * 0.03, 0.030, 8, K, P); b.cyl(0.045, 0.05, 0.03, 8, K, s * 0.98, 0.015, z * 0.62); } b.rod(s * 0.962, 0.55, -0.48, s * 0.962, 0.55, 0.48, 0.018, 6, K, P); } b.rod(-1.12, 2.33, 0, 1.12, 2.33, 0, 0.042, 9, dim(K, 1.15), P);
    b.box(0.12, 0.17, 0.10, 0x9a6a1c, 0, 2.17, 0, 0, 0, 0, { b: 0.02, g: G.paint }); b.tor(0.045, 0.012, 5, 10, TAU, D, 0, 2.30, 0, 0, HP, 0, IR); b.rod(0, 2.1, 0, 0, 1.42, 0, 0.010, 4, 0x8d9290, ST); for (const s of [-1, 1]) b.rod(0, 1.42, 0, s * 0.06, 1.18, s * 0.22, 0.008, 4, 0x8d9290, ST); b.tube([[0.05, 2.1, 0.03], [0.07, 1.3, 0.05], [0.12, 0.85, 0.05], [0.12, 1.4, 0.0], [0.05, 2.1, -0.02]], 0.005, 3, 0x8d9290, ST);
    b.at(0, 0.92, 0, 0.05, 0.35, 0.03); b.slab([[-0.13, -0.16], [0.13, -0.16], [0.16, 0.0], [0.27, 0.12], [0.17, 0.22], [0.0, 0.10], [-0.17, 0.22], [-0.27, 0.12], [-0.16, 0.0]], 0.54, E, 0, 0, 0, 0, 0, 0, { b: 0.012, g: 0.2 });
    for (const s of [-1, 1]) { b.box(0.16, 0.075, 0.50, 0x9a9e9d, s * 0.245, 0.205, 0, 0, 0, -s * 0.78, { b: 0.02, g: G.alu, clean: true }); for (let i = 0; i < 4; i++) b.tube([[s * 0.23, 0.08, -0.20 + i * 0.13], [s * 0.31, 0.02, -0.20 + i * 0.13], [s * 0.31, -0.06, -0.17 + i * 0.11]], 0.022, 5, 0x5a3422, IR); b.rod(s * 0.31, -0.07, -0.24, s * 0.31, -0.07, 0.24, 0.030, 7, 0x5a3422, IR); }
    b.box(0.20, 0.08, 0.40, 0x7d8285, 0, 0.17, 0, 0, 0, 0, { b: 0.015, g: G.alu, clean: true }); b.box(0.13, 0.08, 0.15, 0x9a8a5a, 0, 0.25, 0.02, 0, 0, 0, { b: 0.01, g: G.alu, clean: true }); b.cyl(0.09, 0.09, 0.05, 12, D, 0, 0.31, 0.02); for (const q of [[0, -0.10, 0.075], [0.12, 0.06, 0.05], [-0.11, 0.05, 0.055]]) b.lathe([[q[2] * 0.3, 0], [q[2], 0.005], [q[2] * 0.86, 0.02], [q[2], 0.035], [0, 0.036]], 12, D, q[0], q[1], 0.275, HP, 0, 0, ST); b.cyl(0.17, 0.17, 0.03, 16, 0x5d6266, 0, -0.08, -0.29, HP, 0, 0, ST); b.back();
    b.box(0.62, 0.012, 0.46, 0x3b3e41, 0, 0.012, 0, 0, 0.1, 0, GV); for (const s of [-1, 1]) { b.box(0.62, 0.07, 0.012, 0x3b3e41, s * 0.02, 0.045, s * 0.23, 0, 0.1, 0, GV); b.box(0.012, 0.07, 0.46, 0x3b3e41, s * 0.31, 0.045, -s * 0.03, 0, 0.1, 0, GV); } b.box(0.58, 0.004, 0.42, 0x0c0b0a, 0, 0.035, 0, 0, 0.1, 0, { g: 0.6, clean: true });
  };
  /* A LAMP ON A PIER, o.h to the top of its lantern: a chamfered post with an iron shoe, a bracket ring, the lantern's frame and hat. The
     glass is 0.15 square and 0.22 high, its middle 0.19 under the top. */
  X.pierLamp = function (b, o) {
    const h = o.h || 3.7, C = o.hex || 0x5a4a38, K = 0x26292b, y = h - 0.32; b.box(0.15, 0.22, 0.15, K, 0, 0.11, 0, 0, 0, 0, { b: 0.012, g: G.cast }); b.box(0.115, y - 0.05, 0.115, C, 0, y / 2, 0, 0, 0, 0, { b: 0.016, g: 0.08, top: [0.8, 0.8] }); b.lathe([[0.075, y - 0.10], [0.085, y - 0.09], [0.055, y - 0.03], [0.13, y], [0.13, y + 0.02], [0, y + 0.02]], 8, K, 0, 0, 0, 0, PI / 8, 0, IR);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.bar([x * 0.078, y + 0.02, z * 0.078], [x * 0.095, y + 0.25, z * 0.095], 0.014, 0.014, K, IR); b.lathe([[0.15, y + 0.245], [0.155, y + 0.26], [0.05, y + 0.33], [0.05, y + 0.36], [0.02, y + 0.38], [0, y + 0.40]], 4, K, 0, 0, 0, 0, PI / 4, 0, { g: G.cast, crease: 0.4 });
  };
})();
