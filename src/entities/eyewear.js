/* ============================================================
   entities/eyewear.js — SUNGLASSES THAT ARE WORN, NOT STUCK ON.

   OWNER (on an iPad): "The sunglasses look terrible. The side frames of the
   sunglasses go into the head."

   Every pair in the game comes from here (street pairs and the player's, the
   detail's shades, a soldier's eye protection, ski goggles, the shop shelf).
   They are cut in the millimetres of the face they go on (entities/faces.js):
   a real aviator's lens is 58 by 50 and its wire 1.2, so that is what is cut.

   THE FIT, once for a pair and a face:
     · THE FRONT is a bent sheet, leant the way a brow and a cheek lean, set
       back until its rim is a millimetre off the brow, the cheek or the nose,
       the lashes are free behind the glass, and no further.
     · THE NOSE carries it: pads lie flat on its two sides where they reach
       it, a bridge of acetate is cut to its ridge.
     · THE ARMS run back clear of the temple, lie on the root of the ear,
       between the skull and its rim, and go down behind it along the bone.
   Near by a pair is cut on his own face, in two draws: the frame, with its
   metal, its plastic and its pads in the corners' own finish, and the glass,
   which is seen through. In a crowd it is one small solid shape, cut on the
   widest face of a form and shared by everybody of that form (pedinstance.js
   pools it). character.js faceDress says which head he has on.

   API (CBZ.eyewear):
     make(rig, style)         -> Mesh to add to rig.neck (null if no head)
     faceDress(rig)           what he wears, cut for the head he has on now
     styleFor(nameOrLook)     -> style for an item name / bling look
     geometry(style, form | face id, far), fit(style, form | face id, far)
     display(name, low), icon(name), sync(rig), STYLES, SHAPES
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const CBZ = root.CBZ = root.CBZ || {};
  const THREE = root.THREE;
  if (!THREE) return;
  if (CBZ.eyewear && CBZ.eyewear.version) return;
  const PI = Math.PI, TAU = PI * 2;

  /* ---- THE CUTS, in millimetres. `o` is the edge of the right-hand lens
     (+x is out, away from the nose) about the middle of its box; dbl the gap
     between the two; y how far that middle is from the eye; rx, ry how the
     front is bent across and down; lean how far its top stands forward
     (degrees); bulge how far the glass stands out of its rim. */
  const ring = (n, a, b, k) => Array.from({ length: n }, (_, i) => { const t = i / n * TAU; return [a * Math.cos(t), b * Math.sin(t) * (Math.sin(t) > 0 ? 1 : k || 1)]; });
  const SHAPES = {
    aviator: {
      o: [[-27.5, 17], [-20, 22.6], [-6, 25], [10, 24.6], [22, 20.8], [28, 12], [29, 2], [26.6, -9], [19.6, -18.6], [9, -24.4], [-1, -25], [-11, -20.6], [-19.6, -11.6], [-25.6, 0], [-28.8, 10]],
      dbl: 14, y: -6.5, rx: 165, ry: 150, lean: 10, bulge: 2.0, hinge: 15,
      rim: { wire: 0.62 }, bridge: "double", pads: true, arm: { wire: 0.70, sleeve: 46 },
    },
    navigator: {
      o: [[-28, 14.5], [-23.5, 20.8], [-10, 23], [8, 23], [22, 21.2], [28, 15.6], [29, 4], [27.4, -8], [22.4, -17.6], [10, -22.6], [-4, -23], [-15, -19.8], [-22.6, -11], [-27, 2]],
      dbl: 14, y: -5, rx: 170, ry: 150, lean: 10, bulge: 2.0, hinge: 14,
      rim: { wire: 0.70 }, bridge: "double", pads: true, arm: { wire: 0.74, sleeve: 46 },
    },
    wayfarer: {
      o: [[-24, 13], [-17, 17.8], [-4, 19.2], [10, 19.5], [20, 19], [24.6, 14.8], [25, 7], [22.8, -4], [17.4, -13.4], [8, -18.8], [-3, -19.5], [-13.4, -16.4], [-20.6, -8.4], [-24, 2]],
      dbl: 20, y: -2.5, rx: 190, ry: 210, lean: 12, bulge: 1.3, hinge: 15,
      rim: { top: 5.2, side: 5.0, bottom: 3.2, nose: 3.4, flare: 4.2, thick: 4.3 }, bridge: "saddle", deep: 9, arm: { t: 2.0, h0: 6.6, h1: 3.3 }, pins: true,
    },
    round: {
      o: ring(20, 23.5, 22.5, 1.02), dbl: 21, y: -2, rx: 210, ry: 240, lean: 9, bulge: 1.5, hinge: 7,
      rim: { top: 3.6, side: 3.6, bottom: 3.1, nose: 3.2, flare: 0, thick: 3.9 }, bridge: "keyhole", deep: 7, arm: { t: 1.8, h0: 4.0, h1: 2.7 }, pins: true, tortoise: true,
    },
    wrap: {
      o: [[-29.6, 9], [-22, 16.4], [-6, 19.4], [12, 19], [25, 15], [31.5, 7.6], [31, 0], [25, -9.4], [14, -16.6], [0, -19.6], [-12, -17.6], [-22, -11.2], [-28.6, -1]],
      dbl: 15, y: -1.5, rx: 92, ry: 95, lean: 9, bulge: 1.2, hinge: 9,
      rim: { half: [2.0, 2.3] }, bridge: "bar", socks: true, arm: { t: 1.6, h0: 5.4, h1: 2.9 },
    },
    cateye: {
      o: [[-24.6, 9.6], [-17, 15.8], [-4, 17.6], [8, 18.4], [18, 20.6], [26, 20.4], [26, 10], [22.6, -3], [15, -14.4], [3, -20.4], [-9, -19.4], [-19, -12], [-24.6, 0]],
      dbl: 19, y: -3, rx: 185, ry: 200, lean: 9, bulge: 1.4, hinge: 18,
      rim: { top: 4.2, side: 3.6, bottom: 2.7, nose: 3.0, flare: 6.4, thick: 4.0 }, bridge: "keyhole", deep: 7, arm: { t: 1.9, h0: 5.2, h1: 2.9 }, pins: true,
    },
    studio: {
      o: [[-27, 16.6], [-22, 22.6], [-8, 24], [10, 24], [23, 22.8], [27.8, 17.4], [28, 0], [26, -14], [20, -21.6], [5, -24], [-10, -23.4], [-21, -17], [-26.4, -4]],
      dbl: 16, y: -5, rx: 180, ry: 200, lean: 9, bulge: 1.4, hinge: 14,
      rim: { top: 5.0, side: 4.8, bottom: 4.0, nose: 3.2, flare: 1.4, thick: 4.6 }, bridge: "saddle", deep: 9, arm: { t: 2.2, h0: 7.6, h1: 3.9 }, pins: true,
    },
    octagon: {
      o: [[-26, 9.6], [-13, 22.6], [13, 22.6], [26, 9.6], [26, -9.6], [13, -22.6], [-13, -22.6], [-26, -9.6]], facets: true,
      dbl: 18, y: -3.5, rx: 220, ry: 240, lean: 9, bulge: 1.5, hinge: 8,
      rim: { wire: 0.58 }, bridge: "single", pads: true, arm: { wire: 0.66, sleeve: 44 },
    },
    oval: {
      o: ring(20, 25.5, 15.5), dbl: 19, y: -3, rx: 170, ry: 190, lean: 8, bulge: 1.5, hinge: 5,
      rim: { wire: 0.66 }, bridge: "single", pads: true, arm: { wire: 0.72, sleeve: 44 },
    },
    // one pane from temple to temple: out from the nose, its lower and its upper edge about the eye line
    racer: {
      pane: [[0, 7, 21], [6, 2, 21.2], [11, -7, 21.4], [17, -17.5, 21.6], [25, -24.6, 21.6], [36, -27.6, 21], [47, -25.4, 19.6], [57, -19, 17], [64, -9.6, 13.4], [68, -1, 9.4]],
      y: 0, rx: 82, ry: 88, lean: 8, hinge: 5, rim: { half: [2.4, 2.6] }, bridge: "bar", socks: true, arm: { t: 1.7, h0: 6.0, h1: 3.1 },
    },
    // a soldier's: a light pane of polycarbonate, a thin brow bar
    shooter: {
      pane: [[0, 5, 19], [6, 0, 19.2], [11, -9, 19.4], [17, -18, 19.4], [25, -23, 19.2], [36, -24.6, 18.6], [47, -22.4, 17.2], [57, -16.4, 14.8], [64, -8, 11.6], [67.5, -1, 8.4]],
      y: 0, rx: 84, ry: 95, lean: 8, hinge: 4.5, rim: { half: [1.7, 2.1] }, bridge: "bar", socks: true, arm: { t: 1.5, h0: 4.4, h1: 2.7 },
    },
  };
  // ski goggles: a soft frame round one pane, foam to the face, a strap round the head
  const goggle = [[0, -9, 41], [8, -11.4, 41], [15, -26, 41], [25, -36, 41], [38, -38.6, 40.4], [55, -36, 38], [68, -30, 34], [77, -22.6, 29], [82.6, -11, 21], [84, -3, 13]];
  SHAPES.snow = { goggle, y: 0, rx: 100, ry: 900, lean: 3, hinge: 8 };
  SHAPES.toric = Object.assign({}, SHAPES.snow, { ry: 120, goggle: goggle.map(([x, b, t]) => [x, b * 1.08, t * 1.08]) });

  /* ---- THE STYLES: a cut, the finish of its frame, and its glass */
  const STYLES = {
    wayfarer: { shape: "wayfarer", frame: "acetate", lens: "smoke" },
    aviator: { shape: "aviator", frame: "gold", lens: "g15" },
    navigator: { shape: "navigator", frame: "gold", lens: "mirror" },
    round: { shape: "round", frame: "tortoise", lens: "amber" },
    sport: { shape: "wrap", frame: "matte", lens: "sportMirror" },
    agent: { shape: "wrap", frame: "matte", lens: "smoke" },
    // ballistic eye protection (entities/combatkit.js)
    eyepro: { shape: "shooter", frame: "matte", lens: "eyepro" },
    // the goggles a breacher pulls down over a hood
    breach: { shape: "snow", frame: "matte", lens: "smoke" },
  };
  // A finish and cut are independent. The same die fits many pairs.
  const catalog = [
    ["Honey Squares", "honey", "studio", "honey", "amber"],
    ["Onyx Squares", "onyx", "studio", "acetate", "smoke"],
    ["Rose Cat Eyes", "rose", "cateye", "wine", "rose"],
    ["Ivory Cat Eyes", "ivory", "cateye", "bone", "g15"],
    ["Tea Octagons", "tea", "octagon", "gold", "amber"],
    ["Smoke Octagons", "octane", "octagon", "titanium", "smoke"],
    ["Silver Ovals", "oval", "oval", "chrome", "mirror"],
    ["Ruby Ovals", "ruby", "oval", "gold", "rose"],
    ["Sunset Aviators", "sunset", "aviator", "gold", "ember"],
    ["Chrome Aviators", "chrome", "aviator", "chrome", "mirror"],
    ["Titanium Pilots", "titan", "navigator", "titanium", "smoke"],
    ["Rose Gold Pilots", "pilot", "navigator", "copper", "rose"],
    ["Gold Aviators", "bullion", "aviator", "gold", "auric"],
    ["Carbon Wraps", "carbon", "racer", "matte", "smoke"],
    ["Flare Wraps", "flare", "racer", "wine", "ember"],
    ["Ice Wraps", "ice", "wrap", "bone", "mirror"],
    ["Ski Goggles", "alpine", "snow", "matte", "ember"],
    ["Aurora Goggles", "aurora", "toric", "bone", "aurora"],
    ["Glacier Goggles", "glacier", "toric", "navy", "ice"],
  ];
  // bling looks + item names -> style
  const LOOK_STYLE = { shades: "wayfarer", shadesDesigner: "navigator", shadesAviator: "aviator", shadesSport: "sport", shadesRetro: "round" };
  const named = Object.create(null);
  for (const [name, id, shape, frame, lens] of catalog) {
    named[name] = LOOK_STYLE["shades_" + id] = id;
    STYLES[id] = { shape, frame, lens };
  }
  function styleFor(name) {
    if (named[name]) return named[name];
    if (!name) return null;
    if (STYLES[name]) return name;
    if (LOOK_STYLE[name]) return LOOK_STYLE[name];
    const it = CBZ.cityEcon && CBZ.cityEcon.ITEMS && CBZ.cityEcon.ITEMS[name];
    if (it && it.blingLook && LOOK_STYLE[it.blingLook]) return LOOK_STYLE[it.blingLook];
    const s = ("" + name).toLowerCase();
    if (s.indexOf("grill") >= 0) return null;
    if (s.indexOf("aviator") >= 0) return "aviator";
    if (s.indexOf("designer") >= 0) return "navigator";
    if (s.indexOf("retro") >= 0 || s.indexOf("round") >= 0) return "round";
    if (s.indexOf("sport") >= 0 || s.indexOf("wrap") >= 0) return "sport";
    if (s.indexOf("shades") >= 0 || s.indexOf("sunglass") >= 0) return "wayfarer";
    return null;
  }

  /* ---- FINISHES. A frame: colour, how much of a metal it is, how rough. A
     glass: its tint and how much of what is behind it that covers, at the top
     and at the bottom; what it throws back looked at straight and aslant. */
  const FRAME = {
    gold: [0xd9b45c, 1, 0.20], chrome: [0xdfe5ea, 1, 0.13], copper: [0xdf9a7c, 1, 0.20], titanium: [0x8e9094, 1, 0.34],
    acetate: [0x08080a, 0, 0.16], matte: [0x17181b, 0, 0.55], tortoise: [0x9a5a24, 0, 0.18, 1], honey: [0xa8672c, 0, 0.18],
    bone: [0xe9e0cc, 0, 0.26], wine: [0x5c1020, 0, 0.18], navy: [0x16294a, 0, 0.34],
    sleeve: [0x1c1815, 0, 0.36], pad: [0xd8d2c2, 0, 0.26], rubber: [0x1b1c1f, 0, 0.72], foam: [0x15161a, 0, 0.95], strap: [0x1c1d21, 0, 0.86], pin: [0xcfd4d8, 1, 0.22],
  };
  const GLASS = {
    smoke: { top: [0x0e1013, 0.93], low: [0x23272c, 0.78], back: 0xb9c4d2, f0: 0.17 },
    g15: { top: [0x0f1710, 0.92], low: [0x2b3a2a, 0.74], back: 0xb8c8c0, f0: 0.17 },
    amber: { top: [0x2a1405, 0.90], low: [0x7a4a1a, 0.52], back: 0xd8c4a4, f0: 0.15 },
    rose: { top: [0x3c1420, 0.86], low: [0xb0687a, 0.44], back: 0xe0b9c4, f0: 0.15 },
    eyepro: { top: [0x3a3f40, 0.34], low: [0x4a5050, 0.26], back: 0xc4d2da, f0: 0.13 },
    mirror: { top: [0x0c1420, 0.97], low: [0x1c2836, 0.93], back: 0x9fbce0, aslant: 0x8a90d8, f0: 0.62 },
    sportMirror: { top: [0x06181a, 0.97], low: [0x0a2624, 0.95], back: 0x3fb6a8, aslant: 0x3a6ad0, f0: 0.62 },
    ember: { top: [0x240a04, 0.97], low: [0x3c1806, 0.94], back: 0xff7a26, aslant: 0xe8c23a, f0: 0.66 },
    auric: { top: [0x221804, 0.97], low: [0x3a2c0a, 0.93], back: 0xf2c65a, aslant: 0xe88a4a, f0: 0.68 },
    ice: { top: [0x06141e, 0.96], low: [0x10303c, 0.92], back: 0x66c8f4, aslant: 0x7a78e8, f0: 0.60 },
    aurora: { top: [0x100a24, 0.96], low: [0x1c1636, 0.93], back: 0x8a70ea, aslant: 0x3fc6a0, f0: 0.62 },
  };
  const rgb = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

  /* ---- small helpers ---- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const sm = (t) => { t = cl(t); return t * t * (3 - 2 * t); };
  // Catmull-Rom through points of any size: closed, or open with its ends held
  function smooth(P, n, open) {
    const out = [], m = P.length, at = (i) => (open ? P[Math.max(0, Math.min(m - 1, i))] : P[(i % m + m) % m]);
    for (let i = 0; i < n; i++) {
      const f = open ? i / (n - 1) * (m - 1) : i / n * m, k = Math.min(Math.floor(f), open ? m - 2 : m), t = f - k, a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2);
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
    return out;
  }
  // the same line at even steps (closed)
  function even(P, n) {
    const L = [0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const out = []; let k = 0;
    for (let i = 0; i < n; i++) { const s = i / n * L[P.length]; while (L[k + 1] < s) k++; const a = P[k], b = P[(k + 1) % P.length], t = (s - L[k]) / (L[k + 1] - L[k] || 1); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
    return out;
  }

  /* ================================================================ THE FACE
     A map of the right half of one head, a millimetre a cell: how far forward
     its front stands over (x, y), how far out the bone stands over (z, y) and,
     over that, the back of the ear. k: a face's number, "+m" the widest of a form. */
  const _faces = new Map(), NONE = -999;
  const X1 = 100, H = 150, Z0 = -70, Z1 = 105;
  function faceOf(k) {
    let F = _faces.get(k); if (F) return F;
    const FC = CBZ.faces, wide = typeof k === "string", form = wide ? k[1] : null, id = wide ? CBZ.charHeadSurface(form).nose : k;
    const K = FC.solve(id), P = wide ? FC.widest(form) : K.P, L = FC.layout(0), T = L.tri, half = L.half, n = T.length / 2, y0 = Math.round(K.eye[1]) - 72;
    const front = new Float32Array((X1 + 1) * H).fill(NONE), W = Z1 - Z0 + 1, bone = new Float32Array(W * H).fill(999), over = new Float32Array(W * H).fill(999);
    // a triangle, seen along one axis: u, v on the map, w the height
    const paint = (a, b, c, u, uo, w, N, put) => {
      const ua = P[a + u] - uo, va = P[a + 1] - y0, ub = P[b + u] - uo, vb = P[b + 1] - y0, uc = P[c + u] - uo, vc = P[c + 1] - y0, d = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc); if (Math.abs(d) < 1e-9) return;
      const v0 = Math.max(0, Math.ceil(Math.min(va, vb, vc))), v1 = Math.min(H - 1, Math.floor(Math.max(va, vb, vc))), u0 = Math.max(0, Math.ceil(Math.min(ua, ub, uc))), u1 = Math.min(N - 1, Math.floor(Math.max(ua, ub, uc)));
      for (let v = v0; v <= v1; v++) for (let q = u0; q <= u1; q++) { const s = ((vb - vc) * (q - uc) + (uc - ub) * (v - vc)) / d, t = ((vc - va) * (q - uc) + (ua - uc) * (v - vc)) / d, r = 1 - s - t; if (s < -1e-6 || t < -1e-6 || r < -1e-6) continue; put(v * N + q, s * P[a + w] + t * P[b + w] + r * P[c + w]); }
    };
    const onFront = (i, z) => { if (z > front[i]) front[i] = z; }, onBone = (i, x) => { if (x < bone[i]) bone[i] = x; }, onOver = (i, x) => { if (x > bone[i] + 0.4 && x < over[i]) over[i] = x; };
    for (const second of [false, true]) for (let t = 0; t < n; t += 3) {
      const v = [half[T[t]], half[T[t + 1]], half[T[t + 2]]], a = v[0] * 3, b = v[1] * 3, c = v[2] * 3, zt = Math.max(P[a + 2], P[b + 2], P[c + 2]), yt = Math.max(P[a + 1], P[b + 1], P[c + 1]), yb = Math.min(P[a + 1], P[b + 1], P[c + 1]); if (yt < y0 || yb > y0 + H) continue;
      if (!second && zt > 20) paint(a, b, c, 0, 0, 2, X1 + 1, onFront);
      if (zt > Z0 && Math.min(P[a + 2], P[b + 2], P[c + 2]) < 90) paint(a, b, c, 2, Z0, 0, W, second ? onOver : onBone);
    }
    // the eyeball fills the open eye, and the lashes stand before it
    const E = K.eye, U = K.U, lash = [];
    for (let x = Math.floor(E[0] - E[3]); x <= E[0] + E[3]; x++) for (let y = Math.floor(E[1] - E[3]); y <= E[1] + E[3]; y++) { const q = E[3] * E[3] - (x - E[0]) * (x - E[0]) - (y - E[1]) * (y - E[1]); if (q > 0 && y >= y0 && y < y0 + H) onFront((y - y0) * (X1 + 1) + x, E[2] + Math.sqrt(q)); }
    if (FC.lashes) { const p = FC.lashes(id).attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) lash.push([p.getX(i) * U[0], (p.getY(i) + 0.30) * U[1], p.getZ(i) * U[2]]); }
    const get = (M, N, u, v) => { const a = Math.max(0, Math.min(N - 1.001, u)), b = Math.max(0, Math.min(H - 1.001, v - y0)), i = a | 0, j = b | 0, s = a - i, t = b - j, o = j * N + i, q = [M[o], M[o + 1], M[o + N], M[o + N + 1]]; if (Math.min(q[0], q[1], q[2], q[3]) <= NONE) return Math.max(q[0], q[1], q[2], q[3]); return lerp(lerp(q[0], q[1], s), lerp(q[2], q[3], s), t); };
    F = {
      key: k, id, form: K.form, U, eye: E, lash,
      z: (x, y) => get(front, X1 + 1, Math.abs(x), y), x: (y, z) => get(bone, W, z - Z0, y),
      over: (y, z) => { const i = Math.round(z - Z0), j = Math.round(y - y0); return i < 0 || i >= W || j < 0 || j >= H ? 999 : over[j * W + i]; },
    };
    if (_faces.size > 40) _faces.delete(_faces.keys().next().value); _faces.set(k, F);
    return F;
  }
  const faceKey = (who, far) => { const f = typeof who === "string" ? who.replace("+", "") : null; return f ? (far ? "+" + f : CBZ.charHeadSurface(f).nose) : who; };

  /* ================================================================ THE FIT */
  function outlineOf(SH, n) {
    let P = SH.facets ? SH.o.slice() : even(smooth(SH.o, 96), n), a = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return a < 0 ? P.reverse() : P;                    // (counter-clockwise, seen from the front)
  }
  // which way is out of the lens at each corner of its edge
  const outward = (P) => P.map((_, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  const rimWidth = (R, n) => (R.wire ? R.wire : R.half ? 0.6 : (n[1] > 0 ? R.top : R.bottom) * n[1] * n[1] + (n[0] > 0 ? R.side : R.nose) * n[0] * n[0] + R.flare * Math.pow(Math.max(0, n[0] * 0.80 + n[1] * 0.60), 8));

  function fitFront(SH, F) {
    const E = F.eye, R = SH.rim, back = R ? (R.thick ? R.thick / 2 : R.wire ? 1.0 : 1.3) : 2, one = SH.pane || SH.goggle;
    const O = one ? null : outlineOf(SH, 40), N = O && outward(O), ax = O ? Math.max(...O.map((p) => -p[0])) : 0;
    const sag = (x) => { const q = SH.rx * SH.rx - x * x; return SH.rx - Math.sqrt(Math.max(q, 1)); };
    // the points of it that must stay off him: [x, y, how far behind the sheet it reaches, how much air]
    const pts = (lx, ly) => {
      const L = [];
      if (one) for (const [x, b, t] of one) for (const h of SH.goggle ? [t, lerp(t, b, 0.5), b] : [t, lerp(t, b, 0.5), Math.max(b, -14), b]) { if (x > 14 || h === t) L.push([x, ly + h, back, SH.goggle ? 11 : x < 14 ? 1.0 : h === b ? 1.6 : 2.4]); }
      else {
        for (let i = 0; i < O.length; i++) { const w = rimWidth(R, N[i]); for (const k of [0, 1]) L.push([lx + O[i][0] + N[i][0] * w * k, ly + O[i][1] + N[i][1] * w * k, back, R.wire ? 0.9 : 0.7]); }
        for (const k of [0.45, 0.8]) for (let i = 0; i < O.length; i += 2) L.push([lx + O[i][0] * k, ly + O[i][1] * k, 0.8 - (SH.bulge || 0) * (1 - k * k), 1.6]);
      }
      return L;
    };
    let best = null;
    for (let wide = 0; wide <= (one ? 0 : 4); wide++) for (let dy = -2; dy <= 1; dy++) {
      const lx = one ? 0 : ax + SH.dbl / 2 + wide, ly = E[1] + SH.y + dy, Q = pts(lx, ly).map((p) => [p, F.z(p[0], p[1])]);
      for (let lean = SH.lean - 5; lean <= SH.lean + 5; lean++) {
        const tn = Math.tan(lean * PI / 180), S = (x, y) => -sag(x) + tn * (y - ly) - (y - ly) * (y - ly) / (2 * SH.ry);
        let z = 0, far = 0; for (const [p, s] of Q) if (s > NONE) z = Math.max(z, s + p[3] + p[2] - S(p[0], p[1]));
        for (const l of F.lash) z = Math.max(z, l[2] + 1.4 - (SH.bulge || 0) - S(l[0], l[1]));
        if (SH.goggle) z = Math.max(z, F.z(0, E[1] - 12) + 9);
        for (const [p, s] of Q) if (s > NONE) far += Math.min(22, z + S(p[0], p[1]) - p[2] - s) / Q.length;
        const cost = far + Math.abs(lean - SH.lean) * 0.16 + wide * 0.45 + Math.abs(dy) * 0.5;
        if (!best || cost < best.cost) best = { cost, lx, ly, tn, z, lean };
      }
    }
    const { lx, ly, tn, z } = best;
    const zf = (x, y) => z - sag(x) + tn * (y - ly) - (y - ly) * (y - ly) / (2 * SH.ry);
    const nrm = (x, y) => norm([x / Math.sqrt(Math.max(1, SH.rx * SH.rx - x * x)), (y - ly) / SH.ry - tn, 1]);
    return { lx, ly, lean: best.lean, back, zf, nrm, on: (x, y, up) => add3([x, y, zf(x, y)], nrm(x, y), up || 0) };
  }

  /* THE ARM, from the hinge h back: clear of the temple, on the root of the
     ear, down behind it. t, hh: half its thickness and half its height there. */
  function fitArm(F, h, t, hh, plain) {
    const E = F.eye, air = 0.35, inner = (y, z) => Math.max(F.x(y, z), F.x(y - hh, z), F.x(y + hh, z)) + air;
    // is the ear in the way of an arm that lies on the bone here? (where it is grown on, it is the first thing out from the middle)
    const shut = (y, z) => F.x(y, z) > F.x(E[1] + 22, z) + 2.5 || F.over(y, z) < F.x(y, z) + 2 * t + 2 * air;
    let ye = E[1] - 4; for (let z = -20; z <= 10; z++) for (let y = E[1] - 14; y < E[1] + 26; y++) if (shut(y, z)) ye = Math.max(ye, y);
    ye += hh + 0.6;
    const drop = plain ? 0 : 0.84, rb = 11, tip = plain ? 6 : 30;      // (how steep it goes down, how round it turns, how long it is there)
    const run = (zb) => { const L = []; for (let a = 0; a <= 3; a++) { const q = drop * a / 3; L.push([ye - rb * (1 - Math.cos(q)), zb - rb * Math.sin(q)]); } const e = L[3]; for (let s = 1; s <= 4; s++) L.push([e[0] - Math.sin(drop) * tip * s / 4, e[1] - Math.cos(drop) * tip * s / 4]); return L; };
    const free = (L) => L.every(([y, z]) => { for (let d = -hh - 0.5; d <= hh + 0.5; d += 1) if (shut(y + d * Math.cos(drop), z - d * Math.sin(drop))) return false; return true; });
    let zb = -6; if (!plain) for (; zb > -34; zb -= 1) if (free(run(zb))) break;
    const seat = [inner(ye, 2) + t, ye, 2], P = [];
    for (let i = 0; i <= 9; i++) { const s = i / 9, z = lerp(h[2], 2, s), y = lerp(h[1], ye, sm(s * 1.15)); P.push([z > 78 ? lerp(h[0], seat[0], s) : Math.max(lerp(h[0], seat[0], s), inner(y, z) + t + 0.5 * (1 - s)), y, z]); }
    for (let k = 0; k < 3; k++) for (let i = 2; i < 9; i++) P[i][0] = Math.max(P[i][0], (P[i - 1][0] + P[i + 1][0]) / 2);
    const mid = lerp(2, zb, 0.5); P.push([inner(ye, mid) + t, ye, mid]);
    for (const [y, z] of run(zb)) P.push([inner(y, z) + t, y, z]);
    return P;
  }

  const _fits = Object.create(null);
  function fit(style, who, far) {
    const shape = (STYLES[style] || {}).shape || style, SH = SHAPES[shape] || SHAPES.wayfarer, key = faceKey(who == null ? "m" : who, far), k = shape + "|" + key;
    if (_fits[k]) return _fits[k];
    const F = faceOf(key), W = fitFront(SH, F), R = SH.rim, A = SH.arm, fitd = Object.assign({ shape, SH, F, form: F.form, nose: F.id }, W);
    if (SH.goggle) return (_fits[k] = fitd);
    // the hinge: at the outer end of the rim, behind it
    let xo;
    if (SH.pane) { const e = SH.pane[SH.pane.length - 1]; xo = e[0] + 0.6; fitd.h = [xo, W.ly + SH.hinge]; }
    else {
      const O = outlineOf(SH, 60), N = outward(O); xo = -99; let y = 0;
      for (let i = 0; i < O.length; i++) { const w = rimWidth(R, N[i]), px = O[i][0] + N[i][0] * w, py = O[i][1] + N[i][1] * w; if (O[i][0] > 0 && Math.abs(py - SH.hinge) < 3 && px > xo) { xo = px; y = py; } }
      fitd.h = [W.lx + xo, W.ly + SH.hinge];
    }
    const t = A.wire ? A.wire : A.t, in_ = A.wire ? -1.6 : R.half ? 0.4 : A.t + 0.25, hx = fitd.h[0] - in_, hy = fitd.h[1], hz = W.zf(fitd.h[0], hy) - (A.wire ? 4.5 : W.back + 0.1);
    fitd.t = t; fitd.arm = fitArm(F, [hx, hy, hz], A.wire ? 1.5 : A.t, A.wire ? 2.0 : A.h1, false);
    if (SH.pads || R.half) {
      // a pad lies on the side of the nose, where that is as far back as its wire reaches
      const y = F.eye[1] - (R.half ? 9 : 10.5), reach = W.zf(9, y) - W.back - (R.half ? 1.6 : 3.2); let x = 7; while (x < 15 && F.z(x, y) > reach) x += 0.25;
      const g = 2.5, n = norm([-(F.z(x + g, y) - F.z(x - g, y)) / (2 * g), -(F.z(x, y + 4) - F.z(x, y - 4)) / 8, 1]);
      fitd.pad = { p: [x, y, F.z(x, y)], n };
    }
    return (_fits[k] = fitd);
  }

  /* ================================================================ SHAPES
     A part is a list of corners, each with a colour and a finish [metal,
     rough, tortoise]. Corners shared by two faces shine as one round edge. */
  function Part() { this.p = []; this.c = []; this.x = []; this.i = []; }
  Part.prototype.v = function (q, L) { this.p.push(q[0], q[1], q[2]); this.c.push(L.c[0], L.c[1], L.c[2], L.a == null ? 1 : L.a); this.x.push(L.x[0], L.x[1], L.x[2]); return this.p.length / 3 - 1; };
  Part.prototype.t = function (a, b, c) { this.i.push(a, b, c); };
  Part.prototype.q = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  Part.prototype.mirror = function () {
    const n = this.p.length / 3, m = this.i.length;
    for (let k = 0; k < n; k++) { this.p.push(-this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]); for (let j = 0; j < 4; j++) this.c.push(this.c[k * 4 + j]); for (let j = 0; j < 3; j++) this.x.push(this.x[k * 3 + j]); }
    for (let k = 0; k < m; k += 3) this.i.push(this.i[k] + n, this.i[k + 2] + n, this.i[k + 1] + n);
  };
  const look = (name) => { const f = FRAME[name] || FRAME.acetate; return { c: rgb(f[0]), x: [f[1], f[2], f[3] || 0] }; };
  // rows of a sheet: g[j][i]; closed round i (loop) or not
  function rows(P, G, L, loop) {
    const ix = G.map((r) => r.map((q) => P.v(q, L)));
    for (let j = 0; j + 1 < G.length; j++) for (let i = 0; i < (loop ? G[j].length : G[j].length - 1); i++) { const k = (i + 1) % G[j].length; P.q(ix[j][i], ix[j][k], ix[j + 1][k], ix[j + 1][i]); }
    return ix;
  }
  /* a section carried along a line. at(k) -> {a, b, ka, kb}: which way the section's first axis points there (straightened against
     the line), and how much of it there is along either */
  function sweep(P, line, sec, L, at, capA, capB) {
    const n = line.length, G = [];
    for (let k = 0; k < n; k++) {
      const T = norm(sub(line[Math.min(n - 1, k + 1)], line[Math.max(0, k - 1)])), q = at(k, line[k], T), a = norm(add3(q.a, T, -dot(q.a, T))), b = cross(T, a), ka = q.ka == null ? 1 : q.ka, kb = q.kb == null ? 1 : q.kb;
      G.push(sec.map(([s, t]) => add3(add3(line[k], a, s * ka), b, t * kb)));
    }
    const ix = rows(P, G, L, true), fan = (k, turn) => { const c = P.v(line[k], L), r = ix[k]; for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; if (turn) P.t(c, r[i], r[j]); else P.t(c, r[j], r[i]); } };
    if (capA) fan(0, false); if (capB) fan(n - 1, true);
    return ix;
  }
  function loop(P, line, sec, L, at) {
    const n = line.length, G = [];
    for (let k = 0; k < n; k++) { const T = norm(sub(line[(k + 1) % n], line[(k + n - 1) % n])), o = at(k), a = norm(add3(o, T, -dot(o, T))), b = cross(T, a); G.push(sec.map(([s, t]) => add3(add3(line[k], a, s), b, t))); }
    G.push(G[0]); rows(P, G, L, true);
  }
  const disc = (r, n, k) => { const s = []; for (let j = 0; j < n; j++) { const t = j / n * TAU; s.push([r * Math.cos(t), r * (k || 1) * Math.sin(t)]); } return s; };
  const slab = (w, h, c) => { c = Math.min(c || 1, w * 0.9, h * 0.9); const d = c * 0.3; return [[w, -h + c], [w, h - c], [w - d, h - d], [w - c, h], [-w + c, h], [-w + d, h - d], [-w, h - c], [-w, -h + c], [-w + d, -h + d], [-w + c, -h], [w - c, -h], [w - d, -h + d]]; };
  // an egg: its middle and three half axes
  function egg(P, c, u, v, w, L, nu, nv) {
    const G = []; for (let i = 0; i <= nv; i++) { const f = -PI / 2 + PI * i / nv, r = []; for (let j = 0; j < nu; j++) { const t = j / nu * TAU, k = Math.cos(f) + 1e-4; r.push(add3(add3(add3(c, u, Math.cos(t) * k), v, Math.sin(t) * k), w, Math.sin(f))); } G.push(r); }
    rows(P, G, L, true);
  }
  // the band between an inner loop and an outer line round it (closed), corner by corner, by the shorter way across
  function zip(P, A, B, up) {
    const n = A.length, m = B.length, pos = (i) => [P.p[i * 3], P.p[i * 3 + 1]], d = (i, j) => { const a = pos(i), b = pos(j); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    let j0 = 0; for (let j = 1; j < m; j++) if (d(A[0], B[j]) < d(A[0], B[j0])) j0 = j;
    let i = 0, j = 0; while (i < n || j < m) {
      const a = A[i % n], b = B[(j0 + j) % m], a2 = A[(i + 1) % n], b2 = B[(j0 + j + 1) % m], stepA = j >= m || (i < n && d(a2, b) <= d(a, b2));
      if (stepA) { if (up) P.t(a, b, a2); else P.t(b, a, a2); i++; } else { if (up) P.t(a, b, b2); else P.t(b, a, b2); j++; }
    }
  }

  /* ---- THE GLASS: a pane a millimetre and a half thick, its edge seen where no rim hides it */
  function glassLook(g, y, top, low) { const t = sm((top - y) / Math.max(1, top - low)), a = rgb(g.top[0]), b = rgb(g.low[0]); return { c: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], a: lerp(g.top[1], g.low[1], t), x: [0, 0, 0] }; }
  function lensOf(G, Fi, glass, bare) {
    const SH = Fi.SH, O = outlineOf(SH, 40), top = Math.max(...O.map((p) => p[1])), low = -Math.max(...O.map((p) => -p[1])), at = (p, k, up) => Fi.on(Fi.lx + p[0] * k, Fi.ly + p[1] * k, SH.bulge * (1 - k * k) + up);
    const R = [0.32, 0.62, 0.86, 1], ix = R.map((k) => O.map((p) => G.v(at(p, k, 0), glassLook(glass, p[1] * k, top, low)))), c = G.v(at([0, 0], 0, 0), glassLook(glass, 0, top, low));
    for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; G.t(c, ix[0][i], ix[0][j]); for (let k = 0; k < 3; k++) G.q(ix[k][i], ix[k + 1][i], ix[k + 1][j], ix[k][j]); }
    if (bare) { const e = O.map((p) => glassLook(glass, p[1], top, low)), a = O.map((p, i) => G.v(at(p, 1, 0), Object.assign({}, e[i], { a: 0.96 }))), b = O.map((p, i) => G.v(at(p, 1, -2.0), Object.assign({}, e[i], { a: 0.96 }))); for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; G.q(a[i], b[i], b[j], a[j]); } }
  }
  // a pane from temple to temple: the edges of its right half, the lower one cut out round this nose
  function paneOf(Fi) {
    const SH = Fi.SH, F = Fi.F, src = SH.pane || SH.goggle, P = smooth(src, 19, true), gap = SH.goggle ? 8 : 1.0;
    return P.map(([x, b, t]) => { x = Math.max(0, x); let lo = Fi.ly + b; const hi = Fi.ly + t; if (x < 19) { let y = hi - 7; while (y > lo && F.z(x, y) + gap < Fi.zf(x, y) - 1.4) y -= 0.5; lo = Math.max(lo, y); } return [x, lo, hi]; });
  }
  function paneLens(G, Fi, glass, E, bare) {
    const M = 6, top = Math.max(...E.map((e) => e[2])), low = Math.min(...E.map((e) => e[1])), pt = (e, k, up) => { const y = lerp(e[1], e[2], k); return Fi.on(e[0], y, up); };
    const ix = E.map((e) => Array.from({ length: M + 1 }, (_, j) => G.v(pt(e, j / M, 0), glassLook(glass, lerp(e[1], e[2], j / M), top, low))));
    for (let i = 0; i + 1 < E.length; i++) for (let j = 0; j < M; j++) G.q(ix[i][j], ix[i + 1][j], ix[i + 1][j + 1], ix[i][j + 1]);
    if (bare) { const L = (e) => Object.assign(glassLook(glass, e[1], top, low), { a: 0.96 }), a = E.map((e) => G.v(pt(e, 0, 0), L(e))), b = E.map((e) => G.v(pt(e, 0, -2.2), L(e))); for (let i = 0; i + 1 < E.length; i++) G.q(a[i], b[i], b[i + 1], a[i + 1]); }
  }

  /* ---- A FRAME OF WIRE */
  function wireFrame(P, Fi, L) {
    const SH = Fi.SH, r = SH.rim.wire, O = outlineOf(SH, 40), N = outward(O), n = O.length, F = Fi.F;
    const rim = O.map((p, i) => Fi.on(Fi.lx + p[0] + N[i][0] * r, Fi.ly + p[1] + N[i][1] * r, 0)), flat = [N.map((q) => [q[0], q[1], 0])][0];
    loop(P, rim, [[r, -0.55], [r, 0.55], [0.2, 1.05], [-r, 0.6], [-r, -0.6], [0.2, -1.05]], L, (i) => flat[i]);
    const near = (x, y) => { let b = 0, d = 1e9; for (let i = 0; i < n; i++) { const q = Math.hypot(O[i][0] - x, O[i][1] - y); if (q < d) { d = q; b = i; } } return rim[b]; };
    const w = Math.max(...O.map((p) => -p[0])), hTop = Math.max(...O.map((p) => p[1])), up = () => ({ a: [0, 1, 0] });
    // over the nose: from the inside of the rim across, never into the skin
    const across = (A, yMid, ra, rb) => { const Q = []; for (let i = 0; i <= 6; i++) { const t = i / 6, x = A[0] * t, y = lerp(yMid, A[1], t * t); Q.push([x, y, Math.max(Fi.zf(x, y) + 0.2, F.z(x, y) + 0.9 + rb)]); } sweep(P, Q, disc(ra, 6, rb / ra), L, up); };
    if (SH.bridge === "double") { const A = near(-w + 5, hTop - 4.5); across(A, A[1] + 1.2, 0.75, 1.15); const B = near(-w, hTop * 0.28); across(B, B[1] + 6.4, 0.8, 0.8); }
    else { const B = near(-w, hTop * 0.34); across(B, B[1] + 4.6, 0.85, 0.85); }
    // the pads, on their wires
    const pd = Fi.pad, silk = look("pad"), g = add3(pd.p, pd.n, 1.15), tall = norm(add3([0.16, 1, 0], pd.n, -dot([0.16, 1, 0], pd.n))), wide = cross(tall, pd.n);
    egg(P, g, wide.map((v) => v * 3.4), tall.map((v) => v * 6.6), pd.n.map((v) => v * 1.1), silk, 10, 6);
    const A = near(-w, pd.p[1] - Fi.ly + 5), B = add3(g, pd.n, 1.6);
    sweep(P, smooth([A, [A[0] - 0.9, A[1] - 0.4, A[2] - 2.2], [lerp(A[0], B[0], 0.55) - 0.4, lerp(A[1], B[1], 0.6), Math.min(A[2], B[2]) - 0.4 + 1.2], B, add3(g, pd.n, 0.4)], 9, true), disc(0.5, 5), L, () => ({ a: [0, 1, 0] }), false, true);
    // the lug and the hinge
    const Hh = Fi.arm[0], C = near(...[Fi.h[0] - Fi.lx, Fi.h[1] - Fi.ly]);
    sweep(P, [[C[0] - 0.6, Hh[1], C[2]], [Hh[0] - 0.2, Hh[1], C[2] - 0.4], [Hh[0] + 0.1, Hh[1], C[2] - 2.2], [Hh[0], Hh[1], Hh[2]]], slab(0.8, 1.9, 0.5), L, (k, p, T) => ({ a: Math.abs(T[2]) > 0.7 ? [1, 0, 0] : [0, 0, 1] }), true, true);
    sweep(P, [[Hh[0] - 1.0, Hh[1] - 2.4, Hh[2] - 0.6], [Hh[0] - 1.0, Hh[1] + 2.4, Hh[2] - 0.6]], disc(1.0, 7), L, () => ({ a: [1, 0, 0] }), true, true);
    // the arm: wire, then a sleeve of plastic over the ear and down
    const Q = smooth(Fi.arm, 34, true), len = [0]; for (let i = 1; i < Q.length; i++) len.push(len[i - 1] + Math.hypot(...sub(Q[i], Q[i - 1])));
    const total = len[len.length - 1], cut = len.findIndex((s) => s > total - SH.arm.sleeve), aw = SH.arm.wire, side = () => ({ a: [1, 0, 0] });
    sweep(P, Q.slice(0, cut + 2), slab(aw, aw * 1.5, 0.4), L, side, true, false);
    const S = Q.slice(cut), m = S.length - 1;
    sweep(P, S, disc(1.35, 8, 1.42), look("sleeve"), (k) => { const e = Math.min(1, 0.72 + k * 0.10), z = k === m ? 0.55 : 1; return { a: [1, 0, 0], ka: e * z, kb: e * z }; }, true, true);
  }

  /* ---- A FRAME CUT FROM A SHEET of acetate: the front in one piece, bridge and all */
  function plateFrame(P, Fi, L) {
    const SH = Fi.SH, R = SH.rim, F = Fi.F, O = outlineOf(SH, 56), N = outward(O), n = O.length, h = R.thick / 2, lx = Fi.lx, ly = Fi.ly;
    const Q = O.map((p, i) => { const w = rimWidth(R, N[i]); return [lx + p[0] + N[i][0] * w, ly + p[1] + N[i][1] * w]; });
    // where the bridge leaves the rim, above and below
    let a = -1, b = -1, sa = 1e9, sb = 1e9; const yTop = Math.max(...Q.map((q) => q[1]));
    for (let i = 0; i < n; i++) { if (N[i][0] > -0.05) continue; const da = Math.abs(N[i][1] - 0.80), db = Math.abs(N[i][1] - (SH.bridge === "keyhole" ? 0.16 : -0.02)); if (N[i][1] > 0 && da < sa) { sa = da; a = i; } if (db < sb && Q[i][1] < yTop - 8) { sb = db; b = i; } }
    const top0 = Q[a][1] - (SH.bridge === "keyhole" ? 0.6 : 1.6), clear = (x, y) => F.z(x, y) + 0.35 < Fi.zf(x, y) - h;
    // the ridge of the nose carries it: the arch is cut where the sheet meets the skin
    const under = (x, want) => { let y = top0 - 4.2; const lo = Math.min(want, y); while (y > lo && clear(x, y - 0.4)) y -= 0.4; return y; };
    const xb = Q[b][0], yb = Q[b][1], arch = [], bar = [];
    for (let i = 0; i <= 5; i++) { const x = xb * (1 - i / 5), k = i / 5, want = lerp(yb, top0 - SH.deep, Math.pow(Math.sin(k * PI / 2), SH.bridge === "keyhole" ? 0.55 : 0.9)); arch.push([x, i ? Math.max(want, under(x, want)) : yb]); }
    for (let i = 0; i <= 4; i++) { const k = i / 4, x = Q[a][0] * k; bar.push([x, lerp(top0, Q[a][1], k * k)]); }
    // round the outside: along the bridge's top, over the lens and round it (the edge runs counter-clockwise), up the nose, under the bridge
    const line = bar.slice(0, 4); for (let i = a; ; i = (i + n - 1) % n) { line.push(Q[i]); if (i === b) break; } line.push(...arch.slice(1)); const m = line.length;
    const inset = (d) => line.map((p, i) => { const u = line[Math.max(0, i - 1)], v = line[Math.min(m - 1, i + 1)]; let tx = v[0] - u[0], ty = v[1] - u[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; if (i === 0 || i === m - 1) { tx = i ? -1 : 1; ty = 0; } return [i === 0 || i === m - 1 ? 0 : Math.max(0, p[0] + ty * d), p[1] - tx * d]; });
    const e1 = inset(1.0), e2 = inset(0.3), put = (pts, up) => pts.map((q) => P.v(Fi.on(q[0], q[1], up), L)), hole = (w) => O.map((p, i) => [lx + p[0] + N[i][0] * w, ly + p[1] + N[i][1] * w]);
    const strip = (A, B, closed) => { for (let i = 0; i < (closed ? A.length : A.length - 1); i++) { const j = (i + 1) % A.length; P.q(A[i], A[j], B[j], B[i]); } };
    // outside, front to back: the face, a rounded edge, the flat of the edge, a rounded edge, the back
    const o0 = put(e1, h), o1 = put(e2, h - 0.35), o2 = put(line, h - 1.1), o3 = put(line, -h + 0.8), o4 = put(e1, -h);
    strip(o0, o1); strip(o1, o2); strip(o2, o3); strip(o3, o4);
    const i0 = put(hole(0.9), h), i1 = put(hole(0.25), h - 0.4), i2 = put(hole(0), h - 1.2), i3 = put(hole(0), -h + 0.6), i4 = put(hole(0.6), -h);
    strip(i0, i1, true); strip(i1, i2, true); strip(i2, i3, true); strip(i3, i4, true);
    // (the outer line runs clockwise: closed over the seam in the middle)
    zip(P, i0, o0.slice().reverse(), true); zip(P, i4, o4.slice().reverse(), false);
    // two pins hold each hinge, and shine on the front and on the arm
    const H = Fi.arm[0], hx = Fi.h[0], pin = look("pin");
    if (SH.pins) for (const s of [-1, 1]) { const x = hx - 5.2, y = H[1] + s * 1.7, c = Fi.on(x, y, h), nn = Fi.nrm(x, y); egg(P, c, [1.5, 0, -1.5 * nn[0]], [0, 0.85, 0], nn.map((v) => v * 0.4), pin, 7, 4); }
    const A = SH.arm, T = smooth(Fi.arm, 36, true), len = [0]; for (let i = 1; i < T.length; i++) len.push(len[i - 1] + Math.hypot(...sub(T[i], T[i - 1])));
    const total = len[len.length - 1], sec = slab(1, 1, 0.42);
    sweep(P, T, sec, L, (k) => { const s = len[k], e = total - s, hh = lerp(A.h0, A.h1, sm(s / 88)) * (e < 30 ? 1 + 0.32 * sm((30 - e) / 26) : 1), z = Math.sqrt(cl((e + 0.4) / 5)); return { a: [1, 0, 0], ka: A.t * (0.35 + 0.65 * z) * (e < 40 ? 0.92 : 1), kb: hh * (0.30 + 0.70 * z) }; }, true, true);
    if (SH.pins) for (const s of [-1, 1]) { const c = add3(add3(T[2], [0, s * 1.7, 0], 1), [1, 0, 0], A.t); egg(P, c, [0, 0, -1.5], [0, 0.85, 0], [0.4, 0, 0], pin, 7, 4); }
  }

  /* ---- A HALF RIM: one bar from the nose over the lens, round the corner and back over the ear */
  function halfFrame(P, Fi, L, E) {
    const SH = Fi.SH, F = Fi.F, [t0, h0] = SH.rim.half, A = SH.arm, line = [];
    if (E) for (let i = 0; i < E.length; i += 2) line.push(Fi.on(E[i][0], E[i][2] - 0.6, -0.4));
    else {
      const O = outlineOf(SH, 56), N = outward(O), top = []; for (let i = 0; i < O.length; i++) if (N[i][1] > 0.02) top.push([Fi.lx + O[i][0], Fi.ly + O[i][1] - 0.4]);
      top.sort((p, q) => p[0] - q[0]); const y0 = top[0][1];
      for (const k of [0, 0.5]) { const x = top[0][0] * k, y = lerp(y0 + 2.4, y0, k); line.push([x, y, Math.max(Fi.zf(x, y) - 0.4, F.z(x, y) + 1.0 + t0)]); }
      for (let i = 0; i < top.length; i += 2) line.push(Fi.on(top[i][0], top[i][1], -0.4));
    }
    const front = line.length, H = Fi.arm[0], last = line[front - 1];
    line.push([lerp(last[0], H[0], 0.7) + 0.9, lerp(last[1], H[1], 0.7), lerp(last[2], H[2], 0.55)]); for (let i = 0; i < Fi.arm.length; i++) line.push(Fi.arm[i]);
    const Q = smooth(line, 58, true), len = [0]; for (let i = 1; i < Q.length; i++) len.push(len[i - 1] + Math.hypot(...sub(Q[i], Q[i - 1])));
    const total = len[len.length - 1], atH = len[Math.round(front / (line.length - 1) * 57)];
    // (its thickness lies across the way the head's side faces: forward in front, outward at the temple)
    const facing = (k, p) => { const q = cl((len[k] - atH + 16) / 26), nn = Fi.nrm(Math.min(p[0], SH.rx * 0.9), p[1]); return norm([lerp(nn[0], 1, sm(q)), 0, lerp(nn[2], 0.02, sm(q))]); };
    const at = (k, p) => { const s = len[k], e = total - s, u = cl((s - atH + 14) / 22), hh = s < atH ? lerp(h0, A.h0 * 0.86, sm(u)) : lerp(A.h0, A.h1, sm((s - atH) / 90)), z = Math.sqrt(cl((e + 0.4) / 5)); return { a: facing(k, p), ka: lerp(t0, A.t, sm(u)) * (0.35 + 0.65 * z), kb: hh * (0.3 + 0.7 * z) }; };
    const sock = SH.socks ? len.findIndex((s) => s > total - 52) : Q.length - 1;
    sweep(P, Q.slice(0, sock + 1), slab(1, 1, 0.5), L, at);
    if (sock < Q.length - 1) sweep(P, Q.slice(sock), slab(1, 1, 0.6), look("rubber"), (k, p) => { const q = at(k + sock, p); return { a: q.a, ka: q.ka * 1.16, kb: q.kb * 1.10 }; }, true, true);
    // the rubber on the nose, and what holds it
    const pd = Fi.pad, g = add3(pd.p, pd.n, 1.0), tall = norm(add3([0.2, 1, 0], pd.n, -dot([0.2, 1, 0], pd.n))), wide = cross(tall, pd.n), rub = look("rubber");
    egg(P, g, wide.map((v) => v * 2.7), tall.map((v) => v * 7.2), pd.n.map((v) => v * 1.0), rub, 9, 6);
    const B = Q[E ? 3 : 5], top = add3(g, tall, 5.2);
    sweep(P, smooth([[B[0] * 0.8 + 1.2, B[1] - 0.6, B[2] - 1.2], [lerp(B[0], top[0], 0.5) + 0.6, lerp(B[1], top[1], 0.5), lerp(B[2], top[2], 0.62)], top], 6, true), disc(1.0, 6), rub, () => ({ a: [1, 0, 0] }), true, true);
  }

  /* ---- GOGGLES: frame, foam and strap */
  function goggles(P, Fi, L, E, hatlike) {
    const F = Fi.F, SH = Fi.SH, foam = look("foam"), band = look("strap");
    // round the pane: over the top from the middle outward, down, and back in along the bottom
    const edge = E.map((e) => [e[0], e[2]]).concat(E.slice().reverse().map((e) => [e[0], e[1]])), m = edge.length, line = edge.map((p) => Fi.on(p[0], p[1], 0));
    const outs = edge.map((p, i) => { const u = edge[Math.max(0, i - 1)], v = edge[Math.min(m - 1, i + 1)], tx = v[0] - u[0], ty = v[1] - u[1], l = Math.hypot(tx, ty) || 1; return i === 0 ? [0, 1] : i === m - 1 ? [0, -1] : [-ty / l, tx / l]; });
    const on = (i, w, up) => { const q = add3(line[i], [outs[i][0], outs[i][1], 0], w); if (i === 0 || i === m - 1) q[0] = 0; return add3(q, Fi.nrm(edge[i][0], edge[i][1]), up); };
    const col = (list) => rows(P, list.map(([w, up]) => edge.map((_, i) => on(i, w, up))).reverse(), L, false);
    col([[-1.6, 0.6], [-1.0, 2.0], [1.4, 2.6], [3.6, 1.4], [4.4, -1.6], [4.6, -7], [4.0, -9]]);
    // three layers of foam, pressed onto the face it goes on
    const G = [[], [], []];
    for (let i = 0; i < m; i++) { const a = on(i, 3.2, -9), x = a[0] - outs[i][0] * 2.5, y = a[1] - outs[i][1] * 2.5; let z = F.z(x, y); if (!(z > 0) || z > a[2] - 1) z = a[2] - 3; z = Math.max(z + 0.8, a[2] - 26); const e = [i === 0 || i === m - 1 ? 0 : x, y, z]; G[0].push(a); G[1].push([lerp(a[0], e[0], 0.5) + outs[i][0] * 1.4, lerp(a[1], e[1], 0.5) + outs[i][1] * 1.4, lerp(a[2], e[2], 0.5)]); G[2].push(e); }
    rows(P, G.reverse(), foam, false);
    // the strap: from the side of the frame round over the ears to the back of the head, on the skin or on what is worn there
    const S = CBZ.charHeadSurface(F.form), U = F.U, y0 = Fi.ly + SH.hinge, a0 = on(E.length - 1, 1.5, -4), Q = [[a0[0] - 1, y0, a0[2] + 1]];
    for (let i = 0; i <= 16; i++) { const a = lerp(1.02, PI, i / 16), y = lerp(y0, F.eye[1] + 26, sm(i / 9)), q = S.hit([0, y / U[1], 0], [Math.sin(a) / U[0], 0, Math.cos(a) / U[2]]).p, l = 3.2 + 2.4 * sm(i / 5); Q.push([q[0] * U[0] + Math.sin(a) * l, y, q[2] * U[2] + Math.cos(a) * l]); }
    Q[1][0] = Math.max(Q[1][0], lerp(Q[0][0], Q[2][0], 0.5)); Q[Q.length - 1][0] = 0;
    const T = smooth(Q, 26, true), flat = (k, p) => ({ a: norm([p[0], 0, p[2] + 6]) }); T[T.length - 1][0] = 0;
    sweep(P, T, slab(0.9, 19, 0.5), band, flat, true);
    for (const y of [-11, 11]) sweep(P, T.slice(1), slab(1.05, 2.2, 0.3), L, (k, p) => ({ a: norm([p[0], 0, p[2] + 6]), ka: 1 }), false, false), offset(P, T.length - 1, 12, y);
    sweep(P, T.slice(0, 3), slab(2.2, 21, 1.4), L, flat, true, true);
    const w = T[13], n = norm([w[0], 0, w[2] + 6]); sweep(P, [add3(add3(w, n, 1.4), [0, -20.5, 0], 1), add3(add3(w, n, 1.4), [0, 20.5, 0], 1)], slab(1.0, 5, 0.6), foam, () => ({ a: n }), true, true);
  }
  // (moves the last n rows of m corners up)
  function offset(P, n, m, y) { for (let i = P.p.length - n * m * 3; i < P.p.length; i += 3) P.p[i + 1] += y; }

  /* ---- IN A CROWD: the front as two dark lenses in a rim, two bars for arms */
  function crowdPair(P, Fi, style) {
    const SH = Fi.SH, g = GLASS[style.lens], f = look(style.frame), dark = { c: f.x[2] ? [0.30, 0.16, 0.07] : f.c.map((v) => v * (f.x[0] ? 0.86 : 1)), x: [0, 1, 0] };
    // (what is thrown back is part of a far lens' colour, the sky in its upper half; what shows through it is skin)
    const tone = (y, top, low) => { const q = glassLook(g, y, top, low), b = rgb(g.back), k = g.f0 * (0.16 + 0.62 * sm((y - lerp(low, top, 0.42)) / Math.max(1, (top - low) * 0.5))); return { c: q.c.map((v, j) => Math.min(1, v * q.a + (1 - q.a) * [0.52, 0.36, 0.28][j] + b[j] * k)), x: [0, 1, 0] }; };
    const flat = (A, B, L) => { for (const s of [0, 1]) { const v = [A[0], A[1], B[1], B[0]].map((q) => P.v(q, L)); if (s) P.q(v[0], v[1], v[2], v[3]); else P.q(v[3], v[2], v[1], v[0]); } };
    let H;
    if (SH.o) {
      const O = outlineOf(SH, 12), N = outward(O), top = Math.max(...O.map((p) => p[1])), low = -Math.max(...O.map((p) => -p[1])), w = (i) => (SH.rim.half ? (N[i][1] > 0.02 ? 3.0 : 0.01) : Math.max(1.7, rimWidth(SH.rim, N[i])));
      const at = (p, up) => Fi.on(Fi.lx + p[0], Fi.ly + p[1], up), c = P.v(at([0, 0], SH.bulge + 0.6), tone(0, top, low)), a = O.map((p) => P.v(at(p, 0.4), tone(p[1], top, low))), b = O.map((p, i) => P.v(at(p, 0.6), dark)), e = O.map((p, i) => P.v(at([p[0] + N[i][0] * w(i), p[1] + N[i][1] * w(i)], 0.4), dark));
      for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; P.t(c, a[i], a[j]); P.q(b[i], e[i], e[j], b[j]); }
      const yb = SH.rim.half || SH.bridge === "double" ? top * 0.72 : top * 0.42, xb = Math.min(...O.map((p) => p[0])), hb = SH.rim.thick ? 3.2 : 1.6, za = Math.max(Fi.zf(0, Fi.ly + yb) + 0.8, Fi.F.z(0, Fi.ly + yb) + 1.6), xi = Fi.lx + xb + 2.5;
      const v = [[0, Fi.ly + yb + 1 + hb, za], [0, Fi.ly + yb + 1 - hb, za], [xi, Fi.ly + yb - hb, za], [xi, Fi.ly + yb + hb, za]].map((q) => P.v(q, dark)); P.q(v[0], v[1], v[2], v[3]);
    } else {
      const E = paneOf(Fi).filter((_, i) => i % 3 === 0), top = Math.max(...E.map((e) => e[2])), low = Math.min(...E.map((e) => e[1])), wt = SH.goggle ? 5 : 3, wb = SH.goggle ? 5 : 0;
      const R = E.map((e) => [P.v(Fi.on(e[0], e[1], 0), tone(e[1], top, low)), P.v(Fi.on(e[0], (e[1] + e[2]) / 2, 0.6), tone((e[1] + e[2]) / 2, top, low)), P.v(Fi.on(e[0], e[2], 0), tone(e[2], top, low))]);
      for (let i = 0; i + 1 < E.length; i++) for (let j = 0; j < 2; j++) P.q(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]);
      const rim = (s, w) => { const r = E.map((e) => [P.v(Fi.on(e[0], e[s] + (s === 2 ? -0.6 : -w), 0.8), dark), P.v(Fi.on(e[0], e[s] + (s === 2 ? w : 0.6), 0.4), dark)]); for (let i = 0; i + 1 < E.length; i++) P.q(r[i][0], r[i + 1][0], r[i + 1][1], r[i][1]); };
      rim(2, wt); if (wb) rim(1, wb);
    }
    if (SH.goggle) {
      const S = CBZ.charHeadSurface(Fi.F.form), U = Fi.F.U, y0 = Fi.ly + SH.hinge; H = [Fi.on(84, y0, 0)];
      for (let i = 0; i <= 6; i++) { const a = lerp(1.1, PI, i / 6), y = lerp(y0, Fi.F.eye[1] + 26, sm(i / 4)), q = S.hit([0, y / U[1], 0], [Math.sin(a) / U[0], 0, Math.cos(a) / U[2]]).p; H.push([i === 6 ? 0 : q[0] * U[0] + Math.sin(a) * 7, y, q[2] * U[2] + Math.cos(a) * 7]); }
    } else H = [[Fi.h[0], Fi.h[1], Fi.zf(Fi.h[0], Fi.h[1])], Fi.arm[2], Fi.arm[5], Fi.arm[8], Fi.arm[11], Fi.arm[14]];
    const hh = (k) => (SH.goggle ? 19 : SH.arm.wire ? 1.5 : lerp(SH.arm.h0, SH.arm.h1, k)), strap = SH.goggle ? { c: rgb(FRAME.strap[0]), x: [0, 1, 0] } : dark;
    for (let i = 0; i + 1 < H.length; i++) flat([add3(H[i], [0, 1, 0], -hh(i / 5)), add3(H[i], [0, 1, 0], hh(i / 5))], [add3(H[i + 1], [0, 1, 0], -hh((i + 1) / 5)), add3(H[i + 1], [0, 1, 0], hh((i + 1) / 5))], strap);
  }

  /* ---- a pair, laid out for the machine: group 0 the frame, 1 the glass; in a crowd one solid shape */
  function bake(parts, U, far) {
    let nv = 0, ni = 0; for (const A of parts) { A.mirror(); nv += A.p.length / 3; ni += A.i.length; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = far ? new Float32Array(nv * 3) : new Uint8Array(nv * 4), X = far ? null : new Uint8Array(nv * 3), I = new Uint16Array(ni), g = new THREE.BufferGeometry(); let vo = 0, io = 0;
    parts.forEach((A, k) => { P.set(A.p, vo * 3); const n = A.p.length / 3; for (let i = 0; i < n; i++) { for (let j = 0; j < (far ? 3 : 4); j++) C[(vo + i) * (far ? 3 : 4) + j] = far ? cl(A.c[i * 4 + j]) : Math.round(cl(A.c[i * 4 + j]) * 255); if (X) for (let j = 0; j < 3; j++) X[(vo + i) * 3 + j] = Math.round(cl(A.x[i * 3 + j]) * 255); } for (let i = 0; i < A.i.length; i++) I[io + i] = A.i[i] + vo; if (!far) g.addGroup(io, A.i.length, k); vo += n; io += A.i.length; });
    for (let t = 0; t < ni; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); for (const o of [a, b, c]) { N[o] += n[0]; N[o + 1] += n[1]; N[o + 2] += n[2]; } }
    // (millimetres to the head's units; the two halves meet in the middle without a seam)
    for (let i = 0; i < nv * 3; i += 3) { if (Math.abs(P[i]) < 0.02) N[i] = 0; const n = norm([N[i] * U[0], N[i + 1] * U[1], N[i + 2] * U[2]]); for (let j = 0; j < 3; j++) { N[i + j] = n[j]; P[i + j] /= U[j]; } }
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, far ? 3 : 4, !far)); if (X) g.setAttribute("ewFx", new THREE.BufferAttribute(X, 3, true));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g._shared = true;
    return g;
  }
  function cut(id, who, far) {
    const st = STYLES[id] || STYLES.wayfarer, Fi = fit(id, who, far), SH = Fi.SH, P = new Part(), G = new Part(), glass = GLASS[st.lens], L = look(st.frame); let g;
    if (far) { crowdPair(P, Fi, st); g = bake([P], Fi.F.U, true); }
    else {
      const E = SH.o ? null : paneOf(Fi);
      if (SH.goggle) { goggles(P, Fi, L, E); paneLens(G, Fi, glass, E); }
      else if (SH.rim.half) { halfFrame(P, Fi, L, E); if (E) paneLens(G, Fi, glass, E, true); else lensOf(G, Fi, glass, true); }
      else { if (SH.rim.wire) wireFrame(P, Fi, L); else plateFrame(P, Fi, L); lensOf(G, Fi, glass); }
      g = bake([P, G], Fi.F.U);
    }
    g.userData.eyewear = id; g.name = "eyewear-" + id + (far ? "-far" : "");
    return g;
  }
  // (a form's own face, and everybody in a crowd: kept. One man's: with his face, character.js nearFace)
  const _geos = Object.create(null);
  function geometry(style, who, far) {
    const id = STYLES[style] ? style : styleFor(style) || "wayfarer", k = id + "|" + (who == null ? "m" : who) + (far ? "|far" : "");
    return _geos[k] || (_geos[k] = cut(id, who == null ? "m" : who, !!far));
  }

  /* ================================================================ MATERIALS
     One for every frame: metal, acetate and silicone are in its corners. One
     for each glass: what is behind it shows through its tint, and the street
     is thrown back over that at full strength (so it is laid on as light, not
     faded with the tint). Both reflect the jeweller's street (CBZ.jewel), as
     bright as the sky is now. */
  const SKY = `float ewSky = 1.0;
	#if NUM_HEMI_LIGHTS > 0
		ewSky = clamp(dot(hemisphereLights[0].skyColor, vec3(0.2126, 0.7152, 0.0722)) / 0.45, 0.10, 1.0);
	#endif
	radiance *= ewSky; iblIrradiance *= ewSky;
	#include <lights_fragment_end>`;
  function reflecting(m) { const env = CBZ.jewel && CBZ.jewel.env ? CBZ.jewel.env() : null; if (env) m.envMap = env; m._shared = true; if (CBZ.jewel && CBZ.jewel.adopt) CBZ.jewel.adopt(m); return m; }
  function frameShader(s) {
    s.vertexShader = "attribute vec3 ewFx;\nvarying vec3 vEw;\nvarying vec3 vEwP;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvEw = ewFx; vEwP = position * vec3(300.0, 406.0, 353.0);");
    s.fragmentShader = `varying vec3 vEw;
varying vec3 vEwP;
float ewHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ewNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(ewHash(i), ewHash(i + vec3(1, 0, 0)), f.x), mix(ewHash(i + vec3(0, 1, 0)), ewHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(ewHash(i + vec3(0, 0, 1)), ewHash(i + vec3(1, 0, 1)), f.x), mix(ewHash(i + vec3(0, 1, 1)), ewHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
` + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
	if (vEw.z > 0.5) { vec3 q = vEwP * vec3(0.16, 0.21, 0.16); float k = smoothstep(0.38, 0.62, 0.66 * ewNoise(q) + 0.34 * ewNoise(q * 2.7 + 9.0)); diffuseColor.rgb = mix(vec3(0.075, 0.032, 0.016), vec3(0.62, 0.34, 0.11), k); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vEw.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vEw.x;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n\tmaterial.specularColor = vec3(0.085); material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);")
      .replace("#include <lights_fragment_end>", SKY);
  }
  let _frame = null;
  function frameMat() {
    if (_frame) return _frame;
    _frame = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1.15 });
    _frame.onBeforeCompile = frameShader; _frame.customProgramCacheKey = () => "cbzEyewearFrame"; _frame.name = "eyewear-frame";
    return reflecting(_frame);
  }
  function glassShader(s) {
    s.uniforms.ewBack = this._ew.back; s.uniforms.ewAslant = this._ew.aslant;
    s.fragmentShader = "uniform vec3 ewBack;\nuniform vec3 ewAslant;\n" + s.fragmentShader
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
	float ewNV = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
	material.specularColor = mix(ewBack, ewAslant, pow(1.0 - ewNV, 1.6)); material.specularColorBlended = material.specularColor;`)
      .replace("#include <lights_fragment_end>", SKY)
      .replace("#include <opaque_fragment>", `float ewCover = 1.0 - (1.0 - diffuseColor.a) * (1.0 - clamp(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0));
	gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular, ewCover);`);
  }
  const _glass = Object.create(null);
  function glassMat(name) {
    if (_glass[name]) return _glass[name];
    const g = GLASS[name] || GLASS.smoke, tint = (h) => new THREE.Vector3(...rgb(h)).multiplyScalar(g.f0);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.05, envMapIntensity: 1.25, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    m._ew = { back: { value: tint(g.back) }, aslant: { value: tint(g.aslant == null ? g.back : g.aslant) } };
    m.onBeforeCompile = glassShader; m.customProgramCacheKey = () => "cbzEyewearGlass"; m.name = "eyewear-glass-" + name;
    return (_glass[name] = reflecting(m));
  }
  let _crowd = null;
  const crowdMat = () => _crowd || (_crowd = Object.assign(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), { _shared: true, name: "eyewear-crowd" }));
  const materials = (style) => [frameMat(), glassMat((STYLES[style] || STYLES.wayfarer).lens)];

  /* ================================================================ WORN */
  function dress(rig, m) {
    const R = rig.faceRest, id = m.userData.eyewear, form = (R && R.form) || rig.headForm || "m", own = !R || R.id == null || (R.near && !R.mid), far = !own;
    if (own) { const S = rig.head && rig.head.geometry && rig.head.geometry._cbzFace; m.geometry = S && R && R.id != null ? S.get("eyewear|" + id, () => cut(id, R.id, false)) : geometry(id, R && R.id != null ? R.id : form); m.material = materials(id); }
    else { m.geometry = geometry(id, form, true); m.material = crowdMat(); }
    m.userData.pedInstSkip = !far;
  }
  function make(rig, style) {
    const st = STYLES[style] ? style : styleFor(style);
    if (!st || !rig || !rig.neck || !CBZ.faces || typeof CBZ.charHeadSurface !== "function") return null;
    const m = new THREE.Mesh(new THREE.BufferGeometry(), null);
    m.scale.setScalar(CBZ.charHeadSurface(rig).hk || 1);
    m.name = "eyewear"; m.castShadow = false; m.receiveShadow = false; m.userData.eyewear = st; m.userData.clothingPart = "eyewear";
    dress(rig, m); rig._ew = true;
    return m;
  }
  function faceDress(rig) { if (rig && rig.neck) for (const o of rig.neck.children) if (o.userData.eyewear && o.isMesh) dress(rig, o); }

  // on a shelf: the pair as it is worn, or, by the hundred, its small shape
  function display(name, low) {
    const st = styleFor(name);
    if (!st || !CBZ.faces || !CBZ.charHeadSurface) return null;
    const g = geometry(st, "m", !!low), m = new THREE.Mesh(g, low ? crowdMat() : materials(st));
    if (!g.boundingBox) g.computeBoundingBox();
    // (a pair stands a head's units out of square: put them back)
    const U = CBZ.faces.D.unit.m, { min, max } = g.boundingBox, s = 0.001 * (SHAPES[STYLES[st].shape].goggle ? 0.94 : 1.03);
    m.scale.set(U[0] * s, U[1] * s, U[2] * s);
    m.position.set(0, -m.scale.y * min.y, -m.scale.z * (max.z + min.z) * 0.5);
    m.userData.eyewear = st;
    return m;
  }

  // Phones skip the second WebGL renderer. Give them the same cut and
  // lens finish as the mesh, projected straight on at inventory size.
  const cards = Object.create(null);
  function icon(name) {
    const id = styleFor(name), st = STYLES[id];
    if (!st) return "";
    if (cards[id]) return cards[id];
    const SH = SHAPES[st.shape], pane = SH.pane || SH.goggle, w = SH.rim && SH.rim.wire ? 1.8 : SH.goggle ? 5 : SH.rim.half ? 2.4 : 4.4, hex = (h) => "#" + h.toString(16).padStart(6, "0"), g = GLASS[st.lens], fg = hex(FRAME[st.frame][0]);
    const lx = pane ? 0 : Math.max(...SH.o.map((p) => -p[0])) + SH.dbl / 2, half = pane ? pane.map(([x, , t]) => [x, t]).concat(pane.slice().reverse().map(([x, b]) => [x, b])) : outlineOf(SH, 40).map(([x, y]) => [x + lx, y]);
    const mirror = half.map(([x, y]) => [-x, y]), poly = (pts) => pts.map(([x, y]) => x.toFixed(1) + "," + (-y).toFixed(1)).join(" "), xi = pane ? 0 : SH.dbl / 2, y1 = pane ? 0 : Math.max(...SH.o.map((p) => p[1]));
    const lens = (pane ? [half.concat(mirror.reverse())] : [half, mirror]).map((p) => '<polygon points="' + poly(p) + '" fill="url(#t)" stroke="' + fg + '" stroke-width="' + w + '"/>').join("");
    const bridge = pane ? "" : '<path d="M' + -xi + " " + -y1 * 0.35 + " Q0 " + -y1 * 0.75 + " " + xi + " " + -y1 * 0.35 + (SH.bridge === "double" ? " M" + -xi + " " + -y1 * 0.88 + " H" + xi : "") + '" stroke="' + fg + '" fill="none" stroke-width="' + w + '"/>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-76 -76 152 152"><defs><linearGradient id="t" x2="0" y2="1"><stop stop-color="' + hex(g.f0 > 0.4 ? g.aslant || g.back : g.top[0]) + '"/><stop offset=".38" stop-color="' + hex(g.f0 > 0.4 ? g.back : g.top[0]) + '"/><stop offset=".5" stop-color="' + hex(g.back) + '"/><stop offset=".56" stop-color="' + hex(g.low[0]) + '"/><stop offset="1" stop-color="' + hex(g.low[0]) + '"/></linearGradient></defs><g stroke-linejoin="round">' + bridge + lens + "</g></svg>";
    return (cards[id] = "data:image/svg+xml," + encodeURIComponent(svg));
  }
  // A newly issued pair hides street glasses until the kit comes off.
  function sync(rig) {
    if (!rig || !rig.neck) return;
    const combat = rig._combatKit && rig._combatKit.eyewear, uniform = rig._detailShades;
    const top = combat && combat.parent === rig.neck ? combat : uniform && uniform.parent === rig.neck ? uniform : null;
    for (const o of rig.neck.children) if (o.userData && o.userData.eyewear) o.visible = !top || o === top;
  }

  CBZ.eyewear = {
    version: 3, LOOK_STYLE, sync, display, icon, STYLES, SHAPES, styleFor, make, faceDress, geometry, materials, fit,
    // for tools/eyewear-check.mjs
    _face: faceOf,
  };
})();
