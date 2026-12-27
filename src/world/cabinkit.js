/* ============================================================
   world/cabinkit.js: WHAT FURNISHES A SHIP'S CABIN. Sofas, berths, tables, a bar, bookcases, wardrobes, panelling, lamps,
   drawn into one bag of city/machinekit.js, so every room aboard is one mesh, its lamps a second, its screens a third.

     const c = CBZ.cabin();                    a bag of its own, or CBZ.cabin(bag): a boat's (no lamps in that one)
     c.at(x, y, z, yaw, () => { ... })         a frame: y the sole, back -z, front +z, its width along x
     c.sofa(w, o)  c.lowtable(w, d)  c.berth(w, l, F) ...    each stands at the frame's origin
     c.done(root, M, x, y, z, far)             the meshes, into root; seen within far metres of x, y, z. M: world/water_hulls.js's materials

   LOAD: after city/machinekit.js. city/screens.js is read when a picture is drawn.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, MK = CBZ && CBZ.machine;
  if (!THREE || !MK) return;
  const PI = Math.PI, few = MK.few, hash = (a, b) => CBZ.hash01 ? CBZ.hash01(a * 3.17, b * 5.31, 0x6361) : Math.abs(Math.sin(a * 12.9 + b * 78.2) * 43758.5) % 1;
  const T = {
    walnut: [0x68442b, "satin"], walnutL: [0x84593a, "satin"], teak: [0x9a7148, "side"], ivory: [0xe4dccb, "side"], linen: [0xf0ede5, "side"], stone: [0xddd8cd, "gloss"], black: [0x17181b, "satin"],
    navy: [0x22384f, "side"], sea: [0x2c5f63, "side"], cognac: [0x8f4a2b, "side"], sand: [0xb9a88c, "side"], mirror: [0x9fb2bd, "lip"], leaf: [0x35582f, "side"], china: [0xf3f1ea, "gloss"],
  };
  const SPINES = [0x7a2b22, 0x24405c, 0x2f5140, 0x8a6a34, 0x3b2f2a, 0xc9bfa6, 0x54342a, 0x4a5560], BOTTLE = [[0x24402c, "gloss"], [0x6b3b16, "gloss"], [0xc9d4d6, "gloss"], [0x1b2430, "gloss"], [0x9c5a1e, "gloss"]];

  // a shade or a lens with a lamp behind it: the same brightness by day and by night
  let lit = null; const glow = () => { if (!lit) { lit = new THREE.MeshBasicMaterial({ color: CBZ.screens ? CBZ.screens.lamp(0xffe9bf) : 0xffe9bf }); lit.name = "cabin-lamps"; lit._shared = true; } return lit; };

  CBZ.cabin = function (bag) {
    const b = bag || MK.bag(), c = { b: b, T: T }, pics = [];
    const box = (F, w, h, d, x, y, z, r, o) => b.box(F, w, h, d, x, y, z, o ? Object.assign({ r: r || 0 }, o) : { r: r || 0 });
    c.at = function (x, y, z, yaw, fn) { b.push(x, y, z, 0, yaw || 0); fn(); b.pop(); };
    // a picture of city/screens.js facing +z, lit from behind
    c.picture = function (name, w, h, x, y, z) { b.push(x, y, z); pics.push([name, w, h, b.M[b.M.length - 1].clone()]); b.pop(); };

    // ---- SEATS -----------------------------------------------------------
    // o: d, F the cover, seat the cushions, pillow, n, legs (stands on brass instead of a plinth)
    c.sofa = function (w, o) {
      o = o || {}; const d = o.d || 0.92, F = o.F || T.navy, S = o.seat || T.ivory, a = 0.15, inner = w - 2 * a, n = o.n || Math.max(1, Math.round(inner / 0.8)), q = inner / n;
      if (o.legs) for (const s of [-1, 1]) for (const e of [-1, 1]) b.rod("gold", [s * (w / 2 - 0.1), 0.17, e * (d / 2 - 0.1)], [s * (w / 2 - 0.07), 0, e * (d / 2 - 0.07)], 0.016, 0.011, 8, true); else box(T.black, w - 0.12, 0.1, d - 0.14, 0, 0.05, -0.02);
      box(F, w - 0.02, 0.2, d - 0.05, 0, 0.21, 0, 0.03); box(F, w, 0.5, 0.17, 0, 0.5, -d / 2 + 0.085, 0.05);
      for (const s of [-1, 1]) box(F, a + 0.02, 0.38, d - 0.02, s * (w / 2 - a / 2 - 0.01), 0.41, 0.01, 0.055);
      for (let i = 0; i < n; i++) { const x = -inner / 2 + q * (i + 0.5); box(S, q - 0.012, 0.17, d - 0.27, x, 0.395, 0.11, 0.05); box(S, q - 0.02, 0.42, 0.16, x, 0.66, -d / 2 + 0.235, 0.065, { rx: -0.17 }); }
      if (o.pillow) for (const s of [-1, 1]) for (let i = 0; i < (w > 1.8 ? 2 : 1); i++) box(i ? (o.pillow2 || T.sand) : o.pillow, 0.44, 0.44, 0.15, s * (inner / 2 - 0.23 - i * 0.3), 0.67, -d / 2 + 0.38 + i * 0.09, 0.07, { rx: -0.28, rz: s * (0.1 + i * 0.22) });
    };
    // a small boat's settee: cushions on a moulded locker; back: 0 for none
    c.bench = function (w, d, h, back) {
      const n = Math.max(1, Math.round(w / 0.75)), q = w / n; box([0xeceeef, "gloss"], w, h - 0.09, d, 0, (h - 0.09) / 2, 0, 0.025); box(T.black, w - 0.06, 0.05, 0.008, 0, 0.03, d / 2);
      for (let i = 0; i < n; i++) { const x = -w / 2 + q * (i + 0.5); box("hole", q - 0.1, h - 0.22, 0.004, x, h / 2 - 0.03, d / 2); box([0xeceeef, "gloss"], q - 0.112, h - 0.232, 0.01, x, h / 2 - 0.03, d / 2 + 0.002, 0.004); b.lathe("chrome", [[0.02, 0], [0.02, 0.006], [0, 0.007]], x, h - 0.17, d / 2 + 0.006, "z", { seg: 10 }); box(T.ivory, q - 0.012, 0.11, d - 0.01, x, h - 0.055, 0.005, 0.042); box(T.navy, q - 0.03, 0.008, d + 0.004, x, h - 0.055, 0.005); if (back) { box(T.ivory, q - 0.014, back, 0.1, x, h + back / 2 + 0.005, -d / 2 + 0.06, 0.042, { rx: -0.13 }); box(T.navy, q - 0.03, 0.008, 0.106, x, h + back * 0.72, -d / 2 + 0.04, 0, { rx: -0.13 }); } }
    };
    // a teak lounger, its head to the back and raised; the cushion's middle is 0.36 up
    c.lounger = function (F) {
      for (const s of [-1, 1]) { b.bar(T.teak, [s * 0.34, 0.24, -1], [s * 0.34, 0.24, 1], 0.075, 0.035, 0.008); for (const z of [-0.72, 0.78]) b.bar(T.teak, [s * 0.34, 0, z], [s * 0.34, 0.24, z], 0.05, 0.05, 0.008); if (!few()) b.cyl(T.black, 0.07, 0.03, s * 0.385, 0.07, -0.72, "x", { seg: 14 }); }
      const m = few() ? 6 : 12; for (let i = 0; i < m; i++) box(T.teak, 0.7, 0.018, 1.25 / m * 0.7, 0, 0.262, -0.24 + 1.25 * (i + 0.5) / m, 0); box(T.linen, 0.68, 0.085, 1.27, 0, 0.317, 0.38, 0.036); box(F || T.navy, 0.69, 0.006, 1.2, 0, 0.32, 0.38, 0); b.push(0, 0.29, -0.25, 0.62); box(T.teak, 0.66, 0.02, 0.76, 0, 0, -0.38, 0.004); box(T.linen, 0.68, 0.085, 0.78, 0, 0.052, -0.39, 0.036); b.limb(F || T.navy, [-0.26, 0.13, -0.68], [0.26, 0.13, -0.68], 0.062, 0.062, 12); b.pop();
      box(F || T.navy, 0.34, 0.05, 0.24, 0.06, 0.385, 0.8, 0.02, { ry: 0.12 });
    };
    // a pedestal armchair for a table
    c.chair = function (F, G) { G = G || "gold"; box(F, 0.48, 0.11, 0.48, 0, 0.455, 0.01, 0.045); box(F, 0.44, 0.44, 0.085, 0, 0.78, -0.235, 0.038, { rx: -0.14 }); for (const s of [-1, 1]) { b.tube(G, [[s * 0.2, 0.4, 0.13], [s * 0.265, 0.52, 0.16], [s * 0.265, 0.645, 0.08], [s * 0.25, 0.66, -0.2]], 0.012, { n: 6, seg: 5 }); box(F, 0.055, 0.04, 0.24, s * 0.263, 0.668, -0.04, few() ? 0 : 0.018); } b.lathe(G, [[0.2, 0], [0.2, 0.012], [0.05, 0.035], [0.03, 0.06], [0.03, 0.36], [0.13, 0.4]], 0, 0, 0, "y", { seg: 14 }); };
    c.stool = function (h, F) {
      b.lathe("chrome", [[0.2, 0], [0.2, 0.012], [0.05, 0.032], [0.028, 0.05], [0.028, h - 0.1]], 0, 0, 0, "y", { seg: 16 }); b.torus("chrome", 0.15, 0.011, 0, h * 0.36, 0, "y", { seg: 18 }); for (const s of [-1, 1]) b.rod("chrome", [0, h * 0.36, 0], [s * 0.15, h * 0.36, 0], 0.009, 0.009, 6);
      b.lathe(F || T.cognac, [[0, h - 0.1], [0.165, h - 0.1], [0.19, h - 0.075], [0.195, h - 0.04], [0.175, h - 0.01], [0.1, h], [0, h + 0.002]], 0, 0, 0, "y", { seg: 18 });
    };

    // ---- TABLES AND WHAT IS ON THEM --------------------------------------
    const slab = (F, w, d, y0, t, p) => b.loft(F, [[y0, w / 2 - 0.022, d / 2 - 0.022, 0, p || 7], [y0 + t * 0.45, w / 2, d / 2, 0, p || 7], [y0 + t - 0.006, w / 2, d / 2, 0, p || 7], [y0 + t, w / 2 - 0.007, d / 2 - 0.007, 0, p || 7]], { seg: 22 });
    c.lamp = function (x, y, z, k) {
      b.push(x, y, z, 0, 0, 0, k || 1); b.lathe("gold", [[0.075, 0], [0.075, 0.014], [0.016, 0.05], [0.034, 0.14], [0.012, 0.23], [0.008, 0.31]], 0, 0, 0, "y", { seg: 10 });
      b.lathe("glow", [[0.165, 0.27], [0.12, 0.47]], 0, 0, 0, "y", { seg: 16 }); b.lathe("glow", [[0.12, 0.47], [0.165, 0.27]], 0, 0, 0, "y", { seg: 16 }); b.pop();
    };
    c.books = function (x, y, z, n, s) { for (let i = 0, h = y; i < n; i++) { const t = 0.022 + hash(i, s) * 0.02, w = 0.27 - i * 0.03; box([SPINES[(s + i * 3) % 8], "side"], w, t, w * 0.74, x, h + t / 2, z, 0.003, { ry: (hash(s, i) - 0.5) * 0.5 }); h += t; } };
    c.bowl = function (x, y, z, r, fruit) {
      b.lathe(T.china, [[0, 0.006], [r * 0.35, 0.006], [r * 0.36, 0], [r * 0.42, 0], [r * 0.72, r * 0.2], [r, r * 0.52], [r * 0.97, r * 0.53], [r * 0.68, r * 0.24], [0, r * 0.13]], x, y, z, "y", { seg: 14 });
      if (fruit) for (let i = 0; i < 5; i++) b.ball([fruit, "side"], r * 0.3, x + Math.cos(i * 1.26) * r * (i ? 0.45 : 0), y + r * (i ? 0.44 : 0.62), z + Math.sin(i * 1.26) * r * (i ? 0.45 : 0), { seg: 8, rows: 5 });
    };
    // an orchid in a white pot
    c.orchid = function (x, y, z) {
      b.lathe(T.china, [[0, 0], [0.05, 0], [0.065, 0.09], [0.055, 0.08], [0, 0.08]], x, y, z, "y", { seg: 10 }); for (let i = 0; i < 5; i++) { b.push(x, y + 0.08, z, 0, i * 1.257); b.raw(T.leaf, [0, 0, 0, 0.02, 0.045, 0.07, 0, 0.03, 0.18, 0, 0, 0, 0, 0.03, 0.18, -0.02, 0.045, 0.07], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]); b.pop(); }
      for (const s of [-1, 1]) { b.tube([0x4a5a2c, "side"], [[x, y + 0.08, z], [x + s * 0.03, y + 0.26, z], [x + s * 0.1, y + 0.4, z + 0.02], [x + s * 0.19, y + 0.42, z + 0.03]], 0.004, { n: 6, seg: 4 }); for (let i = 0; i < 4; i++) { const t = i / 3; b.ball([0xf4eef2, "side"], 0.027, x + s * (0.07 + t * 0.12), y + 0.375 + Math.sin(t * 2.4) * 0.045, z + 0.03, { seg: 6, rows: 4, s: [1, 0.9, 0.45] }); } }
    };
    c.lowtable = function (w, d, s) {
      box(T.black, w * 0.5, 0.05, d * 0.5, 0, 0.025, 0); b.loft(T.walnut, [[0.05, w * 0.28, d * 0.28, 0, 6], [0.3, w * 0.2, d * 0.22, 0, 6], [0.355, w * 0.34, d * 0.34, 0, 6]], { seg: 24 }); slab(T.teak, w, d, 0.355, 0.05); b.loft("gold", [[0.366, w / 2 + 0.002, d / 2 + 0.002, 0, 7], [0.374, w / 2 + 0.002, d / 2 + 0.002, 0, 7]], { seg: 22, open: true });
      c.books(-w * 0.27, 0.405, 0.03, 3, s || 1); if (w > 1) { c.bowl(w * 0.24, 0.405, 0, 0.15, (s || 0) % 2 ? 0xe3bd2e : 0x6f9c3a); c.orchid(0.02, 0.405, -0.05); }
    };
    c.sidetable = function (r, h, lamp) { b.lathe("gold", [[r * 0.62, 0], [r * 0.62, 0.012], [0.03, 0.03], [0.014, 0.06], [0.014, h - 0.03]], 0, 0, 0, "y", { seg: 16 }); b.lathe(T.walnut, [[0, h - 0.03], [r - 0.012, h - 0.03], [r, h - 0.018], [r, h - 0.006], [r - 0.008, h], [0, h]], 0, 0, 0, "y", { seg: 22 }); if (lamp) c.lamp(0, h, 0); };
    const glass = (x, y, z) => b.lathe([0xd7e2e6, "gloss"], few() ? [[0.03, 0], [0.004, 0.012], [0.004, 0.075], [0.034, 0.12], [0.028, 0.175]] : [[0.032, 0], [0.005, 0.008], [0.004, 0.075], [0.032, 0.105], [0.035, 0.135], [0.028, 0.175]], x, y, z, "y", { seg: 8 });
    c.setting = function (x, y, z, yaw) {
      b.push(x, y, z, 0, yaw); b.lathe(T.china, [[0.14, 0.017], [0.085, 0.004], [0, 0.004]].reverse(), 0, 0, 0, "y", { seg: 16 }); b.lathe(T.china, [[0.085, 0], [0.141, 0.016]], 0, 0, 0, "y", { seg: 16 });
      if (!few()) { b.lathe("gold", [[0.125, 0.0148], [0.133, 0.0168]], 0, 0, 0, "y", { seg: 16 }); box(T.linen, 0.07, 0.022, 0.13, 0, 0.018, 0); for (const q of [-0.185, 0.185]) box("chrome", 0.013, 0.003, 0.19, q, 0.0025, 0); glass(0.17, 0, -0.17); }
      b.pop();
    };
    // a long table along x. set: places a side; sides: [1] laid on the front only, [-1, 1] on both
    c.table = function (w, d, o) {
      o = o || {}; const h = 0.75; slab(o.top || T.walnutL, w, d, h - 0.045, 0.045, 9); b.loft("gold", [[h - 0.034, w / 2 + 0.002, d / 2 + 0.002, 0, 9], [h - 0.027, w / 2 + 0.002, d / 2 + 0.002, 0, 9]], { seg: 22, open: true }); box(T.walnut, w * 0.8, 0.06, d * 0.7, 0, h - 0.075, 0, 0.01);
      for (const x of w > 1.7 ? [-w * 0.3, w * 0.3] : [0]) { b.push(x, 0, 0); const k = Math.min(1, d / 0.9, w / 0.9); b.loft("gold", [[0, 0.3 * k, 0.2 * k, 0, 7], [0.012, 0.3 * k, 0.2 * k, 0, 7], [0.018, 0.29 * k, 0.19 * k, 0, 7]], { seg: 24 }); b.loft(T.walnut, [[0.018, 0.17 * k, 0.11 * k, 0, 5], [0.3, 0.1 * k, 0.07 * k, 0, 4], [h - 0.1, 0.24 * k, 0.15 * k, 0, 5]], { seg: 20 }); b.pop(); }
      if (o.set) { for (let i = 0; i < o.set; i++) for (const s of o.sides || [1]) c.setting(((i + 0.5) / o.set - 0.5) * w, h, s * (d / 2 - 0.22), s > 0 ? 0 : PI); c.orchid(0, h, 0); for (const s of w > 1.9 ? [-1, 1] : []) { b.lathe("gold", [[0.045, 0], [0.045, 0.008], [0.012, 0.02], [0.012, 0.1], [0.022, 0.115], [0.022, 0.12]], s * w * 0.22, h, 0, "y", { seg: 12 }); b.cyl(T.linen, 0.0105, 0.2, s * w * 0.22, h + 0.22, 0, "y", { seg: 10 }); } }
    };
    c.pendant = function (x, y, z, drop) { b.push(x, y, z); b.lathe("gold", [[0, 0], [0.06, 0], [0.06, -0.012], [0.02, -0.028], [0, -0.028]].reverse(), 0, 0, 0, "y", { seg: 14 }); b.rod("gold", [0, -0.02, 0], [0, -drop + 0.2, 0], 0.006, 0.006, 6); b.lathe(T.black, [[0.27, -drop], [0.25, -drop + 0.07], [0.17, -drop + 0.16], [0.05, -drop + 0.205], [0, -drop + 0.21]], 0, 0, 0, "y", { seg: 24 }); b.lathe("glow", [[0, -drop + 0.03], [0.25, -drop + 0.012]], 0, 0, 0, "y", { seg: 24 }); b.torus("gold", 0.27, 0.007, 0, -drop, 0, "y", { seg: 24, tube: 4 }); b.pop(); };

    // ---- JOINERY ---------------------------------------------------------
    const pull = (x, y, z, l, tall) => { box("gold", tall ? 0.012 : l, tall ? l : 0.012, 0.01, x, y, z + 0.024); if (!few()) for (const t of [-l / 2 + 0.02, l / 2 - 0.02]) box("gold", 0.009, 0.009, 0.022, tall ? x : x + t, tall ? y + t : y, z + 0.01); };
    // a low cabinet with reeded doors; o: h, d, top, F
    c.credenza = function (w, o) {
      o = o || {}; const h = o.h || 0.8, d = o.d || 0.48, F = o.F || T.walnut, n = Math.max(w < 0.7 ? 1 : 2, Math.round(w / 0.62)), q = (w - 0.06) / n, zf = d / 2; box(T.black, w - 0.1, 0.08, d - 0.1, 0, 0.04, -0.02); box(F, w, h - 0.12, d, 0, 0.08 + (h - 0.12) / 2, 0, 0.006); slab(o.top || T.stone, w + 0.04, d + 0.03, h - 0.04, 0.04, 14);
      for (let i = 0; i < n; i++) { const x = -w / 2 + 0.03 + q * (i + 0.5), y = 0.08 + (h - 0.12) / 2, H = h - 0.18; box("hole", q - 0.006, H + 0.012, 0.004, x, y, zf); box(F, q - 0.016, H, 0.012, x, y, zf + 0.006); const m = few() ? 5 : 11, p = (q - 0.05) / m; for (let j = 0; j < m; j++) box(T.walnutL, p * 0.62, H - 0.03, 0.01, x - q / 2 + 0.025 + p * (j + 0.5), y, zf + 0.015); pull(x + (i % 2 ? -1 : 1) * (q / 2 - 0.05), h - 0.2, zf + 0.019, 0.12, true); }
    };
    c.dressed = function (w, y, s) { c.lamp(-w * 0.4, y, 0); c.lamp(w * 0.4, y, 0); c.books(-w * 0.14, y, 0.02, 3, s); c.bowl(w * 0.15, y, 0.02, 0.13); };
    // a book on a shelf: its spine, its head and the side the light falls on
    const book = (F, x0, x1, y0, y1, z) => { const zb = z - 0.19, P = [], N = [], q = (a, b, c, d, n) => { for (const v of [a, b, c, a, c, d]) { P.push(v[0], v[1], v[2]); N.push(n[0], n[1], n[2]); } }; q([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1]); q([x0, y1, z], [x1, y1, z], [x1, y1, zb], [x0, y1, zb], [0, 1, 0]); q([x1, y0, z], [x1, y0, zb], [x1, y1, zb], [x1, y1, z], [1, 0, 0]); b.raw(F, P, N); };
    // shelves of books from the sole up, brass rails across them against the sea
    c.bookcase = function (w, h, s) {
      const d = 0.34, n = Math.max(1, Math.round(w / 0.95)), q = w / n, y0 = 0.62, rows = Math.max(2, Math.round((h - y0 - 0.1) / 0.36)), sh = (h - y0 - 0.08) / rows; box(T.walnut, w, h, 0.03, 0, h / 2, -d / 2 + 0.015); for (let i = 0; i <= n; i++) box(T.walnut, 0.035, h, d, -w / 2 + 0.0175 + (w - 0.035) * i / n, h / 2, 0, 0.004); box(T.walnut, w + 0.04, 0.07, d + 0.03, 0, h - 0.035, 0.012, 0.01); box(T.black, w - 0.04, 0.07, d - 0.06, 0, 0.035, 0);
      for (let i = 0; i < n; i++) { const x = -w / 2 + q * (i + 0.5); for (const s2 of [-1, 1]) { box(T.walnutL, q / 2 - 0.035, y0 - 0.15, 0.018, x + s2 * (q / 4 - 0.005), 0.08 + (y0 - 0.13) / 2, d / 2 - 0.01, 0.005); pull(x + s2 * 0.04, y0 * 0.62, d / 2, 0.11, true); } }
      for (let r = 0; r < rows; r++) { const y = y0 + r * sh; box(T.walnutL, w - 0.03, 0.026, d - 0.01, 0, y - 0.013, 0, 0.003); b.rod("gold", [-w / 2 + 0.03, y + 0.07, d / 2 - 0.02], [w / 2 - 0.03, y + 0.07, d / 2 - 0.02], 0.005, 0.005, 6);
        for (let i = 0; i < n; i++) {
          let x = -w / 2 + q * i + 0.04; const end = x + q - 0.09, alt = (i + r * 2 + (s || 0)) % 5; if (alt === 1) { c.bowl(x + q * 0.4, y, 0, 0.13); continue; } if (alt === 4) { box(T.black, 0.12, 0.03, 0.09, x + q * 0.42, y + 0.015, 0, 0.004); b.plate(T.teak, [[-0.02, 0.05], [0.02, 0.05], [0.03, 0.075], [-0.03, 0.075]], x + q * 0.42, 0.18, { bevel: 0.004 }); for (const k of [-1, 1]) { b.push(x + q * 0.42 + k * 0.004, y, 0, 0, PI / 2); b.plate(T.linen, k > 0 ? [[0.004, 0.085], [0.075, 0.085], [0.004, 0.24]] : [[-0.004, 0.085], [-0.06, 0.085], [-0.004, 0.2]], 0, 0.003, { bevel: 0 }); b.pop(); } c.books(end - 0.17, y, 0, 3, i + r); continue; }
          for (let j = 0; x < end; j++) { const t = (few() ? 0.09 : 0.036) + hash(j + i * 31, r + (s || 0) * 7) * 0.032, H = Math.min(sh - 0.05, 0.2 + hash(j, i + r * 5) * 0.1); if (x + t > end) break; book([SPINES[(hash(j * 3 + r, i + (s || 0)) * 8) | 0], "side"], x, x + t - 0.003, y, y + H, 0.115 - hash(j, r) * 0.02); x += t; } } }
    };
    c.wardrobe = function (w, h, mirrorAt) {
      const d = 0.56, n = Math.max(2, Math.round(w / 0.56)), q = (w - 0.04) / n; box(T.black, w - 0.06, 0.08, d - 0.06, 0, 0.04, -0.02); box(T.walnut, w, h - 0.08, d, 0, 0.08 + (h - 0.08) / 2, 0, 0.006); box(T.walnutL, w + 0.03, 0.05, d + 0.03, 0, h - 0.025, 0.01, 0.01);
      for (let i = 0; i < n; i++) { const x = -w / 2 + 0.02 + q * (i + 0.5), H = h - 0.2, y = 0.1 + H / 2, z = d / 2; box("hole", q - 0.004, H + 0.01, 0.004, x, y, z); box(T.walnut, q - 0.012, H, 0.018, x, y, z + 0.008, 0.004); if (i === mirrorAt) { box("gold", q - 0.09, H - 0.09, 0.006, x, y, z + 0.018); box(T.mirror, q - 0.106, H - 0.106, 0.006, x, y, z + 0.0205); } else { const m = few() ? 7 : 17, u = (H - 0.14) / m; for (let j = 0; j < m; j++) box(T.walnutL, q - 0.12, u * 0.7, 0.012, x, y - H / 2 + 0.07 + u * (j + 0.5), z + 0.02, 0, { rx: -0.45 }); } pull(x + (i % 2 ? -1 : 1) * (q / 2 - 0.03), h * 0.47, z + 0.018, 0.22, true); }
    };
    // a dressing table and its lit round glass; also a writing desk (o.desk: a monitor and a lamp)
    c.vanity = function (w, o) {
      o = o || {}; const h = 0.76, d = 0.5; slab(T.stone, w, d, h - 0.03, 0.03, 12); box(T.walnut, w - 0.05, 0.13, d - 0.05, 0, h - 0.095, 0, 0.006); for (const s of [-1, 1]) { box(T.walnutL, w / 2 - 0.06, 0.1, 0.012, s * (w / 4 - 0.01), h - 0.095, d / 2 - 0.02, 0.004); pull(s * (w / 4 - 0.01), h - 0.095, d / 2 - 0.014, 0.12); for (const e of [-1, 1]) b.rod("gold", [s * (w / 2 - 0.05), h - 0.15, e * (d / 2 - 0.06)], [s * (w / 2 - 0.04), 0, e * (d / 2 - 0.045)], 0.014, 0.01, 8, true); }
      if (o.desk) { c.monitor(o.desk, 0, h, -0.08, 0.56, 0.32); c.lamp(-w / 2 + 0.2, h, -0.06); c.books(w / 2 - 0.22, h, 0, 3, 5); }
      else { b.cyl(T.mirror, 0.36, 0.012, 0, 1.32, -d / 2 + 0.02, "z", { seg: 34 }); b.torus("glow", 0.375, 0.014, 0, 1.32, -d / 2 + 0.025, "z", { seg: 34, tube: 6 }); c.bowl(w * 0.32, h, 0, 0.09); for (let i = 0; i < 3; i++) b.lathe(BOTTLE[i + 2 - (i > 1 ? 2 : 0)], [[0, 0], [0.022, 0], [0.024, 0.05 + i * 0.012], [0.008, 0.062 + i * 0.012], [0.008, 0.08 + i * 0.012], [0, 0.08 + i * 0.012]], -w * 0.3 + i * 0.07, h, -0.06, "y", { seg: 10 }); }
    };
    c.monitor = function (name, x, y, z, w, h) { b.push(x, y, z); b.loft("alloy", [[0, 0.12, 0.08, 0, 5], [0.008, 0.12, 0.08, 0, 5], [0.012, 0.11, 0.07, 0, 5]], { seg: 20 }); b.bar("alloy", [0, 0.01, -0.03], [0, h * 0.5 + 0.08, -0.03], 0.05, 0.014, 0.004); box(T.black, w + 0.02, h + 0.02, 0.022, 0, 0.09 + h / 2, 0, 0.007); c.picture(name, w, h, 0, 0.09 + h / 2, 0.0125); b.pop(); };

    // ---- THE BAR ---------------------------------------------------------
    c.bottles = function (x0, x1, y, z, s) {
      const p = few() ? 0.24 : 0.13; for (let x = x0 + 0.06, i = 0; x < x1 - 0.04; x += p, i++) { const F = BOTTLE[(hash(i, s) * 5) | 0], r = 0.036 + (i % 3) * 0.005, H = 0.25 + hash(s, i) * 0.07; b.lathe(F, i % 3 === 1 ? [[r, 0], [r, H * 0.5], [r * 0.4, H * 0.64], [0.012, H * 0.9]] : [[r, 0], [r * 1.05, H * 0.6], [0.013, H * 0.76], [0.013, H * 0.9]], x, y, z, "y", { seg: 8 }); b.lathe(i % 2 ? "gold" : T.black, [[0.015, H * 0.89], [0.015, H], [0, H]], x, y, z, "y", { seg: 6 }); if (!few()) b.lathe([[0xeadfc4, 0x1d2a3a, 0xa33226][i % 3], "side"], [[r * 1.055, H * 0.16], [r * 1.07, H * 0.42]], x, y, z, "y", { seg: 8 }); }
    };
    c.backbar = function (w, h, s) {
      c.at(0, 0, 0.07, 0, () => c.credenza(w, { h: 0.92, d: 0.44 })); box(T.walnut, w, h - 0.92, 0.03, 0, (h + 0.92) / 2, -0.135); box(T.mirror, w - 0.16, h - 1.12, 0.006, 0, (h + 0.92) / 2, -0.117); for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) box(T.walnut, 0.06, h - 0.92, 0.28, x, (h + 0.92) / 2, 0.005, 0.006); box(T.walnut, w, 0.1, 0.3, 0, h - 0.05, 0.015, 0.008);
      for (let r = 0; r < 3; r++) { const y = 0.92 + r * 0.38; if (y + 0.36 > h) break; if (r) { box(T.stone, w - 0.12, 0.018, 0.22, 0, y - 0.009, 0, 0.004); box("glow", w - 0.2, 0.006, 0.012, 0, y - 0.022, 0.085); } if (r === 1 && !few()) for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.14) glass(x, y, 0.02); else c.bottles(-w / 2 + 0.09, w / 2 - 0.09, y, r ? 0.01 : -0.03, (s || 0) + r); }
    };
    c.counter = function (w, F) {
      const h = 1.08, d = 0.56; box(T.black, w - 0.08, 0.1, d - 0.1, 0, 0.05, -0.03); box(T.walnut, w, h - 0.14, d, 0, 0.1 + (h - 0.14) / 2, 0, 0.006); slab(T.stone, w + 0.1, d + 0.16, h - 0.045, 0.045, 14); const n = Math.max(3, Math.round(w / (few() ? 0.4 : 0.2))), q = (w - 0.06) / n; for (let i = 0; i < n; i++) box(F || T.cognac, q - 0.006, h - 0.34, 0.05, -w / 2 + 0.03 + q * (i + 0.5), 0.6, d / 2 + 0.018, 0.022);
      b.rod("gold", [-w / 2, 0.2, d / 2 + 0.16], [w / 2, 0.2, d / 2 + 0.16], 0.02, 0.02, 10, true); for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) b.rod("gold", [x, 0.2, d / 2 + 0.16], [x, 0.2, d / 2], 0.012, 0.012, 8); box("glow", w - 0.1, 0.008, 0.014, 0, h - 0.055, d / 2 + 0.03);
      b.lathe("chrome", [[0, 0], [0.042, 0], [0.046, 0.12], [0.036, 0.16], [0.02, 0.19], [0.02, 0.21], [0, 0.215]], -w * 0.3, h, 0, "y", { seg: 14 }); c.bowl(w * 0.3, h, 0, 0.13, 0xe3bd2e); for (let i = 0; i < 3; i++) glass(-w * 0.08 + i * 0.1, h, 0.06);
    };

    // ---- BERTHS ----------------------------------------------------------
    // its head to the back; hw: how wide the headboard runs
    c.berth = function (w, l, F, hw, y1) {
      const z0 = -l / 2; hw = hw || w + 1.3; y1 = y1 || 1.06; box(T.black, w - 0.1, 0.07, l - 0.12, 0, 0.035, 0); box(T.walnut, w, 0.27, l - 0.02, 0, 0.205, 0, 0.012); for (const s of [-1, 1]) { box(T.walnutL, w / 2 - 0.06, 0.18, 0.014, s * (w / 4 - 0.01), 0.2, l / 2 - 0.006, 0.004); pull(s * (w / 4 - 0.01), 0.2, l / 2, 0.16); }
      box(T.ivory, w - 0.02, 0.25, l - 0.06, 0, 0.455, 0, 0.06); box(T.linen, w + 0.05, 0.13, l * 0.66, 0, 0.56, l * 0.17 - 0.02, 0.05); box(T.linen, w + 0.06, 0.15, 0.3, 0, 0.565, -l * 0.115, 0.055); box(F, w + 0.08, 0.15, 0.62, 0, 0.562, l * 0.29, 0.05); for (const z of [-0.24, 0.24]) box("gold", w * 0.96, 0.004, 0.012, 0, 0.638, l * 0.29 + z);
      for (const s of [-1, 1]) { const q = w / 2 - 0.09; box(T.linen, q, 0.2, 0.46, s * (w / 4), 0.71, z0 + 0.25, 0.085, { rx: -0.75 }); box(T.linen, q * 0.96, 0.18, 0.42, s * (w / 4), 0.69, z0 + 0.42, 0.08, { rx: -0.6 }); box(F, 0.46, 0.15, 0.4, s * (w / 4 - 0.03), 0.7, z0 + 0.6, 0.068, { rx: -0.62, rz: s * 0.05 }); }
      box(T.walnut, hw, y1, 0.05, 0, y1 / 2, z0 - 0.045, 0.008); b.rod("gold", [-hw / 2, y1 + 0.004, z0 - 0.045], [hw / 2, y1 + 0.004, z0 - 0.045], 0.012, 0.012, 8, true); const n = Math.round(hw / (few() ? 0.42 : 0.21)), p = (hw - 0.05) / n; for (let i = 0; i < n; i++) box(F, p - 0.004, y1 - 0.42, 0.075, -hw / 2 + 0.025 + p * (i + 0.5), 0.4 + (y1 - 0.42) / 2, z0 + 0.005, 0.034);
    };
    c.nightstand = function (w) { const h = 0.52, d = 0.44; box(T.black, w - 0.06, 0.06, d - 0.06, 0, 0.03, 0); box(T.walnut, w, h - 0.09, d, 0, 0.06 + (h - 0.09) / 2, 0, 0.008); slab(T.stone, w + 0.02, d + 0.02, h - 0.03, 0.03, 12); for (const y of [0.17, 0.375]) { box(T.walnutL, w - 0.04, 0.185, 0.012, 0, y, d / 2 + 0.003, 0.004); pull(0, y + 0.03, d / 2 + 0.009, 0.12); } c.lamp(0, h, -0.03, 0.9); };

    // ---- WALLS, SOLE, OVERHEAD -------------------------------------------
    // panelling on a bulkhead whose face is at z 0: the wall itself is o.t thick behind it
    c.panelling = function (w, h, F) { const n = Math.max(1, Math.round(w / 0.85)), q = w / n; box(T.black, w, 0.09, 0.014, 0, 0.045, 0.006); for (let i = 0; i < n; i++) box(F && i % 2 === (n > 2 ? 1 : 0) ? F : T.walnutL, q - 0.022, h - 0.2, 0.024, -w / 2 + q * (i + 0.5), 0.1 + (h - 0.2) / 2, 0.012, 0.007); for (let i = 1; i < n; i++) box("gold", 0.008, h - 0.2, 0.01, -w / 2 + q * i, 0.1 + (h - 0.2) / 2, 0.006); box("gold", w, 0.01, 0.022, 0, 0.096, 0.011); box(T.walnut, w, 0.09, 0.04, 0, h - 0.045, 0.02, 0.008); };
    const frame = (w, h, y, F) => { box(F || "gold", w + 0.09, h + 0.09, 0.03, 0, y, 0.015, 0.008); box(T.linen, w + 0.05, h + 0.05, 0.006, 0, y, 0.031); };
    const light = (w, y) => { b.rod("gold", [0, y, 0], [0, y + 0.03, 0.14], 0.006, 0.006, 6); b.rod("gold", [-w / 2, y + 0.03, 0.14], [w / 2, y + 0.03, 0.14], 0.016, 0.016, 10, true); box("glow", w - 0.02, 0.006, 0.014, 0, y + 0.014, 0.14); };
    // a sea chart on buff paper: two coasts and an island in their shoal water, courses pricked across, a small rose
    const chart = (w, h) => {
      const L = [[[-0.5, -0.5], [-0.5, 0.18], [-0.38, 0.12], [-0.33, -0.02], [-0.22, -0.08], [-0.2, -0.22], [-0.06, -0.3], [-0.02, -0.5]], [[0.5, 0.5], [0.5, -0.12], [0.42, -0.06], [0.4, 0.1], [0.27, 0.16], [0.22, 0.3], [0.1, 0.36], [0.08, 0.5]], [[0.08, -0.1], [0.17, -0.06], [0.22, -0.14], [0.17, -0.24], [0.1, -0.22]]];
      box([0xece4cb, "side"], w, h, 0.003, 0, 0, 0.0015); b.push(0, 0, 0, 0, PI / 2); L.forEach(function (q, i) { const m = [0, 0]; q.forEach((v) => { m[0] += v[0] / q.length; m[1] += v[1] / q.length; }); const g = (k) => q.map((v) => [-Math.max(-0.5, Math.min(0.5, m[0] + (v[0] - m[0]) * k)) * w, Math.max(-0.5, Math.min(0.5, m[1] + (v[1] - m[1]) * k)) * h]); b.plate([0xa9cbd2, "side"], g(i > 1 ? 1.7 : 1.22), -0.0036, 0.0012, { bevel: 0 }); b.plate([0xd3b777, "side"], g(1), -0.0048, 0.0014, { bevel: 0 }); }); b.pop();
      for (const q of [[-0.17, -0.02, 0.05, 0.14], [0.05, 0.14, 0.33, -0.14], [-0.17, -0.02, 0.33, -0.14]]) b.bar([0x9c2f28, "side"], [q[0] * w, q[1] * h, 0.0058], [q[2] * w, q[3] * h, 0.0058], 0.0028, 0.001, 0); for (let i = 1; i < 6; i++) { box([0xa6aba0, "side"], 0.0016, h, 0.0008, (i / 6 - 0.5) * w, 0, 0.0034); if (i < 5) box([0xa6aba0, "side"], w, 0.0016, 0.0008, 0, (i / 5 - 0.5) * h, 0.0034); }
      for (let i = 0; i < 4; i++) { b.push(-w * 0.3, h * 0.3, 0.0062, 0, 0, i * PI / 4); box([0x3b4a55, "side"], i % 2 ? 0.0024 : 0.004, h * (i % 2 ? 0.13 : 0.22), 0.0008, 0, 0, 0); b.pop(); }
    };
    c.chart = function (w, h, y) { frame(w, h, y, T.walnut); b.push(0, y, 0.0335); chart(w, h); b.pop(); light(w * 0.45, y + h / 2 + 0.07); };
    // a chart unrolled on a table's top, its weights, dividers and rule
    c.spread = function () { const y = 0.752; b.push(-0.05, y - 0.001, 0.06, -PI / 2); chart(0.98, 0.7); b.pop(); for (const [x, z] of [[-0.5, -0.24], [0.4, -0.24], [-0.5, 0.36]]) b.cyl("gold", 0.026, 0.022, x, y + 0.012, z, "y", { seg: 14 }); b.push(0.12, y + 0.009, 0.16, 0, 0.5); box([0xe8d9a8, "gloss"], 0.36, 0.004, 0.04, 0, 0, 0); b.pop(); b.bar("steel", [0.3, y + 0.009, 0.2], [0.34, y + 0.012, 0.34], 0.006, 0.004, 0.001); b.bar("steel", [0.38, y + 0.009, 0.21], [0.34, y + 0.012, 0.34], 0.006, 0.004, 0.001); b.limb(T.linen, [-0.4, y + 0.03, -0.36], [0.45, y + 0.03, -0.36], 0.028, 0.028, 10); };
    // the sea at one hour or another: sky, sun, three swells, a sail
    c.seascape = function (w, h, y, s) {
      const P = [[0xf0b877, 0xf8e2ae, 0x2f5f74, 0x24485c, 0x173243], [0xa9c8d6, 0xf7f2dc, 0x4c8f9c, 0x33717f, 0x20505f], [0x33405f, 0xe9e6d2, 0x2a4a66, 0x1e3850, 0x13263a]][s % 3], F = (i) => [P[i], "side"]; frame(w, h, y); box(F(0), w, h, 0.004, 0, y, 0.0345); b.cyl(F(1), h * 0.13, 0.002, -w * 0.2 + (s % 2) * w * 0.38, y + h * 0.14, 0.0378, "z", { seg: 24 });
      for (let i = 0; i < 3; i++) { const L = [[-w / 2, -h / 2]], y0 = h * (-0.06 - i * 0.14), m = few() ? 6 : 14; for (let j = 0; j <= m; j++) L.push([-w / 2 + w * j / m, y0 + Math.sin(j / m * (5 + i * 2.3) + i * 2 + s) * h * 0.022 * (1 + i * 0.6)]); L.push([w / 2, -h / 2]); b.push(0, y, 0.0385 + i * 0.002, 0, PI / 2); b.plate(F(2 + i), L.map((q) => [-q[0], q[1]]), 0, 0.0018, { bevel: 0 }); b.pop(); }
      b.push(w * (s % 2 ? -0.14 : 0.17), y - h * 0.09, 0.0412, 0, PI / 2); const k = h * 0.3; b.plate(T.linen, [[-0.02 * k, 0.12 * k], [-0.62 * k, 0.12 * k], [-0.02 * k, k]], 0, 0.0014, { bevel: 0 }); b.plate([0xc5452f, "side"], [[0.05 * k, 0.12 * k], [0.4 * k, 0.12 * k], [0.05 * k, 0.86 * k]], 0, 0.0014, { bevel: 0 }); b.plate(T.black, [[0.5 * k, 0.09 * k], [0.36 * k, -0.04 * k], [-0.6 * k, -0.04 * k], [-0.7 * k, 0.09 * k]], 0, 0.0014, { bevel: 0 }); b.pop(); light(w * 0.4, y + h / 2 + 0.07);
    };
    // a compass rose inlaid in a brass ring
    c.rose = function (r, y) {
      b.cyl(T.navy, r, 0.012, 0, y, 0.006, "z", { seg: 32 }); b.torus("gold", r, 0.016, 0, y, 0.012, "z", { seg: 32, tube: 5 }); b.lathe("gold", [[r * 0.73, 0], [r * 0.715, 0.001]], 0, y, 0.0128, "z", { seg: 32 }); if (!few()) for (let i = 0; i < 36; i++) { b.push(0, y, 0.0135, 0, 0, i * PI / 18); box("gold", i % 3 ? 0.003 : 0.007, i % 3 ? r * 0.05 : r * 0.1, 0.003, 0, r * (i % 3 ? 0.93 : 0.9), 0); b.pop(); }
      for (const [k, q, n] of [[0.42, 0.075, 1], [0.72, 0.1, 0]]) for (let i = 0; i < 4; i++) { b.push(0, y, 0.0135 + (n ? 0 : 0.004), 0, 0, i * PI / 2 + (n ? PI / 4 : 0)); for (const s of [-1, 1]) { b.push(0, 0, 0, 0, PI / 2); b.plate(s > 0 ? "gold" : T.linen, [[0, 0], [s * r * q, r * q], [0, r * k * 1.25]], 0, 0.004, { bevel: 0 }); b.pop(); } b.pop(); } b.lathe("gold", [[0.05 * r + 0.02, 0], [0.05 * r + 0.014, 0.01], [0, 0.014]], 0, y, 0.018, "z", { seg: 16 });
    };
    c.tv = function (name, w, h, y) { box(T.black, w + 0.03, h + 0.03, 0.04, 0, y, 0.022, 0.008); c.picture(name, w, h, 0, y, 0.0435); };
    c.rug = function (w, d, F, x, z) { box(T.sand, w, 0.007, d, x || 0, 0.0035, z || 0); box(F, w - 0.16, 0.011, d - 0.16, x || 0, 0.0055, z || 0); box(T.sand, w - 0.3, 0.014, d - 0.3, x || 0, 0.007, z || 0); box(F, w - 0.34, 0.017, d - 0.34, x || 0, 0.0085, z || 0); };
    // a carpet down an aisle, bound along both sides
    c.runner = function (w, d, F) { box(T.sand, w, 0.009, d, 0, 0.0045, 0); box(F, w - 0.08, 0.013, d, 0, 0.0065, 0); for (const s of [-1, 1]) box(T.sand, 0.02, 0.016, d, s * (w / 2 - 0.12), 0.008, 0); };
    c.downlight = function (x, y, z) { b.lathe("chrome", [[0.045, -0.004], [0.062, -0.006], [0.064, 0]], x, y, z, "y", { seg: 14 }); b.lathe("glow", [[0, -0.003], [0.046, -0.003]], x, y, z, "y", { seg: 14 }); };
    // curtains drawn back: folds along x, both faces
    c.drape = function (w, h, F) {
      const m = few() ? 8 : Math.round(w / 0.045), pos = [], nor = [], A = (t) => 0.034 * Math.sin(t * m * 1.1), at = (i) => { const t = i / m, e = 0.01, g = (A(t + e) - A(t - e)) / (2 * e * w), l = Math.hypot(g, 1); return [-w / 2 + w * t, A(t), -g / l, 1 / l]; };
      for (let i = 0; i < m; i++) { const p = at(i), q = at(i + 1); for (const s of [1, -1]) for (const v of s > 0 ? [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] : [[p, 0], [q, 1], [q, 0], [p, 0], [p, 1], [q, 1]]) { pos.push(v[0][0], v[1] * h, v[0][1]); nor.push(s * v[0][2], 0, s * v[0][3]); } } b.raw(F || T.linen, pos, nor); b.rod("gold", [-w / 2 - 0.05, h + 0.012, 0], [w / 2 + 0.05, h + 0.012, 0], 0.011, 0.011, 8, true);
    };

    // its meshes (the rooms, what is lit in them, the pictures) hang on a THREE.LOD, so a ship across the harbour is not drawn down to her teaspoons
    c.done = function (root, M, x, y, z, far) {
      const SC = CBZ.screens, G = new THREE.Group(), L = new THREE.LOD(); if (!b.B.size) return; G.position.set(-x, -y, -z); L.position.set(x, y, z); L.name = "cabins";
      b.build(G, { glow: glow(), glass: M.glass() }, { name: "cabins", cast: false });
      if (SC && pics.length) {
        const pos = [], nor = [], uv = [], v = new THREE.Vector3(), n = new THREE.Vector3(), g = new THREE.BufferGeometry();
        for (const [name, w, h, m] of pics) { const q = SC.uv(name); n.set(0, 0, 1).transformDirection(m); for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { v.set((x - 0.5) * w, (y - 0.5) * h, 0).applyMatrix4(m); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(q[0] + (q[2] - q[0]) * x, q[1] + (q[3] - q[1]) * y); } }
        for (const [k, a, z] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2], ["color", new Float32Array(pos.length).fill(1), 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
        g.computeBoundingSphere(); const q = new THREE.Mesh(g, SC.mat()); q.name = "cabin-screens"; G.add(q); pics.length = 0;
      }
      L.addLevel(G, 0); L.addLevel(new THREE.Object3D(), far); root.add(L);
    };
    return c;
  };
  CBZ.cabin.T = T;
})();
