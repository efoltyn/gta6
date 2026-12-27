/* ============================================================
   city/venue_market.js: SALTWAY MARKET, a supermarket with its car park,
   and SUDS, the coin laundry under the flats.

   The market: a wide brick and panel shed with a glazed front under a gable
   sign, a canopy over the trolleys, the car park beside it. Inside: five
   checkouts, four aisles of the goods the city really sells (city/
   storegoods.js stands them: you take a thing off the shelf and pay at the
   till), the fruit, the bread, the meat counter, the freezers, the back room.
   The laundry: washers in an island, dryers down the wall, a folding table,
   a window at the back; it takes in washing, and other things that need it.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, V = CBZ && CBZ.cityVenues, CR = CBZ && CBZ.civicRooms;
  if (!V || !CR || !CBZ.registerFacade) return;
  const THREE = window.THREE, K = CR.kit, T = K.T, C = K.C, min = Math.min, max = Math.max;
  const GREEN = 0x2e7a48, CREAM = 0xe8e1cf, BRICK = 0x9a5a45, INK = 0x23262c, WHITE = 0xf2f3f0, STEEL = 0xaab0b5;
  const bd = function (P, B, F, px, a, v, y, w, h, da, dv) { return { px: px, x: F.X(a, v), y: B.fy + y, z: F.Z(a, v), w: w, h: h, yaw: P.yaw(da, dv) }; };
  // a run of a shell's wall as F.box takes it, with the openings cut out of it
  function front(ctx, F, df, y1, holes, S, col) { F.cladAround(ctx, df, 0, y1, holes, S, col); }

  /* ==========================================================================
     THE MARKET
     ========================================================================== */
  function sheet() {
    return V.sheet("market", 1024, 512, function (c) {
      c.fillStyle = "#23703f"; c.fillRect(0, 0, 1024, 160); V.words(c, "Saltway", 40, 4, 620, 150, "#fdfbf2", "Georgia, serif", { weight: "italic bold" }); V.words(c, "MARKET", 660, 44, 330, 84, "#f6d04a", "Arial Black, Arial");
      const A = [["1", "Bread  Cereal"], ["2", "Tins  Pasta"], ["3", "Snacks  Drinks"], ["4", "Pet  Household"]];
      for (let i = 0; i < 4; i++) { const x = i * 200; c.fillStyle = "#23703f"; c.fillRect(x, 164, 196, 96); c.fillStyle = "#f6d04a"; c.beginPath(); c.arc(x + 40, 212, 30, 0, 7); c.fill(); V.words(c, A[i][0], x + 14, 186, 52, 52, "#1d3a28", "Arial Black, Arial"); V.words(c, A[i][1], x + 76, 172, 116, 80, "#ffffff", "Arial"); }
      const D = ["Fruit & Vegetables", "Bakery", "Meat & Fish", "Frozen", "Customer service", "Dairy"];
      for (let i = 0; i < 6; i++) { const x = (i % 3) * 340, y = 264 + ((i / 3) | 0) * 70; c.fillStyle = ["#23703f", "#8a5a2a", "#8a2a30", "#2a5f8a", "#23703f", "#2a5f8a"][i]; c.fillRect(x, y, 336, 66); V.words(c, D[i], x + 10, y + 6, 316, 54, "#fffaf0", "Georgia, serif"); }
      const O = [["Apples", "2"], ["Oranges", "2"], ["Bananas", "1"], ["Bread", "3"]]; for (let i = 0; i < 4; i++) { const x = i * 150; c.fillStyle = "#f6d04a"; c.fillRect(x, 408, 146, 100); V.words(c, O[i][0], x + 6, 412, 134, 36, "#8a1f1a", "Arial"); V.words(c, "$" + O[i][1], x + 6, 444, 134, 62, "#8a1f1a", "Arial Black, Arial"); }
      c.fillStyle = "#f4f2ea"; c.fillRect(604, 408, 416, 100); V.words(c, "OPEN 7 TO 10  EVERY DAY", 612, 412, 400, 44, "#23703f", "Arial"); V.words(c, "Customer parking  2 hours", 612, 458, 400, 40, "#33383c", "Arial", { weight: "normal" });
    }, { lit: false });
  }
  function nightSign() { const s = sheet(); if (!s) return null; if (!s.lit) { const m = new THREE.MeshBasicMaterial({ map: s.tex }); m._shared = true; s.lit = { mat: m, tex: s.tex, W: s.W, H: s.H }; } return s.lit; }

  CBZ.registerFacade("supermarket", {
    label: "Supermarket", structure: "masonry", crownsRoof: true, minStoreys: 99, window: "storefront", ownDoor: true,
    build: function (ctx, F) {
      const top = ctx.rTop, df = F.face(ctx, ctx.doorSide), par = top + max(0.9, ctx.pp || 0.8), S = 0.07, half = df.span / 2; ctx.__blind = {}; for (const f of F.flanks(ctx)) ctx.__blind[f.s] = 1;
      const GL = F.glass(ctx, 0x36464c); F.windowFrame(ctx, 0xd8dcdc);
      const wx = [[-12.4, -8.6], [-8.0, -4.2], [-3.9, -1.75], [1.75, 3.9], [4.2, 8.0], [8.6, 12.4]], holes = wx.map(function (q) { return { t0: q[0], t1: q[1], y0: 0.56, y1: 3.3 }; }); holes.push({ t0: -1.6, t1: 1.6, y0: 0, y1: 3.3 });
      front(ctx, F, df, par, holes, S, BRICK); for (const q of wx) { F.box(ctx, df, (q[0] + q[1]) / 2, 1.93, q[1] - q[0], 2.74, 0.02, GL, -0.06); F.box(ctx, df, (q[0] + q[1]) / 2, 0.28, q[1] - q[0] + 0.06, 0.56, S + 0.04, 0x6c4a3c); }
      F.box(ctx, df, 0, par - 0.55, df.span + 0.06, 1.1, S + 0.06, CREAM); F.box(ctx, df, 0, par - 1.14, df.span + 0.1, 0.14, S + 0.12, GREEN); F.box(ctx, df, 0, par + 0.02, df.span + 0.3, 0.14, S + 0.18, GREEN);
      for (const e of [-1, 1]) for (const t of [half - 0.35, 13.0, 8.3]) F.rib(ctx, df, e * t, 0, par - 1.2, 0.52, S + 0.14, F.shade(BRICK, 0.86));
      for (const f of F.flanks(ctx)) {
        const back = (f.s ^ 1) === ctx.doorSide, m = Math.round(f.span / 4), L = F.bayLines(f, m, 0.3);
        F.box(ctx, f, 0, 1.3, f.span + 0.1, 2.6, S, BRICK); for (let y = 0.4; y < 2.6; y += 0.4) F.box(ctx, f, 0, y, f.span, 0.02, S + 0.006, F.shade(BRICK, 0.8)); F.box(ctx, f, 0, 2.68, f.span + 0.16, 0.16, S + 0.08, CREAM); F.box(ctx, f, 0, (2.76 + par) / 2, f.span + 0.06, par - 2.76, S - 0.02, 0xc9cbc4);
        for (let t = -f.span / 2 + 0.4; t < f.span / 2; t += 0.8) F.rib(ctx, f, t, 2.78, par - 0.1, 0.05, S + 0.02, 0xb2b5ae); for (const t of L) F.rib(ctx, f, t, 0, 2.6, 0.5, S + 0.12, F.shade(BRICK, 0.86)); F.box(ctx, f, 0, par + 0.02, f.span + 0.26, 0.14, S + 0.14, GREEN);
        if (back) { const t = -f.span * 0.3; F.box(ctx, f, t, 1.75, 3.6, 3.5, S + 0.1, 0x5c6168); F.box(ctx, f, t, 1.9, 3.0, 2.9, S + 0.14, 0x9aa1a7); for (let i = 1; i < 10; i++) F.box(ctx, f, t, 0.46 + i * 0.29, 2.96, 0.03, S + 0.16, 0x7a8188); for (const e of [-1.2, 1.2]) F.box(ctx, f, t + e, 0.3, 0.3, 0.6, 0.34, 0x1d1f22); F.box(ctx, f, t, 3.7, 4.2, 0.14, 1.3, 0x6c727a); const d = f.span * 0.1; F.box(ctx, f, d, 1.1, 1.06, 2.2, S + 0.08, 0x3a3f45); F.box(ctx, f, d, 1.08, 0.92, 2.1, S + 0.11, GREEN); }
      }
      F.corners(ctx, par / 2, par - 0.2, 0.44, S + 0.03, F.shade(BRICK, 0.9));
      const z = ctx.doorSide < 2; for (const u of [-0.28, 0, 0.28]) { const a = (z ? ctx.w : ctx.d) * u, x = z ? a : 0, zz = z ? -2 * (ctx.doorSide ? 1 : -1) : a; ctx.dbox(x, top + 0.16, zz, 3.2, 0.32, 2.2, 0x5a5e63); ctx.dbox(x, top + 0.98, zz, 3.0, 1.32, 2.0, 0xb9bcbf); ctx.dbox(x, top + 1.68, zz, 1.2, 0.1, 1.2, 0x2b2e33); }
    },
  });

  function make(b, kind, F) {
    if (F.Ti < 15 || F.Bi < 18 || F.stair) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [], g: { a0: -F.Ti, a1: 0.2, v0: 6.3, v1: 16.4 } };
    Q.lanes = [-11.9, -9.5, -7.1, -4.7]; Q.counter = { a: Q.lanes[3], v: 3.9, len: 0.8, deep: 2.6 }; Q.clerk = { a: Q.lanes[3] + 0.85, v: 3.3, da: -1, dv: 0.2 };
    Q.onLot = function (lot, bb) {
      const g = Q.g, shim = CR.goodsShim && CR.goodsShim(lot, bb, F, "store", { a0: g.a0, a1: g.a1, v0: g.v0, v1: g.v1, ca: (g.a0 + g.a1) / 2, cv: g.v0 - 2.4, clen: 1 }, { lanes: 0 }); if (!shim) return;
      // storegoods.js counts across the room along its own tangent: +1 where that is our +a
      const s = (F.X(1, 5) - F.X(0, 5)) * -F.inz + (F.Z(1, 5) - F.Z(0, 5)) * F.inx > 0 ? 1 : -1, w = g.a1 - g.a0, d = g.v1 - g.v0, L = [];
      for (const c of [-3.9, -0.8, 2.3, 5.4]) L.push({ c: s * (c + 0.1), d0: 0.5, d1: d - 0.9 });
      shim.building.fixedPlan = { runs: [], lanes: L, cooler: { s: -s, d0: 0.4, d1: 0.4 + 7 * 1.25, doors: 11 }, coffee: null };
    };
    return Q;
  }
  const FRUIT = [[0xc62f28, 0.042], [0xe8862a, 0.042], [0x5f9a34, 0.042], [0xd9b43a, 0.036], [0x7a3a5a, 0.038], [0xc9542a, 0.04], [0x3f7a34, 0.05], [0xe6d9a4, 0.045]];
  function build(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, Bi = Q.Bi, w0 = Q.w0, H = P.H, SH = sheet(), wd = [], W = { h: H, tint: 0xe9ebe6 };
    P.plane(-Ti, w0, Ti, Bi, "tile", 0xdfe0da); P.ceiling(-Ti, w0, Ti, Bi, 0xe3e5e1); for (let a = -12; a <= 12; a += 4.8) for (const v of [2.6, 6.8, 11, 15]) P.light(a, v, { kind: "strip", along: "v", r: 6, i: 0.55, color: 0xf6faf6 });
    P.box(0, w0 + 1.1, 0.002, 3.2, 0.012, 1.9, INK); P.box(Ti - 0.02, Bi / 2, 2.5, 0.03, 0.7, Bi - 0.6, GREEN); P.box(-Ti + 0.02, Bi / 2, 2.5, 0.03, 0.7, Bi - 0.6, GREEN);
    // ---- the back room behind a wall of swing doors
    const bv = 16.9; P.wallA(bv, -Ti, Ti, [{ c: -2.6, w: 1.6, h: 2.3, leaf: { hinge: 1, side: 1, color: 0x9aa1a7 } }], W); P.box(-2.6, bv - 0.13, 2.36, 1.9, 0.1, 0.16, STEEL);
    P.plane(-Ti, bv + 0.06, Ti, Bi, "concrete", 0xa8a8a2);
    for (const q of [[-13.2, 2.6], [-9.6, 2.6], [4.4, 2.6], [8.0, 2.6], [11.6, 2.6]]) K.shelving(P.at(q[0], Bi - 0.02, 0, -1), q[1], "box", (q[0] * 7) | 0); for (const q of [[-5.6, 18.2], [1.2, 18.2]]) pallet(P, q[0], q[1], (q[0] | 0) + 9); P.light(-8, 18.1, { kind: "strip", along: "a", r: 5, i: 0.5 }); P.light(6, 18.1, { kind: "strip", along: "a", r: 5, i: 0.5 });
    // ---- the checkouts: belt, well, till, the bagging end, the lamp with its number
    Q.lanes.forEach(function (a, i) { checkout(P, B, F, a, i); });
    P.box((Q.lanes[0] + Q.lanes[3]) / 2, 5.55, 1.0, 8.6, 0.05, 0.05, STEEL); for (let i = 0; i < 4; i++) { P.cyl(Q.lanes[i] - 0.1, 5.55, 0, 0.06, 1.0, STEEL, { seg: 8 }); }
    // the impulse racks at each belt's head, the small stuff of the till
    // ---- the service desk, the trolleys, the baskets, the cash machine, the cork board
    const D = P.at(8.6, 2.2, 0, -1); D.box(0, 0, 0, 4.0, 1.02, 0.7, GREEN); D.box(0, 0, 1.02, 4.1, 0.05, 0.8, WHITE); D.box(0, 0.36, 0.3, 3.8, 0.34, 0.02, CREAM); D.solid(-2, -0.36, 2, 0.36, 0, 1.08); D.box(1.2, -0.1, 1.07, 0.36, 0.1, 0.34, INK); D.box(1.2, -0.14, 1.2, 0.34, 0.24, 0.04, INK); D.box(-0.9, 0, 1.07, 0.5, 0.36, 0.06, 0xcfe0e6, { glass: true }); D.box(-0.2, 0.1, 1.07, 0.3, 0.03, 0.22, 0xf6d04a);
    if (SH) wd.push(bd(P, B, F, [340, 334, 336, 66], 8.6, 0, 0, 0, 0, 0, 1)); wd.length = 0;
    for (let i = 0; i < 5; i++) trolley(P, 3.5, 1.05 + i * 0.32, 0, 1); for (let i = 0; i < 7; i++) P.box(5.4, 1.1, 0.04 + i * 0.07, 0.46, 0.2, 0.32, i % 2 ? GREEN : 0x276a3f); P.solid(5.15, 0.9, 5.65, 1.3, 0, 0.8);
    { const L = P.at(Ti - 0.02, 1.5, -1, 0); L.box(0, 0.35, 0, 0.8, 1.7, 0.7, 0x2a5f8a); L.box(0, 0.7, 1.1, 0.44, 0.34, 0.02, 0x9ec3d4, { glow: true }); L.box(0, 0.74, 0.9, 0.5, 0.06, 0.12, STEEL); L.box(0, 0.7, 0.7, 0.36, 0.06, 0.02, INK); L.solid(-0.4, 0, 0.4, 0.72, 0, 1.7); }
    // ---- fruit and vegetables: three sloped stands, crates of each
    fruit(P, B, F, [[4.0, 7.2], [7.4, 7.2], [10.8, 7.2], [4.0, 10.2], [7.4, 10.2], [10.8, 10.2]]);
    // ---- the bread: a wall of shelves and a table of loaves
    { const L = P.at(Ti - 0.02, 8.6, -1, 0); L.box(0, 0.05, 0, 5.6, 2.2, 0.1, 0x7a5230); for (const y of [0.35, 0.8, 1.25, 1.7]) { L.beam(0, 0.06, y + 0.1, 0, 0.5, y, 0.03, 5.6, 0xa77b52); L.box(0, 0.5, y - 0.02, 5.6, 0.07, 0.03, 0xf6f6f0); for (let i = 0; i < 18; i++) { const r = -2.62 + i * 0.31, k = (i + ((y * 10) | 0)) % 4; if (k === 0) L.box(r, 0.3, y + 0.06, 0.13, 0.12, 0.34, 0xc98f4a); else if (k === 1) L.cyl(r, 0.3, y + 0.05, 0.24, 0.1, 0xb8783a, { seg: 10 }); else if (k === 2) for (const e of [-0.06, 0.06]) L.box(r + e, 0.3, y + 0.05, 0.07, 0.07, 0.38, 0xd9a860); else L.box(r, 0.3, y + 0.06, 0.24, 0.13, 0.15, 0xe0b878); } } L.solid(-2.8, 0, 2.8, 0.55, 0, 2.1); }
    // ---- the meat counter: a curved glass case on a plinth, the trays, the scale; the butcher behind it
    { const L = P.at(8.0, 14.6, 0, -1), len = 8.4; L.box(0, 0, 0, len, 0.5, 0.9, 0xe4e6e2); L.box(0, 0.46, 0.06, len, 0.4, 0.02, STEEL); L.beam(0, -0.3, 0.72, 0, 0.4, 0.56, 0.05, len - 0.1, WHITE); for (const e of [-1, 1]) L.box(e * (len / 2 - 0.02), 0, 0.5, 0.04, 0.7, 0.9, STEEL); L.box(0, -0.2, 1.2, len, 0.05, 0.5, STEEL); L.beam(0, 0.44, 0.56, 0, 0.06, 1.22, 0.012, len - 0.08, 0xcfe0e6, { glass: true }); L.box(0, 0.0, 1.15, len - 0.2, 0.03, 0.05, 0xfff2ee, { glow: true });
      for (let i = 0; i < 14; i++) { const r = -3.9 + i * 0.6; L.beam(r, -0.24, 0.755, r, 0.34, 0.625, 0.02, 0.54, 0x3a3f45); const k = i % 5; for (let j = 0; j < 6; j++) { const x = r - 0.16 + (j % 3) * 0.16, f = -0.12 + ((j / 3) | 0) * 0.26, y = 0.73 - f * 0.225; if (k === 0) L.box(x, f, y, 0.13, 0.04, 0.2, 0xa8322c); else if (k === 1) L.box(x, f, y, 0.14, 0.06, 0.22, 0xd9867a); else if (k === 2) L.cyl(x, f, y, 0.11, 0.06, 0x8a2a26, { seg: 10 }); else if (k === 3) L.box(x, f, y, 0.1, 0.035, 0.26, 0xe9a07a); else L.box(x, f, y, 0.07, 0.05, 0.24, 0xb8bfc4); } L.box(r, 0.4, 0.6, 0.1, 0.06, 0.01, 0xf6f6f0); }
      L.box(1.4, -0.24, 1.25, 0.36, 0.12, 0.3, WHITE); L.box(1.4, -0.24, 1.37, 0.3, 0.02, 0.26, STEEL); L.solid(-len / 2, -0.46, len / 2, 0.5, 0, 1.26);
      const R = P.at(8.0, bv - T / 2, 0, -1); R.box(0, 0.02, 0.9, 9, 1.5, 0.03, 0xf4f6f4); R.box(-1, 0.3, 0.86, 5, 0.05, 0.6, STEEL); R.box(-1, 0.3, 0, 5, 0.86, 0.56, 0xd9dcd9); R.box(-2.6, 0.3, 0.91, 0.7, 0.06, 0.45, 0xc9a26a); R.box(-0.6, 0.3, 0.91, 0.36, 0.34, 0.4, STEEL); R.cyl(-0.6, 0.42, 1.1, 0.26, 0.02, 0xd9dde0); for (let i = 0; i < 5; i++) R.box(1.2 + i * 0.4, 0.16, 1.5, 0.03, 0.3, 0.012, STEEL); R.solid(-3.5, 0, 1.5, 0.58, 0, 0.92); B.person && B.person({ x: F.X(7.2, 15.75), z: F.Z(7.2, 15.75), face: P.yaw(0, -1), job: "butcher", when: open }); }
    // ---- the freezers: two chests with sliding lids
    for (const q of [[4.8, 12.6], [8.4, 12.6]]) { const L = P.at(q[0], q[1], 0, 1); L.box(0, 0, 0, 3.0, 0.8, 1.0, WHITE); L.box(0, 0, 0.72, 2.8, 0.04, 0.8, 0xdfeaf0); for (let i = 0; i < 18; i++) L.box(-1.25 + (i % 9) * 0.31, i < 9 ? -0.2 : 0.2, 0.72, 0.24, 0.08, 0.3, [0x2a5f8a, 0xc62f28, 0x3f8a4a, 0xe8b53a][(i * 5) % 4]); for (const e of [-1, 1]) L.box(0, e * 0.48, 0.8, 3.0, 0.1, 0.05, 0x9aa1a7); L.box(0, 0, 0.88, 2.96, 0.015, 0.92, 0xcfe0e6, { glass: true }); L.box(0, 0, 0.88, 0.05, 0.04, 0.96, 0x3a3f45); L.box(0, 0.505, 0.3, 2.9, 0.2, 0.012, 0x2a5f8a); L.solid(-1.5, -0.5, 1.5, 0.5, 0, 0.92); }
    // ---- the boards over it all
    if (SH) {
      const hang = function (px, a, v, y, w, h, da, dv) { P.box(a, v, y - h / 2 - 0.02, da ? 0.04 : w + 0.06, h + 0.04, da ? w + 0.06 : 0.04, GREEN); for (const e of [-0.4, 0.4]) P.box(a + (da ? 0 : e * w), v + (da ? e * w : 0), y + h / 2, 0.015, H - y - h / 2, 0.015, STEEL); wd.push(bd(P, B, F, px, a + da * 0.045, v + dv * 0.045, y, w, h, da, dv), bd(P, B, F, px, a - da * 0.045, v - dv * 0.045, y, w, h, -da, -dv)); };
      [-3.9, -0.8, 2.3, 5.4].forEach(function (c, i) { hang([i * 200, 164, 196, 96], (Q.g.a0 + Q.g.a1) / 2 + c + 1.5, 7.0, 3.1, 1.5, 0.74, 0, -1); });
      const wall = function (k, a, v, y, w, da, dv) { wd.push(bd(P, B, F, [(k % 3) * 340, 264 + ((k / 3) | 0) * 70, 336, 66], a, v, y, w, w * 0.196, da, dv)); };
      wall(0, 7.4, 6.2, 3.2, 3.4, 0, -1); P.box(7.4, 6.235, 2.85, 3.5, 0.72, 0.04, GREEN); for (const e of [-1.4, 1.4]) P.box(7.4 + e, 6.235, 3.5, 0.015, H - 3.5, 0.015, STEEL);
      wall(1, Ti - 0.05, 8.6, 2.86, 3.2, -1, 0); wall(2, 8.0, bv - T / 2 - 0.03, 2.86, 3.4, 0, -1); wall(5, -Ti + 0.05, 10.6, 2.86, 3.0, 1, 0); wall(4, 8.6, 3.1, 2.9, 3.0, 0, -1); P.box(8.6, 3.135, 2.58, 3.1, 0.66, 0.04, GREEN); for (const e of [-1.3, 1.3]) P.box(8.6 + e, 3.135, 3.2, 0.015, H - 3.2, 0.015, STEEL);
      wall(3, 6.6, 12.6, 3.0, 2.6, 0, -1); P.box(6.6, 12.635, 2.72, 2.7, 0.56, 0.04, 0x2a5f8a); for (const e of [-1.1, 1.1]) P.box(6.6 + e, 12.635, 3.26, 0.015, H - 3.26, 0.015, STEEL);
      B.own(V.boards(null, SH, wd, "market-boards"));
    }
    if (B.person) {
      B.person({ x: F.X(Q.lanes[1] + 0.85, 3.3), z: F.Z(Q.lanes[1] + 0.85, 3.3), face: P.yaw(-1, 0.2), job: "cashier", when: open, opts: { outfit: GREEN } }); B.person({ x: F.X(8.2, 3.2), z: F.Z(8.2, 3.2), face: P.yaw(0, -1), job: "store manager", when: "day", opts: { outfit: 0xf2f3f0 } }); B.person({ x: F.X(-6.0, 12.6), z: F.Z(-6.0, 12.6), face: P.yaw(1, 0), job: "stocker", when: open, opts: { outfit: GREEN } });
      for (const q of [[5.7, 8.7, 1, 0], [-9.1, 9.6, -1, 0], [12.9, 9.4, 1, 0], [6.6, 13.4, 0, 1], [Q.lanes[1] - 0.95, 2.9, 1, 0]]) B.person({ x: F.X(q[0], q[1]), z: F.Z(q[0], q[1]), face: P.yaw(q[2], q[3]), job: "shopper", when: open });
    }
  }
  const open = function () { const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h >= 7 && h < 22; };
  function checkout(P, B, F, a, i) {
    const L = P.at(a, 3.9, -1, 0);                                              // the shopper walks on +f
    L.box(0, 0, 0, 2.6, 0.82, 0.62, 0xd9dcd6); L.box(0, 0.32, 0.1, 2.56, 0.6, 0.012, GREEN); L.box(0, 0, 0.82, 2.64, 0.05, 0.7, STEEL); L.box(0.66, 0.02, 0.87, 1.2, 0.012, 0.44, 0x1d1f22); for (const e of [-1, 1]) L.box(0.66, 0.02 + e * 0.25, 0.87, 1.24, 0.03, 0.03, STEEL); L.box(-0.18, 0.02, 0.87, 0.34, 0.015, 0.34, INK); L.box(-0.18, 0.02, 0.883, 0.22, 0.004, 0.2, 0x7a2330, { glow: true });
    L.box(0.05, -0.3, 0.87, 0.3, 0.1, 0.3, INK); L.box(0.05, -0.34, 1.16, 0.3, 0.24, 0.04, INK); L.box(0.05, -0.317, 1.18, 0.26, 0.19, 0.006, 0x9ec3d4, { glow: true }); L.box(0.05, -0.34, 0.97, 0.05, 0.2, 0.04, INK); L.box(-0.42, 0.24, 0.87, 0.08, 0.2, 0.08, INK); L.box(-0.42, 0.26, 1.07, 0.12, 0.14, 0.05, 0x34383e);
    if (i % 2) for (let k = 0; k < 5; k++) L.box(0.3 + k * 0.2, 0.04 + (k % 2) * 0.1, 0.885, 0.1, 0.1 + (k % 3) * 0.05, 0.09, [0xc62f28, 0xe8b53a, 0xf2f3f0, 0x3f8a4a, 0x2a5f8a][k]); L.solid(-1.3, -0.33, 1.3, 0.33, 0, 0.92);
    L.cyl(-1.18, -0.24, 0.85, 0.05, 1.5, STEEL, { seg: 8 }); L.box(-1.18, -0.24, 2.3, 0.32, 0.32, 0.32, i % 2 || i === 3 ? 0xf6fff2 : 0x9aa1a7, i % 2 || i === 3 ? { glow: true } : null); L.box(-1.18, -0.24, 2.4, 0.33, 0.1, 0.33, GREEN);
    for (const y of [0.35, 0.65, 0.95, 1.25]) { L.box(1.45, 0.02, y, 0.26, 0.02, 0.62, 0xe9e9e4); for (let k = 0; k < 5; k++) L.box(1.45, -0.22 + k * 0.12, y + 0.02, 0.2, 0.05 + (k % 3) * 0.03, 0.09, [0xe07ab0, 0xc62f28, 0x2a5f8a, 0xe8b53a, 0x3f8a4a][(k + ((y * 10) | 0)) % 5]); } L.box(1.45, 0.02, 0, 0.28, 0.2, 0.64, INK); for (const e of [-1, 1]) L.box(1.45, 0.02 + e * 0.32, 0.2, 0.28, 1.22, 0.02, 0xdcddd8); L.solid(1.3, -0.32, 1.6, 0.36, 0, 1.4);
    if (i === 3 && CBZ.cityRegisterPoint) { const A = L.a(0.05, -0.3), v = L.v(0.05, -0.3), A1 = L.a(0.05, -1.3), v1 = L.v(0.05, -1.3); CBZ.cityRegisterPoint(B.ox + F.X(A, v), B.fy + 0.92, B.oz + F.Z(A, v), F.X(A1, v1) - F.X(A, v), F.Z(A1, v1) - F.Z(A, v), { width: 0.3, height: 0.1, depth: 0.3 }); }
  }
  function trolley(P, a, v, da, dv) { const L = P.at(a, v, da, dv), M = 0xb9bec4; for (let i = 0; i < 6; i++) { L.box(0, 0, 0.45 + i * 0.09, 0.54, 0.014, 0.86, M); } for (const e of [-1, 1]) { for (let i = 0; i < 6; i++) L.box(e * 0.26, -0.4 + i * 0.16, 0.42, 0.014, 0.54, 0.014, M); L.beam(e * 0.24, -0.42, 0.12, e * 0.24, 0.4, 0.4, 0.03, 0.03, M); L.box(e * 0.24, -0.3, 0.12, 0.03, 0.03, 0.7, M); for (const f of [-0.36, 0.36]) L.box(e * 0.24, f, 0, 0.03, 0.11, 0.1, INK); L.beam(e * 0.25, -0.42, 0.9, e * 0.25, -0.54, 1.0, 0.025, 0.025, M); } L.box(0, -0.55, 0.99, 0.54, 0.035, 0.035, GREEN); L.solid(-0.28, -0.56, 0.28, 0.44, 0, 1.0); }
  function pallet(P, a, v, k) { for (let i = 0; i < 5; i++) P.box(a - 0.5 + i * 0.25, v, 0.1, 0.16, 0.025, 1.0, 0xa77b52); for (const e of [-0.42, 0, 0.42]) P.box(a, v + e, 0, 1.2, 0.1, 0.1, 0x8f6640); for (let i = 0; i < 12; i++) if ((i * 5 + k) % 11) P.box(a - 0.38 + (i % 3) * 0.38, v - 0.25 + ((i / 3) | 0) % 2 * 0.5, 0.13 + (i / 6 | 0) * 0.42, 0.37, 0.41, 0.48, [0xb98d5c, 0xa87c4c, 0xc49a68][(i + k) % 3]); P.solid(a - 0.6, v - 0.5, a + 0.6, v + 0.5, 0, 1.0); }
  let FM = null;
  function fruit(P, B, F, list) {
    const phone = CBZ.deviceClass === "phone", at = [], SH = sheet();
    list.forEach(function (q, n) {
      for (const e of [-1, 1]) {
        const L = P.at(q[0], q[1], 0, e); L.box(0, 0.36, 0, 2.6, 0.55, 0.06, 0x7a5230); L.beam(0, 0.02, 1.02, 0, 0.72, 0.62, 0.03, 2.6, 0x8f6640); for (const x of [-1.3, 0, 1.3]) L.beam(x, 0.02, 1.08, x, 0.74, 0.68, 0.14, 0.04, 0x7a5230); L.beam(0, 0.72, 0.62, 0, 0.75, 0.62, 0.16, 2.6, 0x7a5230);
        for (const s of [0, 1]) { const f = FRUIT[(n * 2 + s + (e > 0 ? 0 : 3)) % 8], cx = -0.65 + s * 1.3, nx = phone ? 6 : 9, nf = phone ? 5 : 6; for (let i = 0; i < nx; i++) for (let j = 0; j < nf; j++) { const r = cx - 0.54 + i * 1.08 / (nx - 1), ff = 0.09 + j * 0.56 / (nf - 1); at.push([L.a(r + (j % 2) * 0.03, ff), 1.055 - (ff - 0.02) * 0.571 + f[1] * 0.7 + ((i * 7 + j * 5) % 3) * 0.02, L.v(r + (j % 2) * 0.03, ff), f]); } L.box(cx, 0.77, 0.7, 0.34, 0.2, 0.012, 0xf6d04a); }
      }
      P.box(q[0], q[1], 0, 2.6, 1.0, 0.1, 0x7a5230); P.solid(q[0] - 1.3, q[1] - 0.74, q[0] + 1.3, q[1] + 0.74, 0, 0.95);
    });
    if (!FM) FM = Object.assign(new THREE.MeshLambertMaterial({ color: 0xffffff }), { _shared: true });
    const g = new THREE.SphereGeometry(1, phone ? 6 : 8, phone ? 4 : 6), m = new THREE.InstancedMesh(g, FM, at.length), M = new THREE.Matrix4(), c = new THREE.Color();
    at.forEach(function (q, i) { M.makeScale(q[3][1], q[3][1] * 0.92, q[3][1]); M.setPosition(F.X(q[0], q[2]), B.fy + q[1], F.Z(q[0], q[2])); m.setMatrixAt(i, M); c.setHex(q[3][0]).multiplyScalar(0.86 + ((i * 7) % 5) * 0.06); m.setColorAt(i, c); }); m.castShadow = false; B.own(m);
    if (SH) B.own(V.boards(null, SH, [[4.0, 0], [7.4, 1], [10.8, 2]].map(function (q) { return bd(P, B, F, [q[1] * 150, 408, 146, 100], q[0], 6.42, 1.5, 0.7, 0.48, 0, -1); }), "market-price")); for (const a of [4.0, 7.4, 10.8]) { P.box(a, 6.46, 0.7, 0.03, 0.6, 0.03, STEEL); P.box(a, 6.44, 1.24, 0.74, 0.52, 0.02, WHITE); }
  }
  function after(lot, b, r, env) {
    const U = V.pile(b, r.side), SH = sheet(), LS = nightSign(), L = [], par = b.h + 0.9;
    // the gable over the doors, its sign, the canopy on four posts
    const sh = new THREE.Shape(); sh.moveTo(-6.4, 0); sh.lineTo(6.4, 0); sh.lineTo(6.4, 1.1); sh.lineTo(0, 3.0); sh.lineTo(-6.4, 1.1); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }); U.put(g, CREAM, 0, par - 1.9, 0.12);
    for (const e of [-1, 1]) { const q = new THREE.BoxGeometry(6.9, 0.16, 0.8); q.rotateZ(-e * Math.atan2(1.9, 6.4)); U.put(q, GREEN, e * 3.24, par - 1.9 + 2.12, 0.4); }
    U.box(0, par - 0.95, 0.66, 9.6, 1.52, 0.1, 0x1d5a34); if (LS) L.push(U.board([0, 0, 1024, 160], 0, par - 0.95, 0.72, 9.4, 1.46));
    U.box(0, 3.62, 1.55, 14, 0.18, 2.9, WHITE); U.box(0, 3.62, 3.02, 14.1, 0.34, 0.08, GREEN); for (const e of [-1, 1]) U.box(e * 7.03, 3.62, 1.55, 0.08, 0.34, 2.9, GREEN); for (const t of [-6.6, -2.6, 2.6, 6.6]) { U.box(t, 1.78, 2.75, 0.2, 3.55, 0.2, 0xd2d6da); U.solid(t - 0.12, t + 0.12, 2.63, 2.87, 0, 3.5); } for (const t of [-4.6, 0, 4.6]) U.box(t, 3.515, 1.6, 1.4, 0.03, 0.3, 0xfff6e4, true);
    // trolleys under it, the bollards, the notice
    for (let k = 0; k < (CBZ.deviceClass === "phone" ? 4 : 8); k++) { const n = 0.75, t = -5.9 + k * 0.3; for (let i = 0; i < 4; i++) U.box(t, 0.5 + i * 0.14, n, 0.9, 0.02, 0.54, 0xb9bec4); for (const e of [-0.26, 0.26]) { U.box(t, 0.3, n + e, 0.85, 0.03, 0.03, 0xb9bec4); U.box(t - 0.42, 0.55, n + e, 0.03, 0.9, 0.03, 0xb9bec4); U.box(t + 0.4, 0.05, n + e, 0.1, 0.1, 0.03, INK); U.box(t - 0.4, 0.05, n + e, 0.1, 0.1, 0.03, INK); } U.box(t - 0.45, 1.0, n, 0.04, 0.04, 0.56, GREEN); } U.solid(-6.4, -3.3, 0.4, 1.1, 0, 1.0);
    if (SH) { U.box(5.4, 1.7, 0.14, 1.9, 0.56, 0.06, WHITE); }
    const heads = [U.lamp(-4.6, 3.45, 1.6, 1, 4), U.lamp(0, 3.45, 1.6, 1, 4), U.lamp(4.6, 3.45, 1.6, 1, 4)];
    U.done("market-front"); if (LS) V.boards(b.group, LS, L, "market-sign"); if (SH) V.boards(b.group, SH, [U.board([604, 408, 416, 100], 5.4, 1.7, 0.18, 1.8, 0.44)], "market-notice");
    if (r.park) park(b, r, env, heads);
    V.lamps(env.root, heads);
  }
  /* THE CAR PARK: r.park { x0, x1, z0, z1 } in world metres, the shop's front along its north edge. Two double rows of bays across,
     an aisle round them, lamp standards, the trolley pen. Registered as a car park (city/carparks.js) so traffic can use it. */
  function park(b, r, env, heads) {
    const q = r.park, L = [], y = 0.075, line = 0xe6e6de, box = function (x, z, w, h, d, c, y0) { L.push([x, y0 + h / 2, z, w, h, d, c]); }, root = env.root, w = q.x1 - q.x0, cx = (q.x0 + q.x1) / 2, stalls = [];
    box(cx, (q.z0 + q.z1) / 2, w, 0.03, q.z1 - q.z0, 0x3d4044, 0.045);
    const rows = [q.z0 + 9.6], n = Math.floor((w - 9) / 2.7), x0 = cx - n * 2.7 / 2;
    for (const D of r.drives || []) L.push([(D.v ? D.a0 + D.a1 : D.b0 + D.b1) / 2, 0.036, (D.v ? D.b0 + D.b1 : D.a0 + D.a1) / 2, D.v ? D.a1 - D.a0 : D.b1 - D.b0, 0.075, D.v ? D.b1 - D.b0 : D.a1 - D.a0 + 0.12, 0x4a4d50]);
    // one double row in the middle, one single along the street side
    const row = function (z, dir) { for (let i = 0; i <= n; i++) box(x0 + i * 2.7, z + dir * 2.4, 0.1, 0.012, 4.8, line, y); for (let i = 0; i < n; i++) stalls.push({ x: x0 + (i + 0.5) * 2.7, z: z + dir * 2.4, h: dir > 0 ? 0 : Math.PI, y: 0 }); };
    row(rows[0] + 1.2, 1); row(rows[0] + 1.2, -1); box(cx, rows[0] + 1.2, n * 2.7, 0.012, 0.1, line, y); row(q.z1 - 1.0, -1);
    box(cx, q.z1 - 0.7, n * 2.7, 0.14, 0.3, 0xb0b2ac, 0.05); 
    for (const e of [-1, 1]) { const x = cx + e * (n * 2.7 / 2 + 0.5), z = rows[0] + 1.2; box(x, z, 0.5, 0.16, 9.4, 0xb0b2ac, 0.05); const X = x, Z = z; box(X, Z, 0.36, 0.7, 0.36, 0x8f928c, 0.05); box(X, Z, 0.14, 5.4, 0.14, 0x4a4f55, 0.7); box(X, Z, 0.2, 0.12, 2.6, 0x4a4f55, 6.0); V.solid(b, X - 0.2, X + 0.2, Z - 0.2, Z + 0.2, 0, 6); for (const k of [-1, 1]) { heads.push({ x: X, y: 5.95, z: Z + k * 1.15, s: 1.6, gy: 0.09, r: 8 }); } }
    // arrows round the aisle, the give-way line at the street
    for (const e of [-1, 1]) { const x = cx + e * (w / 2 - 2.1), z = (q.z0 + q.z1) / 2 + 2; box(x, z, 0.16, 0.012, 2.0, line, y); for (const k of [-1, 1]) L.push([x + k * 0.24, y + 0.006, z - e * 0.8, 0.14, 0.012, 0.8, line, k * e * 0.6]); }
    // the pen for the trolleys
    { const x = x0 + (n - 0.5) * 2.7, z = rows[0] + 3.6; for (const e of [-1, 1]) for (const h of [0.35, 0.75]) box(x + e * 1.05, z, 0.05, 0.05, 4.4, GREEN, h); for (const e of [-1, 1]) for (const k of [-2.1, 0, 2.1]) box(x + e * 1.05, z + k, 0.06, 0.8, 0.06, GREEN, 0.05); stalls.splice(n - 1, 1); for (let i = 0; i < 5; i++) { box(x, z + 1.2 - i * 0.3, 0.54, 0.5, 0.05, 0xb9bec4, 0.42); box(x, z + 1.6 - i * 0.3, 0.56, 0.04, 0.04, GREEN, 1.0); } V.solid(b, x - 1.1, x - 1.0, z - 2.2, z + 2.2, 0, 0.85); V.solid(b, x + 1.0, x + 1.1, z - 2.2, z + 2.2, 0, 0.85); }
    V.boxes(root, L, { name: "market-park", shadow: false });
    if (CBZ.carParks && CBZ.carParks.register) CBZ.carParks.register({ id: "saltway-market", stalls: stalls, door: { x: cx, z: q.z0 + 1 }, cap: min(8, stalls.length) });
  }

  V.add("market", {
    name: "Saltway Market", sign: GREEN, w: 32, d: 20, storeys: 1, color: CREAM, keeper: "Cashier", trades: "store", retail: true, wear: GREEN,
    icon: { c: "#3f9a5c", r: 40, n: "Supermarket", g: function (g) { g.beginPath(); g.moveTo(-9, -7); g.lineTo(-6, -7); g.lineTo(-3.6, 3); g.lineTo(6.4, 3); g.lineTo(8.4, -4.4); g.lineTo(-4.8, -4.4); g.lineTo(-5.2, -6); g.fill(); g.beginPath(); g.arc(-2.4, 6.2, 1.9, 0, 7); g.arc(5.2, 6.2, 1.9, 0, 7); g.fill(); } }, map: true,
    shell: function () { return { fh: 5.4, dress: { style: "supermarket" }, stairs: false }; },
    make: make, build: build, after: after,
  });

  /* ==========================================================================
     THE LAUNDRY
     ========================================================================== */
  function lsheet() {
    return V.sheet("laundry", 512, 256, function (c) {
      c.fillStyle = "#1f8fb0"; c.fillRect(0, 0, 512, 80); V.words(c, "WASH 4    DRY 2    FOLD 1 LB 2", 10, 8, 492, 62, "#ffffff", "Arial Black, Arial");
      c.fillStyle = "#f6f4ea"; c.fillRect(0, 84, 250, 168); V.words(c, "DROP OFF", 10, 90, 230, 44, "#1f6f8a", "Arial Black, Arial"); const R = ["Wash and fold by six", "Shirts  Coats  Rugs", "No dyes. No boots.", "Not responsible for cash", "left in pockets"]; for (let i = 0; i < 5; i++) V.words(c, R[i], 10, 134 + i * 23, 230, 22, "#33383c", "Arial", { weight: "normal" });
      c.fillStyle = "#e05a3a"; c.fillRect(256, 84, 120, 80); V.words(c, "OUT OF ORDER", 262, 92, 108, 60, "#fff", "Arial Black, Arial"); c.fillStyle = "#f2c93a"; c.fillRect(380, 84, 130, 80); V.words(c, "SOAP 2", 388, 92, 114, 62, "#23262c", "Arial Black, Arial");
    });
  }
  function lmake(b, kind, F) {
    if (F.Ti < 6 || F.Bi < 11) return null;
    const Q = { Ti: F.Ti, Bi: F.Bi, w0: F.wt, floors: [] }; const S = F.stair; Q.r = S ? min(S.a0, F.mouth ? F.mouth.a0 : 1e9) - 0.5 : F.Ti; if (F.lift) Q.r = min(Q.r, F.lift.a0 - 0.3);
    Q.bv = F.Bi - 3.0; Q.counter = { a: -F.Ti + 2.0, v: Q.bv, len: 2.4, deep: 0.6 }; Q.clerk = { a: -F.Ti + 2.0, v: Q.bv + 0.9 }; return Q;
  }
  function washer(L, y, big, k) { const s = big ? 0.76 : 0.68, h = big ? 1.0 : 1.08; L.box(0, 0, y, s, h, 0.74, WHITE); L.box(0, 0.372, y + h - 0.2, s - 0.04, 0.17, 0.012, 0xc9d2d6); L.box(-0.18, 0.382, y + h - 0.15, 0.16, 0.07, 0.01, INK); L.box(0.14, 0.382, y + h - 0.15, 0.07, 0.07, 0.02, 0x1f8fb0); L.hcylF(0, 0.385, y + h * 0.42, 0.03, 0.46, STEEL, { seg: 18 }); L.hcylF(0, 0.398, y + h * 0.42, 0.03, 0.35, k % 3 ? 0x2a3338 : 0x5f7f92, { seg: 18 }); if (k % 3 === 0) { L.box(-0.05, 0.405, y + h * 0.42 - 0.12, 0.18, 0.1, 0.02, 0xc62f28); L.box(0.06, 0.405, y + h * 0.42 - 0.06, 0.12, 0.08, 0.02, 0xf2f3f0); } L.box(0.24, 0.4, y + h * 0.42 - 0.04, 0.05, 0.09, 0.03, STEEL); }
  function lbuild(P, Q, B) {
    const F = Q.F, Ti = Q.Ti, w0 = Q.w0, H = P.H, SH = lsheet(), R = Q.r, bv = Q.bv, wd = [];
    P.plane(-Ti, w0, R + 0.5, F.Bi, "tile", 0xd9e6e8); P.ceiling(-Ti, w0, Ti, F.Bi, 0xf2f4f2); for (const v of [2.4, 5.6, 8.8]) for (const a of [-5, -1.6]) P.light(a, v, { kind: "strip", along: "v", r: 5, i: 0.55, color: 0xf2faff });
    P.box(-Ti + 0.02, bv / 2, 2.05, 0.03, 0.5, bv - 0.6, 0x1f8fb0);
    // the dryers down the wall, two high
    const n = Math.floor((bv - 2.6) / 0.78); for (let i = 0; i < n; i++) { const L = P.at(-Ti + 0.4, 1.7 + i * 0.78, 1, 0); washer(L, 0, true, i); washer(L, 1.0, true, i + 1); } P.solid(-Ti, 1.3, -Ti + 0.78, 1.3 + n * 0.78, 0, 2.0); P.box(-Ti + 0.36, 1.3 + n * 0.39, 2.0, 0.72, 0.05, n * 0.78, 0xc9d2d6);
    // the washers back to back down the middle, a table at the end for folding
    const m = 5, am = min(-1.6, R - 2.2); for (let i = 0; i < m; i++) { washer(P.at(am - 0.4, 3.0 + i * 0.7, -1, 0), 0, false, i + 2); washer(P.at(am + 0.4, 3.0 + i * 0.7, 1, 0), 0, false, i); } P.solid(am - 0.78, 2.65, am + 0.78, 2.65 + m * 0.7, 0, 1.12); P.box(am, 2.65 + m * 0.35, 1.08, 0.3, 0.26, m * 0.7, 0xc9d2d6);
    { const v = 2.65 + m * 0.7 + 1.5; P.box(am, v, 0.86, 1.5, 0.05, 1.3, WHITE); for (const e of [-0.65, 0.65]) for (const k of [-0.55, 0.55]) P.box(am + e, v + k, 0, 0.06, 0.86, 0.06, STEEL); for (let i = 0; i < 4; i++) P.box(am - 0.4 + (i % 2) * 0.5, v - 0.2, 0.91 + ((i / 2) | 0) * 0.08, 0.34, 0.08, 0.28, [0xf2f3f0, 0x2a5f8a, 0xc9b48a, 0x7a3a5a][i]); P.cyl(am + 0.4, v + 0.3, 0.91, 0.4, 0.26, 0x9fc4d0, { seg: 12 }); P.solid(am - 0.75, v - 0.65, am + 0.75, v + 0.65, 0, 0.92); }
    for (const q of [[am, 2.0], [am + 1.7, 7.4]]) { P.box(q[0], q[1], 0.62, 0.62, 0.26, 0.44, 0x9fc4d0); for (const e of [-0.28, 0.28]) for (const k of [-0.19, 0.19]) P.box(q[0] + e, q[1] + k, 0, 0.03, 0.62, 0.03, STEEL); P.box(q[0], q[1], 0.86, 0.5, 0.06, 0.34, 0xf2f3f0); }
    // chairs along the glass, the soap machine, the change machine, a television
    for (let i = 0; i < 4; i++) { const a = R - 0.6 - i * 0.62; if (a > 1.0 || a < -1.6) { const L = P.at(a, w0 + 0.42, 0, 1); L.box(0, 0.02, 0.42, 0.5, 0.05, 0.46, 0xe05a3a); L.beam(0, -0.2, 0.44, 0, -0.27, 0.86, 0.04, 0.5, 0xe05a3a); L.box(0, 0, 0.06, 0.06, 0.36, 0.3, STEEL); L.box(0, 0, 0, 0.4, 0.05, 0.4, STEEL); L.seat(0, 0.03, 0, 1, "bench", 0.46); L.solid(-0.25, -0.25, 0.25, 0.25, 0, 0.45); } }
    { const L = P.at(Q.counter.a + 2.7, bv - T / 2, 0, -1); L.box(0, 0.22, 0, 0.8, 1.75, 0.42, 0xf2c93a); L.box(0, 0.435, 0.6, 0.66, 0.9, 0.01, 0xcfe0e6, { glass: true }); for (let i = 0; i < 9; i++) L.box(-0.2 + (i % 3) * 0.2, 0.42, 0.66 + ((i / 3) | 0) * 0.28, 0.13, 0.2, 0.02, [0x1f8fb0, 0xc62f28, 0x3f8a4a][(i * 2) % 3]); L.box(0, 0.435, 0.2, 0.5, 0.18, 0.012, INK); L.solid(-0.4, 0, 0.4, 0.44, 0, 1.75); if (SH) wd.push(bd(P, B, F, [380, 84, 130, 80], L.a(0, 0.442), L.v(0, 0.442), 1.62, 0.36, 0.2, 0, -1)); }
    P.tv && P.tv(-Ti + 1.2, bv - T / 2 - 0.05, 0, -1, { w: 0.9, y: 2.3 });
    // the window at the back, the rack of bundles behind it
    const c = Q.counter; P.wallA(bv, -Ti, R, [{ c: c.a, w: c.len, h: 2.3 }, { c: R - 0.75, w: 0.86, h: 2.05, leaf: { hinge: 1, side: 1, color: 0x1f8fb0 } }], { h: H, tint: 0xeaf2f2 }); P.box(c.a, bv, 0, c.len, 0.98, 0.14, 0xeaf2f2); P.box(c.a, bv, 0.98, c.len, 0.05, 0.6, WHITE); P.solid(c.a - c.len / 2, bv - 0.3, c.a + c.len / 2, bv + 0.3, 0, 1.05);
    { const N = P.at(c.a, c.v, 0, -1); N.box(0.7, 0, 1.03, 0.36, 0.1, 0.34, INK); N.box(0.7, -0.04, 1.15, 0.32, 0.2, 0.04, INK); if (CBZ.cityRegisterPoint) { const A = N.a(0.7, 0), v = N.v(0.7, 0), v1 = N.v(0.7, -1); CBZ.cityRegisterPoint(B.ox + F.X(A, v), B.fy + 1.08, B.oz + F.Z(A, v), F.X(A, v1) - F.X(A, v), F.Z(A, v1) - F.Z(A, v), { width: 0.36, height: 0.1, depth: 0.34 }); } }
    P.box(c.a, F.Bi - 0.5, 1.75, 4.2, 0.035, 0.035, STEEL); for (let i = 0; i < 16; i++) P.box(c.a - 1.9 + i * 0.25, F.Bi - 0.5, 0.72 + (i % 3) * 0.12, 0.06, 1.0 - (i % 3) * 0.12, 0.44, [0xdfe8ee, 0x2a3a5a, 0xc9b48a, 0xf2f3f0, 0x7a3a3a][(i * 3) % 5]); for (const e of [-2.1, 2.1]) if (c.a + e < R) P.box(c.a + e, F.Bi - 0.5, 0, 0.05, 1.77, 0.05, STEEL);
    if (R - 2.2 > c.a + 1.5) { const L = P.at(R - 1.5, F.Bi - 0.02, 0, -1); L.box(0, 0.3, 0, 1.2, 0.9, 0.6, 0x9aa1a7); L.box(0, 0.3, 0.9, 1.26, 0.06, 0.66, 0xf2f3f0); L.solid(-0.6, 0, 0.6, 0.6, 0, 0.95); }
    P.light(c.a, bv + 1.4, { kind: "strip", along: "a", r: 4.5, i: 0.55 });
    if (SH) { wd.push(bd(P, B, F, [0, 0, 512, 80], c.a, bv - T / 2 - 0.02, 2.6, 2.6, 0.4, 0, -1), bd(P, B, F, [0, 84, 250, 168], -Ti + 0.05, bv - 0.62, 1.5, 0.8, 0.54, 1, 0)); B.own(V.boards(null, SH, wd, "laundry-boards")); }
    if (B.person) { const L = P.at(am + 1.9, 4.6, -1, 0); B.person({ x: F.X(am + 1.35, 4.4), z: F.Z(am + 1.35, 4.4), face: P.yaw(-1, 0), job: "visitor", when: "day" }); B.person({ x: F.X(am, 2.65 + m * 0.7 + 2.5), z: F.Z(am, 2.65 + m * 0.7 + 2.5), face: P.yaw(0, -1), job: "visitor", when: "night" }); void L; }
  }
  V.add("laundry", {
    name: "Suds Coin Laundry", sign: 0x1f8fb0, w: 16, d: 14, storeys: 3, color: 0x9c5a44, keeper: "Attendant", retail: true, noLift: true,
    hours: [6, 24], till: 160, trade: { cat: "service", cls: "retail" }, stock: null,
    icon: { c: "#3fa9c6", r: 41, n: "Laundry", g: function (g) { g.beginPath(); g.moveTo(-7, -8.4); g.lineTo(7, -8.4); g.lineTo(7, 8.4); g.lineTo(-7, 8.4); g.closePath(); g.moveTo(4.6, 2); g.arc(0, 2, 4.6, 0, 7, true); g.fill(); g.beginPath(); g.arc(0, 2, 2.6, 0, 7); g.fill(); } },
    shell: function (r) { return { retail: true, storefront: true, dress: { style: "brick" }, masonry: true }; },
    make: lmake, build: lbuild,
    after: function (lot, b, r) { if (CBZ.cityShopFront) CBZ.cityShopFront(b, r.side, r.w, r.d, 0x1f8fb0, "Suds", "laundry"); },
    ask: function (v, lot, add) {
      const g = CBZ.game, cash = g.cash | 0, n = min(5000, cash - (cash % 100)), E = CBZ.cityEcon;
      if (n >= 500 && E && E.launder && E.SINKS && E.SINKS.launderCut) add("rinse", "Rinse $" + n.toLocaleString("en-US"), function (vv) { const q = E.launder(min(n, g.cash | 0)); if (!q.banked) return; if (CBZ.sfx) CBZ.sfx("coin"); V.say(vv, "Forty minutes, warm. $" + q.banked.toLocaleString("en-US") + " in your account."); }, "Keeps " + Math.round(E.SINKS.launderCut() * 100) + "%");
    },
  });
})();
