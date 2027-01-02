/* ============================================================
   world/propmodels.js: THE THINGS OF A STREET, each as it is made. (world/propkit.js has the builder; the farm's, the
   yard's and the water's things are in world/propmodels_country.js.)

   Foot on y 0, front to +z: the side one stands at to use it; a kerb thing has the road behind it at -z.
   `.plain` is what it is from across a street on a phone (core/drawpack.js plainForms): a few boxes and tubes.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.PROP_MODELS) return;
  const X = CBZ.PROP_MODELS, G = CBZ.PROP_GLOSS, PI = Math.PI, TAU = PI * 2, HP = PI / 2, sin = Math.sin, cos = Math.cos;
  const dim = CBZ.propDim = function (hex, k) { const f = function (s) { return Math.max(0, Math.min(255, Math.round(((hex >> s) & 255) * k))) << s; }; return f(16) | f(8) | f(0); };
  const ring = function (n, r, fn, a0) { for (let i = 0; i < n; i++) { const a = (a0 || 0) + i / n * TAU; fn(sin(a) * r, cos(a) * r, a, i); } };
  // points along an arc in a plane: centre, radius, from, to, how many; ax the plane ("xy", "zy", "xz")
  const arc = CBZ.propArc = function (cx, cy, cz, r, a, b, n, ax) { const L = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n, u = cos(t) * r, v = sin(t) * r; L.push(ax === "zy" ? [cx, cy + v, cz + u] : ax === "xz" ? [cx + u, cy, cz + v] : [cx + u, cy + v, cz]); } return L; };
  // a rectangle w by h with round corners, as an outline for slab
  const round = CBZ.propRound = function (w, h, r, n) { const L = [], q = n || 3; for (const c of [[1, 1, 0], [-1, 1, HP], [-1, -1, PI], [1, -1, PI + HP]]) for (let i = 0; i <= q; i++) { const a = c[2] + HP * i / q; L.push([c[0] * (w / 2 - r) + cos(a) * r, c[1] * (h / 2 - r) + sin(a) * r]); } return L; };
  const P = { g: G.paint }, PL = { g: G.plastic }, GV = { g: G.galv }, ST = { g: G.steel }, AL = { g: G.alu }, CH = { g: G.chrome }, IR = { g: G.cast }, CL = { clean: true };

  // ---------------------------------------------------------------- at the kerb
  /* A DRY-BARREL HYDRANT, 0.80 m: the flange on its bolts, the lower barrel, the ring that breaks when a car takes it, the upper
     barrel with two hose outlets and the big one to the road, the bonnet and the five-sided nut that opens it. */
  X.hydrant = function (b, o) {
    const RED = o.hex || 0xa92a20, D = dim(RED, 0.8), CAP = o.cap || 0xc4c2ba, NUT = 0x4a4743, CHAIN = 0x6a6660;
    b.lathe([[0.178, 0], [0.178, 0.034], [0.128, 0.046], [0.118, 0.08], [0.118, 0.33], [0.156, 0.35], [0.156, 0.374], [0.149, 0.377], [0.156, 0.380], [0.156, 0.404],
      [0.118, 0.425], [0.120, 0.63], [0.157, 0.65], [0.157, 0.676], [0.142, 0.70], [0.115, 0.744], [0.05, 0.777]], 16, RED, 0, 0, 0, 0, 0, 0, { g: G.enamel });
    b.cyl(0.046, 0.05, 0.022, 10, D, 0, 0.785, 0, 0, 0, 0, P); b.cyl(0.021, 0.027, 0.045, 5, NUT, 0, 0.815, 0, 0, 0, 0, IR);
    ring(6, 0.153, function (x, z) { b.bolt(0.013, NUT, x, 0.048, z); }, 0.3); ring(6, 0.142, function (x, z) { b.bolt(0.0115, NUT, x, 0.41, z); });
    for (const s of [-1, 1]) {
      b.lathe([[0.062, 0.10], [0.049, 0.118], [0.049, 0.172], [0.058, 0.176]], 10, RED, 0, 0.545, 0, 0, 0, -s * HP, P);
      b.lathe([[0.060, 0.178], [0.060, 0.212], [0.050, 0.224], [0, 0.226]], 12, CAP, 0, 0.545, 0, 0, 0, -s * HP, AL); b.cyl(0.017, 0.02, 0.028, 5, CAP, s * 0.238, 0.545, 0, 0, 0, -s * HP, AL);
      b.tube([[s * 0.198, 0.49, 0.012], [s * 0.19, 0.455, 0.03], [s * 0.15, 0.442, 0.05], [s * 0.115, 0.49, 0.045]], 0.0055, 4, CHAIN, GV);
    }
    b.lathe([[0.092, 0.10], [0.076, 0.122], [0.076, 0.184], [0.090, 0.190]], 12, RED, 0, 0.50, 0, -HP, 0, 0, P);
    b.lathe([[0.093, 0.192], [0.093, 0.238], [0.080, 0.250], [0, 0.253]], 14, CAP, 0, 0.50, 0, -HP, 0, 0, AL); b.cyl(0.022, 0.026, 0.034, 5, CAP, 0, 0.50, -0.268, -HP, 0, 0, AL);
  };
  X.hydrant.plain = { err: 0.05, reach: 0.4, r: 0.6, y: 0.4, parts: [
    { tube: [0.121, 0.67], at: [0, 0.34, 0], hex: 0x9c2820 }, { tube: [0.155, 0.05], at: [0, 0.663, 0], hex: 0xa52a20, min: 0.05 }, { tube: [0.105, 0.11], at: [0, 0.73, 0], hex: 0xa12820 },
    { tube: [0.054, 0.46], at: [0, 0.545, 0], turn: [0, 0, HP], hex: 0xb58478, min: 0.09 }, { box: [0.16, 0.16, 0.13], at: [0, 0.50, -0.19], hex: 0xb99a90, min: 0.12 }, { tube: [0.165, 0.05], at: [0, 0.025, 0], hex: 0x7a2019, min: 0.05 }] };

  /* A COLLECTION BOX, 1.24 m: one folded sheet over the top from back to front with its seams standing at both flanks, the mouth
     under a hood with its pull, the door at the back, four feet bolted down. */
  X.mailbox = function (b) {
    const BLUE = 0x23478c, D = 0x1b386f, SEAM = 0x2a5099, LEG = 0x1c2634, STEEL = 0xa4a9ad, PAPER = 0xe6e3d8, INK = 0x1c2a52, RED = 0xa8322b;
    const side = function (g) { const L = [[-0.27 - g, 0.315 - g], [0.255 + g, 0.315 - g], [0.255 + g, 0.86]]; for (let i = 0; i <= 10; i++) { const a = PI * i / 10; L.push([-0.0075 + cos(a) * (0.2625 + g), 0.955 + sin(a) * (0.262 + g)]); } return L; };
    b.slab(side(0), 0.47, BLUE, 0, 0, 0, 0, -HP, 0, { g: G.enamel }); for (const s of [-1, 1]) b.slab(side(0.012), 0.016, SEAM, s * 0.243, 0, 0, 0, -HP, 0, P);
    for (const x of [-0.2, 0.2]) for (const z of [-0.21, 0.2]) { b.box(0.045, 0.32, 0.008, LEG, x, 0.17, z + 0.0185, 0, 0, 0, P); b.box(0.008, 0.32, 0.045, LEG, x + (x < 0 ? -0.0185 : 0.0185), 0.17, z, 0, 0, 0, P); b.box(0.095, 0.012, 0.095, LEG, x, 0.006, z, 0, 0, 0, P); b.bolt(0.011, STEEL, x * 0.88, 0.018, z * 0.9); }
    // the mouth: a hood standing out of the curve, a flap under it, the pull
    b.slab([[0.16, 1.09], [0.285, 1.075], [0.318, 1.02], [0.318, 0.885], [0.24, 0.855]], 0.37, BLUE, 0, 0, 0, 0, -HP, 0, { g: G.enamel, b: 0.008 }); b.box(0.31, 0.115, 0.012, D, 0, 0.955, 0.322, 0, 0, 0, P); b.box(0.29, 0.008, 0.008, 0x0c0f16, 0, 1.018, 0.324);
    b.tube([[-0.11, 0.93, 0.322], [-0.11, 0.928, 0.352], [0.11, 0.928, 0.352], [0.11, 0.93, 0.322]], 0.0085, 6, STEEL, CH);
    // paper on it: when it is emptied, whose it is
    b.box(0.2, 0.15, 0.005, PAPER, 0, 0.735, 0.2575, 0, 0, 0, CL); b.box(0.2, 0.026, 0.005, INK, 0, 0.80, 0.2595, 0, 0, 0, CL); for (let i = 0; i < 4; i++) b.box(0.16 - (i % 3) * 0.02, 0.007, 0.004, 0x6d7078, -0.008, 0.77 - i * 0.022, 0.26, 0, 0, 0, CL);
    for (const s of [-1, 1]) { b.at(s * 0.2515, 0.63, -0.005, 0, s * HP, 0); b.text("MAIL", 0.095, PAPER, 0, 0.05, 0.004, 0, 0, 0, { w: 0.015 }); b.box(0.40, 0.012, 0.003, PAPER, 0, -0.045, 0.002, 0, 0, 0, CL); b.box(0.40, 0.012, 0.003, RED, 0, -0.068, 0.002, 0, 0, 0, CL); b.back(); }
    b.box(0.37, 0.50, 0.012, D, 0, 0.62, -0.274, 0, 0, 0, P); b.cyl(0.013, 0.013, 0.012, 8, STEEL, 0.14, 0.63, -0.284, HP, 0, 0, CH); for (const y of [0.45, 0.79]) b.cyl(0.009, 0.009, 0.07, 6, D, -0.19, y, -0.278, 0, 0, 0, P);
  };
  X.mailbox.plain = { err: 0.05, reach: 0.5, r: 0.8, y: 0.6, parts: [
    { box: [0.48, 0.65, 0.535], at: [0, 0.64, -0.007], hex: 0x22458a }, { tube: [0.264, 0.5], at: [0, 0.955, -0.0075], turn: [0, 0, HP], hex: 0x264b90 }, { box: [0.37, 0.2, 0.13], at: [0, 0.965, 0.255], hex: 0x20407c, min: 0.1 }].concat([[-0.2, -0.21], [0.2, -0.21], [-0.2, 0.2], [0.2, 0.2]].map(function (q) { return { box: [0.045, 0.34, 0.045], at: [q[0], 0.17, q[1]], hex: 0x1c2634, min: 0.06 }; })) };

  /* A CITY'S LITTER BASKET, 0.9 m: flat bars standing on a hoop, turned out over the rim, a band half way, a liner with a day's rubbish. */
  X.bin = function (b, o) {
    const GR = o.hex || 0x2c4a3a, D = dim(GR, 0.82), BAG = 0x1b1c1f; b.role("main", "metal");
    b.lathe([[0.262, 0.02], [0.262, 0.055], [0, 0.06]], 16, D, 0, 0, 0, 0, 0, 0, P); ring(3, 0.2, function (x, z) { b.cyl(0.024, 0.028, 0.024, 8, 0x1c1d1f, x, 0.012, z); });
    const N = 16; ring(N, 1, function (x, z, a) { b.at(0, 0, 0, 0, a, 0); strip(b, [[0.268, 0.04], [0.268, 0.735], [0.300, 0.803], [0.342, 0.840]], 0.052, 0.009, GR); b.back(); });
    for (const y of [0.115, 0.46, 0.715]) b.lathe([[0.257, y - 0.021], [0.2635, y - 0.021], [0.2635, y + 0.021]], 16, D, 0, 0, 0, 0, 0, 0, P);
    b.tor(0.338, 0.0115, 5, 20, TAU, GR, 0, 0.842, 0, HP, 0, 0, { g: G.enamel });
    b.role("main", "plastic"); b.cyl(0.246, 0.236, 0.70, 14, BAG, 0, 0.42, 0, 0, 0, 0, { open: true, g: 0.3 });
    b.tube(ringPts(0.262, 0.772, 14, 0.010), 0.017, 4, BAG, { loop: true, g: 0.36 });
    b.blob(12, 5, function (x, y, z) { return [x * 0.246, 0.60 + Math.max(-0.02, y) * 0.10 + 0.03 * sin(x * 9 + z * 5) * (y > 0 ? 1 : 0), z * 0.246]; }, 0x25262a, 0, 0, 0, 0, 0, 0, { g: 0.3 });
    b.lathe([[0.027, 0], [0.036, 0.10], [0.038, 0.112], [0, 0.114]], 8, 0xdad6ca, 0.09, 0.67, 0.06, 0.9, 0.4, 0.5, PL); b.box(0.16, 0.05, 0.11, 0xb9a27a, -0.09, 0.69, -0.05, 0.3, 0.7, 0.25); b.lathe([[0.032, 0], [0.032, 0.11], [0.026, 0.122], [0, 0.122]], 8, 0xa33129, -0.02, 0.69, 0.11, 1.35, 0.9, 0, AL);
  };
  // a flat bar w across and t thick, bent along [[z, y] ...] in the plane it stands in: its two faces and its two edges
  function strip(b, L, w, t, hex) {
    const P = [], N = [], h = w / 2, n = L.map(function (p, i) { const a = L[Math.max(0, i - 1)], c = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; });
    const q = function (a, u, v, c, e, g) { for (const k of [a, u, v, a, v, c]) P.push(k[0], k[1], k[2]); for (const k of [e, e, g, e, g, g]) N.push(k[0], k[1], k[2]); };
    for (let i = 0; i + 1 < L.length; i++) { const p = L[i], r = L[i + 1], a = n[i], c = n[i + 1], o = function (s, m, k, f) { return [s * h, m[1] + k[1] * t * f, m[0] + k[0] * t * f]; }; q(o(-1, p, a, 1), o(1, p, a, 1), o(1, r, c, 1), o(-1, r, c, 1), [0, a[1], a[0]], [0, c[1], c[0]]); q(o(1, p, a, 0), o(-1, p, a, 0), o(-1, r, c, 0), o(1, r, c, 0), [0, -a[1], -a[0]], [0, -c[1], -c[0]]); q(o(1, p, a, 1), o(1, p, a, 0), o(1, r, c, 0), o(1, r, c, 1), [1, 0, 0], [1, 0, 0]); q(o(-1, p, a, 0), o(-1, p, a, 1), o(-1, r, c, 1), o(-1, r, c, 0), [-1, 0, 0], [-1, 0, 0]); }
    b.lay(P, N, new THREE.Matrix4(), hex, { g: G.enamel });
  }
  function ringPts(r, y, n, w) { const L = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; L.push([sin(a) * (r + w * sin(i * 2.4)), y + w * 0.6 * cos(i * 3.1), cos(a) * (r + w * sin(i * 2.4))]); } return L; }
  X.bin.plain = { err: 0.08, reach: 0.5, r: 0.6, y: 0.45, parts: [{ tube: [0.268, 0.76], at: [0, 0.38, 0], hex: 0x22382d }, { tube: [0.33, 0.055], at: [0, 0.818, 0], hex: 0x2a4637, min: 0.07 }] };

  /* A PARKING METER FOR ONE BAY, 1.42 m: a pipe on its flange, the vault with its lock, the yoke and the domed head: a window to
     each side, keys, a card slot, the coin slot, a sun cell on top. */
  X.meter = function (b) {
    const POST = 0x757b80, BODY = 0x3b4347, HEAD = 0x4d565b, SC = 0x1b2420, LCD = 0x9fae98; b.role("snap", "metal");
    b.lathe([[0.085, 0], [0.085, 0.012], [0.05, 0.018], [0.045, 0.05], [0.038, 0.056], [0.036, 1.0]], 12, POST, 0, 0, 0, 0, 0, 0, GV); ring(4, 0.067, function (x, z) { b.bolt(0.01, 0x5a5f63, x, 0.018, z); }, PI / 4);
    b.role("main", "metal"); b.lathe([[0.045, 0.985], [0.062, 1.0], [0.062, 1.035], [0.05, 1.045]], 12, BODY, 0, 0, 0, 0, 0, 0, P);
    b.box(0.150, 0.150, 0.125, BODY, 0, 1.115, 0, 0, 0, 0, { b: 0.014, g: G.paint, top: [1.12, 1.08] }); b.cyl(0.026, 0.026, 0.008, 12, 0x9ba1a5, 0, 1.105, 0.070, HP, 0, 0, CH); b.box(0.005, 0.018, 0.004, 0x17191a, 0, 1.105, 0.0755);
    const head = [[-0.088, 1.19], [0.088, 1.19], [0.103, 1.235], [0.103, 1.33]].concat(arc(0, 1.33, 0, 0.103, 0.3, PI - 0.3, 7).map(function (p) { return [p[0], p[1] - 0.004]; }), [[-0.103, 1.33], [-0.103, 1.235]]);
    b.slab(head, 0.125, HEAD, 0, 0, 0, 0, 0, 0, { b: 0.012, g: G.paint }); b.box(0.055, 0.012, 0.05, 0x1a2440, 0, 1.431, 0, 0, 0, 0, { g: 0.45 });
    for (const s of [1, -1]) { b.at(0, 0, 0, 0, s > 0 ? 0 : PI, 0); if (s > 0) { for (let i = 0; i < 6; i++) b.box(0.017, 0.012, 0.006, i === 5 ? 0x3f8a4c : 0xaab0b2, -0.024 + (i % 3) * 0.024, 1.262 - Math.floor(i / 3) * 0.019, 0.0645, 0, 0, 0, PL); b.box(0.05, 0.007, 0.006, 0x101213, 0, 1.217, 0.0645); b.box(0.062, 0.016, 0.005, 0x2f6fb0, 0, 1.203, 0.064, 0, 0, 0, CL); b.box(0.006, 0.026, 0.006, 0x101213, 0.066, 1.235, 0.0645); b.box(0.014, 0.036, 0.004, 0xb9bfc2, 0.066, 1.235, 0.0635, 0, 0, 0, CH); } else b.text("B 14", 0.034, 0xd9dcd8, 0, 1.235, 0.066); b.back(); }
    b.role("main", "glass"); for (const s of [1, -1]) { b.at(0, 0, 0, 0, s > 0 ? 0 : PI, 0); b.slab(round(0.150, 0.082, 0.022), 0.006, SC, 0, 1.338, 0.0635, 0, 0, 0, { g: 0.48, clean: true }); b.box(0.094, 0.042, 0.003, LCD, 0, 1.340, 0.0680, 0, 0, 0, CL); if (s > 0) b.text("0:42", 0.026, 0x1f2a24, 0, 1.340, 0.0705, 0, 0, 0, { w: 0.0045 }); else b.box(0.094, 0.042, 0.002, 0xb23a30, 0, 1.340, 0.0688, 0, 0, 0, CL); b.back(); }
  };
  X.meter.plain = { err: 0.05, reach: 0.25, r: 0.75, y: 0.7, parts: [
    { tube: [0.038, 1.03], at: [0, 0.515, 0], hex: 0x70767b }, { box: [0.155, 0.16, 0.13], at: [0, 1.11, 0], hex: 0x3b4347 }, { box: [0.2, 0.16, 0.125], at: [0, 1.27, 0], hex: 0x4d565b }, { tube: [0.1, 0.125], at: [0, 1.33, 0], turn: [HP, 0, 0], hex: 0x4a5358 }, { box: [0.13, 0.075, 0.137], at: [0, 1.335, 0], hex: 0x2c3733, min: 0.1 }] };

  /* A NEWSPAPER BOX, 1.13 m: a folded cabinet on a pedestal, the glazed door with today's front page behind it, the coin box with
     its slot and return, the pull, the paper's name along the foot. */
  const NEWS = [[0xa32e27, "HERALD"], [0x2b5a99, "COURIER"], [0xd0a024, "METRO"]];
  X.newsbox = function (b, o) {
    const q = NEWS[(o.v || 0) % 3], C = q[0], D = dim(C, 0.76), STEEL = 0x34383c, MECH = 0x9aa1a5, INK = 0x24262a; b.role("main", "metal");
    b.box(0.46, 0.022, 0.40, STEEL, 0, 0.011, 0, 0, 0, 0, P); b.lathe([[0.10, 0.02], [0.06, 0.035], [0.05, 0.05], [0.05, 0.31], [0.07, 0.335]], 12, STEEL, 0, 0, -0.01, 0, 0, 0, P); for (const x of [-0.19, 0.19]) for (const z of [-0.16, 0.16]) b.bolt(0.011, MECH, x, 0.027, z);
    // the cabinet's skin: a floor, two flanks, a back, and the hood that rises to the back
    b.slab([[-0.215, 0.33], [0.215, 0.33], [0.215, 1.045], [-0.05, 1.125], [-0.215, 1.125]], 0.49, C, 0, 0, 0, 0, -HP, 0, { b: 0.012, g: G.enamel }); b.slab([[0.24, 1.030], [0.24, 1.052], [-0.052, 1.142], [-0.23, 1.142], [-0.23, 1.118], [-0.056, 1.118]], 0.515, D, 0, 0, 0, 0, -HP, 0, P);
    // the door
    const F = 0.216; b.slab(round(0.44, 0.50, 0.02, 2), 0.022, D, 0, 0.765, F + 0.008, 0, 0, 0, { g: G.enamel, holes: [round(0.36, 0.33, 0.012, 1).map(function (p) { return [p[0], p[1] + 0.052]; })] });
    b.box(0.37, 0.34, 0.004, 0x1a1c1f, 0, 0.817, F + 0.002); b.tube([[-0.10, 0.575, F + 0.018], [-0.10, 0.572, F + 0.050], [0.10, 0.572, F + 0.050], [0.10, 0.575, F + 0.018]], 0.009, 6, MECH, CH); for (const y of [0.60, 0.95]) b.cyl(0.008, 0.008, 0.06, 6, STEEL, -0.226, y, F + 0.012, 0, 0, 0, GV);
    b.text(q[1], 0.075, 0xece8dc, 0, 0.425, F + 0.004, 0, 0, 0, { w: 0.014, fit: 0.38 }); for (const s of [-1, 1]) { b.at(s * 0.245, 0.74, -0.01, 0, s * HP, 0); b.text(q[1], 0.062, 0xece8dc, 0, 0.17, 0.004, 0, 0, 0, { w: 0.0115, fit: 0.36 }); b.box(0.36, 0.014, 0.003, 0xece8dc, 0, 0.105, 0.002, 0, 0, 0, CL); b.back(); }
    // the coin box on the hood's front, its slot, the price, the return
    b.box(0.115, 0.185, 0.115, MECH, 0.15, 1.095, 0.20, 0, 0, 0, { b: 0.01, g: G.galv }); b.box(0.007, 0.036, 0.004, 0x15171a, 0.15, 1.148, 0.2585); b.box(0.07, 0.03, 0.003, 0xe9e5d8, 0.15, 1.10, 0.2585, 0, 0, 0, CL); b.text("75", 0.018, INK, 0.15, 1.10, 0.262); b.box(0.045, 0.026, 0.006, 0x22252a, 0.15, 1.04, 0.2575);
    b.role("main", "glass"); const z = F + 0.006, IN = Object.assign({}, CL); b.box(0.335, 0.31, 0.004, 0xdedacd, -0.004, 0.813, z, 0, 0, 0, IN); b.text(q[1], 0.036, INK, -0.004, 0.938, z + 0.004, 0, 0, 0, { w: 0.0075, wide: 0.8, fit: 0.29 }); b.box(0.30, 0.0035, 0.002, INK, -0.004, 0.912, z + 0.003, 0, 0, 0, IN);
    b.box(0.30, 0.022, 0.002, INK, -0.004, 0.893, z + 0.003, 0, 0, 0, IN); b.box(0.20, 0.016, 0.002, 0x3b3d41, -0.054, 0.870, z + 0.003, 0, 0, 0, IN); b.box(0.17, 0.115, 0.002, 0x858a8e, -0.069, 0.793, z + 0.003, 0, 0, 0, IN); b.box(0.06, 0.075, 0.002, 0x55595e, -0.085, 0.775, z + 0.0045, 0, 0, 0, IN); b.box(0.17, 0.03, 0.002, 0xb7bbb9, -0.069, 0.835, z + 0.0045, 0, 0, 0, IN);
    for (let i = 0; i < 8; i++) b.box(0.105, 0.0055, 0.002, 0x77797c, 0.092, 0.845 - i * 0.0145, z + 0.003, 0, 0, 0, IN); for (let i = 0; i < 4; i++) b.box(0.29 - (i % 2) * 0.05, 0.0055, 0.002, 0x77797c, -0.006 - (i % 2) * 0.025, 0.718 - i * 0.0145, z + 0.003, 0, 0, 0, IN);
  };
  X.newsbox.plain = function (o) { const C = NEWS[(o.v || 0) % 3][0]; return { err: 0.05, reach: 0.5, r: 0.8, y: 0.6, parts: [
    { box: [0.49, 0.75, 0.43], at: [0, 0.705, 0], hex: C }, { box: [0.515, 0.05, 0.3], at: [0, 1.10, -0.08], hex: dim(C, 0.8) }, { box: [0.36, 0.33, 0.02], at: [0, 0.815, 0.212], hex: 0xb4b1a7, min: 0.25 }, { box: [0.115, 0.185, 0.115], at: [0.15, 1.095, 0.2], hex: 0x8a9195, min: 0.1 },
    { tube: [0.055, 0.31], at: [0, 0.175, -0.01], hex: 0x34383c, min: 0.06 }, { box: [0.46, 0.022, 0.4], at: [0, 0.011, 0], hex: 0x34383c, flat: 0.4 }] }; };
  X.newsbox.n = NEWS.length;

  /* A BENCH, 1.8 m: two cast ends that are one line from the front foot over the arm, slats with their edges eased, set by their
     bolts. The slat tops at 0.46. */
  X.bench = function (b, o) {
    const IRON = o.iron || 0x2b2f32, W = o.wood || [0x8a6440, 0x7c5836, 0x94704a], L = o.l || 1.8, E = { g: 0.24, b: 0.006, clean: true }; b.role("main", "wood");
    const end = function (x) {
      b.at(x, 0, 0);
      b.tube([[0, 0.015, 0.258], [0, 0.12, 0.220], [0, 0.30, 0.205], [0, 0.50, 0.240], [0, 0.605, 0.235], [0, 0.65, 0.165], [0, 0.65, -0.235]], [0.026, 0.02, 0.019, 0.02, 0.021, 0.022, 0.018], 6, IRON, { g: G.cast, flat: 1.25 });
      b.tube([[0, 0.015, -0.293], [0, 0.12, -0.243], [0, 0.32, -0.198], [0, 0.46, -0.196], [0, 0.885, -0.297]], [0.026, 0.02, 0.02, 0.021, 0.014], 6, IRON, { g: G.cast, flat: 1.25 });
      b.tube([[0, 0.405, 0.215], [0, 0.405, -0.198]], 0.02, 5, IRON, IR); b.tube([[0, 0.22, 0.207], [0, 0.315, 0.05], [0, 0.21, -0.215]], 0.011, 4, IRON, IR);
      for (const z of [0.255, -0.29]) { b.box(0.085, 0.016, 0.10, IRON, 0, 0.008, z, 0, 0, 0, IR); b.bolt(0.01, 0x55595c, 0.028, 0.018, z); }
      b.back();
    };
    for (const s of [-1, 1]) end(s * (L / 2 - 0.16)); if (o.arm) b.tube([[0, 0.44, 0.215], [0, 0.56, 0.235], [0, 0.625, 0.20], [0, 0.635, 0.03], [0, 0.63, -0.21]], 0.018, 6, IRON, IR);
    const S = [[0.222, 0.4405, 0.10], [0.135, 0.4445, 0.02], [0.048, 0.444, -0.02], [-0.039, 0.4415, -0.03], [-0.126, 0.4405, 0]]; S.forEach(function (q, i) { b.box(L, 0.034, 0.074, W[i % W.length], 0, q[1], q[0], q[2], 0, 0, E); });
    for (let i = 0; i < 4; i++) b.box(L, 0.074, 0.028, W[(i + 1) % W.length], 0, 0.545 + i * 0.092, -0.188 - i * 0.0225, -0.24, 0, 0, E);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.bolt(0.008, 0x6a6e71, s * (L / 2 - 0.16), 0.545 + i * 0.092, -0.174 - i * 0.0225, HP - 0.24, 0, 0);
  };
  X.bench.plain = { err: 0.05, reach: 0.6, r: 1.1, y: 0.45, parts: [
    { box: [1.8, 0.036, 0.43], at: [0, 0.442, 0.048], hex: 0x7f5b39 }, { box: [1.8, 0.35, 0.028], at: [0, 0.683, -0.222], turn: [-0.24, 0, 0], hex: 0x7c5836 },
    { box: [0.042, 0.62, 0.045], at: [-0.74, 0.32, 0.222], hex: 0x2b2f32, min: 0.05 }, { box: [0.042, 0.62, 0.045], at: [0.74, 0.32, 0.222], hex: 0x2b2f32, min: 0.05 }, { box: [0.04, 0.036, 0.46], at: [-0.74, 0.65, 0], hex: 0x2b2f32, min: 0.05 }, { box: [0.04, 0.036, 0.46], at: [0.74, 0.65, 0], hex: 0x2b2f32, min: 0.05 },
    { box: [0.042, 0.9, 0.045], at: [-0.74, 0.44, -0.24], hex: 0x2b2f32, min: 0.05 }, { box: [0.042, 0.9, 0.045], at: [0.74, 0.44, -0.24], hex: 0x2b2f32, min: 0.05 }] };

  /* A TREE'S GRATE, 1.24 m square: two castings round an opening, slots in two rows between a rim and two rings, bark mulch under it. */
  X.grate = function (b) {
    const IRON = 0x37332f, RUST = 0x4d3a2b, MULCH = 0x2b2119, Q = 1.24; b.role("keep", "metal");
    b.box(Q - 0.04, 0.011, Q - 0.04, MULCH, 0, 0.0065, 0, 0, 0, 0, CL);      // (a finger over the paving: where it meets a red kerb it was in the paint)
    for (const s of [-1, 1]) { b.box(Q, 0.022, 0.045, IRON, 0, 0.011, s * (Q / 2 - 0.0225), 0, 0, 0, CL); b.box(0.045, 0.022, Q - 0.09, IRON, s * (Q / 2 - 0.0225), 0.011, 0, 0, 0, 0, CL); b.box(0.016, 0.0225, 0.36, 0x211e1b, 0, 0.0115, s * 0.42, 0, 0, 0, CL); }
    const hoop = function (r0, r1, hex) { b.lathe([[r0, 0.004], [r0, 0.021], [r1, 0.021], [r1, 0.004]], 24, hex, 0, 0, 0, 0, 0, 0, CL); }; hoop(0.235, 0.27, RUST); hoop(0.40, 0.425, IRON);
    ring(16, 0.336, function (x, z, a) { b.box(0.034, 0.016, 0.135, IRON, x, 0.0115, z, 0, a, 0, CL); });
    ring(28, 1, function (x, z, a) { const far = Math.min(0.576 / Math.max(Math.abs(x), Math.abs(z)), 0.80), r0 = 0.424; b.box(0.034, 0.016, far - r0, IRON, x * (r0 + far) / 2, 0.0115, z * (r0 + far) / 2, 0, a, 0, CL); });
  };
  X.grate.plain = { err: 0.05, reach: 1.2, r: 0.9, parts: [{ box: [1.24, 0.018, 1.24], at: [0, 0.011, 0], hex: 0x35302b, flat: 1.24 }, { box: [1.12, 0.012, 1.12], at: [0, 0.018, 0], hex: 0x322b25, flat: 1.12 }] };

  /* A BUS STOP'S POST, 2.9 m (its plate comes off the signs' own sheet, world/street_furniture.js): the timetable in its case. */
  X.busPole = function (b) {
    const GALV = 0xa7adb0, FR = 0x2c3238; b.role("main", "metal"); b.lathe([[0.09, 0], [0.09, 0.012], [0.05, 0.02], [0.044, 0.07], [0.037, 0.075], [0.035, 2.89], [0.03, 2.91], [0, 2.915]], 10, GALV, 0, 0, 0, 0, 0, 0, GV); ring(4, 0.069, function (x, z) { b.bolt(0.01, 0x70767a, x, 0.018, z); }, PI / 4);
    b.slab(round(0.30, 0.48, 0.02), 0.034, FR, 0, 1.47, 0.062, 0, 0, 0, { g: G.paint, b: 0.005 }); for (const y of [1.33, 1.61]) { b.box(0.10, 0.022, 0.03, GALV, 0, y, 0.035, 0, 0, 0, GV); }
    b.box(0.262, 0.44, 0.003, 0xe7e4d9, 0, 1.47, 0.0805, 0, 0, 0, { clean: true, g: 0.42 }); b.box(0.262, 0.05, 0.003, 0x1f5c8e, 0, 1.665, 0.0825, 0, 0, 0, CL); b.text("14 27", 0.03, 0xf2f1ea, -0.045, 1.665, 0.086); b.box(0.20, 0.10, 0.002, 0xcfd9dc, 0, 1.572, 0.083, 0, 0, 0, CL);
    b.tube([[-0.09, 1.55, 0.0855], [-0.03, 1.58, 0.0855], [0.04, 1.565, 0.0855], [0.09, 1.60, 0.0855]], 0.003, 4, 0xb5352c, CL); for (let c = 0; c < 4; c++) for (let i = 0; i < 9; i++) if ((c * 5 + i * 3) % 7 !== 6) b.box(0.036, 0.006, 0.002, 0x74787b, -0.09 + c * 0.06, 1.495 - i * 0.026, 0.083, 0, 0, 0, CL);
  };
  /* STANDS FOR SIX BICYCLES: three hoops of one bent pipe, each foot on its plate. */
  X.bikerack = function (b) {
    const GALV = 0xa3a9ac; b.role("main", "metal");
    for (const x of [-0.8, 0, 0.8]) { b.tube([[x - 0.30, 0.01, 0], [x - 0.30, 0.60, 0]].concat(arc(x - 0.15, 0.65, 0, 0.15, PI, HP, 3), arc(x + 0.15, 0.65, 0, 0.15, HP, 0, 3), [[x + 0.30, 0.60, 0], [x + 0.30, 0.01, 0]]), 0.0245, 8, GALV, { g: G.steel, caps: false }); for (const s of [-1, 1]) { b.box(0.12, 0.01, 0.12, 0x8a9094, x + s * 0.30, 0.005, 0, 0, 0, 0, GV); for (const q of [[-1, -1], [1, 1]]) b.bolt(0.008, 0x6e7478, x + s * 0.30 + q[0] * 0.043, 0.013, q[1] * 0.043); } }
  };

  /* GAS BOTTLES IN THEIR CAGE, 1.3 m wide: an angle-iron frame, welded mesh, two doors on hinges, a chained lock; nine-kilo
     bottles on two shelves' worth of floor, each with its foot ring, its shoulder, its collar and its valve. */
  X.propane = function (b) {
    const FR = 0x5d666c, MESH = 0x868d92, W = 1.3, H = 1.42, Q = 0.72, F = { g: G.paint, clean: true }; b.role("main", "metal");
    b.box(W, 0.04, Q, dim(FR, 0.85), 0, 0.09, 0, 0, 0, 0, P); for (const x of [-1, 1]) for (const z of [-1, 1]) { b.box(0.04, H, 0.04, FR, x * (W / 2 - 0.02), H / 2, z * (Q / 2 - 0.02), 0, 0, 0, P); b.box(0.08, 0.01, 0.08, FR, x * (W / 2 - 0.04), 0.005, z * (Q / 2 - 0.04), 0, 0, 0, P); }
    b.slab([[-Q / 2 - 0.02, H], [Q / 2 + 0.04, H], [Q / 2 + 0.04, H + 0.03], [-Q / 2 - 0.02, H + 0.07]], W + 0.06, FR, 0, 0, 0, 0, -HP, 0, P); b.box(W, 0.03, 0.03, FR, 0, 0.75, -Q / 2 + 0.015, 0, 0, 0, P); for (const x of [-1, 1]) b.box(0.03, 0.03, Q - 0.08, FR, x * (W / 2 - 0.015), 0.75, 0, 0, 0, 0, P);
    // the doors: a frame of flat bar each, wire between
    for (const s of [-1, 1]) { const c = s * W / 4, z = Q / 2 + 0.012; for (const y of [0.16, H - 0.05]) b.box(W / 2 - 0.05, 0.034, 0.016, FR, c, y, z, 0, 0, 0, P); for (const e of [-1, 1]) b.box(0.034, H - 0.18, 0.016, FR, c + e * (W / 4 - 0.042), (H + 0.11) / 2, z, 0, 0, 0, P); for (let i = 1; i < 7; i++) b.box(0.006, H - 0.24, 0.006, MESH, c - W / 4 + 0.06 + i * (W / 2 - 0.12) / 7, (H + 0.11) / 2, z, 0, 0, 0, F); for (let i = 1; i < 12; i++) b.box(W / 2 - 0.11, 0.006, 0.006, MESH, c, 0.17 + i * (H - 0.23) / 12, z + 0.006, 0, 0, 0, F); for (const y of [0.35, H - 0.25]) b.cyl(0.013, 0.013, 0.08, 6, 0x9aa0a4, s * (W / 2 - 0.004), y, z + 0.008, 0, 0, 0, GV); }
    for (const s of [-1, 1]) { const x = s * (W / 2 - 0.006); for (let i = 1; i < 8; i++) b.box(0.006, H - 0.14, 0.006, MESH, x, (H + 0.10) / 2, -Q / 2 + i * Q / 8, 0, 0, 0, F); for (let i = 1; i < 12; i++) b.box(0.006, 0.006, Q - 0.08, MESH, x, 0.13 + i * (H - 0.16) / 12, 0, 0, 0, 0, F); }
    b.box(0.05, 0.06, 0.022, 0xb98f35, 0, 0.74, Q / 2 + 0.045, 0, 0, 0, { b: 0.006, g: G.brass }); b.tube(arc(0, 0.77, Q / 2 + 0.045, 0.017, 0, PI, 5), 0.0045, 5, 0xb8bdc0, CH);
    b.box(0.86, 0.17, 0.008, 0xe5e2d8, 0, 1.16, Q / 2 + 0.032, 0, 0, 0, CL); b.text("PROPANE", 0.10, 0x23508c, 0, 1.16, Q / 2 + 0.041, 0, 0, 0, { w: 0.019 }); b.box(0.52, 0.10, 0.008, 0xb3332a, 0, 0.98, Q / 2 + 0.032, 0, 0, 0, CL); b.text("NO SMOKING", 0.046, 0xf1ede2, 0, 0.98, Q / 2 + 0.041);
    const T = [0xd6d7d3, 0xd9dad6, 0x3f6ca2, 0xc9cbc8], one = function (x, z, y, c) { b.lathe([[0.122, y + 0.012], [0.122, y + 0.055], [0.150, y + 0.10], [0.153, y + 0.225], [0.157, y + 0.23], [0.153, y + 0.235], [0.153, y + 0.32], [0.135, y + 0.368], [0.03, y + 0.40], [0.018, y + 0.425]], 12, c, x, 0, z, 0, 0, 0, { g: G.enamel }); b.lathe([[0.105, y + 0.375], [0.108, y + 0.47], [0.103, y + 0.47], [0.100, y + 0.375]], 8, c, x, 0, z, 0, 0.4, 0, { g: G.paint, t0: 0.6, tl: TAU - 1.2 }); b.cyl(0.013, 0.016, 0.05, 6, 0xb08a3c, x, y + 0.44, z, 0, 0, 0, { g: G.brass }); b.cyl(0.026, 0.026, 0.012, 8, 0x27292b, x, y + 0.47, z, 0, 0, 0, PL); };
    b.role("main", "metal"); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) one(-0.41 + i * 0.41, 0.165 - j * 0.33, 0.10, T[(i + j * 3) % 4]);
    b.box(W - 0.09, 0.02, Q - 0.09, 0x4b5257, 0, 0.77, 0, 0, 0, 0, P); for (const i of [0, 2]) one(-0.41 + i * 0.41, 0.12, 0.78, T[(i + 1) % 4]);
  };

  /* A CAFE TABLE: a pressed top with a rolled rim on a column and a cast foot of three. ITS CHAIR: bent tube and slats. */
  X.bistroTable = function (b, o) {
    const TOP = o.top || 0xa9b0b3, D = 0x2f3438; b.role("main", "metal"); b.lathe([[0.31, 0.705], [0.354, 0.710], [0.361, 0.728], [0.350, 0.744], [0.33, 0.739], [0, 0.739]], 22, TOP, 0, 0, 0, 0, 0, 0, { g: G.alu });
    b.lathe([[0, 0.0], [0.06, 0.05], [0.05, 0.065], [0.03, 0.085], [0.026, 0.12], [0.026, 0.66], [0.045, 0.685], [0.13, 0.70], [0.13, 0.708]], 12, D, 0, 0, 0, 0, 0, 0, P); ring(3, 1, function (x, z) { b.tube([[x * 0.03, 0.075, z * 0.03], [x * 0.12, 0.05, z * 0.12], [x * 0.25, 0.028, z * 0.25], [x * 0.29, 0.014, z * 0.29]], [0.026, 0.022, 0.017, 0.014], 6, D, P); b.cyl(0.024, 0.026, 0.014, 8, 0x17191b, x * 0.285, 0.007, z * 0.285); }, 0.4);
  };
  X.bistroChair = function (b, o) {
    const FR = o.frame || 0x2f3438, SL = o.slat || 0xa7adb0; b.role("main", "metal");
    for (const s of [-1, 1]) { const x = s * 0.19; b.tube([[x * 1.12, 0.008, -0.245], [x * 1.06, 0.22, -0.20], [x, 0.44, -0.175], [x, 0.62, -0.20], [x * 0.99, 0.79, -0.242], [x * 0.94, 0.835, -0.253], [x * 0.78, 0.86, -0.259], [0, 0.865, -0.261]], 0.0125, 6, FR, { g: G.enamel, caps: false }); b.tube([[x * 1.1, 0.008, 0.215], [x * 1.05, 0.24, 0.195], [x, 0.425, 0.185], [x * 0.98, 0.441, 0.165], [x * 0.98, 0.441, -0.17]], 0.0125, 6, FR, { g: G.enamel }); b.tube([[x * 1.05, 0.22, 0.194], [x * 1.05, 0.22, -0.198]], 0.007, 5, FR, P); for (const z of [-0.245, 0.215]) b.cyl(0.017, 0.018, 0.02, 7, 0x141517, x * 1.115, 0.010, z); }
    b.tube([[-0.2, 0.22, 0], [0.2, 0.22, 0]], 0.007, 5, FR, P); for (let i = 0; i < 7; i++) b.box(0.40, 0.012, 0.042, SL, 0, 0.455 + 0.004 * Math.abs(i - 3), 0.165 - i * 0.053, 0, 0, 0, { g: G.alu, clean: true }); for (let i = 0; i < 5; i++) b.box(0.372, 0.038, 0.010, SL, 0, 0.605 + i * 0.05, -0.183 - i * 0.0125, -0.25, 0, 0, { g: G.alu, clean: true });
  };

  /* A MARKET PARASOL for a cafe table, 2.4 m across: eight panels drawn tight over their ribs and slack between them, a valance
     cut in tongues, the ribs and their struts under it on a runner, a pin through the pole. */
  X.parasol = function (b, o) {
    const C = o.hex || 0xa83e38, D = dim(C, 0.86), W = 0x8a6a45, N = 8, R1 = 1.2, Y = 2.08, T = 2.56, S = 3; b.role("main", "metal");
    b.lathe([[0.019, 0.72], [0.019, 2.60], [0.03, 2.60], [0.034, 2.625], [0.018, 2.66], [0.022, 2.685], [0, 2.70]], 8, W, 0, 0, 0, 0, 0, 0, { g: 0.3 }); b.lathe([[0.02, 1.80], [0.045, 1.81], [0.045, 1.87], [0.02, 1.88]], 8, 0x33383c, 0, 0, 0, 0, 0, 0, P); b.lathe([[0.02, 2.44], [0.045, 2.45], [0.045, 2.50], [0.02, 2.51]], 8, 0x33383c, 0, 0, 0, 0, 0, 0, P);
    b.rod(-0.035, 1.79, 0, 0.035, 1.79, 0, 0.004, 5, 0xb9bdc0, CH);
    ring(N, 1, function (x, z) { b.bar([x * 0.04, 2.475, z * 0.04], [x * (R1 - 0.03), Y - 0.016, z * (R1 - 0.03)], 0.013, 0.018, W, CL); b.bar([x * 0.04, 1.84, z * 0.04], [x * 0.62, 2.265, z * 0.62], 0.011, 0.014, W, CL); });
    b.role("main", "plastic");
    b.cloth(N * S, 4, function (u, v) {
      const a = u * TAU, q = (u * N) % 1, sl = sin(PI * q), r = R1 * v * (1 - 0.052 * sl); return [sin(a) * r, T - (T - Y) * Math.pow(v, 1.06) - 0.045 * sl * v * v + 0.035 * (1 - v), cos(a) * r];
    }, function (u, v) { return Math.floor(u * N + 0.01) % 2 && o.two ? o.two : v > 0.98 ? D : C; }, { clean: true, thick: 0.003 });
    for (let i = 0; i < N; i++) b.cloth(4, 1, function (u, v) { const a = (i + u) / N * TAU, sl = sin(PI * u), r = R1 * (1 - 0.052 * sl) + 0.004, y = Y - 0.045 * sl; return [sin(a) * r, y - v * (0.075 + 0.05 * sl), cos(a) * r]; }, function (u, v) { return v > 0.5 ? D : C; }, { clean: true, thick: 0.003 });
    b.lathe([[0.16, T - 0.052], [0.02, T + 0.05]], 8, D, 0, 0.012, 0, 0, 0, 0, CL);
  };

  /* A SHOP'S A-BOARD, 0.95 m: two framed leaves on brass hinges, a chain each side that stops them, rubber feet. (Its posters are laid in the
     frames by city/props.js: 0.56 by 0.78, 28 mm out from the leaf's middle.) */
  X.aframe = function (b) {
    const WD = 0x4a3727, L = 0x5b4532, BK = 0x23262a; b.role("main", "wood");
    for (const s of [1, -1]) {
      b.at(0, 0.93, 0, -0.2 * s, 0, 0); for (const x of [-1, 1]) { b.box(0.042, 0.95, 0.036, WD, x * 0.302, -0.475, s * 0.019, 0, 0, 0, { g: 0.22, b: 0.005 }); b.box(0.046, 0.02, 0.04, BK, x * 0.302, -0.945, s * 0.019); }
      for (const y of [-0.05, -0.892]) b.box(0.562, 0.05, 0.034, L, 0, y, s * 0.019, 0, 0, 0, { g: 0.22, b: 0.004 }); b.box(0.565, 0.80, 0.012, 0x2f2a25, 0, -0.47, s * 0.0165, 0, 0, 0, CL); b.back();
    }
    for (const x of [-0.2, 0.2]) { b.cyl(0.008, 0.008, 0.06, 6, 0xb08d45, x, 0.937, 0, 0, 0, HP, { g: G.brass }); for (const s of [1, -1]) b.box(0.06, 0.035, 0.003, 0xb08d45, x, 0.917, s * 0.012, -0.2 * s, 0, 0, { g: G.brass }); }
    for (const x of [-0.328, 0.328]) { const L2 = []; for (let i = 0; i <= 8; i++) { const t = i / 8, z = -0.095 + 0.19 * t; L2.push([x, 0.43 - 0.05 * sin(PI * t), z]); } b.tube(L2, 0.0035, 4, 0x9a9fa3, { g: G.galv, caps: false }); }
  };

  /* A BUS SHELTER'S FRAME, 3.9 m: posts on bolted feet, a roof with a rolled edge and the light under it, clamps for the glass, the
     poster's case with its lock at the far end, a timetable. (Its glass, posters and bench are city/props.js's.) */
  X.busShelter = function (b) {
    const A2 = 0x99a0a5, DK = 0x2f353b, RF = 0x3a4147; b.role("main", "metal");
    for (const x of [-1.75, 1.75]) for (const z of [-0.62, 0.55]) { b.slab(round(0.08, 0.08, 0.018, 2), 2.31, A2, x, 1.155, z, HP, 0, 0, AL); b.box(0.17, 0.012, 0.17, A2, x, 0.006, z, 0, 0, 0, AL); b.slab(round(0.115, 0.115, 0.02, 2), 0.05, DK, x, 0.037, z, HP, 0, 0, P); for (const e of [-1, 1]) for (const f of [-1, 1]) b.bolt(0.011, 0x70767a, x + e * 0.068, 0.012, z + f * 0.068); }
    b.slab([[-0.80, 2.315], [0.80, 2.315], [0.84, 2.322], [0.865, 2.35], [0.872, 2.39], [0.865, 2.43], [0.84, 2.458], [0.80, 2.465], [-0.78, 2.425], [-0.83, 2.41], [-0.85, 2.375], [-0.84, 2.335]].map(function (q) { return [-q[0], q[1]]; }), 3.96, RF, 0, 0, 0, 0, HP, 0, P);
    b.box(3.86, 0.012, 1.40, 0xd8dbda, 0, 2.306, 0, 0, 0, 0, CL); b.box(3.2, 0.022, 0.12, 0xf6f3e4, 0, 2.292, 0.18, 0, 0, 0, CL); for (const e of [-1.62, 1.62]) b.box(0.05, 0.03, 0.14, DK, e, 2.29, 0.18, 0, 0, 0, CL);
    b.box(1.5, 0.11, 0.006, 0x1f5c8e, -0.9, 2.39, 0.873, 0, 0, 0, CL); b.text("BUS STOP", 0.066, 0xf1f1ec, -0.9, 2.39, 0.879, 0, 0, 0, { w: 0.013 });
    for (const y of [0.18, 2.215]) { b.box(3.42, 0.05, 0.05, A2, 0, y, -0.62, 0, 0, 0, AL); b.box(0.05, 0.05, 1.09, A2, -1.75, y, -0.035, 0, 0, 0, AL); }
    for (const y of [0.55, 1.85]) for (const e of [-1, 1]) { b.box(0.05, 0.07, 0.066, DK, e * 1.69, y, -0.62, 0, 0, 0, P); b.cyl(0.012, 0.012, 0.074, 8, 0xc4c8ca, e * 1.69, y, -0.62, HP, 0, 0, CH); }
    b.box(0.07, 0.05, 1.10, A2, 0, 2.29, -0.03, 0, 0, 0, AL);
    // the case: a frame proud of the poster on both sides
    b.at(1.80, 1.20, -0.035, 0, HP, 0); b.slab(round(1.17, 1.87, 0.05), 0.20, A2, 0, 0, 0, 0, 0, 0, { g: G.alu, holes: [round(1.03, 1.68, 0.02)] }); b.box(1.10, 1.78, 0.12, 0xdfe2e0, 0, 0, 0, 0, 0, 0, CL);
    for (const s of [-1, 1]) { b.cyl(0.013, 0.013, 0.008, 10, 0xc4c8ca, 0, -0.89, s * 0.103, HP, 0, 0, CH); for (const x of [-0.4, 0.4]) b.box(0.07, 0.022, 0.012, DK, x, 0.89, s * 0.103, 0, 0, 0, P); } b.back();
    // the timetable, on two clamps off the near post
    b.slab(round(0.34, 0.5, 0.02), 0.03, DK, -1.53, 1.5, -0.585, 0, 0, 0, P); b.box(0.30, 0.46, 0.003, 0xe9e6db, -1.53, 1.5, -0.568, 0, 0, 0, CL); b.box(0.30, 0.055, 0.003, 0x1f5c8e, -1.53, 1.70, -0.566, 0, 0, 0, CL); for (let c = 0; c < 4; c++) for (let i = 0; i < 10; i++) if ((c * 3 + i * 5) % 8 !== 1) b.box(0.045, 0.007, 0.002, 0x74787b, -1.635 + c * 0.07, 1.65 - i * 0.032, -0.565, 0, 0, 0, CL); for (const y of [1.33, 1.67]) b.box(0.10, 0.03, 0.05, A2, -1.70, y, -0.60, 0, 0, 0, AL);
  };

  /* A TRAFFIC CONE, 0.71 m: thin orange plastic on a black rubber foot, two bands of reflecting sheet, open at the top. */
  X.cone = function (b) {
    const OR = 0xe0561a, r = function (y) { return 0.135 - (y - 0.045) * 0.158; }, WH = 0xe9ebe9; b.role("main", "plastic");
    b.slab(round(0.37, 0.37, 0.05, 2), 0.03, 0x1b1c1e, 0, 0.021, 0, HP, 0, 0, { g: 0.08, b: 0.005 }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.07, 0.008, 0.07, 0x121314, x * 0.13, 0.004, z * 0.13);
    b.lathe([[0.165, 0.036], [0.158, 0.044], [r(0.06), 0.06], [r(0.69), 0.69], [r(0.69) - 0.004, 0.702], [r(0.69) - 0.012, 0.70], [r(0.69) - 0.014, 0.60]], 14, OR, 0, 0, 0, 0, 0, 0, PL);
    for (const q of [[0.27, 0.10], [0.45, 0.14]]) b.lathe([[r(q[0]) + 0.0035, q[0]], [r(q[0] + q[1]) + 0.0035, q[0] + q[1]]], 14, WH, 0, 0, 0, 0, 0, 0, { g: 0.44, clean: true });
  };
  X.cone.plain = { err: 0.05, reach: 0.4, r: 0.45, y: 0.35, parts: [{ box: [0.37, 0.035, 0.37], at: [0, 0.02, 0], hex: 0x1b1c1e }, { tube: [0.085, 0.66], at: [0, 0.37, 0], hex: 0xe27a4c }] };

  /* A ROAD-CLOSED BOARD, 3 m along x: three reflecting planks in red and white slants on two uprights, each on a long foot held down by a sandbag, a lamp on top. */
  X.roadBoard = function (b, o) {
    const RED = 0xb3261f, WH = 0xe6e8e6, GV2 = 0x9aa0a3, W = 3.0, F = { clean: true, g: 0.42 }; b.role("main", "metal");
    for (const y of [0.42, 0.72, 1.02]) { b.box(W, 0.20, 0.018, WH, 0, y, 0.035, 0, 0, 0, F); for (const f of [1, -1]) for (let i = 0; i < 10; i++) { const x = -W / 2 + 0.11 + i * 0.30, s = 0.10, L = [[Math.max(-W / 2, x - s), -0.098], [Math.min(W / 2, x + 0.15 - s), -0.098], [Math.min(W / 2, x + 0.15 + s), 0.098], [Math.max(-W / 2, x + s), 0.098]]; b.slab(L.map(function (q) { return [q[0] * f, q[1]]; }), 0.003, RED, 0, y, 0.035 + f * 0.0105, 0, 0, 0, F); } }
    for (const s of [-1, 1]) { const x = s * 1.12; b.box(0.045, 1.10, 0.045, GV2, x, 0.58, 0, 0, 0, 0, GV); b.box(0.055, 0.045, 1.2, GV2, x, 0.045, 0, 0, 0, 0, GV); for (const e of [-1, 1]) { b.box(0.075, 0.022, 0.06, 0x1c1d1f, x, 0.011, e * 0.55); b.bar([x, 0.07, e * 0.24], [x, 0.30, e * 0.025], 0.02, 0.02, GV2, GV); } for (const y of [0.42, 0.72, 1.02]) b.bolt(0.012, 0x70767a, x, y, 0.047, HP);
      b.blob(12, 8, function (q, y, z) { const n = 1 + 0.05 * sin(q * 9 + z * 5); return [q * 0.17 * n, y * 0.075, z * 0.27 * n]; }, 0x8a7a55, x, 0.115, -0.30, 0, 0.12 * s, 0, CL); b.cyl(0.02, 0.012, 0.05, 6, 0x7a6b49, x, 0.12, -0.585, HP, 0, 0, CL); }
    b.box(0.11, 0.13, 0.07, 0x1f2123, 1.12, 1.19, 0, 0, 0, 0, { b: 0.012, clean: true }); b.lathe([[0.075, -0.03], [0.082, 0], [0.075, 0.03], [0, 0.036]], 12, 0xd98a1c, 1.12, 1.32, 0, HP, 0, 0, { g: 0.45, clean: true }); b.lathe([[0.075, -0.03], [0.082, 0], [0.075, 0.03], [0, 0.036]], 12, 0xd98a1c, 1.12, 1.32, 0, -HP, 0, 0, { g: 0.45, clean: true });
  };
  // a sandbag, 0.60 by 0.34 by 0.15: filled three quarters, laid flat and beaten; one end sewn, the other gathered in to its tie and folded down
  const sandbag = function (b, C, x, y, z, ry, k) {
    const q = function (t, e) { return Math.sign(t) * Math.pow(Math.abs(t), e); }, f = 1 + 0.05 * sin(k * 3.1), s = k % 2 ? 1 : -1; b.at(x, y, z, 0, ry, 0);
    b.blob(10, 6, function (x, y, z) { const e = Math.abs(x), n = 0.012 * sin(x * 9 + z * 7 + k) + 0.008 * sin(z * 13 + k * 2), t = Math.max(0, x * s - 0.72) / 0.28, g = 1 - 0.62 * Math.sqrt(t); return [q(x, 0.62) * 0.305 * f, (q(y, 0.75) * (0.086 - 0.024 * e * e) + n * (y > 0 ? 1 : 0.2)) * g - 0.030 * t, q(z, 0.62) * (0.176 - 0.022 * e * e) * g]; }, dim(C, 0.90 + 0.2 * Math.abs(sin(k * 12.9))), 0, 0.075, 0, 0, 0, 0, CL); b.back();
  };
  /* A WALL OF THEM w long and n courses high (0.145 each), 0.62 thick: a course laid along it in two rows, the next laid across. */
  X.sandbags = function (b, o) {
    const w = o.w || 2.4, n = o.n || 7, C = o.hex || 0x9a8a62; let k = o.seed || 0; b.role("main", "cloth"); const from = b.P.length;
    for (let j = 0; j < n; j++) { const y = j * 0.143, lean = j * 0.006; if (j % 2) { const m = Math.round(w / 0.35); for (let i = 0; i < m; i++) sandbag(b, C, -w / 2 + (i + 0.5) * w / m, y, 0, HP + 0.06 * sin(++k * 5), k); } else { const m = Math.round(w / 0.6); for (let i = 0; i < m; i++) for (const z of [-1, 1]) sandbag(b, C, -w / 2 + (i + 0.5) * w / m, y, z * (0.155 - lean), 0.05 * sin(++k * 7) + (z < 0 ? PI : 0), k); } }
    // (the wall's inside: a dark core in place of the bags' own backs)
    const t = n * 0.143; b.hide(from, [[-w / 2 + 0.16, -1, -0.13, w / 2 - 0.16, t - 0.05, 0.13]]); b.box(w - 0.30, t - 0.10, 0.20, dim(C, 0.55), 0, (t - 0.10) / 2, 0, 0, 0, 0, CL);
  };
  X.sandbags.plain = function (o) { const w = o.w || 2.4, t = (o.n || 7) * 0.143, C = o.hex || 0x9a8a62; return { err: 0.07, reach: 1.0, r: Math.hypot(w, t) / 2 + 0.2, y: t / 2, parts: [{ box: [w, t * 0.5, 0.63], at: [0, t * 0.25, 0], hex: dim(C, 0.80) }, { box: [w - 0.06, t * 0.5, 0.58], at: [0, t * 0.75, 0], hex: dim(C, 0.90) }] }; };

  // ---------------------------------------------------------------- a street camp
  // a tarpaulin's own face: the squares it was folded in, paler along the creases
  const TARP = function (C, nu, nv) { return function (u, v) { const a = Math.abs((u * nu) % 1 - 0.5), c = Math.abs((v * nv) % 1 - 0.5); return a > 0.44 || c > 0.44 ? dim(C, 1.16) : (Math.floor(u * nu) + Math.floor(v * nv)) % 2 ? dim(C, 0.93) : C; }; };
  const PEG = function (b, x, z, a) { b.rod(x - sin(a) * 0.02, 0.0, z - cos(a) * 0.02, x + sin(a) * 0.05, 0.12, z + cos(a) * 0.05, 0.006, 5, 0x9aa0a6, GV); };
  /* A TARPAULIN OVER A ROPE between two pairs of poles, pegged out: 2.1 m of it along x, open at +x with its flaps drawn back. */
  X.campTent = function (b, o) {
    const C = o.hex == null ? 0x1b3d7a : o.hex, D = dim(C, 0.82), L = 2.1, W = 0.68, H = 1.0, PO = 0x7c8288, RO = 0xb8af98;
    b.role("main", "cloth");
    b.cloth(14, 18, function (u, v) {
      const s = v * 2 - 1, a = Math.abs(s) * 1.16, g = Math.sign(s), m = sin(PI * u), dr = 0.055 * m, wr = 0.012 * sin(u * 24 + a * 3) * Math.min(1, a) + 0.008 * sin(u * 11 - a * 9);
      if (a <= 1) { const y = (H + 0.025 - dr) * (1 - a), b2 = 0.10 * sin(PI * a) * (0.35 + 0.65 * m); return [(u - 0.5) * (L + 0.08), Math.max(0.014, y - b2 * 0.55 + wr), g * (W * a - b2 * 0.55 + wr * 0.6)]; }
      return [(u - 0.5) * (L + 0.08), 0.014 + 0.012 * Math.abs(sin(u * 19)), g * (W + (a - 1) * 1.05 + 0.02 * sin(u * 14))];
    }, TARP(C, 5, 6), CL);
    b.cloth(8, 6, function (u, v) { const s = u * 2 - 1, y = v * (H - 0.02); return [-L / 2 + 0.02 - 0.05 * sin(PI * v) * (1 - s * s) + 0.012 * sin(u * 16) * (1 - v), Math.max(0.012, y), s * W * (1 - v) * 0.98]; }, TARP(D, 2, 2), CL);
    for (const s of [-1, 1]) { b.cloth(8, 6, function (u, v) { const k = (1 - v), f = 0.045 * sin(u * 15) * k; return [L / 2 + 0.015 + 0.05 * u + Math.abs(f), Math.max(0.012, v * (H - 0.03)), s * (W * k - u * 0.30 * Math.pow(k, 0.8) * (0.55 + 0.45 * Math.abs(v - 0.45) * 2))]; }, D, CL); b.tube([[L / 2 + 0.0, 0.46, s * 0.40], [L / 2 + 0.11, 0.45, s * 0.27], [L / 2 + 0.09, 0.44, s * 0.18]], 0.007, 5, RO, CL); }
    b.role("keep", "metal");
    for (const e of [-1, 1]) {
      const x = e * (L / 2 - 0.02); for (const s of [-1, 1]) b.rod(x, 0, s * W * 0.95, x, H + 0.05, -s * 0.03, 0.011, 6, PO, GV); b.tor(0.022, 0.006, 5, 8, TAU, RO, x, H - 0.005, 0, 0, HP, 0, CL);
      b.tube([[x, H + 0.0, 0], [e * (L / 2 + 0.35), H * 0.47, 0.01], [e * (L / 2 + 0.72), 0.07, 0]], 0.0045, 4, RO, CL); PEG(b, e * (L / 2 + 0.72), 0, e * HP); for (const s of [-1, 1]) PEG(b, e * (L / 2 - 0.02), s * (W + 0.14), s > 0 ? 0 : PI);
    }
    b.rod(-L / 2, H - 0.012, 0, L / 2, H - 0.012, 0, 0.005, 5, RO, CL);
    b.cloth(8, 6, function (u, v) { return [-L / 2 + 0.06 + u * (L - 0.02), 0.014 + 0.010 * Math.abs(sin(u * 13 + v * 5)), (v - 0.5) * (2 * W - 0.14)]; }, 0x3a4336, CL);
    // what is in it: a sleeping bag somebody got out of, a rucksack, a bag of clothes in the mouth
    b.blob(14, 9, function (x, y, z) { return [x * 0.86, Math.max(-0.4, y) * (0.115 + 0.035 * sin(x * 9)) + 0.065, z * (0.23 + 0.025 * sin(x * 7))]; }, 0x6b2f2a, -0.14, 0.035, -0.21, 0, 0.04, 0, CL); b.blob(9, 7, function (x, y, z) { return [x * 0.14, Math.max(-0.6, y) * 0.07 + 0.045, z * 0.18]; }, 0xb9b3a4, -0.86, 0.04, -0.20, 0, 0, 0, CL);
    b.blob(10, 8, function (x, y, z) { return [x * 0.24, y * 0.15, z * 0.13]; }, 0x2b2b2e, -0.55, 0.16, 0.22, 0, 0, 0, CL); b.box(0.20, 0.07, 0.17, 0x232327, -0.52, 0.29, 0.21, 0, 0, 0, { b: 0.02, clean: true }); b.blob(11, 8, function (x, y, z) { const r = 1 + 0.09 * sin(x * 8) * cos(z * 7); return [x * 0.20 * r, Math.max(-0.75, y) * 0.12 * r + 0.05, z * 0.16 * r]; }, 0x4d5a6e, 0.72, 0.07, 0.22, 0, 0, 0, CL);
  };
  /* THE CAMP'S HOME, a cabin a man stands up in: tarpaulins over a pipe frame, 2.6 by 2.2 m, 1.8 at the eaves, 2.3 at the ridge, the
     door in the long side at +z with its flaps rolled up and tied; inside it a bed, a crate with a lantern, a chair. city/streetprops_kit.js has the numbers. */
  X.campCabin = function (b, o) {
    const C = o.hex == null ? 0x1b3d7a : o.hex, D = dim(C, 0.84), S = dim(C, 0.68), L = 2.6, W = 2.2, E = 1.8, R2 = 2.3, DW = 0.95, DH = 1.78, l = L / 2, w = W / 2, ST = 0x7c8288, RO = 0xb8af98;
    b.role("main", "cloth");
    // a wall hung between two corners: slack in the middle, in folds at the foot; out: the side it faces
    const wall = function (ax, az, bx, bz, ox, oz, n, hex, h) { b.cloth(n, 7, function (u, v) { const q = -0.045 * sin(PI * u) * sin(PI * v) + 0.014 * sin(u * n * 2.3 + ax * 5) * (1 - v) * sin(PI * u); return [ax + (bx - ax) * u + ox * q, 0.012 + v * (h || E), az + (bz - az) * u + oz * q]; }, TARP(hex, Math.max(1, Math.round(n / 3)), 3), CL); };
    wall(l, -w, -l, -w, 0, -1, 14, C); wall(-l, -w, -l, w, -1, 0, 12, D); wall(l, w, l, -w, 1, 0, 12, D); wall(-l, w, -DW / 2, w, 0, 1, 6, C); wall(DW / 2, w, l, w, 0, 1, 6, C);
    b.box(DW + 0.02, E - DH + 0.05, 0.012, D, 0, (E + DH) / 2 + 0.02, w, 0, 0, 0, CL);
    for (const e of [-1, 1]) b.cloth(8, 5, function (u, v) { const z = (u * 2 - 1) * w * (1 - v) * e; return [e * (l - 0.03 * sin(PI * v) * sin(PI * u)), E + v * (R2 - E), -z]; }, D, CL);
    b.cloth(14, 16, function (u, v) { const s = v * 2 - 1, a = Math.abs(s) * 1.13, m = sin(PI * u), sl = sin(PI * Math.min(1, a)), y = R2 + 0.03 - (R2 - E) * a - 0.05 * sl * (0.4 + 0.6 * m) - 0.03 * m * (1 - a), hang = a > 1 ? (a - 1) * 0.55 : 0; return [(u - 0.5) * (L + 0.16), y - hang + (a > 1 ? 0.014 * sin(u * 31) : 0.006 * sin(u * 13 + a * 5)), Math.sign(s) * (w * Math.min(a, 1.03) + (a > 1 ? 0.012 * sin(u * 31) : 0))]; }, TARP(C, 5, 6), CL);
    for (const e of [-1, 1]) { const x = e * (DW / 2 + 0.05); b.tube([[x, 0.10, w + 0.055], [x + e * 0.012, 0.6, w + 0.062], [x, 1.1, w + 0.058], [x + e * 0.02, 1.66, w + 0.05], [x + e * 0.02, 1.76, w + 0.02]], [0.052, 0.064, 0.055, 0.062, 0.04], 8, S, CL); for (const y of [0.55, 1.25]) b.tor(0.062, 0.006, 5, 9, TAU, RO, x + e * 0.008, y, w + 0.06, HP, 0, 0, CL); }
    // the window in the back is mesh, taped round; a patch on the roof
    b.box(0.72, 0.46, 0.05, 0x1d2124, 0.55, 1.28, -w + 0.01, 0, 0, 0, CL); for (const q of [[0, 0.24, 0.80, 0.05], [0, -0.24, 0.80, 0.05], [-0.375, 0, 0.05, 0.5], [0.375, 0, 0.05, 0.5]]) b.box(q[2], q[3], 0.058, 0x9aa1a4, 0.55 + q[0], 1.28 + q[1], -w + 0.01, 0, 0, 0, CL);
    b.role("keep", "metal");
    for (const x of [-1, 1]) for (const z of [-1, 1]) { b.cyl(0.017, 0.017, E, 7, ST, x * (l - 0.04), E / 2, z * (w - 0.04), 0, 0, 0, GV); b.rod(x * (l - 0.04), E, z * (w - 0.04), x * (l - 0.04), R2 - 0.035, 0, 0.015, 6, ST, GV); PEG(b, x * (l + 0.12), z * (w + 0.10), z > 0 ? 0 : PI); b.rod(x * l, E - 0.05, z * w, x * (l + 0.12), 0.1, z * (w + 0.10), 0.004, 4, RO, CL); }
    for (const z of [-1, 1]) b.rod(-l + 0.03, E, z * (w - 0.04), l - 0.03, E, z * (w - 0.04), 0.015, 6, ST, GV); b.rod(-l + 0.02, R2 - 0.03, 0, l - 0.02, R2 - 0.03, 0, 0.017, 7, ST, GV);
    for (const x of [-1, 1]) { b.tube([[x * l, R2 - 0.02, 0], [x * (l + 0.45), 1.08, 0], [x * (l + 0.88), 0.08, 0]], 0.0045, 4, RO, CL); PEG(b, x * (l + 0.88), 0, x * HP); }
    b.box(L - 0.10, 0.012, W - 0.10, 0x3a4336, 0, 0.007, 0, 0, 0, 0, CL);
    // the bed: a mattress on the ground, a bag thrown open on it, a pillow
    const bx = -0.3, bz = -0.64; b.box(1.95, 0.17, 0.86, 0x9a9c98, bx, 0.098, bz, 0, 0, 0, { b: 0.035, clean: true }); for (const z of [-1, 1]) b.box(1.90, 0.008, 0.008, 0x6d7276, bx, 0.165, bz + z * 0.425, 0, 0, 0, CL);
    b.cloth(9, 7, function (u, v) { return [bx - 0.38 + u * 1.32, 0.20 + 0.055 * sin(PI * v) + 0.02 * sin(u * 12 + v * 4) - (Math.abs(v - 0.5) > 0.42 ? 0.06 : 0), bz + 0.03 + (v - 0.5) * 0.80 + 0.02 * sin(u * 8)]; }, function (u) { return u < 0.13 ? 0xa06a4a : 0x6b2f2a; }, CL);
    b.blob(11, 8, function (x, y, z) { const q = function (t) { return Math.sign(t) * Math.pow(Math.abs(t), 0.6); }; return [q(x) * 0.19, q(y) * 0.06 + 0.012 * sin(z * 6), q(z) * 0.27]; }, 0xc6beac, bx - 0.72, 0.245, bz, 0, 0.12, 0, CL);
    // a crate on end, a lantern on it
    for (const q of [[0, 0.17], [0, -0.17]]) for (let i = 0; i < 5; i++) b.box(0.42, 0.10, 0.012, i % 2 ? 0x8a6a48 : 0x7d5f40, 0.98, 0.06 + i * 0.12, -0.62 + q[1], 0, 0, 0, CL); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.03, 0.6, 0.03, 0x6e5236, 0.98 + x * 0.195, 0.3, -0.62 + z * 0.15, 0, 0, 0, CL); b.box(0.42, 0.014, 0.34, 0x8a6a48, 0.98, 0.603, -0.62, 0, 0, 0, CL);
    b.lathe([[0.075, 0.61], [0.075, 0.635], [0.05, 0.65], [0.044, 0.665]], 10, 0x2b2d30, 0.98, 0, -0.62, 0, 0, 0, P); b.lathe([[0.044, 0.665], [0.054, 0.71], [0.044, 0.775]], 10, 0xffe0a0, 0.98, 0, -0.62, 0, 0, 0, CL); b.lathe([[0.054, 0.775], [0.05, 0.795], [0.022, 0.815], [0, 0.82]], 10, 0x2b2d30, 0.98, 0, -0.62, 0, 0, 0, P); b.tube(arc(0.98, 0.79, -0.62, 0.062, 0, PI, 7), 0.0035, 4, 0x8d9397, GV);
    // a folding chair, a holdall, water
    const sx = 0.72, sz = 0.40; for (const e of [-1, 1]) { b.rod(sx + e * 0.22, 0.01, sz - 0.21, sx + e * 0.22, 0.46, sz + 0.19, 0.010, 6, ST, GV); b.rod(sx + e * 0.22, 0.01, sz + 0.21, sx + e * 0.22, 0.46, sz - 0.19, 0.010, 6, ST, GV); b.rod(sx + e * 0.22, 0.46, sz + 0.19, sx + e * 0.22, 0.86, sz + 0.28, 0.010, 6, ST, GV); }
    b.cloth(5, 4, function (u, v) { return [sx + (u - 0.5) * 0.44, 0.455 - 0.045 * sin(PI * u), sz - 0.19 + v * 0.38]; }, 0x2f4a6b, CL); b.cloth(5, 4, function (u, v) { return [sx + (u - 0.5) * 0.44, 0.56 + v * 0.29, sz + 0.215 + v * 0.063 + 0.04 * sin(PI * u)]; }, 0x2f4a6b, CL);
    b.blob(13, 9, function (x, y, z) { const q = 1 + 0.05 * sin(x * 13); return [x * 0.33, Math.max(-0.85, y) * 0.17 * q, z * 0.17 * q]; }, 0x2b2b2e, -0.93, 0.15, 0.74, 0, 0, 0, CL); b.tube(arc(-0.93, 0.29, 0.74, 0.10, 0, PI, 6), 0.010, 5, 0x3b3b40, CL);
    for (const d of [0, 0.23]) { const x = -0.36 + d; b.slab(round(0.17, 0.17, 0.035, 2), 0.24, 0x9cc3d4, x, 0.13, 0.85, HP, 0, 0, { g: 0.4 }); b.lathe([[0.07, 0.25], [0.022, 0.30], [0.022, 0.32]], 9, 0x9cc3d4, x, 0, 0.85, 0, 0, 0, { g: 0.4 }); b.cyl(0.024, 0.024, 0.022, 9, 0x2a62a8, x, 0.328, 0.85, 0, 0, 0, PL); }
  };
  // ---------------------------------------------------------------- somebody speaks
  // (what is black has to be: a colour here is the share of the light it gives back, and 0x1a1e24 taken as that is a pale grey)
  const deep = CBZ.propDeep = function (hex) { return new THREE.Color(hex).convertSRGBToLinear().getHex(); };
  /* A MICROPHONE ON ITS STAND, 1.5 m: a cast foot, two tubes one in the other with the clutch between them, a clip, the microphone
     in it with its ball toward the mouth; the cable runs down the stand and lies in a loop beside the foot. */
  X.micstand = function (b) {
    const K = deep(0x1b1c1e), T = deep(0x2a2c2f), BALL = deep(0x6f7479), RING = deep(0xa9adb2), W = deep(0x141516);
    b.lathe([[0.132, 0], [0.132, 0.010], [0.118, 0.019], [0.03, 0.03], [0.017, 0.042]], 14, K, 0, 0, 0, 0, 0, 0, { g: G.cast, clean: true });
    b.rod(0, 0.03, 0, 0, 0.86, 0, 0.0115, 7, T, PL); b.lathe([[0.0165, 0.84], [0.0185, 0.85], [0.0185, 0.915], [0.012, 0.925]], 8, K, 0, 0, 0, 0, 0, 0, PL); b.rod(0, 0.92, 0, 0, 1.385, 0, 0.0078, 6, T, { g: G.steel });
    b.at(0, 1.40, 0, 0.62, 0, 0);                     // the clip and what it holds lean to him: +y runs up the microphone to its ball
    b.box(0.022, 0.05, 0.034, K, 0, 0, -0.012, 0, 0, 0, PL); b.lathe([[0.0105, -0.095], [0.0125, -0.09], [0.0165, 0.07], [0.0175, 0.085]], 9, K, 0, 0, 0.012, 0, 0, 0, P);
    b.lathe([[0.0235, 0.085], [0.0235, 0.095]], 10, RING, 0, 0, 0.012, 0, 0, 0, CH); b.lathe([[0.019, 0.085], [0.0255, 0.10], [0.0255, 0.122], [0.0175, 0.139], [0, 0.145]], 10, BALL, 0, 0, 0.012, 0, 0, 0, ST); b.back();
    b.tube([[0, 1.33, -0.045], [0.004, 1.22, -0.03], [0.014, 0.95, -0.018], [0.014, 0.35, -0.014], [0.03, 0.05, -0.05], [0.10, 0.012, -0.15], [0.25, 0.006, -0.16], [0.28, 0.006, -0.28], [0.15, 0.006, -0.33], [0.08, 0.006, -0.24]], 0.0042, 4, W, CL);
  };
  /* A LOUDSPEAKER ON ITS TRIPOD, 1.9 m, its front to +z: a trapezoid cabinet with the steel grille over the cone and the horn, a grip
     in each flank, a cup under it on the pole; three legs off a sliding collar, stayed from the foot of the pole. */
  X.paspeaker = function (b) {
    const K = deep(0x1b1c1e), GR = deep(0x2c2e31), T = deep(0x242628), IN = deep(0x101112), RG = { g: G.plastic, open: true }, Y0 = 1.27, H = 0.64, Ym = Y0 + H / 2;
    b.slab([[-0.19, 0.16], [0.19, 0.16], [0.19, 0.04], [0.115, -0.17], [-0.115, -0.17], [-0.19, 0.04]], H, K, 0, Ym, 0, HP, 0, 0, { g: G.plastic, clean: true });
    b.box(0.345, H - 0.05, 0.012, GR, 0, Ym, 0.1655, 0, 0, 0, { g: G.cast, clean: true });
    b.lathe([[0.142, 0], [0.13, 0.0035], [0.122, 0.0005]], 16, K, 0, Y0 + 0.19, 0.172, HP, 0, 0, PL); b.slab(round(0.25, 0.13, 0.03, 1), 0.004, IN, 0, Y0 + 0.49, 0.1735, 0, 0, 0, PL); b.box(0.05, 0.014, 0.004, deep(0xb9bcc0), 0, Y0 + 0.365, 0.1735, 0, 0, 0, CL);
    for (const s of [-1, 1]) b.box(0.012, 0.034, 0.12, IN, s * 0.153, Ym + 0.10, -0.06, 0, s * 0.34, 0, CL);
    b.cyl(0.032, 0.036, 0.05, 9, K, 0, Y0 - 0.02, 0, 0, 0, 0, RG); b.rod(0, 0.16, 0, 0, Y0, 0, 0.0172, 7, T, P);
    b.cyl(0.018, 0.031, 0.08, 8, K, 0, 0.84, 0, 0, 0, 0, RG); b.cyl(0.028, 0.028, 0.045, 8, K, 0, 0.20, 0, 0, 0, 0, RG);
    ring(3, 1, function (x, z) { b.bar([x * 0.028, 0.82, z * 0.028], [x * 0.50, 0.018, z * 0.50], 0.024, 0.014, T, P); b.bar([x * 0.026, 0.205, z * 0.026], [x * 0.285, 0.385, z * 0.285], 0.018, 0.006, T, P); b.box(0.032, 0.026, 0.032, IN, x * 0.50, 0.013, z * 0.50, 0, 0, 0, CL); }, PI);
    b.tube([[0, Y0 + 0.06, -0.165], [0.02, Y0 - 0.05, -0.19], [0.04, 0.14, -0.05], [0.12, 0.008, -0.16], [0.34, 0.006, -0.2]], 0.0046, 4, IN, CL);
  };
})();
