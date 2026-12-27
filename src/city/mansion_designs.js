/* ============================================================
   city/mansion_designs.js: THE MANSIONS OF GANG CITY, one after another.

   Every one is drawn in its own frame (city/mansions.js): the origin in the
   middle of its land, the road and the gate at -z, the garden at +z; seen
   from the road, +x is on the left. `x, z, q` is where that middle lies in
   the world and which way it is turned.

   E.set     the blocks, said once: middle, width, depth, storeys, storey height
   E.links   the doorways between them
   rooms.r   [storey, type, x0, x1, z0, z1]   on the middles of the partitions
   rooms.d   [storey, x, z, width, label]     a point on a partition
============================================================ */
(function (C) {
  "use strict";
  const M = C && C.mansions;
  if (!M) return;
  const S = M.shade, L = M.city = [];

  /* ==================== ASHCOMBE PARK ====================
     An English country house: a brick block of seven bays under a hipped slate roof, a pediment on four columns, and two
     pavilions held out on low links. The library fills the west one from floor to cornice; the kitchen is in the east. */
  L.push({
    id: "ashcombe", name: "Ashcombe Park", address: "1 Ashcombe Lane", price: 38500000, beds: 7, baths: 6, sqft: 15400,
    blurb: "A Georgian country house of seven bays between two pavilions, 6 baths, a library two storeys high, lime avenue, coach house for five cars, parterre, tennis and pool.",
    x: 2500, z: -1804, q: 3, land: [-50, 50, -50, 50], main: { x: 0, z: 10, w: 26, d: 15, st: 2, fh: 4.2, door: "F", wall: ["brick", 0xa4573f] },
    *build(E) {
      const BR = ["brick", 0xa4573f], ST = 0xd9ceb4, SL = 0x5b626b, W = 0xf1eee6, GR = 0xcdbf9c, LAWN = 0x5f7f3c, BOX = 0x3d5b2e;
      E.set = { main: this.main, linkW: { x: -16, z: 10, w: 6, d: 7, fh: 3.6, par: 0.5 }, west: { x: -25.5, z: 10, w: 13, d: 17, fh: 6.3 }, linkE: { x: 16, z: 10, w: 6, d: 7, fh: 3.6, par: 0.5 }, east: { x: 25.5, z: 10, w: 13, d: 17, st: 2, fh: 3.4 } };
      E.links = [["main", "linkW", 0, 12, 1.2, 2.25, "house", 0xf1eee6], ["linkW", "west", 0, 10, 1.7, 2.5, "house", 0xf1eee6], ["main", "linkE", 0, 12, 1.2, 2.25, "house", 0xf1eee6], ["main", "linkE", 0, 7.6, 1.1, 2.25, "house", 0xf1eee6], ["linkE", "east", 0, 10, 1.3, 2.25, "house", 0xf1eee6]];
      const sash = { sill: [0.11, 0.1, ST], head: "jack", headCol: 0xc27a5c, keystone: true, surround: null };
      const B = yield* E.block("main", {
        name: "Ashcombe Park", door: "F", wall: BR, frame: W, style: "sash", doorCol: 0x1f3a2c, trimCol: ST, trim: sash, wayTrim: { surround: [0.16, 0.05, ST] },
        win(H) {
          for (const k of [0, 1]) { const y = k ? [0.9, 3.0] : [0.75, 3.35]; H.row("F", k, 3, -11, -5.6, 1.15, y[0], y[1]); H.row("F", k, 3, 5.6, 11, 1.15, y[0], y[1]); H.row("B", k, 2, -11, -6.8, 1.2, y[0], y[1]); H.row("B", k, 2, 6.8, 11, 1.2, y[0], y[1]); H.at("L", k, 4.6, 1.15, y[0], y[1]); H.at("R", k, 4.6, 1.15, y[0], y[1]); }
          H.at("F", 1, 0, 1.5, 0.35, 3.1, { trim: { head: "ped", surround: [0.18, 0.06, ST], keystone: false } }); H.row("F", 1, 2, -2.6, 2.6, 1.1, 0.9, 3.0); H.row("F", 0, 2, -2.7, 2.7, 0.9, 0.75, 3.0);
          H.row("B", 1, 3, -2.8, 2.8, 1.2, 0.9, 3.0); H.at("L", 1, 15, 1.15, 0.9, 3); H.at("R", 1, 15, 1.15, 0.9, 3);
        },
        ways: [["B", 0, -2.8, 1.5, 2.9, "glass", W], ["B", 0, 0, 1.6, 2.9, "glass", W], ["B", 0, 2.8, 1.5, 2.9, "glass", W]],
        rooms: { ceil: [3.5, 3.1], stair: { x0: 2.7, x1: 4.2, z0: 4.3, z1: 11, wall: [4.2, 8] },
          r: [[0, "hall", -4.2, 4.2, 2.5, 11.2], [0, "lounge", -13, -4.2, 2.5, 9.6], [0, "den", -13, -4.2, 9.6, 17.5], [0, "dining16", 4.2, 13, 2.5, 9.6], [0, "games", 4.2, 13, 9.6, 17.5], [0, "living", -4.2, 4.2, 11.2, 17.5],
            [1, "landing", -4.2, 4.2, 2.5, 12.6], [1, "master", -13, -4.2, 2.5, 10], [1, "wardrobe", -13, -8.6, 10, 17.5], [1, "bath", -8.6, -4.2, 10, 17.5], [1, "bed", 4.2, 13, 2.5, 8], [1, "bath", 8.8, 13, 8, 11.6], [1, "bath", 4.2, 8.8, 8, 11.6], [1, "bed", 4.2, 13, 11.6, 17.5], [1, "guest", -4.2, 4.2, 12.6, 17.5]],
          d: [[0, -4.2, 5.4, 1.5, "the drawing room", { open: 1 }], [0, 4.2, 3.3, 1, "the dining room"], [0, -1.6, 11.2, 1.8, "the garden room", { open: 1 }], [0, -4.2, 14, 1, "the study"], [0, 4.2, 14, 1, "the billiard room"], [0, -9, 9.6, 1, "the study"], [0, 9, 9.6, 1, "the billiard room"],
            [1, -4.2, 5.6, 1, "the master suite"], [1, -11, 10, 0.9, "the dressing room"], [1, -6.4, 10, 0.9, "the bathroom"], [1, 4.2, 3.4, 1, "the blue room"], [1, 11, 8, 0.85, "the bathroom"], [1, 4.2, 12, 0.9, "the rose room"], [1, 6.4, 11.6, 0.85, "the bathroom"], [1, -1.6, 12.6, 0.95, "the garden bedroom"]] },
      });
      const y = B.top; B.belt("paint", ST, 0, 0.55, 0.09); B.belt("paint", ST, 4.12, 4.36, 0.1); B.quoins("paint", ST, 0.55, y - 0.4, 0.42, 0.72, 0.035);
      B.cornice("paint", ST, y - 0.42, [[0.16, 0.12], [0.2, 0.3], [0.1, 0.42]]); B.dentils("paint", ST, y - 0.26, 0.16, 0.13, 0.2, 0.24);
      const r = E.hip({ x0: -13, x1: 13, z0: 2.5, z1: 17.5, y: y + 0.06, pitch: 0.62, ov: 0.45, key: "slate", col: SL, edge: ST, cap: 0x8b9298 });
      for (const [x, z, f] of [[-7.6, 3.9, "F"], [7.6, 3.9, "F"], [-7.6, 16.1, "B"], [0, 16.1, "B"], [7.6, 16.1, "B"]]) E.dormer({ x: x, z: z, f: f, y: y + 0.75, w: 1.35, h: 1.5, wall: ["paint", W], key: "slate", col: SL, pitch: 0.7 });
      for (const x of [-9.4, 9.4]) for (const z of [7.4, 12.6]) E.chimney(x, z, 2.1, 0.85, y + 0.5, r.y + 1.5, "brick", 0x98513b, { pots: 4 });
      // the portico
      const px = 4.6, pz = -1.1, ph = 7.7; E.terrace(-px - 0.6, px + 0.6, pz - 0.7, 2.42, 0.14, "pave", 0xcfc6b0); E.steps("F", 0, pz - 0.7, 7.4, 0.14, 0, "pave", 0xcfc6b0);
      for (const x of [-px + 0.4, -1.55, 1.55, px - 0.4]) E.column(x, pz + 0.05, 0.14, ph, 0.36, 0xe6dec8, { ionic: true, seg: 18 });
      for (const x of [-px + 0.4, px - 0.4]) B.pilaster("F", x, "paint", 0xe6dec8, 0.62, 0.14, ph, 0.14);
      E.box("paint", 0xe6dec8, -px - 0.1, px + 0.1, ph, ph + 0.5, pz - 0.35, 2.4); E.box("paint", ST, -px - 0.4, px + 0.4, ph + 0.5, ph + 0.72, pz - 0.65, 2.4, { skip: "" });
      E.gable({ axis: "z", x0: -px - 0.1, x1: px + 0.1, z0: pz - 0.35, z1: 6.4, y: ph + 0.72, pitch: 0.42, ov: 0.3, rake: 0.3, th: 0.16, key: "slate", col: SL, edge: ST, wall: ["paint", 0xe6dec8], ends: [1, 0], barge: ST, gutter: false, cap: 0x8b9298 });
      if (!E.far) { E.g.disc("paint", 0xe6dec8, 0, 0, 0.01, 0, 3); E.lamp(0, 5.4, 0.6, 0.42, 0.62, { cap: 0x2a2c2e }); E.g.bar("paint", 0x2a2c2e, [0, 5.7, 0.6], [0, ph, 0.6], 0.03, 0.03); for (const s of [-1, 1]) E.lamp(s * 1.35, 2.3, 2.3, 0.2, 0.34, { cap: 0x23272a }); }
      yield;
      // the links: blind arches, a balustrade
      for (const [id, s] of [["linkW", -1], ["linkE", 1]]) {
        const K = yield* E.block(id, { door: "F", wall: BR, frame: W, style: "sash", doorCol: 0x1f3a2c, trim: { surround: [0.16, 0.05, ST], arch: true, keystone: true, sill: [0.1, 0.1, ST] }, win(H) { H.row("F", 0, 2, s * 16 - 1.95, s * 16 + 1.95, 1.1, 0.7, 2.95); H.row("B", 0, 2, s * 16 - 1.7, s * 16 + 1.7, 1.3, 0.5, 2.95); },
          rooms: { ceil: [3], r: [[0, "corridor", s * 16 - 3, s * 16 + 3, 6.5, 13.5]] } });
        K.belt("paint", ST, 0, 0.55, 0.09); K.cornice("paint", ST, 3.35, [[0.12, 0.1], [0.14, 0.24]]);
        for (const z of [6.42, 13.58]) E.rail(s * 13, z, s * 19, z, 3.72, { kind: "stone", col: ST, h: 0.95 });
      }
      // the library
      {
        const K = yield* E.block("west", { door: "F", wall: BR, frame: W, style: "sash", doorCol: 0x1f3a2c, trim: { surround: [0.18, 0.06, ST], sill: [0.12, 0.12, ST], arch: true, keystone: true }, win(H) { H.row("F", 0, 2, -29.4, -21.6, 1.5, 0.8, 4.9); H.row("L", 0, 4, 4, 16, 1.5, 0.8, 4.9); H.row("B", 0, 2, -29.2, -21.8, 1.5, 0.8, 4.9); }, ways: [["B", 0, -25.5, 1.8, 3, "glass", W]],
          rooms: { ceil: [5.4], r: [[0, "bookroom", -32, -19, 1.5, 18.5]] } });
        K.belt("paint", ST, 0, 0.55, 0.09); K.quoins("paint", ST, 0.55, K.top - 0.4, 0.42, 0.72, 0.035); K.cornice("paint", ST, K.top - 0.4, [[0.14, 0.12], [0.18, 0.28], [0.1, 0.4]]);
        const h = E.hip({ x0: -32, x1: -19, z0: 1.5, z1: 18.5, y: K.top + 0.02, pitch: 0.55, ov: 0.42, key: "slate", col: SL, edge: ST, cap: 0x8b9298 }); E.chimney(-31.2, 10, 0.95, 2, 3, h.y + 0.9, "brick", 0x98513b, { pots: 3 });
      }
      {
        const K = yield* E.block("east", { door: "F", wall: BR, frame: W, style: "sash", doorCol: 0x1f3a2c, trim: sash, win(H) { for (const k of [0, 1]) { const q = k ? [0.8, 2.5] : [0.8, 2.75]; H.row("F", k, 2, 21.6, 29.4, 1.15, q[0], q[1]); H.row("R", k, 4, 4, 16, 1.15, q[0], q[1]); H.row("B", k, 2, 21.8, 29.2, 1.15, q[0], q[1]); } H.at("F", 1, 25.5, 1.15, 0.8, 2.5); }, ways: [["B", 0, 25.5, 1.1, 2.25, "glass", W]],
          rooms: { ceil: [2.95, 2.8], stair: { x0: 26.6, x1: 28, z0: 3.2, z1: 8.4, wall: [28, 6] },
            r: [[0, "hall", 23, 28, 1.5, 9], [0, "wc", 28, 32, 1.5, 5], [0, "staffroom", 19, 23, 1.5, 7.6], [0, "store", 28, 32, 5, 9], [0, "corridor", 19, 23, 7.6, 11], [0, "kitchen", 23, 32, 9, 18.5, { also: "island" }], [0, "pantry", 19, 23, 11, 18.5],
              [1, "landing", 23, 28, 1.5, 11], [1, "bed", 19, 23, 1.5, 11], [1, "bath", 28, 32, 1.5, 6], [1, "bed", 28, 32, 6, 11], [1, "bed", 19, 25.5, 11, 18.5], [1, "bed", 25.5, 32, 11, 18.5]],
            d: [[0, 23, 8.4, 1, "the kitchen passage", { open: 1 }], [0, 28, 2.4, 0.8, "the cloakroom"], [0, 23, 3, 0.9, "the staff room"], [0, 30, 9, 0.85, "the larder"], [0, 24.4, 9, 1.4, "the kitchen", { open: 1 }], [0, 23, 14, 0.9, "the pantry"], [0, 21, 11, 0.85, "the pantry"],
              [1, 23, 8, 0.9, "a staff bedroom"], [1, 28, 2.5, 0.85, "the bathroom"], [1, 28, 9.6, 0.85, "a staff bedroom"], [1, 24, 11, 0.9, "a staff bedroom"], [1, 26.8, 11, 0.9, "a staff bedroom"]] } });
        K.belt("paint", ST, 0, 0.55, 0.09); K.belt("paint", ST, 3.32, 3.52, 0.08); K.quoins("paint", ST, 0.55, K.top - 0.4, 0.42, 0.72, 0.035); K.cornice("paint", ST, K.top - 0.4, [[0.14, 0.12], [0.18, 0.28], [0.1, 0.4]]);
        const h = E.hip({ x0: 19, x1: 32, z0: 1.5, z1: 18.5, y: K.top + 0.02, pitch: 0.55, ov: 0.42, key: "slate", col: SL, edge: ST, cap: 0x8b9298 });
        // a clock turret on it
        E.box("paint", W, 24.6, 26.4, h.y - 0.9, h.y + 1.3, 9.1, 10.9); E.box("paint", ST, 24.4, 26.6, h.y + 1.3, h.y + 1.5, 8.9, 11.1, { skip: "" }); E.g.lathe("paint", 0x6f9086, 25.5, 10, [[1.15, h.y + 1.5], [1.05, h.y + 2.1], [0.5, h.y + 2.6], [0.06, h.y + 3.1], [0.03, h.y + 4.2]], 12, { keep: true });
        if (!E.far) { E.at("paint", 0x20262c, 25.5, h.y + 0.75, 9.06, 0.9, 0.9, 0.06, { skip: "" }); E.at("paint", 0xe9dfc0, 25.5, h.y + 0.95, 9.02, 0.05, 0.4, 0.03, { skip: "" }); E.at("paint", 0xe9dfc0, 25.62, h.y + 0.75, 9.02, 0.28, 0.05, 0.03, { skip: "" }); }
      }
      yield;
      // ---- the grounds
      E.ground("lawn", LAWN, -50, 50, -50, 50);
      E.strip("gravel", GR, [[0, -58], [0, -30]], 3); E.round("gravel", GR, 0, -17, 14.5); E.ground("gravel", GR, -13, 13, -6, 1.6); E.round("lawn", LAWN, 0, -17, 7.4, 0.075);
      E.g.lathe("paint", ST, 0, -17, [[7.6, 0.02], [7.6, 0.16], [7.35, 0.16], [7.35, 0.02]], 36); E.fountain(0, -17, 3.1, 0xd9d0bc);
      E.bounds(-49, 49, -49, 49, { kind: "rail", key: "brick", col: 0xa4573f, pcol: 0xa4573f, h: 2.3, base: 0.8, gate: { x: 0, w: 5.4 }, side: { kind: "wall", key: "brick", col: 0xa4573f, h: 2.3, step: 7 } });
      E.gate(0, -49, 5.4, { key: "brick", col: 0xa4573f, h: 2.7, pw: 1.1, ph: 3.4, top: "ball" });
      { const g = E.hut({ x: -9.5, z: -44.6, w: 6.4, d: 5.6, h: 3.2, wall: BR, cut: [["R", -0.5, 0.5, -1, 2.2], ["F", -0.75, 0.75, 0.8, 2.4, "sash"], ["L", -0.6, 0.6, 0.8, 2.4, "sash"], ["B", -0.6, 0.6, 0.8, 2.4, "sash"]] }); E.hip({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.2, pitch: 0.75, ov: 0.45, key: "slate", col: SL, edge: ST }); E.table(-9.5, -46.6, 1.6, 0.6, 0.76, 0.1, "boards", 0x7a5a3a); E.chair(-9.5, -45.9, 0, -1, 0.1, 0x5b4330); }
      E.avenue("lime", 0, -45, -33, 6, 6.4, 9);
      // the coach house: five doors on a yard of setts
      { const g = E.garage({ x: -41, z: -19, f: "R", n: 5, bay: 3.8, dw: 2.95, dh: 2.6, d: 8, h: 3.5, wall: BR, doorCol: 0x1f3a2c, lintel: ST, inner: 0xe9e4d8 }); E.gable({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.5, pitch: 0.75, ov: 0.45, rake: 0.3, key: "slate", col: SL, edge: ST, wall: BR });
        E.box("paint", W, -42, -40, 6.2, 8, -20, -18); E.g.lathe("paint", 0x6f9086, -41, -19, [[1.35, 8], [1.2, 8.3], [0.5, 9.1], [0.03, 10.6]], 10, { keep: true }); for (const z of [-26, -12]) E.dormer({ x: -38.5, z: z, f: "R", y: 4.1, w: 1.3, h: 1.4, wall: ["paint", W], key: "slate", col: SL }); }
      E.ground("setts", 0xa79d8b, -36.9, -25, -29.6, -8.4); E.strip("gravel", GR, [[-26, -19], [-12, -18]], 2.6);
      E.tennis(35, -24, { col: 0x4a7a4c, out: 0x3d6640 }); E.fence(25.4, -43, 25.4, -5, { kind: "hedge", h: 2.2, col: BOX });
      // the garden front: a terrace with a balustrade, the parterre below it, the pool behind a hedge
      E.terrace(-13, 13, 17.6, 25, 0.14, "pave", 0xcfc6b0); E.rail(-13, 25, -3, 25, 0.14, { kind: "stone", col: ST }); E.rail(3, 25, 13, 25, 0.14, { kind: "stone", col: ST });
      E.dining(-8.5, 21.4, 4, "x", 0.14, 0x8a6844, 0xe7e2d6); E.parasol(-8.5, 21.4, 1.9, 0xe7e2d6, 0.14); E.sofa(8.6, 23.6, 0, -1, 2.5, 0xe9e4d8, 0.14); E.sofa(6.2, 21.2, 1, 0, 1.7, 0xe9e4d8, 0.14); E.sofa(11, 21.2, -1, 0, 1.7, 0xe9e4d8, 0.14); E.table(8.6, 21.4, 1.3, 0.7, 0.42, 0.14, "boards", 0x8a6844);
      for (const x of [-12.2, -3.6, 3.6, 12.2]) E.pot(x, 18.5, 0.75, 0x9c9484, "cone");
      E.parterre(0, 35.5, 24, 17, { col: BOX, flower: [0xb14a63, 0xe6d9a0, 0x8f7fc0, 0xd6803e] }); E.fountain(0, 35.5, 0.62, 0xd9d0bc, { plain: true });
      for (const x of [-14.5, 14.5]) for (const z of [27.5, 31.5, 35.5, 39.5, 43.5]) E.topiary(x, z, 2.6, "cone", BOX);
      E.fence(17, 21, 17, 47, { kind: "hedge", h: 2.4, col: BOX }); E.pool(33, 31, 8, 18, { deck: [4, 5, 4, 4], col: 0xd6cdb8, y: 0.1 }); for (const z of [25, 28.4, 31.8, 35.2]) E.lounger(40, z, -1, 0, 0.1, 0xf0ece0);
      { const g = E.hut({ x: 33, z: 45, w: 12, d: 5, h: 3.2, wall: BR, open: "F", inner: 0xe9e4d8 }); for (const x of [27.4, 31.2, 34.8, 38.6]) E.column(x, 42.75, 0.1, 3, 0.2, 0xe6dec8); E.box("paint", ST, 26.9, 39.1, 3, 3.3, 42.4, 43); E.hip({ x0: 27, x1: 39, z0: 42.5, z1: 47.5, y: 3.3, pitch: 0.5, ov: 0.4, key: "slate", col: SL, edge: ST }); void g; E.sofa(30, 46.6, 0, -1, 2.5, 0x6d8a9a); E.sofa(36, 46.6, 0, -1, 2.5, 0x6d8a9a); E.table(33, 45.6, 1.2, 0.7, 0.42, 0.1, "boards", 0x8a6844); }
      // the gardener's cottage and the kitchen garden
      { const g = E.hut({ x: -39, z: 40, w: 9, d: 7, h: 2.8, wall: BR, cut: [["F", -0.5, 0.5, -1, 2.15], ["F", -3.4, -1.8, 0.8, 2.2, "sash"], ["F", 1.8, 3.4, 0.8, 2.2, "sash"], ["B", -2.8, -1.4, 0.8, 2.2, "sash"], ["R", -0.8, 0.8, 0.8, 2.2, "sash"]] }); const t = E.gable({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.8, pitch: 0.95, ov: 0.5, key: "slate", col: 0x6a5a4a, edge: ST, wall: BR }); E.chimney(-43, 40, 0.8, 1.1, 2.8, t.top + 1, "brick", 0x98513b, { pots: 2 }); E.table(-39, 41, 1.4, 0.8, 0.76, 0.1, "boards", 0x8a6844); E.chair(-39, 41.8, 0, -1, 0.1, 0x5b4330); E.chair(-39, 40.2, 0, 1, 0.1, 0x5b4330); }
      for (let i = 0; i < 4; i++) E.bed(-45, -33, 20 + i * 3.4, 22 + i * 3.4, [[0x6f8f3c, 0x86a34a], [0x4d6b34, 0xa33a3a], [0x7fa05a, 0x9ab66a], [0x5a7a3a, 0xd0a53a]][i], { h: 0.5 }); E.ground("gravel", GR, -46, -32, 19, 33.6, 0.045);
      for (const [x, z] of [[-24, 27], [-20, 40], [-46, 4], [-46, -4], [22, -46], [44, 6], [46, 14], [-24, -44], [-44, -40], [-34, -46], [18, 44.5]]) E.tree("oak", x, z, 11); E.tree("cedar", -24, 33.5, 15);
      E.bed(-12.6, -5.4, 1, 2.3, [0x4a6a34, 0x6f8f48, 0xb0566a]); E.bed(5.4, 12.6, 1, 2.3, [0x4a6a34, 0x6f8f48, 0xb0566a]);
      for (const x of [-4.4, 4.4]) E.lampPost(x, -31.5, 3, 0x23272a);
    },
  });
  void S;
})(window.CBZ);
