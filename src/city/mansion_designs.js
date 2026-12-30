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
  const L = M.city = [];

  /* ==================== ASHCOMBE PARK ====================
     An English country house: a brick block of seven bays under a hipped slate roof, a pediment on four columns, and two
     pavilions held out on low links. The library fills the west one from floor to cornice; the kitchen is in the east. */
  L.push({
    id: "ashcombe", manner: "georgian", name: "Ashcombe Park", address: "1 Ashcombe Lane", price: 38500000, beds: 8, baths: 5, sqft: 16400,
    blurb: "A Georgian country house of seven bays between two pavilions, 5 baths, a library two storeys high, lime avenue, coach house for five cars, parterre, tennis and pool.",
    x: 2500, z: -1804, q: 3, land: [-50, 50, -50, 50], gate: [0, -49, 5.4], road: 8.5, main: { x: 0, z: 10, w: 26, d: 15, st: 2, fh: 4.2, door: "F", wall: ["brick", 0xa4573f] },
    *build(E) {
      const BR = ["brick", 0xa4573f], ST = 0xd9ceb4, SL = 0x5b626b, W = 0xf1eee6, GR = 0xcdbf9c, LAWN = 0x5f7f3c, BOX = 0x3d5b2e;
      E.set = { main: this.main, linkW: { x: -16, z: 10, w: 6, d: 7, fh: 3.6, par: 0.5 }, west: { x: -25.5, z: 10, w: 13, d: 17, fh: 6.3 }, linkE: { x: 16, z: 10, w: 6, d: 7, fh: 3.6, par: 0.5 }, east: { x: 25.5, z: 10, w: 13, d: 17, st: 2, fh: 3.4 } };
      E.links = [["main", "linkW", 0, 12, 1.2, 2.25, "house", 0xf1eee6], ["linkW", "west", 0, 10, 1.7, 2.5, "house", 0xf1eee6], ["main", "linkE", 0, 12, 1.2, 2.25, "house", 0xf1eee6], ["main", "linkE", 0, 7.6, 1.1, 2.25, "house", 0xf1eee6], ["linkE", "east", 0, 10, 1.3, 2.25, "house", 0xf1eee6]];
      const sash = { sill: [0.11, 0.1, ST], head: "jack", headCol: 0xc27a5c, keystone: true, surround: null };
      const B = yield* E.block("main", {
        name: "Ashcombe Park", portal: { fr: W, side: 0.4, lights: "lead", low: 0.74, head: "fan", over: 0.78, order: 1, ent: 0.46, case: 0.26, lamps: [1.86, 2.2] }, door: "F", wall: BR, frame: W, style: "sash", doorCol: 0x1f3a2c, trimCol: ST, trim: sash, wayTrim: { surround: [0.16, 0.05, ST] },
        win(H) {
          for (const k of [0, 1]) { const y = k ? [0.9, 3.0] : [0.75, 3.35]; H.row("F", k, 3, -11, -5.6, 1.15, y[0], y[1]); H.row("F", k, 3, 5.6, 11, 1.15, y[0], y[1]); H.row("B", k, 2, -11, -6.8, 1.2, y[0], y[1]); H.row("B", k, 2, 6.8, 11, 1.2, y[0], y[1]); H.at("L", k, 4.6, 1.15, y[0], y[1]); H.at("R", k, 4.6, 1.15, y[0], y[1]); }
          H.at("F", 1, 0, 1.5, 0.35, 3.1, { trim: { head: "ped", surround: [0.18, 0.06, ST], keystone: false } }); H.row("F", 1, 2, -2.6, 2.6, 1.1, 0.9, 3.0); H.row("F", 0, 2, -2.7, 2.7, 0.9, 0.75, 3.0);
          H.row("B", 1, 3, -2.8, 2.8, 1.2, 0.9, 3.0); H.at("L", 1, 15, 1.15, 0.9, 3); H.at("R", 1, 15, 1.15, 0.9, 3);
        },
        ways: [["B", 0, -2.8, 1.5, 2.9, "glass", W], ["B", 0, 0, 1.6, 2.9, "glass", W], ["B", 0, 2.8, 1.5, 2.9, "glass", W]],
        rooms: { ceil: [3.5, 3.1], stair: { x0: 2.7, x1: 4.2, z0: 4.3, z1: 11, wall: [4.2, 8] },
          r: [[0, "hall", -4.2, 4.2, 2.5, 11.2], [0, "lounge", -13, -4.2, 2.5, 9.6], [0, "den", -13, -4.2, 9.6, 17.5], [0, "dining16", 4.2, 13, 2.5, 9.6], [0, "games", 4.2, 13, 9.6, 17.5], [0, "living", -4.2, 4.2, 11.2, 17.5],
            [1, "landing", -4.2, 4.2, 2.5, 13], [1, "master", -13, -4.2, 2.5, 10], [1, "wardrobe", -13, -8.6, 10, 17.5], [1, "bath", -8.6, -4.2, 10, 17.5], [1, "bed", 4.2, 13, 2.5, 8], [1, "bath", 8.8, 13, 8, 11.6], [1, "bath", 4.2, 8.8, 8, 11.6], [1, "bed", 4.2, 13, 11.6, 17.5], [1, "bed", -4.2, 4.2, 13, 17.5]],
          d: [[0, -4.2, 5.4, 1.5, "the drawing room", { open: 1 }], [0, 4.2, 3.3, 1, "the dining room"], [0, -1.6, 11.2, 1.8, "the garden room", { open: 1 }], [0, -4.2, 14, 1, "the study"], [0, 4.2, 14, 1, "the billiard room"], [0, -9, 9.6, 1, "the study"], [0, 9, 9.6, 1, "the billiard room"],
            [1, -4.2, 5.6, 1, "the master suite"], [1, -11, 10, 0.9, "the dressing room"], [1, -6.4, 10, 0.9, "the bathroom"], [1, 4.2, 3.4, 1, "the blue room"], [1, 11, 8, 0.85, "the bathroom"], [1, 4.2, 12.3, 0.9, "the rose room"], [1, 6.4, 11.6, 0.85, "the bathroom"], [1, -1.6, 13, 0.95, "the garden bedroom"]] },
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
      if (!E.far) { E.g.disc("paint", 0xe6dec8, 0, 0, 0.01, 0, 3); E.lamp(0, 5.4, 0.6, 0.42, 0.62, { cap: 0x2a2c2e }); E.g.bar("paint", 0x2a2c2e, [0, 5.7, 0.6], [0, ph, 0.6], 0.03, 0.03);  }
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
              [1, "landing", 23, 28, 1.5, 11], [1, "bed", 19, 23, 1.5, 7.6], [1, "bath", 19, 23, 7.6, 11], [1, "bath", 28, 32, 1.5, 6], [1, "bed", 28, 32, 6, 11], [1, "bed", 19, 25.5, 11, 18.5], [1, "bed", 25.5, 32, 11, 18.5]],
            d: [[0, 23, 8.3, 0.95, "the kitchen passage", { open: 1 }], [0, 28, 2.4, 0.8, "the cloakroom"], [0, 23, 3, 0.9, "the staff room"], [0, 30, 9, 0.85, "the larder"], [0, 24.4, 9, 1.4, "the kitchen", { open: 1 }], [0, 23, 14, 0.9, "the pantry"], [0, 21, 11, 0.85, "the pantry"],
              [1, 23, 6.4, 0.9, "a staff bedroom"], [1, 23, 9.4, 0.85, "the bathroom"], [1, 28, 2.5, 0.85, "the bathroom"], [1, 28, 9.6, 0.85, "a staff bedroom"], [1, 24, 11, 0.9, "a staff bedroom"], [1, 26.8, 11, 0.9, "a staff bedroom"]] } });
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
      E.gate(...this.gate, { key: "brick", col: 0xa4573f, h: 2.7, pw: 1.1, ph: 3.4, top: "ball" });
      { const g = E.hut({ x: -9.5, z: -44.6, w: 6.4, d: 5.6, h: 3.2, wall: BR, cut: [["R", -0.5, 0.5, -1, 2.2], ["F", -0.75, 0.75, 0.8, 2.4, "sash"], ["L", -0.6, 0.6, 0.8, 2.4, "sash"], ["B", -0.6, 0.6, 0.8, 2.4, "sash"]] }); E.hip({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.2, pitch: 0.75, ov: 0.45, key: "slate", col: SL, edge: ST }); E.table(-9.5, -46.6, 1.6, 0.6, 0.76, 0.1, "boards", 0x7a5a3a); E.chair(-9.5, -45.9, 0, -1, 0.1, 0x5b4330); }
      E.avenue("lime", 0, -45, -33, 6, 6.4, 9);
      // the coach house: five doors on a yard of setts
      { const g = E.garage({ x: -41, z: -19, f: "R", n: 5, bay: 3.8, dw: 2.95, dh: 2.6, d: 8, h: 3.5, wall: BR, doorCol: 0x1f3a2c, lintel: ST, inner: 0xe9e4d8 }); E.gable({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.5, pitch: 0.75, ov: 0.45, rake: 0.3, key: "slate", col: SL, edge: ST, wall: BR });
        E.box("paint", W, -42, -40, 6.2, 8, -20, -18); E.g.lathe("paint", 0x6f9086, -41, -19, [[1.35, 8], [1.2, 8.3], [0.5, 9.1], [0.03, 10.6]], 10, { keep: true }); for (const z of [-26, -12]) E.dormer({ x: -38.5, z: z, f: "R", y: 4.1, w: 1.3, h: 1.4, wall: ["paint", W], key: "slate", col: SL }); }
      E.ground("setts", 0xa79d8b, -36.9, -25, -29.6, -8.4); E.strip("gravel", GR, [[-26, -19], [-12, -18]], 2.6);
      E.tennis(35, -24, { col: 0x4a7a4c, out: 0x3d6640 }); E.fence(25.4, -43, 25.4, -5, { key: "brick", col: BR[1], cap: ST, h: 2 });
      // the garden front: a terrace with a balustrade, the parterre below it, the pool behind a hedge
      E.terrace(-13, 13, 17.6, 25, 0.14, "pave", 0xcfc6b0); E.rail(-13, 25, -3, 25, 0.14, { kind: "stone", col: ST }); E.rail(3, 25, 13, 25, 0.14, { kind: "stone", col: ST });
      E.dining(-8.5, 21.4, 4, "x", 0.14, 0x8a6844, 0xe7e2d6); E.parasol(-8.5, 21.4, 1.9, 0xe7e2d6, 0.14); E.sofa(8.6, 23.6, 0, -1, 2.5, 0xe9e4d8, 0.14); E.sofa(6.2, 21.2, 1, 0, 1.7, 0xe9e4d8, 0.14); E.sofa(11, 21.2, -1, 0, 1.7, 0xe9e4d8, 0.14); E.table(8.6, 21.4, 1.3, 0.7, 0.42, 0.14, "boards", 0x8a6844);
      for (const x of [-12.2, -4.5, 4.5, 12.2]) E.pot(x, 18.5, 0.75, 0x9c9484, "cone");
      E.parterre(0, 35.5, 24, 17, { col: BOX, flower: [0xb14a63, 0xe6d9a0, 0x8f7fc0, 0xd6803e] }); E.fountain(0, 35.5, 0.62, 0xd9d0bc, { plain: true });
      for (const x of [-14.5, 14.5]) for (const z of [27.5, 31.5, 35.5, 39.5, 43.5]) E.topiary(x, z, 2.6, "cone", BOX);
      E.fence(17, 21, 17, 47, { key: "brick", col: BR[1], cap: ST, h: 2.1 }); E.pool(33, 31, 8, 18, { deck: [4, 5, 4, 4], col: 0xd6cdb8, y: 0.1 }); for (const z of [25, 28.4, 31.8, 35.2]) E.lounger(40, z, -1, 0, 0.1, 0xf0ece0);
      { const g = E.hut({ x: 33, z: 45, w: 12, d: 5, h: 3.2, wall: BR, open: "F", inner: 0xe9e4d8 }); for (const x of [27.4, 31.2, 34.8, 38.6]) E.column(x, 42.75, 0.1, 3, 0.2, 0xe6dec8); E.box("paint", ST, 26.9, 39.1, 3, 3.3, 42.4, 43); E.hip({ x0: 27, x1: 39, z0: 42.5, z1: 47.5, y: 3.3, pitch: 0.5, ov: 0.4, key: "slate", col: SL, edge: ST }); void g; E.sofa(30, 46.6, 0, -1, 2.5, 0x6d8a9a); E.sofa(36, 46.6, 0, -1, 2.5, 0x6d8a9a); E.table(33, 45.6, 1.2, 0.7, 0.42, 0.1, "boards", 0x8a6844); }
      // the gardener's cottage and the kitchen garden
      { const g = E.hut({ x: -39, z: 40, w: 9, d: 7, h: 2.8, wall: BR, cut: [["F", -0.5, 0.5, -1, 2.15], ["F", -3.4, -1.8, 0.8, 2.2, "sash"], ["F", 1.8, 3.4, 0.8, 2.2, "sash"], ["B", -2.8, -1.4, 0.8, 2.2, "sash"], ["R", -0.8, 0.8, 0.8, 2.2, "sash"]] }); const t = E.gable({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.8, pitch: 0.95, ov: 0.5, key: "slate", col: 0x6a5a4a, edge: ST, wall: BR }); E.chimney(-43, 40, 0.8, 1.1, 2.8, t.top + 1, "brick", 0x98513b, { pots: 2 }); E.table(-39, 41, 1.4, 0.8, 0.76, 0.1, "boards", 0x8a6844); E.chair(-39, 41.8, 0, -1, 0.1, 0x5b4330); E.chair(-39, 40.2, 0, 1, 0.1, 0x5b4330); }
      for (let i = 0; i < 4; i++) E.bed(-45, -33, 20 + i * 3.4, 22 + i * 3.4, [[0x6f8f3c, 0x86a34a], [0x4d6b34, 0xa33a3a], [0x7fa05a, 0x9ab66a], [0x5a7a3a, 0xd0a53a]][i], { h: 0.5 }); E.ground("gravel", GR, -46, -32, 19, 33.6, 0.045);
      for (const [x, z] of [[-24, 27], [-20, 40], [-46, 4], [-46, -4], [22, -46], [44, 6], [46, 14], [-24, -44], [-44, -40], [-34, -46], [18, 44.5]]) E.tree("oak", x, z, 11); E.tree("cedar", -24, 33.5, 15);
      E.bed(-12.6, -5.4, 1, 2.3, [0x4a6a34, 0x6f8f48, 0xb0566a]); E.bed(5.4, 12.6, 1, 2.3, [0x4a6a34, 0x6f8f48, 0xb0566a]);
      for (const x of [-4.4, 4.4]) E.lampPost(x, -31.5, 3, 0x23272a);
    },
  });

  /* ==================== CASA MIRAMAR ====================
     A Mediterranean villa on the shore: limewashed walls under low clay roofs, a tower with an open top, two wings of one storey
     round the forecourt, and on the sea side a loggia of six arches that carries the terrace of the bedrooms. */
  L.push({
    id: "miramar", manner: "villa", name: "Casa Miramar", address: "8 Playa Larga", price: 27800000, beds: 4, baths: 4, sqft: 8700,
    blurb: "A shore villa with a tower, a loggia of six arches and a bedroom terrace over it, 4 baths, cinema, pool on the beach side with its own bar, five-car garage and a landing stage.",
    x: 1244, z: -36, q: 0, land: [-46, 46, -46, 46], gate: [0, -45, 5], road: 15, main: { x: 0, z: 6, w: 22, d: 11, st: 2, fh: 3.7, door: "F", wall: ["stucco", 0xecdcbc] },
    *build(E) {
      const W = ["stucco", 0xecdcbc], CL = 0xb0603c, ST = 0xd8c7a2, SH = 0x4a6f6b, FR = 0x6a4a30, TR = { surround: [0.14, 0.05, ST], sill: [0.09, 0.1, ST] }, tile = (o) => E.gable(Object.assign({ pitch: 0.4, ov: 0.55, rake: 0.3, th: 0.18, key: "clay", col: CL, edge: 0x7a5a3c, wall: W, gutter: false, cap: 0xa4583a, capKey: "clay" }, o));
      E.set = { main: this.main, tower: { x: -14, z: 8, w: 6, d: 6, st: 2, fh: 3.7 }, west: { x: -21.5, z: 5, w: 9, d: 12, fh: 3.7 }, east: { x: 15.5, z: 2, w: 9, d: 16, fh: 3.7 } };
      E.links = [["main", "tower", 0, 8, 1.1, 2.25, "house", FR], ["main", "tower", 1, 8, 1, 2.25, "house", FR], ["tower", "west", 0, 8, 1.1, 2.25, "house", FR], ["main", "east", 0, 7.4, 1.4, 2.4]];
      const B = yield* E.block("main", {
        name: "Casa Miramar", portal: { fr: FR, key: "ashlar", col: ST, case: 0.34, head: "arch", wood: 0x5a3a24, over: 0.8, key1: 1, top: 3.5, lamps: [1.72, 2.0, 1.1] }, door: "F", wall: W, frame: FR, style: "house", doorCol: 0x5a3a24, trimCol: ST, trim: Object.assign({ shut: SH }, TR), wayTrim: { surround: [0.16, 0.05, ST], arch: true, shut: null },
        win(H) { for (const x of [-9, -5.9]) H.at("F", 0, x, 1.2, 0.7, 2.7); H.at("F", 0, 5, 0.7, 1.4, 2.5, { trim: { shut: null } }); H.at("F", 0, 8.8, 0.9, 1.2, 2.6, { trim: { shut: null } }); H.row("F", 1, 5, -9, 9, 1.1, 0.8, 2.6); H.row("R", 1, 2, 3.2, 8.8, 1.1, 0.95, 2.6); H.at("B", 1, 9.4, 0.8, 0.9, 2.5, { trim: { shut: null } }); H.at("L", 1, 2.4, 0.9, 0.95, 2.6, { trim: { shut: null } }); },
        ways: [["B", 0, -8.7, 1.5, 2.6, "glass", FR], ["B", 0, -5.7, 1.5, 2.6, "glass", FR], ["B", 0, 0, 1.6, 2.6, "glass", FR], ["B", 0, 5.7, 1.5, 2.6, "glass", FR], ["B", 0, 8.7, 1.5, 2.6, "glass", FR], ["B", 1, -7.2, 1.5, 2.5, "glass", FR], ["B", 1, 0, 1.4, 2.5, "glass", FR], ["B", 1, 5.7, 1.3, 2.5, "glass", FR]],
        rooms: { ceil: [3.2, 3], stair: { x0: 2, x1: 3.5, z0: 2.6, z1: 8.4, wall: [3.5, 5] },
          r: [[0, "hall", -3.5, 3.5, 0.5, 11.5], [0, "lounge", -11, -3.5, 0.5, 11.5], [0, "dining16", 3.5, 11, 3.6, 11.5], [0, "wc", 3.5, 6.4, 0.5, 3.6], [0, "store", 6.4, 11, 0.5, 3.6],
            [1, "landing", -3.5, 3.5, 0.5, 11.5], [1, "master", -11, -3.5, 4.2, 11.5], [1, "bath", -11, -7.2, 0.5, 4.2], [1, "wardrobe", -7.2, -3.5, 0.5, 4.2], [1, "bed", 3.5, 8, 0.5, 5.6], [1, "bath", 8, 11, 0.5, 5.6], [1, "bed", 3.5, 8, 5.6, 11.5], [1, "bath", 8, 11, 5.6, 11.5]],
          d: [[0, -3.5, 6, 1.8, "the salon", { open: 1 }], [0, 3.5, 10, 1.4, "the dining room", { open: 1 }], [0, 3.5, 1.6, 0.8, "the cloakroom"], [0, 9, 3.6, 0.85, "the china closet"],
            [1, -3.5, 9, 1, "the master suite"], [1, -9, 4.2, 0.85, "the bathroom"], [1, -5.4, 4.2, 0.85, "the dressing room"], [1, 3.5, 1.6, 0.85, "the front bedroom"], [1, 8, 3, 0.8, "the bathroom"], [1, 3.5, 10, 0.9, "the sea bedroom"], [1, 8, 8.6, 0.8, "the bathroom"]] },
      });
      tile({ axis: "x", x0: -11, x1: 11, z0: 0.5, z1: 11.5, y: B.top, ends: [1, 1], rake: [0.05, 0.4] }); B.cornice("paint", ST, B.top - 0.24, [[0.1, 0.14], [0.12, 0.26]]); E.chimney(5.2, 8.6, 0.9, 0.7, B.top, B.top + 3.4, "stucco", W[1], { cap: 0xb0603c, pots: 0 });
      // the tower and its open top
      {
        const K = yield* E.block("tower", { door: "B", wall: W, frame: FR, style: "house", doorCol: 0x5a3a24, trimCol: ST, trim: TR, win(H) { H.at("F", 0, -14, 1.1, 0.9, 2.7); H.at("F", 1, -14, 1.1, 0.8, 2.6); H.at("B", 1, -14, 1.1, 0.8, 2.6); H.at("L", 1, 8, 1.1, 0.95, 2.6); },
          rooms: { ceil: [3.2, 3], r: [[0, "den", -17, -11, 5, 11], [1, "study", -17, -11, 5, 11]] } });
        const y = K.top; K.belt("paint", ST, 3.62, 3.86, 0.1); E.box("paint", ST, -17.25, -10.75, y - 0.1, y + 0.16, 4.75, 11.25, { skip: "" });
        for (const [a, b, c, d] of [[-16.8, 5.2, -11.2, 5.2], [-16.8, 10.8, -11.2, 10.8], [-16.8, 5.2, -16.8, 10.8], [-11.2, 5.2, -11.2, 10.8]]) { E.arcade(a, b, c, d, 3, { h: y + 2.7, ys: y + 1.75, base: y + 0.1, col: W[1], col2: ST, pier: 0.42, th: 0.36 }); E.rail(a, b, c, d, y + 0.16, { kind: "iron", h: 0.9 }); }
        E.hip({ x0: -17, x1: -11, z0: 5, z1: 11, y: y + 2.84, pitch: 0.42, ov: 0.7, key: "clay", col: CL, edge: 0x7a5a3c, cap: 0xa4583a }); E.lamp(-14, y + 2.5, 8, 0.4, 0.5, { cap: 0x23272a });
      }
      { const K = yield* E.block("west", { door: "F", wall: W, frame: FR, style: "house", doorCol: 0x5a3a24, trimCol: ST, trim: Object.assign({ shut: SH }, TR), win(H) { H.at("F", 0, -24, 1.1, 0.8, 2.5); H.at("L", 0, 1.8, 0.9, 1, 2.5); H.row("B", 0, 2, -24, -19, 1.2, 0.8, 2.6); H.at("R", 0, 1.6, 0.8, 1.2, 2.5, { trim: { shut: null } }); },
        rooms: { ceil: [3.1], r: [[0, "cinema", -26, -17, 4.8, 11], [0, "bed", -26, -20.2, -1, 4.8], [0, "bath", -20.2, -17, -1, 4.8]], d: [[0, -23, 4.8, 0.9, "the cinema"], [0, -20.2, 2.6, 0.85, "the bathroom"]] } }); tile({ axis: "z", x0: -26, x1: -17, z0: -1, z1: 11, y: K.top, ov: [0.55, 0.02] }); }
      { const K = yield* E.block("east", { door: "F", wall: W, frame: FR, style: "house", doorCol: 0x5a3a24, trimCol: ST, trim: Object.assign({ shut: SH }, TR), win(H) { H.at("F", 0, 18.6, 1, 0.9, 2.5); H.at("F", 0, 12.2, 0.7, 1.3, 2.5, { trim: { shut: null } }); H.row("R", 0, 3, 2.4, 8, 1.3, 1, 2.6); H.at("R", 0, -3, 1, 0.9, 2.5); H.at("L", 0, -3.6, 0.8, 1.2, 2.5, { trim: { shut: null } }); }, ways: [["B", 0, 15.5, 1.8, 2.5, "glass", FR]],
        rooms: { ceil: [3.1], r: [[0, "kitchen", 11, 20, 0, 10, { also: "island" }], [0, "pantry", 11, 14, -6, 0], [0, "staffroom", 14, 20, -6, 0]], d: [[0, 12.4, 0, 0.9, "the pantry"], [0, 17.4, 0, 0.9, "the staff room"]] } }); tile({ axis: "z", x0: 11, x1: 20, z0: -6, z1: 10, y: K.top, ov: [0.02, 0.55] }); E.chimney(19.2, 5, 0.7, 1.2, 3, 7, "stucco", W[1], { cap: 0xb0603c, pots: 0 }); }
      yield;
      // the porch, the loggia
      E.terrace(-3, 3, -2.7, 0.42, 0.14, "quarry", 0xb98560); E.arcade(-2.6, -2.4, 2.6, -2.4, 1, { h: 3.5, ys: 1.7, col: W[1], col2: ST, pier: 0.7, th: 0.5 }); for (const s of [-1, 1]) E.arcade(s * 2.6, -2.4, s * 2.6, 0.4, 1, { h: 3.5, ys: 2.1, col: W[1], col2: ST, pier: 0.5, th: 0.4 }); tile({ axis: "z", x0: -2.8, x1: 2.8, z0: -2.6, z1: 0.5, y: 3.64, ends: [1, 0], rake: [0.3, 0] }); E.lamp(0, 2.9, -1, 0.34, 0.5, { cap: 0x23272a });
      E.terrace(-14, 14, 11.5, 24.4, 0.14, "quarry", 0xb98560); E.arcade(-10.8, 15.4, 10.8, 15.4, 6, { h: 3.3, ys: 2.05, col: W[1], col2: ST, colR: 0.19, pier: 0.44 }); for (const s of [-1, 1]) E.arcade(s * 10.8, 11.7, s * 10.8, 15.4, 1, { h: 3.3, ys: 2.05, col: W[1], col2: ST, pier: 0.44 });
      E.flat({ x0: -11.05, x1: 11.05, z0: 11.5, z1: 15.7, y: 3.44, h: 0.26, col: ST, topKey: "clay", topCol: 0xb98560, under: 0x7a5434 }); E.rail(-11, 15.6, 11, 15.6, 3.7, { kind: "stone", col: ST }); for (const s of [-1, 1]) E.rail(s * 10.95, 11.7, s * 10.95, 15.6, 3.7, { kind: "stone", col: ST });
      for (const x of [-8, 0, 8]) E.lamp(x, 2.95, 13.4, 0.26, 0.36, { cap: 0x23272a, dark: x !== 0 }); E.sofa(-7.2, 12.6, 0, 1, 1.4, 0xe9dfca, 0.14); E.sofa(-4.4, 14, -1, 0, 1.8, 0xe9dfca, 0.14); E.table(-7.2, 14, 1.3, 0.6, 0.42, 0.14, "boards", 0x7a5434); E.dining(7, 18.6, 5, "x", 0.14, 0x7a5434, 0x6a4a30);
      E.pergola(-13.4, -4, 18, 23, 2.6, 0x7a5a3c, { vine: 0x5d7a3c, bay: 3.1, r: 0.2, post: W[1], postKey: "stucco", y: 0.14 }); E.sofa(-10.8, 22.2, 0, -1, 2.6, 0xc9704a, 0.14); E.table(-10.8, 20.6, 1.3, 0.7, 0.42, 0.14, "boards", 0x7a5434); E.sofa(-7.4, 20.6, -1, 0, 1.8, 0xc9704a, 0.14);
      for (const [x, z] of [[4, 23.4], [8.4, 23.4], [13, 23.4], [-3, 23.4], [13, 17]]) E.pot(x, z, 0.7, 0xb4683f, "ball");
      // the grounds: a round forecourt, palms and cypresses, the pool on the sea side
      E.ground("lawn", 0x68893e, -46, 46, -46, 46); E.strip("setts", 0xc2ab86, [[0, -56], [0, -26]], 2.8); E.round("setts", 0xc2ab86, 0, -17, 12.6); E.round("lawn", 0x68893e, 0, -17, 5.6, 0.075); E.ground("setts", 0xc2ab86, -11.5, 11.5, -8, 0.4); E.fountain(0, -17, 2.4, 0xd8c7a2); E.strip("setts", 0xc2ab86, [[8, -18], [27, -18]], 2.6);
      E.bounds(-45, 45, -45, 45, { key: "stucco", col: W[1], h: 2.4, tile: CL, plinth: 0xb99a72, step: 6, gate: { x: 0, w: 5 }, open: "B" }); E.gate(...this.gate, { key: "stucco", col: W[1], h: 2.6, pw: 1.3, ph: 3.6, cap: CL });
      { const g = E.cottage({ x: 8.2, z: -41, w: 6, d: 5, h: 3, f: "L", desk: true, wall: W, frame: FR, glass: "sash" }); E.hip({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3, pitch: 0.42, ov: 0.5, key: "clay", col: CL, edge: 0x7a5a3c, cap: 0xa4583a }); }
      { const g = E.garage({ x: 31, z: -20, f: "L", n: 5, bay: 3.8, d: 7.6, h: 3.3, wall: W, doorCol: 0x7a5434, lintel: 0x5a3f28 }); tile({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.3 }); E.ground("setts", 0xc2ab86, 19, 27.3, -30.4, -9.6); }
      E.tennis(-32, -23, { col: 0xb0623e, out: 0x5f7a42 }); E.fence(-22.6, -42, -22.6, -5.4, { kind: "rail", key: "brick", col: 0x9a5a45, h: 2 });
      E.pool(4, 32.5, 17, 8, { deck: [4, 4, 4, 5], key: "pave", col: 0xdccaa2, y: 0.12 }); for (const x of [-2.4, 0.6, 3.6, 6.6, 9.6]) E.lounger(x, 39.4, 0, -1, 0.12, 0xf4efe2); E.parasol(-0.9, 40.4, 1.5, 0xe9dcc0, 0.12); E.parasol(8.1, 40.4, 1.5, 0xe9dcc0, 0.12); E.spa(-8.5, 30.6, 1.3, 0xd8c7a2);
      { const g = E.poolhouse({ x: 25.4, z: 32, w: 5.4, d: 10, h: 3, f: "L", wall: W, cloth: 0xe9dfca, wood: 0x8a5e3a, post: { r: 0.19, seg: 10, col: 0xe2cfa6 } }); tile({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3 }); }
      { const g = E.cottage({ x: 36, z: 8, w: 7, d: 9.4, h: 2.9, f: "L", wall: W, frame: FR, quilt: 0xb0623e }); tile({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9 }); E.strip("pave", 0xcdb68c, [[20.4, 8], [32.4, 8]], 0.8); }
      E.rail(-45, 44.6, 1.4, 44.6, 0.05, { kind: "stone", col: ST }); E.rail(6.6, 44.6, 45, 44.6, 0.05, { kind: "stone", col: ST }); E.jetty(4, 44.4, "B", 20, 2.6, 0.62); E.strip("pave", 0xcdb68c, [[4, 40.6], [4, 45]], 1.4);
      for (const s of [-1, 1]) for (const z of [-40, -35, -30]) E.tree("cypress", s * 5, z, 8.5); for (const x of [-15.5, 15.5]) for (const z of [-24, -16]) E.tree("palm", x, z, 9); for (const [x, z] of [[-19, 34], [-13, 40], [-23, 26], [18, 42], [31, 41], [40, 26], [40, -4], [-42, 14]]) E.tree("palm", x, z, 8.5); for (const [x, z] of [[-36, 22], [-31, 31], [-38, 36], [-29, 16], [24, 14], [28, -36], [38, -38]]) E.tree("olive", x, z, 4.6);
      for (const [a, b, c, d] of [[-10.6, -4, -1, 0.2], [4, 10.6, -1, 0.2], [-15.6, -12, 0, 4], [-28, -26.4, 0, 10], [20.4, 21.6, -5, 9]]) E.bed(a, b, c, d, [0x6a8a3c, 0xc4487a, 0xe2a23a, 0x86a34a], { h: 0.7 });
    },
  });

  /* ==================== THE GLASS LEDGE ====================
     Concrete and glass: a two-storey spine of board-marked concrete, a hall of glass to one side of it, a long low wing to the
     other, and slabs that run out past the walls until they are terraces, the biggest of them over the edge of the pool. */
  L.push({
    id: "ledge", manner: "modern", name: "The Glass Ledge", address: "2 Breakwater Drive", price: 46000000, beds: 4, baths: 4, sqft: 11000,
    blurb: "Board-marked concrete and glass on the shore: a deck held out over the pool on two posts, a glass hall to the sea, gym and sauna, a walled motor court with four bays, a helipad.",
    x: 1000, z: 441, q: 2, land: [-46, 46, -46, 46], gate: [14, -45, 5.4], road: 31, main: { x: 0, z: 8, w: 14, d: 20, st: 2, fh: 3.7, door: "F", wall: ["concrete", 0xbdb9b0] },
    *build(E) {
      const W = ["concrete", 0xbdb9b0], TK = 0x9a6b42, DK = 0x23272a, SL = 0xd8d5cc, big = { sill: null, surround: null };
      E.set = { main: this.main, hall: { x: 15, z: 10, w: 16, d: 12, fh: 4.6 }, wing: { x: -17.5, z: 4, w: 21, d: 10, fh: 3.7 }, spa: { x: -24, z: 13, w: 8, d: 8, fh: 3.3 } };
      E.links = [["main", "hall", 0, 12.6, 2.4, 2.8], ["main", "wing", 0, 0.4, 1.5, 2.6], ["wing", "spa", 0, -24, 1.2, 2.25, "glass", DK]];
      const B = yield* E.block("main", {
        name: "The Glass Ledge", portal: { fr: DK, side: 0.56, low: 0, lights: "plain", head: "panel", wood: 0x7a5434, over: 0.44, case: 0.12, top: 2.98 }, door: "F", wall: W, frame: DK, style: "curtain", doorCol: 0x7a5434, trimCol: 0x8d8a82, trim: big,
        win(H) { H.at("F", 0, 4.4, 2.6, 0.35, 3.2); H.at("F", 0, -4.4, 1, 0.35, 3.2); H.at("F", 1, -3, 5.4, 0.4, 3.2); H.at("F", 1, 4, 2.4, 1.2, 3.2); H.row("B", 0, 2, -4.6, 4.6, 3.6, 0.32, 3.2); H.row("B", 1, 2, -4.6, 4.6, 3.6, 0.32, 3.3); H.at("L", 1, 13.5, 6, 0.4, 3.2); H.at("R", 1, 5.5, 0.8, 1.5, 3.2); H.at("R", 1, 7.9, 0.8, 1.5, 3.2); H.at("L", 0, 13.6, 6, 0.4, 3.2); H.at("R", 1, 14.4, 4.4, 1.3, 3.2); H.at("L", 1, 3, 3, 1.4, 3.2); },
        ways: [["B", 0, 0, 2, 2.8, "glass", DK], ["B", 1, 0, 2, 2.8, "glass", DK]],
        rooms: { ceil: [3.2, 3.2], stair: { x0: -0.5, x1: 1, z0: 0.6, z1: 6.4, wall: [1, 3] },
          r: [[0, "hall", -7, 1, -2, 9], [0, "den", 1, 7, -2, 2.4], [0, "kitchen", 1, 7, 2.4, 9], [0, "dining16", -7, 7, 9, 18], [1, "landing", -7, 1, -2, 9], [1, "bed", 1, 7, -2, 4.4], [1, "wardrobe", 1, 3.9, 4.4, 9], [1, "bath", 3.9, 7, 4.4, 6.7], [1, "bath", 3.9, 7, 6.7, 9], [1, "master", -7, 7, 9, 18]],
          d: [[0, 1, -0.9, 0.9, "the study"], [0, -4, 9, 2.4, "the dining hall", { open: 1 }], [0, 4, 9, 2.4, "the kitchen", { open: 1 }], [0, 1, 7.7, 1.1, "the kitchen", { open: 1 }], [1, 1, -0.9, 0.9, "the front bedroom"], [1, 5.4, 4.4, 0.85, "the bathroom"], [1, -4, 9, 1.1, "the master suite"], [1, 2.4, 9, 0.85, "the dressing room"], [1, 5.6, 9, 0.85, "the bathroom"]] },
      });
      const slab = (x0, x1, z0, z1, y, ov) => E.flat({ x0: x0, x1: x1, z0: z0, z1: z1, y: y, h: 0.36, ov: ov, col: SL, under: TK });
      slab(-7, 7, -2, 18, B.top - 0.02, [1.4, 1.4, 2.6, 5.4]); B.belt("paint", 0x9b978e, 3.56, 3.72, 0.06);
      // the ledge: the deck upstairs goes on out over the water
      E.flat({ x0: -7, x1: 7, z0: 18, z1: 28.6, y: 3.3, h: 0.4, col: SL, under: TK, topKey: "planks", topCol: 0xa98258 }); for (const [a, b, c, d] of [[-7, 28.5, 7, 28.5], [-6.92, 18.2, -6.92, 28.5], [6.92, 18.2, 6.92, 28.5]]) E.rail(a, b, c, d, 3.72, { kind: "glass", col: 0x9aa0a4 }); for (const s of [-1, 1]) E.column(s * 5.2, 23, 0, 3.3, 0.17, 0x8d8a82, { seg: 14 });
      E.lounger(-4, 26, 0, 1, 3.72, 0xefece4); E.lounger(-2.6, 26, 0, 1, 3.72, 0xefece4); E.sofa(3.6, 21, 0, 1, 2.6, 0x8b9196, 3.72, 0x3a3d40); E.table(3.6, 22.5, 1.2, 0.7, 0.4, 3.72, "boards", TK); E.firepit(3.6, 25.6, 0.5, 0x9b978e, "cast");
      { const K = yield* E.block("hall", { door: "F", wall: W, frame: DK, style: "curtain", doorCol: DK, trimCol: 0x8d8a82, trim: big, win(H) { H.at("F", 0, 10.4, 3.4, 0.35, 4.2); H.at("F", 0, 19.6, 3.4, 0.35, 4.2); H.row("R", 0, 3, 6.4, 13.6, 3.2, 0.32, 4.2); H.at("B", 0, 9.4, 3.2, 0.32, 4.2); H.at("B", 0, 20.6, 3.2, 0.32, 4.2); }, ways: [["B", 0, 13.4, 2.2, 2.8, "glass", DK], ["B", 0, 16.8, 2.2, 2.8, "glass", DK]],
        rooms: { ceil: [4.1], r: [[0, "lounge", 7, 23, 4, 16]] } }); slab(7, 23, 4, 16, K.top - 0.02, [0, 3.4, 2, 5.6]); for (const z of [5, 20.6]) E.column(25.4, z, 0, K.top, 0.13, DK, { square: true, trim: false }); E.chimney(12.6, 6, 1.5, 1.1, K.top, K.top + 1.5, "concrete", W[1], { pots: 0, cap: 0x8d8a82 }); }
      { const K = yield* E.block("wing", { door: "F", wall: ["boards", 0x8a6a4a], frame: DK, style: "curtain", doorCol: DK, trimCol: 0x8d8a82, trim: big, win(H) { for (const x of [-26, -22.6, -11.4]) H.at("F", 0, x, 2.2, 1.7, 3.1); H.row("B", 0, 1, -17.5, -17.5, 3.4, 0.35, 3.2); H.at("B", 0, -9.5, 3.4, 0.35, 3.2); H.at("L", 0, 5, 5, 0.35, 3.2); }, ways: [["B", 0, -13.5, 1, 2.3, "glass", DK]],
        rooms: { ceil: [3.1], r: [[0, "gallery", -28, -7, -1, 1.7], [0, "bed", -12, -7, 1.7, 9], [0, "bath", -15, -12, 1.7, 5.2], [0, "bath", -15, -12, 5.2, 9], [0, "bed", -20, -15, 1.7, 9], [0, "gym", -28, -20, 1.7, 9]], d: [[0, -9.6, 1.7, 0.95, "the east guest room"], [0, -17.4, 1.7, 0.95, "the west guest room"], [0, -24, 1.7, 1.4, "the gym", { open: 1 }], [0, -12, 3.5, 0.85, "the bathroom"], [0, -15, 7, 0.85, "the bathroom"]] } }); slab(-28, -7, -1, 9, K.top - 0.02, [2, 0, 1.8, 2.4]); }
      { const K = yield* E.block("spa", { door: "L", wall: W, frame: DK, style: "curtain", doorCol: 0x7a5434, trimCol: 0x8d8a82, trim: big, win(H) { H.at("B", 0, -24, 5.4, 0.35, 2.9); H.at("R", 0, 14.6, 3.6, 0.35, 2.9); }, rooms: { ceil: [2.8], r: [[0, "spa", -28, -20, 9, 17]] } }); slab(-28, -20, 9, 17, K.top - 0.02, [0.5, 1.6, 0, 1.8]); }
      yield;
      // blades of concrete out into the garden
      E.box("concrete", W[1], -8.3, -7.9, 0, 3.6, -14, -1.6, { solid: true }); E.box("concrete", W[1], 23.6, 24, 0, 2.6, 16, 30, { solid: true });
      E.flat({ x0: -7.8, x1: 1.8, z0: -9, z1: -2.05, y: 3, h: 0.26, col: SL, under: TK }); for (const z of [-8.6]) for (const x of [1.4]) E.column(x, z, 0, 3, 0.08, DK, { square: true, trim: false }); E.terrace(-7.9, 2.4, -9.4, -2.05, 0.14, "pave", 0xb5b1a8); E.lamp(-2.8, 2.94, -6, 1.4, 0.05); E.lamp(-2.8, 2.94, -3.6, 1.4, 0.05, { dark: true });
      E.water(8, 0.04, -7, 11, 6, 0.3, false); for (const [a, b, c, d] of [[2.4, 13.6, -10.1, -10], [2.4, 13.6, -4, -3.9], [13.5, 13.6, -10, -4]]) E.box("concrete", W[1], a, b, 0, 0.16, c - 0.12, d + 0.12); E.boulder(9.6, -6.4, 1, 0x6f6d68);
      E.terrace(-7, 26, 18.05, 23.4, 0.14, "pave", 0xc4c0b6, { plain: true }); E.terrace(7, 26, 16.05, 18.05, 0.14, "pave", 0xc4c0b6, { plain: true }); E.pool(2, 29, 24, 9, { deck: [6, 6, 1.1, 5], col: 0xc4c0b6, y: 0.12 }); E.dining(20, 20, 5, "x", 0.14, TK, 0x3a3d40); E.bbq(24.6, 26, -1, 0, 3.2, "concrete", W[1], 0.12); for (const x of [16, 17.8, 19.6]) E.lounger(x, 36.4, 0, -1, 0.12, 0xefece4);
      E.firepit(-13, 22, 1, 0x9b978e, "cast"); for (const [x, z, nx, nz] of [[-13, 24.6, 0, -1], [-15.8, 22, 1, 0], [-10.2, 22, -1, 0]]) E.sofa(x, z, nx, nz, 2.4, 0x8b9196, 0.06, 0x3a3d40); E.ground("gravel", 0xa9a59b, -17.5, -8.4, 18, 26.5);
      E.ground("lawn", 0x66803f, -46, 46, -46, 46); E.strip("pave", 0xb5b1a8, [[14, -56], [14, -30], [2, -22]], 2.9); E.ground("pave", 0xb5b1a8, -15.2, 12, -31, -10.6);
      E.bounds(-45, 45, -45, 45, { key: "cast", col: W[1], h: 2.6, cap: 0x9b978e, piers: false, gate: { x: 14, w: 5.4 }, open: "B" }); E.gate(...this.gate, { key: "concrete", col: W[1], h: 2.5, pw: 1.4, ph: 3, cap: 0x9b978e, style: "steel", leaf: 0x2f3437, top: "none" });
      { const g = E.cottage({ x: 22, z: -40, w: 6.4, d: 5, h: 2.9, f: "L", desk: true, wall: W, frame: DK, glass: "pane", inner: 0xd8d5cc }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.28, ov: [1.6, 0.4, 0.4, 0.4], col: SL, under: TK }); }
      { const g = E.garage({ x: -19, z: -20.8, f: "R", n: 4, d: 7.6, h: 3.1, wall: W, doorCol: 0x3a4044, inner: 0xd8d5cc, lintel: 0x8d8a82 }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.1, h: 0.34, ov: [0.3, 2, 0.3, 0.3], col: SL, under: TK }); }
      E.helipad(33, -25, 8); E.strip("gravel", 0xa9a59b, [[24, -25], [14, -25]], 1.2); E.tennis(-35.6, -25.4, { col: 0x3a5f86, out: 0x51606a }); 
      { const g = E.cottage({ x: 36, z: 4, w: 7, d: 9, h: 2.9, f: "L", wall: ["boards", 0x8a6a4a], frame: DK, glass: "pane", quilt: 0x8b9196 }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.28, ov: [1.6, 0.4, 0.5, 0.5], col: SL, under: TK }); E.strip("gravel", 0xa9a59b, [[27.6, 4], [32.4, 4]], 0.9); }
      { const g = E.poolhouse({ x: 35.6, z: 29, w: 5.6, d: 10, h: 2.9, f: "L", wall: W, cloth: 0x8b9196, wood: TK, post: { square: true, trim: false, r: 0.07, col: DK } }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.3, ov: [1.8, 0.3, 0.6, 0.6], col: SL, under: TK }); }
      E.rail(-22, 44.6, 45, 44.6, 0.05, { kind: "glass", col: 0x9aa0a4 }); E.jetty(-23.5, 44.6, "B", 18, 2.4, 0.6, { col: 0x9a8a74 });
      for (const [x, z] of [[-40, 38], [-34, 34], [-41, 27], [-31, 40], [-37, 21], [-42, -4], [40, -40], [42, -10], [26, -8], [30, -12], [-33, 2], [42, 16], [28, 40]]) E.tree("pine", x, z, 12); for (const [x, z, r] of [[-30, -3.4, 1.2], [-32, -4.6, 0.8], [27, 34, 0.9], [-9, 27.6, 0.8], [18, -14, 0.9], [19.4, -15.4, 0.6]]) E.boulder(x, z, r, 0x7d7a74);
      E.bed(-28, -9, -3.2, -1.9, [0x7d8a5a, 0x9aa06a, 0xb8a86a], { h: 0.7 }); E.bed(7.6, 22.6, 0.4, 1.8, [0x7d8a5a, 0x9aa06a, 0xb8a86a], { h: 0.7 }); E.bed(-46, -26, 12, 13.2, [0x5a7a3a, 0x7d8a5a], { h: 0.8 });
    },
  });

  /* ==================== CHATEAU VERRIERES ====================
     A French chateau: a corps de logis under a mansard, a pavilion with a roof of its own at each end, two low wings that make
     the court of honour, and a round tower with a slate cap at each corner of the garden front. */
  L.push({
    id: "verrieres", manner: "palace", name: "Château Verrières", address: "17 Redhollow Chase", price: 89000000, beds: 4, baths: 4, sqft: 13100,
    blurb: "A château in pale stone with four roofs of blue slate, a court of honour, an orangery hung as a gallery, library, cinema and 4 baths; canal, broderie, a stable court with five coach doors, tennis and pool.",
    x: -3020, z: -2876, q: 1, land: [-50, 50, -50, 50], gate: [0, -49, 6], road: 20.5, main: { x: 0, z: 12, w: 22, d: 12, st: 2, fh: 4, door: "F", wall: ["ashlar", 0xe6d8b8] },
    *build(E) {
      const W = ["ashlar", 0xe6d8b8], ST = 0xefe6cf, SL = 0x4d5a6b, FR = 0xe9e4d6, LEAD = 0x7d868c, BOX = 0x35532b, LAWN = 0x5f7f3c, GV = 0xd6c8a4;
      E.set = { main: this.main, pavW: { x: -14.5, z: 12, w: 7, d: 15, st: 2, fh: 4 }, pavE: { x: 14.5, z: 12, w: 7, d: 15, st: 2, fh: 4 }, wingW: { x: -14.5, z: -5, w: 7, d: 19, fh: 4 }, wingE: { x: 14.5, z: -5, w: 7, d: 19, fh: 4 } };
      E.links = [["main", "pavW", 0, 12, 1.7, 2.6], ["main", "pavE", 0, 7.8, 1, 2.25, "house", FR], ["main", "pavE", 0, 14.6, 1.1, 2.25, "house", FR], ["main", "pavW", 1, 8.6, 0.95, 2.25, "house", FR], ["main", "pavW", 1, 15.6, 0.95, 2.25, "house", FR], ["main", "pavE", 1, 8.6, 0.95, 2.25, "house", FR], ["main", "pavE", 1, 15.6, 0.95, 2.25, "house", FR], ["pavW", "wingW", 0, -14.5, 1.7, 2.6], ["pavE", "wingE", 0, 14.5, 1.1, 2.25, "house", FR]];
      const tall = { surround: [0.17, 0.06, ST], sill: [0.12, 0.12, ST], head: "key" }, arch = { surround: [0.17, 0.06, ST], sill: [0.12, 0.12, ST], arch: true, keystone: true }, o0 = { wall: W, frame: FR, style: "sash", doorCol: 0x34506a, trimCol: ST };
      const rows = (H, f, n, a0, a1, w) => { H.row(f, 0, n, a0, a1, w, 0.45, 3.4, { trim: arch }); H.row(f, 1, n, a0, a1, w, 0.55, 3.2); };
      const dress = (B) => { B.belt("paint", ST, 0, 0.42, 0.1); if (B.st > 1) B.belt("paint", ST, 3.84, 4.1, 0.1); B.quoins("ashlar", 0xefe6cf, 0.42, B.top - 0.4, 0.44, 0.8, 0.05); B.cornice("paint", ST, B.top - 0.42, [[0.14, 0.12], [0.18, 0.28], [0.12, 0.42]]); B.dentils("paint", ST, B.top - 0.28, 0.15, 0.13, 0.2, 0.23); };
      const B = yield* E.block("main", Object.assign({
        name: "Château Verrières", portal: { fr: 0x23272a, key: "ashlar", col: ST, case: 0.24, head: "fan", over: 0.62, key1: 1, top: 3.4, lamps: [1.5, 2.45, 1.2] }, door: "F", trim: tall, wayTrim: { surround: [0.17, 0.06, ST], arch: true, keystone: true },
        win(H) { rows(H, "F", 2, -9.2, -6.2, 1.35); rows(H, "F", 2, 6.2, 9.2, 1.35); H.row("F", 0, 2, -2.7, 2.7, 1.2, 0.45, 3.4, { trim: arch }); H.row("F", 1, 3, -2.7, 2.7, 1.3, 0.35, 3.3, { trim: Object.assign({}, tall, { head: "cornice" }) }); H.row("B", 1, 2, -9.2, -6.2, 1.35, 0.55, 3.2); H.row("B", 1, 2, 6.2, 9.2, 1.35, 0.55, 3.2); H.row("B", 1, 3, -2.7, 2.7, 1.3, 0.35, 3.3); },
        ways: [-9.2, -6.2, -2.7, 0, 2.7, 6.2, 9.2].map((x) => ["B", 0, x, 1.35, 3.1, "glass", FR]),
        rooms: { ceil: [3.5, 3.4], stair: { x0: 2.5, x1: 4, z0: 8.3, z1: 14.4, wall: [4, 11] },
          r: [[0, "hall", -4, 4, 6, 18], [0, "lounge", -11, -4, 6, 18], [0, "dining16", 4, 11, 6, 18], [1, "landing", -4, 4, 6, 18], [1, "master", -11, -4, 6, 18], [1, "bed", 4, 11, 6, 12], [1, "bed", 4, 11, 12, 18]],
          d: [[0, -4, 12, 2, "the grand salon", { open: 1 }], [0, 4, 16.4, 1.7, "the dining room", { open: 1 }], [1, -4, 12, 1.1, "the state bedroom"], [1, 4, 7.1, 0.95, "the court bedroom"], [1, 4, 16.6, 0.95, "the garden bedroom"]] },
      }, o0));
      dress(B);
      const y = B.top; E.mansard({ x0: -11, x1: 11, z0: 6, z1: 18, y: y, h: 3, in: 1.1, top: 0.34, key: "slate", col: SL, edge: ST, cap: LEAD });
      for (const f of ["F", "B"]) { const z = f === "F" ? 5.95 : 18.05; for (const x of [-9, -6.2, 6.2, 9].concat(f === "B" ? [-2.7, 0, 2.7] : [])) E.dormer({ x: x, z: z + (f === "F" ? 0.35 : -0.35), f: f, y: y + 0.55, w: 1.45, h: 1.55, len: 1.6, wall: ["ashlar", W[1]], key: "slate", col: SL, frame: ST, round: true }); }
      for (const x of [-7.6, 7.6]) E.chimney(x, 12, 2.2, 0.9, y + 2.5, y + 5.8, "ashlar", W[1], { pots: 4 });
      // the frontispiece: four pilasters, a pediment, a balcony over the door
      for (const x of [-4.2, -1.35, 1.35, 4.2]) { B.pilaster("F", x, "ashlar", ST, 0.6, 0.1, 3.9, 0.18); B.pilaster("F", x, "ashlar", ST, 0.55, 4.1, y - 0.4, 0.16); }
      E.gable({ axis: "z", x0: -4.6, x1: 4.6, z0: 5.6, z1: 10, y: y + 0.12, pitch: 0.46, ov: 0.35, rake: 0.3, th: 0.16, key: "slate", col: SL, edge: ST, wall: ["ashlar", ST], ends: [1, 0], barge: ST, gutter: false, cap: LEAD }); E.box("ashlar", ST, -4.6, 4.6, y - 0.42, y + 0.12, 5.6, 6.2); E.g.lathe("paint", ST, 0, 5.5, [[0.62, y + 0.6], [0.62, y + 0.6]], 3);
      E.box("paint", ST, -1.9, 1.9, 3.86, 4.02, 5, 6, { skip: "" }); E.rail(-1.9, 5.06, 1.9, 5.06, 4.02, { kind: "iron", h: 0.95 }); for (const s of [-1, 1]) { E.rail(s * 1.86, 5.1, s * 1.86, 5.9, 4.02, { kind: "iron", h: 0.95 }); E.box("paint", ST, s * 1.5 - 0.14, s * 1.5 + 0.14, 3.3, 3.86, 5.2, 5.95); }
      yield;
      for (const [id, s] of [["pavW", -1], ["pavE", 1]]) {
        const K = yield* E.block(id, Object.assign({
          door: s < 0 ? "L" : "R", trim: tall, win(H) { rows(H, s < 0 ? "L" : "R", 2, 6.8, 17.2, 1.35); rows(H, "B", 2, s * 14.5 - 1.5, s * 14.5 + 1.5, 1.2); H.row("F", 1, 2, s * 14.5 - 1.5, s * 14.5 + 1.5, 1.2, 0.55, 3.2); rows(H, s < 0 ? "R" : "L", 1, 5.3, 5.3, 0.8); },
          rooms: s < 0 ? { ceil: [3.5, 3.4], r: [[0, "bookroom", -18, -11, 4.5, 19.5], [1, "bath", -18, -11, 4.5, 11.6], [1, "wardrobe", -18, -11, 11.6, 19.5]], d: [[1, -16, 11.6, 0.9, "the dressing room"]] }
            : { ceil: [3.5, 3.4], r: [[0, "pantry", 11, 18, 4.5, 9.4], [0, "cinema", 11, 18, 9.4, 19.5], [1, "bath", 11, 18, 4.5, 11.6], [1, "bath", 11, 18, 11.6, 19.5]] },
        }, o0));
        dress(K); const y2 = K.top, r = E.rings({ x0: s * 14.5 - 3.5, x1: s * 14.5 + 3.5, z0: 4.5, z1: 19.5, key: "slate", col: SL, edge: ST, cap: LEAD, rings: [[0.4, y2 + 0.1], [0.12, y2 + 0.45], [-1.5, y2 + 4.6], [-1.9, y2 + 4.75], [-3.5, y2 + 5.7]] }); void r;
        for (const e of [-1, 1]) { const z = 12 + e * 5.6; E.g.lathe("paint", LEAD, s * 14.5, z, [[0.16, y2 + 5.6], [0.08, y2 + 6.3], [0.2, y2 + 6.5], [0.03, y2 + 7.3]], 8); } E.dormer({ x: s * 14.5, z: 4.55, f: "F", y: y2 + 0.7, w: 1.7, h: 1.8, len: 1.7, wall: ["ashlar", W[1]], key: "slate", col: SL, frame: ST, round: true }); E.dormer({ x: s * 14.5, z: 19.45, f: "B", y: y2 + 0.7, w: 1.7, h: 1.8, len: 1.7, wall: ["ashlar", W[1]], key: "slate", col: SL, frame: ST, round: true });
        // the round tower on the garden corner
        const tx = s * 18.4, tz = 20.2, R = 1.9; E.g.lathe("ashlar", W[1], tx, tz, [[R + 0.1, 0], [R + 0.1, 0.44], [R, 0.44], [R, y2 + 0.9], [R + 0.22, y2 + 1.1], [R + 0.3, y2 + 1.3]], 22, { keep: true }); E.cone("slate", SL, tx, tz, R + 0.5, y2 + 1.3, 5.4, 22, { prof: [[R + 0.5, y2 + 1.25], [R * 0.74, y2 + 2.9], [0.02, y2 + 6.7]], bare: true }); E.g.lathe("paint", LEAD, tx, tz, [[0.12, y2 + 6.4], [0.05, y2 + 7], [0.15, y2 + 7.15], [0.02, y2 + 7.9]], 8); E.solid(tx - 1.4, tx + 1.4, tz - 1.4, tz + 1.4, 0, 9);
        for (const yy of [1.4, 5.4]) for (const a of [0.8, 2.3]) if (!E.far) { const q = [tx + s * Math.cos(a - 0.4) * (R - 0.04), tz + Math.sin(a - 0.4) * (R - 0.04)]; E.at("paint", ST, q[0], yy + 0.7, q[1], 0.5, 1.7, 0.5, { ry: 0.3 }); E.at("paint", 0x26323a, tx + s * Math.cos(a - 0.4) * (R + 0.02), yy + 0.7, tz + Math.sin(a - 0.4) * (R + 0.02), 0.42, 1.4, 0.5, { ry: 0.3 }); }
      }
      yield;
      for (const [id, s] of [["wingW", -1], ["wingE", 1]]) {
        const K = yield* E.block(id, Object.assign({
          door: s < 0 ? "R" : "L", trim: arch, win(H) { H.row(s < 0 ? "L" : "R", 0, 6, -12.6, 2.6, 1.4, 0.45, 3.4); H.row(s < 0 ? "R" : "L", 0, 2, -12.6, -9, 1.4, 0.45, 3.4); H.row(s < 0 ? "R" : "L", 0, 2, -1, 2.4, 1.4, 0.45, 3.4); H.at("F", 0, s * 14.5, 1.8, 0.45, 3.4); },
          rooms: s < 0 ? { ceil: [3.5], r: [[0, "gallery", -18, -11, -14.5, 4.5]] } : { ceil: [3.3], r: [[0, "kitchen", 11, 18, -3, 4.5, { also: "island" }], [0, "staffroom", 11, 18, -7.4, -3], [0, "bed", 11, 15.2, -14.5, -7.4], [0, "bath", 15.2, 18, -14.5, -7.4]], d: [[0, 14, -3, 1, "the kitchen"], [0, 13, -7.4, 0.9, "the housekeeper's room"], [0, 15.2, -11, 0.85, "the bathroom"]] },
        }, o0));
        dress(K); E.rings({ x0: s * 14.5 - 3.5, x1: s * 14.5 + 3.5, z0: -14.5, z1: 4.42, key: "slate", col: SL, edge: ST, cap: LEAD, rings: [[0.4, K.top + 0.1], [0.12, K.top + 0.4], [-3.5, K.top + 3.4]] }); for (const z of [-10.4, -5, 0.4]) E.dormer({ x: s * 11.35, z: z, f: s < 0 ? "R" : "L", y: K.top + 0.55, w: 1.2, h: 1.2, len: 1.6, wall: ["ashlar", W[1]], key: "slate", col: SL, frame: ST, round: true });
      }
      yield;
      E.terrace(-4, 4, 3.6, 5.92, 0.14, "pave", 0xd9cdb0); E.steps("F", 0, 3.6, 8, 0.14, 0, "pave", 0xd9cdb0);
      // the grounds: the court of honour, the great walk, the canal
      E.ground("lawn", LAWN, -50, 50, -50, 50); E.strip("gravel", GV, [[0, -60], [0, -30]], 3.2); E.ground("gravel", GV, -10.9, 10.9, -17, 5.9); E.round("gravel", GV, 0, -24, 11); E.round("lawn", LAWN, 0, -24, 6, 0.075); E.fountain(0, -24, 2.9, 0xe0d5bb);
      E.bounds(-49, 49, -49, 49, { kind: "rail", key: "ashlar", col: 0xd9cba8, pcol: 0xe6d8b8, h: 2.6, base: 0.7, step: 5, gate: { x: 0, w: 6 }, side: { kind: "wall", key: "rubble", col: 0xc9bb98, h: 2.4, step: 8 } }); E.gate(...this.gate, { key: "ashlar", col: 0xe6d8b8, h: 3.4, pw: 1.3, ph: 4.2, top: "ball" });
      for (const s of [-1, 1]) { const g = E.cottage({ x: s * 9, z: -44.6, w: 6, d: 6, h: 3.4, f: s < 0 ? "R" : "L", desk: s < 0, wall: W, frame: FR, y: 0 }); E.rings({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, key: "slate", col: SL, edge: ST, cap: LEAD, rings: [[0.4, 3.55], [0.1, 3.9], [-1.6, 6.6], [-3, 7.2]] }); }
      E.avenue("lime", 0, -38, -36, 6, 6.6, 9); for (const s of [-1, 1]) for (const z of [-34, -28, -22, -16]) E.topiary(s * 13.4, z, 2.8, "cone", BOX);
      { const g = E.garage({ x: -40, z: -20, f: "R", n: 5, bay: 3.9, dw: 3, dh: 2.8, d: 8, h: 3.7, wall: W, doorCol: 0x34506a, lintel: ST }); E.rings({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, key: "slate", col: SL, edge: ST, cap: LEAD, rings: [[0.4, 3.8], [0.1, 4.1], [-1.4, 6.4], [-4, 7.2]] }); for (const z of [-27.6, -20, -12.4]) E.dormer({ x: -36.4, z: z, f: "R", y: 4.3, w: 1.3, h: 1.3, len: 1.4, wall: ["ashlar", W[1]], key: "slate", col: SL, frame: ST, round: true }); }
      E.ground("setts", 0xb3a78f, -36, -20.4, -30.4, -9.6); E.strip("gravel", GV, [[-21, -22], [-10, -23]], 2.6); E.strip("gravel", GV, [[-26, -10], [-26, -2]], 1.6);
      { const g = E.stables({ x: -41.4, z: 6, n: 4, f: "R", d: 5, wall: W, doorCol: 0x34506a }); E.hip({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3, pitch: 0.95, ov: 0.45, key: "slate", col: SL, edge: ST, cap: LEAD }); E.ground("gravel", GV, -38.6, -26, -2, 14); E.fence(-26, 1, -26, 14, { kind: "ranch", col: 0xe6e0d0, h: 1.3 }); }
      E.tennis(35, -20, { col: 0x9a5a3e, out: 0x53703f }); E.fence(25.4, -40, 25.4, -2, { key: W[0], col: W[1], cap: ST, h: 2.2 });
      E.terrace(-10.4, 10.4, 18.05, 23.2, 0.14, "pave", 0xd9cdb0); E.rail(-10.4, 23.2, -2.6, 23.2, 0.14, { kind: "stone", col: ST }); E.rail(2.6, 23.2, 10.4, 23.2, 0.14, { kind: "stone", col: ST }); for (const x of [-9.6, -3.4, 3.4, 9.6]) E.pot(x, 22.2, 0.8, 0xcfc3a4, "cone", { square: true }); E.dining(6.6, 20.8, 4, "x", 0.14, 0x8a7a60, 0xe7e2d6); E.sofa(-6.4, 22.3, 0, -1, 2.4, 0xe9e4d8, 0.14); E.table(-6.4, 20.8, 1.2, 0.7, 0.42, 0.14, "boards", 0x8a7a60);
      E.parterre(-9.6, 34, 13, 17, { col: BOX, flower: [0xc26a86, 0xe9e2c8, 0x8f7fc0, 0xc26a86], path: GV }); E.parterre(9.6, 34, 13, 17, { col: BOX, flower: [0xe9e2c8, 0xc26a86, 0xc26a86, 0x8f7fc0], path: GV }); E.ground("gravel", GV, -2.2, 2.2, 23.2, 44); E.fountain(0, 46, 1.6, 0xe0d5bb);
      for (const s of [-1, 1]) for (let z = 26; z < 44; z += 4.4) E.topiary(s * 18.6, z, 3, "column", BOX);
      E.fence(21.4, 24, 21.4, 47, { key: W[0], col: W[1], cap: ST, h: 2.2 }); E.pool(35, 33, 8, 17, { deck: [5, 4.4, 4, 4], col: 0xdccfae, y: 0.12 }); for (const z of [27, 30.4, 33.8, 37.2]) E.lounger(29.2, z, 1, 0, 0.12, 0xf4efe2); { const g = E.poolhouse({ x: 35, z: 18.6, w: 13, d: 5, h: 3.4, f: "B", wall: W, post: { r: 0.21, col: ST } }); E.box("paint", ST, g.x0, g.x1, 3.4, 3.7, g.z0, g.z1 + 0.1, { skip: "" }); E.hip({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.7, pitch: 0.6, ov: 0.35, key: "slate", col: SL, edge: ST, cap: LEAD }); }
      { const g = E.cottage({ x: -39, z: 34, w: 10, d: 7, h: 3, f: "F", wall: ["rubble", 0xcdbf9c], frame: 0x4a6478, sillY: 0.8 }); E.gable({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3, pitch: 1.05, ov: 0.4, key: "slate", col: SL, edge: ST, wall: ["rubble", 0xcdbf9c] }); E.chimney(-43.4, 34, 0.8, 1.2, 3, 7.6, "rubble", 0xcdbf9c, { pots: 2 }); for (let i = 0; i < 3; i++) E.bed(-46, -32, 40 + i * 2.8, 41.8 + i * 2.8, [[0x6f8f3c, 0x86a34a], [0x8a5a7a, 0x7d6a9a], [0x4d6b34, 0xb84a3a]][i], { h: 0.5 }); }
      for (const [x, z] of [[-24, 24], [-27, 34.4], [-24, 44.4], [-46, 20], [22, -45], [44, -46], [-22, -46], [-34, -44], [-46, -36], [46, 10], [24, 6]]) E.tree("oak", x, z, 12); for (const x of [-20.6, 20.6]) E.bed(x - 1.2, x + 1.2, -13, 3, [0x4a6a34, 0xc26a86, 0xe9e2c8], { h: 0.6 }); for (const s of [-1, 1]) E.lampPost(s * 9.8, -14.4, 3.2, 0x23272a);
    },
  });

  /* ==================== THE HALLORAN HOUSE ====================
     Mid-century modern: a long glass room under one low gable that sails out over the terrace, a stone chimney through it, a flat
     roofed kitchen wing, a bedroom block of two low storeys, a breezeway to the carport side. */
  L.push({
    id: "halloran", manner: "modern", name: "The Halloran House", address: "44 Larkspur Terrace", price: 14200000, beds: 4, baths: 4, sqft: 8000,
    blurb: "A 1958 post-and-beam spread on an acre and a half: glass gables, a stone hearth wall, breezeway, sunken fire pit, pool with a cabana, guest casita, four-car garage, 4 baths.",
    photo: [0.3, 2.5, 60], x: -1452, z: -956, q: 3, land: [-48, 48, -46, 46], gate: [17, -45, 5.4], road: 13, main: { x: 0, z: 6, w: 20, d: 12, st: 1, fh: 4.4, door: "F", wall: ["rubble", 0xa89478] },
    *build(E) {
      const RB = ["rubble", 0xa89478], RW = ["boards", 0x8f5f3c], WH = ["stucco", 0xe9e4d6], BM = 0x5a3a26, OR = 0xc9622c, TE = 0x3f7a78, FR = 0x3a2a20, RF = 0x8f8a80;
      E.set = { main: this.main, beds: { x: -19, z: 5, w: 18, d: 10, st: 2, fh: 2.9 }, kitchen: { x: 16, z: 9, w: 12, d: 12, fh: 3.2 } };
      E.links = [["main", "beds", 0, 8.4, 1.4, 2.4], ["main", "kitchen", 0, 6, 1.8, 2.5], ["main", "kitchen", 0, 10.8, 1.1, 2.25, "house", FR]];
      const none = { surround: null, sill: null };
      const B = yield* E.block("main", {
        name: "The Halloran House", portal: { fr: FR, side: 0.5, low: 0, lights: "plain", key: "boards", col: BM, case: 0.16, over: 0.46, top: 3.1, lamps: [2.0, 2.2, 0.9] }, door: "F", wall: RB, faces: { B: RW }, frame: FR, style: "curtain", doorCol: OR, trimCol: BM, trim: none,
        win(H) { H.at("F", 0, 2.1, 1.7, 0.32, 4); H.at("F", 0, -2.1, 1.7, 0.32, 4); H.at("F", 0, 7, 3, 2.3, 3.9); H.at("F", 0, -7, 3, 2.3, 3.9); H.row("B", 0, 2, -8, -4.6, 3, 0.32, 4); H.row("B", 0, 2, 4.6, 8, 3, 0.32, 4);},
        ways: [["B", 0, -1.4, 2.2, 2.7, "glass", FR], ["B", 0, 1.4, 2.2, 2.7, "glass", FR]],
        rooms: { ceil: [4], r: [[0, "foyer", -3.4, 3.4, 0, 4], [0, "bar", -10, -3.4, 0, 4], [0, "den", 3.4, 10, 0, 4], [0, "lounge", -10, 10, 4, 12]], d: [[0, 0, 4, 3.4, "the long room", { open: 1, h: 3 }], [0, -6.4, 4, 2, "the bar", { open: 1 }], [0, 7, 4, 1.1, "the study"]] },
      });
      E.gable({ axis: "z", x0: -10, x1: 10, z0: 0, z1: 12, y: B.top - 0.1, pitch: 0.2, ov: [0.3, 0.3], rake: [3.2, 4.2], th: 0.26, key: "gravel", col: RF, edge: 0xf0ece0, under: 0x9a6b42, ends: [0, 0], cap: 0xe6e0d2, gutter: false });
      for (const [z, f] of [[-0.06, 0], [12.06, 1]]) { for (let i = -4; i < 4; i++) { const a = i * 2.5, b = a + 2.5, h = (x) => B.top - 0.1 + 0.2 * (10 - Math.abs(x)); if (!E.far) E.g.face("glass", 0xffffff, [a, B.top - 0.12, z], [b, B.top - 0.12, z], [b, h(b), z], [a, h(a), z], 0, 0, f ? 1 : -1); E.g.face("glow", 0xffffff, [a, B.top - 0.12, z + (f ? -0.02 : 0.02)], [b, B.top - 0.12, z + (f ? -0.02 : 0.02)], [b, h(b), z + (f ? -0.02 : 0.02)], [a, h(a), z + (f ? -0.02 : 0.02)], 0, 0, f ? 1 : -1); E.box("paint", FR, a - 0.04, a + 0.04, B.top - 0.12, Math.max(B.top, h(a)), z - 0.05, z + 0.05, { skip: "" }); } }
      for (const x of [-7.5, -2.5, 2.5, 7.5]) { const h = B.top - 0.16 + 0.2 * (10 - Math.abs(x)); E.box("paint", BM, x - 0.09, x + 0.09, h - 0.28, h, -3, 16, { skip: "" }); E.column(x, -2.7, 0, h - 0.28, 0.075, BM, { square: true, trim: false }); E.column(x, 15.7, 0, h - 0.28, 0.075, BM, { square: true, trim: false }); }
      // the hearth goes out through the roof, its stone on into the front garden as a wall
      E.chimney(-7.9, 7.6, 1.2, 3.2, B.top - 0.2, 7.4, "rubble", RB[1], { pots: 0, cap: 0x8a857a }); E.box("rubble", RB[1], -10.4, -9.95, 0, 2.3, -7.4, 0.02, { solid: true });
      {
        const K = yield* E.block("beds", { door: "F", wall: WH, faces: { L: RW, R: RW }, frame: FR, style: "curtain", doorCol: TE, trimCol: BM, trim: none, win(H) { for (const x of [-26, -22.4, -15.6]) { H.at("F", 0, x, 2.6, 1.5, 2.55); } for (const x of [-25.6, -21, -16.6]) H.at("F", 1, x, 2.8, 1.5, 2.55); H.at("F", 1, -12.2, 1.8, 0.4, 2.55); H.at("B", 0, -25.8, 2.6, 0.4, 2.55); H.at("B", 0, -12.4, 1.8, 0.4, 2.55); H.at("B", 0, -22.5, 1.2, 1.5, 2.55); H.at("B", 1, -25, 4, 0.4, 2.55); H.at("B", 1, -16.6, 3, 0.4, 2.55); H.at("B", 1, -20.6, 1.4, 1.5, 2.55); H.at("L", 0, 6, 3, 1.4, 2.5); }, ways: [["B", 0, -17.6, 1.9, 2.4, "glass", FR], ["B", 1, -12.2, 1.5, 2.3, "glass", FR]],
          rooms: { ceil: [2.6, 2.6], stair: { x0: -11.5, x1: -10, z0: 1.7, z1: 6.3, wall: [-10, 4] }, r: [[0, "hall", -14.4, -10, 0, 10], [0, "corridor", -28, -14.4, 0, 1.9], [0, "bed", -21, -14.4, 1.9, 10], [0, "bath", -24, -21, 1.9, 5.9], [0, "bath", -24, -21, 5.9, 10], [0, "bed", -28, -24, 1.9, 10], [1, "landing", -14.4, -10, 0, 10], [1, "corridor", -28, -14.4, 0, 1.6], [1, "bed", -18.6, -14.4, 1.6, 10], [1, "bath", -22, -18.6, 1.6, 5.8], [1, "bath", -22, -18.6, 5.8, 10], [1, "master", -28, -22, 1.6, 10]],
            d: [[0, -14.4, 0.95, 1, "the passage", { open: 1 }], [0, -17, 1.9, 0.9, "the garden bedroom"], [0, -24, 3.8, 0.85, "the bathroom"], [0, -26, 1.9, 0.95, "the west bedroom"], [0, -21, 8, 0.85, "the bathroom"], [1, -14.4, 0.8, 1, "the passage", { open: 1 }], [1, -16.4, 1.6, 0.9, "the east bedroom"], [1, -18.6, 3.6, 0.85, "the bathroom"], [1, -25, 1.6, 0.95, "the master bedroom"], [1, -22, 8, 0.85, "the bathroom"]] } });
        E.flat({ x0: -28, x1: -10, z0: 0, z1: 10, y: K.top - 0.04, h: 0.34, ov: [1.2, 0, 1.4, 2.6], col: 0xf0ece0, under: 0x9a6b42, topCol: RF }); E.flat({ x0: -28, x1: -10.8, z0: 10, z1: 12.4, y: 2.62, h: 0.26, col: 0xf0ece0, under: 0x9a6b42, topKey: "planks", topCol: 0x9a7650 }); E.rail(-28, 12.3, -10.8, 12.3, 2.9, { kind: "cable", col: BM }); E.rail(-27.9, 10.1, -27.9, 12.3, 2.9, { kind: "cable", col: BM }); E.rail(-10.9, 10.1, -10.9, 12.3, 2.9, { kind: "cable", col: BM }); for (const x of [-27.7, -22.1, -16.5, -11.1]) E.column(x, 12.2, 0, 2.62, 0.06, BM, { square: true, trim: false });
      }
      {
        const K = yield* E.block("kitchen", { door: "F", wall: RW, faces: { B: WH }, frame: FR, style: "curtain", doorCol: TE, trimCol: BM, trim: none, win(H) { H.row("F", 0, 2, 12.6, 19.4, 2.6, 1.2, 2.8); H.row("R", 0, 2, 5.6, 12.4, 3, 1, 2.8); H.at("B", 0, 12.6, 2.6, 0.35, 2.8); H.at("B", 0, 19.6, 2.6, 0.35, 2.8); }, ways: [["B", 0, 16.1, 2.2, 2.5, "glass", FR]],
          rooms: { ceil: [2.9], r: [[0, "kitchen", 10, 22, 3, 9, { also: "island" }], [0, "dining", 10, 22, 9, 15]], d: [[0, 16, 9, 3, "the dining room", { open: 1 }]] } });
        E.flat({ x0: 10, x1: 22, z0: 3, z1: 15, y: K.top - 0.04, h: 0.34, ov: [0, 1.6, 1.4, 3], col: 0xf0ece0, under: 0x9a6b42, topCol: RF });
      }
      yield;
      // the breezeway: a flat roof on thin posts from the garage to the front door, a wall of pierced block beside it
      E.flat({ x0: 2.4, x1: 24, z0: -8, z1: -5.2, y: 2.7, h: 0.24, col: 0xf0ece0, under: 0x9a6b42, topCol: RF, plat: false }); E.flat({ x0: -1.4, x1: 1.4, z0: -8, z1: -3.2, y: 2.7, h: 0.24, col: 0xf0ece0, under: 0x9a6b42, topCol: RF, plat: false }); E.flat({ x0: 1.4, x1: 2.4, z0: -8, z1: -5.2, y: 2.7, h: 0.24, col: 0xf0ece0, under: 0x9a6b42, topCol: RF, plat: false }); for (const x of [-1.2, 5, 10, 15, 20]) { E.column(x, -7.8, 0, 2.7, 0.05, BM, { square: true, trim: false }); if (x > 2) E.column(x, -5.4, 0, 2.7, 0.05, BM, { square: true, trim: false }); }
      E.terrace(-1.6, 24, -8, -5.2, 0.12, "pave", 0xcfc7b4, { plain: true }); E.terrace(-3, 3, -5.2, -0.08, 0.13, "pave", 0xcfc7b4, { plain: true }); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) if (!E.far) { const x = 5.2 + i * 0.44, y = 0.24 + j * 0.44; E.box("paint", 0xf0ece0, x - 0.21, x - 0.13, y - 0.21, y + 0.21, -4.06, -3.86, { skip: "" }); E.box("paint", 0xf0ece0, x - 0.21, x + 0.21, y + 0.13, y + 0.21, -4.06, -3.86, { skip: "" }); E.g.bar("paint", 0xf0ece0, [x - 0.17, y - 0.2, -3.96], [x + 0.2, y + 0.17, -3.96], 0.07, 0.16); } E.solid(5, 9, -4.06, -3.86, 0, 2.7);
      E.ground("lawn", 0x6d8a42, -48, 48, -46, 46); E.strip("pave", 0xb9b4a8, [[17, -56], [17, -34], [19, -24]], 2.8, 0.06); E.ground("pave", 0xb9b4a8, 8, 25.8, -28, -9.4, 0.055);
      { const g = E.garage({ x: 30, z: -18.4, f: "L", n: 4, d: 7.4, h: 2.9, wall: RW, doorCol: TE, lintel: BM, frame: FR }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.34, ov: [2.4, 0.6, 0.6, 0.6], col: 0xf0ece0, under: 0x9a6b42, topCol: RF }); }
      E.fence(-47, -45, 13.2, -45, { kind: "slat", col: 0x8f5f3c, h: 1.8 }); E.fence(20.8, -45, 47, -45, { kind: "slat", col: 0x8f5f3c, h: 1.8 }); E.bounds(-47, 47, -45, 45, { kind: "slat", col: 0x8f5f3c, h: 1.9, open: "F" }); E.gate(...this.gate, { key: "rubble", col: RB[1], h: 1.8, pw: 1.1, ph: 2.2, cap: 0x8a857a, style: "steel", leaf: OR, top: "lamp" });
      { const g = E.cottage({ x: 8, z: -39.6, w: 5.4, d: 5, h: 2.7, f: "R", desk: true, wall: RB, frame: FR, glass: "pane" }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.7, h: 0.28, ov: [0.6, 1.6, 0.6, 0.6], col: 0xf0ece0, under: 0x9a6b42, topCol: RF }); }
      E.terrace(-10, 24, 12.08, 19.4, 0.13, "pave", 0xcfc7b4, { plain: true }); E.dining(16, 17.7, 4, "x", 0.13, 0x9a6b42, 0xe9e4d6); E.sofa(-5.6, 14.6, 0, 1, 2.6, OR, 0.13, BM); E.chair(-3.2, 17, -1, 0, 0.13, BM, TE); E.chair(-8, 17, 1, 0, 0.13, BM, TE); E.table(-5.6, 16.4, 1.4, 0.7, 0.4, 0.13, "boards", 0x9a6b42); E.bbq(22.6, 14.8, -1, 0, 2.6, "rubble", RB[1], 0.13);
      E.pool(6, 28, 18, 8, { deck: [3.4, 3.4, 4.6, 4], col: 0xd6cfbd, y: 0.11 }); E.spa(18.8, 28, 1.3, 0xcfc7b4); for (const [x, c] of [[-0.6, OR], [2, TE], [4.6, OR], [7.2, TE]]) E.lounger(x, 34.6, 0, -1, 0.11, c); E.parasol(0.7, 35.6, 1.5, OR, 0.11); E.parasol(5.9, 35.6, 1.5, 0xe9e4d6, 0.11);
      { const g = E.poolhouse({ x: 29, z: 28, w: 5.4, d: 10, h: 2.7, f: "L", wall: RW, cloth: OR, wood: 0x9a6b42, post: { square: true, trim: false, r: 0.06, col: BM } }); E.gable({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.7, pitch: 0.24, ov: [1.6, 0.5], rake: 0.6, th: 0.2, key: "gravel", col: RF, edge: 0xf0ece0, under: 0x9a6b42, wall: RW, gutter: false, cap: 0xe6e0d2 }); }
      E.firepit(-19, 22, 1.1, RB[1]); E.round("gravel", 0xb9a88a, -19, 22, 5); for (let i = 0; i < 7; i++) { const a = i / 7 * 5 + 0.6, x = -19 + Math.cos(a) * 3.2, z = 22 + Math.sin(a) * 3.2; E.at("concrete", 0xb9b4a8, x, 0.24, z, 1.5, 0.44, 0.6, { ry: -a - 1.57, skip: "b" }); E.solid(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 0, 0.46); }
      { const g = E.cottage({ x: -36, z: 34, w: 9, d: 7, h: 2.8, f: "F", wall: RW, frame: FR, glass: "pane", quilt: OR }); E.gable({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.8, pitch: 0.22, ov: 0.8, rake: [2.2, 0.6], th: 0.22, key: "gravel", col: RF, edge: 0xf0ece0, under: 0x9a6b42, wall: RW, gutter: false, cap: 0xe6e0d2 }); E.strip("gravel", 0xb9a88a, [[-24, 24], [-34, 29.4]], 0.8); }
      E.tennis(-36, -23, { col: 0x3f7a58, out: 0x7a4a3a });
      for (const [x, z] of [[-20, -10], [-16, -14], [-24, -30], [-12, -36], [-22, -39], [38, 8], [41, 0], [34, 40], [42, 34], [-10, 40], [-22, 41]]) E.tree("pine", x, z, 11); for (const [x, z] of [[-6, -10], [-14, -5], [27, 6], [-30, 18], [18, 42], [42, -34]]) E.tree("birch", x, z, 7.5); for (const [x, z, r] of [[-5, -6.4, 0.9], [-7, -7.6, 0.6], [27, -4, 0.8], [-24.6, 17, 0.7], [23, 22, 0.6]]) E.boulder(x, z, r, 0x9a8c76);
      E.bed(-9.6, -3.4, -4.6, -0.5, [0x7a8f4a, 0x9aa86a, 0xc98a3a], { h: 0.6 }); E.bed(3.4, 4.8, -4.4, -0.5, [0x7a8f4a, 0x4f7a5a], { h: 0.7 }); E.bed(-27.6, -15, -2.4, -0.4, [0x7a8f4a, 0x9aa86a, 0x4f7a5a], { h: 0.6 }); E.bed(10.4, 21.6, 0.6, 2.7, [0x7a8f4a, 0xc98a3a], { h: 0.5 });
    },
  });

  /* ==================== VILLA NACAR ====================
     White boxes on the water: three storeys in the middle, two and one beside them, each roof the terrace of the next; thin
     slabs, a screen of teak fins, travertine at the foot, palms, a pool along the quay and a dock. */
  L.push({
    id: "nacar", manner: "modern", name: "Villa Nácar", address: "1 Punta Nácar", price: 64000000, beds: 4, baths: 4, sqft: 11700,
    blurb: "A white waterfront villa on three levels with two roof terraces, a spa on one and an outdoor kitchen on the other, cinema, gym, 4 baths, a 25 metre pool, five-car gallery garage and a 26 metre dock.",
    x: 2344, z: -63, q: 0, land: [-46, 46, -46, 46], gate: [0, -45, 5.6], road: 22.5, main: { x: 0, z: 8, w: 16, d: 14, st: 3, fh: 3.6, door: "F", wall: ["stucco", 0xf5f3ed] },
    *build(E) {
      const W = ["stucco", 0xf5f3ed], TR = ["ashlar", 0xd9cbb0], TK = 0xa8764a, DK = 0x2b3034, SL = 0xfbfaf6, none = { surround: null, sill: null }, PV = 0xe4dccb;
      E.set = { main: this.main, left: { x: -14, z: 9, w: 12, d: 12, st: 2, fh: 3.6 }, right: { x: 14.5, z: 6, w: 13, d: 10, fh: 3.6 } };
      E.links = [["main", "left", 0, 6, 1.5, 2.5], ["main", "left", 0, 12.4, 1.2, 2.25, "house", TK], ["main", "left", 1, 4.1, 1.1, 2.25, null], ["main", "right", 0, 8, 1.8, 2.6]];
      const slab = (x0, x1, z0, z1, y, ov, o) => E.flat(Object.assign({ x0: x0, x1: x1, z0: z0, z1: z1, y: y, h: 0.3, ov: ov, col: SL, under: 0xefece4, underKey: "paint" }, o)), glass = (a, b, c, d, y) => E.rail(a, b, c, d, y, { kind: "glass", col: 0xc9cdcf });
      const B = yield* E.block("main", {
        name: "Villa Nácar", portal: { fr: DK, side: 0.62, low: 0, lights: "plain", key: "boards", col: TK, case: 0.34, over: 0.4, top: 3.08 }, door: "F", wall: [[3.55, TR[0], TR[1]], [1e3, W[0], W[1]]], frame: DK, style: "curtain", doorCol: TK, trimCol: 0xdedacf, trim: none,
        win(H) { H.at("F", 0, 5, 2.4, 0.35, 3.1); H.at("F", 0, -4.6, 1.2, 0.35, 3.1); H.at("F", 1, -3, 6, 0.35, 3.2); H.at("F", 1, 5, 3, 1.2, 3.2); H.at("F", 2, -3, 6, 0.35, 3.2); H.at("F", 2, 5, 3, 1.2, 3.2); for (const k of [0, 1, 2]) { H.at("B", k, -5.4, 3.4, 0.35, 3.2); if (k) H.at("B", k, 5.4, 3.4, 0.35, 3.2); } H.at("R", 1, 13, 2.8, 0.35, 3.2); H.at("R", 2, 12.6, 3.6, 0.35, 3.2); H.at("R", 2, 7.4, 1.6, 1.5, 3.1); H.at("L", 2, 12.6, 3.6, 0.35, 3.2); H.at("R", 1, 8, 1.4, 1.5, 3.1); H.at("R", 0, 13, 2.8, 0.35, 3.1); },
        ways: [["B", 0, -0.9, 2.2, 2.8, "glass", DK], ["B", 0, 5, 2.2, 2.8, "glass", DK], ["B", 1, 0, 2.4, 2.8, "glass", DK], ["B", 2, 0, 2.4, 2.8, "glass", DK], ["R", 1, 3.4, 1.5, 2.5, "glass", DK], ["L", 2, 5, 1.6, 2.5, "glass", DK]],
        rooms: { ceil: [3.2, 3.2, 3.2], stair: { x0: 0.5, x1: 2, z0: 2.8, z1: 8.4, wall: [2, 5] },
          r: [[0, "hall", -8, 2, 1, 10], [0, "den", 2, 8, 1, 5], [0, "dining16", 2, 8, 5, 15], [0, "lounge", -8, 2, 10, 15], [1, "landing", -8, 2, 1, 10], [1, "bed", 2, 8, 1, 6], [1, "bath", 2, 8, 6, 10], [1, "living", -8, 8, 10, 15], [2, "landing", -8, 2, 1, 10], [2, "wardrobe", 2, 8, 1, 5], [2, "bath", 2, 8, 5, 10], [2, "master", -8, 8, 10, 15]],
          d: [[0, 2, 1.95, 0.85, "the study"], [0, -4, 10, 3, "the salon", { open: 1 }], [0, 2, 12.4, 2, "the dining room", { open: 1 }], [1, 2, 1.95, 0.85, "the terrace bedroom"], [1, 5, 6, 0.85, "the bathroom"], [1, -4, 10, 2.4, "the upper salon", { open: 1 }], [2, -4, 10, 1.2, "the master suite"], [2, 5, 10, 0.95, "the bathroom"], [2, 5, 5, 0.9, "the dressing room"]] },
      });
      for (const [k, zo] of [[1, 3], [2, 2.2]]) { const y = k * 3.6; slab(-8, 8, 15, 15 + zo, y - 0.3, [0, 0, 0, 0], { topKey: "pave", topCol: PV }); glass(-7.95, 15 + zo - 0.08, 7.95, 15 + zo - 0.08, y); for (const s of [-1, 1]) glass(s * 7.95, 15.1, s * 7.95, 15 + zo - 0.1, y); }
      slab(-8, 8, 1, 15, B.top - 0.02, [1, 1, 1.6, 2.8]); E.box("stucco", W[1], -8, -4.4, B.top, B.top + 1.5, 3, 8); E.flat({ x0: -8, x1: -4.4, z0: 3, z1: 8, y: B.top + 1.5, h: 0.2, ov: 0.2, col: SL, plat: false });
      {
        const K = yield* E.block("left", { door: "F", wall: W, frame: DK, style: "curtain", doorCol: TK, trimCol: 0xdedacf, trim: none, win(H) { H.at("F", 0, -17.6, 2.6, 0.35, 3.1); H.at("F", 0, -10.4, 2.6, 0.35, 3.1); H.row("F", 1, 3, -18, -10, 2, 0.35, 3.2); H.at("B", 0, -10, 1.4, 1.2, 3); H.at("B", 1, -17.8, 3.4, 0.35, 3.2); H.at("B", 1, -10.4, 3.4, 0.35, 3.2); H.at("L", 0, 5.6, 2.4, 1, 3.1); H.at("L", 1, 11, 4, 0.35, 3.2); },
          rooms: { ceil: [3.2, 3.2], r: [[0, "games", -20, -8, 3, 9], [0, "cinema", -20, -8, 9, 15], [1, "corridor", -20, -8, 3, 5], [1, "bed", -20, -15.4, 5, 15], [1, "bath", -15.4, -12.6, 5, 10], [1, "bath", -15.4, -12.6, 10, 15], [1, "bed", -12.6, -8, 5, 15]], d: [[0, -14, 9, 1.2, "the cinema"], [1, -17.7, 5, 0.95, "the west bedroom"], [1, -10.3, 5, 0.95, "the east bedroom"], [1, -15.4, 8, 0.85, "the bathroom"], [1, -12.6, 12, 0.85, "the bathroom"]] } });
        const y = K.top; slab(-20, -8, 3, 15, y - 0.16, [0.5, 0, 0.7, 1.6], { topKey: "pave", topCol: PV, h: 0.26 }); glass(-20.4, 2.4, -8, 2.4, y + 0.1); glass(-20.4, 16.5, -8, 16.5, y + 0.1); glass(-20.4, 2.4, -20.4, 16.5, y + 0.1); E.pergola(-19.8, -13.4, 9.6, 15.6, 2.5, SL, { y: y + 0.1, bay: 3.2, r: 0.07 }); E.sofa(-16.6, 14.9, 0, -1, 2.8, 0xdfe2e0, y + 0.1, 0x8d9296); E.table(-16.6, 13.2, 1.4, 0.7, 0.4, y + 0.1, "boards", TK); E.sofa(-18.9, 12.6, 1, 0, 2, 0xdfe2e0, y + 0.1, 0x8d9296); E.lounger(-17.4, 5.6, 0, 1, y + 0.1, 0xf4f2ec); E.lounger(-15.8, 5.6, 0, 1, y + 0.1, 0xf4f2ec); E.parasol(-14.6, 6, 1.4, 0xf4f2ec, y + 0.1);
        E.at("paint", 0xeceae4, -11, y + 0.42, 12, 2.4, 0.64, 2.4); E.at("glass", 0xffffff, -11, y + 0.76, 12, 2, 0.04, 2); E.at("paint", 0x69b9c4, -11, y + 0.735, 12, 2, 0.02, 2); E.solid(-12.2, -9.8, 10.8, 13.2, y, y + 0.74);
        // the fins
        for (let i = 0; i < 26; i++) { const x = -19.9 + i * 0.46; if (x < -8.1) E.box("boards", TK, x, x + 0.07, 3.72, 7.1, 2.34, 2.62, { skip: "" }); } if (E.far) E.box("boards", TK, -20, -8.2, 3.72, 7.1, 2.4, 2.9);
      }
      {
        const K = yield* E.block("right", { door: "F", wall: TR, frame: DK, style: "curtain", doorCol: TK, trimCol: 0xdedacf, trim: none, win(H) { H.at("F", 0, 10.4, 2.2, 1.4, 3); H.at("F", 0, 18.6, 2.6, 1.4, 3); H.row("R", 0, 2, 3, 8.4, 2.6, 0.9, 3.1); H.at("B", 0, 10.6, 3, 0.35, 3.1); H.at("B", 0, 18.6, 3, 0.35, 3.1); }, ways: [["B", 0, 14.6, 2.2, 2.8, "glass", DK]],
          rooms: { ceil: [3.2], r: [[0, "kitchen", 8, 21, 5, 11, { also: "island" }], [0, "pantry", 8, 13, 1, 5], [0, "staffroom", 13, 21, 1, 5]], d: [[0, 10.4, 5, 0.9, "the pantry"], [0, 17.6, 5, 0.9, "the staff room"]] } });
        const y = K.top; slab(8, 21, 1, 11, y - 0.14, [0, 0.8, 0.8, 2.4], { topKey: "pave", topCol: PV, h: 0.24 }); glass(8, 0.3, 21.7, 0.3, y + 0.1); glass(8, 13.3, 21.7, 13.3, y + 0.1); glass(21.7, 0.3, 21.7, 13.3, y + 0.1); E.bbq(20.6, 6, -1, 0, 3.6, "ashlar", TR[1], y + 0.1); E.dining(13.6, 9, 4, "x", y + 0.1, TK, 0xe9e6dd); E.parasol(13.6, 9.05, 1.8, 0xf4f2ec, y + 0.86); for (const x of [10, 12, 18.6]) E.pot(x, 1.2, 0.62, 0xd8d4c8, "ball", { square: true });
      }
      yield;
      E.flat({ x0: -3, x1: 3, z0: -5, z1: 0.92, y: 3.1, h: 0.26, col: SL, under: TK, plat: false }); for (const s of [-1, 1]) E.column(s * 2.8, -4.7, 0, 3.1, 0.09, 0xdadada, { seg: 12 }); E.terrace(-3.4, 3.4, -5.4, 0.92, 0.14, "pave", PV, { plain: true }); E.lamp(0, 3.04, -2, 1.6, 0.05);
      for (const s of [-1, 1]) { E.water(s * 6.4, 0.06, -2, 5, 4.4, 0.3, false); for (const [a, b, c, d] of [[3.8, 9, -4.32, -4.2], [3.8, 9, 0.2, 0.32], [3.8, 3.92, -4.2, 0.2], [8.9, 9.02, -4.2, 0.2]]) E.box("paint", 0xefece4, s * a, s * b, 0, 0.18, c, d); E.tree("palm", s * 11.4, -4, 9.5); }
      E.ground("lawn", 0x6b8f42, -46, 46, -46, 46); E.round("pave", PV, 0, -20, 11.6); E.strip("pave", PV, [[0, -56], [0, -28]], 2.9); E.strip("pave", PV, [[6, -20], [22, -20]], 2.9); E.ground("pave", PV, -5, 5, -12, -5.3, 0.07); E.round("lawn", 0x6b8f42, 0, -20, 4.6, 0.085); E.fountain(0, -20, 2.9, 0x8f9a98);
      E.bounds(-45, 45, -45, 45, { key: "stucco", col: W[1], h: 2.5, cap: 0xe4dccb, piers: false, gate: { x: 0, w: 5.6 }, open: "B" }); E.gate(...this.gate, { key: "ashlar", col: TR[1], h: 2.4, pw: 1.8, ph: 3, cap: SL, style: "steel", leaf: 0xa8764a, top: "none" }); E.fence(-42, -42.6, -6, -42.6, { kind: "hedge", h: 1.6, col: 0x4a7038 }); E.fence(6, -42.6, 42, -42.6, { kind: "hedge", h: 1.6, col: 0x4a7038 });
      { const g = E.cottage({ x: 8.4, z: -37.6, w: 5.4, d: 5, h: 2.9, f: "L", desk: true, wall: TR, frame: DK, glass: "pane" }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.26, ov: [1.4, 0.4, 0.4, 0.4], col: SL, under: TK }); }
      { const g = E.garage({ x: 29, z: -20, f: "L", n: 5, bay: 3.6, d: 8, h: 3.2, wall: W, doorCol: 0xcfd3d4, frame: DK, inner: 0xf4f2ec, lintel: 0xdedacf }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.2, h: 0.32, ov: [1.6, 0.2, 0.3, 0.3], col: SL, under: TK }); E.ground("pave", PV, 20, 25, -29.4, -10.6); }
      E.terrace(-20, 21, 15.05, 24, 0.14, "pave", PV, { plain: true }); E.pool(0, 31, 26, 6, { deck: [7, 8, 4, 4.6], col: PV, y: 0.13 }); for (const x of [-11, -9.2, -4, -2.2, 3, 4.8, 10, 11.8]) E.lounger(x, 36.6, 0, -1, 0.13, 0xffffff); for (const x of [-10.1, -3.1, 3.9, 10.9]) E.parasol(x, 37.4, 1.5, 0xffffff, 0.13); E.sofa(-14, 21.6, 0, -1, 2.8, 0xdfe2e0, 0.14, 0x8d9296); E.sofa(-16.8, 19.6, 1, 0, 2, 0xdfe2e0, 0.14, 0x8d9296); E.table(-14, 19.8, 1.4, 0.7, 0.4, 0.14, "boards", TK); E.dining(13, 19, 5, "x", 0.14, TK, 0xe9e6dd); E.spa(17, 31, 1.35, PV);
      { const g = E.poolhouse({ x: 32, z: 31, w: 5.6, d: 11, h: 3, f: "L", wall: TR, cloth: 0xdfe2e0, wood: TK, post: { r: 0.08, seg: 12, col: 0xdadada, square: true, trim: false } }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3, h: 0.28, ov: [1.4, 0.3, 0.5, 0.5], col: SL, under: TK }); }
      { const g = E.cottage({ x: 36, z: 6, w: 7.4, d: 9, h: 2.9, f: "L", wall: W, frame: DK, glass: "pane", quilt: 0x6fa8b0 }); E.flat({ x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, h: 0.26, ov: [1.4, 0.3, 0.4, 0.4], col: SL, under: TK }); E.strip("pave", PV, [[22, 3], [32.3, 5]], 0.8); }
      E.tennis(-34, -18, { col: 0x3b78a0, out: 0x4f8a62 });
      // the quay
      E.box("paint", 0xe4dccb, -45, 45, 0, 0.3, 43.6, 44.4); E.jetty(-6, 44, "B", 26, 3, 0.6, { col: 0xb29a78 }); E.g.box("planks", 0xb29a78, -6, 8, 0.48, 0.6, 62, 65, { skip: "" }); E.plat(-6, 8, 62, 65, 0.6); for (const x of [2, 7.6]) E.g.lathe("paint", 0xe9e6dd, x, 64.8, [[0.16, -3.4], [0.15, 1.3], [0.02, 1.34]], 8); for (const x of [-32, -20, 12, 26, 40]) E.lampPost(x, 42.6, 0.7, 0x8d9296, { bollard: true });
      for (const [x, z] of [[-15, -9], [-15, -31], [15, -31], [15, -9], [-22, 28], [-24, 38], [22, 40], [40, 22], [41, 38], [-40, 6], [-40, 16], [-41, 28], [-30, 40], [40, -6], [40, -36], [-24, 4]]) E.tree("palm", x, z, 10);
      for (const [a, b, c, d] of [[-19.6, -12.2, 0.6, 2.1], [10, 20.6, -1.4, 0], [-24.4, -22.6, 2, 15], [22.4, 23.6, -4, 12]]) E.bed(a, b, c, d, [0x5f8f3c, 0x86a34a, 0x3f7a4a, 0xe06a8a], { h: 0.8, r: 0.42 });
    },
  });

  /* ==================== BLACKTHORN ====================
     A Tudor pile: brick below and black timber above, two cross gables of different depth, a great hall by itself at one end, a
     stair turret under a cap, and chimneys that stand taller than anything else in the wood. */
  L.push({
    id: "blackthorn", manner: "tudor", name: "Blackthorn", address: "Redhollow Woods, The Ride", price: 33500000, beds: 4, baths: 4, sqft: 11900,
    blurb: "A Tudor house of brick and timber in the woods with a great hall open to its roof, library, billiard room, 4 baths, a walled garden, five coach doors, a stable and a gate lodge.",
    x: -3164, z: -3116, q: 3, land: [-50, 50, -50, 50], gate: [6, -49, 5], road: 14, main: { x: 0, z: 9, w: 20, d: 11, st: 2, fh: 3.5, door: "F", wall: ["brick", 0x8a4a38] },
    *build(E) {
      const BR = ["brick", 0x8a4a38], PL = ["stucco", 0xe9dcc0], MIX = [[3.42, "brick", 0x8a4a38], [1e3, "stucco", 0xe9dcc0]], BK = 0x2e2620, ST = 0xc4b697, RF = 0x7a4f3c, FR = 0x2e2620, LAWN = 0x587a3a;
      E.set = { main: this.main, west: { x: -14, z: 8, w: 8, d: 17, st: 2, fh: 3.5 }, east: { x: 13.5, z: 9.5, w: 7, d: 14, st: 2, fh: 3.5 }, hall: { x: -22.5, z: 7.9, w: 9, d: 13.2, fh: 6.4 }, service: { x: 22, z: 12, w: 10, d: 8, fh: 3.2 } };
      E.links = [["main", "west", 0, 11, 1.3, 2.3, "house", 0x4a3424], ["main", "west", 1, 5.6, 0.95, 2.25, "house", 0x4a3424], ["main", "west", 1, 11.4, 0.95, 2.25, "house", 0x4a3424], ["west", "hall", 0, 10.6, 1.8, 2.6], ["main", "east", 0, 6.6, 1.1, 2.25, "house", 0x4a3424], ["main", "east", 0, 12.2, 1, 2.25, "house", 0x4a3424], ["main", "east", 1, 6, 0.95, 2.25, "house", 0x4a3424], ["main", "east", 1, 11, 0.95, 2.25, "house", 0x4a3424], ["east", "service", 0, 12.4, 1.1, 2.25, "house", 0x4a3424]];
      const mull = { surround: [0.13, 0.05, ST], sill: [0.1, 0.09, ST], head: "flat" }, tim = { surround: [0.12, 0.05, BK], sill: [0.09, 0.09, BK] };
      const roof = (o) => E.gable(Object.assign({ pitch: 1.12, ov: 0.45, rake: 0.42, th: 0.18, key: "shake", col: RF, edge: BK, cap: 0x6a4434, capKey: "clay", barge: BK, wall: PL }, o));
      // timbers on the upper storey of a face, and up into its gable
      const frame = (B, f, y0, y1, step, skip) => { const H = B.half(f), n = Math.round(2 * H / step), P0 = []; for (let i = 0; i <= n; i++) P0.push([-H + 0.1 + i * (2 * H - 0.2) / n, y0, y1]); B.timber(f, BK, P0, [[y0 + 0.1], [y1 - 0.1], [(y0 + y1) / 2 - 0.35]], skip ? null : [[-H + 0.3, y0 + 0.2, -H + (2 * H) / n, y1 - 0.3], [H - 0.3, y0 + 0.2, H - (2 * H) / n, y1 - 0.3]]); };
      const gableTimber = (x, z, half, y, pitch, f) => { if (E.far) return; const s = f === "F" ? -1 : 1, top = half * pitch; for (let a = -half + 0.9; a < half - 0.5; a += 0.95) { const h = (half - Math.abs(a)) * pitch - 0.25; if (h > 0.4) E.box("paint", BK, x + a - 0.09, x + a + 0.09, y, y + h, z + s * 0.02, z + s * 0.09, { skip: "" }); } for (const k of [0.02, 0.36, 0.66]) { const w = half * (1 - k) - 0.15; E.box("paint", BK, x - w, x + w, y + top * k, y + top * k + 0.19, z + s * 0.02, z + s * 0.1, { skip: "" }); } };
      const B = yield* E.block("main", {
        name: "Blackthorn", portal: { fr: BK, key: "ashlar", col: ST, side: 0.32, lights: "lead", low: 0.8, foot: 0x4a3424, head: "gothic", over: 0.6, hood: 1, case: 0.2, top: 3.5, max: 1.68 }, door: "F", wall: MIX, frame: FR, style: "industrial", doorCol: 0x4a3424, trimCol: ST, trim: mull, wayTrim: { surround: [0.15, 0.06, ST] },
        win(H) { H.at("F", 0, -7, 2.8, 0.8, 2.9); H.at("F", 0, 7, 2.8, 0.8, 2.9); H.at("F", 0, 2.7, 0.8, 0.9, 2.9); H.at("F", 1, 0, 2.6, 0.7, 2.7, { trim: tim }); H.at("F", 1, -7, 2.4, 0.8, 2.7, { trim: tim }); H.at("F", 1, 7, 2.4, 0.8, 2.7, { trim: tim }); H.at("B", 0, -8.2, 1.8, 0.7, 2.9); H.at("B", 0, 5, 1.4, 0.7, 2.9); H.at("B", 0, 8.4, 1.4, 0.7, 2.9); for (const x of [-7.6, -4.9, 0, 6.8]) H.at("B", 1, x, 1.6, 0.8, 2.7, { trim: tim }); },
        ways: [["B", 0, -5.4, 1.5, 2.4, "glass", FR], ["B", 0, 0, 1.5, 2.4, "glass", FR]],
        rooms: { ceil: [3, 2.9], stair: { x0: 2.5, x1: 4, z0: 5.4, z1: 10.7, wall: [4, 8] },
          r: [[0, "hall", -4, 4, 3.5, 14.5], [0, "lounge", -10, -4, 3.5, 14.5], [0, "dining16", 4, 10, 3.5, 14.5], [1, "landing", -4, 4, 3.5, 14.5], [1, "master", -10, -4, 3.5, 14.5], [1, "bed", 4, 10, 3.5, 9], [1, "bed", 4, 10, 9, 14.5]],
          d: [[0, -4, 8, 1.7, "the parlour", { open: 1 }], [0, 4, 12.8, 1.3, "the dining room", { open: 1 }], [1, -4, 9, 1, "the great chamber"], [1, 4, 4.4, 0.9, "the front chamber"], [1, 4, 12.8, 0.9, "the garden chamber"]] },
      });
      frame(B, "F", 3.45, B.top, 1.02); frame(B, "B", 3.45, B.top, 1.02);
      roof({ axis: "x", x0: -10, x1: 10, z0: 3.5, z1: 14.5, y: B.top - 0.05, rake: 0, ends: [0, 0], barge: null });
      for (const x of [-6.9, 6.9]) E.dormer({ x: x, z: 4.6, f: "F", y: B.top + 0.7, w: 1.9, h: 1.5, len: 2.4, wall: PL, key: "shake", col: RF, frame: BK, pitch: 1.05 });
      {
        const K = yield* E.block("west", { door: "F", wall: MIX, frame: FR, style: "industrial", doorCol: 0x4a3424, trimCol: ST, trim: mull, win(H) { H.at("F", 0, -16.4, 1.5, 0.8, 2.8); H.at("F", 0, -11.6, 1.5, 0.8, 2.8); H.at("F", 1, -14, 3.4, 0.6, 2.8, { trim: tim }); H.row("B", 0, 2, -16, -12, 1.8, 0.7, 2.9); H.at("B", 1, -14, 3, 0.8, 2.7, { trim: tim }); H.at("R", 0, 1.6, 1.4, 0.8, 2.8); H.at("R", 1, 1.6, 1.4, 0.8, 2.7, { trim: tim }); H.at("L", 0, 15.6, 1, 0.8, 2.8); },
          rooms: { ceil: [3, 2.9], r: [[0, "bed", -15, -10, -0.5, 6.4], [0, "bath", -18, -15, -0.5, 3.2], [0, "wardrobe", -18, -15, 3.2, 6.4], [0, "bookroom", -18, -10, 6.4, 16.5], [1, "bath", -18, -10, -0.5, 8.4], [1, "wardrobe", -18, -10, 8.4, 16.5]], d: [[0, -12.5, 6.4, 1, "the garden bedroom"], [0, -15, 1.4, 0.85, "the bathroom"], [0, -15, 4.8, 0.85, "the dressing room"]] } });
        frame(K, "F", 3.45, K.top, 1); frame(K, "B", 3.45, K.top, 1); frame(K, "R", 3.45, K.top, 1.1, true); frame(K, "L", 3.45, K.top, 1.1, true); roof({ axis: "z", x0: -18, x1: -10, z0: -0.5, z1: 16.5, y: K.top - 0.05 }); gableTimber(-14, -0.55, 4, K.top, 1.12, "F"); gableTimber(-14, 16.55, 4, K.top, 1.12, "B"); E.box("paint", BK, -18.15, -9.85, 3.38, 3.56, -0.86, -0.4, { skip: "" }); for (const x of [-17.6, -14, -10.4]) E.box("paint", BK, x - 0.1, x + 0.1, 3, 3.4, -0.8, -0.5, { skip: "" });
      }
      {
        const K = yield* E.block("east", { door: "F", wall: MIX, frame: FR, style: "industrial", doorCol: 0x4a3424, trimCol: ST, trim: mull, win(H) { H.at("F", 0, 11.2, 1.2, 0.8, 2.8); H.at("F", 0, 15.8, 1.2, 0.8, 2.8); H.at("F", 1, 13.5, 2.8, 0.7, 2.7, { trim: tim }); H.at("B", 0, 13.5, 2, 0.8, 2.8); H.at("B", 1, 13.5, 2.4, 0.8, 2.7, { trim: tim }); H.at("R", 0, 5, 2, 0.8, 2.8); H.at("R", 1, 5.4, 1.6, 0.8, 2.7, { trim: tim }); H.at("R", 1, 14.4, 1.4, 0.9, 2.7, { trim: tim }); },
          rooms: { ceil: [3, 2.9], r: [[0, "games", 10, 17, 2.5, 10], [0, "pantry", 10, 17, 10, 16.5], [1, "bath", 10, 17, 2.5, 8.6], [1, "bath", 10, 17, 8.6, 12.8], [1, "wardrobe", 10, 17, 12.8, 16.5]], d: [[1, 13.5, 12.8, 0.9, "the closet"]] } });
        frame(K, "F", 3.45, K.top, 1); frame(K, "B", 3.45, K.top, 1); frame(K, "R", 3.45, K.top, 1.1, true); roof({ axis: "z", x0: 10, x1: 17, z0: 2.5, z1: 16.5, y: K.top - 0.05, pitch: 1.2 }); gableTimber(13.5, 2.45, 3.5, K.top, 1.2, "F"); gableTimber(13.5, 16.55, 3.5, K.top, 1.2, "B");
      }
      {
        const K = yield* E.block("hall", { door: "F", wall: BR, frame: FR, style: "industrial", doorCol: 0x4a3424, trimCol: ST, trim: mull, win(H) { H.at("F", 0, -25.4, 1.6, 1, 5.4); H.at("F", 0, -19.6, 1.6, 1, 5.4); H.row("L", 0, 3, 3.65, 12.15, 1.9, 1.2, 5.4); H.at("B", 0, -22.5, 4.4, 1, 5.7); }, rooms: { ceil: [6], r: [[0, "greathall", -27, -18, 1.3, 14.5]] } });
        K.belt("paint", ST, 0, 0.5, 0.1); K.belt("paint", ST, 5.9, 6.1, 0.09); K.quoins("ashlar", ST, 0.5, 5.9, 0.44, 0.7, 0.04); for (const z of [1.75, 5.78, 10.02, 14.05]) { E.box("brick", BR[1], -27.8, -27, 0, 4.6, z - 0.35, z + 0.35, { solid: true }); E.box("paint", ST, -27.86, -27, 4.6, 4.78, z - 0.41, z + 0.41); }
        roof({ axis: "z", x0: -27, x1: -18, z0: 1.3, z1: 14.5, y: K.top - 0.05, pitch: 1.18, ov: [0.45, 0], wall: BR, barge: ST, edge: ST }); E.g.lathe("paint", 0x6f9086, -22.5, 7.9, [[0.9, 11.6], [0.9, 12.9], [1.2, 13], [0.5, 14.1], [0.04, 15.2]], 8); E.cone("paint", 0x6f9086, -22.5, 7.9, 0.1, 15, 0.4, 6);
      }
      { const K = yield* E.block("service", { door: "F", wall: BR, frame: FR, style: "industrial", doorCol: 0x4a3424, trimCol: ST, trim: mull, win(H) { H.at("F", 0, 18.9, 1.5, 0.9, 2.6); H.at("F", 0, 25.4, 1.2, 0.9, 2.6); H.row("B", 0, 2, 19.4, 22.6, 1.6, 0.9, 2.7); H.at("B", 0, 25.4, 1.2, 0.9, 2.6); H.at("R", 0, 12, 1.4, 0.9, 2.6); }, rooms: { ceil: [2.8], r: [[0, "kitchen", 17, 23.8, 8, 16, { also: "island" }], [0, "staffroom", 23.8, 27, 8, 16]], d: [[0, 23.8, 12, 0.9, "the servants' hall"]] } }); roof({ axis: "x", x0: 17, x1: 27, z0: 8, z1: 16, y: K.top - 0.05, pitch: 1, rake: [0, 0.4], ends: [0, 1], wall: BR }); }
      yield;
      // the stair turret, the porch, the stacks
      E.g.lathe("brick", BR[1], 8.9, 2.2, [[1.55, 0], [1.55, 0.5], [1.45, 0.5], [1.45, B.top + 1.2], [1.65, B.top + 1.3], [1.65, B.top + 1.5]], 8); E.cone("shake", RF, 8.9, 2.2, 1.9, B.top + 1.5, 3.6, 8); E.solid(7.7, 10.1, 1, 3.4, 0, 8);
      E.box("brick", BR[1], -2.5, -2.05, 0, 2.9, 0, 3.4, { solid: true }); E.box("brick", BR[1], 2.05, 2.5, 0, 2.9, 0, 3.4, { solid: true }); E.arcade(-2.28, 0.2, 2.28, 0.2, 1, { h: 2.9, ys: 1.7, r: 0.95, key: "ashlar", col: ST, pier: 0.5, th: 0.42 }); roof({ axis: "z", x0: -2.5, x1: 2.5, z0: 0, z1: 4.6, y: 2.98, rake: [0.35, 0], ends: [1, 0] }); gableTimber(0, -0.02, 2.5, 3, 1.12, "F"); E.terrace(-3, 3, -0.6, 3.42, 0.14, "pave", 0xb3a68c); E.lamp(0, 2.5, 1.7, 0.3, 0.46, { cap: 0x23272a });
      const stack = (x, z, n, y0, y1, X) => { E.box("brick", BR[1], x - (X ? n * 0.42 : 0.5), x + (X ? n * 0.42 : 0.5), y0, y1 - 2.6, z - (X ? 0.5 : n * 0.42), z + (X ? 0.5 : n * 0.42)); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 0.82, px = X ? x + u : x, pz = X ? z : z + u; E.g.lathe("brick", i % 2 ? 0x94523e : 0x7e4434, px, pz, [[0.44, y1 - 2.6], [0.44, y1 - 2.3], [0.33, y1 - 2.2], [0.33, y1 - 0.4], [0.48, y1 - 0.2], [0.48, y1 + (i & 1) * 0.05], [0.2, y1 + (i & 1) * 0.05]], 8); } };
      stack(-9.4, 9, 3, 7, 15.4); stack(9.6, 9, 2, 7, 14.6); stack(-18.6, 3.4, 2, 0, 14.2); stack(26.6, 12, 2, 5.4, 9.6);
      E.ground("lawn", LAWN, -50, 50, -50, 50); E.strip("gravel", 0xb8a27c, [[6, -60], [6, -36], [0, -20], [0, -2]], 2.7); E.ground("gravel", 0xb8a27c, -9.6, 7, -12, 0.4); E.round("gravel", 0xb8a27c, -1, -17, 10); E.round("lawn", LAWN, -1, -18, 4.6, 0.075); E.tree("oak", -1, -18, 13);
      E.bounds(-49, 49, -49, 49, { key: "brick", col: 0x7e4434, h: 2.2, cap: ST, step: 6, gate: { x: 6, w: 5 }, side: { key: "brick", col: 0x7e4434, h: 2.2, cap: ST, step: 9 } }); E.gate(...this.gate, { key: "brick", col: 0x7e4434, h: 2.8, pw: 1.2, ph: 3.5, cap: ST, top: "ball", style: "timber", leaf: 0x4a3424 });
      { const g = E.cottage({ x: 14.6, z: -43.4, w: 7, d: 6.4, h: 3, f: "L", desk: true, wall: BR, frame: FR }); E.box("stucco", PL[1], g.x0 - 0.3, g.x1 + 0.3, 3, 4.6, g.z0 - 0.3, g.z1 + 0.3, { skip: "" }); for (const z of [g.z0 - 0.33, g.z1 + 0.33]) for (let i = 0; i < 8; i++) E.at("paint", BK, g.x0 - 0.2 + i * 1.06, 3.8, z, 0.18, 1.6, 0.08, { skip: "" }); roof({ axis: "x", x0: g.x0 - 0.3, x1: g.x1 + 0.3, z0: g.z0 - 0.3, z1: g.z1 + 0.3, y: 4.6 }); E.chimney(17.6, -43.4, 0.8, 1, 6, 9.6, "brick", BR[1], { pots: 2, cap: ST }); }
      { const g = E.garage({ x: -41, z: -20, f: "R", n: 5, bay: 3.8, d: 7.6, h: 3.1, wall: BR, doorCol: 0x4a3424, lintel: BK, frame: FR }); roof({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.1, pitch: 1.05 }); for (const z of [-27, -13]) roof({ axis: "x", x0: -41, x1: g.x1 + 0.5, z0: z - 2, z1: z + 2, y: 3.6, pitch: 1.1, ends: [0, 1], rake: [0, 0.3] }); E.ground("setts", 0x9c9080, -37.2, -25, -30.4, -9.6); E.strip("gravel", 0xb8a27c, [[-26, -18], [-8, -18]], 2.5); }
      { const g = E.stables({ x: -42, z: 6, n: 4, f: "R", wall: BR, doorCol: 0x4a3424 }); roof({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3, wall: PL }); E.ground("gravel", 0xb8a27c, -39.4, -32, -2, 14); }
      E.tennis(35, -21, { col: 0x4a7a4c, out: 0x3d6640 }); E.fence(25.2, -41, 25.2, -3, { kind: "rail", key: "brick", col: 0x8f5040, h: 2.1 });
      E.terrace(-9.6, 9.6, 14.55, 21, 0.14, "pave", 0xb3a68c); E.box("brick", BR[1], -9.6, -2.4, 0, 0.72, 20.8, 21.2, { solid: true }); E.box("brick", BR[1], 2.4, 9.6, 0, 0.72, 20.8, 21.2, { solid: true }); E.dining(5.4, 18, 4, "x", 0.14, 0x6a4c30, 0x5b4330); E.sofa(-5.6, 19.8, 0, -1, 2.4, 0x7a5a4a, 0.14, 0x4a3424); E.table(-5.6, 18.3, 1.2, 0.7, 0.42, 0.14, "boards", 0x6a4c30); for (const x of [-9, 9]) E.pot(x, 15.4, 0.8, 0x9c6a4c, "ball");
      // the walled garden and the pool in it
      E.fence(18, 21, 30.65, 21, { key: "brick", col: 0x7e4434, h: 2.1, cap: ST, step: 7 }); E.fence(33.35, 21, 47, 21, { key: "brick", col: 0x7e4434, h: 2.1, cap: ST, step: 7 }); E.gate(32, 21, 1.7, { key: "brick", col: 0x7e4434, h: 1.9, pw: 0.6, ph: 2.6, cap: ST, top: "ball", style: "iron" }); E.fence(18, 21, 18, 47, { key: "brick", col: 0x7e4434, h: 2.1, cap: ST, step: 7 }); E.pool(32, 34, 15, 7, { deck: [4, 4, 4, 4], col: 0xb3a68c, y: 0.12 }); for (const x of [27, 29, 34, 36]) E.lounger(x, 40, 0, -1, 0.12, 0xe9dfc8); { const g = E.poolhouse({ x: 32, z: 44.8, w: 13, d: 4.6, h: 2.9, f: "F", wall: BR, cloth: 0x7a5a4a, wood: 0x6a4c30, post: { square: true, trim: false, r: 0.11, col: BK } }); roof({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.9, pitch: 0.95 }); }
      E.parterre(-2, 34, 20, 15, { col: 0x31502a, flower: [0x9a3f56, 0x7d6a9a, 0xe0c25a, 0xb84a3a], path: 0xb8a27c }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) E.topiary(-2 + s * 12.4, 28 + i * 4, 2.5, i % 2 ? "ball" : "cone", 0x31502a);
      { const g = E.cottage({ x: -36, z: 34, w: 9.4, d: 7, h: 2.8, f: "F", wall: PL, frame: FR, cut: [["F", -0.5, 0.5, -1, 2.15], ["F", -3, -2, 0.85, 2.15, "sash"], ["F", 2, 3, 0.85, 2.15, "sash"], ["B", -3, -2, 0.85, 2.15, "sash"], ["B", 2, 3, 0.85, 2.15, "sash"], ["L", -2.6, -1.4, 0.85, 2.15, "sash"], ["R", -0.7, 0.7, 0.85, 2.15, "sash"]] }); if (!E.far) for (const f of [-1, 1]) for (let i = 0; i < 8; i++) if (f > 0 || Math.abs(i - 3.5) > 1) E.at("paint", BK, g.x0 + 0.3 + i * 1.26, 1.4, f < 0 ? g.z0 - 0.03 : g.z1 + 0.03, 0.17, 2.8, 0.08, { skip: "" }); roof({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.8, pitch: 1.2, col: 0xa58a52, key: "shake", ov: 0.7 }); E.chimney(-40.2, 34, 0.9, 1.1, 2.8, 8.4, "brick", BR[1], { pots: 2, cap: ST }); }
      for (const [x, z] of [[-24, -40], [-14, -44], [-34, -44], [-46, -44], [20, -30], [22, -10], [46, -46], [-30, 22], [-22, 42], [-44, 24], [-46, 44], [12, 45], [-20, 26]]) E.tree(z % 3 ? "oak" : "fir", x, z, 13); E.bed(-9.4, -3.2, 1.9, 3.2, [0x4a6a34, 0x9a3f56, 0x7d6a9a], { h: 0.6 }); E.bed(3.2, 7.2, 1.9, 3.2, [0x4a6a34, 0x9a3f56, 0x7d6a9a], { h: 0.6 }); for (const s of [-1, 1]) E.lampPost(6 + s * 4.4, -34, 3, 0x23272a);
    },
  });

  /* ==================== RAVENEL COURT ====================
     A collector's house of raw concrete: a windowless gallery lit from lanterns in its roof, a two-storey block whose upper half
     steps out on beams, a tower for the studies, all round a court with a sheet of black water and sculpture in it. */
  L.push({
    id: "ravenel", manner: "modern", name: "Ravenel Court", address: "300 Ravenel Cut", price: 41000000, beds: 4, baths: 4, sqft: 13300,
    blurb: "A brutalist house built round its pictures: two top-lit galleries, a sculpture court, a library tower with a bedroom on top, 4 baths, a 25 metre lap pool, four-car concrete garage, curator's flat and a helipad.",
    x: 574, z: -620, q: 2, land: [-48, 48, -46, 46], gate: [8, -45, 5.6], road: 24, main: { x: 0, z: 6, w: 18, d: 16, st: 2, fh: 3.9, door: "F", wall: ["concrete", 0xa9a59c] },
    *build(E) {
      const W = ["concrete", 0xa9a59c], C2 = 0x98948b, DK = 0x1f2326, BZ = 0x5a4630, TK = 0x7a5434, GV = 0x8f8b82, none = { surround: null, sill: null };
      E.set = { main: this.main, gallery: { x: -18, z: 8, w: 18, d: 22, fh: 6.2 }, tower: { x: 13, z: 2, w: 8, d: 8, st: 2, fh: 3.9 }, guest: { x: 16, z: 11, w: 14, d: 10, fh: 3.5 } };
      E.links = [["main", "gallery", 0, 1.6, 2.4, 3], ["main", "gallery", 0, 11, 2, 3], ["main", "tower", 0, 0.4, 1, 2.25, "house", BZ], ["main", "tower", 1, 3, 0.95, 2.25, "house", BZ], ["main", "guest", 0, 9.4, 1.6, 2.6]];
      const eye = (B, f, a, w, y0, y1, p) => { for (const s of [-1, 1]) B.on(f, "cast", C2, a + s * (w / 2 + 0.14) - 0.14, a + s * (w / 2 + 0.14) + 0.14, y0 - 0.28, y1 + 0.28, 0, p); B.on(f, "cast", C2, a - w / 2, a + w / 2, y1, y1 + 0.28, 0, p); B.on(f, "cast", C2, a - w / 2, a + w / 2, y0 - 0.28, y0, 0, p); };
      const B = yield* E.block("main", {
        name: "Ravenel Court", portal: { fr: DK, side: 0.7, low: 0, lights: "plain", col: BZ, case: 0.18, head: "panel", wood: 0x5a4630, over: 0.4, top: 2.96 }, door: "F", wall: W, frame: DK, style: "curtain", doorCol: BZ, trimCol: C2, trim: none,
        win(H) { H.at("F", 0, -5.8, 3.4, 0.4, 3.2); H.at("F", 0, 5.8, 2.6, 0.4, 3.2); for (const x of [-6, -1.4, 5.4]) H.at("F", 1, x, 2.6, 0.7, 3); H.row("B", 0, 2, -6, 5.8, 4, 0.35, 3.4); H.row("B", 1, 2, -6, -1, 3, 0.7, 3.1); H.at("B", 1, 5.8, 3, 0.7, 3.1); H.at("L", 1, 11, 2.4, 2.75, 3.4); },
        ways: [["B", 0, 0, 2.4, 2.9, "glass", DK]],
        rooms: { ceil: [3.45, 3.4], stair: { x0: 1.5, x1: 3, z0: 0.5, z1: 6.6, wall: [3, 3] },
          r: [[0, "hall", -9, 3, -2, 8], [0, "study", 3, 9, -2, 4.6], [0, "dining16", 3, 9, 4.6, 14], [0, "lounge", -9, 3, 8, 14], [1, "landing", -3.6, 3, -2, 8], [1, "bed", -9, -3.6, -2, 5.2], [1, "bath", -9, -6.3, 5.2, 8], [1, "bath", -6.3, -3.6, 5.2, 8], [1, "gallery", 3, 9, -2, 4.2], [1, "bath", 3, 9, 4.2, 6.8], [1, "bed", 3, 9, 6.8, 14], [1, "master", -9, 3, 8, 14]],
          d: [[0, 3, -1.1, 0.9, "the print room"], [0, -3, 8, 3, "the long room", { open: 1 }], [0, 3, 11.4, 2.2, "the dining room", { open: 1 }], [1, 3, -1.1, 0.9, "the upper gallery"], [1, -1, 8, 1.2, "the master suite"], [1, -7.6, 8, 0.85, "the bathroom"], [1, -3.6, 1.4, 0.95, "the west bedroom"], [1, -5, 5.2, 0.85, "the bathroom"], [1, 3, 7.4, 0.9, "the court bedroom"], [1, 6, 6.8, 0.85, "the bathroom"]] },
      });
      // the upper half steps out: a beam, a belt, boxes round its windows
      B.belt("concrete", W[1], 3.6, 4.5, 0.7, { faces: ["F", "B"] }); B.belt("concrete", W[1], 7.1, B.top + 0.7, 0.7, { faces: ["F", "B", "L", "R"] }); for (let i = 0; i < 9; i++) { const x = -8.6 + i * 2.15; E.box("cast", C2, x - 0.16, x + 0.16, 3.0, 3.62, -3.5, -2); E.box("cast", C2, x - 0.16, x + 0.16, 3.0, 3.62, 14, 15.4); } for (const [x, w] of [[-6, 2.6], [-1.4, 2.6], [5.4, 2.6]]) eye(B, "F", x, w, 4.6, 6.9, 0.95); for (const x of [-6, -1]) eye(B, "B", x, 3, 4.6, 7, 0.95);
      E.g.box("gravel", GV, -8.6, 8.6, B.top - 0.02, B.top + 0.04, -1.6, 13.6, { skip: "b" }); E.box("concrete", W[1], -3.4, 3, B.top, B.top + 2.2, 2, 7.6); E.box("glow", 0xffffff, -3.0, 2.6, B.top + 0.7, B.top + 1.8, 7.5, 7.66, { skip: "" }); 
      {
        const K = yield* E.block("gallery", { door: "L", wall: W, frame: DK, style: "curtain", doorCol: BZ, trimCol: C2, trim: none, win(H) { H.at("B", 0, -18, 6, 0.4, 3.4); H.at("F", 0, -24.6, 1.4, 0.4, 5.6); },
          rooms: { ceil: [5.6], r: [[0, "gallery", -27, -9, -3, 7], [0, "gallery", -27, -9, 7, 19]], d: [[0, -18, 7, 3.4, "the second gallery", { open: 1, h: 3.6 }]] } });
        const y = K.top; for (const f of ["F", "B", "L"]) K.belt("concrete", W[1], 4.9, y + 0.6, 0.55, { faces: [f] }); E.g.box("gravel", GV, -26.6, -9.4, y - 0.02, y + 0.04, -2.6, 18.6, { skip: "b" });
        for (let i = 0; i < 4; i++) { const z = 0 + i * 5.2; E.box("cast", C2, -25, -11, y, y + 0.9, z - 0.2, z + 2.6); E.g.face("cast", C2, [-25, y + 0.9, z + 2.6], [-11, y + 0.9, z + 2.6], [-11, y + 2.2, z - 0.2], [-25, y + 2.2, z - 0.2], 0, 1, 0.4); E.g.face("glow", 0xffffff, [-24.8, y + 0.95, z - 0.21], [-11.2, y + 0.95, z - 0.21], [-11.2, y + 2.1, z - 0.21], [-24.8, y + 2.1, z - 0.21], 0, 0, -1); for (const x of [-25, -11]) E.g.face("cast", C2, [x, y + 0.9, z - 0.2], [x, y + 0.9, z + 2.6], [x, y + 2.2, z - 0.2], null, x < -18 ? -1 : 1, 0, 0); }
        for (let i = 0; i < 6; i++) E.box("cast", C2, -27.9, -27, 0, 4.9, -2.7 + i * 4.2, -2.3 + i * 4.2, { solid: true });
      }
      {
        const K = yield* E.block("tower", { door: "R", wall: W, frame: DK, style: "curtain", doorCol: BZ, trimCol: C2, trim: none, win(H) { H.at("F", 0, 13, 0.8, 0.4, 3.4); H.at("F", 1, 11.2, 0.8, 0.5, 3.3); H.at("F", 1, 14.8, 0.8, 0.5, 3.3); H.at("R", 1, 4, 2.4, 0.8, 3.2); }, rooms: { ceil: [3.4, 3.4], r: [[0, "bookroom", 9, 17, -2, 6], [1, "bath", 9, 17, -2, 1.8], [1, "bed", 9, 17, 1.8, 6]], d: [[1, 13, 1.8, 0.85, "the bathroom"]] } });
        const y = K.top; E.box("concrete", W[1], 8.9, 17.1, y, y + 4.4, -2.1, 6.1); E.box("cast", C2, 8.4, 17.6, y + 1.2, y + 3.2, -2.6, 6.6, { skip: "" }); for (const x of [10.2, 13, 15.8]) E.box("paint", DK, x - 0.3, x + 0.3, y + 1.5, y + 2.9, -2.64, -2.56, { skip: "" }); eye(K, "R", 4, 2.4, 4.7, 7.1, 0.8);
      }
      { const K = yield* E.block("guest", { door: "B", wall: W, frame: DK, style: "curtain", doorCol: BZ, trimCol: C2, trim: none, win(H) { H.at("B", 0, 11.6, 3.2, 0.9, 3.1); H.at("B", 0, 20.6, 2.6, 0.9, 3.1); H.row("R", 0, 2, 8.4, 13.4, 2, 1, 3.1); H.at("F", 0, 20, 2.4, 1.7, 3.1); }, rooms: { ceil: [3.1], r: [[0, "kitchen", 9, 18, 6, 16, { also: "island" }], [0, "staffroom", 18, 23, 6, 11], [0, "gym", 18, 23, 11, 16]], d: [[0, 18, 8.6, 0.95, "the staff room"], [0, 18, 13.6, 1, "the gym"]] } }); E.box("concrete", W[1], 9.06, 23.7, K.top - 0.5, K.top + 0.35, 5.3, 16.7, { skip: "" }); E.g.box("gravel", GV, 9.5, 23.3, K.top + 0.3, K.top + 0.38, 6.2, 16.3, { skip: "b" }); }
      yield;
      // (a sheet of gravel inside the edge of each roof)
      const lid = (x0, x1, y, z0, z1) => E.g.box("gravel", 0x6f6b62, x0 + 0.3, x1 - 0.3, y - 0.02, y + 0.03, z0 + 0.3, z1 - 0.3, { skip: "b" });
      // the way in: a slot between two walls, a slab over it
      E.box("cast", W[1], -3, -2.6, 0, 4.2, -13, -2.04, { solid: true }); E.box("cast", W[1], 2.6, 3, 0, 3, -9, -2.04, { solid: true }); E.box("cast", C2, -3.3, 5.4, 3.0, 3.5, -9.4, -2.04, { skip: "" }); E.terrace(-2.6, 2.6, -13, -2.04, 0.14, "pave", 0x8f8b82, { plain: true }); E.lamp(0, 2.96, -5, 1.6, 0.05); E.lamp(0, 2.96, -8, 1.6, 0.05, { dark: true });
      // the court of black water
      E.water(-16, 0.06, -12, 18, 10, 0.3, false); for (const [a, b, c, d] of [[-25.3, -6.7, -17.3, -17], [-25.3, -6.7, -7, -6.7], [-25.3, -25, -17, -7], [-7, -6.7, -17, -7]]) E.box("cast", C2, a, b, 0, 0.24, c, d); E.box("cast", W[1], -28, -27.6, 0, 3.4, -24, -4, { solid: true }); E.box("cast", W[1], -28, -8, 0, 1.4, -24.2, -23.8, { solid: true });
      E.box("cast", C2, -18, -14, 0, 0.5, -14, -10); E.g.bar("paint", 0x7a3a22, [-17.4, 0.5, -12], [-14.8, 4.6, -12.6], 0.7, 0.7); E.g.bar("paint", 0x7a3a22, [-14.4, 0.5, -11.4], [-16.6, 3.4, -12.2], 0.6, 0.6); E.g.bar("paint", 0x7a3a22, [-17.6, 3.2, -12.2], [-12.6, 4.8, -11.8], 0.55, 0.55);
      E.ground("lawn", 0x62803e, -48, 48, -46, 46); E.ground("gravel", 0x7d796f, -5, 28, -34, -13); E.strip("gravel", 0x7d796f, [[8, -58], [8, -34]], 3); E.ground("pave", 0x9a968c, -4, 4, -17, -13);
      E.bounds(-47, 47, -45, 45, { key: "cast", col: 0xb4b0a6, h: 3, cap: C2, piers: false, t: 0.4, gate: { x: 8, w: 5.6 } }); E.gate(...this.gate, { key: "cast", col: C2, h: 3, pw: 2, ph: 4, cap: C2, style: "steel", leaf: 0x3a2f28, top: "none" });
      { const g = E.cottage({ x: 17, z: -40.6, w: 7, d: 5, h: 2.9, f: "L", desk: true, wall: W, frame: DK, glass: "pane" }); E.box("cast", 0xb4b0a6, g.x0 - 0.5, g.x1 + 0.5, 2.9, 3.8, g.z0 - 0.5, g.z1 + 0.5, { skip: "" }); lid(g.x0 - 0.5, g.x1 + 0.5, 3.8, g.z0 - 0.5, g.z1 + 0.5); }
      { const g = E.garage({ x: 33, z: -23.5, f: "L", n: 4, d: 8, h: 3.1, wall: W, doorCol: 0x3a2f28, lintel: C2, frame: DK, inner: 0xc9c6bd }); E.box("cast", W[1], g.x0 - 1.6, g.x1 + 0.4, 3.1, 4.3, g.z0 - 0.5, g.z1 + 0.5, { skip: "" }); lid(g.x0 - 1.6, g.x1 + 0.4, 4.3, g.z0 - 0.5, g.z1 + 0.5); for (let i = 0; i < 5; i++) E.box("cast", C2, g.x0 - 1.4, g.x0, 2.5, 3.1, g.z0 + 0.2 + i * 3.6, g.z0 + 0.5 + i * 3.6, { skip: "" }); }
      E.helipad(-34, -33, 8, { col: 0x8f8b82 });
      for (const [k, x, z, c] of [["stone", -20, -31, 0xcfc8b8], ["ribbon", -8, -38], ["column", 38, -4], ["figure", -40, -10]]) { E.round("gravel", GV, x, z, 2.2); E.sculpture(k, x, z, C2, c); }
      E.terrace(-9, 9, 14.05, 22, 0.14, "pave", 0x8f8b82, { plain: true }); E.sofa(-5.6, 20.4, 0, -1, 3, 0x3f4448, 0.14, 0x55595c); E.sofa(-8, 18, 1, 0, 2, 0x3f4448, 0.14, 0x55595c); E.table(-5.6, 18.6, 1.4, 0.8, 0.4, 0.14, "cast", C2, C2); E.dining(4.6, 18.4, 5, "x", 0.14, TK, 0x2a2d30); E.bbq(8.2, 16.4, -1, 0, 2.4, "cast", W[1], 0.14);
      E.pool(0, 30, 27, 4.4, { deck: [4, 6, 5, 4], col: 0x9c988f, y: 0.12 }); for (const x of [-9, -7, 5, 7]) E.lounger(x, 35.4, 0, -1, 0.12, 0xd8d4c8); { const g = E.poolhouse({ x: 25.6, z: 31, w: 5.6, d: 11, h: 3, f: "L", wall: W, cloth: 0x3f4448, wood: TK, post: { square: true, trim: false, r: 0.2, col: C2, key: "cast" } }); E.box("cast", W[1], g.x0 - 0.7, g.x1 + 0.3, 3, 3.9, g.z0 - 0.4, g.z1 + 0.4, { skip: "" }); lid(g.x0 - 0.7, g.x1 + 0.3, 3.9, g.z0 - 0.4, g.z1 + 0.4); }
      { const g = E.cottage({ x: -38, z: 8, w: 7.4, d: 9.6, h: 2.9, f: "L", wall: W, frame: DK, glass: "pane", quilt: 0x7a3a22 }); E.box("cast", W[1], g.x0 - 0.7, g.x1 + 0.4, 2.9, 3.8, g.z0 - 0.4, g.z1 + 0.4, { skip: "" }); lid(g.x0 - 0.7, g.x1 + 0.4, 3.8, g.z0 - 0.4, g.z1 + 0.4); }
      E.tennis(37, 25, { col: 0x55605a, out: 0x3f4a44 });
      for (let i = 0; i < 9; i++) E.tree("birch", -43 + (i % 3) * 7.4 + ((i / 3) | 0) % 2 * 2.6, 26.5 + ((i / 3) | 0) * 7.2, 8.6); for (const [x, z] of [[-24, -40], [22, -10], [26, -8], [30, -4], [-12, 42], [4, 42], [16, 42], [42, -42], [24, 1]]) E.tree(x > 20 ? "pine" : "birch", x, z, 10); E.bed(-26, -10, 20.4, 22, [0x7d8a5a, 0x8f9a72, 0x5f6f42], { h: 0.8 }); E.bed(10, 23, 17.4, 18.8, [0x7d8a5a, 0x8f9a72], { h: 0.7 });
    },
  });

  /* ==================== TSUKIMI HOUSE ====================
     In the Japanese manner: dark posts and white panels under deep hipped and gabled roofs, a raised walk all round, a house of
     baths and one of guests about a court of raked gravel, a pond with a bridge, a tea house among pines and maples. */
  L.push({
    id: "tsukimi", manner: "japan", name: "Tsukimi House", address: "9 Mount Mercy Heights", price: 29500000, beds: 4, baths: 4, sqft: 8100,
    blurb: "Post-and-panel pavilions under slate roofs round a raked garden: tatami rooms, a bath house with sauna, 4 baths, tea house, koi pond, black lap pool, and a storehouse garage for four.",
    x: 804, z: -3644, q: 1, land: [-48, 48, -46, 46], gate: [0, -45, 5.2], main: { x: 0, z: 4, w: 18, d: 12, st: 2, fh: 3.3, door: "F", wall: ["stucco", 0xf0eadb] },
    *build(E) {
      const W = ["stucco", 0xf0eadb], BK = 0x3a2a1f, CE = 0x7a5236, SL = 0x474f55, FR = 0x3a2a1f, ST = 0x8f8d86, GV = 0xcfc8b6, tr = { surround: [0.12, 0.05, BK], sill: [0.08, 0.08, BK] };
      E.set = { main: this.main, guests: { x: -16, z: 7, w: 14, d: 8, fh: 3.3 }, kitchen: { x: 15, z: 2, w: 12, d: 8, fh: 3.3 }, baths: { x: -19, z: 18, w: 8, d: 14, fh: 3.3 } };
      E.links = [["main", "guests", 0, 7, 1.4, 2.3], ["main", "kitchen", 0, 4, 1.4, 2.3], ["guests", "baths", 0, -20.6, 1.1, 2.25, "house", CE]];
      // the frame: posts, a rail at the knee, one over the doors, one at the eaves
      const posts = (B, y0, y1, step, o) => { for (const f of (o && o.faces) || ["F", "B", "L", "R"]) { const H = B.half(f), n = Math.max(1, Math.round(2 * H / step)), P0 = []; for (let i = 0; i <= n; i++) P0.push([-H + 0.06 + i * (2 * H - 0.12) / n, y0, y1]); B.timber(f, BK, P0, [[y0 + 0.12], [y0 + 2.55], [y1 - 0.1]], null, 0.18, 0.05); } };
      // hip below, gable above: the roof of a temple hall, its eaves lifted at the corners by the bell of the slope
      const irimoya = (x0, x1, z0, z1, y, ov, h, X) => { const m = Math.min(x1 - x0, z1 - z0) / 2, k = m * 0.42; E.rings({ x0: x0, x1: x1, z0: z0, z1: z1, key: "slate", col: SL, edge: BK, under: CE, th: 0.14, cap: 0x3a4146, rings: [[ov, y + 0.02], [ov * 0.3, y + 0.24], [-k, y + 0.24 + h * 0.42]] }); const yy = y + 0.2 + h * 0.42; E.gable({ axis: X ? "x" : "z", x0: x0 + k * (X ? 1.35 : 0.72), x1: x1 - k * (X ? 1.35 : 0.72), z0: z0 + k * (X ? 0.72 : 1.35), z1: z1 - k * (X ? 0.72 : 1.35), y: yy - 0.1, pitch: h * 0.62 / (m - k * 0.72), ov: k * 0.34, rake: 0.7, th: 0.2, key: "slate", col: SL, edge: BK, under: CE, wall: W, barge: BK, gutter: false, cap: 0x3a4146 }); };
      const walk = (x0, x1, z0, z1) => { E.terrace(x0, x1, z0, z1, 0.14, "planks", 0x8f6a48, { plain: true }); };
      const B = yield* E.block("main", {
        name: "Tsukimi House", portal: { fr: BK, side: 0.5, low: 0.5, foot: CE, lights: "lattice", glass: 0xefe6d0, head: "lattice", over: 0.34, col: BK, case: 0.13, top: 3.0 }, door: "F", wall: W, frame: FR, style: "industrial", doorCol: CE, trimCol: BK, trim: tr,
        win(H) { H.row("F", 0, 2, -7.2, -4.4, 1.9, 0.5, 2.5); H.at("F", 0, 6.4, 3, 1.1, 2.5); H.at("F", 1, 0, 4, 0.8, 2.5); H.at("F", 1, -6.4, 2.6, 1, 2.5); H.at("F", 1, 6.4, 2.6, 1, 2.5); H.at("B", 0, -7.4, 1.8, 0.4, 2.5); H.at("B", 0, 7.4, 1.8, 0.4, 2.5); H.at("B", 1, -6.4, 3.4, 0.6, 2.5); H.at("B", 1, 6.4, 3.4, 0.6, 2.5); H.at("B", 1, 0, 3, 0.8, 2.5); H.at("L", 0, 0.4, 2.4, 0.6, 2.5); H.at("L", 1, 6, 3, 0.8, 2.5); H.at("R", 1, 7.7, 2.6, 0.8, 2.5); H.at("R", 0, 8.2, 1.8, 0.6, 2.5); },
        ways: [["B", 0, 0, 1.8, 2.45, "glass", FR], ["B", 0, -4.8, 1.8, 2.45, "glass", FR], ["B", 0, 4.9, 1.6, 2.45, "glass", FR]],
        rooms: { ceil: [2.85, 2.8], stair: { x0: 2, x1: 3.5, z0: 0, z1: 5.1, wall: [3.5, 2] },
          r: [[0, "hall", -3.5, 3.5, -2, 10], [0, "lounge", -9, -3.5, -2, 10], [0, "store", 3.5, 9, -2, 1.2], [0, "dining", 3.5, 9, 1.2, 10], [1, "landing", -3.5, 3.5, -2, 10], [1, "master", -9, -3.5, 2.4, 10], [1, "bath", -9, -3.5, -2, 2.4], [1, "bed", 3.5, 9, 5.6, 10], [1, "bath", 3.5, 6.25, 2.8, 5.6], [1, "bath", 6.25, 9, 2.8, 5.6], [1, "bed", 3.5, 9, -2, 2.8]],
          d: [[0, -3.5, 5, 1.7, "the sitting room", { open: 1 }], [0, 3.5, -1.2, 0.85, "the shoe room"], [0, 3.5, 7.6, 1.6, "the dining room", { open: 1 }], [1, -3.5, 8, 1, "the master suite"], [1, -6.4, 2.4, 0.9, "the bathroom"], [1, 3.5, 7.6, 0.95, "the pine room"], [1, 3.5, -1.2, 0.85, "the gate room"], [1, 4.9, 5.6, 0.85, "the bathroom"], [1, 7.6, 2.8, 0.85, "the bathroom"]] },
      });
      posts(B, 0.1, 3.3, 1.5); posts(B, 3.7, B.top, 1.5); irimoya(-9, 9, -2, 10, B.top, 1.9, 4.6, true);
      // the skirt of roof between the storeys
      for (const [f, a0, a1] of [["F", -10.6, 10.6], ["B", -10.6, 10.6]]) { const s = f === "F" ? -1 : 1, z = f === "F" ? -2 : 10; E.g.face("slate", SL, [a0, 3.12, z + s * 1.9], [a1, 3.12, z + s * 1.9], [a1 - 1.5, 3.95, z + s * 0.05], [a0 + 1.5, 3.95, z + s * 0.05], 0, 1, s * 0.4); E.g.face("paint", CE, [a0, 3.04, z + s * 1.9], [a1, 3.04, z + s * 1.9], [a1 - 1.5, 3.4, z], [a0 + 1.5, 3.4, z], 0, -1, 0); E.box("paint", BK, a0, a1, 3.0, 3.14, z + s * 1.9 - 0.06, z + s * 1.9 + 0.06, { skip: "" }); for (let i = 0; i <= 7; i++) if (i % 7) E.column(a0 + 0.4 + i * (a1 - a0 - 0.8) / 7, z + s * 1.7, 0.1, 3.02, 0.075, BK, { square: true, trim: false }); }
      E.gable({ axis: "z", x0: -2.4, x1: 2.4, z0: -5.4, z1: -2, y: 3.1, pitch: 0.55, ov: 0.6, rake: [0.6, 0], th: 0.18, key: "slate", col: SL, edge: BK, under: CE, wall: W, ends: [1, 0], barge: BK, gutter: false, cap: 0x3a4146 }); for (const s of [-1, 1]) E.column(s * 2.2, -5.2, 0, 3.1, 0.11, BK, { square: true, trim: false }); E.lamp(0, 2.6, -3.8, 0.34, 0.5, { cap: BK });
      walk(-10.2, 10.2, -3.8, -2.04); walk(-8.9, 10.2, 10.04, 12); walk(-2.4, 2.4, -5.6, -3.8);
      { const K = yield* E.block("guests", { door: "F", wall: W, frame: FR, style: "industrial", doorCol: CE, trimCol: BK, trim: tr, win(H) { H.at("F", 0, -20.4, 2.6, 0.8, 2.5); H.at("F", 0, -11.4, 2.6, 0.5, 2.5); H.at("L", 0, 7, 2.6, 0.8, 2.5); }, ways: [["B", 0, -12.4, 1.8, 2.4, "glass", FR]], rooms: { ceil: [2.85], r: [[0, "tatami", -17.6, -9, 3, 11], [0, "bed", -23, -17.6, 3, 11]], d: [[0, -17.6, 6, 1, "the guest room"]] } }); posts(K, 0.1, K.top, 1.4); irimoya(-23, -9.02, 3, 11, K.top, 1.5, 3.2, true); walk(-23, -10.24, 1.5, 2.96); walk(-14.9, -8.94, 11.04, 12.6); }
      { const K = yield* E.block("kitchen", { door: "F", wall: W, frame: FR, style: "industrial", doorCol: CE, trimCol: BK, trim: tr, win(H) { H.at("F", 0, 11.4, 2.4, 1, 2.5); H.at("F", 0, 19, 2, 1, 2.5); H.row("B", 0, 2, 11.8, 15.2, 2.2, 1, 2.5); H.at("B", 0, 19, 2, 1, 2.5); H.at("R", 0, 2, 2.4, 1, 2.5); }, rooms: { ceil: [2.85], r: [[0, "kitchen", 9, 16.8, -2, 6], [0, "staffroom", 16.8, 21, -2, 6]], d: [[0, 16.8, 3.6, 0.9, "the cook's room"]] } }); posts(K, 0.1, K.top, 1.5); irimoya(9.02, 21, -2, 6, K.top, 1.3, 3.1, true); }
      { const K = yield* E.block("baths", { door: "R", wall: ["boards", 0x6a4a34], frame: FR, style: "industrial", doorCol: CE, trimCol: BK, trim: tr, win(H) { H.at("B", 0, -19, 4.6, 0.5, 2.5); H.at("L", 0, 14, 3, 1.6, 2.6); H.at("L", 0, 22, 2.6, 0.8, 2.5); H.at("R", 0, 13.4, 2.4, 0.6, 2.5); H.at("R", 0, 22.4, 2.6, 0.5, 2.5); }, rooms: { ceil: [2.85], r: [[0, "bath", -23, -15, 11, 15.4], [0, "spa", -23, -15, 15.4, 20.6], [0, "tatami", -23, -15, 20.6, 25]], d: [[0, -17, 15.4, 1, "the sauna"], [0, -17, 20.6, 1, "the resting room"]] } }); posts(K, 0.1, K.top, 1.4); irimoya(-23, -15, 11.02, 25, K.top, 1.4, 3.1, false); walk(-14.96, -13.4, 12.6, 25.6); }
      yield;
      // the court: raked gravel, stones, the pond and its bridge
      E.ground("lawn", 0x5d7f42, -48, 48, -46, 46); E.ground("gravel", GV, -13.4, 11, 12, 25, 0.06); if (!E.far) for (let i = 0; i < 26; i++) E.box("gravel", i % 2 ? 0xdcd6c6 : 0xb9b2a0, -13.2, 10.8, 0.05, 0.075, 12.3 + i * 0.48, 12.45 + i * 0.48, { skip: "b" }); for (const [x, z, r] of [[-8, 17, 1.1], [-6.4, 18.2, 0.6], [2, 20.6, 1.3], [4, 21.6, 0.7], [7.6, 15.6, 0.8]]) { E.round("hedge", 0x5a7a3c, x, z, r * 1.7, 0.085); E.boulder(x, z, r, 0x77756e); }
      E.pond(13, 32, 13, 9, 0.7, 0x6f6d66, { gap: (x, z) => Math.abs(z - 32) < 1.3 }); E.pond(24.4, 36.4, 7.4, 6, 0.7, 0x6f6d66);
      if (!E.far) for (let i = 0; i < 9; i++) { const x = 6.6 + i * 1.6, y = 0.12 + Math.sin(i / 8 * Math.PI) * 0.75; E.at("planks", 0xa04a34, x, y, 32, 1.7, 0.1, 1.5, { skip: "" }); E.plat(x - 0.85, x + 0.85, 31.25, 32.75, y + 0.05); for (const s of [-0.7, 0.7]) { E.at("paint", 0xa04a34, x, y + 0.4, 32 + s, 0.09, 0.8, 0.09, { skip: "" }); E.at("paint", 0xa04a34, x, y + 0.82, 32 + s, 1.7, 0.08, 0.1, { skip: "" }); } }
      { const g = E.hut({ x: 31, z: 27, w: 6.4, d: 5.4, h: 2.6, wall: W, frame: BK, cut: [["L", -0.6, 0.6, -1, 2], ["L", 1.1, 2.3, 0.6, 1.9, "sash"], ["B", -1.4, 1.4, 0.6, 1.9, "sash"], ["F", -0.8, 0.8, 0.9, 1.9, "sash"]], floorKey: "planks", floor: 0xb9ae74 }); irimoya(g.x0, g.x1, g.z0, g.z1, 2.62, 1.1, 2.4, true); E.table(31, 27, 1.2, 0.8, 0.36, 0.1, "boards", 0x4a2f22); for (const [x, z] of [[30, 27], [32, 27], [31, 26.1], [31, 27.9]]) E.at("paint", 0x3a4a6a, x, 0.15, z, 0.55, 0.1, 0.55); for (let i = 0; i < 6; i++) E.at("ashlar", ST, 27 - i * 1.05, 0.06, 27.2 + (i % 2) * 0.3, 0.8, 0.12, 0.6); }
      const lantern = (x, z) => { E.at("ashlar", ST, x, 0.12, z, 0.6, 0.24, 0.6); E.at("ashlar", ST, x, 0.6, z, 0.24, 0.8, 0.24); E.at("ashlar", ST, x, 1.05, z, 0.56, 0.12, 0.56); E.lamp(x, 1.25, z, 0.34, 0.26); for (const s of [-1, 1]) for (const e of [-1, 1]) E.at("ashlar", ST, x + s * 0.19, 1.25, z + e * 0.19, 0.08, 0.3, 0.08); if (!E.far) E.g.lathe("ashlar", ST, x, z, [[0.52, 1.4], [0.5, 1.48], [0.16, 1.72], [0.1, 1.74], [0.02, 1.98]], 6); E.solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 1.9); }; for (const [x, z] of [[-4, -11], [4.4, -11], [7, 27.5], [26.6, 23.4], [-11.6, 27], [-4.6, -38]]) lantern(x, z);
      E.strip("setts", 0xa9a497, [[-14, -61.9], [-14, -59], [-5, -56.5], [0, -50], [0, -20]], 2.7); E.ground("setts", 0xa9a497, -9, 22, -27, -12); E.ground("setts", 0xa9a497, -1.4, 1.4, -12.2, -5.6, 0.075);
      E.bounds(-47, 47, -45, 45, { key: "stucco", col: 0xe9e2d0, h: 2.1, tile: SL, plinth: 0x6f6d66, piers: false, gate: { x: 0, w: 5.2 } }); E.gate(...this.gate, { key: "boards", col: BK, h: 2.7, pw: 0.6, ph: 3.5, cap: BK, style: "timber", leaf: 0x5a3f2a, top: "none", arch: BK }); E.gable({ axis: "x", x0: -4, x1: 4, z0: -46.3, z1: -43.7, y: 4, pitch: 0.62, ov: 0.55, rake: 0.5, th: 0.18, key: "slate", col: SL, edge: BK, under: CE, wall: W, barge: BK, gutter: false, cap: 0x3a4146 });
      { const g = E.cottage({ x: 9.4, z: -39.6, w: 6, d: 5, h: 2.8, f: "L", desk: true, wall: W, frame: BK }); irimoya(g.x0, g.x1, g.z0, g.z1, 2.82, 0.9, 2.2, false); }
      { const g = E.garage({ x: 30, z: -19.4, f: "L", n: 4, d: 7.4, h: 3.1, wall: [ "stucco", 0xf0eadb ], doorCol: 0x3a2a1f, lintel: BK, frame: BK }); E.box("rubble", 0x7a776f, g.x1 - 0.02, g.x1 + 0.06, 0, 1, g.z0, g.z1); E.gable({ axis: "z", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 3.1, pitch: 0.7, ov: 0.9, rake: 0.6, th: 0.22, key: "slate", col: SL, edge: BK, under: CE, wall: W, barge: BK, gutter: false, cap: 0x3a4146 }); }
      E.pool(34, 4, 5, 18, { deck: [2.6, 2.4, 2.4, 2.4], key: "planks", col: 0x8f8d86, deckCol: 0x7a5a3e, y: 0.13 }); for (const z of [-1, 1.4, 6.6, 9]) E.lounger(29.6 + 0.1, z, 1, 0, 0.13, 0xe9e2cf); { const g = E.poolhouse({ x: 34, z: 17.4, w: 9, d: 4.4, h: 2.7, f: "F", wall: ["boards", 0x6a4a34], cloth: 0xe9e2cf, wood: CE, post: { square: true, trim: false, r: 0.09, col: BK } }); E.gable({ axis: "x", x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: 2.7, pitch: 0.55, ov: 0.8, rake: 0.6, th: 0.18, key: "slate", col: SL, edge: BK, under: CE, wall: W, barge: BK, gutter: false, cap: 0x3a4146 }); }
      { const g = E.cottage({ x: -36, z: 33, w: 9, d: 7, h: 2.8, f: "F", wall: ["boards", 0x6a4a34], frame: BK, quilt: 0x3a4a6a }); irimoya(g.x0, g.x1, g.z0, g.z1, 2.82, 0.9, 2.8, true); } E.tennis(-36, -20, { col: 0x5a7a68, out: 0x3f5a4a });
      E.table(2.5, 10.9, 1.6, 0.8, 0.36, 0.14, "boards", CE, BK); for (const x of [1.95, 3.05]) for (const e of [-0.62, 0.62]) E.at("paint", 0x3a4a6a, x, 0.19, 10.9 + e, 0.5, 0.1, 0.5, { skip: "b" }); E.sofa(-2.4, 10.52, 0, 1, 2, 0xe9e2cf, 0.14, BK);
      for (let i = 0; i < 18; i++) E.bamboo(41 + (i % 2) * 2.7 + 0.5 * (i % 3), -9.4 + i * 2.35, 6.4 + (i * 7 % 5) * 0.4, 8);
      for (const [x, z, k, h] of [[-12, -9, "maple", 5], [12, -8, "maple", 5], [-18, -4, "pine", 9], [22, -8, "cherry", 5], [-26, 10, "pine", 11], [-28, 20, "maple", 5.5], [10, 38, "cherry", 5.5], [28, 38, "pine", 10], [2, 36, "maple", 5], [-8, 38, "pine", 11], [-20, 38, "cherry", 5.5], [26, 14, "maple", 5], [-14, -40, "pine", 12], [22, -40, "pine", 11], [40, -40, "cherry", 5.5], [-24, 42, "pine", 12], [18, 42, "cherry", 5]]) E.tree(k, x, z, h); for (const [x, z] of [[-6.6, -7.4], [6.8, -7.4], [12.6, 26.4], [-11, 29], [18, 27.4]]) E.topiary(x, z, 1.3, "ball", 0x4f7038);
    },
  });
})(window.CBZ);
