/* ============================================================
   entities/eyewear.js — SUNGLASSES, SPECTACLES AND GOGGLES.

   Every pair in the game comes from here: what the player and the street
   wear, what people need to see with, a bodyguard's shades, a soldier's eye
   protection, ski goggles, the shelf in the shop. They are cut in the
   millimetres of the face they go on (entities/faces.js): a real aviator's
   lens is 58 by 50 and its wire 1.2, so that is what is cut.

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
     specs(rig, outfit)       the spectacles he needs, if he does
     sync(rig)                which of several pairs shows
     styleFor(nameOrLook)     -> style for an item name / bling look
     geometry(style, form | face id, far), fit(style, form | face id, far)
     display(name, low), icon(name), STYLES, SHAPES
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
    // what people read in: a low rectangle of acetate; a round-shouldered pair of wire
    oblong: {
      o: [[-25, 9.4], [-20.4, 14.6], [-8, 16.2], [8, 16.6], [20, 15.8], [25.4, 11.4], [26, 3], [24.2, -7.4], [18.4, -14.4], [6, -16.6], [-8, -16.6], [-18.4, -13.6], [-24, -5]],
      dbl: 18, y: -3.5, rx: 230, ry: 320, lean: 8, bulge: 0.9, hinge: 9.5,
      rim: { top: 3.0, side: 3.2, bottom: 2.2, nose: 2.6, flare: 1.4, thick: 3.6 }, bridge: "keyhole", deep: 7, arm: { t: 1.7, h0: 4.4, h1: 2.6 }, pins: true,
    },
    panto: {
      o: [[-22.4, 8], [-17, 16.4], [-7, 20.2], [5, 20.6], [16, 17.2], [22.6, 9], [23.6, 0], [20.8, -10], [14, -17.6], [4, -21.2], [-6, -21], [-15, -16], [-20.8, -7]],
      dbl: 21, y: -3, rx: 230, ry: 260, lean: 8, bulge: 1.2, hinge: 8.5,
      rim: { wire: 0.58 }, bridge: "single", pads: true, arm: { wire: 0.68, sleeve: 44 },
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
  SHAPES.snow = { goggle, y: 0, rx: 100, ry: 330, lean: 3, hinge: 8 };
  SHAPES.toric = Object.assign({}, SHAPES.snow, { ry: 120, goggle: goggle.map(([x, b, t]) => [x, b * (x < 22 ? 1 : 1.08), t * 1.08]) });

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
    // spectacles, to see with (specsOf: who has which)
    reader: { shape: "oblong", frame: "acetate", lens: "clear" },
    horn: { shape: "wayfarer", frame: "tortoise", lens: "clear" },
    wire: { shape: "panto", frame: "gold", lens: "clear" },
    steel: { shape: "panto", frame: "titanium", lens: "clear" },
    cat: { shape: "cateye", frame: "plum", lens: "clear" },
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
    gold: [0xe2b85a, 0.86, 0.20], chrome: [0xdfe5ea, 0.92, 0.12], copper: [0xe09a78, 0.86, 0.20], titanium: [0x85878c, 0.86, 0.34],
    acetate: [0x060607, 0, 0.14], matte: [0x0d0e10, 0, 0.55], tortoise: [0x5a2c0e, 0, 0.16, 1], honey: [0x4c2108, 0, 0.15],
    bone: [0xc4b89e, 0, 0.24], wine: [0x3a0812, 0, 0.16], navy: [0x0e1c36, 0, 0.30], plum: [0x1a0509, 0, 0.16],
    sleeve: [0x120f0d, 0, 0.34], pad: [0xb9b2a2, 0, 0.24], rubber: [0x101113, 0, 0.72], foam: [0x0c0d0f, 0, 0.95], strap: [0x121316, 0, 0.86], pin: [0xcfd4d8, 1, 0.22],
  };
  const GLASS = {
    smoke: { top: [0x030405, 0.95], low: [0x07090b, 0.82], back: 0xc3ccd8, f0: 0.11 },
    g15: { top: [0x030704, 0.94], low: [0x0a120a, 0.78], back: 0xbccbc2, f0: 0.11 },
    amber: { top: [0x1c0b02, 0.90], low: [0x4a2407, 0.52], back: 0xd8c4a4, f0: 0.10 },
    rose: { top: [0x2a0912, 0.84], low: [0x6a1c2e, 0.42], back: 0xe0b9c4, f0: 0.10 },
    // (coated: what it throws back is faint and a little green)
    clear: { top: [0xf2f6f4, 0.035], low: [0xf2f6f4, 0.03], back: 0xc4e0d2, aslant: 0xb8c4ea, f0: 0.055, clear: true },
    eyepro: { top: [0x22282a, 0.30], low: [0x2a3234, 0.20], back: 0xcfdae0, f0: 0.10 },
    mirror: { top: [0x0a0f18, 0.98], low: [0x121a24, 0.95], back: 0xa9c6ea, aslant: 0x9a9ae0, f0: 0.70 },
    sportMirror: { top: [0x041214, 0.98], low: [0x06201e, 0.96], back: 0x35a89c, aslant: 0x3a62d8, f0: 0.66 },
    ember: { top: [0x1c0803, 0.98], low: [0x2c1004, 0.95], back: 0xff7a26, aslant: 0xe8c23a, f0: 0.76 },
    auric: { top: [0x1a1203, 0.98], low: [0x2c2008, 0.95], back: 0xf2c65a, aslant: 0xe88a4a, f0: 0.76 },
    ice: { top: [0x04101a, 0.97], low: [0x0a2430, 0.94], back: 0x66c8f4, aslant: 0x7a78e8, f0: 0.70 },
    aurora: { top: [0x0c0720, 0.97], low: [0x14102c, 0.94], back: 0x8a70ea, aslant: 0x3fc6a0, f0: 0.72 },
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
    let F = _faces.get(k); if (F) return F; if (CBZ.cutFirst) CBZ.cutFirst(() => faceOf(k));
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
    const get = (M, N, u, v) => { const a = Math.max(0, Math.min(N - 1.001, u)), b = Math.max(0, Math.min(H - 1.001, v - y0)), i = a | 0, j = b | 0, s = a - i, t = b - j, o = j * N + i, q0 = M[o], q1 = M[o + 1], q2 = M[o + N], q3 = M[o + N + 1]; if (Math.min(q0, q1, q2, q3) <= NONE) return Math.max(q0, q1, q2, q3); return lerp(lerp(q0, q1, s), lerp(q2, q3, s), t); };
    F = {
      key: k, id, form: K.form, U, eye: E, lash,
      z: (x, y) => get(front, X1 + 1, Math.abs(x), y), x: (y, z) => get(bone, W, z - Z0, y),
      over: (y, z) => { const i = Math.round(z - Z0), j = Math.round(y - y0); return i < 0 || i >= W || j < 0 || j >= H ? 999 : over[j * W + i]; },
    };
    if (_faces.size > 5) _faces.delete(_faces.keys().next().value); _faces.set(k, F);
    return F;
  }
  const faceKey = (who, far) => { const f = typeof who === "string" ? who.replace("+", "") : null; return f ? (far ? "+" + f : CBZ.charHeadSurface(f).nose) : who; };

  /* ================================================================ THE FIT */
  function outlineOf(SH, n) {
    const cut = Math.max(1, Math.round(n / SH.o.length));
    let P = SH.facets ? SH.o.flatMap((p, i) => { const q = SH.o[(i + 1) % SH.o.length]; return Array.from({ length: cut }, (_, k) => [lerp(p[0], q[0], k / cut), lerp(p[1], q[1], k / cut)]); }) : even(smooth(SH.o, 96), n), a = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return a < 0 ? P.reverse() : P;                    // (counter-clockwise, seen from the front)
  }
  // which way is out of the lens at each corner of its edge
  const outward = (P) => P.map((_, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  const rimWidth = (R, n) => (R.wire ? R.wire : R.half ? 0.6 : (n[1] > 0 ? R.top : R.bottom) * n[1] * n[1] + (n[0] > 0 ? R.side : R.nose) * n[0] * n[0] + R.flare * Math.pow(Math.max(0, n[0] * 0.80 + n[1] * 0.60), 8));

  // where the bridge of a frame cut from a sheet leaves the rim: its upper edge, over the middle of the lens
  function bridgeTop(SH) {
    if (SH.top != null) return SH.top;
    const O = outlineOf(SH, 56), N = outward(O); let y = 0, best = 9;
    O.forEach((p, i) => { const d = Math.abs(N[i][1] - 0.80); if (N[i][0] < -0.05 && N[i][1] > 0 && d < best) { best = d; y = p[1] + N[i][1] * rimWidth(SH.rim, N[i]); } });
    return (SH.top = y - (SH.bridge === "keyhole" ? 0.6 : 1.6));
  }
  function fitFront(SH, F) {
    const E = F.eye, R = SH.rim, back = R ? (R.thick ? R.thick / 2 : R.wire ? 1.0 : 1.3) : 2, one = SH.pane || SH.goggle;
    const O = one ? null : outlineOf(SH, 40), N = O && outward(O), ax = O ? Math.max(...O.map((p) => -p[0])) : 0;
    const sag = (x) => { const q = SH.rx * SH.rx - x * x; return SH.rx - Math.sqrt(Math.max(q, 1)); };
    // the points of it that must stay off him, five numbers each: x, y, how far behind the sheet it reaches, how much air, how far forward he is there
    const L = []; let n = 0; const add = (x, y, deep, air) => { L[n++] = x; L[n++] = y; L[n++] = deep; L[n++] = air; L[n++] = F.z(x, y); };
    const pts = (lx, ly) => {
      n = 0;
      if (R && R.half) { const [t0, h0] = R.half; for (const [x, y] of one ? one.map((e) => [e[0], e[2]]) : O.filter((_, i) => N[i][1] > 0.02).map((p) => [lx + p[0], p[1]])) { add(x, ly + y - 0.5 + h0, t0 + 0.4, 0.5); add(x, ly + y - 0.5 - h0, t0 + 0.4, 0.5); } }
      if (one) for (const [x, b, t] of one) for (const h of SH.goggle ? [t, lerp(t, b, 0.5), b] : [t, lerp(t, b, 0.5), Math.max(b, -14), b]) { if (x > 14 || h === t) add(x, ly + h, back, SH.goggle ? 11 : x < 14 ? 1.0 : h === b ? 1.6 : 2.4); }
      else {
        for (let i = 0; i < O.length; i++) { const w = rimWidth(R, N[i]); for (let k = 0; k < 2; k++) add(lx + O[i][0] + N[i][0] * w * k, ly + O[i][1] + N[i][1] * w * k, back, R.wire ? 0.9 : 0.7); }
        if (R.thick) for (const x of [0, 3, 6, 9]) for (const h of [0, 4]) add(x, ly + bridgeTop(SH) - h, back, 0.7);
        for (const k of [0.45, 0.8]) for (let i = 0; i < O.length; i += 2) add(lx + O[i][0] * k, ly + O[i][1] * k, 0.8 - (SH.bulge || 0) * (1 - k * k), 1.6);
      }
    };
    let best = null;
    for (let wide = 0; wide <= (one ? 0 : 4); wide++) for (let dy = -2; dy <= 1; dy++) {
      const lx = one ? 0 : ax + SH.dbl / 2 + wide, ly = E[1] + SH.y + dy; pts(lx, ly);
      for (let lean = SH.lean - 5; lean <= SH.lean + 5; lean++) {
        const tn = Math.tan(lean * PI / 180), S = (x, y) => -sag(x) + tn * (y - ly) - (y - ly) * (y - ly) / (2 * SH.ry);
        let z = 0, far = 0; for (let i = 0; i < n; i += 5) { const s = L[i + 4]; if (s > NONE) z = Math.max(z, s + L[i + 3] + L[i + 2] - S(L[i], L[i + 1])); }
        for (const l of F.lash) { const q = one ? 0 : ((l[0] - lx) * (l[0] - lx) + (l[1] - ly) * (l[1] - ly)) / 420; z = Math.max(z, l[2] + 1.7 - (SH.bulge || 0) * Math.max(0, 1 - q) - S(l[0], l[1])); }
        if (SH.goggle) z = Math.max(z, F.z(0, E[1] - 12) + 9);
        for (let i = 0; i < n; i += 5) { const s = L[i + 4]; if (s > NONE) far += Math.min(22, z + S(L[i], L[i + 1]) - L[i + 2] - s) / (n / 5); }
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
    const E = F.eye, air = 0.35, flat = Object.create(null);
    // the bone over the ear; what stands out from it lower down is the ear, where that is grown on
    const above = (z) => { const k = Math.round(z); if (flat[k] == null) flat[k] = Math.max(F.x(E[1] + 10, k), F.x(E[1] + 16, k), F.x(E[1] + 22, k)); return flat[k]; };
    const bone = (y, z) => { const b = F.x(y, z); return z < 14 && b > above(z) + 1.2 ? 0 : b; };
    const inner = (y, z) => (Math.max(bone(y, z), bone(y - hh, z), bone(y + hh, z), bone(y - hh, z + 2.5), bone(y - hh, z - 2.5)) || F.x(y, z)) + air;
    const past = (x, y, z) => { while (x < 96 && Math.max(F.z(x - t - 0.4, y), F.z(x - t - 0.4, y - hh), F.z(x - t - 0.4, y + hh)) > z - 0.4) x += 0.5; return x; };
    // is the ear in the way of an arm that lies on the bone here?
    const shut = (y, z) => !bone(y, z) || F.over(y, z) < inner(y, z) + 2 * t + air + 0.8;
    let ye = E[1] - 4; for (let z = -20; z <= 10; z++) for (let y = E[1] - 14; y < E[1] + 26; y++) if (shut(y, z)) ye = Math.max(ye, y);
    ye += hh + 0.8;
    const drop = plain ? 0 : 0.84, rb = 11, tip = plain ? 6 : 30;      // (how steep it goes down, how round it turns, how long it is there)
    const run = (zb) => { const L = []; for (let a = 0; a <= 3; a++) { const q = drop * a / 3; L.push([ye - rb * (1 - Math.cos(q)), zb - rb * Math.sin(q)]); } const e = L[3]; for (let s = 1; s <= 4; s++) L.push([e[0] - Math.sin(drop) * tip * s / 4, e[1] - Math.cos(drop) * tip * s / 4]); return L; };
    const free = (L) => L.every(([y, z]) => { for (let d = -hh - 0.5; d <= hh + 0.5; d += 1) { const u = y + d * Math.cos(drop), w = z - d * Math.sin(drop); if (shut(u, w) || shut(u, w + 1.2)) return false; } return true; });
    let zb = -6; if (!plain) for (; zb > -34; zb -= 1) if (free(run(zb))) break;
    const seat = [inner(ye, 2) + t, ye, 2], P = [];
    // (in front of the ear it goes over close-cut hair, not through it)
    for (let i = 0; i <= 9; i++) { const s = 1 - Math.pow(1 - i / 9, 1.4), z = lerp(h[2], 2, s), y = lerp(h[1], ye, sm(s * 1.15)), x = lerp(h[0], seat[0], s); P.push([z > 78 ? (i ? past(x, y, z) : x) : Math.max(z > 40 ? past(x, y, z) : x, inner(y, z) + t + 2.6 * sm((z - 1) / 10)), y, z]); }
    for (let k = 0; k < 3; k++) for (let i = 2; i < 9; i++) P[i][0] = Math.max(P[i][0], (P[i - 1][0] + P[i + 1][0]) / 2);
    const mid = lerp(2, zb, 0.5); P.push([inner(ye, mid) + t, ye, mid]);
    for (const [y, z] of run(zb)) P.push([inner(y, z) + t, y, z]);
    return P;
  }

  const _fits = new Map();
  function fit(style, who, far) {
    const shape = (STYLES[style] || {}).shape || style, SH = SHAPES[shape] || SHAPES.wayfarer, key = faceKey(who == null ? "m" : who, far), k = shape + "|" + key;
    const kept = _fits.get(k); if (kept) return kept; faceOf(key); if (CBZ.cutFirst) CBZ.cutFirst(() => fit(style, who, far));
    if (_fits.size > 8) _fits.delete(_fits.keys().next().value);
    const F = faceOf(key), W = fitFront(SH, F), R = SH.rim, A = SH.arm, fitd = Object.assign({ shape, SH, F, form: F.form, nose: F.id }, W);
    _fits.set(k, fitd); if (SH.goggle) return fitd;
    // the hinge: at the outer end of the rim, behind it
    let xo;
    if (SH.pane) { const e = SH.pane[SH.pane.length - 1]; xo = e[0] + 0.6; fitd.h = [xo, W.ly + SH.hinge]; }
    else {
      const O = outlineOf(SH, 60), N = outward(O); xo = -99;
      for (let i = 0; i < O.length; i++) { const w = rimWidth(R, N[i]), px = O[i][0] + N[i][0] * w, py = O[i][1] + N[i][1] * w; if (O[i][0] > 0 && Math.abs(py - SH.hinge) < 3 && px > xo) xo = px; }
      fitd.h = [W.lx + xo, W.ly + SH.hinge];
    }
    const t = A.wire ? A.wire : A.t, in_ = A.wire ? -1.6 : R.half ? 0.4 : A.t + 0.25, hx = fitd.h[0] - in_, hy = fitd.h[1], hz = W.zf(fitd.h[0], hy) - (A.wire ? 4.5 : W.back + 0.1);
    fitd.t = t; fitd.arm = fitArm(F, [hx, hy, hz], A.wire ? 1.5 : A.t, A.wire ? 2.0 : A.h1, false);
    if (!SH.goggle) {
      // a pad lies on the side of the nose, where that is as far back as its wire reaches
      const y = F.eye[1] - (R.half ? 9 : R.thick ? 8 : 10.5), reach = W.zf(9, y) - W.back - (R.half ? 1.6 : R.thick ? 0.8 : 3.2); let x = 7; while (x < 15 && F.z(x, y) > reach) x += 0.25;
      const g = 2.5, n = norm([-(F.z(x + g, y) - F.z(x - g, y)) / (2 * g), -(F.z(x, y + 4) - F.z(x, y - 4)) / 8, 1]);
      fitd.pad = { p: [x, y, F.z(x, y)], n };
    }
    return fitd;
  }

  /* ================================================================ SHAPES
     A part is a list of corners, each with a colour and a finish [metal,
     rough, tortoise]. Corners shared by two faces shine as one round edge. */
  /* ON A SHELF, among two hundred others, a pair has the same parts in a quarter of the triangles (few is set while one is cut) */
  let few = 0; const nn_ = (n, k) => few ? Math.max(4, Math.round(n * (k || 0.4) * [0, 1, 0.62, 0.44][few])) : n;           // (2: on a phone; 3: across the shop, frame and lenses one solid shape)
  function Part() { this.p = []; this.c = []; this.x = []; this.i = []; this.n = []; }        // (n: the normal of a corner that knows its own, [x, y, z] or nothing)
  Part.prototype.v = function (q, L) { this.p.push(q[0], q[1], q[2]); this.c.push(L.c[0], L.c[1], L.c[2], L.a == null ? 1 : L.a); this.x.push(L.x[0], L.x[1], L.x[2]); return this.p.length / 3 - 1; };
  Part.prototype.t = function (a, b, c) { this.i.push(a, b, c); };
  Part.prototype.q = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  Part.prototype.mirror = function () {
    const n = this.p.length / 3, m = this.i.length;
    for (let k = 0; k < n; k++) { this.p.push(-this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]); for (let j = 0; j < 4; j++) this.c.push(this.c[k * 4 + j]); for (let j = 0; j < 3; j++) this.x.push(this.x[k * 3 + j]); const m = this.n[k]; if (m) this.n[n + k] = [-m[0], m[1], m[2]]; }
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
     the line), and how much of it there is along either; from, to: a piece of that line */
  function sweep(P, line, sec, L, at, capA, capB, from, to) {
    const n = line.length, G = [], k0 = from || 0, k1 = to || n;
    for (let k = k0; k < k1; k++) {
      const T = norm(sub(line[Math.min(n - 1, k + 1)], line[Math.max(0, k - 1)])), q = at(k, line[k], T), a = norm(add3(q.a, T, -dot(q.a, T))), b = cross(T, a), ka = q.ka == null ? 1 : q.ka, kb = q.kb == null ? 1 : q.kb;
      G.push(sec.map(([s, t]) => add3(add3(line[k], a, s * ka), b, t * kb)));
    }
    const ix = rows(P, G, L, true), fan = (k, turn) => { const c = P.v(line[k], L), r = ix[k - k0]; for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; if (turn) P.t(c, r[i], r[j]); else P.t(c, r[j], r[i]); } };
    if (capA) fan(k0, false); if (capB) fan(k1 - 1, true);
    return ix;
  }
  function loop(P, line, sec, L, at) {
    const n = line.length, G = [];
    for (let k = 0; k < n; k++) { const T = norm(sub(line[(k + 1) % n], line[(k + n - 1) % n])), o = at(k), a = norm(add3(o, T, -dot(o, T))), b = cross(T, a); G.push(sec.map(([s, t]) => add3(add3(line[k], a, s), b, t))); }
    G.push(G[0]); rows(P, G, L, true);
  }
  const disc = (r, n, k) => { if (few) n = Math.max(few > 1 ? 3 : 4, Math.round(n * (few > 1 ? 0.4 : 0.55))); const s = []; for (let j = 0; j < n; j++) { const t = j / n * TAU; s.push([r * Math.cos(t), r * (k || 1) * Math.sin(t)]); } return s; };
  const slab = (w, h, c) => { c = Math.min(c || 1, w * 0.9, h * 0.9); const d = c * 0.3; if (few > 1) return [[w, -h], [w, h], [-w, h], [-w, -h]]; if (few) return [[w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c], [-w + c, -h], [w - c, -h]]; return [[w, -h + c], [w, h - c], [w - d, h - d], [w - c, h], [-w + c, h], [-w + d, h - d], [-w, h - c], [-w, -h + c], [-w + d, -h + d], [-w + c, -h], [w - c, -h], [w - d, -h + d]]; };
  // an egg: its middle and three half axes
  function egg(P, c, u, v, w, L, nu, nv) {
    if (few > 2) return; if (few) { nu = few > 1 ? 4 : Math.min(nu, 5); nv = few > 1 ? 2 : 3; }
    const G = []; for (let i = 0; i <= nv; i++) { const f = -PI / 2 + PI * i / nv, r = []; for (let j = 0; j < nu; j++) { const t = j / nu * TAU, k = Math.cos(f) + 1e-4; r.push(add3(add3(add3(c, u, Math.cos(t) * k), v, Math.sin(t) * k), w, Math.sin(f))); } G.push(r); }
    rows(P, G, L, true);
  }
  // a pad (half axes: across, along and through) put on the skin: lifted until no point of its back is in it
  function onSkin(F, p, n, u, v, w) {
    let up = 0; for (let turn = 0; turn < 3; turn++) { let more = 0; for (let j = 0; j < 12; j++) for (const k of [0.5, 0.8, 1]) { const t = j / 12 * TAU, q = add3(add3(add3(p, u, Math.cos(t) * k), v, Math.sin(t) * k), n, up + w * (1 - Math.sqrt(1 - k * k))); more = Math.max(more, (F.z(q[0], q[1]) - q[2]) * n[2]); } up += more; if (more < 0.05) break; }
    return add3(p, n, w + 0.05 + Math.min(up, 3.5));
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
  function glassLook(g, y, top, low) { if (few > 2) { few = 2; const q = glassLook(g, y, top, low); few = 3; return { c: q.c.map((v) => lerp(0.80, v, q.a) + 0.02), x: [0, 0.05, 0] }; } const t = sm((top - y) / Math.max(1, top - low)), a = rgb(g.top[0]), b = rgb(g.low[0]); return { c: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], a: lerp(g.top[1], g.low[1], t), x: [0, 0, 0] }; }
  function lensOf(G, Fi, glass, bare) {
    const SH = Fi.SH, O = outlineOf(SH, nn_(40, SH.rim.wire ? 0.7 : 0.6)), top = Math.max(...O.map((p) => p[1])), low = -Math.max(...O.map((p) => -p[1])), at = (p, k, up) => Fi.on(Fi.lx + p[0] * k, Fi.ly + p[1] * k, SH.bulge * (1 - k * k) + up);
    const lay = (p, k, L) => { const i = G.v(at(p, k, 0), L), r = Math.hypot(p[0], p[1]) || 1; G.n[i] = norm(add3(Fi.nrm(Fi.lx + p[0] * k, Fi.ly + p[1] * k), [p[0] / r, p[1] / r, 0], 2 * SH.bulge * k / r)); return i; };
    const R = few > 1 ? [1] : few ? [0.66, 1] : [0.32, 0.62, 0.86, 1], ix = R.map((k) => O.map((p) => lay(p, k, glassLook(glass, p[1] * k, top, low)))), c = lay([0, 0], 0, glassLook(glass, 0, top, low));
    for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; G.t(c, ix[0][i], ix[0][j]); for (let k = 0; k + 1 < R.length; k++) G.q(ix[k][i], ix[k + 1][i], ix[k + 1][j], ix[k][j]); }
    if (bare) { const e = O.map((p) => glassLook(glass, p[1], top, low)), a = O.map((p, i) => G.v(at(p, 1, 0), Object.assign({}, e[i], { a: 0.96 }))), b = O.map((p, i) => G.v(at(p, 1, -2.0), Object.assign({}, e[i], { a: 0.96 }))); for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; G.q(a[i], b[i], b[j], a[j]); } }
  }
  /* ---- THE SHADE it throws on him: a soft dark film on the skin round the rim (more of it below, light comes from above),
     behind the glass, and under the arms. Drawn with the glass, before it: x = 1 says what it is */
  const shadeLook = (a) => ({ c: [0.030, 0.008, 0.005], a, x: [1, 0, 0] });
  function shadeRing(G, Fi, line, N, closed, offs) {
    const F = Fi.F, ix = offs.map(([d, a, inner]) => line.map((p, i) => {
      const dn = -N[i][1], k = d > 0 ? 0.72 + 0.42 * dn : 1; let x = Math.max(0, p[0] + N[i][0] * d * k); const y = p[1] + N[i][1] * d * k - (inner ? 0 : 1.6 * cl(d / 3)); let z = F.z(x, y);
      while (!(z > 34) && x > 40) z = F.z(--x, y);
      // (only near the rim: ten millimetres beside a glass are three centimetres along a temple, which it does not shade)
      return G.v([x, y, z + 0.5], shadeLook(a * (inner ? 1 : (0.70 + 0.34 * dn) * cl((30 - Fi.zf(x, y) + z) / 14))));
    }));
    for (let j = 0; j + 1 < ix.length; j++) for (let i = 0; i < (closed ? line.length : line.length - 1); i++) { const k = (i + 1) % line.length; G.q(ix[j][i], ix[j + 1][i], ix[j + 1][k], ix[j][k]); }
    return ix;
  }
  function shades(G, Fi, glass, E) {
    const SH = Fi.SH, F = Fi.F, dim = 0.34 * glass.top[1];
    if (SH.o) {
      const O = outlineOf(SH, 28), N = outward(O), line = O.map((p, i) => { const w = rimWidth(SH.rim, N[i]) * 0.6; return [Fi.lx + p[0] + N[i][0] * w, Fi.ly + p[1] + N[i][1] * w]; });
      const ix = shadeRing(G, Fi, line, N, true, [[-9, dim * 0.8, 1], [-1, Math.max(dim, 0.40)], [3.4, 0.24], [10, 0]]), c = G.v([Fi.lx, Fi.ly, F.z(Fi.lx, Fi.ly) + 0.5], shadeLook(dim * 0.7));
      for (let i = 0; i < O.length; i++) G.t(c, ix[0][i], ix[0][(i + 1) % O.length]);
    } else {
      const line = E.map((e) => [e[0], e[2]]).concat(E.slice().reverse().map((e) => [e[0], e[1]])), g = SH.goggle, sq = g ? 0.90 : 1, L = line.map((p) => [p[0] * sq, Fi.ly + (p[1] - Fi.ly) * sq]);
      const N = L.map((_, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return i === 0 ? [0, 1] : i === L.length - 1 ? [0, -1] : [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
      shadeRing(G, Fi, L, N, false, g ? [[-18, 0, 1], [-6, 0.42, 1], [0, 0.60], [4, 0.28], [11, 0]] : [[-7, 0, 1], [-1, 0.24 + 0.4 * dim], [3.4, 0.18], [10, 0]]);
    }
    if (!Fi.arm) return;
    const hh = SH.arm.wire ? SH.arm.wire * 1.5 : SH.arm.h1, P = []; for (let i = 3; i <= 9; i++) P.push(Fi.arm[i]);
    const w = SH.arm.wire ? 0.7 : 1, ix = [[1.5, 0], [0.4, 0.24 * w], [-hh - 0.6, 0.32 * w], [-hh - 3, 0.14 * w], [-hh - 6.5, 0]].map(([d, a]) => P.map(([, y, z], i) => G.v([F.x(y + d, z) + 0.4, y + d, z], shadeLook(a * sm(i / 2)))));
    for (let j = 0; j + 1 < ix.length; j++) for (let i = 0; i + 1 < P.length; i++) G.q(ix[j][i], ix[j][i + 1], ix[j + 1][i + 1], ix[j + 1][i]);
  }
  // a pane from temple to temple: the edges of its right half, the lower one cut out round this nose
  function paneOf(Fi) {
    const SH = Fi.SH, F = Fi.F, src = SH.pane || SH.goggle, P = smooth(src, few ? 11 : 19, true), gap = SH.goggle ? 8 : 1.0;
    return P.map(([x, b, t]) => { x = Math.max(0, x); let lo = Fi.ly + b; const hi = Fi.ly + t; if (x < 19) { let y = hi - 7; while (y > lo && F.z(x, y) + gap < Fi.zf(x, y) - 1.4) y -= 0.5; lo = Math.max(lo, y); } return [x, lo, hi]; });
  }
  function paneLens(G, Fi, glass, E, bare) {
    const M = few > 1 ? 2 : few ? 3 : 6, top = Math.max(...E.map((e) => e[2])), low = Math.min(...E.map((e) => e[1])), pt = (e, k, up) => { const y = lerp(e[1], e[2], k); return Fi.on(e[0], y, up); };
    const ix = E.map((e) => Array.from({ length: M + 1 }, (_, j) => { const y = lerp(e[1], e[2], j / M), i = G.v(pt(e, j / M, 0), glassLook(glass, y, top, low)); G.n[i] = Fi.nrm(e[0], y); return i; }));
    for (let i = 0; i + 1 < E.length; i++) for (let j = 0; j < M; j++) G.q(ix[i][j], ix[i + 1][j], ix[i + 1][j + 1], ix[i][j + 1]);
    if (bare) { const L = (e) => Object.assign(glassLook(glass, e[1], top, low), { a: 0.96 }), a = E.map((e) => G.v(pt(e, 0, 0), L(e))), b = E.map((e) => G.v(pt(e, 0, -2.2), L(e))); for (let i = 0; i + 1 < E.length; i++) G.q(a[i], b[i], b[i + 1], a[i + 1]); }
  }

  /* ---- A FRAME OF WIRE */
  function wireFrame(P, Fi, L) {
    const SH = Fi.SH, r = SH.rim.wire, O = outlineOf(SH, nn_(40, 0.7)), N = outward(O), n = O.length, F = Fi.F;
    const rim = O.map((p, i) => Fi.on(Fi.lx + p[0] + N[i][0] * r, Fi.ly + p[1] + N[i][1] * r, 0)), flat = [N.map((q) => [q[0], q[1], 0])][0];
    loop(P, rim, [[r, -0.55], [r, 0.55], [0.2, 1.05], [-r, 0.6], [-r, -0.6], [0.2, -1.05]], L, (i) => flat[i]);
    const near = (x, y) => { let b = 0, d = 1e9; for (let i = 0; i < n; i++) { const q = Math.hypot(O[i][0] - x, O[i][1] - y); if (q < d) { d = q; b = i; } } return rim[b]; };
    const w = Math.max(...O.map((p) => -p[0])), hTop = Math.max(...O.map((p) => p[1])), up = () => ({ a: [0, 1, 0] });
    // over the nose: from the inside of the rim across, never into the skin
    const across = (A, yMid, ra, rb) => { const Q = []; for (let i = 0; i <= 6; i++) { const t = i / 6, x = A[0] * t, y = lerp(yMid, A[1], t * t); Q.push([x, y, Math.max(Fi.zf(x, y) + 0.2, F.z(x, y) + 0.9 + rb)]); } sweep(P, Q, disc(ra, 6, rb / ra), L, up); };
    if (SH.bridge === "double") { const A = near(-w + 5, hTop - 4.5); across(A, A[1] + 1.2, 0.75, 1.15); const B = near(-w, hTop * 0.28); across(B, B[1] + 6.4, 0.8, 0.8); }
    else { const B = near(-w, hTop * 0.34); across(B, B[1] + 4.6, 0.85, 0.85); }
    // the pads, on their wires
    const pd = Fi.pad, silk = look("pad"), tall = norm(add3([0.16, 1, 0], pd.n, -dot([0.16, 1, 0], pd.n))), wide = cross(tall, pd.n), u = wide.map((q) => q * 3.4), v = tall.map((q) => q * 6.6), g = onSkin(F, pd.p, pd.n, u, v, 1.1);
    egg(P, g, u, v, pd.n.map((q) => q * 1.1), silk, 10, 6);
    const A = near(-w, pd.p[1] - Fi.ly + 5), B = add3(g, pd.n, 1.6);
    const wire = smooth([A, [A[0] - 0.9, A[1] - 0.4, A[2] - 2.2], [lerp(A[0], B[0], 0.55) - 0.4, lerp(A[1], B[1], 0.6), Math.min(A[2], B[2]) + 0.8], B, add3(g, pd.n, 0.4)], 9, true).map((q, i) => (i < 7 ? [q[0], q[1], Math.max(q[2], F.z(q[0], q[1]) + 0.9)] : q));
    if (few < 3) sweep(P, wire, disc(0.5, 5), L, () => ({ a: [0, 1, 0] }), false, true);
    // the lug and the hinge
    const Hh = Fi.arm[0], C = near(...[Fi.h[0] - Fi.lx, Fi.h[1] - Fi.ly]);
    sweep(P, [[C[0] - 0.6, Hh[1], C[2]], [Hh[0] - 0.2, Hh[1], C[2] - 0.4], [Hh[0] + 0.1, Hh[1], C[2] - 2.2], [Hh[0], Hh[1], Hh[2]]], slab(0.8, 1.9, 0.5), L, (k, p, T) => ({ a: Math.abs(T[2]) > 0.7 ? [1, 0, 0] : [0, 0, 1] }), true, true);
    if (few < 3) sweep(P, [[Hh[0] - 1.0, Hh[1] - 2.4, Hh[2] - 0.6], [Hh[0] - 1.0, Hh[1] + 2.4, Hh[2] - 0.6]], disc(1.0, 7), L, () => ({ a: [1, 0, 0] }), true, true);
    // the arm: wire, then a sleeve of plastic over the ear and down
    const Q = smooth(Fi.arm, nn_(34, 0.4), true), len = [0]; for (let i = 1; i < Q.length; i++) len.push(len[i - 1] + Math.hypot(...sub(Q[i], Q[i - 1])));
    const total = len[len.length - 1], cut = len.findIndex((s) => s > total - SH.arm.sleeve), aw = SH.arm.wire, side = () => ({ a: [1, 0, 0] });
    sweep(P, Q.slice(0, cut + 2), disc(aw, 8, 1.6), L, side, true, false);
    const S = Q.slice(cut), m = S.length - 1;
    sweep(P, S, disc(1.35, 8, 1.42), look("sleeve"), (k) => { const e = Math.min(1, 0.72 + k * 0.10), z = k === m ? 0.55 : 1; return { a: [1, 0, 0], ka: e * z, kb: e * z }; }, true, true);
  }

  /* ---- A FRAME CUT FROM A SHEET of acetate: the front in one piece, bridge and all */
  function plateFrame(P, Fi, L) {
    const SH = Fi.SH, R = SH.rim, F = Fi.F, O = outlineOf(SH, nn_(56, 0.5)), N = outward(O), n = O.length, h = R.thick / 2, lx = Fi.lx, ly = Fi.ly;
    const Q = O.map((p, i) => { const w = rimWidth(R, N[i]); return [lx + p[0] + N[i][0] * w, ly + p[1] + N[i][1] * w]; });
    // where the bridge leaves the rim, above and below
    let a = -1, b = -1, sa = 1e9, sb = 1e9; const yTop = Math.max(...Q.map((q) => q[1]));
    for (let i = 0; i < n; i++) { if (N[i][0] > -0.05) continue; const da = Math.abs(N[i][1] - 0.80), db = Math.abs(N[i][1] - (SH.bridge === "keyhole" ? 0.16 : -0.02)); if (N[i][1] > 0 && da < sa) { sa = da; a = i; } if (db < sb && Q[i][1] < yTop - 8) { sb = db; b = i; } }
    const top0 = Q[a][1] - (SH.bridge === "keyhole" ? 0.6 : 1.6), clear = (x, y) => F.z(x, y) + 0.8 < Fi.zf(x, y) - h;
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
    if (few > 1) strip(o0, o4); else if (few) { strip(o0, o2); strip(o2, o4); } else { strip(o0, o1); strip(o1, o2); strip(o2, o3); strip(o3, o4); }
    const i0 = put(hole(0.9), h), i1 = put(hole(0.25), h - 0.4), i2 = put(hole(0), h - 1.2), i3 = put(hole(0), -h + 0.6), i4 = put(hole(0.6), -h);
    if (few > 1) strip(i0, i4, true); else if (few) { strip(i0, i2, true); strip(i2, i4, true); } else { strip(i0, i1, true); strip(i1, i2, true); strip(i2, i3, true); strip(i3, i4, true); }
    // (the outer line runs clockwise: closed over the seam in the middle)
    zip(P, i0, o0.slice().reverse(), true); zip(P, i4, o4.slice().reverse(), false);
    // moulded pads: from the inside of the rim to the side of the nose, however far that is
    { const pd = Fi.pad, tall = norm(add3([0.18, 1, 0], pd.n, -dot([0.18, 1, 0], pd.n))), wide = cross(tall, pd.n), u = wide.map((q) => q * 2.6), v = tall.map((q) => q * 5.6), g = onSkin(F, pd.p, pd.n, u, v, 1.15), x = Math.max(pd.p[0] + 1.6, xb - 0.2), root = Fi.on(x, pd.p[1] + 0.6, -h + 0.4);
      egg(P, g, u, v, pd.n.map((q) => q * 1.15), L, 9, 6);
      if (root[2] - g[2] > 0.8) sweep(P, [root, [lerp(root[0], g[0], 0.6), lerp(root[1], g[1], 0.6), lerp(root[2], g[2], 0.5)], g], slab(1.3, 3.8, 0.8), L, () => ({ a: [1, 0, 0] }), true, true); }
    // two pins hold each hinge, and shine on the front and on the arm
    const H = Fi.arm[0], hx = Fi.h[0], pin = look("pin");
    if (SH.pins) for (const s of [-1, 1]) { const x = hx - 5.2, y = H[1] + s * 1.7, c = Fi.on(x, y, h), nn = Fi.nrm(x, y); egg(P, c, [1.5, 0, -1.5 * nn[0]], [0, 0.85, 0], nn.map((v) => v * 0.4), pin, 7, 4); }
    const A = SH.arm, T = smooth(Fi.arm, nn_(36, 0.34), true), len = [0]; for (let i = 1; i < T.length; i++) len.push(len[i - 1] + Math.hypot(...sub(T[i], T[i - 1])));
    const total = len[len.length - 1], sec = slab(1, 1, 0.42);
    sweep(P, T, sec, L, (k) => { const s = len[k], e = total - s, hh = lerp(A.h0, A.h1, sm(s / 88)) * (e < 30 ? 1 + 0.32 * sm((30 - e) / 26) : 1), z = Math.sqrt(cl((e + 0.4) / 5)); return { a: [1, 0, 0], ka: A.t * (0.35 + 0.65 * z) * (e < 40 ? 0.92 : 1), kb: hh * (0.30 + 0.70 * z) }; }, true, true);
    if (SH.pins) for (const s of few ? [] : [-1, 1]) { const c = add3(add3(T[2], [0, s * 1.7, 0], 1), [1, 0, 0], A.t); egg(P, c, [0, 0, -1.5], [0, 0.85, 0], [0.4, 0, 0], pin, 7, 4); }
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
    const pd = Fi.pad, tall = norm(add3([0.2, 1, 0], pd.n, -dot([0.2, 1, 0], pd.n))), wide = cross(tall, pd.n), rub = look("rubber"), u = wide.map((q) => q * 2.7), v = tall.map((q) => q * 7.2), g = onSkin(F, pd.p, pd.n, u, v, 1.0);
    egg(P, g, u, v, pd.n, rub, 9, 6);
    const B = Q[E ? 3 : 5], top = add3(g, tall, 5.2);
    sweep(P, smooth([[B[0] * 0.8 + 1.2, B[1] - 0.6, B[2] - 1.2], [lerp(B[0], top[0], 0.5) + 0.6, lerp(B[1], top[1], 0.5), lerp(B[2], top[2], 0.62)], top], 6, true), disc(1.0, 6), rub, () => ({ a: [1, 0, 0] }), true, true);
  }

  /* ---- GOGGLES: a soft frame round the pane, foam from there to the face, and a strap round the head over whatever is on it.
     lies: what that is, wornOver (none: the bare skull) */
  const TURNS = 24, STRAP = 17.5, strapUp = (Fi, a) => lerp(Fi.ly + Fi.SH.hinge, Fi.F.eye[1] + 29, sm((a - 1) / (PI - 1) * 3.4));
  function strapLine(Fi, lies, n) {
    const U = Fi.F.U, S = CBZ.charHeadSurface(Fi.F.form), Q = [];
    for (let i = 0; i <= n; i++) {
      const a = lerp(1.0, PI, i / n), y = strapUp(Fi, a), q = S.hit([0, y / U[1], 0], norm([Math.sin(a) / U[0], 0, Math.cos(a) / U[2]])).p, r = Math.hypot(q[0] * U[0], q[2] * U[2]) + 1.2, b = Math.round(a / PI * TURNS);
      const over = lies ? Math.max(r, lerp(r, lies.hair[b], 0.72), lies.hat[b] + 0.8) : r + 9; Q.push([Math.sin(a) * over, y, Math.cos(a) * over]);
    }
    return Q;
  }
  /* what he has on his head at the height of the strap: how far out his hair and his hat stand, at TURNS angles from the front to
     the back. A strap presses hair, not a hat */
  function wornOver(rig, Fi) {
    const U = Fi.F.U, k = CBZ.charHeadSurface(rig).hk || 1, out = { hair: new Float32Array(TURNS + 1), hat: new Float32Array(TURNS + 1) }, M = new THREE.Matrix4(), v = new THREE.Vector3();
    const take = (m, to) => {
      const p = m && m.isMesh && m.visible && m.geometry && m.geometry.attributes.position; if (!p) return;
      M.identity(); for (let o = m; o && o !== rig.neck; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(M); const x = v.x / k * U[0], y = v.y / k * U[1], z = v.z / k * U[2], a = Math.atan2(Math.abs(x), z); if (a < 0.9 || Math.abs(y - strapUp(Fi, a)) > 18) continue;
        const b = Math.round(a / PI * TURNS), r = Math.hypot(x, z); if (r > to[b]) to[b] = r;
      }
    };
    for (const m of (rig.skinSlots && rig.skinSlots.hair) || []) take(m, out.hair);
    const hat = rig._hw && rig._hw.active; if (hat && hat.group.visible) for (const m of hat.meshes) if (!/peak|brim|tail|visor|strap/.test(m.userData.hatRole || "")) take(m, out.hat);
    for (const q of [out.hair, out.hat]) for (let i = 0; i <= TURNS; i++) if (!q[i]) q[i] = Math.max(q[i - 1] || 0, q[i + 1] || 0);
    return out;
  }
  /* A CLOTH WOUND CLOSE ROUND THE HEAD goes over the arms: from its edge on they lie under it. under: how far back that is (z, mm) */
  function clothAt(rig, Fi) {
    const A = Fi.arm, U = Fi.F.U, H = CBZ.headwear; let i = 1;
    for (let z = A[0][2] - 4; z > 0; z--) { while (i < A.length - 1 && A[i][2] > z) i++; const a = A[i - 1], b = A[i], k = cl((a[2] - z) / Math.max(0.1, a[2] - b[2])); if (H.covers(rig, lerp(a[0], b[0], k) / U[0], lerp(a[1], b[1], k) / U[1], z / U[2])) return { under: z }; }
    return null;
  }
  function tuck(P, Fi, z) { for (let i = 0; i < P.p.length; i += 3) P.p[i] -= (2 * Fi.t + 3.5) * sm((z + 5 - P.p[i + 2]) / 9); }
  function goggles(P, Fi, L, E, lies) {
    const F = Fi.F, foam = look("foam"), band = look("strap");
    // round the pane: over the top from the middle outward, down, and back in along the bottom
    const edge = E.map((e) => [e[0], e[2]]).concat(E.slice().reverse().map((e) => [e[0], e[1]])), m = edge.length, line = edge.map((p) => Fi.on(p[0], p[1], 0)), nn = edge.map((p) => Fi.nrm(p[0], p[1]));
    const outs = edge.map((_, i) => { if (i === 0 || i === m - 1) return norm(cross(nn[i], [i ? -1 : 1, 0, 0])).map((v, j) => (j ? v : 0)); const u = sub(line[i + 1], line[i - 1]); return norm(cross(nn[i], norm(u))); });
    const on = (i, w, up) => { const q = add3(add3(line[i], outs[i], w), nn[i], up); if (i === 0 || i === m - 1) q[0] = 0; return q; };
    const lay = (list, l) => rows(P, list, l, false), at = (w, up) => edge.map((_, i) => on(i, w, up));
    lay([at(-1.4, -0.6), at(-1.6, 0.8), at(-0.8, 2.0), at(1.4, 2.5), at(3.4, 1.4), at(4.2, -1.2), at(4.2, -3.4)], L);
    // where the foam meets him
    const touch = edge.map(([x, y]) => { const u = Math.min(71, x * 0.92), v = Fi.ly + (y - Fi.ly) * 0.92; let q = u, z = F.z(q, v); while (!(z > 30) && q > 40) z = F.z(--q, v); return [u, v, z - 0.4]; });
    const way = (k, w) => edge.map((_, i) => { const a = on(i, 4.0, -3.4), c = touch[i], q = [0, 1, 2].map((j) => lerp(a[j], c[j], k)); const r = add3(q, outs[i], w); if (i === 0 || i === m - 1) r[0] = 0; return r; });
    lay([way(0, 0.2), way(0.24, 0.9), way(0.46, 0.2)], L); lay([way(0.42, -0.6), way(0.62, 1.2), way(0.86, 0.9), way(1, -0.6)], foam);
    // the arm of the frame that takes the strap, the strap with its two printed lines, and the slider that sets its length
    const Q = strapLine(Fi, lies, 18), a0 = on(E.length - 1, 3.0, -2.6); let from = 0; while (from < 8 && Q[from][2] > a0[2] - 13) from++;
    const run = [[a0[0], a0[1], a0[2]]].concat(Q.slice(from)); run[0][1] = lerp(a0[1], Q[from][1], 0.6); run[run.length - 1][0] = 0;
    const T = smooth(run, few > 2 ? 11 : nn_(30, 0.7), true), side = (p) => norm([p[0], 0, p[2] + 6]), flat = (k, p) => ({ a: side(p) }); T[T.length - 1][0] = 0; for (const q of T) q[0] = Math.max(0, q[0]);
    sweep(P, T, slab(0.9, STRAP, 0.5), band, flat, true, false, 1);
    for (const y of few > 2 ? [] : [-11, 11]) sweep(P, T, slab(1.2, 1.5, 0.3).map(([a, b]) => [a, b + y]), L, flat, false, false, 3);
    sweep(P, T, slab(1.9, STRAP + 1.2, 0.9), L, (k, p) => ({ a: side(p), kb: [0.64, 0.92, 1, 1, 1][k] }), true, true, 0, 5);
    const w = T[T.length >> 1], o = add3(w, side(w), 1.2); sweep(P, [add3(o, [0, 1, 0], -STRAP - 1.6), add3(o, [0, 1, 0], STRAP + 1.6)], slab(1.0, 5, 0.6), foam, () => ({ a: side(w) }), true, true);
  }

  /* ---- IN A CROWD: the front as two dark lenses in a rim, two bars for arms */
  function crowdPair(P, Fi, style) {
    const SH = Fi.SH, g = GLASS[style.lens], f = look(style.frame), dark = { c: f.x[2] ? [0.22, 0.115, 0.045] : f.c.map((v) => v * (f.x[0] ? 0.86 : 1)), x: [0, 1, 0] };
    // (what is thrown back is part of a far lens' colour, the sky in its upper half; what shows through it is skin)
    const tone = (y, top, low) => { const q = glassLook(g, y, top, low), b = rgb(g.back), k = g.f0 * (0.16 + 0.62 * sm((y - lerp(low, top, 0.42)) / Math.max(1, (top - low) * 0.5))); return { c: q.c.map((v, j) => Math.min(1, v * q.a + (1 - q.a) * [0.52, 0.36, 0.28][j] + b[j] * k)), x: [0, 1, 0] }; };
    const flat = (A, B, L) => { for (const s of [0, 1]) { const v = [A[0], A[1], B[1], B[0]].map((q) => P.v(q, L)); if (s) P.q(v[0], v[1], v[2], v[3]); else P.q(v[3], v[2], v[1], v[0]); } };
    let H;
    if (SH.o) {
      const O = outlineOf(SH, 12), N = outward(O), top = Math.max(...O.map((p) => p[1])), low = -Math.max(...O.map((p) => -p[1])), w = (i) => (SH.rim.half ? (N[i][1] > 0.02 ? 3.0 : 0.01) : Math.max(1.7, rimWidth(SH.rim, N[i])));
      const at = (p, up) => Fi.on(Fi.lx + p[0], Fi.ly + p[1], up), c = g.clear ? 0 : P.v(at([0, 0], SH.bulge + 0.6), tone(0, top, low)), a = g.clear ? null : O.map((p) => P.v(at(p, 0.4), tone(p[1], top, low))), b = O.map((p, i) => P.v(at(p, 0.6), dark)), e = O.map((p, i) => P.v(at([p[0] + N[i][0] * w(i), p[1] + N[i][1] * w(i)], 0.4), dark));
      for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; if (a) P.t(c, a[i], a[j]); P.q(b[i], e[i], e[j], b[j]); }
      const yb = SH.rim.half || SH.bridge === "double" ? top * 0.72 : top * 0.42, xb = Math.min(...O.map((p) => p[0])), hb = SH.rim.thick ? 3.2 : 1.6, za = Math.max(Fi.zf(0, Fi.ly + yb) + 0.8, Fi.F.z(0, Fi.ly + yb) + 1.6), xi = Fi.lx + xb + 2.5;
      const v = [[0, Fi.ly + yb + 1 + hb, za], [0, Fi.ly + yb + 1 - hb, za], [xi, Fi.ly + yb - hb, za], [xi, Fi.ly + yb + hb, za]].map((q) => P.v(q, dark)); P.q(v[0], v[1], v[2], v[3]);
    } else {
      const E = paneOf(Fi).filter((_, i) => i % 3 === 0), top = Math.max(...E.map((e) => e[2])), low = Math.min(...E.map((e) => e[1])), wt = SH.goggle ? 5 : 3, wb = SH.goggle ? 5 : 0;
      const R = E.map((e) => [P.v(Fi.on(e[0], e[1], 0), tone(e[1], top, low)), P.v(Fi.on(e[0], (e[1] + e[2]) / 2, 0.6), tone((e[1] + e[2]) / 2, top, low)), P.v(Fi.on(e[0], e[2], 0), tone(e[2], top, low))]);
      for (let i = 0; i + 1 < E.length; i++) for (let j = 0; j < 2; j++) P.q(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]);
      const rim = (s, w) => { const r = E.map((e) => [P.v(Fi.on(e[0], e[s] + (s === 2 ? -0.6 : e[0] < 20 ? -1.2 : -w), 0.8), dark), P.v(Fi.on(e[0], e[s] + (s === 2 ? w : 0.6), 0.4), dark)]); for (let i = 0; i + 1 < E.length; i++) P.q(r[i][0], r[i + 1][0], r[i + 1][1], r[i][1]); };
      rim(2, wt); if (wb) rim(1, wb);
    }
    if (SH.goggle) {
      H = [Fi.on(82, Fi.ly + SH.hinge, 0)].concat(strapLine(Fi, null, 6)); H[7][0] = 0;
    } else H = [[Fi.h[0], Fi.h[1], Fi.zf(Fi.h[0], Fi.h[1])], Fi.arm[2], Fi.arm[5], Fi.arm[8], Fi.arm[11], Fi.arm[14]];
    const hh = (k) => (SH.goggle ? STRAP : SH.arm.wire ? 1.1 : lerp(SH.arm.h0, SH.arm.h1, k)), strap = SH.goggle ? { c: rgb(FRAME.strap[0]), x: [0, 1, 0] } : dark;
    for (let i = 0; i + 1 < H.length; i++) flat([add3(H[i], [0, 1, 0], -hh(i / 5)), add3(H[i], [0, 1, 0], hh(i / 5))], [add3(H[i + 1], [0, 1, 0], -hh((i + 1) / 5)), add3(H[i + 1], [0, 1, 0], hh((i + 1) / 5))], strap);
  }

  /* ---- a pair, laid out for the machine: group 0 the frame, 1 the glass; in a crowd one solid shape */
  function bake(parts, U, far) {
    let nv = 0, ni = 0; for (const A of parts) { A.mirror(); nv += A.p.length / 3; ni += A.i.length; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = far ? new Float32Array(nv * 3) : new Uint8Array(nv * 4), X = far ? null : new Uint8Array(nv * 3), I = new Uint16Array(ni), g = new THREE.BufferGeometry(); let vo = 0, io = 0;
    parts.forEach((A, k) => { P.set(A.p, vo * 3); const n = A.p.length / 3; for (let i = 0; i < n; i++) { for (let j = 0; j < (far ? 3 : 4); j++) C[(vo + i) * (far ? 3 : 4) + j] = far ? cl(A.c[i * 4 + j]) : Math.round(cl(A.c[i * 4 + j]) * 255); if (X) for (let j = 0; j < 3; j++) X[(vo + i) * 3 + j] = Math.round(cl(A.x[i * 3 + j]) * 255); } let w = io; for (const film of far || !k ? [null] : [1, 0]) for (let i = 0; i < A.i.length; i += 3) if (film === null || A.x[A.i[i] * 3] === film) for (let j = 0; j < 3; j++) I[w++] = A.i[i + j] + vo; if (!far) g.addGroup(io, A.i.length, k); vo += n; io += A.i.length; });
    for (let t = 0; t < ni; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); for (const o of [a, b, c]) { N[o] += n[0]; N[o + 1] += n[1]; N[o + 2] += n[2]; } }
    { let o = 0; for (const A of parts) { A.n.forEach((m, k) => { if (m) for (let j = 0; j < 3; j++) N[(o + k) * 3 + j] = m[j]; }); o += A.p.length / 3; } }
    // (millimetres to the head's units; the two halves meet in the middle without a seam)
    for (let i = 0; i < nv * 3; i += 3) { if (Math.abs(P[i]) < 0.02) N[i] = 0; const n = norm([N[i] * U[0], N[i + 1] * U[1], N[i + 2] * U[2]]); for (let j = 0; j < 3; j++) { N[i + j] = n[j]; P[i + j] /= U[j]; } }
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, far ? 3 : 4, !far)); if (X) g.setAttribute("ewFx", new THREE.BufferAttribute(X, 3, true));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g._shared = true;
    return g;
  }
  function cut(id, who, far, lies) {
    const st = STYLES[id] || STYLES.wayfarer, Fi = fit(id, who, far), SH = Fi.SH, P = new Part(), G = new Part(), glass = GLASS[st.lens], L = look(st.frame); let g;
    if (far) { crowdPair(P, Fi, st); g = bake([P], Fi.F.U, true); }
    else {
      const E = SH.o ? null : paneOf(Fi);
      const lens = few < 3 || !glass.clear; if (!few) shades(G, Fi, glass, E);            // (nobody's face is behind it)
      if (SH.goggle) { goggles(P, Fi, L, E, lies); if (lens) paneLens(G, Fi, glass, E); }
      else if (SH.rim.half) { halfFrame(P, Fi, L, E); if (!lens) { /* seen through */ } else if (E) paneLens(G, Fi, glass, E, true); else lensOf(G, Fi, glass, true); }
      else { if (SH.rim.wire) wireFrame(P, Fi, L); else plateFrame(P, Fi, L); if (lens) lensOf(G, Fi, glass); }
      if (lies && lies.under) tuck(P, Fi, lies.under);
      g = bake([P, G], Fi.F.U);
    }
    g.userData.eyewear = id; g.name = "eyewear-" + id + (far ? "-far" : "");
    return g;
  }
  // what lies on a shelf: straightened to metres, front to +z, its feet on y 0, frame and glass; far: across the shop, one solid shape
  const _shelf = Object.create(null);
  function shelf(name, far) {
    const id = styleFor(name); if (!id || !CBZ.faces || !CBZ.charHeadSurface) return null;
    const key = far ? id + "|far" : id; if (_shelf[key]) return _shelf[key];
    const near = far ? shelf(name).geo.userData.set : null;
    few = far ? 3 : CBZ.deviceClass === "phone" || CBZ.lowPowerGPU ? 2 : 1; let g; try { g = cut(id, "m", false); } finally { few = 0; }
    const U = CBZ.faces.D.unit.m, k = 0.001 * (SHAPES[STYLES[id].shape].goggle ? 0.94 : 1.03); g.scale(U[0] * k, U[1] * k, U[2] * k); g.computeBoundingBox();
    const b = g.boundingBox, set = g.userData.set = near || [-b.min.y, -(b.max.z + b.min.z) / 2]; g.translate(0, set[0], set[1]); g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true;
    if (far) g.clearGroups();
    return (_shelf[key] = { geo: g, mat: far ? frameMat() : materials(id) });
  }
  // (a form's own face, and everybody in a crowd: kept. One man's: with his face, character.js nearFace)
  const _geos = Object.create(null);
  function geometry(style, who, far) {
    const id = STYLES[style] ? style : styleFor(style) || "wayfarer", k = id + "|" + (who == null ? "m" : who) + (far ? "|far" : "");
    return _geos[k] || (_geos[k] = cut(id, who == null ? "m" : who, !!far));
  }

  /* ================================================================ MATERIALS
     One for every frame: metal, acetate and silicone are in its corners. One
     program for the glasses: what is behind one shows through its tint, and
     the street is thrown back over that at full strength (laid on as light, not
     faded with the tint). Both throw back the same street: a sky as bright as
     the scene's is now, what stands along its edge, and the road. A lens is
     bent, so that edge runs across it, and that is what makes it look like glass. */
  const NOISE = `float ewHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ewNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(ewHash(i), ewHash(i + vec3(1, 0, 0)), f.x), mix(ewHash(i + vec3(0, 1, 0)), ewHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(ewHash(i + vec3(0, 0, 1)), ewHash(i + vec3(1, 0, 1)), f.x), mix(ewHash(i + vec3(0, 1, 1)), ewHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
`;
  const STREET = `vec3 ewStreet(vec3 d, float rough) {
	#if NUM_HEMI_LIGHTS > 0
		vec3 sky = hemisphereLights[0].skyColor * RECIPROCAL_PI, low = hemisphereLights[0].groundColor * RECIPROCAL_PI;
		float open = 1.15 / (dot(sky, vec3(0.2126, 0.7152, 0.0722)) + 0.35); sky *= open; low *= open;
	#else
		vec3 sky = vec3(0.80, 0.86, 0.94), low = vec3(0.38, 0.36, 0.33);
	#endif
	low = mix(low, vec3(dot(low, vec3(0.3333))), 0.6);
	float w = 0.02 + rough * 0.55, n = ewNoise(vec3(normalize(d.xz + vec2(1e-4)) * 4.5, 7.3).xzy), roof = 0.03 + 0.34 * n * n;
	vec3 air = mix(sky * 1.10, sky * vec3(0.60, 0.72, 0.92), smoothstep(0.05, 0.9, d.y)), wall = low * 0.34 + sky * 0.07, road = low * mix(0.78, 0.26, smoothstep(0.0, -0.7, d.y));
	// (the bright edge of a cloud, a lit ceiling: the streak along every polished edge and across every lens)
	float lit = 0.60 + 0.08 * sin(atan(d.z, d.x) * 2.0 + 0.7); air += sky * (1.7 - 1.5 * smoothstep(0.1, 0.6, rough)) * smoothstep(0.10 + rough * 0.5, 0.015, abs(d.y - lit));
	return mix(road, mix(wall, air, smoothstep(roof - w, roof + w, d.y)), smoothstep(-w, w, d.y));
}
`;
  const THROWN = "radiance += ewStreet(inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix), material.roughness);";
  // (the lights are declared by then: it reads the scene's own sky)
  const withStreet = (f) => { const at = "#include <lights_physical_pars_fragment>"; return f.replace(at, at + "\n" + STREET); };
  function frameShader(s) {
    s.vertexShader = "attribute vec3 ewFx;\nvarying vec3 vEw;\nvarying vec3 vEwP;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvEw = ewFx; vEwP = position * vec3(300.0, 406.0, 353.0);");
    s.fragmentShader = "varying vec3 vEw;\nvarying vec3 vEwP;\n" + NOISE + withStreet(s.fragmentShader)
      .replace("#include <color_fragment>", `#include <color_fragment>
	if (vEw.z > 0.5) { vec3 q = vEwP * vec3(0.10, 0.14, 0.10); float k = smoothstep(0.30, 0.70, 0.62 * ewNoise(q) + 0.38 * ewNoise(q * 2.6 + 9.0)); diffuseColor.rgb = mix(vec3(0.040, 0.016, 0.008), vec3(0.46, 0.21, 0.055), k * k); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vEw.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vEw.x;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n\tmaterial.specularF90 = mix(0.42, 1.0, metalnessFactor); material.specularColor = vec3(mix(0.075, 0.020, smoothstep(0.2, 0.7, vEw.y))); material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);")
      .replace("#include <lights_fragment_maps>", THROWN + `
	// (coloured acetate lets the light through where it is thin: along its edges)
	if (metalnessFactor < 0.5) reflectedLight.indirectDiffuse += diffuseColor.rgb * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 1.5) * 0.9 * (1.0 - smoothstep(0.3, 0.7, vEw.y));`);
  }
  const kept = (m, name) => { m._shared = true; m.name = name; return m; };
  let _frame = null;
  function frameMat() {
    if (_frame) return _frame;
    _frame = kept(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 1, roughness: 1 }), "eyewear-frame");
    _frame.onBeforeCompile = frameShader; _frame.customProgramCacheKey = () => "cbzEyewearFrame3";
    return _frame;
  }
  // (a corner of the shade, x = 1, is a film on the skin: it is moved 3 mm to the eye in depth alone, over a cheek that lifts)
  function glassShader(s) {
    s.uniforms.ewBack = this._ew.back; s.uniforms.ewAslant = this._ew.aslant;
    s.vertexShader = "attribute vec3 ewFx;\nvarying float vEwShade;\n" + s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
	vEwShade = ewFx.x;
	if (ewFx.x > 0.5) { vec4 q = projectionMatrix * (mvPosition + vec4(0.0, 0.0, 0.003, 0.0)); gl_Position.z = q.z / q.w * gl_Position.w; }`);
    s.fragmentShader = "uniform vec3 ewBack;\nuniform vec3 ewAslant;\nvarying float vEwShade;\n" + NOISE + withStreet(s.fragmentShader)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
	float ewNV = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
	material.specularColor = mix(ewBack, ewAslant, pow(1.0 - ewNV, 1.6)); material.specularColorBlended = material.specularColor;`)
      .replace("#include <lights_fragment_maps>", THROWN)
      .replace("#include <opaque_fragment>", `float ewCover = 1.0 - (1.0 - diffuseColor.a) * (1.0 - clamp(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0));
	gl_FragColor = vEwShade > 0.5 ? diffuseColor : vec4(totalDiffuse * diffuseColor.a + totalSpecular, ewCover);`)
      // (it is laid over a finished picture: a shade is weighed after the picture's own curve, or it lights up a cheek that lies in shadow;
      // and what a clear glass throws back adds little to a bright face, however much it is on black)
      .replace("#include <fog_fragment>", "#include <fog_fragment>\n\tgl_FragColor.rgb *= vEwShade > 0.5 ? gl_FragColor.a : mix(0.30, 1.0, smoothstep(0.08, 0.75, gl_FragColor.a));");
  }
  const _glass = Object.create(null);
  function glassMat(name) {
    if (_glass[name]) return _glass[name];
    const g = GLASS[name] || GLASS.smoke, tint = (h) => new THREE.Vector3(...rgb(h)).multiplyScalar(g.f0);
    const m = kept(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.06, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), "eyewear-glass-" + name);
    m._ew = { back: { value: tint(g.back) }, aslant: { value: tint(g.aslant == null ? g.back : g.aslant) } };
    m.onBeforeCompile = glassShader; m.customProgramCacheKey = () => "cbzEyewearGlass4";
    return (_glass[name] = m);
  }
  let _crowd = null;
  const crowdMat = () => _crowd || (_crowd = Object.assign(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), { _shared: true, name: "eyewear-crowd" }));
  const materials = (style) => [frameMat(), glassMat((STYLES[style] || STYLES.wayfarer).lens)];

  /* ================================================================ WORN */
  function dress(rig, m) {
    const R = rig.faceRest, id = m.userData.eyewear, form = (R && R.form) || rig.headForm || "m", own = !R || R.id == null || (R.near && !R.mid), far = !own;
    if (own) {
      const S = rig.head && rig.head.geometry && rig.head.geometry._cbzFace, who = R && R.id != null ? R.id : form, strap = !!SHAPES[STYLES[id].shape].goggle, hat = rig._hw && rig._hw.active, cloth = !strap && hat && hat.group.visible && hat.cover && hat.cover.hide;
      const on = cloth ? "|under " + hat.kind : strap ? "|" + ((rig.skinSlots && rig.skinSlots.hair) || []).map((h) => h.geometry && h.geometry.uuid).join() + "|" + (hat ? hat.key : "") : "";
      if (S && who !== form && !S.own["eyewear|" + id + on]) fit(id, who);      // (measured first: a piece of its own, character.js faceSoon)
      m.geometry = S && who !== form ? S.get("eyewear|" + id + on, () => cut(id, who, false, strap ? wornOver(rig, fit(id, who)) : cloth ? clothAt(rig, fit(id, who)) : null)) : geometry(id, who); m.material = materials(id);
    }
    else { m.geometry = geometry(id, form, true); m.material = crowdMat(); }
    m.userData.pedInstSkip = !far; m.renderOrder = far ? 0 : 2;        // (glass after the lashes and brows behind it, which are 1)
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
  function faceDress(rig, preview = false) {
    if (!rig || !rig.neck) return;
    for (const o of rig.neck.children) if (o.userData.eyewear && o.isMesh) {
      dress(rig, preview ? { userData: { eyewear: o.userData.eyewear } } : o);
    }
    if (!preview && rig._specs) sync(rig);
  }

  /* WHO NEEDS THEM TO SEE: one grown person in ten, one in five past forty, nearly every second of the old. His face says so, and which:
     the same person has the same pair wherever he is met. Nobody has them on a job that takes them off, and the player wears what he bought:
     every body that stands for a player says so in the look it is made from (ownEyes: his own, his photograph, the figure other players see). */
  const SPECS = { m: ["reader", "horn", "steel", "wire", "reader"], f: ["cat", "wire", "horn", "reader", "steel"] };
  const WITHOUT = /^(gang|swat|tactical|soldier|militant|pilot|firefighter|lifeguard|athletic|racer|jockey|wingsuit|stage|ski)/;
  function specsOf(rig, rec) {
    const id = rig && rig.faceRest && rig.faceRest.id; if (id == null || rig === CBZ.playerChar || rig.look && rig.look.ownEyes || !CBZ.faces) return null;
    if (rec && (rec.gang || (rec.kit && rec.kit.shades) || WITHOUT.test(rec.id || ""))) return null;
    const p = CBZ.faces.partsOf(id); if (p.form === "c") return null;
    const h = Math.imul(id ^ (id >>> 9) ^ 0x51ed, 0x9e3779b1) >>> 0;
    return (h >>> 12) % 100 < [10, 20, 45, 45][p.years] ? SPECS[p.form === "f" ? "f" : "m"][(h >>> 4) % 5] : null;
  }
  // called when somebody is dressed (city/outfits.js detailKit)
  function specs(rig, rec) {
    if (!rig || !rig.neck) return;
    const want = specsOf(rig, rec), cur = rig._specs; if (!cur && !want || cur && cur.parent === rig.neck && cur.userData.eyewear === want) return;
    if (cur && cur.parent) cur.parent.remove(cur);
    rig._specs = want ? make(rig, want) : null; if (rig._specs) { rig.neck.add(rig._specs); sync(rig); }
  }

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
  // what is over the face leaves no room for spectacles
  const overFace = (rig) => { const L = rig._hw && rig._hw.active; return !!L && (/^(balaclava|moto|race|riot|firehat|jockey)$/.test(L.kind) || /mask|veil/.test(L.variant || "")); };
  // Issued kit hides what he wears in the street until it comes off, and any other pair or a mask his spectacles.
  function sync(rig) {
    if (!rig || !rig.neck) return;
    const combat = rig._combatKit && rig._combatKit.eyewear, uniform = rig._detailShades;
    const top = combat && combat.parent === rig.neck ? combat : uniform && uniform.parent === rig.neck ? uniform : null;
    const own = rig._specs; let other = false;
    for (const o of rig.neck.children) if (o.userData && o.userData.eyewear && o !== own) { o.visible = !top || o === top; other = other || o.visible; }
    if (own) own.visible = !other && !overFace(rig);
  }

  CBZ.eyewear = {
    version: 3, LOOK_STYLE, sync, specs, display, shelf, icon, STYLES, SHAPES, styleFor, make, faceDress, geometry, materials, fit,
    // for tools/eyewear-check.mjs
    _face: faceOf,
  };
})();
