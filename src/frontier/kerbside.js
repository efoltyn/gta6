/* What stands before, beside and behind a shop in a drawn Frontier town.

     F.kerbside(K, A, town, lay, clear, tired) -> [{ x, z, r }]
         called by dress.js inside the town's street parcel, before
         F.streetLife, which keeps clear of what comes back. K is the kit
         (city/outskirts_kit.js Frame at the town's middle); it is all plain
         paint, so it goes into the parcel's one painted mesh and costs no draw.
     F.kerbPaints(L)     its colours

   Four places, each lot's own (towns.js fronts() says how far back the shell
   stands and what it is): the kerb (a hitching rail, bollards), the foot of the
   shop window (a bench, barrels, pots), the way down the side (a stub of fence
   each side: the 1.2 m between two lots stays open) and the yard behind, where
   the ground there is free. Nothing stands within a metre of the way in, on the
   path people walk (town_walks.js) or across the middle of a back wall. */
(function (C) {
  "use strict";
  const F = C && C.frontier; if (!F || !window.THREE) return;
  const THREE = window.THREE, H = (x, z, s) => (C.hash01 ? C.hash01(x, z, s) : 0.5), TAU = Math.PI * 2;
  // kerb: what the kerb has; share: how many shops have it; at: what stands by the wall; yard: what the fences are
  const SET = {
    0: { kerb: "iron", share: 0.8, at: ["tub", "ironbench", "tub"], yard: "brick" },
    1: { kerb: "hitch", share: 0.6, at: ["barrel", "pots", "bench", "sacks"], yard: "adobe" },
    2: { at: ["logs", "logbench", "logs", "barrel"], yard: "rails" },
    3: { kerb: "tubs", share: 0.4, at: ["ironbench", "crates", "tub"], yard: "boards" },
    4: { kerb: "piles", share: 0.7, at: ["pots4", "crates", "rope", "bench"], yard: "picket" },
    5: { kerb: "piles", share: 0.6, at: ["pots", "bench", "crates", "tub"], yard: "picket" },
    6: { at: ["logs", "ironbench", "barrel"], yard: "stone" },
    7: { kerb: "hitch", share: 0.5, at: ["pots", "banco", "pots", "sacks"], yard: "adobe" },
    8: { kerb: "hitch", share: 0.85, at: ["barrel", "bench", "sacks", "wheel"], yard: "boards" },
    9: { kerb: "hitch", share: 0.4, at: ["barrel", "crates", "bench", "logs"], yard: "tin" },
    10: { kerb: "hitch", share: 0.7, at: ["bench", "barrel", "tub", "wheel"], yard: "boards" },
    11: { kerb: "hitch", share: 0.5, at: ["barrel", "wheel", "crates"], yard: "tin" },
    12: { kerb: "cannon", share: 0.7, at: ["crates", "drum", "rope", "pots4"], yard: "mesh" },
    13: { kerb: "hitch", share: 0.8, at: ["bench", "churns", "crates", "tub"], yard: "picket" },
    14: { kerb: "iron", share: 0.7, at: ["ironbench", "tub", "crates"], yard: "brick" },
    15: { at: ["logs", "logbench", "tub", "skis"], yard: "rails" },
    16: { kerb: "steel", share: 0.6, at: ["planter", "planter", "slab"], yard: "block" },
  };
  /* Each thing by the wall: half its length along the wall, and how it is made.
     g.box(key, t, y, n, along, high, out): t along the wall, n out from it. */
  const AT = {
    barrel: [0.36, (g) => { g.barrel(0, 0.38); }],
    drum: [0.36, (g) => { g.cyl("kbRust", 0, 0.44, 0.4, 0.29, 0.88, 12); for (const y of [0.03, 0.3, 0.58, 0.86]) g.hoop("kbIron", 0, y, 0.4, 0.3, 0.03, 12); g.solid(0.3, 0.1, 0.7, 0.9); }],
    crates: [0.75, (g) => { for (const [t, y, s] of [[-0.38, 0, 0.62], [0.36, 0, 0.5], [-0.32, 0.62, 0.42]]) g.crate(t, y, 0.38, s); g.solid(0.72, 0.08, 0.7, 0.75); }],
    sacks: [0.6, (g) => { for (const [t, y, a] of [[-0.3, 0.12, 0], [0.32, 0.12, 0.2], [0, 0.35, -0.12]]) g.sack(t, y, 0.4, a); g.solid(0.6, 0.1, 0.7, 0.45); }],
    pots: [0.75, (g) => { g.pot(-0.42, 0.38, 0.24, 0.42, 0); g.pot(0.14, 0.42, 0.18, 0.3, 1); g.pot(0.54, 0.34, 0.14, 0.24, 0); g.solid(0.7, 0.12, 0.66, 0.45); }],
    tub: [0.42, (g) => { g.cyl("kbWood", 0, 0.21, 0.42, 0.33, 0.42, 12, 0.28); for (const y of [0.1, 0.33]) g.hoop("kbIron", 0, y, 0.42, 0.31 + y * 0.08, 0.025, 12); g.green(0, 0.42, 0.42, 0.34, true); g.solid(0.33, 0.1, 0.74, 0.5); }],
    planter: [1.05, (g) => { g.box("kbConc", 0, 0.24, 0.42, 2.1, 0.48, 0.6); g.box("kbSoil", 0, 0.485, 0.42, 1.94, 0.02, 0.44); for (let i = 0; i < 4; i++) g.green(-0.72 + i * 0.48, 0.46, 0.42, 0.3, i % 3 === 1); g.solid(1.05, 0.12, 0.72, 0.5); }],
    slab: [0.95, (g) => { g.box("kbConc", 0, 0.42, 0.4, 1.9, 0.09, 0.46); for (const s of [-0.7, 0.7]) g.box("kbConc", s, 0.19, 0.4, 0.14, 0.38, 0.4); g.solid(0.95, 0.17, 0.63, 0.46); }],
    banco: [1.0, (g) => { g.box("kbAdobe", 0, 0.21, 0.24, 2.0, 0.42, 0.44); g.box("kbAdobeB", 0, 0.435, 0.24, 1.9, 0.04, 0.38); g.solid(1.0, 0, 0.46, 0.45); }],
    bench: [0.85, (g) => { for (const n of [0.24, 0.42]) g.box("kbWood", 0, 0.44, n, 1.7, 0.045, 0.16); for (const y of [0.64, 0.84]) g.box("kbWood", 0, y, 0.13, 1.7, 0.13, 0.04); for (const s of [-0.72, 0.72]) { g.box("kbWoodB", s, 0.21, 0.46, 0.07, 0.42, 0.07); g.box("kbWoodB", s, 0.46, 0.13, 0.07, 0.92, 0.07); g.box("kbWoodB", s, 0.39, 0.3, 0.06, 0.06, 0.36); } g.solid(0.85, 0.08, 0.52, 0.48); }],
    logbench: [0.9, (g) => { g.cyl("kbBark", 0, 0.4, 0.42, 0.2, 1.8, 9, 0.2, true); g.box("kbCut", 0, 0.5, 0.42, 1.76, 0.03, 0.32); for (const s of [-0.6, 0.6]) g.cyl("kbBark", s, 0.13, 0.42, 0.17, 0.26, 8); g.solid(0.9, 0.2, 0.64, 0.52); }],
    ironbench: [0.85, (g) => { for (const n of [0.24, 0.37, 0.5]) g.box("kbGreen", 0, 0.44, n, 1.6, 0.035, 0.1); for (const y of [0.62, 0.76, 0.9]) g.box("kbGreen", 0, y, 0.15, 1.6, 0.09, 0.03); for (const s of [-0.74, 0.74]) { g.box("kbIron", s, 0.22, 0.52, 0.05, 0.44, 0.05); g.box("kbIron", s, 0.46, 0.15, 0.05, 0.92, 0.05); g.box("kbIron", s, 0.4, 0.34, 0.05, 0.05, 0.4); g.box("kbIron", s, 0.62, 0.36, 0.05, 0.04, 0.42); } g.solid(0.85, 0.1, 0.58, 0.48); }],
    logs: [0.95, (g) => { for (let j = 0; j < 5; j++) for (let i = 0; i < 9 - (j > 3 ? 3 : 0); i++) { const r = 0.085 + 0.02 * ((i * 7 + j * 3) % 3) / 2, t = -0.8 + i * 0.2 + (j % 2) * 0.1; g.cyl((i + j) % 3 ? "kbBark" : "kbBarkB", t, 0.1 + j * 0.175, 0.32, r, 0.42, 7, r, false, true, true); g.end("kbCut", t, 0.1 + j * 0.175, 0.525, r * 0.99, 7); } g.solid(0.95, 0.08, 0.58, 0.95); }],
    rope: [0.5, (g) => { for (let j = 0; j < 4; j++) g.ring("kbRope", 0, 0.05 + j * 0.075, 0.44, 0.33 - (j % 2) * 0.03, 0.045); g.box("kbWood", -0.42, 0.1, 0.42, 0.1, 0.2, 0.5); g.solid(0.4, 0.06, 0.8, 0.32); }],
    pots4: [0.8, (g) => { for (const [t, y] of [[-0.4, 0], [0.4, 0], [0, 0.4]]) g.creel(t, y, 0.36); g.solid(0.78, 0.08, 0.66, 0.8); }],
    churns: [0.6, (g) => { for (const t of [-0.36, 0.02, 0.38]) { g.cyl("kbZinc", t, 0.25, 0.34, 0.16, 0.5, 11, 0.17); g.cyl("kbZinc", t, 0.56, 0.34, 0.09, 0.14, 11, 0.16); g.cyl("kbZinc", t, 0.66, 0.34, 0.11, 0.07, 11, 0.1); } g.solid(0.55, 0.16, 0.52, 0.7); }],
    wheel: [0.6, (g) => { g.wheel(0, 0.56, 0.2, 0.54); g.solid(0.55, 0.05, 0.34, 1.1); }],
    skis: [0.7, (g) => { for (const y of [0.35, 1.0]) g.box("kbWood", 0, y, 0.24, 1.3, 0.06, 0.06); for (const s of [-0.62, 0.62]) g.box("kbWoodB", s, 0.55, 0.24, 0.08, 1.1, 0.08); for (let i = 0; i < 6; i++) g.box(["kbSkiA", "kbSkiB", "kbSkiC"][i % 3], -0.48 + i * 0.19, 0.88, 0.31, 0.075, 1.7, 0.02); g.solid(0.68, 0.14, 0.4, 1.1); }],
  };
  F.kerbPaints = (L) => { const p = {}, c = { Wood: 0x6f5a42, WoodB: 0x54442f, Board: 0x7a6c58, BoardB: 0x685a48, BoardC: 0x857660, White: 0xc4c2b6, Iron: 0x1d1f21, Steel: 0x8b9194, Brick: 0x6b3a2c, BrickB: 0x57483e, Adobe: 0xa27a54, AdobeB: 0xb08a62, Stone: 0x76736b, StoneB: 0x625f59, Conc: 0xa29f96, Block: 0x99948a, Soil: 0x2b2118, Rope: 0xa08a5e, Leaf: 0x3f5a2c, LeafB: 0x567038, FlowA: 0xa8382e, FlowB: 0xd2b04a, FlowC: 0xb9869a, Terra: 0xa0583a, TerraB: 0x84452e, Bark: 0x5a4433, BarkB: 0x6d5743, Cut: 0xb09266, Zinc: 0x9aa0a2, Rust: 0x6e4028, TinA: 0x7d7a74, TinB: 0x7a5038, TinC: 0x5f6a68, Jute: 0x9a8560, Green: 0x2c4436, Water: 0x2c3a3c, SkiA: 0x9a2f2a, SkiB: 0x2f4f7a, SkiC: 0xc49a34, Net: 0x6f7378, Bin: 0x3a4640 };
    for (const k in c) p["kb" + k] = L.paint(c[k]); return p; };

  // a writer in a wall's own terms: (ex, ez) its middle at the ground, t along it, n out of it, y0 the floor there
  function writer(K, ex, ez, nx, nz, y0, lite) {
    const P = C.airfieldParts, tx = -nz, tz = nx, X = (t, n) => ex + tx * t + nx * n, Z = (t, n) => ez + tz * t + nz * n;
    const g = {
      T: 0, X: (t, n) => X(g.T + t, n), Z: (t, n) => Z(g.T + t, n),
      box(k, t, y, n, along, h, out) { K.box(k, g.X(t, n), y0 + y, g.Z(t, n), nx ? out : along, h, nx ? along : out); },
      // round: upright, or lying along the wall (lie) or out of it (outw)
      cyl(k, t, y, n, r, h, seg, r2, lie, outw, open) { const a = lie ? tx : nx, b = lie ? tz : nz; K.cyl(k, g.X(t, n), y0 + y, g.Z(t, n), r, r2 == null ? r : r2, h, lite ? Math.min(seg, 7) : seg, (lie || outw) && Math.abs(b) > 0.5 ? Math.PI / 2 : 0, (lie || outw) && Math.abs(a) > 0.5 ? Math.PI / 2 : 0, open); },
      // a hoop round something: only its outside
      hoop(k, t, y, n, r, h, seg, r2) { g.cyl(k, t, y, n, r, h, seg, r2, false, false, true); },
      // the sawn end of a log, facing the street
      end(k, t, y, n, r, seg) { const q = new THREE.CircleGeometry(r, seg); q.rotateY(Math.atan2(nx, nz)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      ring(k, t, y, n, R, r) { const q = P.ring(R, r, 5, lite ? 9 : 14); q.rotateX(Math.PI / 2); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      rod(k, t0, y0b, n0, t1, y1, n1, r, seg) { K.rod(k, g.X(t0, n0), y0 + y0b, g.Z(t0, n0), g.X(t1, n1), y0 + y1, g.Z(t1, n1), r, seg || 6); },
      solid(ht, n0, n1, h, t) { t = t || 0; const a = g.X(t - ht, n0), b = g.X(t + ht, n1), c = g.Z(t - ht, n0), d = g.Z(t + ht, n1); K.solid(Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d), y0, y0 + h); },
      barrel(t, n) { g.hoop("kbWood", t, 0.22, n, 0.31, 0.44, 12, 0.25); g.cyl("kbWood", t, 0.66, n, 0.25, 0.44, 12, 0.31); for (const [y, r] of [[0.07, 0.268], [0.3, 0.302], [0.58, 0.302], [0.81, 0.268]]) g.hoop("kbIron", t, y, n, r, 0.045, 12); g.solid(0.3, n - 0.3, n + 0.3, 0.9, t); },
      crate(t, y, n, s) { for (let j = 0; j < 3; j++) g.box(j % 2 ? "kbBoardB" : "kbBoard", t, y + s * (0.17 + j * 0.33), n, s, s * 0.29, s); for (const a of [-1, 1]) g.box("kbWoodB", t + a * s * 0.44, y + s / 2, n + s / 2 + 0.012, s * 0.12, s, 0.024); },
      // (filled, so it bulges; flat where it lies; its ears tied at one end)
      sack(t, y, n, a) { const q = P.ball(0.2, lite ? 7 : 10, lite ? 5 : 7), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v, k) => Math.sign(v) * Math.pow(Math.abs(v) / 0.2, 0.6) * k; p.setXYZ(i, f(p.getX(i), 0.29), f(p.getY(i), 0.125), f(p.getZ(i), 0.19)); } q.computeVertexNormals(); q.rotateY(a + (nx ? Math.PI / 2 : 0)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("kbJute", q); g.cyl("kbRope", t + 0.3, y + 0.02, n, 0.035, 0.1, 6, 0.06, true); },
      pot(t, n, r, h, k) { g.cyl(k ? "kbTerraB" : "kbTerra", t, h / 2, n, r, h, 11, r * 0.66); g.cyl("kbTerra", t, h - 0.03, n, r * 1.1, 0.06, 11); g.green(t, h, n, r * 1.05, k); },
      green(t, y, n, r, fl) { const m = lite ? 2 : 4; for (let i = 0; i < m; i++) { const a = i / m * TAU + t * 3, q = P.ball(r * (0.56 + 0.12 * (i % 3)), 5, 4); q.scale(1, 0.86, 1); q.translate(g.X(t + Math.cos(a) * r * 0.45, n + Math.sin(a) * r * 0.45), y0 + y + r * (0.35 + 0.22 * (i % 2)), g.Z(t + Math.cos(a) * r * 0.45, n + Math.sin(a) * r * 0.45)); K.put(i % 2 ? "kbLeaf" : "kbLeafB", q); if (fl && !lite) for (let j = 0; j < 1 + i % 2; j++) g.box(["kbFlowA", "kbFlowB", "kbFlowC"][(i + (Math.abs(t * 10) | 0)) % 3], t + Math.cos(a + j) * r * 0.75, y + r * (0.75 + 0.2 * j), n + Math.sin(a + j) * r * 0.7, 0.06, 0.05, 0.06); } },
      creel(t, y, n) { g.box("kbWood", t, y + 0.03, n, 0.72, 0.05, 0.46); for (const s of [-0.34, 0, 0.34]) { g.box("kbWood", t + s, y + 0.2, n - 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.2, n + 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.355, n, 0.035, 0.03, 0.45); } for (const [a, b] of [[0.1, -0.225], [0.1, 0.225], [0.22, -0.225], [0.22, 0.225], [0.33, -0.225], [0.33, 0.225], [0.375, -0.1], [0.375, 0.1]]) g.box("kbNet", t, y + a, n + b, 0.72, 0.022, 0.022); g.cyl(t > 0 ? "kbFlowA" : "kbFlowB", t, y + 0.2, n, 0.07, 0.22, 8, 0.07, true); },
      wheel(t, y, n, R) { const q = P.ring(R, 0.035, 5, lite ? 12 : 20); if (nx) q.rotateY(Math.PI / 2); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("kbWood", q); g.cyl("kbWoodB", t, y, n, 0.085, 0.16, 9, 0.085, false, true); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; g.rod("kbWood", t - Math.cos(a) * R, y - Math.sin(a) * R, n, t + Math.cos(a) * R, y + Math.sin(a) * R, n, 0.022, 5); } },
    };
    return g;
  }
  /* A LENGTH OF FENCE from (ax, az) to (bx, bz), along x or z, in town terms, `h` high. */
  function fence(K, kind, ax, az, bx, bz, h, lite, seed) {
    const len = Math.hypot(bx - ax, bz - az); if (len < 0.3) return;
    const ux = (bx - ax) / len, uz = (bz - az) / len, alongX = Math.abs(ux) > 0.5, box = (k, u, y, w, hh, d, o) => K.box(k, ax + ux * u + (alongX ? 0 : o || 0), y, az + uz * u + (alongX ? o || 0 : 0), alongX ? w : d, hh, alongX ? d : w);
    const T = kind === "brick" || kind === "adobe" || kind === "stone" || kind === "block" ? 0.24 : 0.1, posts = (k, w, hh) => { const n = Math.max(1, Math.round(len / 2.4)); for (let i = 0; i <= n; i++) box(k, len * i / n, hh / 2, w, hh, w); return n; };
    if (T > 0.2) {
      const [a, b] = { brick: ["kbBrick", "kbBrickB"], adobe: ["kbAdobe", "kbAdobeB"], stone: ["kbStone", "kbStoneB"], block: ["kbBlock", "kbConc"] }[kind];
      box(a, len / 2, h / 2, len, h, T); box(b, len / 2, h + (kind === "adobe" ? 0.05 : 0.04), len + 0.06, kind === "adobe" ? 0.1 : 0.08, kind === "adobe" ? T - 0.06 : T + 0.1); if (kind !== "adobe") box(b, len / 2, 0.1, len + 0.02, 0.2, T + 0.06);
      if (kind === "brick") for (const u of [0.19, len - 0.19]) box(a, u, h / 2 + 0.06, 0.38, h + 0.12, 0.38);
    } else if (kind === "mesh") {
      posts("kbSteel", 0.06, h + 0.05); for (const y of [0.08, h]) box("kbSteel", len / 2, y, len, 0.04, 0.04); const s = lite ? 0.6 : 0.35;
      for (let u = s; u < len; u += s) box("kbNet", u, h / 2, 0.012, h - 0.1, 0.012); for (let y = 0.3; y < h - 0.1; y += lite ? 0.5 : 0.3) box("kbNet", len / 2, y, len, 0.012, 0.012);
    } else if (kind === "rails") {
      posts("kbBark", 0.16, h * 0.62); for (const y of [0.32, 0.72]) K.rod("kbBarkB", ax, y, az, bx, y + (H(seed, y, 3) - 0.5) * 0.08, bz, 0.06, 6);
    } else {
      const p = kind === "picket", hh = p ? h * 0.6 : h, s = p ? 0.15 : 0.24, w = p ? 0.08 : 0.225, step = lite ? s * 2 : s, wide = lite && !p ? w * 2.05 : w, C3 = p ? ["kbWhite", "kbWhite", "kbWhite"] : kind === "tin" ? ["kbTinA", "kbTinB", "kbTinC"] : ["kbBoard", "kbBoardB", "kbBoardC"];
      posts(p ? "kbWhite" : "kbWoodB", 0.1, hh + 0.04); for (const y of [0.3, hh - 0.22]) box(p ? "kbWhite" : "kbWoodB", len / 2, y, len, 0.08, 0.05, -0.05);
      if (kind === "tin") { let u = 0, i = 0; while (u < len - 0.2) { const q = Math.min(0.85, len - u), c = Math.floor(H(seed + i, i, 5) * 3); box(C3[c], u + q / 2, hh / 2 + (H(seed, i, 6) - 0.5) * 0.12, q + 0.03, hh, 0.02, i % 2 * 0.01); for (let r = 0.14; !lite && r < q; r += 0.28) box(C3[c], u + r, hh / 2, 0.09, hh - 0.14, 0.03, i % 2 * 0.01 + 0.012); u += q; i++; } }
      else for (let u = step / 2, i = 0; u < len - step * 0.3; u += step, i++) { const r = H(seed + i * 1.7, i, 7); if (!p && r > 0.965) continue; box(C3[Math.floor(r * 2.99)], u, 0.04 + hh / 2 + (p ? 0 : (r - 0.5) * 0.09), wide, hh, 0.022); }
    }
    const o = T / 2 + 0.03, top = kind === "picket" ? h * 0.6 : kind === "rails" ? 0.85 : h; K.solid(Math.min(ax, bx) - (alongX ? 0 : o), Math.max(ax, bx) + (alongX ? 0 : o), Math.min(az, bz) - (alongX ? o : 0), Math.max(az, bz) + (alongX ? o : 0), 0, top);
  }
  F.kerbside = function* (K, A, town, lay, clear, tired) {
    const P0 = C.airfieldParts, S = SET[town.id], out = [], lite = C.deviceClass === "phone", x0 = town.x, z0 = town.z; if (!S) return out;
    const W = F.walks && F.walks(town.id), ways = (W ? W.edges : []).map(([a, b]) => { const p = W.nodes[a], q = W.nodes[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0], p[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l, l]; });
    // off every path, and every parked car
    const open = (x, z, r) => ways.every((e) => { const t = Math.max(0, Math.min(e[4], (x - e[0]) * e[2] + (z - e[1]) * e[3])); return Math.hypot(x - e[0] - e[2] * t, z - e[1] - e[3] * t) > r; }) && !(F.parked || []).some((q) => q.A === A && Math.hypot(q.x - x, q.z - z) < r + 2.9);
    const all = lay.lots.concat(lay.dead).filter((l) => l.front);
    for (const l of all) {
      if (tired()) { yield; tired(true); }
      const f = l.front, nx = l.door.nx, nz = l.door.nz, tx = -nz, tz = nx, half = (nx ? f.d : f.w) / 2, deep = (nx ? f.w : f.d) / 2, lotHalf = (nx ? l.d : l.w) / 2, lotDeep = (nx ? l.w : l.d) / 2, h = (k) => H(l.cx + k * 0.77, l.cz - k * 1.9, 0x6b), kind = l.pick ? l.pick.shopKind : null, lane = lay.lanes.find((s) => s.name === l.street), dead = !l.pick;
      const cx = l.cx - x0, cz = l.cz - z0, wall = writer(K, cx + nx * deep, cz + nz * deep, nx, nz, f.walk ? 0.1 : 0, lite);
      // ---- by the wall, either side of the way in
      const list = kind === "bank" || kind === "security" || kind === "jewelry" ? S.at.filter((q) => /bench|tub|banco|planter|slab|logs/.test(q)) : S.at;
      for (const s of [-1, 1]) if (list.length && h(3 + s) < (dead ? 0.4 : 0.9)) {
        const what = list[Math.floor(h(9 + s) * list.length)], [hw, make] = AT[what], lo = 1.95 + hw, hi = half - 0.45 - hw; if (hi < lo) continue;
        wall.T = s * (lo + (hi - lo) * h(15 + s)); make(wall); if (!dead && what !== "logs" && hi - Math.abs(wall.T) > hw + 1 && h(21 + s) < 0.65) { const next = list.filter((q) => q !== what), o = AT[next[Math.floor(h(27 + s) * next.length)] || what], t = Math.abs(wall.T) + hw + 0.25 + o[0]; if (t < half - 0.4 - o[0]) { wall.T = s * t; o[1](wall); } }
      }
      // ---- at the kerb: its own strip, a hand's breadth in from the edge of the street
      if (S.kerb && lane && l.laneGap > 1.9 && h(31) < S.share) {
        const e = l.laneGap - 0.42, g = writer(K, l.door.x - x0, l.door.z - z0, nx, nz, 0, lite), free = (t, r) => { const x = l.door.x + tx * t + nx * e, z = l.door.z + tz * t + nz * e; return clear(x, z, r * 0.5, lane) && open(x, z, 0.7) && out.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r); };
        const put = (t, r) => out.push({ x: l.door.x + tx * t + nx * e, z: l.door.z + tz * t + nz * e, r });
        if (S.kerb === "hitch") for (const s of h(33) < 0.5 ? [-1, 1] : [1, -1]) {
          const t = s * Math.min(3.9, lotHalf - 1.7); if (Math.abs(t) < 3.1 || !free(t - 1.4, 0.4) || !free(t + 1.4, 0.4) || !free(t, 0.4)) continue;
          g.T = t; const L = town.id === 13 ? "kbWhite" : "kbWood"; for (const q of [-1.3, 1.3]) { g.box(L, q, 0.52, e, 0.13, 1.04, 0.13); if (!lite) g.box(L, q, 1.06, e, 0.17, 0.05, 0.17); } g.rod(L, -1.55, 0.9, e, 1.55, 0.9 + (town.id === 11 ? -0.12 : 0), e, 0.055, 8);
          if (!lite) for (const q of [-0.6, 0.55]) { const o = P0.ring(0.055, 0.01, 5, 10); if (nx) o.rotateY(Math.PI / 2); o.translate(g.X(q, e + 0.075), 0.86, g.Z(q, e + 0.075)); K.put("kbIron", o); } g.solid(1.55, e - 0.1, e + 0.1, 1.0); put(t, 1.7);
          const u = -s * Math.min(4.2, lotHalf - 1.4); if (h(35) < 0.35 && Math.abs(u) > 3 && free(u, 1)) { g.T = u; g.box("kbWoodB", 0, 0.3, e - 0.12, 1.7, 0.5, 0.05); g.box("kbWoodB", 0, 0.3, e + 0.32, 1.7, 0.5, 0.05); for (const q of [-0.84, 0.84]) g.box("kbWood", q, 0.3, e + 0.1, 0.05, 0.56, 0.5); g.box("kbWoodB", 0, 0.08, e + 0.1, 1.66, 0.06, 0.4); g.box("kbWater", 0, 0.47, e + 0.1, 1.62, 0.02, 0.38); g.solid(0.88, e - 0.16, e + 0.36, 0.56); put(u, 1.1); }
          break;
        } else if (S.kerb === "tubs") for (const s of [-1, 1]) { const t = s * 3.1; if (!free(t, 0.5)) continue; const w = writer(K, l.door.x - x0 + nx * (e - 0.45), l.door.z - z0 + nz * (e - 0.45), nx, nz, 0, lite); w.T = t; AT.tub[1](w); put(t, 0.5); }
        else {
          let last = null; const pitch = S.kerb === "piles" || S.kerb === "cannon" ? 1.9 : 1.7, m = Math.floor((lotHalf - 0.6) / pitch);
          for (let i = -m; i <= m; i++) {
            const t = i * pitch; if (Math.abs(t) < 1.3 || !free(t, 0.2)) { last = null; continue; } g.T = t;
            if (S.kerb === "iron") { g.cyl("kbIron", 0, 0.4, e, 0.07, 0.8, 10, 0.085); g.cyl("kbIron", 0, 0.06, e, 0.12, 0.12, 10, 0.14); g.cyl("kbIron", 0, 0.72, e, 0.1, 0.05, 10); g.cyl("kbIron", 0, 0.88, e, 0.03, 0.1, 9, 0.09); g.solid(0.1, e - 0.1, e + 0.1, 0.9); }
            else if (S.kerb === "steel") { g.cyl("kbSteel", 0, 0.46, e, 0.075, 0.92, 12); g.hoop("kbIron", 0, 0.8, e, 0.078, 0.05, 12); g.solid(0.09, e - 0.09, e + 0.09, 0.92); }
            else if (S.kerb === "cannon") { g.cyl("kbIron", 0, 0.38, e, 0.1, 0.76, 11, 0.15); g.cyl("kbIron", 0, 0.8, e, 0.13, 0.09, 11); g.cyl("kbIron", 0, 0.88, e, 0.05, 0.08, 9, 0.11); g.solid(0.15, e - 0.15, e + 0.15, 0.9); }
            else { g.cyl(town.id === 5 ? "kbWhite" : "kbWoodB", 0, 0.45, e, 0.12, 0.9, 9, 0.13); g.hoop("kbRope", 0, 0.7, e, 0.135, 0.09, 9); g.solid(0.13, e - 0.13, e + 0.13, 0.9); }
            put(t, 0.35);
            // rope or chain from the one before it, sagging; a body stops at it as at the posts
            if (last != null && (S.kerb === "piles" || S.kerb === "cannon")) { const k = lite ? 3 : 5, d = last - t; for (let j = 0; j < k; j++) { const u = j / k, v = (j + 1) / k, q = (w) => 0.7 - 0.9 * w * (1 - w); g.rod(S.kerb === "piles" ? "kbRope" : "kbIron", d * u, q(u), e, d * v, q(v), e, S.kerb === "piles" ? 0.025 : 0.02, 5); } g.solid(-d / 2, e - 0.03, e + 0.03, 0.62, d / 2); }
            last = t;
          }
        }
      }
      // ---- beside it: a stub of fence from the wall to the edge of the lot, a step back from the front
      const hF = S.yard === "rails" || S.yard === "picket" ? 1.7 : 1.9, back = deep - 1.6; for (const s of [-1, 1]) { const a = half + 0.13, b = lotHalf; if (b - a < 0.32 || h(51 + s) < 0.3) continue; const P = (t) => [cx + tx * s * t + nx * back, cz + tz * s * t + nz * back], p = P(a), q = P(b); fence(K, S.yard, p[0], p[1], q[0], q[1], hF, lite, l.cx + s); }
      // ---- behind: three sides of fence as far as the ground is free, a gap a cart goes through
      if (h(61) < 0.75) {
        let yd = 0; for (const d of [5.4, 4.4, 3.4]) { let good = true; for (let t = -lotHalf + 0.4; good && t <= lotHalf - 0.3; t += 1.5) for (const n of [1.2, d / 2 + 0.6, d + 0.4]) { const x = l.cx + tx * t - nx * (lotDeep + n), z = l.cz + tz * t - nz * (lotDeep + n); if (!clear(x, z, 0.7) || !open(x, z, 1)) { good = false; break; } } if (good) { yd = d; break; } }
        if (yd) {
          const B = lotDeep + yd, L = lotHalf - 0.15, P = (t, n) => [cx + tx * t - nx * n, cz + tz * t - nz * n], F1 = (a, b) => fence(K, S.yard, a[0], a[1], b[0], b[1], hF, lite, l.cx * 1.3 + a[0]), s = h(63) < 0.5 ? 1 : -1;
          F1(P(-L * s, deep + 0.4), P(-L * s, B)); F1(P(-L * s, B), P(L * s, B)); F1(P(L * s, deep + 3), P(L * s, B));                                            // (the gap: at the wall's end of the one side)
          for (const [t, n] of [[-L * s, B], [L * s, B]]) out.push({ x: l.cx + tx * t - nx * n, z: l.cz + tz * t - nz * n, r: 1 }); out.push({ x: l.cx - nx * (lotDeep + yd / 2), z: l.cz - nz * (lotDeep + yd / 2), r: Math.max(yd / 2, L * 0.7) });
          // along its far fence, out of the way of the back wall
          const w = writer(K, cx - nx * (B - 0.2), cz - nz * (B - 0.2), nx, nz, 0, lite), things = ["crates", "barrel", town.id === 12 || town.id === 16 || town.id === 3 || town.id === 14 || town.id === 0 ? "bins" : "logs", "drum", town.id === 4 || town.id === 5 || town.id === 12 ? "pots4" : "sacks", "bins"]; let t = -L + 0.7;
          for (let k = 0; k < 4 && t < L - 2; k++) { const what = things[Math.floor(h(71 + k) * things.length)], hw = what === "bins" ? 0.8 : AT[what][0]; w.T = t + hw; if (what === "bins") { for (const q of [-0.4, 0.4]) { w.box("kbBin", q, 0.52, 0.42, 0.56, 0.9, 0.6); w.box("kbIron", q, 1.0, 0.44, 0.6, 0.06, 0.68); w.box("kbIron", q, 0.05, 0.2, 0.5, 0.1, 0.12); } w.solid(0.7, 0.1, 0.78, 1.02); } else AT[what][1](w); t += 2 * hw + 0.5 + h(81 + k) * 2.6; }
        }
      }
    }
    return out;
  };
})(window.CBZ);
