/* ============================================================
   world/cabinkit.js: WHAT FURNISHES A SHIP'S CABIN. Sofas, berths, tables, a bar, bookcases, wardrobes, panelling, lamps,
   drawn into one bag of city/machinekit.js, so every room aboard is one mesh, its lamps a second, its screens a third.

     const c = CBZ.cabin();                    a bag of its own, or CBZ.cabin(bag): a boat's (no lamps in that one)
     c.at(x, y, z, yaw, () => { ... })         a frame: y the sole, back -z, front +z, its width along x
     c.sofa(w, o)  c.lowtable(w, d)  c.berth(w, l, F) ...    each stands at the frame's origin
     CBZ.cabin.rooms(root, M, x, y, z, far, function* (c) { ... })
                                               a stretch of a big ship's rooms, drawn when somebody comes within far metres of x, y, z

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
    /* a box with its edges rounded by r. o.hide: the faces nobody sees and their edges are left out (l r t b f k: left, right, top, bottom,
       front, back); six rounded faces are 44 triangles, a cushion's two are 20. A phone rounds only what is soft (r 0.04 and over). */
    const FACES = { r: [0, 1], l: [0, -1], t: [1, 1], b: [1, -1], f: [2, 1], k: [2, -1] };
    const box = (F, w, h, d, x, y, z, r, o) => {
      const W = [w / 2, h / 2, d / 2], hid = o && o.hide || "", up = [[1, 1], [1, 1], [1, 1]], pos = [], nor = []; r = !r || r < (few() ? 0.04 : 0.0025) ? 0 : Math.min(r, W[0] * 0.9, W[1] * 0.9, W[2] * 0.9); for (const k of hid) up[FACES[k][0]][FACES[k][1] > 0 ? 1 : 0] = 0;
      const on = (a, s) => up[a][s > 0 ? 1 : 0], pt = (s, a) => { const v = [0, 0, 0], n = [0, 0, 0]; for (let k = 0; k < 3; k++) v[k] = s[k] * (k === a || !on(k, s[k]) ? W[k] : W[k] - r); n[a] = s[a]; return [v, n]; };
      const tri = (A, B, C) => { const [a, b1, c1] = [A[0], B[0], C[0]], ux = b1[0] - a[0], uy = b1[1] - a[1], uz = b1[2] - a[2], vx = c1[0] - a[0], vy = c1[1] - a[1], vz = c1[2] - a[2], N = (k) => A[1][k] + B[1][k] + C[1][k]; for (const q of (uy * vz - uz * vy) * N(0) + (uz * vx - ux * vz) * N(1) + (ux * vy - uy * vx) * N(2) < 0 ? [A, C, B] : [A, B, C]) { pos.push(q[0][0], q[0][1], q[0][2]); nor.push(q[1][0], q[1][1], q[1][2]); } };
      const quad = (A, B, C, D) => { tri(A, B, C); tri(A, C, D); }, S = (a, sa, i, si, j, sj) => { const v = [0, 0, 0]; v[a] = sa; v[i] = si; v[j] = sj; return v; };
      for (let a = 0; a < 3; a++) { const i = (a + 1) % 3, j = (a + 2) % 3; for (const sa of [-1, 1]) if (on(a, sa)) { quad(pt(S(a, sa, i, -1, j, -1), a), pt(S(a, sa, i, 1, j, -1), a), pt(S(a, sa, i, 1, j, 1), a), pt(S(a, sa, i, -1, j, 1), a)); if (r) for (const si of [-1, 1]) if (on(i, si)) quad(pt(S(a, sa, i, si, j, -1), a), pt(S(a, sa, i, si, j, 1), a), pt(S(a, sa, i, si, j, 1), i), pt(S(a, sa, i, si, j, -1), i)); } }
      if (r) for (let k = 0; k < 8; k++) { const v = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; if (on(0, v[0]) && on(1, v[1]) && on(2, v[2])) tri(pt(v, 0), pt(v, 1), pt(v, 2)); }
      b.push(x, y, z, o && o.rx, o && o.ry, o && o.rz); b.raw(F, pos, nor); b.pop();
    };
    const ALL = "lrtbfk", only = (F, side, w, h, d, x, y, z) => box(F, w, h, d, x, y, z, 0, { hide: ALL.replace(side, "") }), front = (F, w, h, x, y, z) => only(F, "f", w, h, 0, x, y, z), lid = (F, w, d, x, y, z) => only(F, "t", w, 0, d, x, y, z);
    // upright ribs side by side, each a half round t deep: reeded doors, buttoned channels; turned a quarter, the slats of a shutter
    const ribs = (F, w, h, n, t, x, y, z, turn) => {
      const p = w / n, pos = [], nor = [], q = (x0, x1, z0, z1, n0, n1) => { for (const [X, Y, Z, N] of [[x0, 0, z0, n0], [x1, 0, z1, n1], [x1, 1, z1, n1], [x0, 0, z0, n0], [x1, 1, z1, n1], [x0, 1, z0, n0]]) { pos.push(X, (Y - 0.5) * h, Z); nor.push(N, 0, Math.sqrt(1 - N * N)); } };
      for (let i = 0; i < n; i++) { const a = -w / 2 + p * i; q(a, a + p / 2, 0, t, -0.85, 0); q(a + p / 2, a + p, t, 0, 0, 0.85); } b.push(x, y, z, 0, 0, turn ? PI / 2 : 0); b.raw(F, pos, nor); b.pop();
    };
    // a flat shape facing +z
    const flat = (F, pts, z) => { const P = pts.map((q) => new THREE.Vector2(q[0], q[1])), pos = [], nor = []; if (THREE.ShapeUtils.area(P) < 0) P.reverse(); for (const t of THREE.ShapeUtils.triangulateShape(P, [])) for (const i of t) { pos.push(P[i].x, P[i].y, z || 0); nor.push(0, 0, 1); } b.raw(F, pos, nor); };
    // a bead of eight triangles, shaded round
    const bead = (F, r, x, y, z, k) => { const pos = [], nor = []; for (const a of [-1, 1]) for (const e of [-1, 1]) for (const f of [-1, 1]) for (const q of a * e * f > 0 ? [[a, 0, 0], [0, e, 0], [0, 0, f]] : [[a, 0, 0], [0, 0, f], [0, e, 0]]) { pos.push(q[0] * r, q[1] * r, q[2] * r * (k || 1)); nor.push(q[0], q[1], q[2]); } b.push(x, y, z); b.raw(F, pos, nor); b.pop(); };
    c.at = function (x, y, z, yaw, fn) { b.push(x, y, z, 0, yaw || 0); fn(); b.pop(); };
    // a picture of city/screens.js facing +z, lit from behind
    c.picture = function (name, w, h, x, y, z) { b.push(x, y, z); pics.push([name, w, h, b.M[b.M.length - 1].clone()]); b.pop(); };

    // ---- SEATS -----------------------------------------------------------
    // o: d, F the cover, seat the cushions, pillow, n, legs (stands on brass instead of a plinth)
    c.sofa = function (w, o) {
      o = o || {}; const d = o.d || 0.92, F = o.F || T.navy, S = o.seat || T.ivory, a = 0.15, inner = w - 2 * a, n = o.n || Math.max(1, Math.round(inner / 0.8)), q = inner / n, P = few();
      if (o.legs) for (const s of [-1, 1]) for (const e of [-1, 1]) box("gold", 0.022, 0.12, 0.022, s * (w / 2 - 0.08), 0.06, e * (d / 2 - 0.08), 0, { hide: P ? "tbk" : "tb" }); else box(T.black, w - 0.12, 0.12, d - 0.14, 0, 0.06, -0.02, 0, { hide: "tbk" });
      box(F, w - 0.02, 0.2, d - 0.05, 0, 0.21, 0, 0, { hide: P ? "tbklr" : "tk" }); box(F, w, 0.62, 0.17, 0, 0.44, -d / 2 + 0.085, 0.045, { hide: P ? "bf" : "b" });
      for (const s of [-1, 1]) box(F, a + 0.02, 0.48, d - 0.02, s * (w / 2 - a / 2 - 0.01), 0.36, 0.01, P ? 0 : 0.055, { hide: "bk" });
      for (let i = 0; i < n; i++) { const x = -inner / 2 + q * (i + 0.5); box(S, q - 0.01, 0.17, d - 0.27, x, 0.395, 0.11, 0.05, { hide: P ? "bklr" : "bk" }); box(S, q - 0.015, 0.42, 0.16, x, 0.66, -d / 2 + 0.235, 0.065, { rx: -0.17, hide: "bk" }); }
      if (o.pillow) for (const s of [-1, 1]) for (let i = 0; i < (w > 1.8 && s > 0 && !P ? 2 : 1); i++) if (!P || w > 1.8) box(i ? (o.pillow2 || T.sand) : o.pillow, 0.44, 0.44, 0.15, s * (inner / 2 - 0.23 - i * 0.3), 0.67, -d / 2 + 0.38 + i * 0.09, P ? 0 : 0.07, { rx: -0.28, rz: s * (0.1 + i * 0.22), hide: P ? "kb" : "k" });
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
    // a parasol on its weighted foot, its rim h up
    c.parasol = function (h, F) {
      const r = 1.35, n = few() ? 6 : 8, pos = [], nor = [], H = h + 0.42; b.lathe(T.stone, [[0.27, 0], [0.27, 0.06], [0.05, 0.1]], 0, 0, 0, "y", { seg: 16 }); b.rod(T.teak, [0, 0.06, 0], [0, H + 0.06, 0], 0.026, 0.022, 9, true);
      const V = (i, k) => [Math.cos(i * 2 * PI / n) * r * k, H - 0.42 * k * k, Math.sin(i * 2 * PI / n) * r * k], put = (L, s) => { const [A, B, C] = L, u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(m[0], m[1], m[2]) || 1, e = (m[1] < 0 ? -1 : 1) * s; for (const q of e * m[1] > 0 === s > 0 && m[1] * s > 0 ? L : [A, C, B]) { pos.push(q[0], q[1], q[2]); nor.push(m[0] / l * e, m[1] / l * e, m[2] / l * e); } };
      for (let i = 0; i < n; i++) { const top = [0, H, 0], a = V(i, 0.55), e = V(i + 1, 0.55), f = V(i + 1, 1), g = V(i, 1); for (const s of [1, -1]) { put([top, e, a], s); put([a, e, f], s); put([a, f, g], s); } if (!few()) b.rod(T.teak, [0, H - 0.34, 0], [a[0], a[1] - 0.01, a[2]], 0.008, 0.008, 4); }
      b.raw(F || T.linen, pos, nor);
      for (let i = 0; i < n; i++) { const g = V(i, 1), f = V(i + 1, 1); b.push((g[0] + f[0]) / 2, g[1] - 0.07, (g[2] + f[2]) / 2, 0, PI / 2 - (i + 0.5) * 2 * PI / n); box(F || T.linen, Math.hypot(f[0] - g[0], f[2] - g[2]), 0.15, 0.006, 0, 0, 0, 0, { hide: "tblr" }); b.pop(); }
    };
    /* what stands round a pool on a deck: teak sides, a stone coping, and between it and the water a grating over the channel that takes what runs
       over, a rail either side of the steps at the back end. y 0 is the deck, the water (city/pools.js draws it, floor, steps and all) w by l at y1. */
    c.poolside = function (w, l, y1) {
      const X = w / 2, Z = l / 2, R = 0.4, g = 0.14, y2 = y1 + 0.05, P = few();
      for (const [yaw, half, off] of [[0, X, Z], [PI, X, Z], [PI / 2, Z, X], [-PI / 2, Z, X]]) { const L = half * 2 + (g + R) * 2; b.push(0, 0, 0, 0, yaw);
        box(T.stone, L, 0.055, R, 0, y2 - 0.0275, -off - g - R / 2, 0.018); box(T.teak, L - 0.08, y1, 0.03, 0, y1 / 2, -off - g - R + 0.055, 0, { hide: "tbf" }); if (!P) for (const v of [0.36, 0.7]) only(T.black, "k", L - 0.08, 0.008, 0, 0, y1 * v, -off - g - R + 0.038);
        only([0x1f4f66, "gloss"], "f", half * 2 + g * 2, 0.07, 0, 0, y1, -off - g + 0.001); lid(T.black, half * 2 + g * 2, g, 0, y1 + 0.002, -off - g / 2); for (let i = 0; i < 3; i++) box(T.teak, half * 2 + g * 2, 0.016, 0.03, 0, y1 + 0.02, -off - 0.022 - i * 0.046, 0, { hide: "blr" }); b.pop(); }
      for (const s of [-1, 1]) { b.tube("chrome", [[s * 0.45, y2, -Z - g - 0.24], [s * 0.45, y2 + 0.72, -Z - g - 0.17], [s * 0.45, y2 + 0.84, -Z + 0.05], [s * 0.45, y2 + 0.4, -Z + 0.62], [s * 0.45, y1 - 0.06, -Z + 0.8]], 0.021, { n: 18, seg: 8 }); b.lathe("chrome", [[0.05, 0], [0.045, 0.012], [0.021, 0.014]], s * 0.45, y2, -Z - g - 0.24, "y", { seg: 12 }); }
    };
    // a pedestal armchair for a table
    c.chair = function (F, G) {
      G = G || "gold"; const P = few(); box(F, 0.48, 0.11, 0.48, 0, 0.455, 0.01, P ? 0 : 0.045, { hide: "b" }); box(F, 0.44, 0.44, 0.085, 0, 0.78, -0.235, P ? 0 : 0.038, { rx: -0.14 });
      for (const s of [-1, 1]) { if (P) box(G, 0.02, 0.24, 0.02, s * 0.263, 0.53, 0.06, 0, { hide: "tb" }); else b.tube(G, [[s * 0.2, 0.4, 0.13], [s * 0.265, 0.52, 0.16], [s * 0.265, 0.645, 0.08], [s * 0.25, 0.66, -0.2]], 0.012, { n: 5, seg: 4 }); box(F, 0.055, 0.04, 0.26, s * 0.263, 0.668, -0.05, 0, { hide: "k" }); }
      b.lathe(G, P ? [[0.2, 0], [0.2, 0.012], [0.03, 0.05], [0.03, 0.4]] : [[0.2, 0], [0.2, 0.012], [0.05, 0.035], [0.03, 0.06], [0.03, 0.4]], 0, 0, 0, "y", { seg: 10 });
    };
    c.stool = function (h, F) {
      const P = few(); b.lathe("chrome", [[0.2, 0], [0.2, 0.012], [0.028, 0.045], [0.028, h - 0.1]], 0, 0, 0, "y", { seg: 11 }); if (!P) { b.torus("chrome", 0.15, 0.011, 0, h * 0.36, 0, "y", { seg: 14, tube: 3 }); for (const s of [-1, 1]) b.rod("chrome", [0, h * 0.36, 0], [s * 0.15, h * 0.36, 0], 0.009, 0.009, 4); }
      b.lathe(F || T.cognac, [[0.165, h - 0.1], [0.195, h - 0.05], [0.175, h - 0.008], [0, h]], 0, 0, 0, "y", { seg: 14 });
    };

    // ---- TABLES AND WHAT IS ON THEM --------------------------------------
    const slab = (F, w, d, y0, t, p) => b.loft(F, [[y0, w / 2 - 0.02, d / 2 - 0.02, 0, p || 7], [y0 + t * 0.6, w / 2, d / 2, 0, p || 7], [y0 + t, w / 2 - 0.006, d / 2 - 0.006, 0, p || 7]], { seg: 20 });
    // a stone or timber top on a cabinet: square corners, its back to the wall
    const top = (F, w, d, y0, t) => box(F, w, t, d, 0, y0 + t / 2, 0, 0.009, { hide: "k" });
    c.lamp = function (x, y, z, k) {
      b.push(x, y, z, 0, 0, 0, k || 1); b.lathe("gold", few() ? [[0.07, 0], [0.03, 0.12], [0.008, 0.3]] : [[0.075, 0], [0.018, 0.035], [0.034, 0.14], [0.009, 0.3]], 0, 0, 0, "y", { seg: 8 });
      b.lathe("glow", [[0.165, 0.27], [0.12, 0.47]], 0, 0, 0, "y", { seg: 12 }); if (few()) b.lathe("glow", [[0.12, 0.47], [0, 0.47]], 0, 0, 0, "y", { seg: 12 }); else b.lathe("glow", [[0.12, 0.47], [0.165, 0.27]], 0, 0, 0, "y", { seg: 12 }); b.pop();
    };
    c.books = function (x, y, z, n, s) { for (let i = 0, h = y; i < n; i++) { const t = 0.022 + hash(i, s) * 0.02, w = 0.27 - i * 0.03; box([SPINES[(s + i * 3) % 8], "side"], w, t, w * 0.74, x, h + t / 2, z, 0, { ry: (hash(s, i) - 0.5) * 0.5, hide: "b" }); h += t; } };
    c.bowl = function (x, y, z, r, fruit) {
      b.lathe(T.china, few() ? [[r * 0.35, 0], [r, r * 0.52], [0, r * 0.2]] : [[r * 0.4, 0], [r * 0.72, r * 0.2], [r, r * 0.52], [r * 0.93, r * 0.52], [0, r * 0.13]], x, y, z, "y", { seg: 11 });
      if (fruit) for (let i = 0; i < 4; i++) { const X = x + (i < 3 ? Math.cos(i * 2.09) * r * 0.42 : 0), Y = y + r * (i < 3 ? 0.44 : 0.72), Z = z + (i < 3 ? Math.sin(i * 2.09) * r * 0.42 : 0); if (few()) bead([fruit, "side"], r * 0.42, X, Y, Z); else b.ball([fruit, "side"], r * 0.36, X, Y, Z, { seg: 7, rows: 4 }); }
    };
    // an orchid in a white pot
    c.orchid = function (x, y, z) {
      b.lathe(T.china, [[0.05, 0], [0.065, 0.09], [0, 0.08]], x, y, z, "y", { seg: 9 }); for (let i = 0; i < 5; i++) { b.push(x, y + 0.08, z, 0, i * 1.257); b.raw(T.leaf, [0, 0, 0, 0.02, 0.045, 0.07, 0, 0.03, 0.18, 0, 0, 0, 0, 0.03, 0.18, -0.02, 0.045, 0.07], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]); b.pop(); }
      for (const s of few() ? [1] : [-1, 1]) { b.tube([0x4a5a2c, "side"], [[x, y + 0.08, z], [x + s * 0.03, y + 0.26, z], [x + s * 0.1, y + 0.4, z + 0.02], [x + s * 0.19, y + 0.42, z + 0.03]], 0.004, { n: 5, seg: 3 }); for (let i = 0; i < 4; i++) { const t = i / 3; bead([0xf4eef2, "side"], 0.034, x + s * (0.07 + t * 0.12), y + 0.375 + Math.sin(t * 2.4) * 0.045, z + 0.03, 0.5); } }
    };
    c.lowtable = function (w, d, s) {
      const P = few(); b.loft(T.walnut, [[0, w * 0.27, d * 0.27, 0, 6], [0.28, w * 0.2, d * 0.22, 0, 6], [0.355, w * 0.34, d * 0.34, 0, 6]], { seg: P ? 14 : 16, open: true }); slab(T.teak, w, d, 0.355, 0.05); if (!P) b.loft("gold", [[0.372, w / 2 + 0.002, d / 2 + 0.002, 0, 7], [0.38, w / 2 + 0.002, d / 2 + 0.002, 0, 7]], { seg: 20, open: true });
      c.books(-w * 0.27, 0.405, 0.03, P ? 2 : 3, s || 1); if (w > 1) { c.bowl(w * 0.24, 0.405, 0, 0.15, (s || 0) % 2 ? 0xe3bd2e : 0x6f9c3a); if (!P) c.orchid(0.02, 0.405, -0.05); }
    };
    c.sidetable = function (r, h, lamp) { b.lathe("gold", [[r * 0.62, 0], [r * 0.6, 0.014], [0.014, 0.05], [0.014, h - 0.03]], 0, 0, 0, "y", { seg: 11 }); b.lathe(T.walnut, [[r - 0.012, h - 0.03], [r, h - 0.012], [r - 0.006, h], [r - 0.006, h], [0, h]], 0, 0, 0, "y", { seg: 16 }); if (lamp) c.lamp(0, h, 0); };
    const glass = (x, y, z) => b.lathe([0xd7e2e6, "gloss"], [[0.03, 0], [0.004, 0.012], [0.004, 0.078], [0.034, 0.122], [0.028, 0.175]], x, y, z, "y", { seg: 6 });
    c.setting = function (x, y, z, yaw) {
      b.push(x, y, z, 0, yaw); b.lathe(T.china, [[0.14, 0.017], [0.085, 0.004], [0, 0.004]], 0, 0, 0, "y", { seg: 14 }); if (!few()) { lid("gold", 0.012, 0.19, -0.185, 0.0035, 0); lid("gold", 0.012, 0.19, 0.185, 0.0035, 0); box(T.linen, 0.07, 0.022, 0.13, 0, 0.018, 0, 0, { hide: "b" }); glass(0.17, 0, -0.17); } b.pop();
    };
    // a long table along x. set: places a side; sides: [1] laid on the front only, [-1, 1] on both
    c.table = function (w, d, o) {
      o = o || {}; const h = 0.75, P = few(); slab(o.top || T.walnutL, w, d, h - 0.045, 0.045, 9); if (!P) b.loft("gold", [[h - 0.03, w / 2 + 0.002, d / 2 + 0.002, 0, 9], [h - 0.022, w / 2 + 0.002, d / 2 + 0.002, 0, 9]], { seg: 20, open: true }); box(T.walnut, w * 0.8, 0.06, d * 0.7, 0, h - 0.075, 0, 0, { hide: "tb" });
      for (const x of w > 1.7 ? [-w * 0.3, w * 0.3] : [0]) { b.push(x, 0, 0); const k = Math.min(1, d / 0.9, w / 0.9); box("gold", 0.6 * k, 0.018, 0.4 * k, 0, 0.009, 0, 0, { hide: "b" }); b.loft(T.walnut, [[0.018, 0.17 * k, 0.11 * k, 0, 5], [0.3, 0.1 * k, 0.07 * k, 0, 4], [h - 0.1, 0.24 * k, 0.15 * k, 0, 5]], { seg: 14, open: true }); b.pop(); }
      if (o.set) { for (let i = 0; i < o.set; i++) for (const s of o.sides || [1]) c.setting(((i + 0.5) / o.set - 0.5) * w, h, s * (d / 2 - 0.22), s > 0 ? 0 : PI); c.orchid(0, h, 0); for (const s of w > 1.9 ? [-1, 1] : []) { b.lathe("gold", [[0.045, 0], [0.012, 0.02], [0.012, 0.1], [0.022, 0.12]], s * w * 0.22, h, 0, "y", { seg: 8 }); b.rod(T.linen, [s * w * 0.22, h + 0.12, 0], [s * w * 0.22, h + 0.32, 0], 0.0105, 0.0105, 6, true); } }
    };
    c.pendant = function (x, y, z, drop) { b.push(x, y, z); b.lathe("gold", [[0, -0.024], [0.06, -0.014], [0.06, 0]], 0, 0, 0, "y", { seg: 12 }); b.rod("gold", [0, -0.02, 0], [0, -drop + 0.2, 0], 0.006, 0.006, 4); b.lathe("gold", [[0.268, -drop - 0.006], [0.27, -drop + 0.01]], 0, 0, 0, "y", { seg: 20 }); b.lathe(T.black, [[0.27, -drop + 0.01], [0.25, -drop + 0.075], [0.16, -drop + 0.165], [0, -drop + 0.21]], 0, 0, 0, "y", { seg: 20 }); b.lathe("glow", [[0, -drop + 0.012], [0.266, -drop + 0.002]], 0, 0, 0, "y", { seg: 20 }); b.pop(); };

    // ---- JOINERY ---------------------------------------------------------
    const pull = (x, y, z, l, tall) => { if (!few()) box("gold", tall ? 0.012 : l, tall ? l : 0.012, 0.03, x, y, z + 0.014, 0, { hide: "k" }); };
    // a low cabinet with reeded doors; o: h, d, top, F
    c.credenza = function (w, o) {
      o = o || {}; const h = o.h || 0.8, d = o.d || 0.48, F = o.F || T.walnut, n = Math.max(w < 0.7 ? 1 : 2, Math.round(w / 0.62)), q = (w - 0.06) / n, zf = d / 2, y = 0.08 + (h - 0.12) / 2, H = h - 0.18; box(T.black, w - 0.1, 0.08, d - 0.1, 0, 0.04, -0.02, 0, { hide: "tbk" }); box(F, w, h - 0.12, d, 0, y, 0, 0, { hide: "tbk" }); top(o.top || T.stone, w + 0.04, d + 0.03, h - 0.04, 0.04);
      front("hole", w - 0.05, H + 0.014, 0, y, zf + 0.002); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.03 + q * (i + 0.5); front(F, q - 0.014, H, x, y, zf + 0.012); if (!few()) ribs(T.walnutL, q - 0.05, H - 0.03, Math.round((q - 0.05) / 0.062), 0.011, x, y, zf + 0.0125); pull(x + (i % 2 ? -1 : 1) * (q / 2 - 0.05), h - 0.2, zf + 0.019, 0.12, true); }
    };
    c.dressed = function (w, y, s) { c.lamp(-w * 0.4, y, 0); if (w > 1.3 || !few()) c.lamp(w * 0.4, y, 0); c.books(-w * 0.14, y, 0.02, few() ? 2 : 3, s); c.bowl(w * 0.15, y, 0.02, 0.13); };
    // shelves of books from the sole up, brass rails across them against the sea
    c.bookcase = function (w, h, s) {
      const P = few(), d = 0.34, n = Math.max(1, Math.round(w / 0.95)), q = w / n, y0 = 0.62, rows = Math.max(2, Math.round((h - y0 - 0.1) / 0.36)), sh = (h - y0 - 0.08) / rows; front(T.walnut, w, h - y0, 0, (h + y0) / 2, -d / 2 + 0.03); for (let i = 0; i <= n; i++) box(T.walnut, 0.035, h, d, -w / 2 + 0.0175 + (w - 0.035) * i / n, h / 2, 0, 0, { hide: "tbk" }); box(T.walnut, w + 0.04, 0.07, d + 0.03, 0, h - 0.035, 0.012, 0, { hide: "tk" }); front(T.black, w - 0.04, y0, 0, y0 / 2, d / 2 - 0.02);
      for (let i = 0; i < n; i++) { const x = -w / 2 + q * (i + 0.5); for (const e of [-1, 1]) { front(T.walnutL, q / 2 - 0.035, y0 - 0.15, x + e * (q / 4 - 0.005), 0.08 + (y0 - 0.13) / 2, d / 2 - 0.004); pull(x + e * 0.04, y0 * 0.62, d / 2 - 0.004, 0.11, true); } }
      for (let r = 0; r < rows; r++) { const y = y0 + r * sh; box(T.walnutL, w - 0.03, 0.026, d - 0.01, 0, y - 0.013, 0, 0, { hide: y > 1.5 ? "tklr" : "bklr" }); if (!P) box("gold", w - 0.06, 0.009, 0.009, 0, y + 0.07, d / 2 - 0.02, 0, { hide: "klr" });
        for (let i = 0; i < n; i++) {
          let x = -w / 2 + q * i + 0.04; const end = x + q - 0.09, alt = (i + r * 2 + (s || 0)) % 5; if (alt === 1) { c.bowl(x + q * 0.4, y, 0, 0.13); continue; }
          if (alt === 4) { b.push(x + q * 0.42, y, 0); box(T.black, 0.14, 0.03, 0.08, 0, 0.015, 0, 0, { hide: "bk" }); flat(T.teak, [[-0.075, 0.075], [-0.055, 0.045], [0.05, 0.045], [0.08, 0.075]], 0.01); flat(T.linen, [[0.004, 0.085], [0.075, 0.085], [0.004, 0.24]], 0.008); flat(T.linen, [[-0.004, 0.085], [-0.004, 0.2], [-0.06, 0.085]], 0.008); b.pop(); c.books(end - 0.17, y, 0, 3, i + r); continue; }
          // a book: its spine, and its head where he looks down on it
          for (let j = 0; x < end; j++) { const t = (P ? 0.17 : 0.056) + hash(j + i * 31, r + (s || 0) * 7) * 0.034, H = Math.min(sh - 0.05, 0.2 + hash(j, i + r * 5) * 0.1); if (x + t > end) break; box([SPINES[(hash(j * 3 + r, i + (s || 0)) * 8) | 0], "side"], t - 0.004, H, 0.16, x + t / 2, y + H / 2, 0.035 - hash(j, r) * 0.02, 0, { hide: y + H > 1.45 || P ? "ltrbk" : "lrbk" }); x += t; } } }
    };
    c.wardrobe = function (w, h, mirrorAt) {
      const d = 0.56, n = Math.max(2, Math.round(w / 0.56)), q = (w - 0.04) / n; box(T.black, w - 0.06, 0.08, d - 0.06, 0, 0.04, -0.02, 0, { hide: "tbk" }); box(T.walnut, w, h - 0.08, d, 0, 0.08 + (h - 0.08) / 2, 0, 0, { hide: "bkt" }); box(T.walnutL, w + 0.03, 0.05, d + 0.03, 0, h - 0.025, 0.01, 0, { hide: "kt" }); front("hole", w - 0.03, h - 0.18, 0, 0.1 + (h - 0.2) / 2, d / 2 + 0.002);
      for (let i = 0; i < n; i++) { const x = -w / 2 + 0.02 + q * (i + 0.5), H = h - 0.2, y = 0.1 + H / 2, z = d / 2; box(T.walnut, q - 0.012, H, 0.018, x, y, z + 0.009, 0, { hide: few() ? "ltrbk" : "tbk" }); if (i === mirrorAt) { front("gold", q - 0.09, H - 0.09, x, y, z + 0.02); front(T.mirror, q - 0.106, H - 0.106, x, y, z + 0.0225); } else ribs(T.walnutL, H - 0.14, q - 0.12, few() ? 6 : 16, 0.012, x, y, z + 0.019, true); pull(x + (i % 2 ? -1 : 1) * (q / 2 - 0.03), h * 0.47, z + 0.018, 0.22, true); }
    };
    // a dressing table and its lit round glass; also a writing desk (o.desk: a monitor and a lamp)
    c.vanity = function (w, o) {
      o = o || {}; const h = 0.76, d = 0.5, P = few(); top(T.stone, w, d, h - 0.03, 0.03); box(T.walnut, w - 0.05, 0.13, d - 0.05, 0, h - 0.095, 0, 0, { hide: "tbk" }); for (const s of [-1, 1]) { front(T.walnutL, w / 2 - 0.06, 0.1, s * (w / 4 - 0.01), h - 0.095, d / 2 - 0.021); pull(s * (w / 4 - 0.01), h - 0.095, d / 2 - 0.02, 0.12); for (const e of [-1, 1]) b.rod("gold", [s * (w / 2 - 0.05), h - 0.15, e * (d / 2 - 0.06)], [s * (w / 2 - 0.04), 0, e * (d / 2 - 0.045)], 0.014, 0.01, 5); }
      if (o.desk) { c.monitor(o.desk, 0, h, -0.08, 0.56, 0.32); c.lamp(-w / 2 + 0.2, h, -0.06); c.books(w / 2 - 0.22, h, 0, 3, 5); return; }
      b.lathe("glow", [[0.39, 0], [0.36, 0.012]], 0, 1.32, -d / 2 + 0.012, "z", { seg: 30 }); b.lathe(T.mirror, [[0.362, 0.01], [0, 0.01]], 0, 1.32, -d / 2 + 0.012, "z", { seg: 30 }); c.bowl(w * 0.32, h, 0, 0.09); for (let i = 0; i < (P ? 2 : 3); i++) b.lathe(BOTTLE[i + 2 - (i > 1 ? 2 : 0)], [[0.022, 0], [0.024, 0.05 + i * 0.012], [0.008, 0.062 + i * 0.012], [0, 0.082 + i * 0.012]], -w * 0.3 + i * 0.07, h, -0.06, "y", { seg: 7 });
    };
    c.monitor = function (name, x, y, z, w, h) { b.push(x, y, z); box("alloy", 0.24, 0.012, 0.16, 0, 0.006, 0, 0, { hide: "b" }); box("alloy", 0.05, h * 0.5 + 0.08, 0.014, 0, h * 0.25 + 0.045, -0.03, 0, { hide: "tb" }); box(T.black, w + 0.02, h + 0.02, 0.022, 0, 0.09 + h / 2, 0); c.picture(name, w, h, 0, 0.09 + h / 2, 0.0125); b.pop(); };

    // ---- THE BAR ---------------------------------------------------------
    c.bottles = function (x0, x1, y, z, s) {
      const P = few(), p = P ? 0.32 : 0.175; for (let x = x0 + 0.06, i = 0; x < x1 - 0.04; x += p, i++) { const F = BOTTLE[(hash(i, s) * 5) | 0], r = 0.036 + (i % 3) * 0.005, H = 0.25 + hash(s, i) * 0.07; b.lathe(F, i % 3 === 1 ? [[r, 0], [r, H * 0.5], [0.013, H * 0.72], [0.013, H * 0.9]] : [[r, 0], [r * 1.05, H * 0.6], [0.013, H * 0.76], [0.013, H * 0.9]], x, y, z, "y", { seg: 6 }); if (P) continue; b.lathe(i % 2 ? "gold" : T.black, [[0.015, H * 0.89], [0.015, H], [0, H]], x, y, z, "y", { seg: 5 }); b.lathe([[0xeadfc4, 0x1d2a3a, 0xa33226][i % 3], "side"], [[r * 1.08, H * 0.16], [r * 1.1, H * 0.42]], x, y, z, "y", { seg: 4, a0: 0.2, a1: PI - 0.2 }); }
    };
    c.backbar = function (w, h, s) {
      const y0 = (h + 0.92) / 2; c.at(0, 0, 0.07, 0, () => c.credenza(w, { h: 0.92, d: 0.44 })); front(T.walnut, w, h - 0.92, 0, y0, -0.12); front(T.mirror, w - 0.16, h - 1.12, 0, y0, -0.114); for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) box(T.walnut, 0.06, h - 0.92, 0.28, x, y0, 0.005, 0, { hide: "tbk" }); box(T.walnut, w, 0.1, 0.3, 0, h - 0.05, 0.015, 0, { hide: "tk" });
      for (let r = 0; r < 3; r++) { const y = 0.92 + r * 0.38; if (y + 0.36 > h) break; if (r) { box(T.stone, w - 0.12, 0.018, 0.22, 0, y - 0.009, 0, 0, { hide: "klr" }); front("glow", w - 0.2, 0.008, 0, y - 0.022, 0.09); } if (r === 1 && !few()) for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.18) glass(x, y, 0.02); else c.bottles(-w / 2 + 0.09, w / 2 - 0.09, y, r ? 0.01 : -0.03, (s || 0) + r); }
    };
    c.counter = function (w, F) {
      const h = 1.08, d = 0.56, P = few(); box(T.black, w - 0.08, 0.1, d - 0.1, 0, 0.05, -0.03, 0, { hide: "tb" }); box(T.walnut, w, h - 0.14, d, 0, 0.1 + (h - 0.14) / 2, 0, 0, { hide: "tb" }); box(T.stone, w + 0.1, 0.045, d + 0.16, 0, h - 0.0225, 0, 0.012); ribs(F || T.cognac, w - 0.06, h - 0.34, Math.max(3, Math.round(w / (P ? 0.4 : 0.2))), 0.05, 0, 0.6, d / 2 + 0.002);
      b.rod("gold", [-w / 2, 0.2, d / 2 + 0.16], [w / 2, 0.2, d / 2 + 0.16], 0.02, 0.02, 8, true); for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) box("gold", 0.02, 0.02, 0.16, x, 0.2, d / 2 + 0.08, 0, { hide: "fk" }); only("glow", "b", w - 0.1, 0, 0.02, 0, h - 0.052, d / 2 + 0.05);
      b.lathe("chrome", [[0.042, 0], [0.046, 0.12], [0.02, 0.19], [0.02, 0.21], [0, 0.215]], -w * 0.3, h, 0, "y", { seg: 11 }); c.bowl(w * 0.3, h, 0, 0.13, 0xe3bd2e); if (!P) for (let i = 0; i < 3; i++) glass(-w * 0.08 + i * 0.1, h, 0.06);
    };

    // ---- BERTHS ----------------------------------------------------------
    // its head to the back; hw: how wide the headboard runs
    c.berth = function (w, l, F, hw, y1) {
      const z0 = -l / 2, P = few(), S = { hide: "b" }; hw = hw || w + 1.3; y1 = y1 || 1.06; box(T.black, w - 0.1, 0.07, l - 0.12, 0, 0.035, 0, 0, { hide: "tbk" }); box(T.walnut, w, 0.27, l - 0.02, 0, 0.205, 0, 0, { hide: "bk" }); for (const s of [-1, 1]) { front(T.walnutL, w / 2 - 0.06, 0.18, s * (w / 4 - 0.01), 0.2, l / 2 - 0.007); pull(s * (w / 4 - 0.01), 0.2, l / 2 - 0.006, 0.16); }
      box(T.ivory, w - 0.02, 0.25, l - 0.06, 0, 0.455, 0, P ? 0 : 0.06, { hide: "bk" }); box(T.linen, w + 0.05, 0.13, l * 0.66, 0, 0.56, l * 0.17 - 0.02, 0.05, S); box(T.linen, w + 0.06, 0.15, 0.3, 0, 0.565, -l * 0.115, P ? 0 : 0.055, S); box(F, w + 0.08, 0.15, 0.62, 0, 0.562, l * 0.29, P ? 0 : 0.05, S); if (!P) for (const z of [-0.2, 0.2]) lid("gold", w * 0.96, 0.012, 0, 0.6395, l * 0.29 + z);
      for (const s of [-1, 1]) { const q = w / 2 - 0.09; if (!P) box(T.linen, q, 0.2, 0.46, s * (w / 4), 0.71, z0 + 0.25, 0.085, { rx: -0.75, hide: "bk" }); box(T.linen, q * 0.96, 0.18, 0.42, s * (w / 4), 0.69, z0 + 0.42, 0.08, { rx: -0.6, hide: "b" }); box(F, 0.46, 0.15, 0.4, s * (w / 4 - 0.03), 0.7, z0 + 0.6, P ? 0 : 0.068, { rx: -0.62, rz: s * 0.05, hide: "b" }); }
      box(T.walnut, hw, y1, 0.05, 0, y1 / 2, z0 - 0.045, 0, { hide: "bk" }); if (!P) box("gold", hw, 0.018, 0.018, 0, y1 + 0.006, z0 - 0.045, 0, { hide: "bk" }); ribs(F, hw - 0.05, y1 - 0.42, Math.round(hw / (P ? 0.42 : 0.21)), 0.045, 0, 0.4 + (y1 - 0.42) / 2, z0 - 0.018);
    };
    c.nightstand = function (w) { const h = 0.52, d = 0.44; box(T.black, w - 0.06, 0.06, d - 0.06, 0, 0.03, 0, 0, { hide: "tbk" }); box(T.walnut, w, h - 0.09, d, 0, 0.06 + (h - 0.09) / 2, 0, 0, { hide: "tbk" }); top(T.stone, w + 0.02, d + 0.02, h - 0.03, 0.03); for (const y of [0.17, 0.375]) { front(T.walnutL, w - 0.04, 0.185, 0, y, d / 2 + 0.008); pull(0, y + 0.03, d / 2 + 0.009, 0.12); } c.lamp(0, h, -0.03, 0.9); };

    // ---- WALLS, SOLE, OVERHEAD -------------------------------------------
    // panelling on a bulkhead whose face is at z 0: the wall itself is o.t thick behind it
    c.panelling = function (w, h, F) {
      const n = Math.max(1, Math.round(w / 0.85)), q = w / n, P = few(); for (let i = 0; i < n; i++) { const x = -w / 2 + q * (i + 0.5); box(F && i % 2 === (n > 2 ? 1 : 0) ? F : T.walnutL, q - 0.022, h - 0.19, 0.024, x, 0.1 + (h - 0.19) / 2, 0.012, 0, { hide: P ? "ltrbk" : "tbk" }); if (i && !P) front("gold", 0.01, h - 0.2, x - q / 2, 0.1 + (h - 0.2) / 2, 0.008); }
      front(T.black, w, 0.09, 0, 0.045, 0.013); lid("gold", w, 0.024, 0, 0.1, 0.012); front("gold", w, 0.012, 0, 0.096, 0.0245); box(T.walnut, w, 0.09, 0.04, 0, h - 0.045, 0.02, 0, { hide: "tklr" });
    };
    const frame = (w, h, y, F) => { box(F || "gold", w + 0.09, h + 0.09, 0.03, 0, y, 0.015, 0, { hide: "k" }); front(T.linen, w + 0.05, h + 0.05, 0, y, 0.033); };
    const light = (w, y) => { box("gold", 0.012, 0.012, 0.14, 0, y + 0.02, 0.07, 0, { hide: "fk" }); box("gold", w, 0.03, 0.03, 0, y + 0.03, 0.14, few() ? 0 : 0.012, { hide: "k" }); only("glow", "b", w - 0.02, 0, 0.02, 0, y + 0.014, 0.14); };
    // a sea chart on buff paper: two coasts and an island in their shoal water, courses pricked across, a small rose
    const chart = (w, h) => {
      const L = [[[-0.5, -0.5], [-0.5, 0.18], [-0.38, 0.12], [-0.33, -0.02], [-0.22, -0.08], [-0.2, -0.22], [-0.06, -0.3], [-0.02, -0.5]], [[0.5, 0.5], [0.5, -0.12], [0.42, -0.06], [0.4, 0.1], [0.27, 0.16], [0.22, 0.3], [0.1, 0.36], [0.08, 0.5]], [[0.08, -0.1], [0.17, -0.06], [0.22, -0.14], [0.17, -0.24], [0.1, -0.22]]];
      front([0xece4cb, "side"], w, h, 0, 0, 0.002); L.forEach(function (q, i) { const m = [0, 0]; q.forEach((v) => { m[0] += v[0] / q.length; m[1] += v[1] / q.length; }); const g = (k) => q.map((v) => [Math.max(-0.5, Math.min(0.5, m[0] + (v[0] - m[0]) * k)) * w, Math.max(-0.5, Math.min(0.5, m[1] + (v[1] - m[1]) * k)) * h]); flat([0xa9cbd2, "side"], g(i > 1 ? 1.7 : 1.22), 0.0036); flat([0xd3b777, "side"], g(1), 0.0052); });
      const line = (F, x0, y0, x1, y1, t, z) => { b.push((x0 + x1) / 2 * w, (y0 + y1) / 2 * h, 0, 0, 0, Math.atan2((y1 - y0) * h, (x1 - x0) * w)); front(F, Math.hypot((x1 - x0) * w, (y1 - y0) * h), t, 0, 0, z); b.pop(); }, G = [0xa6aba0, "side"];
      for (const q of [[-0.17, -0.02, 0.05, 0.14], [0.05, 0.14, 0.33, -0.14], [-0.17, -0.02, 0.33, -0.14]]) line([0x9c2f28, "side"], q[0], q[1], q[2], q[3], 0.004, 0.0084); if (!few()) for (let i = 1; i < 6; i++) { line(G, i / 6 - 0.5, -0.5, i / 6 - 0.5, 0.5, 0.002, 0.0068); if (i < 5) line(G, -0.5, i / 5 - 0.5, 0.5, i / 5 - 0.5, 0.002, 0.0068); }
      for (let i = 0; i < 4; i++) { b.push(-w * 0.3, h * 0.3, 0, 0, 0, i * PI / 4); front([0x3b4a55, "side"], i % 2 ? 0.0024 : 0.004, h * (i % 2 ? 0.13 : 0.22), 0, 0, 0.0084); b.pop(); }
    };
    c.chart = function (w, h, y) { frame(w, h, y, T.walnut); b.push(0, y, 0.0335); chart(w, h); b.pop(); light(w * 0.45, y + h / 2 + 0.07); };
    // a chart unrolled on a table's top, its weights, dividers and rule
    c.spread = function () { const y = 0.752; b.push(-0.05, y - 0.001, 0.06, -PI / 2); chart(0.98, 0.7); b.pop(); for (const [x, z] of [[-0.5, -0.24], [0.4, -0.24], [-0.5, 0.36]]) b.lathe("gold", [[0.026, 0], [0.026, 0.022], [0.026, 0.022], [0, 0.024]], x, y + 0.002, z, "y", { seg: 10 }); box([0xe8d9a8, "gloss"], 0.36, 0.004, 0.04, 0.12, y + 0.012, 0.16, 0, { ry: 0.5, hide: "b" }); if (!few()) for (const x of [0.3, 0.38]) b.rod("steel", [x, y + 0.012, 0.2], [0.34, y + 0.015, 0.34], 0.003, 0.004, 4); b.rod(T.linen, [-0.4, y + 0.03, -0.36], [0.45, y + 0.03, -0.36], 0.028, 0.028, 9, true); };
    // the sea at one hour or another: sky, sun, three swells, a sail
    c.seascape = function (w, h, y, s) {
      const P = [[0xf0b877, 0xf8e2ae, 0x2f5f74, 0x24485c, 0x173243], [0xa9c8d6, 0xf7f2dc, 0x4c8f9c, 0x33717f, 0x20505f], [0x33405f, 0xe9e6d2, 0x2a4a66, 0x1e3850, 0x13263a]][s % 3], F = (i) => [P[i], "side"]; frame(w, h, y); front(F(0), w, h, 0, y, 0.0355); b.lathe(F(1), [[h * 0.13, 0], [0, 0]], -w * 0.2 + (s % 2) * w * 0.38, y + h * 0.14, 0.0378, "z", { seg: 20 }); b.push(0, y, 0);
      for (let i = 0; i < 3; i++) { const L = [[-w / 2, -h / 2]], y0 = h * (-0.06 - i * 0.14), m = few() ? 6 : 12; for (let j = 0; j <= m; j++) L.push([-w / 2 + w * j / m, y0 + Math.sin(j / m * (5 + i * 2.3) + i * 2 + s) * h * 0.022 * (1 + i * 0.6)]); L.push([w / 2, -h / 2]); flat(F(2 + i), L, 0.0395 + i * 0.002); }
      b.push(w * (s % 2 ? -0.14 : 0.17), -h * 0.09, 0.0455); const k = h * 0.3; flat(T.linen, [[0.02 * k, 0.12 * k], [0.62 * k, 0.12 * k], [0.02 * k, k]]); flat([0xc5452f, "side"], [[-0.05 * k, 0.12 * k], [-0.4 * k, 0.12 * k], [-0.05 * k, 0.86 * k]]); flat(T.black, [[-0.5 * k, 0.09 * k], [-0.36 * k, -0.04 * k], [0.6 * k, -0.04 * k], [0.7 * k, 0.09 * k]]); b.pop(); b.pop(); light(w * 0.4, y + h / 2 + 0.07);
    };
    // a compass rose inlaid in a brass ring
    c.rose = function (r, y) {
      b.lathe(T.navy, [[r, 0], [0, 0]], 0, y, 0.012, "z", { seg: 30 }); b.lathe("gold", [[r + 0.016, 0], [r, 0.026], [r - 0.016, 0.012]], 0, y, 0, "z", { seg: 30 }); if (!few()) { b.lathe("gold", [[r * 0.73, 0], [r * 0.715, 0]], 0, y, 0.014, "z", { seg: 30 }); for (let i = 0; i < 36; i++) { b.push(0, y, 0, 0, 0, i * PI / 18); front("gold", i % 3 ? 0.003 : 0.007, i % 3 ? r * 0.05 : r * 0.1, 0, r * (i % 3 ? 0.93 : 0.9), 0.0145); b.pop(); } }
      for (const [k, q, n] of [[0.42, 0.075, 1], [0.72, 0.1, 0]]) for (let i = 0; i < 4; i++) { b.push(0, y, 0.016 + (n ? 0 : 0.003), 0, 0, i * PI / 2 + (n ? PI / 4 : 0)); for (const s of [-1, 1]) flat(s > 0 ? "gold" : T.linen, [[0, 0], [s * r * q, r * q], [0, r * k * 1.25]]); b.pop(); } b.lathe("gold", [[0.05 * r + 0.02, 0], [0.05 * r + 0.012, 0.012], [0, 0.014]], 0, y, 0.018, "z", { seg: 12 });
    };
    c.tv = function (name, w, h, y) { box(T.black, w + 0.03, h + 0.03, 0.04, 0, y, 0.022, 0, { hide: "k" }); c.picture(name, w, h, 0, y, 0.0445); };
    c.rug = function (w, d, F, x, z) { [[T.sand, 0], [F, 0.16], [T.sand, 0.3], [F, 0.34]].forEach((q, i) => lid(q[0], w - q[1], d - q[1], x || 0, 0.006 + i * 0.0035, z || 0)); };
    // a carpet down an aisle, bound along both sides
    c.runner = function (w, d, F) { lid(T.sand, w, d, 0, 0.009, 0); lid(F, w - 0.08, d, 0, 0.0125, 0); for (const s of [-1, 1]) lid(T.sand, 0.02, d, s * (w / 2 - 0.12), 0.016, 0); };
    c.downlight = function (x, y, z) { b.lathe("chrome", [[0.045, -0.004], [0.064, -0.004]], x, y, z, "y", { seg: 12 }); b.lathe("glow", [[0, -0.003], [0.046, -0.003]], x, y, z, "y", { seg: 12 }); };
    // curtains drawn back: folds along x, both faces
    c.drape = function (w, h, F) {
      const m = few() ? 5 : 10, pos = [], nor = [], A = (t) => 0.034 * Math.sin(t * (few() ? 7.8 : 15.4)), at = (i) => { const t = i / m, e = 0.01, g = (A(t + e) - A(t - e)) / (2 * e * w), l = Math.hypot(g, 1); return [-w / 2 + w * t, A(t), -g / l, 1 / l]; };
      for (let i = 0; i < m; i++) { const p = at(i), q = at(i + 1); for (const s of [1, -1]) for (const v of s > 0 ? [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] : [[p, 0], [q, 1], [q, 0], [p, 0], [p, 1], [q, 1]]) { pos.push(v[0][0], v[1] * h, v[0][1]); nor.push(s * v[0][2], 0, s * v[0][3]); } } b.raw(F || T.linen, pos, nor); b.rod("gold", [-w / 2 - 0.05, h + 0.012, 0], [w / 2 + 0.05, h + 0.012, 0], 0.011, 0.011, 5);
    };

    // what it drew, as parts: [geometry, material, name]. glass: the ship's own
    c.parts = function (glass) {
      const SC = CBZ.screens, out = [];
      for (const [key, k] of b.B) out.push([pack(k, !key), key ? key === "glow" ? glow() : glass : MK.hardMat(), key ? "cabins-" + key : "cabins"]);
      if (SC && pics.length) {
        const k = { p: [], n: [], c: [], u: [] }, v = new THREE.Vector3(), n = new THREE.Vector3();
        for (const [name, w, h, m] of pics) { const q = SC.uv(name); n.set(0, 0, 1).transformDirection(m); for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { v.set((x - 0.5) * w, (y - 0.5) * h, 0).applyMatrix4(m); k.p.push(v.x, v.y, v.z); k.n.push(n.x, n.y, n.z); k.c.push(1, 1, 1); k.u.push(q[0] + (q[2] - q[0]) * x, q[1] + (q[3] - q[1]) * y); } }
        out.push([pack(k, true), SC.mat(), "cabin-screens"]);
      }
      b.B.clear(); pics.length = 0; return out;
    };
    return c;
  };
  CBZ.cabin.T = T;

  // corners that are the same corner once, indexed, in small numbers: 25 bytes a triangle where the bag's own geometry has 132
  function pack(k, full) {
    const n = k.p.length / 3, P = new Float32Array(k.p), N = new Int8Array(n * 4), C = full && new Uint16Array(n * 4), U = full && new Uint16Array(n * 2), I = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    let size = 64; while (size < n * 2) size *= 2; const tab = new Int32Array(size).fill(-1); let m = 0;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a = Math.round(k.n[i * 3] * 127), e = Math.round(k.n[i * 3 + 1] * 127), f = Math.round(k.n[i * 3 + 2] * 127), r = full ? Math.min(65535, k.c[i * 3] * 65535) | 0 : 0, g = full ? Math.min(65535, k.c[i * 3 + 1] * 65535) | 0 : 0, h = full ? Math.min(65535, k.c[i * 3 + 2] * 65535) | 0 : 0, u = full ? Math.round(k.u[i * 2] * 65535) : 0, v = full ? Math.round(k.u[i * 2 + 1] * 65535) : 0;
      let q = (Math.imul((x * 4096) | 0, 73856093) ^ Math.imul((y * 4096) | 0, 19349663) ^ Math.imul((z * 4096) | 0, 83492791) ^ Math.imul(a * 65536 + e * 256 + f, 2654435761 | 0) ^ r) & (size - 1), o;
      for (; (o = tab[q]) >= 0; q = (q + 1) & (size - 1)) if (P[o * 3] === x && P[o * 3 + 1] === y && P[o * 3 + 2] === z && N[o * 4] === a && N[o * 4 + 1] === e && N[o * 4 + 2] === f && (!full || C[o * 4] === r && C[o * 4 + 1] === g && C[o * 4 + 2] === h && U[o * 2] === u && U[o * 2 + 1] === v)) break;
      if (o < 0) { o = tab[q] = m++; P[o * 3] = x; P[o * 3 + 1] = y; P[o * 3 + 2] = z; N[o * 4] = a; N[o * 4 + 1] = e; N[o * 4 + 2] = f; if (full) { C[o * 4] = r; C[o * 4 + 1] = g; C[o * 4 + 2] = h; U[o * 2] = u; U[o * 2 + 1] = v; } }
      I[i] = o;
    }
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.BufferAttribute(P.slice(0, m * 3), 3)); G.setAttribute("normal", new THREE.BufferAttribute(N.slice(0, m * 4), 4, true)); if (full) { G.setAttribute("color", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(C.slice(0, m * 4), 4), 3, 0, true)); G.setAttribute("uv", new THREE.BufferAttribute(U.slice(0, m * 2), 2, true)); }
    G.setIndex(new THREE.BufferAttribute(m > 65535 ? I : new Uint16Array(I), 1)); G.computeBoundingSphere(); G.computeBoundingBox(); return G;
  }

  /* A STRETCH OF A SHIP'S ROOMS, made when he first comes within `far` of its middle, a piece at a time (core/loop.js inPieces), and thrown
     away when nobody has been near it for twenty seconds. Ships of one class share it: a clone keeps the plan, the plan keeps the geometry.
     It is a THREE.LOD only because the renderer calls update(camera) on one before it looks at its children. */
  const LIVE = new Set(), AWAY = 20;
  class Rooms extends THREE.LOD {
    constructor() { super(); this.name = "cabins"; this.plan = this.body = null; }
    copy(o) { THREE.Object3D.prototype.copy.call(this, o, false); this.plan = o.plan; return this; }
    update(camera) {
      const P = this.plan; if (!P) return; const a = this.matrixWorld.elements, c = camera.matrixWorld.elements, x = a[12] - c[12], y = a[13] - c[13], z = a[14] - c[14], near = x * x + y * y + z * z < P.far * P.far;
      if (near) { P.idle = 0; if (P.parts) { if (!this.body) this.show(); } else if (!P.job) { make(P); if (P.parts) this.show(); } }
      if (this.body) this.body.visible = near;
    }
    show() {
      const G = this.body = new THREE.Group(), q = this.position; G.position.set(-q.x, -q.y, -q.z);
      for (const [g, m, name] of this.plan.parts) { const o = new THREE.Mesh(g, m); o.name = name; o.userData.noMerge = o.userData.noSeal = true; G.add(o); }
      this.add(G); G.updateMatrixWorld(true); this.plan.on.add(this);
    }
  }
  function* steps(P) { const c = CBZ.cabin(); yield* P.fn(c); yield; P.parts = c.parts(P.glass); P.job = null; }
  function make(P) {
    LIVE.add(P); const it = steps(P); if (CBZ.inPieces && CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) { P.job = CBZ.inPieces(it, { name: "a ship's rooms" }); return; }
    while (!it.next().done) { /* (behind the card, or a picture of one ship) */ }
  }
  function drop(P) { LIVE.delete(P); if (P.job) { P.job.drop(); P.job = null; } for (const r of P.on) { r.remove(r.body); r.body = null; } P.on.clear(); for (const q of P.parts || []) q[0].dispose(); P.parts = null; }
  if (CBZ.onThird) CBZ.onThird(61, function (dt) { if (LIVE.size) for (const P of LIVE) if ((P.idle += dt || 0.05) > AWAY) drop(P); });
  // fn*(c) draws the rooms into a cabin bag in the ship's own frame; x, y, z is their middle
  CBZ.cabin.rooms = function (root, M, x, y, z, far, fn) { const r = new Rooms(); r.position.set(x, y, z); r.plan = { fn: fn, far: far, glass: M.glass(), parts: null, job: null, idle: 0, on: new Set() }; root.add(r); return r; };
})();
