/* ============================================================
   city/market_square.js — WHAT GANG CITY WEST IS FOR.

   The two boroughs on the far side of the harbour are one plan laid twice:
   walk-ups, rowhouses, a school. North has the county jail and the police
   station. West had City Hall and, round it, a district whose name on the
   map is Market Square, with no market in it: the land beside City Hall was
   left bare. The market stands there now.

     THE BLOCK    is a block of the borough's plan (plan(), called by
                  city/metro.js when the plan is done): paved and kerbed by
                  city/metro_ground.js like any other
     THE HALLS    four open pavilions round a square, two stalls to a front.
                  The people of the streets walk round them (P.walks,
                  city/streetlife.js) and stop at the stalls
     THE STALLS   twelve businesses: each has its keeper, its till, its hours
                  and its owner (the lots of city/shops.js), to buy from, buy,
                  rob, or sell protection to. At closing the goods go under
                  covers
   Three or four meshes in the day, two sheets of lettering, one of lamps.

   AT NIGHT it is the warmest place in the borough until the last stall shuts,
   and not one light is made for it. What the lamps throw on the halls, the
   goods and the counters is worked out once, corner by corner (LAMPS, bake),
   and one number turns it up at dusk; the bulbs glow in the batch that carries
   every far light of the city (core/lodlights.js); on the paving lie the same
   pools as under a street lamp (city/street_hardware.js); and the lamps over
   the stalls stand on the list the city's few real lights go to
   (city/props.js), so whoever you talk to there has light on his face.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;
  const SW = 3.2, HW = 1.4, INSET = 1.7, HALL = 15.2, PASS = 7.4, G = 0.18;      // pavement; a walk's half width; a walk's middle to the stalls; a walk ring's depth; the passage between two halls; the paving's height

  /* THE BLOCK, off the plan's own lines: from the avenue west of City Hall to
     the approach road east of it, from City Hall's land down to the street. */
  function plan(P) {
    const hall = (P.obstacles || []).find(function (o) { return o.name === "City Hall"; }), road = (P.corridors || []).find(function (c) { return c.name === "City Hall Approach"; });
    if (!hall || !road) return null;
    let west = -1e9, south = 1e9; for (const s of P.streets || []) { if (s.k !== "art") continue; const h = s.w / 2; if (s.axis === "x" && s.at < hall.minX && s.at > hall.minX - 90) west = Math.max(west, s.at + h); if (s.axis === "z" && s.at > hall.maxZ && s.at < hall.maxZ + 110) south = Math.min(south, s.at - h); }
    const b = { x0: west, x1: road.at - road.half - 5, z0: hall.maxZ, z1: south }; if (!(b.x1 - b.x0 > 90) || !(b.z1 - b.z0 > 52) || b.x1 - b.x0 > 140) return null;
    const over = function (q) { return q && q.x0 < b.x1 && q.x1 > b.x0 && q.z0 < b.z1 && q.z1 > b.z0; };
    if ((P.blocks || []).some(over) || (P.pads || []).some(over) || (P.bldgs || []).some(function (q) { return over({ x0: q.x - q.w / 2, x1: q.x + q.w / 2, z0: q.z - q.d / 2, z1: q.z + q.d / 2 }); })) return null;
    const c = (P.cells || []).find(function (q) { return q.x0 <= b.x0 + 9 && q.x1 >= b.x1 - 30 && q.z0 < b.z1 && q.z1 > b.z0; });
    P.trees = (P.trees || []).filter(function (t) { return !(t.x > b.x0 - 1 && t.x < b.x1 + 1 && t.z > b.z0 - 1 && t.z < b.z1 + 1); });
    Object.assign(b, { use: "midtown", dist: c ? c.dist : 0, cell: c ? c.i + "," + c.j : "", sw: SW, r: 5, L: 0.8, market: true }); P.blocks.push(b); (P.plazas = P.plazas || []).push({ x0: b.x0 + SW, x1: b.x1 - SW, z0: b.z0 + SW, z1: b.z1 - SW, dist: b.dist, market: true });
    // the walks: one round each hall, their corners in line across the passage and the square
    const xa = b.x0 + SW / 2, xb = b.x1 - SW / 2, za = b.z0 + SW / 2, zb = b.z1 - SW / 2, xm = (xa + xb) / 2, W = P.walks = [];
    for (const v of [[za, za + HALL], [zb - HALL, zb]]) for (const u of [[xa, xm - PASS / 2], [xm + PASS / 2, xb]]) W.push({ x0: u[0], x1: u[1], z0: v[0], z1: v[1], hw: HW, use: "market", stands: [] });
    const zq = (W[0].z1 + W[2].z0) / 2; for (const w of [W[0], W[1]]) for (const f of [0.22, 0.5, 0.78]) P.trees.push({ x: Math.round((w.x0 + (w.x1 - w.x0) * f) * 10) / 10, z: zq, s: 0.95, k: "plaza" });
    const M = P.market = { block: b, walks: W, xm: xm, zq: zq, stalls: [] };
    // the stalls: two to a front. The north halls have City Hall's lawn at their backs and stand open to the square only
    let k = 0; W.forEach(function (w, i) { const x0 = w.x0 + INSET, x1 = w.x1 - INSET; for (const s of i < 2 ? [1] : [-1, 1]) for (const f of [0.25, 0.75]) { const T = STALLS[k++]; const q = { t: T, cx: x0 + (x1 - x0) * f, zf: s > 0 ? w.z1 - INSET : w.z0 + INSET, s: s, half: (x1 - x0) / 4 }; M.stalls.push(q); w.stands.push({ x: q.cx, z: q.zf, shop: T.kind === "food" ? "food" : "shop" }); } });
    return M;
  }
  const STALLS = [
    { name: "Portside Fish", kind: "food", look: "fish", who: "Tomas Vrede", bg: "#1d3f5a" }, { name: "Halloran Fruit and Veg", kind: "store", look: "fruit", who: "Nora Halloran", bg: "#2c5a2a" },
    { name: "Dragan's Meat", kind: "food", look: "meat", who: "Dragan Petrov", bg: "#6a1c1c" }, { name: "Morning Bread", kind: "food", look: "bread", who: "Ada Osei", bg: "#6a4a1c" },
    { name: "Rosa's Kitchen", kind: "food", look: "hot", who: "Rosa Medina", bg: "#8a3a16" }, { name: "Square Grocer", kind: "store", look: "tins", who: "Yusuf Demir", bg: "#2a4a5a" },
    { name: "Brookside Tools", kind: "hardware", look: "tools", who: "Walt Brennan", bg: "#3a3f44" }, { name: "Harbor Shades", kind: "eyewear", look: "shades", who: "Lena Fuchs", bg: "#1c1c22" },
    { name: "Noodle Counter", kind: "food", look: "hot", who: "Minh Tran", bg: "#7a1f1f" }, { name: "Coffee and Pie", kind: "food", look: "bread", who: "Gail Porter", bg: "#4a2c1a" },
    { name: "West Side Streetwear", kind: "clothing", look: "clothes", who: "Andre Bell", bg: "#2a2a52" }, { name: "Phones and Repairs", kind: "electronics", look: "phones", who: "Priya Nair", bg: "#14505a" },
  ];
  const HOURS = { food: [6, 23], shop: [7, 21] };

  // boxes and lumps of any colour in one mesh
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  /* WHAT THE LAMPS THROW ON ONE PIECE, a number for each corner, kept in its uv
     (nothing here wears a picture): how much light arrives at the piece, and
     from where, then each corner by the way it faces. */
  const V = { lamps: [] };
  function bake(g) {
    const p = g.attributes.position, m = g.attributes.normal, u = g.attributes.uv, n = p.count; if (!m || !u || !V.lamps.length) return;
    let cx = 0, cy = 0, cz = 0; for (let i = 0; i < n; i++) { cx += p.getX(i); cy += p.getY(i); cz += p.getZ(i); } cx /= n; cy /= n; cz /= n;
    let e = 0, ex = 0, ey = 0, ez = 0; for (const l of V.lamps) { const dx = l[0] - cx, dy = l[1] - cy, dz = l[2] - cz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 144) continue; const a = l[3] / (1 + d2 / 7), d = Math.sqrt(d2) || 1; e += a; ex += a * dx / d; ey += a * dy / d; ez += a * dz / d; }
    for (let i = 0; i < n; i++) { const y = m.getY(i), sky = y > 0.3 && p.getY(i) > 3.7; u.setXY(i, sky ? 0 : Math.min(1, 0.14 * e + 0.86 * Math.max(0, m.getX(i) * ex + y * ey + m.getZ(i) * ez)), 0); }      // (the top of a roof has none of it)
  }
  function sheet() {
    const L = [], add = function (g, hex) { bake(g); const n = g.attributes.position.count, c = new Float32Array(n * 3), r = lin(hex >> 16 & 255), v = lin(hex >> 8 & 255), b = lin(hex & 255); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = v; c[i * 3 + 2] = b; } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); L.push(g); };
    return { box: function (hex, x, y, z, w, h, d, rx, rz) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); add(g, hex); },
      lump: function (hex, x, y, z, rx, ry, rz, turn) { const g = new THREE.SphereGeometry(1, 6, 4); g.scale(rx, ry, rz); if (turn) g.rotateY(turn); g.translate(x, y, z); add(g, hex); },
      tube: function (hex, x, y, z, r0, r1, h, n) { const g = new THREE.CylinderGeometry(r1, r0, h, n || 10); g.translate(x, y, z); add(g, hex); },
      tri: function (hex, a, b, c) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([].concat(a, b, c, a, c, b), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(12), 2)); g.setIndex([0, 1, 2, 3, 4, 5]); g.computeVertexNormals(); add(g, hex); },
      done: function (root, name, mat) { const U = THREE.BufferGeometryUtils, mg = U && (U.mergeGeometries || U.mergeBufferGeometries), g = mg && L.length ? mg(L) : null; if (!g) return null; const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); g.computeBoundingSphere(); root.add(m); return m; } };
  }
  const FRUIT = [0xb8322a, 0xe08a26, 0xe6c93a, 0x7ea83a, 0xc4412e, 0x5b3560, 0xa9c57a, 0xd8b23c, 0x8c2f3f, 0x4f7d32], CLOTH = [0x22262e, 0x9a2f2f, 0x2f4a7a, 0xd8d4c8, 0x3f6a4a, 0xc98a2c, 0x6a4a7a, 0x7a7f86];
  const S = { food: null, shop: null, foodCover: null, shopCover: null, lamp: null, x: 0, z: 0, glow: { value: 0 }, boards: [], bulbs: [], over: [], pools: null, floor: [], root: null, on: false };
  const WARM = 0xffc27a;

  function build(city) {
    S.food = S.shop = S.foodCover = S.shopCover = S.lamp = S.pools = null; S.boards = []; S.bulbs = []; S.over = []; S.floor = []; S.on = false; S.glow.value = 0; V.lamps = [];
    const rec = (CBZ.metroCities || []).find(function (m) { return m && m.plan && m.plan.market; }), K = CBZ.harbourKit; if (!rec || !K || !city || !city.root) return;
    const M = rec.plan.market, root = city.root, A = sheet(), goods = { food: sheet(), shop: sheet() }, cover = { food: sheet(), shop: sheet() }, L = sheet(), lite = CBZ.facadeLite ? CBZ.facadeLite() : false, H = K.begin(root), boards = [], STEEL = 0x24463a, WOOD = 0x8a6a48, DARK = 0x4c3826, ZINC = 0x8d979b, BRICK = 0x8a4d3a, STONE = 0xb3a994;
    // where the light comes from: [x, y, z, how strong]. The tubes under the roofs, three globes along every front, the strings over the square, the lantern
    M.walks.forEach(function (w) { const x0 = w.x0 + INSET, len = w.x1 - w.x0 - 2 * INSET, zc = (w.z0 + w.z1) / 2, dep = w.z1 - w.z0 - 2 * INSET; for (let k = 0; k < 4; k++) for (const e of [-1, 1]) V.lamps.push([x0 + (k + 0.5) * len / 4, 3.2, zc + e * dep * 0.3, 1.3]); });
    for (const q of M.stalls) for (const a of [-6, 0, 6]) V.lamps.push([q.cx + a, 3.0, q.zf + q.s * 0.75, 1.1]);
    for (const w of [M.walks[0], M.walks[1]]) for (const f of [0.12, 0.5, 0.88]) for (const e of [-6, 0, 6]) V.lamps.push([w.x0 + (w.x1 - w.x0) * f, 3.7, M.zq + e, 0.7]); V.lamps.push([M.xm, 5.6, M.zq, 0.9]);
    const solid = function (x0, x1, z0, z1, y1) { H.solid(x0, z0, x1, z1, y1); };
    // ---- the halls
    M.walks.forEach(function (w, i) {
      const x0 = w.x0 + INSET, x1 = w.x1 - INSET, z0 = w.z0 + INSET, z1 = w.z1 - INSET, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2, len = x1 - x0, dep = z1 - z0, north = i < 2, half = dep / 2 + 1.5, t = 0.36;
      for (const e of [-1, 1]) { const run = half - 0.9, l = run / Math.cos(t); A.box(ZINC, xc, 4.05 + Math.tan(t) * run / 2, zc + e * (0.9 + run / 2), len + 2.6, 0.12, l, e * t); A.box(STEEL, xc, 3.92, zc + e * (half - 0.12), len + 2.6, 0.26, 0.12); A.box(STEEL, xc, 3.78, zc + e * (dep / 2 - 0.2), len, 0.24, 0.2); A.box(0xdfe4dc, xc, 4.35 + Math.tan(t) * run, zc + e * 0.86, len - 2, 0.7, 0.05); A.box(ZINC, xc, 4.86 + Math.tan(t) * run, zc + e * 0.56, len - 1.2, 0.08, 1.24, e * 0.3); }
      const ridge = 4.05 + Math.tan(t) * (half - 0.9); for (const e of [-1, 1]) { const x = xc + e * (len / 2 + 0.2); A.tri(0xd9cfb4, [x, 3.95, zc - half + 0.3], [x, 3.95, zc + half - 0.3], [x, ridge + 0.55, zc]); A.box(STEEL, x, 3.86, zc, 0.16, 0.24, half * 2 - 0.4); }
      if (north) { A.box(BRICK, xc, 1.7 + G, z0 + 0.15, len, 3.4, 0.3); solid(x0, x1, z0, z0 + 0.3, 3.5); for (let k = 0; k < 6; k++) { const x = x0 + (k + 0.5) * len / 6; A.box(k % 3 === 1 ? 0x6f7a7e : 0x2f3a3a, x, k % 3 === 1 ? 1.4 + G : 2.75, z0 - 0.02, k % 3 === 1 ? 2.8 : 2.2, k % 3 === 1 ? 2.8 : 0.7, 0.08); } for (let k = 0; k < (lite ? 6 : 16); k++) A.box([0x9a7a52, 0x6a7f5a, 0x7a5a3c][k % 3], x0 + 2 + k * (len - 4) / (lite ? 6 : 16), G + 0.3 + (k % 4 === 1 ? 0.6 : 0), z0 + 1.0 + (k % 2) * 0.8, 1.0, 0.6, 0.7); }
      else { A.box(DARK, xc, 1.4 + G, zc, len, 2.8, 0.16); solid(x0, x1, zc - 0.1, zc + 0.1, 3); }
      for (const f of [0, 0.5, 1]) { const x = Math.min(x1 - 0.1, Math.max(x0 + 0.1, x0 + len * f)); for (const e of north ? [1] : [-1, 1]) { const za = zc + e * (dep / 2 - 1.8), zb = north ? z0 + 0.3 : zc; A.box(0xc9bd9c, x, 1.25 + G, (za + zb) / 2, 0.12, 2.5, Math.abs(za - zb)); solid(x - 0.08, x + 0.08, Math.min(za, zb), Math.max(za, zb), 2.7); A.box(STEEL, x, 1.95 + G, zc + e * (dep / 2 - 0.2), 0.2, 3.7, 0.2); solid(x - 0.12, x + 0.12, zc + e * (dep / 2 - 0.2) - 0.12, zc + e * (dep / 2 - 0.2) + 0.12, 3.8); } }
      for (let k = 0; k < 4; k++) for (const e of [-1, 1]) L.box(0xffd9a0, x0 + (k + 0.5) * len / 4, 3.3, zc + e * dep * 0.3, 0.9, 0.07, 0.22);
    });
    // ---- the stalls. a: along the front from its middle, d: in from the front, y: up from the paving
    for (const q of M.stalls) {
      for (const a of [-6, 0, 6]) { const x = q.cx + a, z = q.zf + q.s * 0.42; L.lump(0xffe2b4, x, 2.98, z, 0.13, 0.13, 0.13); A.box(0x1c1c1c, x, 3.38, z, 0.03, 0.6, 0.03); S.bulbs.push({ x: x, y: 2.98, z: z, c: WARM, s: 0.75, g: 5, f: 2.5 }); }
      S.over.push({ x: q.cx, y: 3.0, z: q.zf + q.s * 1.1, kind: "lamp", ref: { broken: false }, hex: WARM, k: 0.55 }); S.floor.push({ x: q.cx, y: G + 0.02, z: q.zf + q.s * 1.9, ry: 0, sx: 19, sz: 9, color: WARM, k: 0.55, nz: 0, h: 4.2 });
      const T = q.t, g = T.kind === "food" ? "food" : "shop", B = goods[g], V = cover[g], P = function (a, d) { return [q.cx + a, q.zf - q.s * d]; }, end = q.half - 0.8, n = lite ? 5 : 9, hs = function (k, m) { return CBZ.hash01 ? CBZ.hash01(q.cx + k, q.zf, m) : 0.5; };
      const bx = function (U, c, a, d, y, w, h, dp, rx) { const p = P(a, d); U.box(c, p[0], y + G, p[1], w, h, dp, rx ? -q.s * rx : 0); }, lp = function (c, a, d, y, rx, ry, rz, turn) { const p = P(a, d); B.lump(c, p[0], y + G, p[1], rx, ry, rz, turn); };
      const slab = function (a0, a1, d0, d1, y1) { const p = P(a0, d0), r = P(a1, d1); solid(Math.min(p[0], r[0]), Math.max(p[0], r[0]), Math.min(p[1], r[1]), Math.max(p[1], r[1]), y1 + G); };
      // the counter, the till, the shelf behind, the board over it all
      bx(A, WOOD, 0, 0.42, 0.5, 3.4, 1.0, 0.8); bx(A, 0xd9d3c2, 0, 0.4, 1.02, 3.6, 0.06, 0.95); slab(-1.7, 1.7, 0, 0.82, 1.05); bx(A, 0x2b2f33, 1.0, 0.5, 1.2, 0.42, 0.3, 0.4); bx(A, 0x7fa08a, 1.0, 0.68, 1.42, 0.3, 0.2, 0.05); bx(A, DARK, 0, 3.7, 1.0, 5.4, 2.0, 0.4); slab(-2.7, 2.7, 3.5, 3.9, 2.0);
      { const p = P(0, -0.02); boards.push({ t: T.name.toUpperCase(), x: p[0], y: 3.32, z: p[1] + q.s * 0.06, r: q.s > 0 ? 0 : Math.PI, w: Math.min(9, 2.4 + T.name.length * 0.3), h: 0.62, bg: T.bg, fg: "#f3e8cd" }); bx(A, DARK, 0, 0.06, 3.14, Math.min(9.2, 2.6 + T.name.length * 0.3), 0.72, 0.08); }
      for (const e of [-1, 1]) {
        const a0 = 2.9, w = end - a0, am = e * (a0 + w / 2), at = function (k, m) { return e * (a0 + (k + 0.5) * w / m); }; slab(e * a0, e * end, 0, 1.5, 1.05);
        bx(V, [0x3d5a6e, 0x4d6048, 0x6e6a5c][(q.cx * 7 | 0) & 1 ? 0 : g === "food" ? 1 : 2], am, 0.8, 0.72, w + 0.1, 1.3, 1.62); bx(V, 0x2b2f2f, am, -0.03, 0.4, w + 0.12, 0.05, 0.05);
        if (T.look === "clothes") { for (const r of [0.35, 1.25]) { bx(A, 0x9aa0a4, am, r, 1.62, w, 0.05, 0.05); for (const o of [-1, 1]) bx(A, 0x9aa0a4, am + o * w / 2, r, 0.8, 0.05, 1.6, 0.05); for (let k = 0; k < n * 4; k++) bx(B, CLOTH[(hs(k, 3 + r) * 8) | 0], at(k, n * 4), r, 1.16, 0.07, 0.82 + 0.16 * hs(k, 5), 0.52); } continue; }
        for (let r = 0; r < 3; r++) bx(A, r ? WOOD : DARK, am, 0.25 + r * 0.5, 0.24 + r * 0.13, w, 0.48 + r * 0.26, 0.5);      // three steps up from the front
        for (let r = 0; r < 3; r++) { const y = 0.48 + r * 0.26, d = 0.25 + r * 0.5; for (let k = 0; k < n; k++) { const a = at(k, n), cw = w / n - 0.06, h = hs(k + r * 17 + e * 5, 2);
          if (T.look === "fruit") { const c = FRUIT[(k + r * 3 + (e > 0 ? 5 : 0)) % 10]; bx(B, 0xa98557, a, d, y + 0.07, cw, 0.14, 0.46); for (let i = 0; i < (lite ? 3 : 8); i++) lp(c, a + ((i % 4) - 1.5) * cw * 0.23, d + (i < 4 ? -0.11 : 0.11), y + 0.17 + 0.03 * hs(i + k, 7), cw * 0.13, 0.085, 0.09); }
          else if (T.look === "fish") { bx(B, r === 2 ? 0xc7d3d6 : 0xe9f1f2, a, d, y + 0.06, w / n, 0.12, 0.5); for (let i = 0; i < (lite ? 1 : 3); i++) lp([0x8fa1ab, 0xc98a7a, 0x5f7480, 0xb7c1c4][(k + i + r) % 4], a + (i - 1) * cw * 0.3, d, y + 0.15, 0.07, 0.05, 0.21, (h - 0.5) * 0.7); }
          else if (T.look === "meat") { bx(B, 0xdde2e2, a, d, y + 0.04, cw, 0.08, 0.46); for (let i = 0; i < 2; i++) bx(B, [0x9c2f2c, 0xb4524a, 0x7a2320][(k + i + r) % 3], a + (i - 0.5) * cw * 0.45, d, y + 0.12, cw * 0.36, 0.09, 0.32); }
          else if (T.look === "bread") { bx(B, 0x9a7448, a, d, y + 0.05, cw, 0.1, 0.46); for (let i = 0; i < (lite ? 1 : 3); i++) lp([0xc48a48, 0xa8692f, 0xdcb06a][(k + r) % 3], a + (i - 1) * cw * 0.3, d, y + 0.15, cw * 0.15, 0.085, 0.2, h * 0.5); }
          else if (T.look === "hot") { const p = P(a, d); if (r === 2) { B.tube(0x8d9499, p[0], y + 0.2 + G, p[1], 0.24, 0.24, 0.36); B.tube([0xb5562a, 0xd9a441, 0x7a4a24][k % 3], p[0], y + 0.39 + G, p[1], 0.21, 0.21, 0.02); } else if (r === 1) { bx(B, 0x5a5f63, a, d, y + 0.05, cw, 0.08, 0.44); for (let i = 0; i < 3; i++) lp([0xb0602c, 0x8a4420, 0xd29a4a][(k + i) % 3], a + (i - 1) * cw * 0.28, d, y + 0.12, 0.07, 0.05, 0.16); } else for (let i = 0; i < 3; i++) B.tube(0xe8e2d2, p[0] + (i - 1) * cw * 0.3, y + 0.05 + 0.04 * (k % 3) + G, p[1], 0.07, 0.1, 0.1 + 0.08 * (k % 3), 8); }
          else if (T.look === "tins") { for (let i = 0; i < 2; i++) for (let j = 0; j < 1 + ((k + r + i) % 2); j++) bx(B, [0xb8322a, 0x2f5a8a, 0xd9b23a, 0x3f7a4a, 0xd8d4c8][(k * 3 + r + i) % 5], a + (i - 0.5) * cw * 0.48, d, y + 0.13 + j * 0.24, cw * 0.4, 0.23, 0.3); }
          else if (T.look === "tools") { if ((k + r) % 3) { bx(B, [0x8a2f22, 0x44505a, 0xc79a2c][(k + r) % 3], a, d, y + 0.1, cw * 0.86, 0.2, 0.36); bx(B, 0x9aa0a4, a, d, y + 0.23, cw * 0.4, 0.05, 0.05); } else { const p = P(a, d); for (let i = 0; i < 2; i++) B.tube([0xd8d4c8, 0x9fb0b8][i], p[0] + (i - 0.5) * cw * 0.45, y + 0.12 + G, p[1], 0.11, 0.11, 0.24, 9); } }
          else if (T.look === "shades") { bx(B, 0xe9e4d8, a, d, y + 0.06, cw, 0.04, 0.46, 0.25); for (let i = 0; i < 3; i++) for (const o of [-1, 1]) bx(B, [0x15161a, 0x4a2c1a, 0x1f3a4a, 0x6a1f2a][(k + i + r) % 4], a + (i - 1) * cw * 0.3 + o * 0.035, d - 0.02, y + 0.11, 0.055, 0.045, 0.03); }
          else { bx(B, 0x23272c, a, d, y + 0.05, cw, 0.1, 0.46); for (let i = 0; i < 4; i++) { bx(B, [0x0f1114, 0xd8dbe0, 0x2f4a7a, 0x8a2f3f][(k + i + r) % 4], a + ((i % 2) - 0.5) * cw * 0.42, d + (i < 2 ? -0.11 : 0.11), y + 0.115, 0.13, 0.02, 0.18); } } } }
        if (T.look === "meat") { bx(A, 0x9aa0a4, am, 2.4, 2.35, w, 0.06, 0.06); for (let k = 0; k < n; k++) lp([0x9c3a34, 0xb8746a][k % 2], at(k, n), 2.4, 1.85, 0.16, 0.42, 0.12); }
        if (T.look === "tools") { bx(A, 0xb79a6c, am, 2.6, 1.6, w, 1.3, 0.05); for (let k = 0; k < n * 2; k++) bx(B, k % 2 ? 0x8a8f94 : 0x9a5a2a, at(k, n * 2), 2.54, 1.3 + 0.5 * hs(k, 4), 0.08, 0.4, 0.05); }
      }
    }
    // ---- the square: the stone in the middle, tables under the trees, benches along the walks, posts that keep cars out
    const xm = M.xm, zq = M.zq, w0 = M.walks[0], w2 = M.walks[2], X0 = w0.x0, X1 = M.walks[1].x1;
    for (let k = 0; k < 3; k++) A.tube(STONE, xm, G + 0.12 + k * 0.24, zq, 2.0 - k * 0.45, 2.0 - k * 0.45, 0.24, 8); A.box(STONE, xm, 1.5, zq, 0.9, 1.3, 0.9); A.tube(STONE, xm, 3.6, zq, 0.24, 0.17, 3.1, 8); A.box(STEEL, xm, 5.3, zq, 0.7, 0.1, 0.7); A.box(STEEL, xm, 5.95, zq, 0.8, 0.12, 0.8); L.box(0xffe0b0, xm, 5.6, zq, 0.5, 0.52, 0.5); solid(xm - 1.6, xm + 1.6, zq - 1.6, zq + 1.6, 1.0); solid(xm - 0.45, xm + 0.45, zq - 0.45, zq + 0.45, 5);
    const seat = function (x, z, f) { if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(x, G, z, f, "bench", null, { cushion: 0.46 }); };
    for (const w of [M.walks[0], M.walks[1]]) { const l = w.x1 - w.x0; for (const f of [0.1, 0.36, 0.64, 0.9]) for (const e of lite ? [1] : [-1, 1]) { const x = w.x0 + l * f, z = zq + e * 3.4; A.box(WOOD, x, G + 0.75, z, 2.2, 0.07, 0.85); A.box(DARK, x, G + 0.37, z, 1.6, 0.7, 0.12); solid(x - 1.1, x + 1.1, z - 0.42, z + 0.42, 0.95); for (const o of [-1, 1]) { A.box(WOOD, x, G + 0.44, z + o * 0.85, 2.2, 0.06, 0.32); A.box(DARK, x, G + 0.21, z + o * 0.85, 1.8, 0.4, 0.08); seat(x - 0.5, z + o * 0.85, o > 0 ? Math.PI : 0); } } }
    for (const w of [M.walks[0], M.walks[1]]) for (const f of [0.28, 0.72]) for (const e of [-1, 1]) { const x = w.x0 + (w.x1 - w.x0) * f, z = e < 0 ? w0.z1 + 2.25 : w2.z0 - 2.25; A.box(WOOD, x, G + 0.45, z, 2.0, 0.07, 0.5); A.box(WOOD, x, G + 0.8, z - e * 0.24, 2.0, 0.34, 0.05); A.box(STEEL, x, G + 0.22, z, 1.7, 0.42, 0.08); solid(x - 1, x + 1, z - 0.26, z + 0.26, 0.9); seat(x, z, e < 0 ? Math.PI : 0); }
    for (const x of [X0 + 1.9, X1 - 1.9]) for (let z = w0.z1 + 2.2; z < w2.z0 - 1.6; z += 2.4) { A.tube(STEEL, x, G + 0.45, z, 0.1, 0.1, 0.9, 8); solid(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 1.05); }
    for (const e of [-1, 1]) { const x = xm + e * 7.5, c = [0xd86a8a, 0xe8c53a, 0xf0ece0, 0xb0402f, 0x8a5ab0]; A.box(WOOD, x, G + 0.7, zq, 2.4, 0.3, 1.2); for (const o of [-1, 1]) { A.tube(DARK, x + o * 0.8, G + 0.3, zq + 0.55, 0.3, 0.3, 0.08, 10); A.box(DARK, x + o * 0.9, G + 0.3, zq - 0.5, 0.08, 0.6, 0.08); } solid(x - 1.2, x + 1.2, zq - 0.6, zq + 0.6, 1.0); for (let k = 0; k < (lite ? 8 : 20); k++) { const a = -1.0 + (k % 5) * 0.5, d = -0.42 + ((k / 5) | 0) * 0.28; goods.shop.lump(c[(k * 3 + (e > 0 ? 1 : 0)) % 5], x + a, G + 1.12, zq + d, 0.17, 0.15, 0.13); goods.shop.box(0x4f7d32, x + a, G + 0.94, zq + d, 0.2, 0.2, 0.18); } cover.shop.box(0x4d6048, x, G + 1.0, zq, 2.5, 0.34, 1.3); }
    // ---- the name over the way in from the street and on the avenue's side; the bulbs strung over the square
    { const z = w2.z1 - INSET - 0.6, half = PASS / 2 + INSET; A.box(STEEL, xm, 4.35, z, half * 2, 0.14, 0.14); A.box(STEEL, xm, 5.35, z, half * 2, 0.14, 0.14); A.box(DARK, xm, 4.85, z, half * 2 - 2.75, 0.86, 0.1);      /* (between the two roofs, whose eaves come 1.3 m out past the halls: the board ran through both) */ for (const e of [-1, 1]) boards.push({ t: "MARKET SQUARE", x: xm, y: 4.85, z: z + e * 0.07, r: e > 0 ? 0 : Math.PI, w: half * 2 - 2.95, h: 0.8, bg: "#1f3d33", fg: "#f3e2b4" }); }
    for (const w of [M.walks[0], M.walks[2]]) { const z = (w.z0 + w.z1) / 2, x = w.x0 + INSET - 0.32; boards.push({ t: "MARKET SQUARE", x: x - 0.02, y: 4.55, z: z, r: -Math.PI / 2, w: 6.4, h: 0.72, bg: "#1f3d33", fg: "#f3e2b4" }); }
    for (let k = 0; k < 9; k++) { const x = X0 + 4 + k * (X1 - X0 - 8) / 8, za = w0.z1 - 0.3, zb = w2.z0 + 0.3, n = lite ? 9 : 17; if (Math.abs(x - xm) < 3) continue; for (let i = 0; i <= n; i++) { const f = i / n, y = 4.0 - 0.9 * 4 * f * (1 - f) * 0.5; L.box(0xffd9a0, x, y, za + (zb - za) * f, 0.1, 0.13, 0.1); S.bulbs.push({ x: x, y: y, z: za + (zb - za) * f, c: WARM, s: 0.5, g: 4, f: 2.5 }); } for (let i = 0; i < 6; i++) { const f0 = i / 6, f1 = (i + 1) / 6, y0 = 4.08 - 1.8 * f0 * (1 - f0), y1 = 4.08 - 1.8 * f1 * (1 - f1), l = (zb - za) / 6; A.box(0x1c1c1c, x, (y0 + y1) / 2, za + (zb - za) * (f0 + f1) / 2, 0.025, 0.025, Math.hypot(l, y1 - y0), -Math.atan2(y1 - y0, l)); } }
    // ---- to the scene
    for (const w of [M.walks[0], M.walks[1]]) for (const f of [0.25, 0.75]) { const x = w.x0 + (w.x1 - w.x0) * f; S.over.push({ x: x, y: 3.9, z: M.zq, kind: "lamp", ref: { broken: false }, hex: WARM, k: 0.65 }); S.floor.push({ x: x, y: G + 0.02, z: M.zq, ry: 0, sx: 24, sz: 20, color: WARM, k: 0.4, nz: 0, h: 6 }); }
    S.over.push({ x: xm, y: 5.2, z: zq, kind: "lamp", ref: { broken: false }, hex: WARM, k: 0.9 }); S.floor.push({ x: xm, y: G + 0.02, z: zq, ry: 0, sx: 18, sz: 18, color: WARM, k: 0.5, nz: 0, h: 5 }); S.bulbs.push({ x: xm, y: 5.6, z: zq, c: WARM, s: 1.6, g: 8, f: 4 });
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true }), lamp = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffc070, emissiveIntensity: 0 });
    A.done(root, "market-halls", paint); S.food = goods.food.done(root, "market-goods-food", paint); S.shop = goods.shop.done(root, "market-goods", paint); S.foodCover = cover.food.done(root, "market-covers-food", paint); S.shopCover = cover.shop.done(root, "market-covers", paint); const lm = L.done(root, "market-lamps", lamp); if (lm) lm.castShadow = false; S.lamp = lamp; S.x = xm; S.z = zq;
    // (the baked light: the surface's own colour, under a warm lamp, by the number in its uv)
    paint.onBeforeCompile = function (sh) {
      sh.uniforms.uMarket = S.glow;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vMarket;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vMarket = uv.x;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vMarket;\nuniform float uMarket;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.74, 0.47 ) * ( vMarket * uMarket );");
    };
    paint.customProgramCacheKey = function () { return "market-lamplight"; };
    const half = Math.ceil(boards.length / 2); for (const m of [K.words(root, boards.slice(0, half), "market-boards-1"), K.words(root, boards.slice(half), "market-boards-2")]) if (m && m.material && m.material.map) { m.material.emissiveMap = m.material.map; m.material.emissive = new THREE.Color(0xffe6c0); m.material.emissiveIntensity = 0; S.boards.push(m.material); }
    S.root = root;
    // ---- the businesses (the contract of city/shops.js and the keepers of city/peds.js; a lot with a `plan` and no drive gets no driveway and no pavement of its own)
    city.lots = city.lots || []; city.shopLots = city.shopLots || [];
    for (const q of M.stalls) {
      const T = q.t, at = function (d) { return q.zf - q.s * d; }, sign = parseInt(T.bg.slice(1), 16);
      const lot = { cx: q.cx, cz: at(0.8), w: q.half * 2 - 1, d: 6.8, kind: T.kind, district: "cityborough", market: true, plan: { use: "market", drive: false },
        building: { name: T.name, sign: sign, shop: { kind: T.kind, name: T.name, sign: sign }, door: { x: q.cx, z: at(-2.6), nx: 0, nz: q.s }, vendorSpot: { x: q.cx, z: at(1.5), face: q.s > 0 ? 0 : Math.PI }, counterFront: { x: q.cx, z: at(-0.65) }, owner: { type: "business", id: null, name: T.who, buyable: true, _acct: { cash: 900 } } } };
      city.lots.push(lot); city.shopLots.push(lot);
    }
    (CBZ.harbourViews = CBZ.harbourViews || {}).cityborough = [X0 + 7, 1.8, w0.z1 + 2.6, X0 + 34, 1.5, w0.z1 - 0.6];
    S.mid = { x: xm, y: G, z: zq, r: (X1 - X0) / 2 + 4, h: 4 }; S.h = null;
    CBZ._marketSquare = { block: M.block, stalls: M.stalls.length, middle: [xm, zq] };
    hours();
  }
  function hours() {
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12, lit = Math.max(0, Math.min(1, CBZ.litAmount == null ? CBZ.nightAmount || 0 : CBZ.litAmount)), open = h >= 5 && h < 23.5, on = open && lit > 0.03;
    // laid out and covered up where nobody looks on (at once when the clock itself was put on: he slept)
    const cut = S.h == null || Math.abs(h - S.h) > 0.5; S.h = h; let free = cut || !CBZ.unseen ? true : null;
    for (const k of ["food", "shop"]) {
      const on = h >= HOURS[k][0] && h < HOURS[k][1], A = S[k], B = S[k + "Cover"]; if ((!A || A.visible === on) && (!B || B.visible === !on)) continue;
      if (free == null) free = CBZ.unseen(S.mid); if (!free) break; if (A) A.visible = on; if (B) B.visible = !on;
    }
    if (!S.lamp) return;
    S.lamp.emissiveIntensity = lit * (open ? 1.25 : 0.12); S.glow.value = lit * (open ? 1.1 : 0.06); for (const m of S.boards) m.emissiveIntensity = lit * (open ? 0.6 : 0.03);
    const A = CBZ.city && CBZ.city.arena, C = A && A._lightCandidates, LL = CBZ.lodLights, HW = CBZ.streetHW;
    if (C && S.over.length && (C.indexOf(S.over[0]) >= 0) !== on) { if (on) C.push.apply(C, S.over); else for (const q of S.over) { const i = C.indexOf(q); if (i >= 0) C.splice(i, 1); } }
    S.on = on; if (LL && LL.count && (LL.count("market-bulbs") > 0) !== on) { if (on) LL.lights("market-bulbs", S.bulbs); else LL.drop("market-bulbs"); }
    if (on && !S.pools && HW && HW.lightPools && S.root) { S.pools = HW.lightPools(S.floor); if (S.pools) { S.pools.name = "market-light-pools"; S.pools.addTo(S.root); } }
    if (S.pools) { HW.setPoolIntensity(S.pools, on ? lit * 0.9 : 0); HW.cullSets([S.pools], CBZ.camera && CBZ.camera.position); }
  }
  let wait = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) { if (!S.lamp || (wait -= dt || 0) > 0) return; wait = 0.5; hours(); });
  CBZ.addLandmass(build, 43.5);
  CBZ.marketSquare = { plan: plan, state: S };
})();
