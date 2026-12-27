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
   the ground there is free: its fence closes against the house, and the one gap
   in it is a gateway between two posts. Nothing stands within a metre of the way in, on the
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
  // triangles by the dozen, [x, y, z] and the way each corner is lit, as one piece
  function soup(K, key, P, N) { if (!P.length) return; const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); K.put(key, q); }
  /* What is thin and stands in a row (pickets, boards, wires, the odd brick of a wall) is only its two faces: quad(key, corners, the
     way it looks) gathers them, lay() puts them down, one piece a colour. */
  function sheets(K) {
    const B = {}, quad = (k, q, n) => { const b = B[k] || (B[k] = [[], []]), [a, c, d] = q, u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], up = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] > 0; if (!up) q = q.slice().reverse(); for (let i = 1; i + 1 < q.length; i++) for (const e of [q[0], q[i], q[i + 1]]) { b[0].push(e[0], e[1], e[2]); b[1].push(n[0], n[1], n[2]); } };
    return { quad, lay() { for (const k in B) soup(K, k, B[k][0], B[k][1]); } };
  }
  /* A soft-edged length of mud or stone: prof(u) is its section [[across, up] ...] from one foot over the top to the other, at each
     of `us` along it; at(u, across) -> [x, z]; flip where (along, up, across) is left-handed. */
  function loft(K, key, at, us, prof, y0, flip) {
    const P = [], I = [], R = us.map(prof), M = R[0].length, v = (i, j) => { const q = at(us[i], R[i][j][0]); P.push(q[0], y0 + R[i][j][1], q[1]); return P.length / 3 - 1; }, tri = (a, b, c) => { if (flip) I.push(a, c, b); else I.push(a, b, c); };
    for (let i = 0; i < us.length; i++) for (let j = 0; j < M; j++) v(i, j);
    for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < M; j++) { const a = i * M + j; tri(a, a + 1, a + M + 1); tri(a, a + M + 1, a + M); }
    for (const i of [0, us.length - 1]) { const b = P.length / 3; for (let j = 0; j < M; j++) v(i, j); for (let j = 1; j + 1 < M; j++) if (i) tri(b, b + j, b + j + 1); else tri(b, b + j + 1, b + j); }
    const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); K.put(key, q);
  }
  /* Each thing by the wall: half its length along the wall, and how it is made.
     g.box(key, t, y, n, along, high, out): t along the wall, n out from it. */
  const AT = {
    barrel: [0.36, (g) => { g.barrel(0, 0.38); }],
    drum: [0.36, (g) => { g.model("drum", { plain: true, hex: 0x6a4a35, rust: 0.9, n: 1 + Math.floor(H(g.X(0, 0), g.Z(0, 0), 23) * 3) }, 0, 0, 0.4, 0.7); g.solid(0.3, 0.1, 0.7, 0.9); }],
    crates: [0.75, (g) => { for (const [t, y, s] of [[-0.38, 0, 0.62], [0.36, 0, 0.5], [-0.32, 0.62, 0.42]]) g.crate(t, y, 0.38, s); g.solid(0.72, 0.08, 0.7, 0.75); }],
    sacks: [0.6, (g) => { for (const [t, y, a] of [[-0.3, 0.12, 0], [0.32, 0.12, 0.2], [0, 0.35, -0.12]]) g.sack(t, y, 0.4, a); g.solid(0.6, 0.1, 0.7, 0.45); }],
    pots: [0.75, (g) => { g.pot(-0.42, 0.38, 0.24, 0.42, 0); g.pot(0.14, 0.42, 0.18, 0.3, 1); g.pot(0.54, 0.34, 0.14, 0.24, 0); g.solid(0.7, 0.12, 0.66, 0.45); }],
    tub: [0.42, (g) => { g.cyl("kbWood", 0, 0.21, 0.42, 0.33, 0.42, 12, 0.28); for (const y of [0.1, 0.33]) g.hoop("kbIron", 0, y, 0.42, 0.31 + y * 0.08, 0.025, 12); g.cyl("kbSoil", 0, 0.41, 0.42, 0.3, 0.03, 10); g.green(0, 0.42, 0.42, 0.26, 1 + 2 * Math.round(g.rnd(1))); for (const [t, n] of g.lite ? [[0.12, 0.54]] : [[-0.17, 0.52], [0.18, 0.5], [0.02, 0.28]]) g.green(t, 0.42, n, 0.16, t > 0.1 ? 2 : 0); g.solid(0.33, 0.1, 0.74, 0.5); }],
    planter: [1.05, (g) => { g.box("kbIron", 0, 0.04, 0.42, 1.96, 0.08, 0.46); g.box("kbConc", 0, 0.27, 0.42, 2.1, 0.38, 0.6); g.box("kbConc", 0, 0.47, 0.42, 2.14, 0.06, 0.66); g.box("kbSoil", 0, 0.501, 0.42, 1.94, 0.02, 0.46);
      const a = Math.floor(g.rnd(2) * 4); for (let i = 0; i < 4; i++) g.green(-0.75 + i * 0.5, 0.5, 0.42 + (i % 2 ? 0.07 : -0.05), 0.22 + 0.05 * g.rnd(3 + i), [1, 2, 3, 0][(i + a) % 4]); g.solid(1.05, 0.12, 0.72, 0.5); }],
    slab: [0.95, (g) => { for (const t of [-0.7, 0.7]) g.box("kbConc", t, 0.2, 0.4, 0.22, 0.4, 0.42); for (let i = 0; i < 5; i++) g.box(i % 2 ? "kbBoardC" : "kbWood", 0, 0.425, 0.22 + i * 0.09, 1.9, 0.05, 0.075); g.solid(0.95, 0.17, 0.63, 0.46); }],
    // a bench of mud against the wall, with a low back, a blanket thrown over it and a pot at its end
    banco: [1.0, (g) => { const w = (k) => 0.025 * g.rnd(40 + k); loft(g.K, "kbAdobe", (u, o) => [g.X(u, o), g.Z(u, o)], [-1, -0.94, -0.5, 0, 0.5, 0.94, 1], (u) => { const e = Math.abs(u) > 0.97 ? 0.05 : 0, d = w(u * 3 | 0); return [[-0.05, 0], [-0.05, 0.8 - e + d], [0.06, 0.84 - e + d], [0.13, 0.78 - e + d], [0.17, 0.47 - e], [0.4 - e, 0.445 - e], [0.48 - e, 0.38 - e], [0.52 - e, 0]]; }, g.y0, true);
      const b = g.rnd(5) < 0.5 ? -0.35 : 0.1, C5 = ["kbFlowA", "kbWhite", "kbSkiB", "kbFlowB", "kbSkiB", "kbWhite", "kbFlowA"]; C5.forEach((c, i) => { const t = b - 0.27 + i * 0.09; g.box(c, t, 0.468, 0.33, 0.09, 0.012, 0.32); g.box(c, t, 0.335, 0.51, 0.09, 0.27, 0.014); });
      g.pot(b < 0 ? 0.74 : -0.72, 0.3, 0.12, 0.2, 1, 0.46); g.solid(1.0, 0, 0.5, 0.45); }],
    bench: [0.85, (g) => { for (const n of [0.24, 0.42]) g.box("kbWood", 0, 0.44, n, 1.7, 0.045, 0.16); for (const y of [0.64, 0.84]) g.box("kbWood", 0, y, 0.13, 1.7, 0.13, 0.04); for (const s of [-0.72, 0.72]) { g.box("kbWoodB", s, 0.21, 0.46, 0.07, 0.42, 0.07); g.box("kbWoodB", s, 0.46, 0.13, 0.07, 0.92, 0.07); g.box("kbWoodB", s, 0.39, 0.3, 0.06, 0.06, 0.36); } g.solid(0.85, 0.08, 0.52, 0.48); }],
    logbench: [0.9, (g) => { g.cyl("kbBark", 0, 0.4, 0.42, 0.2, 1.8, 9, 0.2, true); g.box("kbCut", 0, 0.5, 0.42, 1.76, 0.03, 0.32); for (const s of [-0.6, 0.6]) g.cyl("kbBark", s, 0.13, 0.42, 0.17, 0.26, 8); g.solid(0.9, 0.2, 0.64, 0.52); }],
    ironbench: [0.85, (g) => { for (const n of [0.24, 0.37, 0.5]) g.box("kbGreen", 0, 0.44, n, 1.6, 0.035, 0.1); for (const y of [0.62, 0.76, 0.9]) g.box("kbGreen", 0, y, 0.15, 1.6, 0.09, 0.03); for (const s of [-0.74, 0.74]) { g.box("kbIron", s, 0.22, 0.52, 0.05, 0.44, 0.05); g.box("kbIron", s, 0.46, 0.15, 0.05, 0.92, 0.05); g.box("kbIron", s, 0.4, 0.34, 0.05, 0.05, 0.4); g.box("kbIron", s, 0.62, 0.36, 0.05, 0.04, 0.42); } g.solid(0.85, 0.1, 0.58, 0.48); }],
    logs: [0.95, (g) => { g.box("kbBarkB", 0, 0.4, 0.3, 1.66, 0.74, 0.34); for (let j = 0; j < 5; j++) for (let i = 0; i < 9 - (j > 3 ? 3 : 0); i++) { const r = 0.092 + 0.02 * ((i * 7 + j * 3) % 3) / 2, t = -0.8 + i * 0.2 + (j % 2) * 0.1; if (j > 2 && (j > 3 || i > 5) || !g.lite && (!i || i === 8)) g.cyl((i + j) % 3 ? "kbBark" : "kbBarkB", t, 0.1 + j * 0.175, 0.32, r, 0.42, 6, r, false, true, true); g.end((i + j) % 4 ? "kbCut" : "kbRope", t, 0.1 + j * 0.175, 0.525, r, g.lite ? 5 : 6); } g.solid(0.95, 0.08, 0.58, 0.95); }],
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
      T: 0, K, y0, lite, rnd: (k) => H(g.X(0, 0) + k * 0.37, g.Z(0, 0) - k * 0.71, 0x73), X: (t, n) => X(g.T + t, n), Z: (t, n) => Z(g.T + t, n),
      box(k, t, y, n, along, h, out) { K.box(k, g.X(t, n), y0 + y, g.Z(t, n), nx ? out : along, h, nx ? along : out); },
      // round: upright, or lying along the wall (lie) or out of it (outw)
      cyl(k, t, y, n, r, h, seg, r2, lie, outw, open) { const a = lie ? tx : nx, b = lie ? tz : nz; K.cyl(k, g.X(t, n), y0 + y, g.Z(t, n), r, r2 == null ? r : r2, h, lite ? Math.min(seg, r < 0.12 ? 5 : 7) : seg, (lie || outw) && Math.abs(b) > 0.5 ? Math.PI / 2 : 0, (lie || outw) && Math.abs(a) > 0.5 ? Math.PI / 2 : 0, open); },
      // a hoop round something: only its outside
      hoop(k, t, y, n, r, h, seg, r2) { g.cyl(k, t, y, n, r, h, seg, r2, false, false, true); },
      // the sawn end of a log, facing the street
      end(k, t, y, n, r, seg) { const q = new THREE.CircleGeometry(r, seg); q.rotateY(Math.atan2(nx, nz)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      ring(k, t, y, n, R, r) { const q = P.ring(R, r, 5, lite ? 9 : 14); q.rotateX(Math.PI / 2); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      // a ring standing against the face, as a tether hangs
      eye(k, t, y, n, R, r, seg) { const q = P.ring(R, r, 5, seg); if (nx) q.rotateY(Math.PI / 2); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put(k, q); },
      rod(k, t0, y0b, n0, t1, y1, n1, r, seg) { K.rod(k, g.X(t0, n0), y0 + y0b, g.Z(t0, n0), g.X(t1, n1), y0 + y1, g.Z(t1, n1), r, lite ? 4 : seg || 6); },
      solid(ht, n0, n1, h, t) { t = t || 0; const a = g.X(t - ht, n0), b = g.X(t + ht, n1), c = g.Z(t - ht, n0), d = g.Z(t + ht, n1); K.solid(Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d), y0, y0 + h); },
      // a finished thing of world/propkit.js, in its own colours (street.js has the paint it goes under)
      model(name, o, t, y, n, turn) { const m = C.propModel(name, o); if (!m) return; const q = m.clone(); q.userData.tint = q.attributes.color.array; q.rotateY(Math.atan2(nx, nz) + (turn || 0)); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("vc", q); },
      barrel(t, n) { g.model("barrel", { plain: true, n: 1 + Math.floor(H(g.X(t, n), g.Z(t, n), 21) * 3) }, t, 0, n, t); g.solid(0.3, n - 0.3, n + 0.3, 0.9, t); },
      crate(t, y, n, s) { g.model("crate", { plain: true, w: s, h: s, d: s, n: 1 + Math.round(s * 10) }, t, y, n, (H(t, y, s) - 0.5) * 0.12); },
      // (filled, so it bulges; flat where it lies; a gathered neck tied at one end)
      sack(t, y, n, a) {
        const q = P.ball(0.2, lite ? 7 : 8, lite ? 4 : 6), p = q.attributes.position, f = (v, k) => Math.sign(v) * Math.pow(Math.abs(v) / 0.2, 0.8) * k, along = a + (nx ? Math.PI / 2 : 0), c = Math.cos(a), si = Math.sin(a) * (nx ? -1 : 1);
        for (let i = 0; i < p.count; i++) { const x = f(p.getX(i), 0.31), yy = f(p.getY(i), 0.14), z = f(p.getZ(i), 0.2); p.setXYZ(i, x, yy < -0.1 ? -0.115 : yy - 0.03 * (x / 0.31) * (x / 0.31), z * (1 - 0.15 * Math.abs(x / 0.31))); }
        q.computeVertexNormals(); q.rotateY(along); q.translate(g.X(t, n), y0 + y, g.Z(t, n)); K.put("kbJute", q);
        const e = t + 0.31 * c, m = n - 0.31 * si; g.cyl("kbJute", e, y - 0.01, m, 0.075, 0.12, 6, 0.035, true, false, true); if (!lite) g.cyl("kbRope", e - 0.02, y - 0.01, m, 0.05, 0.03, 6, 0.05, true, false, true);
      },
      pot(t, n, r, h, k, y) { y = y || 0; g.cyl(k ? "kbTerraB" : "kbTerra", t, y + h / 2, n, r, h, 11, r * 0.66); g.cyl("kbTerra", t, y + h - 0.03, n, r * 1.1, 0.06, 11); g.cyl("kbSoil", t, y + h, n, r * 0.95, 0.012, 9); g.green(t, y + h, n, r * 0.95); },
      /* A PLANT, r across from its middle: 0 a leafy bush, 1 blades standing up, 2 one that hangs over the rim, 3 flowers on stalks. Leaves
         are flat and lit as the clump they make up is; only blades that stand up are seen from below too. */
      green(t, y, n, r, kind) {
        const x = g.X(t, n), z = g.Z(t, n), h = y0 + y, R = (k) => H(x * 3.1 + k * 0.73, z * 2.3 - k * 0.41, 0x91 + k), B = { kbLeaf: [[], []], kbLeafB: [[], []] }, F2 = [[], []], turn = R(1) * TAU, few = lite ? 0.55 : 1; if (kind == null) kind = Math.floor(R(0) * 4);
        const leaf = (key, a, e, from, up, L, w, bend) => {
          const c = Math.cos(a), d = Math.sin(a), ce = Math.cos(e), x0 = x + c * from, z0 = z + d * from, yy = h + up, m = (lite ? 0.1 : 0.5) * L, q = [[x0, yy, z0], [x0 + c * ce * m - d * w, yy + Math.sin(e) * m, z0 + d * ce * m + c * w], [x0 + c * ce * m + d * w, yy + Math.sin(e) * m, z0 + d * ce * m - c * w], [x0 + c * (ce * m + Math.cos(e - bend) * m), yy + Math.sin(e) * m + Math.sin(e - bend) * m, z0 + d * (ce * m + Math.cos(e - bend) * m)]];
          for (const [i, j, k] of (lite ? [[1, 3, 2], [1, 2, 3]] : [[0, 1, 3], [0, 3, 2], [0, 3, 1], [0, 2, 3]]).slice(0, kind === 1 ? 4 : lite ? 1 : 2)) for (const v of [i, j, k]) { B[key][0].push(...q[v]); B[key][1].push(c * 0.62, 0.55 + 0.23 * (v === 3), d * 0.62); }
        };
        const bloom = (a, e, from, up, s) => { const c = Math.cos(a), d = Math.sin(a), px = x + c * from, py = h + up, pz = z + d * from, ux = -Math.sin(e) * c, uy = Math.cos(e), uz = -Math.sin(e) * d, V = (i) => { const w = i / 5 * TAU, k = Math.cos(w) * s, l = Math.sin(w) * s; return [px + ux * k - d * l, py + uy * k, pz + uz * k + c * l]; }; for (let i = 0; i < 5; i++) { F2[0].push(px + c * Math.cos(e) * 0.02, py + 0.02 * Math.sin(e), pz + d * Math.cos(e) * 0.02, ...V(i + 1), ...V(i)); for (let k = 0; k < 3; k++) F2[1].push(c * 0.5, 0.8, d * 0.5); } };
        const core = (s, v, up) => { const q = P.ball(r * s, 6, 4); q.scale(1, v, 1); q.translate(x, h + up, z); K.put("kbLeaf", q); }, two = (i) => (R(20 + i) < 0.5 ? "kbLeaf" : "kbLeafB");
        if (kind === 1) { const m = Math.round(10 * few); for (let i = 0; i < m; i++) leaf(two(i), turn + i * 2.4, 0.55 + 0.85 * i / m, r * 0.12, 0, r * (1.5 + 0.7 * R(i)), r * 0.09, 0.45 + 0.5 * R(i + 5)); }
        else if (kind === 3) { const m = Math.round(8 * few); for (let i = 0; i < Math.round(9 * few); i++) leaf(two(i), turn + i * 2.4, 0.35 + 0.5 * R(i), r * 0.1, 0, r * 0.95, r * 0.2, 0.5); for (let i = 0; i < m; i++) { const a = turn + i * 2.4, L = r * (1.2 + 0.7 * R(i + 9)); leaf("kbLeaf", a, 1.25, r * 0.15, 0, L, r * 0.03, 0.05); bloom(a, 0.9, r * 0.15 + L * 0.32, L * 0.97, 0.055); } }
        else {
          const hang = kind === 2, m = Math.round((hang ? 8 : 11) * few); core(0.62, hang ? 0.5 : 0.8, r * (hang ? 0.1 : 0.4));
          for (let i = 0; i < m; i++) { const e = 0.05 + 1.3 * i / m; leaf(two(i), turn + i * 2.4, e, r * 0.42 * Math.cos(e), r * (hang ? 0.12 : 0.36) + r * 0.42 * Math.sin(e) * (hang ? 0.5 : 0.9), r * (0.6 + 0.25 * R(i)), r * 0.17, 0.7); }
          if (hang) for (let i = 0, m = Math.round(7 * few); i < m; i++) { const a = turn + i / m * TAU, dn = 2 + Math.floor(R(i + 4) * 3); for (let k = 0; k < dn; k++) leaf(two(i + k), a + 0.3 * (k % 2) - 0.15, -0.5 - 0.3 * k, r * (0.75 + 0.1 * Math.min(k, 2)), r * 0.1 - k * 0.075, 0.12, 0.035, 0.5); }
          for (let i = 0; i < Math.round(5 * few); i++) { const e = 0.5 + 0.8 * R(i + 30), a = turn + i * 1.9 + 0.4; bloom(a, e, r * 1.02 * Math.cos(e), r * (hang ? 0.2 : 0.42) + r * 0.95 * Math.sin(e) * (hang ? 0.6 : 0.95), 0.042); }
        }
        for (const k in B) soup(K, k, B[k][0], B[k][1]); soup(K, ["kbFlowA", "kbFlowB", "kbFlowC", "kbWhite"][Math.floor(R(3) * 4)], F2[0], F2[1]);
      },
      creel(t, y, n) { g.box("kbWood", t, y + 0.03, n, 0.72, 0.05, 0.46); for (const s of [-0.34, 0, 0.34]) { g.box("kbWood", t + s, y + 0.2, n - 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.2, n + 0.21, 0.035, 0.3, 0.03); g.box("kbWood", t + s, y + 0.355, n, 0.035, 0.03, 0.45); } for (const [a, b] of [[0.1, -0.225], [0.1, 0.225], [0.22, -0.225], [0.22, 0.225], [0.33, -0.225], [0.33, 0.225], [0.375, -0.1], [0.375, 0.1]]) if (!lite || a === 0.22) g.box("kbNet", t, y + a, n + b, 0.72, 0.022, 0.022); g.cyl(t > 0 ? "kbFlowA" : "kbFlowB", t, y + 0.2, n, 0.07, 0.22, 8, 0.07, true); },
      wheel(t, y, n, R) { g.eye("kbWood", t, y, n, R, 0.035, lite ? 12 : 20); g.cyl("kbWoodB", t, y, n, 0.085, 0.16, 9, 0.085, false, true); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; g.rod("kbWood", t - Math.cos(a) * R, y - Math.sin(a) * R, n, t + Math.cos(a) * R, y + Math.sin(a) * R, n, 0.022, 5); } },
    };
    return g;
  }
  // what a fence ends at, turns at or hangs a gate on
  function post(K, kind, x, z, h, lite) {
    if (kind === "adobe") { loft(K, "kbAdobe", (u, o) => [x + u, z + o], [-0.23, -0.17, 0.17, 0.23], (u) => { const e = Math.abs(u) > 0.2 ? 0.06 : 0; return [[-0.24 + e, 0], [-0.22 + e, h + 0.04 - e], [-0.12, h + 0.13 - e], [0.12, h + 0.13 - e], [0.22 - e, h + 0.04 - e], [0.24 - e, 0]]; }, 0, false); }
    else if (kind === "brick" || kind === "stone" || kind === "block") { const [a, b] = { brick: ["kbBrick", "kbStone"], stone: ["kbStone", "kbStoneB"], block: ["kbBlock", "kbConc"] }[kind]; K.box(a, x, h / 2 + 0.06, z, 0.4, h + 0.12, 0.4); K.box(b, x, h + 0.16, z, 0.5, 0.08, 0.5); if (kind !== "block" && !lite) K.box(b, x, h + 0.225, z, 0.34, 0.05, 0.34); }
    else if (kind === "rails") K.cyl("kbBark", x, 0.6, z, 0.1, 0.1, 1.2, 8);
    else if (kind === "mesh") K.box("kbSteel", x, h / 2 + 0.05, z, 0.09, h + 0.1, 0.09);
    else { const k = kind === "picket" ? "kbWhite" : "kbWoodB", t = (kind === "picket" ? h * 0.6 : h) + 0.14; K.box(k, x, t / 2, z, 0.15, t, 0.15); K.box(k, x, t + 0.03, z, 0.2, 0.05, 0.2); }
    const r = kind === "adobe" || kind === "brick" || kind === "stone" || kind === "block" ? 0.21 : 0.08; K.solid(x - r, x + r, z - r, z + r, 0, h);
  }
  // what one brick or block of a wall measures: some of them are a shade off, or stand proud
  const UNIT = { brick: [0.23, 0.075, 2.2, "kbBrickB"], stone: [0.38, 0.2, 2.6, "kbStoneB"], block: [0.4, 0.2, 0.4, "kbConc"] };
  /* A LENGTH OF FENCE from (ax, az) to (bx, bz), along x or z, in town terms, `h` high. */
  function fence(K, kind, ax, az, bx, bz, h, lite, seed, sunk) {      // (sunk: so far its first end runs into a house, where its body does not go)
    const len = Math.hypot(bx - ax, bz - az); if (len < 0.3) return;
    const ux = (bx - ax) / len, uz = (bz - az) / len, alongX = Math.abs(ux) > 0.5, box = (k, u, y, w, hh, d, o) => K.box(k, ax + ux * u + (alongX ? 0 : o || 0), y, az + uz * u + (alongX ? o || 0 : 0), alongX ? w : d, hh, alongX ? d : w);
    const T = kind === "brick" || kind === "adobe" || kind === "stone" || kind === "block" ? 0.24 : 0.1, posts = (k, w, hh) => { const n = Math.max(1, Math.round(len / 2.4)); for (let i = 0; i <= n; i++) box(k, len * i / n, hh / 2, w, hh, w); return n; };
    const S2 = sheets(K), pt = (u, y, o) => (alongX ? [ax + ux * u, y, az + o] : [ax + o, y, az + uz * u]), both = (k, us, ys, o0, o1) => { for (const [o, e] of [[o0, -1], [o1, 1]]) S2.quad(k, us.map((u, i) => pt(u, ys[i], o)), alongX ? [0, 0, e] : [e, 0, 0]); };
    if (kind === "adobe") {
      // mud over mud brick: no straight line in it, a round top the rain has worn, a foot of newer plaster, bricks showing where a patch has fallen
      const at = (u, o) => (alongX ? [ax + ux * u, az + o] : [ax + o, az + uz * u]), flip = alongX ? ux < 0 : uz > 0, n = Math.max(2, Math.round(len / (lite ? 1.6 : 0.8))), us = [], top = (u) => { const q = u / 1.7, i = Math.floor(q), f = q - i, e = f * f * (3 - 2 * f); return h - 0.02 - 0.2 * (H(seed + i, 1, 11) * (1 - e) + H(seed + i + 1, 1, 11) * e); };
      for (let i = 0; i <= n; i++) us.push(len * i / n);
      loft(K, "kbAdobe", at, us, (u) => { const y = top(u), w = 0.02 * (H(seed + u, 2, 12) - 0.5); return [[-0.17, 0], [-0.13 + w, y - 0.12], [-0.08 + w, y - 0.03], [w, y], [0.08 + w, y - 0.03], [0.13 + w, y - 0.12], [0.17, 0]]; }, 0, flip);
      loft(K, "kbAdobeB", at, us, (u) => { const y = 0.16 + 0.2 * H(seed + u, 3, 13); return [[-0.2, 0], [-0.176, y - 0.02], [-0.15, y], [0.15, y], [0.176, y - 0.02], [0.2, 0]]; }, 0, flip);
      if (!lite) for (let u = 0.9 + 1.6 * H(seed, 4, 14), k = 0; u < len - 0.9; u += 2.4 + 2 * H(seed + k, 5, 14), k++) { const y = 0.55 + 0.6 * H(seed + k, 6, 14); for (let r = 0; r < 4; r++) { const m = r === 1 || r === 2 ? 2 : 1; for (let q = 0; q < m; q++) { const c = u + (q - (m - 1) / 2) * 0.33 + (r % 2) * 0.09, v = y + r * 0.115, o = 0.151 - v / h * 0.03; both((r + q) % 2 ? "kbAdobeB" : "kbTerraB", [c - 0.155, c + 0.155, c + 0.155, c - 0.155], [v, v, v + 0.1, v + 0.1], -o, o); } } }
    } else if (T > 0.2) {
      const a = { brick: "kbBrick", stone: "kbStone", block: "kbBlock" }[kind], b = kind === "brick" ? "kbStone" : UNIT[kind][3], U = UNIT[kind];
      box(a, len / 2, h / 2, len, h, T); box(b, len / 2, h + 0.04, len + 0.06, 0.08, T + 0.1); both(b, [-0.01, len + 0.01, len + 0.01, -0.01], [0, 0, 0.2, 0.2], -T / 2 - 0.03, T / 2 + 0.03); both(b, [-0.01, len + 0.01, len + 0.01, -0.01], [0.2, 0.2, 0.24, 0.24], -T / 2 - 0.014, T / 2 + 0.014);
      if (!lite) for (let i = 0, m = Math.round(len * U[2] * 2); i < m; i++) { const u = U[0] * (Math.floor(H(seed + i, 1, 15) * (len / U[0] - 1)) + (i % 2 ? 0.5 : 0) + 0.5), y = 0.2 + U[1] * (Math.floor(H(seed + i, 2, 15) * ((h - 0.24) / U[1] - 1)) + 0.5); const a0 = u - U[0] / 2 + 0.005, a1 = u + U[0] / 2 - 0.005, y0 = y - U[1] / 2 + 0.005, y1 = y + U[1] / 2 - 0.005, o = T / 2 + 0.008 + 0.002 * (i % 3); if (u < len - U[0] / 2) { if (kind === "stone" && i % 3 === 0) box(U[3], u, y, U[0] - 0.01, U[1] - 0.01, T + 0.07); else both(U[3], [a0, a1, a1, a0], [y0, y0, y1, y1], -o, o); } }
      if (kind === "brick") for (let i = 1, m = Math.round(len / 2.8); i < m; i++) box(a, len * i / m, h / 2, 0.36, h, 0.32);
    } else if (kind === "mesh") {
      posts("kbSteel", 0.06, h + 0.05); for (const y of [0.08, h]) box("kbSteel", len / 2, y, len, 0.04, 0.04); const s = lite ? 0.6 : 0.35;
      for (let u = s; u < len; u += s) both("kbNet", [u - 0.008, u + 0.008, u + 0.008, u - 0.008], [0.05, 0.05, h - 0.05, h - 0.05], -0.004, 0.004); for (let y = 0.3; y < h - 0.1; y += lite ? 0.5 : 0.3) both("kbNet", [0, len, len, 0], [y - 0.008, y - 0.008, y + 0.008, y + 0.008], -0.008, 0.008);
    } else if (kind === "rails") {
      posts("kbBark", 0.16, h * 0.62); for (const y of [0.32, 0.72]) K.rod("kbBarkB", ax, y, az, bx, y + (H(seed, y, 3) - 0.5) * 0.08, bz, 0.06, lite ? 4 : 6);
    } else {
      const p = kind === "picket", hh = p ? h * 0.6 : h, s = p ? 0.15 : 0.24, w = p ? 0.08 : 0.225, step = lite ? s * 2 : s, wide = lite && !p ? w * 2.05 : w, C3 = p ? ["kbWhite", "kbWhite", "kbWhite"] : kind === "tin" ? ["kbTinA", "kbTinB", "kbTinC"] : ["kbBoard", "kbBoardB", "kbBoardC"];
      posts(p ? "kbWhite" : "kbWoodB", 0.1, hh + 0.04); for (const y of [0.3, hh - 0.22]) box(p ? "kbWhite" : "kbWoodB", len / 2, y, len, 0.08, 0.05, -0.05);
      if (kind === "tin") { let u = 0, i = 0; while (u < len - 0.2) { const q = Math.min(0.85, len - u), c = Math.floor(H(seed + i, i, 5) * 3); box(C3[c], u + q / 2, hh / 2 + (H(seed, i, 6) - 0.5) * 0.12, q + 0.03, hh, 0.02, i % 2 * 0.01); for (let r = 0.14; !lite && r < q; r += 0.28) { const o = i % 2 * 0.01; both(C3[c], [u + r - 0.045, u + r + 0.045, u + r + 0.045, u + r - 0.045], [0.07, 0.07, hh - 0.07, hh - 0.07], o - 0.026, o + 0.03); } u += q; i++; } }
      else for (let u = step / 2, i = 0; u < len - step * 0.3; u += step, i++) { const r = H(seed + i * 1.7, i, 7); if (!p && r > 0.965) continue; const k3 = C3[Math.floor(r * 2.99)], y0 = 0.04, y1 = 0.04 + hh + (p ? 0 : (r - 0.5) * 0.09), a = u - wide / 2, b = u + wide / 2; if (p) both(k3, [a, b, b, u, a], [y0, y0, y1 - 0.05, y1 + 0.02, y1 - 0.05], -0.011, 0.011); else both(k3, [a, b, b, a], [y0, y0, y1, y1 - 0.02], -0.011, 0.011); }
    }
    S2.lay();
    ax += ux * (sunk || 0); az += uz * (sunk || 0); const o = T / 2 + 0.03, top = kind === "picket" ? h * 0.6 : kind === "rails" ? 0.85 : h; K.solid(Math.min(ax, bx) - (alongX ? 0 : o), Math.max(ax, bx) + (alongX ? 0 : o), Math.min(az, bz) - (alongX ? o : 0), Math.max(az, bz) + (alongX ? o : 0), 0, top);
  }
  // by the wall, either side of the way in: one thing, and sometimes another beside it
  function byWall(q) {
    const { l, f, h, S, half } = q, kind = l.pick ? l.pick.shopKind : null, wall = writer(q.K, q.cx + q.nx * q.deep, q.cz + q.nz * q.deep, q.nx, q.nz, f.walk ? 0.1 : 0, q.lite);
    const list = kind === "bank" || kind === "security" || kind === "jewelry" ? S.at.filter((w) => /bench|tub|banco|planter|slab|logs/.test(w)) : S.at;
    for (const s of [-1, 1]) {
      if (!list.length || h(3 + s) >= (l.pick ? 0.9 : 0.4)) continue;
      const what = list[Math.floor(h(9 + s) * list.length)], [hw, make] = AT[what], lo = s * q.dt + 1.95 + hw, hi = half - 0.45 - hw; if (hi < lo) continue;
      const t = lo + (hi - lo) * h(15 + s); wall.T = s * t; make(wall);
      if (!l.pick || what === "logs" || hi - t <= hw + 1 || h(21 + s) >= (q.lite ? 0.3 : 0.65)) continue;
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
    const { l, h, S, lane, nx, nz, tx, tz, lite, out, dt } = q; if (!S.kerb || !lane || l.laneGap <= 1.9 || h(31) >= S.share) return;
    const e = l.laneGap - 0.42, g = writer(q.K, l.door.x - q.x0, l.door.z - q.z0, nx, nz, 0, lite), X = (t) => l.door.x + tx * t + nx * e, Z = (t) => l.door.z + tz * t + nz * e;
    const free = (t, r) => q.clear(X(t), Z(t), r * 0.5, lane) && q.open(X(t), Z(t), 0.7) && out.every((o) => Math.hypot(o.x - X(t), o.z - Z(t)) > o.r + r), put = (t, r) => out.push({ x: X(t), z: Z(t), r });
    if (S.kerb === "hitch") {
      for (const s of h(33) < 0.5 ? [-1, 1] : [1, -1]) {
        const t = s * Math.min(3.9, q.lotHalf - 1.7 - s * dt); if (Math.abs(t) < 3.1 || !free(t - 1.4, 0.4) || !free(t + 1.4, 0.4) || !free(t, 0.4)) continue;
        g.T = t; hitchRail(g, e, S, lite); put(t, 1.7);
        const u = -s * Math.min(4.2, q.lotHalf - 1.4 + s * dt); if (h(35) < 0.35 && Math.abs(u) > 3 && free(u, 1)) { g.T = u; trough(g, e); put(u, 1.1); }
        break;
      }
    } else if (S.kerb === "tubs") {
      const w = writer(q.K, l.door.x - q.x0 + nx * (e - 0.45), l.door.z - q.z0 + nz * (e - 0.45), nx, nz, 0, lite);
      for (const t of [-3.1, 3.1]) if (Math.abs(t + dt) < q.lotHalf - 0.5 && free(t, 0.5)) { w.T = t; AT.tub[1](w); put(t, 0.5); }
    } else {
      const line = SLUNG[S.kerb], pitch = line ? 1.9 : 1.7, m = Math.floor((q.lotHalf - 0.6 + Math.abs(dt)) / pitch); let last = null;
      for (let i = -m; i <= m; i++) {
        const t = i * pitch; if (Math.abs(t) < 1.3 || Math.abs(t + dt) > q.lotHalf - 0.6 || !free(t, 0.2)) { last = null; continue; }
        g.T = t; POST[S.kerb](g, e, S.paint); put(t, 0.35);
        if (line && last != null) sling(g, e, last - t, line[0], line[1], lite);
        last = t;
      }
    }
  }

  // beside it: a stub of fence from the wall to the edge of the lot, a step back from the front
  function sideStubs(q) {
    const a = q.half - 0.06, b = q.lotHalf - 0.1, back = q.deep - 1.6; if (b - a < 0.45) return;
    for (const s of [-1, 1]) if (q.h(51 + s) >= 0.3) { const p = q.at(s * a, -back), r = q.at(s * b, -back); fence(q.K, q.S.yard, p[0], p[1], r[0], r[1], q.high, q.lite, q.l.cx + s, 0.08); post(q.K, q.S.yard, r[0], r[1], q.high, q.lite); }
  }

  // behind: three sides of fence as far as the ground is free, a gap a cart goes through, and what has been put out there
  function yard(q) {
    const { l, h, S, nx, nz, tx, tz, lotHalf, lotDeep, deep, out, open } = q; if (h(61) >= 0.75) return;
    const free = (d) => { for (let t = -lotHalf + 0.4; t <= lotHalf - 0.3; t += 1.5) for (const n of [1.2, d / 2 + 0.6, d + 0.4]) { const x = l.cx + tx * t - nx * (lotDeep + n), z = l.cz + tz * t - nz * (lotDeep + n); if (!q.clear(x, z, 0.7) || !q.open(x, z, 1)) return false; } return true; };
    const yd = [5.4, 4.4, 3.4].find(free); if (!yd) return;
    const B = lotDeep + yd, L = lotHalf - 0.15, s = h(63) < 0.5 ? 1 : -1, run = (a, b, sunk) => fence(q.K, S.yard, a[0], a[1], b[0], b[1], q.high, q.lite, l.cx * 1.3 + a[0], sunk), keep = (t, n, r) => out.push({ x: l.cx + tx * t - nx * n, z: l.cz + tz * t - nz * n, r });
    const stand = (t, n) => { const p = q.at(t, n); post(q.K, S.yard, p[0], p[1], q.high, q.lite); };
    // from the house's back corner out to the side line (across no path), and from there back; on the one side a cart's width is left between two posts
    for (const e of [-1, 1]) {
      const gate = e === s, n = deep - 0.2, mid = q.at(e * (q.half + L) / 2, n), shut = L - q.half > 0.34 && open(mid[0] + q.x0, mid[1] + q.z0, 0.6), from = gate ? deep + 3 : shut ? n : deep;
      if (shut) { run(q.at(e * (q.half - 0.06), n), q.at(e * L, n), 0.08); stand(e * L, n); }
      run(q.at(e * L, from), q.at(e * L, B)); if (gate) stand(e * L, from); stand(e * L, B);
    }
    run(q.at(-L * s, B), q.at(L * s, B));
    keep(-L * s, B, 1); keep(L * s, B, 1); keep(0, lotDeep + yd / 2, Math.max(yd / 2, L * 0.7));
    // along its far fence, out of the way of the back wall
    const w = writer(q.K, q.cx - nx * (B - 0.2), q.cz - nz * (B - 0.2), nx, nz, 0, q.lite), things = ["crates", "barrel", S.back[0], "drum", S.back[1], "bins"];
    for (let k = 0, t = -L + 0.7; k < (q.lite ? 2 : 4) && t < L - 2; k++) { const [hw, make] = AT[things[Math.floor(h(71 + k) * things.length)]]; w.T = t + hw; make(w); t += 2 * hw + 0.5 + h(81 + k) * 2.6; }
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
      const q = { K, S, l, f, out, clear, open, lite, high, nx, nz, tx, tz, cx, cz, dt: (l.door.x - l.cx) * tx + (l.door.z - l.cz) * tz, x0: town.x, z0: town.z, lane: lay.lanes.find((s) => s.name === l.street),
        half: (nx ? f.d : f.w) / 2, deep: (nx ? f.w : f.d) / 2, lotHalf: (nx ? l.d : l.w) / 2, lotDeep: (nx ? l.w : l.d) / 2,
        h: (k) => H(l.cx + k * 0.77, l.cz - k * 1.9, 0x6b), at: (t, n) => [cx + tx * t - nx * n, cz + tz * t - nz * n] };
      byWall(q); atKerb(q); sideStubs(q); yard(q);
    }
    return out;
  };
})(window.CBZ);
