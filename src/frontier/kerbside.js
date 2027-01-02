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
  const H = (x, z, s) => (C.hash01 ? C.hash01(x, z, s) : 0.5);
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
     g.model(name, options, t, y, n, turn): t along the wall, n out from it. */
  const AT = {
    barrel: [0.36, (g) => { g.barrel(0, 0.38); }],
    drum: [0.36, (g) => { g.model("drum", { plain: true, hex: 0x6a4a35, rust: 0.9, n: 1 + g.pick(23, 3) }, 0, 0, 0.4, 0.7); g.solid(0.3, 0.1, 0.7, 0.9); }],
    crates: [0.75, (g) => { for (const [t, y, s] of [[-0.38, 0, 0.62], [0.36, 0, 0.5], [-0.32, 0.62, 0.42]]) g.crate(t, y, 0.38, s); g.solid(0.72, 0.08, 0.7, 0.75); }],
    sacks: [0.75, (g) => { for (const [t, y, a, n] of [[-0.38, 0, 0.1, 1], [0.38, 0, -0.14, 2], [0.02, 0.22, 0.05, 3]]) g.model("sack", { lie: 1, n }, t, y, 0.4, a); g.solid(0.74, 0.14, 0.66, 0.47); }],
    pots: [0.75, (g) => { for (const [t, n, r, h, k] of [[-0.42, 0.38, 0.23, 0.40, 1], [0.14, 0.42, 0.18, 0.30, 0], [0.54, 0.34, 0.14, 0.24, 1]]) g.model("pot", { r, h, hex: k ? 0x9a5638 : 0x7a4430, fl: k ? g.pick(24, 4) : undefined, n: 1 + Math.round(r * 10), lite: g.lite }, t, 0, n); g.solid(0.7, 0.12, 0.66, 0.42); }],
    tub: [0.42, (g) => { g.model("halfTub", { fl: g.pick(25, 4), n: 1 + g.pick(26, 3), lite: g.lite }, 0, 0, 0.42); g.solid(0.33, 0.1, 0.74, 0.5); }],
    planter: [1.05, (g) => { g.model("planter", { n: g.pick(27, 3), lite: g.lite }, 0, 0, 0.42); g.solid(1.05, 0.12, 0.72, 0.55); }],
    slab: [0.95, (g) => { g.model("slabBench", null, 0, 0, 0.42); g.solid(0.95, 0.18, 0.66, 0.47); }],
    banco: [1.0, (g) => { g.model("banco", null, 0, 0, 0.215); g.solid(1.0, 0, 0.5, 0.46); }],
    bench: [0.85, (g) => { g.model("plankbench", null, 0, 0, 0.43); g.solid(0.85, 0.08, 0.62, 0.47); }],
    logbench: [0.9, (g) => { g.model("logbench", { n: 1 + g.pick(28, 3) }, 0, 0, 0.42); g.solid(0.9, 0.2, 0.64, 0.47); }],
    ironbench: [0.9, (g) => { g.model("bench", { wood: [0x33493c, 0x2c4436, 0x384f41] }, 0, 0, 0.42); g.solid(0.9, 0.1, 0.7, 0.47); }],
    logs: [0.95, (g) => { g.model("woodstack", { l: 1.8, h: 0.9 }, 0, 0, 0.32); g.solid(0.95, 0.06, 0.6, 0.95); }],
    rope: [0.5, (g) => { g.model("ropeCoil", null, 0, 0, 0.42, 0.6); g.solid(0.38, 0.06, 0.8, 0.3); }],
    pots4: [0.8, (g) => { g.model("pots", { few: 1, n: g.pick(29, 5) }, 0, 0, 0.36); g.solid(0.78, 0.08, 0.66, 0.85); }],
    churns: [0.6, (g) => { [-0.38, 0.0, 0.39].forEach((t, i) => g.model("churn", { n: i }, t, 0, 0.32 + (i % 2) * 0.1, i)); g.solid(0.56, 0.14, 0.6, 0.72); }],
    wheel: [0.6, (g) => { g.model("cartWheel", null, 0, 0, 0.22, 0, -0.16); g.solid(0.55, 0.05, 0.34, 1.1); }],
    bins: [0.8, (g) => { [-0.36, 0.36].forEach((t, i) => g.model("wheelieBin", i ? { hex: 0x2b3134, lid: 0x2c4a6a } : null, t, 0, 0.52, (g.pick(30 + i, 5) - 2) * 0.05)); g.solid(0.68, 0.1, 0.9, 1.05); }],
    skis: [1.6, (g) => { g.model("skis", { n: g.pick(32, 4) }, 0, 0, 0.44); g.solid(1.6, 0.14, 0.66, 1.4); }],
  };
  F.kerbPaints = (L) => { const p = {}, c = { WoodB: 0x54442f, Board: 0x7a6c58, BoardB: 0x685a48, BoardC: 0x857660, White: 0xc4c2b6, Iron: 0x1d1f21, Steel: 0x8b9194, Brick: 0x6b3a2c, BrickB: 0x57483e, Adobe: 0xa27a54, AdobeB: 0xb08a62, Stone: 0x76736b, StoneB: 0x625f59, Conc: 0xa29f96, Block: 0x99948a, Rope: 0xa08a5e, Bark: 0x5a4433, BarkB: 0x6d5743, TinA: 0x7d7a74, TinB: 0x7a5038, TinC: 0x5f6a68 };
    for (const k in c) p["kb" + k] = L.paint(c[k]); return p; };

  // a writer in a wall's own terms: (ex, ez) its middle at the ground, t along it, n out of it, y0 the floor there
  function writer(K, ex, ez, nx, nz, y0, lite) {
    const tx = -nz, tz = nx, X = (t, n) => ex + tx * t + nx * n, Z = (t, n) => ez + tz * t + nz * n;
    const g = {
      T: 0, lite: lite ? 1 : 0, X: (t, n) => X(g.T + t, n), Z: (t, n) => Z(g.T + t, n),
      pick: (salt, n) => Math.floor(H(g.X(0, 0), g.Z(0, 0), salt) * n),
      rod(k, t0, y0b, n0, t1, y1, n1, r, seg) { K.rod(k, g.X(t0, n0), y0 + y0b, g.Z(t0, n0), g.X(t1, n1), y0 + y1, g.Z(t1, n1), r, lite ? 4 : seg || 6); },
      solid(ht, n0, n1, h, t) { t = t || 0; const a = g.X(t - ht, n0), b = g.X(t + ht, n1), c = g.Z(t - ht, n0), d = g.Z(t + ht, n1); K.solid(Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d), y0, y0 + h); },
      // a finished thing of world/propkit.js, its front out from the wall
      model(name, o, t, y, n, turn, lean) { F.stand(K, name, o, g.X(t, n), y0 + y, g.Z(t, n), Math.atan2(nx, nz) + (turn || 0), lean); },
      barrel(t, n) { g.model("barrel", { plain: true, n: 1 + g.pick(21, 3) }, t, 0, n, t); g.solid(0.3, n - 0.3, n + 0.3, 0.9, t); },
      crate(t, y, n, s) { g.model("crate", { plain: true, w: s, h: s, d: s, n: 1 + Math.round(s * 10) }, t, y, n, (H(t, y, s) - 0.5) * 0.12); },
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
    if (kind === "mesh") return F.wireFence(K, "kbSteel", ax, az, bx, bz, h);
    const ux = (bx - ax) / len, uz = (bz - az) / len, alongX = Math.abs(ux) > 0.5, box = (k, u, y, w, hh, d, o) => K.box(k, ax + ux * u + (alongX ? 0 : o || 0), y, az + uz * u + (alongX ? o || 0 : 0), alongX ? w : d, hh, alongX ? d : w);
    const T = kind === "brick" || kind === "adobe" || kind === "stone" || kind === "block" ? 0.24 : 0.1, posts = (k, w, hh) => { const n = Math.max(1, Math.round(len / 2.4)); for (let i = 0; i <= n; i++) box(k, len * i / n, hh / 2, w, hh, w); return n; };
    const S2 = sheets(K), pt = (u, y, o) => (alongX ? [ax + ux * u, y, az + o] : [ax + o, y, az + uz * u]), both = (k, us, ys, o0, o1) => { for (const [o, e] of [[o0, -1], [o1, 1]]) S2.quad(k, us.map((u, i) => pt(u, ys[i], o)), alongX ? [0, 0, e] : [e, 0, 0]); };
    if (kind === "adobe") {
      // mud over mud brick: no straight line in it, a round top the rain has worn, a foot of newer plaster, bricks showing where a patch has fallen
      const at = (u, o) => (alongX ? [ax + ux * u, az + o] : [ax + o, az + uz * u]), flip = alongX ? ux < 0 : uz > 0, n = Math.max(2, Math.round(len / (lite ? 1.6 : 0.8))), us = [], top = (u) => { const q = u / 1.7, i = Math.floor(q), f = q - i, e = f * f * (3 - 2 * f); return h - 0.02 - 0.2 * (H(seed + i, 1, 11) * (1 - e) + H(seed + i + 1, 1, 11) * e); };
      for (let i = 0; i <= n; i++) us.push(len * i / n);
      loft(K, "kbAdobe", at, us, (u) => { const y = top(u), w = 0.02 * (H(seed + u, 2, 12) - 0.5); return [[-0.17, 0], [-0.13 + w, y - 0.12], [-0.08 + w, y - 0.03], [w, y], [0.08 + w, y - 0.03], [0.13 + w, y - 0.12], [0.17, 0]]; }, 0, flip);
      loft(K, "kbAdobeB", at, us, (u) => { const y = 0.16 + 0.2 * H(seed + u, 3, 13); return [[-0.2, 0], [-0.176, y - 0.02], [-0.15, y], [0.15, y], [0.176, y - 0.02], [0.2, 0]]; }, 0, flip);
      // (how far out the mud stands there: the bricks lay in its face, now a hair before it, now behind)
      const face = (u, y, e) => { const g = Math.max(0, Math.min(n, u / len * n)), i = Math.min(n - 1, Math.floor(g)), o = (j) => e * 0.17 + (0.02 * (H(seed + us[j], 2, 12) - 0.5) - e * 0.04) * Math.min(1, y / (top(us[j]) - 0.12)); return o(i) + (o(i + 1) - o(i)) * (g - i); };
      if (!lite) for (let u = 0.9 + 1.6 * H(seed, 4, 14), k = 0; u < len - 0.9; u += 2.4 + 2 * H(seed + k, 5, 14), k++) { const y = Math.min(0.55 + 0.6 * H(seed + k, 6, 14), h - 0.82); for (let r = 0; r < 4; r++) { const m = r === 1 || r === 2 ? 2 : 1; for (let q = 0; q < m; q++) { const c = u + (q - (m - 1) / 2) * 0.33 + (r % 2) * 0.09, v = y + r * 0.115; for (const e of [-1, 1]) S2.quad((r + q) % 2 ? "kbAdobeB" : "kbTerraB", [[c - 0.155, v], [c + 0.155, v], [c + 0.155, v + 0.1], [c - 0.155, v + 0.1]].map(([a, b]) => pt(a, b, face(a, b, e) + e * 0.008)), alongX ? [0, 0, e] : [e, 0, 0]); } } }
    } else if (T > 0.2) {
      const a = { brick: "kbBrick", stone: "kbStone", block: "kbBlock" }[kind], b = kind === "brick" ? "kbStone" : UNIT[kind][3], U = UNIT[kind];
      box(a, len / 2, h / 2, len, h, T); box(b, len / 2, h + 0.04, len + 0.06, 0.08, T + 0.1); both(b, [-0.01, len + 0.01, len + 0.01, -0.01], [0, 0, 0.2, 0.2], -T / 2 - 0.03, T / 2 + 0.03); both(b, [-0.01, len + 0.01, len + 0.01, -0.01], [0.2, 0.2, 0.24, 0.24], -T / 2 - 0.014, T / 2 + 0.014);
      if (!lite) for (let i = 0, m = Math.round(len * U[2] * 2); i < m; i++) { const u = U[0] * (Math.floor(H(seed + i, 1, 15) * (len / U[0] - 1)) + (i % 2 ? 0.5 : 0) + 0.5), y = 0.2 + U[1] * (Math.floor(H(seed + i, 2, 15) * ((h - 0.24) / U[1] - 1)) + 0.5); const a0 = u - U[0] / 2 + 0.005, a1 = u + U[0] / 2 - 0.005, y0 = y - U[1] / 2 + 0.005, y1 = y + U[1] / 2 - 0.005, o = T / 2 + 0.008 + 0.002 * (i % 3); if (u < len - U[0] / 2) { if (kind === "stone" && i % 3 === 0) box(U[3], u, y, U[0] - 0.01, U[1] - 0.01, T + 0.07); else both(U[3], [a0, a1, a1, a0], [y0, y0, y1, y1], -o, o); } }
      if (kind === "brick") for (let i = 1, m = Math.round(len / 2.8); i < m; i++) box(a, len * i / m, h / 2, 0.36, h, 0.32);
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
  const POST = { iron: ["iron", 0.12], steel: ["steel", 0.09], cannon: ["cannon", 0.15], piles: ["pile", 0.14] };
  // rope or chain from a post to the one `d` along, sagging; a body stops at it as at the posts
  const SLUNG = { piles: ["kbRope", 0.025], cannon: ["kbIron", 0.02] };
  function sling(g, e, d, key, r, lite) {
    const n = lite ? 3 : 5, y = (w) => 0.7 - 0.9 * w * (1 - w);
    for (let j = 0; j < n; j++) g.rod(key, d * j / n, y(j / n), e, d * (j + 1) / n, y((j + 1) / n), e, r, 5);
    g.solid(-d / 2, e - 0.03, e + 0.03, 0.62, d / 2);
  }
  function hitchRail(g, e, S) { g.model("hitchRail", { hex: S.paint ? 0xb4b1a4 : undefined, sag: S.sag }, 0, 0, e); g.solid(1.55, e - 0.1, e + 0.1, 1.0); }
  function trough(g, e) { g.model("stockTrough", { l: 1.7, w: 0.5 }, 0, 0, e + 0.1); g.solid(0.88, e - 0.16, e + 0.36, 0.6); }
  // at the kerb: its own strip, a hand's breadth in from the edge of the street
  function atKerb(q) {
    const { l, h, S, lane, nx, nz, tx, tz, lite, out, dt } = q; if (!S.kerb || !lane || l.laneGap <= 1.9 || h(31) >= S.share) return;
    const e = l.laneGap - 0.42, g = writer(q.K, l.door.x - q.x0, l.door.z - q.z0, nx, nz, 0, lite), X = (t) => l.door.x + tx * t + nx * e, Z = (t) => l.door.z + tz * t + nz * e;
    const free = (t, r) => q.clear(X(t), Z(t), r * 0.5, lane) && q.open(X(t), Z(t), 0.7) && out.every((o) => Math.hypot(o.x - X(t), o.z - Z(t)) > o.r + r), put = (t, r) => out.push({ x: X(t), z: Z(t), r });
    if (S.kerb === "hitch") {
      for (const s of h(33) < 0.5 ? [-1, 1] : [1, -1]) {
        const t = s * Math.min(3.9, q.lotHalf - 1.7 - s * dt); if (Math.abs(t) < 3.1 || !free(t - 1.4, 0.4) || !free(t + 1.4, 0.4) || !free(t, 0.4)) continue;
        g.T = t; hitchRail(g, e, S); put(t, 1.7);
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
        g.T = t; const [kind, r] = POST[S.kerb]; g.model("kerbPost", { kind, hex: S.paint ? 0xb4b1a4 : undefined, n: g.pick(33, 3) }, 0, 0, e); g.solid(r, e - r, e + r, 0.92); put(t, 0.35);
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
    const free = (d) => { for (let t = -lotHalf + 0.4; t <= lotHalf - 0.3; t += 1.5) for (const n of [1.2, d / 2 + 0.6, d + 0.4]) { const x = l.cx + tx * t - nx * (lotDeep + n), z = l.cz + tz * t - nz * (lotDeep + n); if (!q.clear(x, z, 0.7) || !q.open(x, z, 1) || q.house(x, z, 0.5)) return false; } return true; };
    const yd = [5.4, 4.4, 3.4].find(free); if (!yd) return;
    const B = lotDeep + yd, L = lotHalf - (/adobe|brick|stone|block/.test(S.yard) ? 0.28 : 0.15), s = h(63) < 0.5 ? 1 : -1, run = (a, b, sunk) => fence(q.K, S.yard, a[0], a[1], b[0], b[1], q.high, q.lite, l.cx * 1.3 + a[0], sunk), keep = (t, n, r) => out.push({ x: l.cx + tx * t - nx * n, z: l.cz + tz * t - nz * n, r });
    const stand = (t, n) => { const p = q.at(t, n); post(q.K, S.yard, p[0], p[1], q.high, q.lite); };
    // from the house's back corner out to the side line (across no path), and from there back; on the one side a cart's width is left between two posts
    for (const e of [-1, 1]) {
      const gate = e === s, n = deep - 0.2, mid = q.at(e * (q.half + L) / 2, n), shut = L - q.half > 0.34 && open(mid[0] + q.x0, mid[1] + q.z0, 0.6), from = gate ? deep + 3 : shut ? n : deep + 0.22;      // (past the foot of the back wall: its first board lay in the plinth's side)
      if (shut) { run(q.at(e * (q.half - 0.06), n), q.at(e * L, n), 0.08); stand(e * L, n); }
      run(q.at(e * L, from), q.at(e * L, B)); if (gate) stand(e * L, from); stand(e * L, B);
    }
    run(q.at(-L * s, B), q.at(L * s, B));
    keep(-L * s, B, 1); keep(L * s, B, 1); keep(0, lotDeep + yd / 2, Math.max(yd / 2, L * 0.7));
    // along its far fence, out of the way of the back wall
    const w = writer(q.K, q.cx - nx * (B - 0.2), q.cz - nz * (B - 0.2), nx, nz, 0, q.lite), things = ["crates", "barrel", S.back[0], "drum", S.back[1], "bins"];
    for (let k = 0, t = -L + 0.7; k < (q.lite ? 2 : 4) && t < L - 2; k++) { const [hw, make] = AT[things[Math.floor(h(71 + k) * things.length)]]; w.T = t + hw; make(w); t += 2 * hw + 0.5 + h(81 + k) * 2.6; }
  }

  // behind a house of flats: its court (city/facades/walkup.js flatCourt), where the ground there is free. No fence: the town's back ways run through
  function court(q) {
    const { l, K, lotHalf, lotDeep, nx, nz, tx, tz, out } = q; if (!C.flatCourt || !C.flatCourt.geometry) return;
    const free = (d) => { for (let t = -lotHalf + 0.4; t <= lotHalf - 0.3; t += 1.5) for (let n = 0.7; n < d; n += 1.2) { const x = l.cx + tx * t - nx * (lotDeep + n), z = l.cz + tz * t - nz * (lotDeep + n); if (!q.clear(x, z, 0.6) || !q.open(x, z, 0.9)) return false; } return true; };
    const d = [5.2, 3.8, 1.9].find(free); if (!d) return;
    // (along the wall as the shell's own back face counts it is the other way about: the door is found by the shell's side of it)
    const L = C.flatCourt({ w: lotHalf * 2 - 1, d, door: 0, h: q.h, lite: q.lite }), at = (t, a) => q.at(t, lotDeep + a), g = C.flatCourt.geometry(L.filter((p) => Math.abs(p.t) > 1.6 || p.a > 3), at, 0, Math.atan2(-nx, -nz));
    if (g) { g.userData.tint = g.attributes.color.array; g.userData.spent = 2; K.put("vc", g); }      // (spent: nobody else holds its lists, dress.js joined gives them back)
    for (const p of L) { const m = at(p.t, p.a); if (p.s && Math.abs(p.t) > 1.6) { const a = nx ? p.s[1] : p.s[0], b = nx ? p.s[0] : p.s[1]; K.solid(m[0] - a, m[0] + a, m[1] - b, m[1] + b, 0, p.s[2]); } out.push({ x: q.x0 + m[0], z: q.z0 + m[1], r: p.s ? 0.8 : 2.6 }); }
  }

  F.kerbside = function* (K, A, town, lay, clear, tired) {
    const S = SET[town.id], out = []; if (!S) return out;
    const W = F.walks && F.walks(town.id), ways = (W ? W.edges : []).map(([a, b]) => { const p = W.nodes[a], q = W.nodes[b], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0], p[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l, l]; }), cars = (F.parked || []).filter((c) => c.A === A);
    // off every path, and every parked car
    const open = (x, z, r) => ways.every((e) => { const t = Math.max(0, Math.min(e[4], (x - e[0]) * e[2] + (z - e[1]) * e[3])); return Math.hypot(x - e[0] - e[2] * t, z - e[1] - e[3] * t) > r; }) && !cars.some((c) => Math.hypot(c.x - x, c.z - z) < r + 2.9);
    // the houses as they stand, not the lots they were promised: one on a lot of its own land is set back from the street, and a shop's yard behind it ran in at its window
    const built = (A.lots || []).filter((q) => q.building && q.building.ox != null && q.building.w);
    const high = S.yard === "rails" || S.yard === "picket" ? 1.7 : 1.9, lite = C.deviceClass === "phone";
    for (const l of lay.lots.concat(lay.dead)) {
      const flats = l.hulk ? l.hulk === "tenement" || l.hulk === "block" : l.pick && l.pick.lotKind === "home" && l.pick.storeys > 2;
      const f = l.front || flats && { w: l.w - 1, d: l.d - 1 }; if (!f) continue;
      if (tired()) { yield; tired(true); }
      // one lot in its own terms: `at` is t along its front and n behind its middle, in the kit's frame
      const nx = l.door.nx, nz = l.door.nz, tx = -nz, tz = nx, cx = l.cx - town.x, cz = l.cz - town.z;
      const q = { K, S, l, f, out, clear, open, lite, high, nx, nz, tx, tz, cx, cz, dt: (l.door.x - l.cx) * tx + (l.door.z - l.cz) * tz, x0: town.x, z0: town.z, lane: lay.lanes.find((s) => s.name === l.street),
        half: (nx ? f.d : f.w) / 2, deep: (nx ? f.w : f.d) / 2, lotHalf: (nx ? l.d : l.w) / 2, lotDeep: (nx ? l.w : l.d) / 2,
        house: (x, z, r) => built.some((b) => (b.cx !== l.cx || b.cz !== l.cz) && Math.abs(x - b.building.ox) < b.building.w / 2 + r && Math.abs(z - b.building.oz) < b.building.d / 2 + r),
        h: (k) => H(l.cx + k * 0.77, l.cz - k * 1.9, 0x6b), at: (t, n) => [cx + tx * t - nx * n, cz + tz * t - nz * n] };
      if (flats) { court(q); continue; }
      byWall(q); atKerb(q); sideStubs(q); yard(q);
    }
    return out;
  };
})(window.CBZ);
