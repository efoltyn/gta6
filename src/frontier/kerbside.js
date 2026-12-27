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
  /* kerb: what the kerb has; share: how many shops have it; paint: its rail or post; at: what stands by the wall;
     yard: what the fences are; back: what lies in the yards besides crates, barrels and drums */
  const SET = {
    0: { kerb: "iron", share: 0.8, at: ["tub", "ironbench", "tub"], yard: "brick", back: ["bins", "sacks"] },
    1: { kerb: "hitch", share: 0.6, at: ["barrel", "pots", "bench", "sacks"], yard: "adobe", back: ["logs", "sacks"] },
    2: { at: ["logs", "logbench", "logs", "barrel"], yard: "rails", back: ["logs", "sacks"] },
    3: { kerb: "tubs", share: 0.4, at: ["ironbench", "crates", "tub"], yard: "boards", back: ["bins", "sacks"] },
    4: { kerb: "piles", share: 0.7, at: ["pots4", "crates", "rope", "bench"], yard: "picket", back: ["logs", "pots4"] },
    5: { kerb: "piles", paint: "kbWhite", share: 0.6, at: ["pots", "bench", "crates", "tub"], yard: "picket", back: ["logs", "pots4"] },
    6: { at: ["logs", "ironbench", "barrel"], yard: "stone", back: ["logs", "sacks"] },
    7: { kerb: "hitch", share: 0.5, at: ["pots", "banco", "pots", "sacks"], yard: "adobe", back: ["logs", "sacks"] },
    8: { kerb: "hitch", share: 0.85, at: ["barrel", "bench", "sacks", "wheel"], yard: "boards", back: ["logs", "sacks"] },
    9: { kerb: "hitch", share: 0.4, at: ["barrel", "crates", "bench", "logs"], yard: "tin", back: ["logs", "sacks"] },
    10: { kerb: "hitch", share: 0.7, at: ["bench", "barrel", "tub", "wheel"], yard: "boards", back: ["logs", "sacks"] },
    11: { kerb: "hitch", sag: 0.12, share: 0.5, at: ["barrel", "wheel", "crates"], yard: "tin", back: ["logs", "sacks"] },
    12: { kerb: "cannon", share: 0.7, at: ["crates", "drum", "rope", "pots4"], yard: "mesh", back: ["bins", "pots4"] },
    13: { kerb: "hitch", paint: "kbWhite", share: 0.8, at: ["bench", "churns", "crates", "tub"], yard: "picket", back: ["logs", "sacks"] },
    14: { kerb: "iron", share: 0.7, at: ["ironbench", "tub", "crates"], yard: "brick", back: ["bins", "sacks"] },
    15: { at: ["logs", "logbench", "tub", "skis"], yard: "rails", back: ["logs", "sacks"] },
    16: { kerb: "steel", share: 0.6, at: ["planter", "planter", "slab"], yard: "block", back: ["bins", "sacks"] },
  };
  /* Each thing by the wall: half its length along the wall, and how it is made.
     g.box(key, t, y, n, along, high, out): t along the wall, n out from it. */
  const AT = {
    barrel: [0.36, (g) => { g.barrel(0, 0.38); }],
    drum: [0.36, (g) => { g.model("drum", { hex: 0x6a4a35, rust: 0.9, n: 1 + Math.floor(H(g.X(0, 0), g.Z(0, 0), 23) * 3) }, 0, 0, 0.4, 0.7); g.solid(0.3, 0.1, 0.7, 0.9); }],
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
    bins: [0.8, (g) => { for (const q of [-0.4, 0.4]) { g.box("kbBin", q, 0.52, 0.42, 0.56, 0.9, 0.6); g.box("kbIron", q, 1.0, 0.44, 0.6, 0.06, 0.68); g.box("kbIron", q, 0.05, 0.2, 0.5, 0.1, 0.12); } g.solid(0.7, 0.1, 0.78, 1.02); }],
    skis: [0.7, (g) => { for (const y of [0.35, 1.0]) g.box("kbWood", 0, y, 0.24, 1.3, 0.06, 0.06); for (const s of [-0.62, 0.62]) g.box("kbWoodB", s, 0.55, 0.24, 0.08, 1.1, 0.08); for (let i = 0; i < 6; i++) g.box(["kbSkiA", "kbSkiB", "kbSkiC"][i % 3], -0.48 + i * 0.19, 0.88, 0.31, 0.075, 1.7, 0.02); g.solid(0.68, 0.14, 0.4, 1.1); }],
  };
  F.kerbPaints = (L) => { const p = {}, c = { Wood: 0x6f5a42, WoodB: 0x54442f, Board: 0x7a6c58, BoardB: 0x685a48, BoardC: 0x857660, White: 0xc4c2b6, Iron: 0x1d1f21, Steel: 0x8b9194, Brick: 0x6b3a2c, BrickB: 0x57483e, Adobe: 0xa27a54, AdobeB: 0xb08a62, Stone: 0x76736b, StoneB: 0x625f59, Conc: 0xa29f96, Block: 0x99948a, Soil: 0x2b2118, Rope: 0xa08a5e, Leaf: 0x3f5a2c, LeafB: 0x567038, FlowA: 0xa8382e, FlowB: 0xd2b04a, FlowC: 0xb9869a, Terra: 0xa0583a, TerraB: 0x84452e, Bark: 0x5a4433, BarkB: 0x6d5743, Cut: 0xb09266, Zinc: 0x9aa0a2, TinA: 0x7d7a74, TinB: 0x7a5038, TinC: 0x5f6a68, Jute: 0x9a8560, Green: 0x2c4436, Water: 0x2c3a3c, SkiA: 0x9a2f2a, SkiB: 0x2f4f7a, SkiC: 0xc49a34, Net: 0x6f7378, Bin: 0x3a4640 };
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
      // a ring standing against the face, as a tether hangs
      eye(k, t, y, n, R, r, seg) { const q = P.ring(R, r, 5, seg); if (nx) q.rotateY(Math.PI / 2); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      rod(k, t0, y0b, n0, t1, y1, n1, r, seg) { K.rod(k, g.X(t0, n0), y0 + y0b, g.Z(t0, n0), g.X(t1, n1), y0 + y1, g.Z(t1, n1), r, seg || 6); },
      solid(ht, n0, n1, h, t) { t = t || 0; const a = g.X(t - ht, n0), b = g.X(t + ht, n1), c = g.Z(t - ht, n0), d = g.Z(t + ht, n1); K.solid(Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d), y0, y0 + h); },
      // a finished thing of world/propkit.js, in its own colours (street.js has the paint it goes under)
      model(name, o, t, y, n, turn) { const m = C.propModel(name, o); if (!m) return; const q = m.clone(); q.userData.tint = q.attributes.color.array; q.rotateY(Math.atan2(nx, nz) + (turn || 0)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("vc", q); },
      barrel(t, n) { g.model("barrel", { n: 1 + Math.floor(H(g.X(t, n), g.Z(t, n), 21) * 3) }, t, 0, n, t); g.solid(0.3, n - 0.3, n + 0.3, 0.9, t); },
      crate(t, y, n, s) { g.model("crate", { w: s, h: s, d: s, n: 1 + Math.round(s * 10) }, t, y, n, (H(t, y, s) - 0.5) * 0.12); },
      // (filled, so it bulges; flat where it lies; its ears tied at one end)
      sack(t, y, n, a) { const q = P.ball(0.2, lite ? 7 : 10, lite ? 5 : 7), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v, k) => Math.sign(v) * Math.pow(Math.abs(v) / 0.2, 0.6) * k; p.setXYZ(i, f(p.getX(i), 0.29), f(p.getY(i), 0.125), f(p.getZ(i), 0.19)); } q.computeVertexNormals(); q.rotateY(a + (nx ? Math.PI / 2 : 0)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("kbJute", q); g.cyl("kbRope", t + 0.3, y + 0.02, n, 0.035, 0.1, 6, 0.06, true); },
      pot(t, n, r, h, k) { g.cyl(k ? "kbTerraB" : "kbTerra", t, h / 2, n, r, h, 11, r * 0.66); g.cyl("kbTerra", t, h - 0.03, n, r * 1.1, 0.06, 11); g.green(t, h, n, r * 1.05, k); },
      green(t, y, n, r, fl) { const m = lite ? 2 : 4; for (let i = 0; i < m; i++) { const a = i / m * TAU + t * 3, q = P.ball(r * (0.56 + 0.12 * (i % 3)), 5, 4); q.scale(1, 0.86, 1); q.translate(g.X(t + Math.cos(a) * r * 0.45, n + Math.sin(a) * r * 0.45), y0 + y + r * (0.35 + 0.22 * (i % 2)), g.Z(t + Math.cos(a) * r * 0.45, n + Math.sin(a) * r * 0.45)); K.put(i % 2 ? "kbLeaf" : "kbLeafB", q); if (fl && !lite) for (let j = 0; j < 1 + i % 2; j++) g.box(["kbFlowA", "kbFlowB", "kbFlowC"][(i + (Math.abs(t * 10) | 0)) % 3], t + Math.cos(a + j) * r * 0.75, y + r * (0.75 + 0.2 * j), n + Math.sin(a + j) * r * 0.7, 0.06, 0.05, 0.06); } },
      creel(t, y, n) { g.box("kbWood", t, y + 0.03, n, 0.72, 0.05, 0.46); for (const s of [-0.34, 0, 0.34]) { g.box("kbWood", t + s, y + 0.2, n - 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.2, n + 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.355, n, 0.035, 0.03, 0.45); } for (const [a, b] of [[0.1, -0.225], [0.1, 0.225], [0.22, -0.225], [0.22, 0.225], [0.33, -0.225], [0.33, 0.225], [0.375, -0.1], [0.375, 0.1]]) g.box("kbNet", t, y + a, n + b, 0.72, 0.022, 0.022); g.cyl(t > 0 ? "kbFlowA" : "kbFlowB", t, y + 0.2, n, 0.07, 0.22, 8, 0.07, true); },
      wheel(t, y, n, R) { g.eye("kbWood", t, y, n, R, 0.035, lite ? 12 : 20); g.cyl("kbWoodB", t, y, n, 0.085, 0.16, 9, 0.085, false, true); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; g.rod("kbWood", t - Math.cos(a) * R, y - Math.sin(a) * R, n, t + Math.cos(a) * R, y + Math.sin(a) * R, n, 0.022, 5); } },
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
  // by the wall, either side of the way in: one thing, and sometimes another beside it
  function byWall(q) {
    const { l, f, h, S, half } = q, kind = l.pick ? l.pick.shopKind : null, wall = writer(q.K, q.cx + q.nx * q.deep, q.cz + q.nz * q.deep, q.nx, q.nz, f.walk ? 0.1 : 0, q.lite);
    const list = kind === "bank" || kind === "security" || kind === "jewelry" ? S.at.filter((w) => /bench|tub|banco|planter|slab|logs/.test(w)) : S.at;
    for (const s of [-1, 1]) {
      if (!list.length || h(3 + s) >= (l.pick ? 0.9 : 0.4)) continue;
      const what = list[Math.floor(h(9 + s) * list.length)], [hw, make] = AT[what], lo = 1.95 + hw, hi = half - 0.45 - hw; if (hi < lo) continue;
      const t = lo + (hi - lo) * h(15 + s); wall.T = s * t; make(wall);
      if (!l.pick || what === "logs" || hi - t <= hw + 1 || h(21 + s) >= 0.65) continue;
      const rest = list.filter((w) => w !== what), [hw2, make2] = AT[rest[Math.floor(h(27 + s) * rest.length)] || what], t2 = t + hw + 0.25 + hw2;
      if (t2 < half - 0.4 - hw2) { wall.T = s * t2; make2(wall); }
    }
  }

  // one post at the kerb, `e` out from the door
  const POST = {
    iron(g, e) { g.cyl("kbIron", 0, 0.4, e, 0.07, 0.8, 10, 0.085); g.cyl("kbIron", 0, 0.06, e, 0.12, 0.12, 10, 0.14); g.cyl("kbIron", 0, 0.72, e, 0.1, 0.05, 10); g.cyl("kbIron", 0, 0.88, e, 0.03, 0.1, 9, 0.09); g.solid(0.1, e - 0.1, e + 0.1, 0.9); },
    steel(g, e) { g.cyl("kbSteel", 0, 0.46, e, 0.075, 0.92, 12); g.hoop("kbIron", 0, 0.8, e, 0.078, 0.05, 12); g.solid(0.09, e - 0.09, e + 0.09, 0.92); },
    cannon(g, e) { g.cyl("kbIron", 0, 0.38, e, 0.1, 0.76, 11, 0.15); g.cyl("kbIron", 0, 0.8, e, 0.13, 0.09, 11); g.cyl("kbIron", 0, 0.88, e, 0.05, 0.08, 9, 0.11); g.solid(0.15, e - 0.15, e + 0.15, 0.9); },
    piles(g, e, paint) { g.cyl(paint || "kbWoodB", 0, 0.45, e, 0.12, 0.9, 9, 0.13); g.hoop("kbRope", 0, 0.7, e, 0.135, 0.09, 9); g.solid(0.13, e - 0.13, e + 0.13, 0.9); },
  };
  // rope or chain from a post to the one `d` along, sagging; a body stops at it as at the posts
  const SLUNG = { piles: ["kbRope", 0.025], cannon: ["kbIron", 0.02] };
  function sling(g, e, d, key, r, lite) {
    const n = lite ? 3 : 5, y = (w) => 0.7 - 0.9 * w * (1 - w);
    for (let j = 0; j < n; j++) g.rod(key, d * j / n, y(j / n), e, d * (j + 1) / n, y((j + 1) / n), e, r, 5);
    g.solid(-d / 2, e - 0.03, e + 0.03, 0.62, d / 2);
  }
  function hitchRail(g, e, S, lite) {
    const P = S.paint || "kbWood";
    for (const q of [-1.3, 1.3]) { g.box(P, q, 0.52, e, 0.13, 1.04, 0.13); if (!lite) g.box(P, q, 1.06, e, 0.17, 0.05, 0.17); }
    g.rod(P, -1.55, 0.9, e, 1.55, 0.9 - (S.sag || 0), e, 0.055, 8);
    if (!lite) for (const q of [-0.6, 0.55]) g.eye("kbIron", q, 0.86, e + 0.075, 0.055, 0.01, 10);
    g.solid(1.55, e - 0.1, e + 0.1, 1.0);
  }
  function trough(g, e) {
    for (const n of [e - 0.12, e + 0.32]) g.box("kbWoodB", 0, 0.3, n, 1.7, 0.5, 0.05);
    for (const q of [-0.84, 0.84]) g.box("kbWood", q, 0.3, e + 0.1, 0.05, 0.56, 0.5);
    g.box("kbWoodB", 0, 0.08, e + 0.1, 1.66, 0.06, 0.4); g.box("kbWater", 0, 0.47, e + 0.1, 1.62, 0.02, 0.38); g.solid(0.88, e - 0.16, e + 0.36, 0.56);
  }
  // at the kerb: its own strip, a hand's breadth in from the edge of the street
  function atKerb(q) {
    const { l, h, S, lane, nx, nz, tx, tz, lite, out } = q; if (!S.kerb || !lane || l.laneGap <= 1.9 || h(31) >= S.share) return;
    const e = l.laneGap - 0.42, g = writer(q.K, l.door.x - q.x0, l.door.z - q.z0, nx, nz, 0, lite), X = (t) => l.door.x + tx * t + nx * e, Z = (t) => l.door.z + tz * t + nz * e;
    const free = (t, r) => q.clear(X(t), Z(t), r * 0.5, lane) && q.open(X(t), Z(t), 0.7) && out.every((o) => Math.hypot(o.x - X(t), o.z - Z(t)) > o.r + r), put = (t, r) => out.push({ x: X(t), z: Z(t), r });
    if (S.kerb === "hitch") {
      for (const s of h(33) < 0.5 ? [-1, 1] : [1, -1]) {
        const t = s * Math.min(3.9, q.lotHalf - 1.7); if (Math.abs(t) < 3.1 || !free(t - 1.4, 0.4) || !free(t + 1.4, 0.4) || !free(t, 0.4)) continue;
        g.T = t; hitchRail(g, e, S, lite); put(t, 1.7);
        const u = -s * Math.min(4.2, q.lotHalf - 1.4); if (h(35) < 0.35 && Math.abs(u) > 3 && free(u, 1)) { g.T = u; trough(g, e); put(u, 1.1); }
        break;
      }
    } else if (S.kerb === "tubs") {
      const w = writer(q.K, l.door.x - q.x0 + nx * (e - 0.45), l.door.z - q.z0 + nz * (e - 0.45), nx, nz, 0, lite);
      for (const t of [-3.1, 3.1]) if (free(t, 0.5)) { w.T = t; AT.tub[1](w); put(t, 0.5); }
    } else {
      const line = SLUNG[S.kerb], pitch = line ? 1.9 : 1.7, m = Math.floor((q.lotHalf - 0.6) / pitch); let last = null;
      for (let i = -m; i <= m; i++) {
        const t = i * pitch; if (Math.abs(t) < 1.3 || !free(t, 0.2)) { last = null; continue; }
        g.T = t; POST[S.kerb](g, e, S.paint); put(t, 0.35);
        if (line && last != null) sling(g, e, last - t, line[0], line[1], lite);
        last = t;
      }
    }
  }

  // beside it: a stub of fence from the wall to the edge of the lot, a step back from the front
  function sideStubs(q) {
    const a = q.half + 0.13, b = q.lotHalf, back = q.deep - 1.6; if (b - a < 0.32) return;
    for (const s of [-1, 1]) if (q.h(51 + s) >= 0.3) { const p = q.at(s * a, -back), r = q.at(s * b, -back); fence(q.K, q.S.yard, p[0], p[1], r[0], r[1], q.high, q.lite, q.l.cx + s); }
  }

  // behind: three sides of fence as far as the ground is free, a gap a cart goes through, and what has been put out there
  function yard(q) {
    const { l, h, S, nx, nz, tx, tz, lotHalf, lotDeep, deep, out } = q; if (h(61) >= 0.75) return;
    const free = (d) => { for (let t = -lotHalf + 0.4; t <= lotHalf - 0.3; t += 1.5) for (const n of [1.2, d / 2 + 0.6, d + 0.4]) { const x = l.cx + tx * t - nx * (lotDeep + n), z = l.cz + tz * t - nz * (lotDeep + n); if (!q.clear(x, z, 0.7) || !q.open(x, z, 1)) return false; } return true; };
    const yd = [5.4, 4.4, 3.4].find(free); if (!yd) return;
    const B = lotDeep + yd, L = lotHalf - 0.15, s = h(63) < 0.5 ? 1 : -1, run = (a, b) => fence(q.K, S.yard, a[0], a[1], b[0], b[1], q.high, q.lite, l.cx * 1.3 + a[0]), keep = (t, n, r) => out.push({ x: l.cx + tx * t - nx * n, z: l.cz + tz * t - nz * n, r });
    run(q.at(-L * s, deep + 0.4), q.at(-L * s, B)); run(q.at(-L * s, B), q.at(L * s, B)); run(q.at(L * s, deep + 3), q.at(L * s, B));      // (the gap: at the wall's end of the one side)
    keep(-L * s, B, 1); keep(L * s, B, 1); keep(0, lotDeep + yd / 2, Math.max(yd / 2, L * 0.7));
    // along its far fence, out of the way of the back wall
    const w = writer(q.K, q.cx - nx * (B - 0.2), q.cz - nz * (B - 0.2), nx, nz, 0, q.lite), things = ["crates", "barrel", S.back[0], "drum", S.back[1], "bins"];
    for (let k = 0, t = -L + 0.7; k < 4 && t < L - 2; k++) { const [hw, make] = AT[things[Math.floor(h(71 + k) * things.length)]]; w.T = t + hw; make(w); t += 2 * hw + 0.5 + h(81 + k) * 2.6; }
  }

  F.kerbside = function* (K, A, town, lay, clear, tired) {
    const S = SET[town.id], out = []; if (!S) return out;
    const W = F.walks && F.walks(town.id), ways = (W ? W.edges : []).map(([a, b]) => { const p = W.nodes[a], q = W.nodes[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0], p[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l, l]; }), cars = (F.parked || []).filter((c) => c.A === A);
    // off every path, and every parked car
    const open = (x, z, r) => ways.every((e) => { const t = Math.max(0, Math.min(e[4], (x - e[0]) * e[2] + (z - e[1]) * e[3])); return Math.hypot(x - e[0] - e[2] * t, z - e[1] - e[3] * t) > r; }) && !cars.some((c) => Math.hypot(c.x - x, c.z - z) < r + 2.9);
    const high = S.yard === "rails" || S.yard === "picket" ? 1.7 : 1.9, lite = C.deviceClass === "phone";
    for (const l of lay.lots.concat(lay.dead)) {
      const f = l.front; if (!f) continue;
      if (tired()) { yield; tired(true); }
      // one lot in its own terms: `at` is t along its front and n behind its middle, in the kit's frame
      const nx = l.door.nx, nz = l.door.nz, tx = -nz, tz = nx, cx = l.cx - town.x, cz = l.cz - town.z;
      const q = { K, S, l, f, out, clear, open, lite, high, nx, nz, tx, tz, cx, cz, x0: town.x, z0: town.z, lane: lay.lanes.find((s) => s.name === l.street),
        half: (nx ? f.d : f.w) / 2, deep: (nx ? f.w : f.d) / 2, lotHalf: (nx ? l.d : l.w) / 2, lotDeep: (nx ? l.w : l.d) / 2,
        h: (k) => H(l.cx + k * 0.77, l.cz - k * 1.9, 0x6b), at: (t, n) => [cx + tx * t - nx * n, cz + tz * t - nz * n] };
      byWall(q); atKerb(q); sideStubs(q); yard(q);
    }
    return out;
  };
})(window.CBZ);
