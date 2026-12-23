/* ============================================================
   city/farm_town_works.js — WHAT TWO OF THE FARM TOWNS LIVE ON.

   Of the five towns of the farm country (worldplan.js TOWNS) two were copies of
   two others. They have their own trades now (minicities.js grainTemplate); this
   is what one sees of them from the road:

     KESH JUNCTION, the border post on the Kesh Road: a customs canopy over both
     lanes with a booth to each, a bar across each lane that goes up for whoever
     comes and down behind him, the customs house, the two flags, and the
     lorries waiting on the verge for their papers.

     COYLE SIDING, the stockyard at the end of the siding, past the silos: four
     pens with cattle and sheep in them, a ramp up to a slatted stock car on the
     rails, troughs, hay, and the board that says when the sale is.

   The meshes are the TOWN's: city/minicities.js calls CBZ.townExtras[id] at the
   end of the town's own build, so they come and go with it. The land under them
   is said at every start by the small builder at the bottom (no geometry).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;
  function flat(hex) { const f = function (v) { v /= 255; return Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 255); }; return (f((hex >> 16) & 255) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255); }
  const C = { conc: flat(0x8f8b82), steel: flat(0x4a5157), white: flat(0xe3dfd2), teal: flat(0x1f6f7b), wall: flat(0xc7a877), wallDk: flat(0x9a7d56), glass: flat(0x26333c), red: flat(0xa5342a), gravel: flat(0x6e675c), tyre: flat(0x1b1c1e), blue: flat(0x2c4f7c), cream: flat(0xd8cda8), wood: flat(0x8a6a48), woodDk: flat(0x5f4631), hay: flat(0xc9a84e), mud: flat(0x5b4a38), tin: flat(0x9aa3a6), water: flat(0x4b7f8c), box: flat(0x7a3b28) };
  const TOWNS = {}; for (const t of (CBZ.worldPlan && CBZ.worldPlan.towns) || []) TOWNS[t.id] = t;
  // the Kesh Road leaves the highway (x 7050) and runs east along one z: off the plan's own route
  function keshRoad() { for (const r of (CBZ.worldPlan && CBZ.worldPlan.routes) || []) if (r.name === "Kesh Road" && r.pts && Math.abs(r.pts[0][1] - r.pts[1][1]) < 1) return { x0: Math.min(r.pts[0][0], r.pts[1][0]), z: r.pts[0][1] }; return null; }
  const POST_X = 200;                       // m along the Kesh Road from the highway: past the filling station and the diner
  const PEN = { u0: 178, u1: 234, v0: 42, v1: 76, ramp: 206 };       // along the highway from the town's link, and away from its centreline

  const B = { arms: [], x: 0, z: 0, t: 0, g: null }, S = { x0: 0, x1: 0, z0: 0, z1: 0, pens: null, herd: [], g: null, at: 0 };

  function borderPost(city, T) {
    const K = CBZ.harbourKit, R = keshRoad(); if (!K || !R || !city.root) return;
    const root = city.root, H = K.begin(root), LITE = H.lite, X = R.x0 + POST_X, Z = R.z, HALF = 5.5;
    const box = function (c, x, y, z, w, h, d, r) { H.box(c, X + x, y, Z + z, w, h, d, r || 0); }, solid = function (x, z, w, d, y1) { H.solid(X + x - w / 2, Z + z - d / 2, X + x + w / 2, Z + z + d / 2, y1); };
    for (const s of [-1, 1]) {      // a paved strip either side of the road, the columns, a booth to each lane
      box(C.conc, 0, 0.05, s * (HALF + 3.6), 20, 0.1, 7); for (const x of [-6, 6]) { box(C.steel, x, 2.8, s * 9.0, 0.42, 5.6, 0.42); box(C.conc, x, 0.35, s * 9.0, 0.9, 0.7, 0.9); solid(x, s * 9.0, 0.9, 0.9, 5.6); }
      const z = s * 6.9; box(C.conc, 0, 0.18, z, 4.4, 0.36, 2.2); box(C.white, 0, 0.86, z, 3.4, 1.0, 1.7); box(C.glass, 0, 1.86, z, 3.3, 1.0, 1.6); for (const x of [-1.66, 1.66]) for (const d of [-0.8, 0.8]) box(C.steel, x, 1.86, z + d, 0.1, 1.0, 0.1); box(C.white, 0, 2.5, z, 3.4, 0.28, 1.7); box(C.teal, 0, 2.72, z, 4.0, 0.16, 2.3); box(C.steel, 0.4, 1.42, z - s * 0.98, 1.1, 0.06, 0.28); solid(0, z, 4.4, 2.2, 2.7);
      for (const x of [-9, 9]) { box(C.red, x, 0.45, s * (HALF + 0.7), 0.3, 0.9, 0.3); box(C.white, x, 0.98, s * (HALF + 0.7), 0.32, 0.16, 0.32); solid(x, s * (HALF + 0.7), 0.4, 0.4, 1); }
    }
    box(C.teal, 0, 5.85, 0, 15.6, 0.7, 20.6); box(C.white, 0, 5.46, 0, 15.0, 0.1, 20.0); box(C.tin, 0, 6.26, 0, 15.2, 0.12, 20.2); for (const x of [-4, 0, 4]) box(C.white, x, 5.36, 0, 0.3, 0.1, 15);
    // ---- the customs house, on the north side
    { const z = -19.5, w = 16, d = 8; box(C.wall, 1, 2.1, z, w, 4.2, d); box(C.wallDk, 1, 0.3, z, w + 0.2, 0.6, d + 0.2); box(C.wallDk, 1, 4.35, z, w + 0.5, 0.36, d + 0.5); solid(1, z, w, d, 4.5); const f = z + d / 2;
      box(C.teal, 1, 1.15, f + 0.05, 1.7, 2.3, 0.14); box(C.white, 1, 2.42, f + 0.06, 2.0, 0.2, 0.18); box(C.teal, 1, 2.9, f + 0.8, 4.2, 0.12, 1.7); for (const x of [-0.9, 2.9]) box(C.steel, x, 1.45, f + 1.5, 0.12, 2.9, 0.12); for (const x of [-4.6, -2.4, 4.4, 6.6]) { box(C.white, x, 1.9, f + 0.04, 1.5, 1.4, 0.12); box(C.glass, x, 1.9, f + 0.09, 1.3, 1.2, 0.08); if (!LITE) for (const k of [-0.32, 0, 0.32]) box(C.steel, x + k, 1.9, f + 0.15, 0.04, 1.2, 0.04); }
      box(C.conc, 1, 0.06, -12.6, 5, 0.12, 6.0); }
    // ---- who waits: lorries nose to tail on a gravel verge, bound for Kesh
    box(C.gravel, 48, 0.04, HALF + 3.0, 62, 0.08, 5.4);
    [[26, C.cream, C.blue], [45, C.blue, C.red], [64, C.box, C.white]].forEach(function (q) {
      const x = q[0], z = HALF + 3.0; box(q[1], x - 1.6, 2.55, z, 10.4, 2.7, 2.5); box(C.tyre, x - 1.6, 1.0, z, 10.4, 0.3, 1.1); box(q[2], x + 5.4, 1.75, z, 2.1, 2.3, 2.4); box(C.glass, x + 6.42, 2.3, z, 0.1, 0.8, 2.1); for (const s of [-1, 1]) box(C.glass, x + 5.5, 2.3, z + s * 1.21, 1.1, 0.7, 0.06); box(C.steel, x + 6.5, 0.75, z, 0.24, 0.4, 2.4);
      for (const wx of [-5.6, -4.4, 2.6, 5.4]) for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.5, 0.5, 0.36, 12); g.rotateX(Math.PI / 2); g.translate(X + x + wx, 0.5, Z + z + s * 1.07); H.put(C.tyre, g); }
      if (!LITE) for (let k = 0; k < 7; k++) for (const s of [-1, 1]) box(C.steel, x - 6.4 + k * 1.6, 2.55, z + s * 1.27, 0.06, 2.6, 0.05); solid(x, z, 14.2, 2.6, 3.9);
    });
    H.flush("kesh-border-post");
    // ---- a bar across each lane, on its own post: up for whoever comes
    B.arms.length = 0; const bar = new THREE.BoxGeometry(0.12, 0.12, 5.3); bar.translate(0, 0, 2.55); const wm = CBZ.cmat ? CBZ.cmat(C.white) : new THREE.MeshLambertMaterial({ color: C.white }), rm = CBZ.cmat ? CBZ.cmat(C.red) : wm;
    for (const s of [-1, 1]) {      // (eastbound keeps the south lane, +z)
      const g = new THREE.Group(); g.position.set(X + s * 6.4, 1.05, Z + s * 5.4); g.rotation.y = s > 0 ? Math.PI : 0; const m = new THREE.Mesh(bar, wm); m.userData.moves = true; g.add(m); for (const k of [0.7, 2.2, 3.7]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.135, 0.75), rm); r.position.z = k + 0.3; r.userData.moves = true; g.add(r); }
      g.name = "border-bar"; g.userData.dynamic = true; root.add(g); B.arms.push({ g: g, x: X + s * 6.4, z: Z + s * 2.7, s: s, a: 0 });
    }
    B.g = B.arms[0].g; B.x = X; B.z = Z;
    K.words(root, [{ t: "KINGDOM OF KESH", x: X - 7.86, y: 5.86, z: Z, r: -Math.PI / 2, w: 9.6, h: 0.62, bg: "#14505a", fg: "#ffe2a0" }, { t: "REPUBLIC OF LIBERTY", x: X + 7.86, y: 5.86, z: Z, r: Math.PI / 2, w: 9.6, h: 0.62, bg: "#14505a" }, { t: "CUSTOMS HOUSE", x: X + 1, y: 3.55, z: Z - 15.42, r: 0, w: 5.2, h: 0.55, bg: "#14505a" }, { t: "ALL LORRIES STOP HERE", x: X - 9.2, y: 1.9, z: Z + 9.0, r: -Math.PI / 2, w: 2.8, h: 0.5, bg: "#d8cda8", fg: "#3a2a20" }], "kesh-border-words");
    if (CBZ.flags && CBZ.flags.pole) { try { CBZ.flags.pole(root, { x: X - 10.5, y: 0, z: Z - 11, height: 9, base: true }); CBZ.flags.pole(root, { x: X + 10.5, y: 0, z: Z - 11, height: 9, base: true, nation: "kesh" }); } catch (e) {} }
    if (CBZ.registerWorkAnchor) CBZ.registerWorkAnchor({ biome: T.id, kind: "border", role: "border guard", hires: true, x: X, z: Z, cap: 3, home: { x: X + 1, z: Z - 14 }, spots: [{ x: X - 3.6, z: Z + 7.2 }, { x: X + 3.6, z: Z - 8.6 }, { x: X + 20, z: Z + 6.6 }, { x: X - 1, z: Z - 12 }] });
  }

  function stockyard(city, T) {
    const K = CBZ.harbourKit; if (!K || !city.root) return;
    const root = city.root, H = K.begin(root), LITE = H.lite, vs = T.side === "N" || T.side === "W" ? 1 : -1, wx = function (v) { return T.roadAt + vs * v; }, wz = function (u) { return T.cz + u; };
    const x0 = Math.min(wx(PEN.v0), wx(PEN.v1)), x1 = Math.max(wx(PEN.v0), wx(PEN.v1)), z0 = wz(PEN.u0), z1 = wz(PEN.u1), xm = (x0 + x1) / 2, zm = wz(PEN.ramp), near = wx(PEN.v0), rail = wx(T.half + 19);
    const box = H.box, pt = function (x, z) { box(C.wood, x, 0.85, z, 0.16, 1.7, 0.16, 0); };
    box(C.mud, xm, 0.03, (z0 + z1) / 2, x1 - x0 + 3, 0.06, z1 - z0 + 3, 0);
    const fence = function (ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.6)), al = Math.abs(bx - ax) > Math.abs(bz - az); for (let i = 0; i <= n; i++) pt(ax + (bx - ax) * i / n, az + (bz - az) * i / n); for (const y of [0.35, 0.72, 1.09, 1.46]) box(C.woodDk, (ax + bx) / 2, y, (az + bz) / 2, al ? L : 0.07, 0.15, al ? 0.07 : L, 0); H.solid(Math.min(ax, bx) - 0.1, Math.min(az, bz) - 0.1, Math.max(ax, bx) + 0.1, Math.max(az, bz) + 0.1, 1.7); };
    // the outer rails with the ramp's gap towards the track, an alley down the middle, a cross fence: four pens
    const far = near === x0 ? x1 : x0; fence(far, z0, far, z1); fence(x0, z0, x1, z0); fence(x0, z1, x1, z1); fence(near, z0, near, zm - 1.4); fence(near, zm + 1.4, near, z1); fence(x0, zm - 1.6, x1, zm - 1.6); fence(x0, zm + 1.6, x1, zm + 1.6); fence(xm, z0, xm, zm - 1.6); fence(xm, zm + 1.6, xm, z1);
    { const dx = near - rail, s = Math.sign(dx), L = Math.abs(dx) - 1.7, g = new THREE.BoxGeometry(Math.hypot(L, 1.15), 0.14, 2.4), cx = rail + s * (1.7 + L / 2); g.rotateZ(-s * Math.atan2(1.15, L)); g.translate(cx, 0.62, zm); H.put(C.wood, g); for (const k of [-1.25, 1.25]) { for (let i = 0; i < 3; i++) box(C.wood, rail + s * (1.8 + L * i / 2), 1.5 - 0.35 * i, zm + k, 0.14, 2.6 - 0.5 * i, 0.14, 0); const r = new THREE.BoxGeometry(Math.hypot(L, 1.15), 0.14, 0.08); r.rotateZ(-s * Math.atan2(1.15, L)); r.translate(cx, 1.75, zm + k); H.put(C.woodDk, r); } H.solid(Math.min(cx - L / 2, cx + L / 2), zm - 1.3, Math.max(cx - L / 2, cx + L / 2), zm - 1.15, 2.4); H.solid(Math.min(cx - L / 2, cx + L / 2), zm + 1.15, Math.max(cx - L / 2, cx + L / 2), zm + 1.3, 2.4); }
    // the stock car on the end of the siding: slats, a door open at the ramp, a tin roof
    { const L = 12.4, y = 1.15; box(C.woodDk, rail, y, zm, 2.8, 0.26, L, 0); box(C.tin, rail, y + 3.05, zm, 3.0, 0.16, L + 0.3, 0); box(C.tin, rail, y + 3.2, zm, 1.6, 0.14, L + 0.3, 0); for (const s of [-1, 1]) { const open = Math.sign(near - rail) === s; for (let i = 0; i < 9; i++) { const z = zm - L / 2 + 0.2 + i * (L - 0.4) / 8; box(C.box, rail + s * 1.36, y + 1.55, z, 0.12, 2.9, 0.16, 0); } for (let k = 0; k < 6; k++) for (const h of [-1, 1]) { const len = open ? L / 2 - 1.3 : L / 2; box(C.box, rail + s * 1.36, y + 0.4 + k * 0.48, zm + h * (L / 4 + (open ? 0.65 : 0)), 0.07, 0.26, len, 0); } for (let k = 0; k < 6; k++) box(C.box, rail, y + 0.4 + k * 0.48, zm + s * (L / 2 - 0.06), 2.7, 0.26, 0.08, 0); }
      for (const o of [-4.2, 4.2]) { box(C.tyre, rail, 0.75, zm + o, 2.0, 0.3, 2.4, 0); for (const q of [-0.8, 0.8]) for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12); g.rotateZ(Math.PI / 2); g.translate(rail + s * 0.74, 0.9, zm + o + q); H.put(C.tyre, g); } } H.solid(rail - 1.5, zm - L / 2, rail + 1.5, zm + L / 2, 4.4); }
    // troughs, hay, the board by the highway
    for (const q of [[xm - 6, z0 + 3], [xm + 6, z0 + 3], [xm - 6, z1 - 3], [xm + 6, z1 - 3]]) { box(C.tin, q[0], 0.32, q[1], 3.2, 0.6, 0.9, 0); box(C.water, q[0], 0.6, q[1], 3.0, 0.06, 0.7, 0); H.solid(q[0] - 1.6, q[1] - 0.45, q[0] + 1.6, q[1] + 0.45, 0.65); }
    for (let i = 0; i < (LITE ? 4 : 10); i++) box(C.hay, far + Math.sign(far - near) * (2.2 + (i % 2) * 1.3), 0.3 + (i > 5 ? 0.6 : 0), zm - 6 + (i % 6) * 1.5 + (i > 5 ? 0.7 : 0), 1.2, 0.58, 1.4, 0);
    const bx = wx(T.half + 9), bz = zm - 22; for (const o of [-2.2, 2.2]) box(C.wood, bx, 2.0, bz + o, 0.2, 4.0, 0.2, 0); H.solid(bx - 0.15, bz - 2.4, bx + 0.15, bz + 2.4, 4); box(C.woodDk, bx, 3.05, bz, 0.1, 1.9, 5.2, 0);
    H.flush("coyle-stockyard");
    const W = []; for (const s of [-1, 1]) W.push({ t: "COYLE STOCKYARDS", x: bx + s * 0.07, y: 3.45, z: bz, r: s * Math.PI / 2, w: 4.9, h: 0.8, bg: "#5b2a1c", fg: "#f6e3b8" }, { t: "CATTLE & SHEEP  \u00b7  SALE THURSDAY", x: bx + s * 0.07, y: 2.55, z: bz, r: s * Math.PI / 2, w: 4.9, h: 0.6, bg: "#5b2a1c", fg: "#f6e3b8" });
    K.words(root, W, "coyle-stockyard-words");
    const I = 1.5; S.pens = [[x0 + I, xm - I, z0 + I + 2.5, zm - 1.6 - I, "cow", 4], [xm + I, x1 - I, z0 + I + 2.5, zm - 1.6 - I, "cow", 4], [x0 + I, xm - I, zm + 1.6 + I, z1 - I - 2.5, "sheep", 5], [xm + I, x1 - I, zm + 1.6 + I, z1 - I - 2.5, "cow", 3]];
    S.x = xm; S.z = zm; S.g = root; S.herd = S.herd.filter(function (q) { return q.a && !q.a.dead && q.a.group && q.a.group.parent; });
    if (CBZ.registerWorkAnchor) CBZ.registerWorkAnchor({ biome: T.id, kind: "ranch", role: "rancher", hires: true, x: xm, z: zm, cap: 3, home: { x: far + Math.sign(far - near) * 6, z: zm }, spots: [{ x: far + Math.sign(far - near) * 1.4, z: zm - 14 }, { x: far + Math.sign(far - near) * 1.4, z: zm + 12 }, { x: xm, z: z0 - 1.4 }] });
  }
  (CBZ.townExtras = CBZ.townExtras || {}).keshjunction = borderPost; CBZ.townExtras.coylesiding = stockyard;

  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) {
    const P = CBZ.player; if (!P || !P.pos) return; dt = dt || 0;
    // the bars at the border
    if (B.g && B.g.parent && Math.abs(P.pos.x - B.x) < 160 && Math.abs(P.pos.z - B.z) < 160) {
      B.t -= dt; if (B.t <= 0) { B.t = 0.2; for (const a of B.arms) { a.want = 0; const near = function (p) { return p && Math.abs(p.x - a.x) < 17 && Math.abs(p.z - a.z) < 3.4; }; if (near(P.pos)) a.want = 1; else for (const c of CBZ.cityCars || []) if (c && !c.dead && near(c.pos)) { a.want = 1; break; } } }
      for (const a of B.arms) { const w = (a.want || 0) * 1.35; if (Math.abs(a.a - w) > 0.001) { a.a += Math.max(-dt * 1.1, Math.min(dt * 1.6, w - a.a)); a.g.rotation.set(-a.a, a.s > 0 ? Math.PI : 0, 0, "YXZ"); a.g.updateMatrix(); } }
    }
    // the beasts in their pens: put there when somebody comes, and a rail is a rail to them
    if (S.pens && S.g && Math.abs(P.pos.x - S.x) < 150 && Math.abs(P.pos.z - S.z) < 150) {
      if (!S.herd.length && CBZ.cityWildlifeSpawnHerd && CBZ.WILDLIFE_SPECIES) for (const p of S.pens) { const pts = []; for (let i = 0; i < p[5]; i++) pts.push({ x: p[0] + (p[1] - p[0]) * ((i * 0.37 + 0.15) % 1), z: p[2] + (p[3] - p[2]) * ((i * 0.61 + 0.2) % 1) }); let made = []; try { made = CBZ.cityWildlifeSpawnHerd(p[4], pts) || []; } catch (e) { S.pens = null; return; } for (const a of made) S.herd.push({ a: a, p: p }); }
      for (const q of S.herd) { const a = q.a, p = q.p; if (!a || a.dead || !a.pos) continue; const x = Math.max(p[0], Math.min(p[1], a.pos.x)), z = Math.max(p[2], Math.min(p[3], a.pos.z)); if (x !== a.pos.x || z !== a.pos.z) { a.pos.x = x; a.pos.z = z; if (a.home) { a.home.x = (p[0] + p[1]) / 2; a.home.z = (p[2] + p[3]) / 2; } } }
    }
  });

  /* THE LAND UNDER THEM, at every start: a town's own builder is skipped until
     somebody comes near it, and the country is laid before that. */
  CBZ.addLandmass(function (city) {
    S.herd.length = 0; S.pens = null; B.g = null; if (!city) return;
    const R = keshRoad(), K = TOWNS.keshjunction, Y = TOWNS.coylesiding;
    if (R && K) { const x = R.x0 + POST_X; CBZ.registerCityRegion(city, { name: "Kesh Road Border Post", subtitle: "Kesh Junction", kind: "rect", astride: true, biome: "keshjunction", minX: x - 14, maxX: x + 82, minZ: R.z - 25, maxZ: R.z + 13, pad: 0 }); if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: x - 14, maxX: x + 82, minZ: R.z - 25, maxZ: R.z + 13, pad: 5, name: "kesh border post" }); }
    if (Y) { const vs = Y.side === "N" || Y.side === "W" ? 1 : -1, a = Y.roadAt + vs * (Y.half + 8), b = Y.roadAt + vs * (PEN.v1 + 8), r = { minX: Math.min(a, b), maxX: Math.max(a, b), minZ: Y.cz + PEN.u0 - 4, maxZ: Y.cz + PEN.u1 + 4 }; CBZ.registerCityRegion(city, Object.assign({ name: "Coyle Stockyards", subtitle: "Coyle Siding", kind: "rect", biome: "coylesiding", pad: 0, settlement: true }, r)); if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder(Object.assign({ pad: 5, name: "coyle stockyards" }, r)); }
  }, 34.5);
  { const R = keshRoad(), Y = TOWNS.coylesiding; CBZ.harbourViews = CBZ.harbourViews || {}; if (R) CBZ.harbourViews.keshjunction = [R.x0 + POST_X - 26, 1.9, R.z + 3, R.x0 + POST_X + 4, 3.2, R.z - 1.5]; if (Y) { const vs = Y.side === "N" || Y.side === "W" ? 1 : -1; CBZ.harbourViews.coylesiding = [Y.roadAt + vs * 37, 2.3, Y.cz + PEN.u1 + 3, Y.roadAt + vs * 54, 0.8, Y.cz + PEN.ramp]; } }
  CBZ.farmTownWorks = { border: B, yard: S };
})();
