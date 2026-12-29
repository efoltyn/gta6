/* ============================================================
   city/fitout_house.js — HOW A HOUSE IS LIVED IN: the "house" fit-out.

   city/house_plan.js decides what a house IS (its rooms, its walls and
   doors, its stair) and builds the part of it the world needs all the time.
   This is everything else, built only while you are at the house and freed
   when you leave (city/fitout.js): the floors, the ceilings, paint on every
   wall, casings round every doorway, linings and a stool in every window
   and curtains or a blind over it, and each room as the room it is:

     hall      a runner, a console under a mirror, coats on a rail, shoes
     living    a sofa under the window facing the television on the hall
               wall, a coffee table on a rug, an armchair, a bookcase, a
               floor lamp, a plant; a fireplace in a house with money
     kitchen   the fitted run a flat has (city/fitout_plans.js's, the same
               carcasses, sink, hob, hood and fridge) on the hall wall, and a
               table by the window
     dining    a table for six under a pendant, a sideboard
     study     a desk at the window, bookcases, a reading chair
     bedroom   the bed's head on the outside wall with a bedside table and a
               lamp each side, a chest of drawers, a wardrobe in the closet
               nook, a rug at the foot
     bathroom  tiled: a bath with a screen and a shower over it, a WC, a
               vanity under a mirror cabinet, a towel rail, a mat
     the stair its strings, its balusters and handrail, a cupboard under it,
               the balustrade round the well upstairs

   A building of rooms (house_plan.js lodging) adds: the corridor (a runner,
   lights, numbers by the doors), the office (a counter in its hatch with a
   bell and the register, the key board, the clerk's desk), the room to let
   (the bed with its head on the wall behind the shower room, a TV on a
   dresser at its foot, a table at the window, the wardrobe in the entry),
   the shower room, the flophouse cubicle, bunk rooms (real bunks on four
   posts with a ladder and a guard rail), the mess, a flat's lobby and its
   living room with the kitchen on the corridor wall.

   WHO LIVES HERE decides the finish (plan.tier, from the neighbourhood's
   own wealth): vinyl and carpet, a small sofa, a blind and a bare bulb in a
   poor street; oak, curtains and shaded lights in an ordinary one; parquet
   and marble, a fireplace, long curtains and more of everything in a rich
   one.

   Every piece is the game's one furniture kit (CBZ.furnish through B.furn),
   so a chair is a chair you can sit in and a bed is a bed you can sleep in.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.fitoutPlan || !CBZ.fitoutProps) return;
  const FP = CBZ.fitoutProps;
  const PW = (CBZ.cityHouse && CBZ.cityHouse.PW) || 0.14;

  function H(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function shade(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0)), g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0)), b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }

  // (0 poor, 1 ordinary, 2 rich)
  const TIERS = {
    poor: { cls: 0, trim: 0xded6c4, sofa: 1.8, tv: 1.0, bedW: 1.4, light: "bulb", curtain: "curtain", skirt: "board", crown: null },
    mid:  { cls: 1, trim: 0xf4f0e6, sofa: 2.1, tv: 1.5, bedW: 1.6, light: "pendant", curtain: "curtain", skirt: "torus", crown: "cove" },
    rich: { cls: 2, trim: 0xf6f2e8, sofa: 2.5, tv: 2.0, bedW: 1.8, light: "chandelier", curtain: "drape", skirt: "ogee", crown: "crown" },
  };
  /* WHAT A HOUSE IS PAINTED AND COVERED IN, by class: walls [the hall and living room, the dining
     room, the study], bedrooms, and cloth [the sofa, its cushions, the second chair, the curtains, the rug (a cell
     of the rugs' canvas) and its dye]. A house takes one of each. */
  const WALLS = [
    [[0xd6caa6, 0xc9b58e, 0xb7b299], [0xb9c4ac, 0xc6bf9e, 0xb4a88e], [0xcdb79c, 0xbfa684, 0xaab2a8], [0xb3c0c2, 0xc9bfa6, 0xb9ab92]],
    [[0xd3d8c6, 0x8fa189, 0x6f8478], [0xe3d8c3, 0xb8785a, 0x5f7480], [0xc4d0d4, 0x7f97a2, 0x7b8a78], [0xe6dcc8, 0x5f7a80, 0xa08a6c], [0xdccfbe, 0xa9ad92, 0x7a6f84], [0xd8d6cd, 0x54707a, 0x9b7a62]],
    [[0xd8cfb8, 0x6b2b2a, 0x33493f], [0x9aa796, 0x2f4256, 0x5a4636], [0xe2d9c6, 0x3d5148, 0x2e3d52], [0xb9bfc0, 0x7a3a30, 0x3f4f47], [0xcdbd9c, 0x28404a, 0x5b2f2c]],
  ];
  const BEDS = [[0xb9c1b0, 0xc9b79c, 0xaebac0, 0xcbbfa2], [0xc3cfd6, 0xcfd6c2, 0xe0cdbd, 0xd3c9d8, 0xe4d9c2, 0xb4c4bd], [0xaebcc4, 0xd9cdb6, 0x8fa19a, 0xcbb9b4, 0xc5bfd0]];
  const CLOTHS = [
    [[0x7a5b42, 0xb5893f, 0x6b6f5c, 0xc3a878, "bordered", 0x8c7a5c], [0x5f6b5a, 0x9a5a3a, 0x7a6552, 0xa9a88c, "kilim", null], [0x6b6474, 0xa89a72, 0x7d5a48, 0xb39a86, "bordered", 0x7a6a78], [0x8c4f3c, 0xc9b184, 0x5a5f63, 0x97a29a, "bordered", 0x6d7568]],
    [[0x5f7a6a, 0xd9a441, 0xb7a68c, 0xe2d6bd, "kilim", null], [0x3f566b, 0xc8794a, 0x9a8a72, 0xcfd6d4, "lattice", 0xe8e2d4], [0xb7a68c, 0x4f7480, 0x7a4a34, 0x8ea39a, "persian", null], [0x9c5238, 0xe4d3b0, 0x50636b, 0xd9c9a6, "bordered", 0xb0a48c], [0x6e6a66, 0x2f5560, 0xb98a4a, 0xb8bfb6, "lattice", 0xd8dcd8], [0x7d8a5e, 0xe6dcc2, 0x6a4a3a, 0xe0cfa8, "persian", null]],
    [[0x22453c, 0xc79a45, 0x7b2a2c, 0x7f2c2b, "persian", null], [0x7b2a2c, 0xd8c08a, 0x2f4256, 0xb99b5c, "persian", null], [0xe2d6c2, 0x5f7b86, 0x4a6470, 0x7f979c, "bordered", 0x9fb0b2], [0x2c3a52, 0xb8924a, 0xb9a888, 0x33475f, "persian", null], [0x5d3f2c, 0xb5893f, 0x3d5148, 0x4f5d4a, "kilim", null]],
  ];
  const DUVETS = [[0x8a4b3c, 0x5d6f7c, 0x7a7a5c, 0x9a8a70, 0x6d5a72], [0x8fa5b5, 0xd8cdb8, 0x9fae98, 0xc98f74, 0xb7a3b8, 0x5f7f8c, 0xe2d9c8], [0xefe9dc, 0x6f7f8c, 0x8a3a38, 0xb9a888, 0x3f5a50, 0xd9d3c6]];
  const WOODS = [[0xa58a68, 0x8a6a48, 0x6b4a30, 0xb5936a], [0x8a6a48, 0x5d4029, 0xa58a68, 0xc2a077, 0x4a3524], [0x4a2f1e, 0x3e2e22, 0x6b4229, 0x573620]];
  const PICS = [["hills", "sea", "poster", "sepia", "oak", "fern"], ["hills", "sea", "peaks", "blocks", "arcs", "fern", "oak", "strokes", "fruit"], ["oak", "sea", "sitter", "fruit", "hills", "peaks", "oak"]], TALL = { sitter: 1, fern: 1, poster: 1 };
  const OPP = { front: "back", back: "front", lo: "hi", hi: "lo" };
  /* THE MANNER OF A RICH HOUSE: a mansion says its own (plan.manner, city/mansion_designs.js), a house in the street has it from the
     front it wears. floor of the entrance hall, how it is laid; stone [pale, dark, a third], as seen; dado wood | none (else painted panels);
     rail of the stair: turned | slat | rod; light over the hall's middle, metal; trim, crown, frame and pics where they are not the class's. */
  const MANNERS = {
    palace: { floor: "inlaid", stone: [0xe9dec8, 0x3b4942, 0xa8744c], light: "chandelier", clock: "arch", top: 0xe6dfd0 },
    georgian: { floor: "lozenge", stone: [0xe0d6c2, 0x5b554d], tint: 0xe2d8c8, light: "lantern", clock: "arch" },
    victorian: { floor: "lozenge", stone: [0xdcc7a6, 0x6e4636], tint: 0xe0c4a0, light: "chandelier", clock: "arch", dado: "wood" },
    villa: { floor: "clay", stone: [0xe4d6bb, 0x4a6e70, 0xb98a54], light: "lantern", metal: 0x2b2723, frame: "wood", dado: "none", beams: true, runner: "kilim" },
    tudor: { floor: "flags", stone: [0xa09683, 0x8f8676, 0xada28c, 0x857c6c, 0x998e7a], light: "corona", metal: 0x26241f, dado: "wood", trim: 0x5b4231, crown: false, clock: "flat", beams: true },
    lodge: { floor: "flags", stone: [0x9c8f7a, 0x8a7e6b, 0xa99a82, 0x7f7463], light: "corona", metal: 0x26241f, dado: "none", frame: "wood", trim: 0x7a5636, crown: false, beams: true },
    cottage: { floor: "boards", boards: ["wood", 0xdcc3a4], edge: 0x7a6250, light: "lantern", clock: "flat", frame: "wood" },
    japan: { floor: "genkan", boards: ["wood", 0x77604f], stone: [0x5d6060, 0x525556, 0x686a68, 0x575a5b], light: "paper", metal: 0x26201b, dado: "none", rail: "slat", trim: 0x46352a, crown: false, frame: "wood", pics: ["strokes", "peaks", "fern", "sea"], bare: true },
    modern: { floor: "slabs", stones: [0x928676, 0x7b7872, 0x867c6e], light: "hoops", metal: 0x2b2d30, dado: "none", rail: "rod", crown: false, frame: "thin", pics: ["blocks", "strokes", "arcs", "blocks"], bare: true },
  };
  // the renderer takes a colour for light (city/fitout.js seenRGB): a stone typed as it is seen comes out so
  const asSeen = function (c) { const q = function (v) { v = (v & 255) / 255; return Math.round(255 * Math.pow((v + 0.055) / 1.055, 2.4)); }; return q(c >> 16) << 16 | q(c >> 8) << 8 | q(c); };
  const FRONTS = [[/gothic/, "tudor"], [/romanvilla|spanish|adobe/, "villa"], [/victorian|queenanne/, "victorian"], [/machiya|pagoda/, "japan"], [/desertmod|techhouse|intl|brutalist|hightech|postmodern/, "modern"], [/ranch|trailer/, "cottage"], [/greekrev/, "palace"]];

  CBZ.fitoutPlan("house", function (B) {
    const info = B.info || {}, plan = info.house;
    if (!plan || !plan.F) return;
    const k = info.floor | 0, fl = plan.floors[k];
    if (!fl) return;
    const F = plan.F, fy = B.fy, y0 = B.y0, ceil = B.ceil;
    const T = TIERS[plan.tier] || TIERS.mid, CL = T.cls, FK = CBZ.forms; B.home(plan.use === "house" || plan.use === "farm" ? CL : 3);
    const G = FP.frame(F.U);                              // the same frame, as the flat's parts take it
    const salt = Math.round(plan.ox * 3.1 + plan.oz * 7.7) + k * 13;
    const pick = function (arr, s) { return arr[(H(plan.ox + s, plan.oz - s * 0.7, 0x7E50 + s) * arr.length) | 0]; };
    const front0 = String(B.b && B.b.dressStyle || ""), byFront = FRONTS.filter(function (q) { return q[0].test(front0); })[0];
    const MAN = CL !== 2 || info.unit || /^(inn|flats|bunkhouse|flop)/.test(plan.use || "") ? null : MANNERS[plan.manner] || MANNERS[byFront ? byFront[1] : "georgian"], CROWN = MAN && MAN.crown === false ? null : T.crown, ART = MAN && MAN.pics || PICS[CL];
    const WL = pick(WALLS[CL], 1), CO = pick(CLOTHS[CL], 3), TRIM = plan.trim != null ? plan.trim : MAN && MAN.trim != null ? MAN.trim : CL === 1 && pick([0, 0, 0, 1], 8) ? 0xe3d9c4 : T.trim, METAL = CL === 2 ? MAN && MAN.metal || 0xb8924a : pick([0x2b2b2c, 0xb7bdc2, 0xb8924a], 9);
    const look = { paint: WL[0], dine: WL[1], study: WL[2], accent: CO[1], sofa: CO[0], second: CO[2], linen: pick(DUVETS[CL], 4), curtain: CO[3], rugKind: CO[4], rug: CO[5] == null ? 0x8a4a3a : CO[5], wood: pick(WOODS[CL], 6), metal: METAL,
      sofaStyle: pick([["track", "wood", "roll"], ["track", "roll", "slope", "track"], ["roll", "slope"]][CL], 10), chair: pick([["slat", "ladder"], ["slat", "spindle", "ladder", "uph"], ["uph"]][CL], 11), table: pick([["farm"], ["farm", "turned", "pedestal"], ["pedestal", "turned"]][CL], 12),
      bed: pick([["metal", "panel"], ["panel", "uph", "panel"], ["four", "uph", "panel"]][CL], 13), frame: MAN && MAN.frame || pick([["thin", "wood"], ["black", "wood", "white"], ["gilt"]][CL], 14), shade: pick([[0xe9dcb8], [0xf0e6d0, 0x3f5f63, 0xd8b06a, 0xf3efe4], [0xf3ead6]][CL], 15), pend: pick(["drum", "cone", "globe"], 16) };
    // (nobody else lives where he does, by deed or by the week, nor where somebody is waiting for a tenant: city/landlady.js)
    const own0 = plan.lot && plan.lot.building && plan.lot.building.home, owned = !!(plan.lot && (CBZ.cityHomeLives ? CBZ.cityHomeLives(plan.lot) : CBZ.cityOwnsLot && CBZ.cityOwnsLot(plan.lot)) || own0 && own0.vacant);
    const HH = plan.use === "house" && !info.unit ? CBZ.household : null, isUp = function () { return HH.up(B.ox, B.oz); }, isAbed = function () { return HH.asleep(B.ox, B.oz); };
    /* THEY LIVE HERE: break in and one of them has something to say about it
       (city/fitout_plans.js, the tenant's ladder, shared by the whole house).
       One householder in four keeps a pistol, as in the flats; it is the same
       person on the sofa and in the big bed. */
    const D0 = F.U && F.U.door, folk = !HH || !D0 ? null : plan._folk || (plan._folk = {
      house: true, id: "house:" + B.ox + "," + B.oz, door: null, warned: false,
      x0: B.ox + F.ix0, x1: B.ox + F.ix1, z0: B.oz + F.iz0, z1: B.oz + F.iz1, y: B.y0 - (fl.y - plan.floors[0].y), tall: plan.floors[plan.floors.length - 1].ceil - plan.floors[0].y,
      dx: B.ox + D0.x, dz: B.oz + D0.z, inX: F.U.inX, inZ: F.U.inZ,
      mine: function () { return !!(plan.lot && (CBZ.cityHomeKey && CBZ.cityHomeKey(plan.lot) || CBZ.nightSight && CBZ.nightSight.yours && CBZ.nightSight.yours(plan.lot))); },
    });
    const fy0 = +(B.b && B.b.frameYaw) || 0;
    if (folk && fy0 && !folk.yaw) {                      // its street lies crooked: so does its door
      const c = Math.cos(fy0), s = Math.sin(fy0), dx = folk.dx - B.ox, dz = folk.dz - B.oz, nx = folk.inX, nz = folk.inZ;
      folk.yaw = fy0; folk.cx = B.ox; folk.cz = B.oz; folk.dx = B.ox + dx * c + dz * s; folk.dz = B.oz - dx * s + dz * c; folk.inX = nx * c + nz * s; folk.inZ = -nx * s + nz * c;
    }
    const after = folk && FP.tenantIn ? function (ped) { FP.tenantIn(ped, folk); } : null;
    const gun = !!folk && H(Math.round(B.ox * 3.1 + B.oz * 7.7), 37, 0x60A) < 0.25;
    // (who they are is the house's, and where they are in it is the clock's: city/residents.js, city/fitout_plans.js folk)
    const RS = CBZ.residents, HM = folk && RS && !owned ? RS.of(B.ox, B.oz).filter(function (h) { return h.kind === "house"; })[0] : null; if (HM) folk.id = HM.id;
    const table = plan._table || (plan._table = {}), PP = HM && FP.folk ? plan._people || (plan._people = FP.folk(HM, folk, { armed: gun, table: function (i) { const L = table.live && table.live(); return !!(L && L[seatNo(i)]); } })) : null;
    const seatNo = function (i) { return i >= 10 ? HM.n + i - 10 : i; };
    const holder = function () { return gun ? { resident: true, armed: true, weapon: "Pistol" } : { resident: true }; };
    /* A HOUSE OF ROOMS: a bunkhouse, small flats. Whoever sleeps in this bed is written down by the room (city/residents.js
       roomId); at home and up he stands in it. True: somebody has it, asleep, up or out just now. */
    const roomer = function (r, j, bed, at0, face) {
      if (!RS || !RS.roomId || !FP.folk || owned || !bed) return false; if (!j) r._stood = null; const h = RS.byId(RS.roomId("bunk", B.ox, B.oz, k, fl.rooms.indexOf(r) + (j ? "." + j : ""))); if (!h) return false;
      const L = loc(r), c = { x: B.ox + (L.x0 + L.x1) / 2, z: B.oz + (L.z0 + L.z1) / 2 }, home = { room: true, id: h.id, door: null, warned: false, x0: B.ox + L.x0, x1: B.ox + L.x1, z0: B.oz + L.z0, z1: B.oz + L.z1, y: y0, dx: c.x, dz: c.z, inX: F.U && F.U.inX || 0, inZ: F.U && F.U.inZ || 1, yaw: fy0, cx: B.ox, cz: B.oz };
      const Q = FP.folk(h, home, {}); B.person(Q.spec(0, "bed", { x: at0.x, z: at0.z, face: face, bed: bed }));
      for (const o of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [1.3, 0.6], [-1.3, -0.6]]) { const p = F.P((r.d0 + r.d1) / 2 + o[0], (r.t0 + r.t1) / 2 + o[1]); if (!B.clear(p.x, p.z, 0.35) || (r._stood || []).some(function (q) { return Math.hypot(q.x - p.x, q.z - p.z) < 0.8; })) continue; (r._stood || (r._stood = [])).push(p); B.person(Q.spec(0, "up", { x: p.x, z: p.z, face: j ? 1.4 : -0.6 })); break; }
      return true;
    };
    // the beds that are left are the children's, room by room; in a house without a big bedroom the grown ones come first
    const nextBed = function (r) { const m = plan._beds || (plan._beds = new Map()), had = m.get(r); if (had != null) return had; const big = plan.floors.some(function (f) { return (f.rooms || []).some(function (q) { return q.master; }); }), L = []; if (!big) for (let i = 0; i < HM.n; i++) L.push(i); for (let i = 0; i < PP.kids; i++) L.push(10 + i); const v = L[m.size]; m.set(r, v == null ? -1 : v); return m.get(r); };
    // a table with a chair for each of them: that is where they eat (the dining room's before the kitchen's)
    const atTable = function (tb, best) {
      const S = tb && tb.piece && tb.piece.seats; if (!PP || !S || !S[0] || !S[0].rec || table.best && !best && table.live && table.live()) return;
      table.best = !!best; const recs = S.filter(function (q) { return q && q.rec; }); table.live = function () { return CBZ.propSeats && CBZ.propSeats.indexOf(recs[0].rec) >= 0 ? recs : null; };
      for (let q = 0; q < HM.n + PP.kids; q++) { const i = q < HM.n ? q : 10 + q - HM.n, c = recs[q]; if (c) B.person(PP.spec(i, "eat", { x: c.x - B.ox, z: c.z - B.oz, face: c.face, seat: c.rec })); }
    };

    // ---- boxes in the frame ---------------------------------------------------
    const hb = function (d, y, t, sd, h, st, col, o) { const p = F.P(d, t); return B.box(p.x, y, p.z, F.alongX ? st : sd, h, F.alongX ? sd : st, col, o); };
    const loc = function (r) { return F.R(r.d0, r.d1, r.t0, r.t1); };
    // a room's wall: its face in the frame, the way into the room, its span
    const wallOf = function (r, w) {
      if (w === "front") return { d: r.d0, dd: 1, dt: 0, lo: r.t0, hi: r.t1, deep: r.d1 - r.d0 };
      if (w === "back") return { d: r.d1, dd: -1, dt: 0, lo: r.t0, hi: r.t1, deep: r.d1 - r.d0 };
      if (w === "lo") return { t: r.t0, dd: 0, dt: 1, lo: r.d0, hi: r.d1, deep: r.t1 - r.t0 };
      return { t: r.t1, dd: 0, dt: -1, lo: r.d0, hi: r.d1, deep: r.t1 - r.t0 };
    };
    // (d, t) of the point `a` along wall w of room r, `off` into the room
    const at = function (r, w, a, off) {
      const W = wallOf(r, w);
      return W.d != null ? { d: W.d + W.dd * off, t: a } : { d: a, t: W.t + W.dt * off };
    };
    // a box on a wall: centre `a` along it, `off` off it, `la` long, `lo` across
    const rw = function (r, w, a, y, off, la, h, lo, col, o) {
      const p = at(r, w, a, off);
      return (w === "front" || w === "back") ? hb(p.d, y, p.t, lo, h, la, col, o) : hb(p.d, y, p.t, la, h, lo, col, o);
    };
    // the coordinate along walls square to `from`, x metres in from it
    const inFrom = function (r, from, x) {
      return from === "front" ? r.d0 + x : from === "back" ? r.d1 - x : from === "lo" ? r.t0 + x : r.t1 - x;
    };
    const yawOf = function (w) { const W = wallOf({ d0: 0, d1: 1, t0: 0, t1: 1 }, w); return F.yaw(W.dd, W.dt); };
    const winsOn = function (r, w, ext) {
      if (!ext && !r.ext[w]) return [];
      const W = wallOf(r, w);
      return plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > W.lo + 0.02 && q.a0 < W.hi - 0.02; });
    };
    // a frame for the flat's parts whose d runs along building-local (ux, uz) from p
    const subFrame = function (p, ux, uz, r) {
      const R = loc(r);
      return FP.frame({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, door: { x: p.x, z: p.z }, inX: ux, inZ: uz, alongX: Math.abs(uz) > 0.5, floor: k, n: salt & 255, id: "h" });
    };
    const dirL = function (dd, dt) { return { x: F.nx * dd + (F.alongX ? dt : 0), z: F.nz * dd + (F.alongX ? 0 : dt) }; };

    // ---- what a room keeps clear, and what stands where ------------------------
    const prep = function (r) {
      r._keep = []; r._hung = [];
      for (const dr of r.doors) {
        // (a room to let is small: its door's leaf, hung to fold back on the
        // shower room's wall, needs only its own swing)
        const hw = dr.w / 2 + (dr.leaf ? 0.15 : 0.04), reach = r.type === "guest" ? dr.w + 0.04 : Math.max(1.05, dr.leaf ? dr.w + 0.15 : 1.0);
        if (dr.wall === "front") r._keep.push({ d0: r.d0, d1: r.d0 + reach, t0: dr.a - hw, t1: dr.a + hw, door: true });
        else if (dr.wall === "back") r._keep.push({ d0: r.d1 - reach, d1: r.d1, t0: dr.a - hw, t1: dr.a + hw, door: true });
        else if (dr.wall === "lo") r._keep.push({ d0: dr.a - hw, d1: dr.a + hw, t0: r.t0, t1: r.t0 + reach, door: true });
        else if (dr.wall === "hi") r._keep.push({ d0: dr.a - hw, d1: dr.a + hw, t0: r.t1 - reach, t1: r.t1, door: true });
      }
      // the passage that crosses the hall is a way, not a place for a sideboard: one stood half a
      // metre into it, and a bungalow lost its living room and a bedroom behind the 60 cm left
      if (r.cor) r._keep.push({ d0: r.cor.d0, d1: r.cor.d1, t0: Math.min(r.cor.t0, r.t0), t1: Math.max(r.cor.t1, r.t1), way: true });
      // the back door's own floor
      if (k === 0) for (const q of plan.wins) if (q.out && r.ext[q.wall] && q.wall === "back" && q.a1 > r.t0 && q.a0 < r.t1) r._keep.push({ d0: r.d1 - 1.15, d1: r.d1, t0: Math.max(r.t0, q.a0 - 0.05), t1: Math.min(r.t1, q.a1 + 0.05), door: true });
      // the street door's own floor: nothing stands in the way in
      if (k === 0 && r.ext.front && r.t0 < 0.8 && r.t1 > -0.8) r._keep.push({ d0: 0, d1: 1.5, t0: -1.05, t1: 1.05, way: true });
      // the owner's fixtures have their places (city/realestate.js)
      for (const nm in plan.spots) {
        const sp = plan.spots[nm];
        if (!sp || sp.room !== r) continue;
        const len = nm === "rack" ? 1.6 : nm === "wardrobe" ? 1.3 : 0.8, deep = nm === "rack" ? 0.36 : 0.66;
        // (against a wall at constant d the piece is long in t, and the other way round)
        const halfD = sp.fd ? deep / 2 + 0.3 : len / 2, halfT = sp.fd ? len / 2 : deep / 2 + 0.3;
        // (somebody kneels in front of a safe and swings its door open: a boss's desk stood 70 cm off his, and nobody got to it)
        const on = nm === "safe" ? 0.7 : 0, od = -(sp.fd || 0) * on, ot = -(sp.ft || 0) * on;
        r._keep.push({ d0: sp.d - halfD + Math.min(0, od), d1: sp.d + halfD + Math.max(0, od), t0: sp.t - halfT + Math.min(0, ot), t1: sp.t + halfT + Math.max(0, ot), spot: nm });
      }
    };
    const hit = function (a, c) { return a.d1 > c.d0 + 0.01 && a.d0 < c.d1 - 0.01 && a.t1 > c.t0 + 0.01 && a.t0 < c.t1 - 0.01; };
    const free = function (r, R) {
      const inMain = R.d0 >= r.d0 - 0.01 && R.d1 <= r.d1 + 0.01 && R.t0 >= r.t0 - 0.01 && R.t1 <= r.t1 + 0.01;
      const a = r.alc;
      const inAlc = a && R.d0 >= a.d0 - 0.01 && R.d1 <= a.d1 + 0.01 && R.t0 >= a.t0 - 0.01 && R.t1 <= a.t1 + 0.01;
      if (!inMain && !inAlc) return false;
      for (const q of r._keep) if (hit(R, q)) return false;
      return true;
    };
    /* DOES THE ROOM STAY ONE ROOM with a piece standing on R? A table with
       chairs round it is 2.2 m across; in the middle of a kitchen 3.1 m wide
       it left 0.4 m on either side, and the back half of the ground floor of
       a terrace was behind it. The floor a body's middle can stand on (0.41
       off the walls and off what stands here; a door's floor and a passage
       are floor), walked from the doors: how many square metres of it are
       cut off by R. The room as it stands is walked once per piece. */
    const SC = 0.16, SB = 0.41;
    const roomGrid = function (r) {
      if (r._sg && r._sg.n === r._keep.length) return r._sg;
      const A = r.alc, U = A ? { d0: Math.min(r.d0, A.d0), d1: Math.max(r.d1, A.d1), t0: Math.min(r.t0, A.t0), t1: Math.max(r.t1, A.t1) } : r;
      const nd = Math.floor((U.d1 - U.d0 - 2 * SB) / SC) + 1, nt = Math.floor((U.t1 - U.t0 - 2 * SB) / SC) + 1;
      const S = (r._sg = { n: r._keep.length, d0: U.d0, t0: U.t0, nd: nd, nt: nt, G: null, seeds: [] });
      if (nd < 2 || nt < 2) return S;
      const G = (S.G = new Uint8Array(nd * nt));
      if (A) {      // (an L: what is in neither part is wall; the two are one floor where they meet)
        const inn = function (q, d, t, e) { return d > q.d0 + e && d < q.d1 - e && t > q.t0 + e && t < q.t1 - e; };
        const a0 = Math.max(r.d0, A.d0), a1 = Math.min(r.d1, A.d1), b0 = Math.max(r.t0, A.t0), b1 = Math.min(r.t1, A.t1), byD = a1 - a0 < b1 - b0;
        const J = byD ? { d0: Math.min(a0, a1) - SB - 0.1, d1: Math.max(a0, a1) + SB + 0.1, t0: b0 + SB, t1: b1 - SB } : { d0: a0 + SB, d1: a1 - SB, t0: Math.min(b0, b1) - SB - 0.1, t1: Math.max(b0, b1) + SB + 0.1 };
        for (let i = 0; i < nd; i++) for (let j = 0; j < nt; j++) {
          const d = U.d0 + SB + i * SC, t = U.t0 + SB + j * SC;
          if (!inn(r, d, t, SB - 0.01) && !inn(A, d, t, SB - 0.01) && !inn(J, d, t, -0.01)) G[i * nt + j] = 1;
        }
      }
      for (const q of r._keep) if (!q.door && !q.way) gridLay(S, q, 1);
      for (const q of r._keep) if (q.door) {
        const i = clamp(Math.round(((q.d0 + q.d1) / 2 - U.d0 - SB) / SC), 0, nd - 1), j = clamp(Math.round(((q.t0 + q.t1) / 2 - U.t0 - SB) / SC), 0, nt - 1);
        if (!G[i * nt + j]) S.seeds.push(i * nt + j);
      }
      if (S.seeds.length) gridWalk(S, S.seeds, 1, 4);
      else {      // (a room whose doors are elsewhere: its largest piece of floor)
        let best = 0, at0 = -1;
        for (let c = 0; c < G.length; c++) if (!(G[c] & 9)) { const n = gridWalk(S, [c], 1, 8); if (n > best) { best = n; at0 = c; } }
        if (at0 >= 0) { S.seeds.push(at0); gridWalk(S, S.seeds, 1, 4); }
      }
      return S;
    };
    const gridLay = function (S, q, v) {
      const i0 = Math.max(0, Math.ceil((q.d0 - S.d0 - 2 * SB) / SC)), i1 = Math.min(S.nd - 1, Math.floor((q.d1 - S.d0) / SC));
      const j0 = Math.max(0, Math.ceil((q.t0 - S.t0 - 2 * SB) / SC)), j1 = Math.min(S.nt - 1, Math.floor((q.t1 - S.t0) / SC));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) S.G[i * S.nt + j] |= v;
    };
    const gridWalk = function (S, from, bar, mark) {
      const G = S.G, nt = S.nt, nd = S.nd, no = bar | mark, Q = []; let n = 0;
      for (const c of from) if (!(G[c] & no)) { G[c] |= mark; Q.push(c); }
      while (Q.length) {
        const c = Q.pop(), i = (c / nt) | 0, j = c - i * nt; n++;
        if (i > 0 && !(G[c - nt] & no)) { G[c - nt] |= mark; Q.push(c - nt); }
        if (i < nd - 1 && !(G[c + nt] & no)) { G[c + nt] |= mark; Q.push(c + nt); }
        if (j > 0 && !(G[c - 1] & no)) { G[c - 1] |= mark; Q.push(c - 1); }
        if (j < nt - 1 && !(G[c + 1] & no)) { G[c + 1] |= mark; Q.push(c + 1); }
      }
      return n;
    };
    const cutOff = function (r, R, R2) {
      const S = roomGrid(r), G = S.G;
      if (!G || !S.seeds.length) return 0;
      for (let c = 0; c < G.length; c++) G[c] &= 5;
      gridLay(S, R, 2); if (R2) gridLay(S, R2, 2);
      const from = S.seeds.find(function (c) { return !(G[c] & 2); });
      if (from != null) gridWalk(S, [from], 3, 16);
      let lost = 0;
      for (let c = 0; c < G.length; c++) if ((G[c] & 4) && !(G[c] & 18)) lost++;
      return lost * SC * SC;
    };
    const splits = function (r, R) { return cutOff(r, R) > 0.5; };
    /* a piece `len` along wall w, `deep` off it, with `front` of floor kept
       before it: slid along the wall from `pref` until it is clear and cuts
       no floor off. Where every place cuts some off, a bed or a sofa takes
       the one that cuts least (not while r._whole: another wall is asked
       first) and a small piece is left out. Returns
       { d, t (its centre), yaw (facing the room), a, R } or null. */
    const put = function (r, w, pref, len, deep, front, o) {
      o = o || {};
      const W = wallOf(r, w), gap = o.gap == null ? 0.02 : o.gap;
      const lo = W.lo + len / 2 + 0.04, hi = W.hi - len / 2 - 0.04;
      if (hi < lo - 1e-6) return null;
      const wins = o.noWin ? winsOn(r, w) : null;
      const span = Math.max(hi - lo, 0);
      const start = clamp(pref == null ? (lo + hi) / 2 : pref, lo, hi);
      // (o.chair: what is sat at has its chair out on the floor before it, 0.7 past its edge)
      const seatAt = function (T) {
        const c = at(r, w, T.a, gap + deep + 0.36);
        return { d0: c.d - 0.34, d1: c.d + 0.34, t0: c.t - 0.34, t1: c.t + 0.34 };
      };
      const stand = function (T) {
        r._keep.push(T.body);
        if (o.chair) r._keep.push(seatAt(T));
        const p = F.P(T.c.d, T.c.t);
        return { d: T.c.d, t: T.c.t, x: p.x, z: p.z, yaw: F.yaw(W.dd, W.dt), a: T.a, wall: w, dd: W.dd, dt: W.dt, R: T.body };
      };
      let least = null, leastA = 1e9, tries = 0;
      for (let s = 0; s <= span + 0.01 && tries < 24; s += 0.1) {
        for (const a of (s ? [start - s, start + s] : [start])) {
          if (a < lo - 1e-6 || a > hi + 1e-6) continue;
          if (wins && wins.some(function (q) { return q.a1 > a - len / 2 - 0.05 && q.a0 < a + len / 2 + 0.05 && q.y0 - y0 < (o.tall || 2.0); })) continue;
          const c = at(r, w, a, gap + deep / 2), e = at(r, w, a, gap + deep + front);
          const R = W.d != null
            ? { d0: Math.min(W.d, e.d), d1: Math.max(W.d, e.d), t0: a - len / 2, t1: a + len / 2 }
            : { d0: a - len / 2, d1: a + len / 2, t0: Math.min(W.t, e.t), t1: Math.max(W.t, e.t) };
          if (!free(r, R)) continue;
          const body = W.d != null
            ? { d0: Math.min(W.d, c.d + W.dd * deep / 2), d1: Math.max(W.d, c.d + W.dd * deep / 2), t0: a - len / 2, t1: a + len / 2 }
            : { d0: a - len / 2, d1: a + len / 2, t0: Math.min(W.t, c.t + W.dt * deep / 2), t1: Math.max(W.t, c.t + W.dt * deep / 2) };
          // (once it is about the way round it, a step of 0.3 will do)
          if (least && Math.round(s * 10) % 3) continue;
          tries++;
          const T = { c: c, a: a, body: body }, off = cutOff(r, body, o.chair ? seatAt(T) : null);
          if (off <= 0.5) return stand(T);
          if (off < leastA) { leastA = off; least = T; }
        }
      }
      return least && !r._whole && (deep > 1.9 || (deep > 0.8 && len >= 1.5) || leastA < 0.9) ? stand(least) : null;
    };
    // a pen on wall w of room r (city/fitout_parts.js): x is the coordinate along the wall (or metres from `a`), z out of it
    const wp = function (r, w, a) { const W = wallOf(r, w), o = a || 0; return W.d != null ? FP.penAt(B, F, W.d, o, W.dd, 0, 0, 1) : FP.penAt(B, F, o, W.t, 0, W.dt, 1, 0); };
    // a pen on the floor at (d, t), its front the way (dd, dt)
    const fp = function (d, t, dd, dt, y) { const p = F.P(d, t); return FP.pen(B, p.x, p.z, F.yaw(dd, dt), { y: y == null ? fy : y }); };
    // a pen where put() stood something, turned as it stands
    const pp = function (P, y) { return FP.pen(B, P.x, P.z, P.yaw, { y: y == null ? fy : y }); };
    // a wall's face as the parts' wall() takes it: its axis, its place, the way in, and a coordinate along it in building metres
    const face = function (r, w) {
      const W = wallOf(r, w), n = dirL(W.dd, W.dt), runX = Math.abs(n.z) > 0.5, o = W.d != null ? F.P(W.d, 0) : F.P(0, W.t);
      return { axis: runX ? "x" : "z", at: runX ? o.z : o.x, side: runX ? Math.sign(n.z) : Math.sign(n.x), to: function (a) { const p = W.d != null ? F.P(W.d, a) : F.P(a, W.t); return runX ? p.x : p.z; } };
    };
    const TC = { cloth: look.sofa, linen: 0xf0ede4, duvet: look.linen, wood: look.wood, frame: shade(look.wood, 0.86), pillow: look.accent, pillow2: FP.mixHex(look.accent, 0xf0e8d8, 0.6) };
    const kit = function (name, P, o) { return P ? B.furn(name, P.x, P.z, o && o.yaw != null ? o.yaw : P.yaw, o) : null; };
    // (enamelled metal over a kitchen's table, cloth in a sitting room, the third sort where they eat)
    const PEND = { kitchen: "cone", living: "drum", great: "drum", bed: "drum", dining: look.pend === "drum" ? "globe" : look.pend }, ENAMEL = pick([[0xe9e4d6, 0x5f6f66], [0x35506a, 0x3d4a44, 0xb8492f, 0xe9e4d6, 0x2b2d31], [0xb8924a, 0x2b2d31]][CL], 47);
    /* A FITTING over (d, t) and its light. kind: the class's own (T.light) unless it says; a rose of plaster round its hook */
    const lightAt = function (r, d, t, o) {
      const p = F.P(d, t), q = Object.assign({ kind: T.light, drop: 0.5, r: 4.8, i: 0.62, rect: loc(r), shade: look.shade, style: PEND[r.type] || look.pend, metal: METAL }, r.type === "kitchen" ? { shade: ENAMEL } : null, o || {}), top = ceil - fy;
      if (q.kind === "chandelier" && MAN && (MAN.light === "hoops" || MAN.light === "paper")) q.kind = MAN.light;
      if (q.kind === "hoops") q.drop = Math.max(0.08, Math.min(1.2, top - (q.over ? 1.62 : 2.42)), top - 3.3); else if (q.kind === "paper") q.drop = Math.max(0.06, Math.min(0.9, top - (q.over ? 1.6 : 2.1) - (q.wide || 0.62) * 0.82)); else if (q.kind === "lantern") q.drop = Math.max(0.06, Math.min(q.drop, top - 2.1 - 0.4 * (q.size || 1)));
      else if (q.kind === "chandelier") { q.drop = q.over ? Math.max(0.1, top - 1.62 - 0.5) : Math.max(0.06, Math.min(1.1, top - 2.12 - 0.52)); q.grand = q.grand == null ? CL === 2 && top > 2.7 : q.grand; q.i *= 1.15; if (!q.over && top < 2.62) q.kind = "dome"; }
      else if (q.kind === "pendant") q.drop = q.over ? Math.max(0.15, top - 1.55 - 0.25) : Math.max(0.05, Math.min(q.drop, top - 2.08 - 0.26));
      if (CL && (q.kind === "pendant" || q.kind === "chandelier")) FP.rose(B, p.x, p.z, CL === 2 ? 0.7 : 0.42, 0xf6f3ec);
      B.light(p.x, p.z, q); return q;
    };
    // a rug on the floor: kind a cell of the rugs' canvas (the house's own when not said); one laid on another lies over it
    const laid = [], RUGS = ["lattice", "persian", "bordered", "kilim"];
    const rug = function (d, t, sd, st, col, kind) {
      let lift = 0; for (const q of laid) if (Math.abs(q.d - d) < (q.sd + sd) / 2 && Math.abs(q.t - t) < (q.st + st) / 2) lift = Math.max(lift, q.lift + 0.012);
      const p = F.P(d, t), r = roomAt(d, t), sort = kind || RUGS[(RUGS.indexOf(look.rugKind) + (r ? { dining: 1, study: 2, bed: 3, hall: 2, kitchen: 3 }[r.type] || 0 : 0)) % 4];
      FP.rug(B, p.x, p.z, F.alongX ? st : sd, F.alongX ? sd : st, sort, col == null ? look.rug : col, lift);
      laid.push({ d, t, sd, st, lift });
    };
    // a door mat
    const mat = function (d, t, sd, st, col) { const p = F.P(d, t); FP.mat(B, p.x, p.z, F.alongX ? st : sd, F.alongX ? sd : st, col == null ? 0x8a6a42 : col); };
    const clearOf = function (r, w, a, wide) { const cm = /^(bath|wc|ensuite|kitchen)$/.test(r.type) ? 0.14 : 0.34; return !winsOn(r, w).some(function (q) { return q.a1 > a - wide / 2 - cm && q.a0 < a + wide / 2 + cm; }) && !r.doors.some(function (q) { return q.wall === w && Math.abs(q.a - a) < (q.w + wide) / 2 + 0.12; }) && a - wide / 2 > wallOf(r, w).lo + 0.03 && a + wide / 2 < wallOf(r, w).hi - 0.03; };
    const hung = function (r, w, a, wide) { (r._hung || (r._hung = [])).push({ w: w, a0: a - wide / 2, a1: a + wide / 2 }); };
    /* a picture on wall w, its middle at (a, y) (y in building metres); what it is of goes by its shape and `seed`.
       Not across a window or a door. */
    const art = function (r, w, a, y, wide, high, seed, o) {
      if (!clearOf(r, w, a, wide)) return false;
      const L = ART.filter(function (c) { return !!TALL[c] === high > wide * 1.15; }), s = typeof seed === "number" ? seed % 97 : 0, used = r._art || (r._art = {}), n0 = Math.floor(H(salt + s, a * 3.7 + r.d0, 0xA27) * L.length); let cell = o && o.cell || L[n0] || "sea"; for (let i = 1; i < L.length && used[cell] && !(o && o.cell); i++) cell = L[(n0 + i) % L.length]; used[cell] = 1;
      hung(r, w, a, wide); FP.picture(wp(r, w), a, y - fy, wide, high, { cell: cell, frame: o && o.frame || look.frame, mount: o && o.mount != null ? o.mount : CL === 1 && high < 0.75 });
      return true;
    };
    // a group of small ones, as a family hangs them
    const gallery = function (r, w, a, y, wide, seed) {
      const S = [[0, 0.02, 0.42, 0.52], [-0.42, 0.14, 0.3, 0.24], [-0.4, -0.16, 0.26, 0.32], [0.41, -0.1, 0.32, 0.26], [0.39, 0.2, 0.24, 0.3], [0.74, 0.04, 0.26, 0.34], [-0.73, 0.02, 0.24, 0.3]]; let n = 0;
      for (let i = 0; i < S.length; i++) { const q = S[i]; if (Math.abs(q[0]) + q[2] / 2 > wide / 2) continue; if (art(r, w, a + q[0], y + q[1], q[2], q[3], seed + i * 7, { frame: i % 3 ? look.frame === "gilt" ? "black" : look.frame : "wood", mount: true })) n++; } return n;
    };
    // the stretches [from, to] of wall w with no window, door, picture or piece of furniture at it; `cm` how far off a window and off what hangs there
    const stretches = function (r, w, cm, by) {
      const W = wallOf(r, w), cut = [], out = [];
      for (const q of winsOn(r, w)) cut.push([q.a0 - cm, q.a1 + cm]); for (const q of r.doors) if (q.wall === w) cut.push([q.a - q.w / 2 - 0.15, q.a + q.w / 2 + 0.15]);
      for (const q of r._hung || []) if (q.w === w) cut.push([q.a0 - by, q.a1 + by]);
      for (const q of r._keep) { const off = W.d != null ? (W.dd > 0 ? q.d0 - W.d : W.d - q.d1) : (W.dt > 0 ? q.t0 - W.t : W.t - q.t1); if (off < 0.12) cut.push(W.d != null ? [q.t0 - 0.1, q.t1 + 0.1] : [q.d0 - 0.1, q.d1 + 0.1]); }
      cut.sort(function (a, c) { return a[0] - c[0]; }); cut.push([W.hi, W.hi]); let u = W.lo; for (const c of cut) { if (c[0] - u > 0.3) out.push([u, c[0]]); u = Math.max(u, c[1]); } return out;
    };
    // a large picture with its foot over the panelling; lit: a brass lamp over the frame
    const framed = function (r, w, a, wide, high, seed, lit) { const y = 1.16 + high / 2; if (!art(r, w, a, fy + y, wide, high, seed)) return false; if (lit && !FK.low) FP.barLight(wp(r, w), a, y + high / 2 + 0.1, Math.min(0.5, wide * 0.45), MAN && MAN.metal || 0xb8924a); return true; };
    /* NO LONG WALL LEFT BARE: where 2.4 m of one has no window, door, picture or tall piece, something hangs there
       (in a kitchen now and then a shelf of jars); in a rich house it is as large as the wall can carry, a lamp over it in a hall */
    const bareWalls = function (r) {
      if (!/^(living|kitchen|dining|bed|hall|landing|foyer|study|great|studio|flatliv|flatstudio)$/.test(r.type)) return;
      for (const w of ["lo", "hi", "back", "front"]) {
        if (r.openSide === w) continue;
        for (const c of stretches(r, w, 0.4, 0.25)) {
          const L = c[1] - c[0], m = (c[0] + c[1]) / 2; if (L < (MAN ? 1.7 : 2.4)) continue;
          if (MAN && r.type !== "kitchen") { const n = L > 4.6 ? 2 : 1, wide = clamp(L / n * 0.46, 0.8, 1.5), high = Math.min(wide * 0.7, ceil - fy - 1.72); for (let i = 0; i < n; i++) framed(r, w, m + (i - (n - 1) / 2) * L / 2, wide, high, 41 + w.length * 3 + i * 5, /^(hall|landing|foyer)$/.test(r.type)); continue; }
          if (r.type === "kitchen" && coin(r, w.length + 60, 0.6) && clearOf(r, w, m, 1.1)) { jarShelf(wp(r, w).at(m, 0.012), Math.min(1.2, L - 1), 1.5, salt + w.length); hung(r, w, m, 1.2); continue; }
          for (const e of L > 4.4 ? [-L / 4, L / 4] : [0]) art(r, w, m + e, fy + 1.62, CL ? 0.86 : 0.55, CL ? 0.62 : 0.42, 41 + w.length * 3 + Math.round(e));
        }
      }
    };
    const jarShelf = function (f, len, y, s) {
      f.put({ round: 0.004 }, 0, y, 0.11, len, 0.028, 0.2, look.wood, { mat: "grain" }); for (const e of [-1, 1]) f.put({ round: 0.003 }, e * (len / 2 - 0.14), y - 0.075, 0.08, 0.022, 0.12, 0.14, look.wood, { mat: "grain" });
      const n = Math.floor((len - 0.1) / 0.15); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.15, q = Math.floor(H(s, i, 0x5E1F) * 4); if (q === 0) TH.mug(f, x, y + 0.014, 0.11, s + i); else if (q === 1) TH.herbs(f, x, y + 0.014, 0.11, s + i); else TH.jar(f, x, y + 0.014, 0.11, 0.13 + 0.05 * H(s, i, 0x5E20), [0xd9c9a6, 0xe9e4d8, 0xb5623f, 0x8f9f80][Math.floor(H(s, i, 0x5E21) * 4)]); }
    };
    // a mirror over whatever stands there
    const mirror = function (r, w, a, y, wide, high, o) { if (!clearOf(r, w, a, wide)) return false; hung(r, w, a, wide); FP.mirror(wp(r, w), a, y - fy, wide, high, Object.assign({ frame: CL === 2 ? "gilt" : pick(["wood", "round", "black"], 21) }, o || {})); return true; };
    // a bookcase with its books, `len` along the wall where put() stood it; o.base: cupboards under it
    const bookcase = function (r, P, len, hgt, o) { if (P) B.furn("bookcase", P.x, P.z, P.yaw, Object.assign({ len: len, h: hgt, deep: 0.32, seed: salt + Math.round(P.a * 9), base: CL === 2 ? 0.8 : 0, tone: TC }, o || {})); };
    // a floor lamp, standing and lit; false where it has no room
    const floorLamp = function (r, d, t, o) {
      const Q = { d0: d - 0.2, d1: d + 0.2, t0: t - 0.2, t1: t + 0.2 }; if (!free(r, Q)) return false; const p = F.P(d, t); r._keep.push(Q);
      B.furn("lamp", p.x, p.z, 0, { h: 1.55, shade: look.shade, col: METAL, style: (salt & 1) ? "drum" : "bell" }); B.lamp(p.x, p.z, fy + 1.4, Object.assign({ r: 3.1, i: 0.5, rect: loc(r) }, o || {})); return true;
    };
    // a little table by a seat with a lamp on it
    const sideTable = function (r, d, t, lit) {
      const Q = { d0: d - 0.25, d1: d + 0.25, t0: t - 0.25, t1: t + 0.25 }; if (!free(r, Q) || splits(r, Q)) return false; r._keep.push(Q); const y = FP.nightstand(B, F, d, t, look.wood, 1, 0, { style: "round" }), p = F.P(d, t);
      if (lit) FP.tableLamp(B, p.x, p.z, y, { rect: loc(r), shade: look.shade, h: 0.5 }); else FP.things.mug(fp(d, t, 1, 0, y), 0.05, 0, 0.04, salt); return true;
    };
    const plantAt = function (r, w, a, big, s) { const c = at(r, w, a, 0.47), Q = { d0: c.d - 0.3, d1: c.d + 0.3, t0: c.t - 0.3, t1: c.t + 0.3 }; if (!free(r, Q) || splits(r, Q)) return false; r._keep.push(Q); const p = F.P(c.d, c.t); FP.plant(B, p.x, p.z, fy, big, salt + (s || 0)); return true; };
    // what warms a room, under its window (or wherever there is wall): the flat's old iron, a pressed panel, a grille in the skirting
    const warm = function (r, w0) {
      const L = w0 ? [w0] : ["lo", "hi", "back", "front"].filter(function (w) { return r.ext[w]; }), iron = CL === 0 || pick([0, 1, 1], 23) === 0 && CL === 1;
      for (const w of L) {
        const q = winsOn(r, w).filter(function (v) { return v.y0 - y0 > 0.75; })[0]; if (!q || CL === 2) continue; const len = clamp(q.a1 - q.a0 - 0.52, 0.5, 1.1), P = put(r, w, (q.a0 + q.a1) / 2, len + 0.1, 0.18, 0.2); if (!P) continue;
        FP.radiator(wp(r, w), P.a, len, iron ? 0.56 : 0.5, iron ? "columns" : "panel", iron ? pick([0xe3ddcf, 0xb9bcb8], 24) : 0xf4f3ee); return true;
      }
      for (const w of ["lo", "hi", "back", "front"]) { const W = wallOf(r, w), a = W.lo + (W.hi - W.lo) * 0.8; if (!clearOf(r, w, a, 0.4)) continue; FP.vent(wp(r, w), a, CL === 2 ? 0.32 : 0.24, 0.36, 0.17, CL === 2 ? 0xb8924a : TRIM); return true; }
      return false;
    };
    // ---- 1. FLOORS, CEILING ------------------------------------------------------
    const WET = { bath: 1, wc: 1, ensuite: 1 };
    const OAK = pick([[["vinyl", 0xc9b28a], ["vinyl", 0xb7b29c], ["vinyl", 0xbf9f7c], ["wood", 0x9c9288]], [["wood", 0xd4defc], ["wood", 0xe6e0e4], ["wood", 0xa9a4b4], ["wood", 0xc4bccb]], [["parquet", 0xf4eee6], ["parquet", 0xc9b2a0], ["wood", 0x9a8478]]][CL], 30);
    const CARPET = pick([[["rug", 0xa39880], ["rug", 0x8b9386], ["rug", 0xa08a7a]], [["rug", 0xd9d0c0], ["rug", 0xb9c0bd], OAK, OAK], [["rug", 0xe6ddcb], ["rug", 0xbdb6ab], OAK]][CL], 31);
    const TILE = pick([[["vinyl", 0xc6cfc4], ["checker", 0xe2ddd0], ["vinyl", 0xd6c6a8]], [["tile", 0xffffff], ["checker", 0xf4f1ea], ["tile", 0xd9cbb8], ["tile", 0xc4ccca]], [["marble", 0xffffff], ["lozenge", 0xffffff], ["marble", 0xe9e0d2]]][CL], 32);
    const KIT = pick([[["vinyl", 0xc9c2ac], ["checker", 0xdcd6c6], ["vinyl", 0xb4bcae]], [["tile", 0xd8c0a2], ["tile", 0xe6e1d6], OAK, ["checker", 0xeeeae0]], [["marble", 0xf2efe9], ["tile", 0xd3bfa6], OAK]][CL], 33);
    const floorOf = function (r) {
      if (r.floor) return r.floor;                         // (a room of a house drawn by hand says its own)
      if (WET[r.type]) return TILE;
      if (r.type === "kitchen" || r.type === "mess") return KIT;
      if (r.type === "bed" || r.type === "dress" || r.type === "guest" || r.type === "cubicle" || r.type === "bunks") return CARPET;
      if (r.type === "store") return CL ? OAK : ["concrete", 0xd8d4cc];
      if (r.type === "corridor" && plan.use === "inn") return ["rug", 0x7a5a5c];
      if (r.type === "corridor" && plan.use === "flats" && k === 0) return ["terrazzo", 0xf6f3ec];
      if (r.type === "foyer" && !MAN) return CL ? TILE : OAK;
      return MAN && MAN.boards && /^(hall|landing|foyer)$/.test(r.type) ? MAN.boards : OAK;
    };
    // where a hall's middle is: its light, the wheel in its floor, its table or its rug. walk: the floor beside the stair [t0, t1]; ahead: the way out at the back, straight on from the front door
    const middle = function (r) {
      if (r._mid) return r._mid; const S = plan.stair, st = S && S.lane[0] < r.t1 - 0.05 && S.lane[1] > r.t0 + 0.05, W = !st ? [r.t0, r.t1] : S.open > 0 ? [S.lane[1], r.t1] : [r.t0, S.lane[0]];
      const entry = k === 0 && r.ext.front && r.t0 < 0.8 && r.t1 > -0.8, on = entry && r.doors.filter(function (q) { return q.wall === "back" && Math.abs(q.a) < 1 && q.a > W[0] && q.a < W[1]; }).sort(function (a, c) { return Math.abs(a.a) - Math.abs(c.a); })[0];
      const wc = (W[0] + W[1]) / 2, t = on && Math.min(on.a - W[0], W[1] - on.a) > 1.45 ? on.a : wc;
      return (r._mid = { d: (r.d0 + r.d1) / 2, t: t, wc: wc, walk: W, stair: st, entry: entry, ahead: on || null });
    };
    /* THE FLOOR OF THE ENTRANCE HALL, as the house's manner has it laid: marble inside a border with a wheel of cut stone in the
       middle, squares set on the diagonal, clay, flags, or dark boards behind a square of slate at the door */
    const hallFloor = function (r) {
      const R = loc(r), Q = middle(r), c = F.P(Q.d, Q.t), m = (MAN.stone || []).map(asSeen), room = Math.min(Q.t - Q.walk[0], Q.walk[1] - Q.t, (r.d1 - r.d0) / 2 - 1.2);
      if (MAN.floor === "inlaid") return FP.laid(B, R, fy, ["cabochon", 0xe9dcc4], [[0.24, "stone", m[0]], [0.13, "stone", m[1]], [0.05, "stone", m[0]], [0.04, "stone", m[2]]], { inlay: { x: c.x, z: c.z, half: Math.min(1.55, room - 0.5), cols: { light: m[2], dark: shade(m[2], 0.72), ground: m[0], ring: m[1], line: m[2], corner: shade(m[0], 0.93) } } });
      if (MAN.floor === "lozenge") return FP.laid(B, R, fy, ["lozenge", MAN.tint], [[0.14, "stone", m[0]], [0.1, "stone", m[1]], [0.06, "stone", m[0]]]);
      if (MAN.floor === "clay") return FP.laid(B, R, fy, ["quarry", 0xc6ccb4], [[0.16, "stone", m[0]], [0.05, "stone", m[1]]], { inlay: { x: c.x, z: c.z, half: Math.min(0.95, room - 0.5), cols: { light: m[2], dark: m[1], ground: m[0], ring: m[1], line: m[0], corner: shade(m[2], 0.86) } } });
      if (MAN.floor === "flags") return FP.laid(B, R, fy, null, null, { flags: m });
      if (MAN.floor === "slabs") return FP.laid(B, R, fy, ["marble", asSeen(pick(MAN.stones, 48))], null);
      const long = r.d1 - r.d0 > r.t1 - r.t0, turn = F.alongX !== long, b = MAN.boards;
      if (MAN.floor === "boards" || !Q.entry) return FP.laid(B, R, fy, b, MAN.edge ? [[0.22, b[0], b[1]], [0.07, "wood", MAN.edge]] : null, { turn: turn });
      const g0 = Math.max(r.t0, -1.5), g1 = Math.min(Q.walk[1], 1.5), G = F.R(r.d0, r.d0 + 1.5, g0, g1); FP.slab(B, R, fy, b[0], b[1], { turn: turn, holes: B.holes(null).concat([G]) }); FP.laid(B, G, fy, null, null, { flags: m });
      hb(r.d0 + 1.5, fy + 0.006, (g0 + g1) / 2, 0.13, 0.024, g1 - g0 + 0.13, MAN.trim, { mat: "paint" }); for (const e of [g0, g1]) hb(r.d0 + 0.75, fy + 0.006, e, 1.5, 0.024, 0.1, MAN.trim, { mat: "paint" });
    };
    /* (laid room by room, floor and ceiling: a room's light falls on its own surfaces only. The
       ceiling runs on into the walls' thickness, over the doors' heads.) */
    const parts = function (r) { const L = [r]; if (r.alc) L.push(r.alc); if (r.cor) { if (r.cor.t0 < r.t0) L.push({ d0: r.cor.d0, d1: r.cor.d1, t0: r.cor.t0, t1: r.t0 }); if (r.cor.t1 > r.t1) L.push({ d0: r.cor.d0, d1: r.cor.d1, t0: r.t1, t1: r.cor.t1 }); } return L; };
    for (const r of fl.rooms) {
      const f = floorOf(r), long = r.d1 - r.d0 > r.t1 - r.t0, turn = (f[0] === "wood") && F.alongX !== long, P = parts(r).map(loc), OS = r.openSide && r.type === "foyer" ? r.openSide : null;
      P.forEach(function (R, i) {
        if (!(R.x1 - R.x0 > 0.02 && R.z1 - R.z0 > 0.02)) return;
        if (MAN && k === 0 && P.length === 1 && (r.type === "hall" || r.type === "foyer") && !r.floor) hallFloor(r); else FP.slab(B, R, fy, f[0], f[1], { turn: turn });
        FP.slab(B, { x0: R.x0 - PW / 2, x1: R.x1 + PW / 2, z0: R.z0 - PW / 2, z1: R.z1 + PW / 2 }, ceil - 0.01, "plaster", r.ceilTint || (CL ? 0xf7f4ec : 0xeae4d4), { down: true });
        // where light lies in it: open where the room's own parts meet
        const g = { x0: [], x1: [], z0: [], z1: [] };
        P.forEach(function (Q, j) {
          if (i === j) return; const zo = [Math.max(R.z0, Q.z0), Math.min(R.z1, Q.z1)], xo = [Math.max(R.x0, Q.x0), Math.min(R.x1, Q.x1)];
          if (zo[1] - zo[0] > 0.1) { if (Q.x0 < R.x0 && Q.x1 > R.x0 - 0.2) g.x0.push(zo); if (Q.x1 > R.x1 && Q.x0 < R.x1 + 0.2) g.x1.push(zo); }
          if (xo[1] - xo[0] > 0.1) { if (Q.z0 < R.z0 && Q.z1 > R.z0 - 0.2) g.z0.push(xo); if (Q.z1 > R.z1 && Q.z0 < R.z1 + 0.2) g.z1.push(xo); }
        });
        if (OS) { const W = wallOf(r, OS), n = dirL(-W.dd, -W.dt); g[n.x > 0.5 ? "x1" : n.x < -0.5 ? "x0" : n.z > 0.5 ? "z1" : "z0"].push([-99, 99]); }
        B.rooms.push({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, y0: fy, y1: ceil, gaps: g });
      });
    }

    // ---- 2. THE PARTITIONS: a finish on both faces, linings and casings in each doorway ----
    const roomAt = function (d, t) {
      const inR = function (q) { return q && d > q.d0 && d < q.d1 && t > q.t0 && t < q.t1; };
      for (const r of fl.rooms) if (inR(r) || inR(r.alc) || inR(r.cor)) return r;
      return null;
    };
    const paintOf = function (r) {
      if (!r) return look.paint;
      if (r._paint != null) return r._paint;
      if (r.paint != null) return (r._paint = r.paint);
      const own = H(plan.ox + r.t0 * 3, plan.oz + r.d0 * 5 + k, 0x9A1);
      return (r._paint = /^(bed|guest|dress|cubicle|bunks)$/.test(r.type) ? BEDS[CL][Math.floor(own * BEDS[CL].length)] : r.type === "study" ? look.study : r.type === "dining" ? look.dine : r.type === "kitchen" ? pick([[0xe0d6b8, 0xcfd6c6, 0xd9c8a8], [0xefe9da, 0xdfe3d6, 0xe9d9bf, 0xd6dfe2], [0xf0eadd, 0xdcd9cc]][CL], 34) : WET[r.type] ? pick([[0xc4d3cb, 0xd9cdb4, 0xd9c0b8], [0xc7d6d8, 0xe6dfd0, 0xb9c9bd, 0x8fa7ad], [0x5b7078, 0xe9e2d2, 0x9fb0a6]][CL], 35) : r.type === "store" ? 0xe3ded2 : look.paint);
    };
    // what a wall is finished in up to a height, and above it: { mat, tint, h (0: none), cap, up, upTint, panel }
    const WETTILE = pick([[0xf0eee4, 0xc9dccf, 0xe2c9c2], [0xffffff, 0xf4efe4, 0xcfdedd, 0xa9bfc0], [0xffffff, 0xf0e9dc]][CL], 36);
    const finish = function (r) {
      if (r._fin) return r._fin; const p = paintOf(r), up = { mat: "plaster", tint: p, h: 0 };
      if (WET[r.type]) return (r._fin = CL === 2 ? { mat: "marble", tint: WETTILE, h: 1.15, cap: "rail", capCol: 0xf4f1ea, capMat: "marble", up: "plaster", upTint: p, tile: true } : { mat: "subway", tint: WETTILE, h: 1.2, cap: "bead", capCol: WETTILE, up: "plaster", upTint: p, tile: true });
      if (r.dado === false || MAN && MAN.dado === "none") return (r._fin = up);
      if (MAN && MAN.dado === "wood" && /^(hall|foyer|landing)$/.test(r.type)) return (r._fin = { mat: "veneer", tint: null, h: 0.92, cap: "rail", panel: true, wood: true, up: "plaster", upTint: p });
      if (CL === 2 && /^(dining|study|hall|foyer|landing|living|library|greathall)$/.test(r.type) && (r.type !== "living" || pick([0, 1], 37))) return (r._fin = { mat: "paint", tint: r.type === "study" ? null : TRIM, h: r.type === "dining" ? 1.05 : 0.92, cap: "rail", panel: true, wood: r.type === "study", up: r.type === "dining" || r.type === "bed" ? "fabric" : "plaster", upTint: p });
      if (CL === 1 && (r.type === "dining" || r.type === "foyer") && pick([0, 1, 1], 38)) return (r._fin = { mat: "paint", tint: TRIM, h: 0.95, cap: "rail", panel: "board", up: "plaster", upTint: p });
      if (CL === 2 && r.type === "bed" && r.master) return (r._fin = { h: 0, mat: "fabric", tint: p });
      return (r._fin = up);
    };
    /* one stretch of a room's wall, a..c along `axis` at the face `f0`, with its holes [{ a0, a1, y0, y1 }]:
       a dado and what is over it, a skirting, a cornice. gaps: where the skirting stops */
    const dressWall = function (r, axis, f0, a, c, side, holes) {
      const N = finish(r), wood = N.wood ? shade(look.wood, 1.25) : N.tint, dm = N.wood ? "veneer" : N.mat, h = N.h ? fy + N.h : 0, foot = holes.filter(function (q) { return q.y0 < fy + 0.1; }).map(function (q) { return [q.a0 - q.pad, q.a1 + q.pad]; });
      if (h) { FP.wall(B, axis, f0, a, c, side, fy, h, dm, wood, holes); FP.wall(B, axis, f0, a, c, side, h, ceil - 0.01, N.up, N.upTint, holes); }
      else FP.wall(B, axis, f0, a, c, side, fy, ceil - 0.01, N.mat, N.tint, holes);
      const tc = N.wood ? wood : TRIM, tm = N.wood ? "veneer" : "paint";
      if (h) FP.run(B, N.cap, axis, f0, a, c, side, h - 0.02, N.capCol != null ? N.capCol : tc, N.capMat || tm, holes.filter(function (q) { return q.y0 < h + 0.04 && q.y1 > h; }).map(function (q) { return [q.a0 - q.pad, q.a1 + q.pad]; }));
      if (N.panel) {                                     // sunk panels between the skirting and the rail (or boards on edge)
        let S = [[a + 0.05, c - 0.05]]; for (const q of holes) if (q.y0 < h) { const M = []; for (const s of S) { if (q.a1 + q.pad < s[0] || q.a0 - q.pad > s[1]) { M.push(s); continue; } if (q.a0 - q.pad - 0.03 > s[0]) M.push([s[0], q.a0 - q.pad - 0.03]); if (q.a1 + q.pad + 0.03 < s[1]) M.push([q.a1 + q.pad + 0.03, s[1]]); } S = M; }
        const y = side, pf = axis === "x" ? FP.pen(B, 0, f0, y > 0 ? 0 : Math.PI, { m: y > 0 ? 1 : -1 }) : FP.pen(B, f0, 0, y > 0 ? Math.PI / 2 : -Math.PI / 2, { m: y > 0 ? -1 : 1 });
        for (const s of S) { const L = s[1] - s[0]; if (L < 0.22) continue; const n = Math.max(1, Math.round(L / (N.panel === "board" ? 0.42 : 0.72))), w = L / n, y0p = 0.2, hp = N.h - 0.05 - y0p; for (let i = 0; i < n; i++) pf.form(FK.panel(w - (N.panel === "board" ? 0.006 : 0.05), hp, 0.014, { rail: N.panel === "board" ? 0.045 : 0.04, deep: 0.01, bev: N.panel === "board" ? 0.004 : 0.016, raise: N.panel !== "board" && CL === 2 && !CBZ.forms.low }), s[0] + w * (i + 0.5), y0p + hp / 2, 0.0125, tc, { mat: tm }); }
      }
      if (!N.tile) FP.run(B, T.skirt, axis, f0, a, c, side, fy, tc, tm, foot);
      if (CROWN && !(CBZ.deviceClass === "phone" && CL < 2)) FP.run(B, CROWN, axis, f0, a, c, side, ceil - 0.01, 0xf6f2e8, "paint", holes.filter(function (q) { return q.y1 > ceil - 0.15; }).map(function (q) { return [q.a0, q.a1]; }));
    };
    const CW = [0.06, 0.075, 0.1][CL];                     // a casing's width
    const cuts = [];
    for (const r of fl.rooms) for (const q of [r, r.alc, r.cor]) if (q) { const R = loc(q); cuts.push(R); }
    for (const L of fl.local || []) {
      const runX = L.axis === "x";
      const pts = [L.from, L.to];
      for (const R of cuts) for (const v of (runX ? [R.x0, R.x1] : [R.z0, R.z1])) if (v > L.from + 0.06 && v < L.to - 0.06) pts.push(v);
      pts.sort(function (a, c) { return a - c; });
      for (const side of [1, -1]) {
        const f0 = L.at + side * PW / 2, pf = runX ? FP.pen(B, 0, f0, side > 0 ? 0 : Math.PI, { m: side }) : FP.pen(B, f0, 0, side * Math.PI / 2, { m: -side });
        const run = [];                                  // [room, from, to]: one piece for as long as it is the same room's
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i], c = pts[i + 1], m = (a + c) / 2, px = runX ? m : f0 + side * 0.2, pz = runX ? f0 + side * 0.2 : m;
          const r = roomAt(F.dOf(px, pz), F.tOf(px, pz)), q = run[run.length - 1];
          if (q && q[0] === r) q[2] = c; else run.push([r, a, c]);
        }
        for (const q of run) {
          // (to the edge of the next wall's plaster at a corner that stands out into the room; inside the wall at any other end)
          const r = q[0], a = q[1] === L.from ? q[1] - 0.012 : q[1], c = q[2] === L.to ? q[2] + 0.012 : q[2]; if (!r || c - a < 0.06) continue;
          dressWall(r, L.axis, f0, a, c, side, L.gaps.filter(function (g) { return g.c + g.w / 2 > a && g.c - g.w / 2 < c; }).map(function (g) { return { a0: g.c - g.w / 2, a1: g.c + g.w / 2, y0: fy - 1, y1: y0 + g.h, pad: CW }; }));
        }
        for (const g of L.gaps) if (roomAt(F.dOf(runX ? g.c : f0 + side * 0.2, runX ? f0 + side * 0.2 : g.c), F.tOf(runX ? g.c : f0 + side * 0.2, runX ? f0 + side * 0.2 : g.c))) FP.casing(pf, g.c - g.w / 2, g.c + g.w / 2, 0, Math.min(y0 + g.h, ceil - CW - 0.02) - fy, TRIM, CL === 2 && y0 + g.h < ceil - 0.36 ? 2 : CL ? 1 : 0);
      }
      // an end that stands in a room, no other wall across it: plastered as that room is
      for (const e of [-1, 1]) {
        const v = e < 0 ? L.from : L.to, px = runX ? v + e * 0.1 : L.at, pz = runX ? L.at : v + e * 0.1, r = roomAt(F.dOf(px, pz), F.tOf(px, pz));
        if (r && !fl.local.some(function (M) { return M.axis !== L.axis && L.at > M.from - 0.02 && L.at < M.to + 0.02 && Math.abs(v - M.at) < PW / 2 + 0.03; })) dressWall(r, runX ? "z" : "x", v, L.at - PW / 2 - 0.012, L.at + PW / 2 + 0.012, e, []);
      }
      const jp = runX ? FP.pen(B, 0, L.at, 0) : FP.pen(B, L.at, 0, Math.PI / 2, { m: -1 });
      for (const g of L.gaps) {
        const g0 = g.c - g.w / 2, g1 = g.c + g.w / 2, ch = y0 + g.h - fy, TK = PW + 0.024;
        jp(g.c, 0.004, 0, g.w, 0.012, PW + 0.03, shade(look.wood, 1.1), { mat: "grain", faces: 4 });      // the threshold: a board between two floors
        jp(g0 + 0.004, ch / 2, 0, 0.012, ch, TK, TRIM, { mat: "paint", faces: 49 }); jp(g1 - 0.004, ch / 2, 0, 0.012, ch, TK, TRIM, { mat: "paint", faces: 50 }); jp(g.c, ch - 0.004, 0, g.w, 0.012, TK, TRIM, { mat: "paint", faces: 56 });
      }
    }

    // ---- 3. THE OUTSIDE WALLS: finished round the windows, each window lined and cased ----
    const doorTop = 2.27 + (/townhouse|lobby|office/.test(String(B.b.doorKind || "")) ? 0.5 : 0);
    const extWall = function (r, w, lo, hi) {
      const Q = face(r, w), pf = wp(r, w), all = plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > lo && q.a0 < hi; });
      const holes = all.map(function (q) { return { a0: q.a0, a1: q.a1, y0: q.y0, y1: q.y1, out: q.out }; });
      if (w === "front" && k === 0 && lo < 0.8 && hi > -0.8) holes.push({ a0: -0.82, a1: 0.82, y0: -1, y1: doorTop, out: true });
      const a = Q.to(lo), c = Q.to(hi);
      dressWall(r, Q.axis, Q.at, Math.min(a, c), Math.max(a, c), Q.side, holes.map(function (q) { const u = Q.to(q.a0), v = Q.to(q.a1); return { a0: Math.min(u, v), a1: Math.max(u, v), y0: q.y0, y1: q.y1, pad: CW }; }));
      // windows close together share one casing
      const G2 = []; for (const q of holes.filter(function (h) { return !h.out; }).sort(function (u, v) { return u.a0 - v.a0; })) { const a0 = Math.max(lo, q.a0), a1 = Math.min(hi, q.a1); if (a1 - a0 < 0.2) continue; const g = G2[G2.length - 1]; if (g && a0 - g.a1 < 2 * CW + 0.1 && Math.abs(g.y0 - q.y0) < 0.02 && Math.abs(g.y1 - q.y1) < 0.02) { g.items.push([a0, a1]); g.a1 = a1; } else G2.push({ a0: a0, a1: a1, y0: q.y0, y1: q.y1, items: [[a0, a1]] }); }
      for (const g of G2) FP.windowTrim(pf, g, 0.26, fy, ceil, TRIM, CL === 2 && g.y1 < ceil - 0.36 ? 2 : CL ? 1 : 0, { tile: WET[r.type] });
      for (const q of holes) if (q.out) for (const e of [0, 1, 2]) { const h = Math.min(q.y1, ceil) - fy, dp = 0.2, a = Math.max(lo, q.a0), b = Math.min(hi, q.a1); if (e === 2) pf((a + b) / 2, h - 0.005, 0.012 - dp / 2, b - a, 0.012, dp, TRIM, { mat: "paint", faces: 24, free: true }); else pf(e ? b - 0.005 : a + 0.005, h / 2, 0.012 - dp / 2, 0.012, h, dp, TRIM, { mat: "paint", faces: e ? 18 : 17, free: true }); }
      // (a street or a back door's leaves are 0.16 narrower than its hole and end at 2.23: a frame fills what is between, against the leaves' inner face)
      if (k === 0) for (const q of holes) if (q.out && q.a1 - q.a0 > 1.3) { const h = 2.24 - fy, hh = q.y1 - 2.24, mq = (q.a0 + q.a1) / 2, wq = (q.a1 - q.a0) / 2 - 0.738, FQ = { mat: "paint", free: true }; for (const e of [-1, 1]) pf(mq + e * (0.733 + wq / 2), h / 2, -0.166, wq, h, 0.05, TRIM, FQ); if (hh > 0.01 && hh < 0.2) pf(mq, h + hh / 2, -0.166, q.a1 - q.a0 - 0.012, hh, 0.05, TRIM, FQ); }
      for (const q of holes) if (q.out) FP.casing(pf, Math.max(lo + CW, q.a0), Math.min(hi - CW, q.a1), 0, Math.min(q.y1, ceil - CW - 0.02) - fy, TRIM, CL ? 1 : 0);
    };
    /* WHAT HANGS AT THE WINDOWS, last, so that a curtain comes to the floor where nothing stands
       under the window and to the sill where something does */
    const dress = function (r, w, lo, hi, kind, s) {
      const ws = plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > lo && q.a0 < hi && !q.out && q.y0 > 0.3; }).sort(function (a, c) { return a.a0 - c.a0; });
      const groups = [];
      for (const q of ws) {
        const g = groups[groups.length - 1];
        if (g && q.a0 - g.a1 < 0.4) { g.a1 = Math.max(g.a1, q.a1); g.y1 = Math.max(g.y1, q.y1); g.y0 = Math.min(g.y0, q.y0); g.items.push(q); }
        else groups.push({ a0: q.a0, a1: q.a1, y0: q.y0, y1: q.y1, items: [q] });
      }
      const pf = wp(r, w);
      groups.forEach(function (g, i) {
        const a0 = Math.max(lo + 0.03, g.a0), a1 = Math.min(hi - 0.03, g.a1), v = salt + i * 3 + Math.round(lo * 5);
        if (a1 - a0 < 0.3) return;
        const strip = r._keep && r._keep.some(function (q) { if (q.door || q.way || q.spot) return false; const W = wallOf(r, w), off = W.d != null ? (W.dd > 0 ? q.d0 - W.d : W.d - q.d1) : (W.dt > 0 ? q.t0 - W.t : W.t - q.t1), u0 = W.d != null ? q.t0 : q.d0, u1 = W.d != null ? q.t1 : q.d1; return off < 0.2 && (u1 > a0 - 0.35 && u0 < a0 + 0.2 || u1 > a1 - 0.2 && u0 < a1 + 0.35); });
        if (/roller|slats|roman/.test(kind)) { for (const q of g.items) { const b0 = Math.max(lo + 0.03, q.a0), b1 = Math.min(hi - 0.03, q.a1); if (b1 - b0 > 0.25) FP.blind(pf, b0, b1, q.y0 - fy, q.y1 - fy, kind === "roman" ? 0.3 : 0.28 + 0.25 * H(v, q.a0, 0x3B1), kind === "slats" ? pick([0xe9e4d6, 0xb58a58, 0xf2f0ea], 41) : kind === "roman" ? look.curtain : FP.mixHex(look.curtain, 0xf4efe2, 0.55), kind); } return; }
        const top = Math.min(ceil - (CROWN ? 0.2 : 0.09), g.y1 + 0.17) - fy, foot = strip ? Math.max(0.03, g.y0 - fy - 0.16) : 0.025;
        FP.curtains(pf, a0, a1, top, foot, s || look.curtain, { kind: kind, seed: v % 9, tie: kind === "drape" && !strip, trim: TRIM, rod: kind === "drape" ? 0xb8924a : METAL === 0xb7bdc2 ? 0x3a3532 : METAL, room: [lo, hi] });
      });
    };
    for (const r of fl.rooms) {
      for (const w of ["front", "back", "lo", "hi"]) {
        if (!r.ext[w]) continue;
        const W = wallOf(r, w);
        let lo = W.lo, hi = W.hi;
        // a closet nook that reaches the same outside wall is the same wall
        if (r.alc && (w === "lo" || w === "hi") && ((w === "lo" && r.alc.t0 <= r.t0 + 0.01) || (w === "hi" && r.alc.t1 >= r.t1 - 0.01))) lo = Math.min(lo, r.alc.d0);
        extWall(r, w, lo, hi);
      }
      // the passage's ends, where it runs out to an outside wall
      if (r.cor) {
        const c = (r._cor = { d0: r.cor.d0, d1: r.cor.d1, t0: r.cor.t0, t1: r.cor.t1, type: r.type, _paint: paintOf(r), ext: {}, doors: [], _keep: [] });
        if (c.t0 <= F.tLo + 0.01) extWall(c, "lo", c.d0, c.d1);
        if (c.t1 >= F.tHi - 0.01) extWall(c, "hi", c.d0, c.d1);
      }
    }
    const curtainsIn = function (r) {
      const kind = r.type === "bath" || r.type === "wc" || r.type === "ensuite" ? (CL === 1 && pick([0, 1], 42) ? "slats" : "roller") : r.type === "kitchen" ? pick(["roman", "slats", "roller"], 43) : r.type === "store" ? "roller" : r.type === "study" && CL < 2 ? "slats" : /^(cubicle|bunks|office)$/.test(r.type) ? "roller" : CL === 0 && r.type === "bed" && pick([0, 1], 44) ? "roller" : T.curtain;
      if (r.curtain !== false) for (const w of ["front", "back", "lo", "hi"]) {
        if (!r.ext[w] || r.type === "hall" && w === "front") continue; const W = wallOf(r, w); let lo = W.lo, hi = W.hi;
        if (r.alc && (w === "lo" || w === "hi") && ((w === "lo" && r.alc.t0 <= r.t0 + 0.01) || (w === "hi" && r.alc.t1 >= r.t1 - 0.01))) lo = Math.min(lo, r.alc.d0);
        dress(r, w, lo, hi, r.curtainKind || kind, r.type === "bed" ? pick(DUVETS[CL], 45 + Math.round(r.d0 + r.t0)) : null);
      }
      if (r._cor) for (const w of ["lo", "hi"]) if (w === "lo" ? r.cor.t0 <= F.tLo + 0.01 : r.cor.t1 >= F.tHi - 0.01) dress(r._cor, w, r.cor.d0, r.cor.d1, CL === 2 ? "curtain" : "roller");
    };

    // ---- 4. THE ROOMS ---------------------------------------------------------------
    const tone = TC, TH = FP.things;
    const outerOf = function (r) { return (r.t0 + r.t1) / 2 > (F.tLo + F.tHi) / 2 ? "hi" : "lo"; };
    const innerOf = function (r) { return OPP[outerOf(r)]; };
    const coin = function (r, s, p) { return H(salt + r.d0 * 3.1 + s, r.t0 * 5.3 - s, 0xC01) < p; };

    // THE STAIR IN A ROOM: nothing stands on its lane or against the wall under it, nor on the floor at its foot and its head
    const stairKeep = function (r) {
      r._art = null;      // (a floor is built again when one comes back: its pictures are chosen afresh)
      const S = plan.stair; if (!S || S.lane[0] > r.t1 - 0.05 || S.lane[1] < r.t0 + 0.05 || S.dS > r.d1 - 0.05 || S.dT < r.d0 + 0.05) return;
      r._keep.push({ d0: S.dS - 0.05, d1: S.dT + 0.05, t0: S.lane[0], t1: S.lane[1] });
      if (k + 1 < plan.st) r._keep.push({ d0: Math.max(r.d0, S.dS - 0.95), d1: S.dS - 0.05, t0: S.lane[0], t1: S.lane[1], way: true }); if (k) r._keep.push({ d0: S.dT + 0.05, d1: Math.min(r.d1, S.dT + 0.95), t0: S.lane[0], t1: S.lane[1], way: true });
    };
    // how far (d, t) is off the lines one walks from the front door: to every other door and to the foot of the stair
    const offLines = function (r, d, t) {
      const Q = middle(r), S = plan.stair; let best = 9; if (!Q.entry) return best;
      const to = r.doors.filter(function (q) { return q.wall !== "front" && !(Q.stair && (q.a > S.lane[0] && q.a < S.lane[1] && q.wall === "back")); }).map(function (q) { return at(r, q.wall, q.a, 0); }); if (Q.stair) to.push({ d: S.dS - 0.4, t: (S.lane[0] + S.lane[1]) / 2 });
      for (const e of to) { const u = e.d - r.d0, v = e.t, w = clamp(((d - r.d0) * u + t * v) / (u * u + v * v || 1), 0, 1); best = Math.min(best, Math.hypot(d - r.d0 - u * w, t - v * w)); } return best;
    };
    /* THE HALL OF A RICH HOUSE, on every storey: the light and what lies under it in the middle, then along the walls the
       console under its glass between two chairs, a chest under a picture, the clock, the coats by the door, something green */
    const grandHall = function (r) {
      const Q = middle(r), W = Q.walk, len = r.d1 - r.d0, wide = W[1] - W[0], top = ceil - fy, G0 = k === 0, far = Q.stair ? (plan.stair.open > 0 ? "hi" : "lo") : r.doors.filter(function (q) { return q.wall === "lo"; }).length > r.doors.filter(function (q) { return q.wall === "hi"; }).length ? "hi" : "lo";
      const L = { r: clamp(Math.max(len, wide) * 0.62, 4.6, 8), i: 0.72 }, lit = G0 ? MAN.light : MAN.light === "hoops" || MAN.light === "paper" ? MAN.light : "lantern", room = Math.min(wide, len);
      if (top < 2.7 && lit !== "paper") lightAt(r, Q.d, Q.t, { kind: "dome", r: L.r }); else lightAt(r, Q.d, Q.t, Object.assign(L, { kind: lit === "corona" ? "chandelier" : lit, grand: lit === "chandelier", wide: lit === "corona" ? clamp(room * 0.2, 0.9, 1.4) : lit === "paper" ? 0.66 : clamp(room * 0.19, 0.95, 1.35), n: FK.low ? 6 : 8, size: 1.7, drop: 0.9 }));
      if (G0 && MAN.beams) { const n = Math.max(2, Math.round(len / 1.7)), tw = [Math.max(r.t0, W[0]), W[1]]; for (let i = 0; i < n; i++) { const d = r.d0 + len * (i + 0.5) / n; if (Math.abs(d - Q.d) > 0.16) hb(d, ceil - 0.08, (tw[0] + tw[1]) / 2, 0.18, 0.16, tw[1] - tw[0], shade(look.wood, 0.95), { mat: "grain", faces: 59, free: true }); }
        if (Q.stair) hb(Q.d, ceil - 0.095, plan.stair.open > 0 ? W[0] + 0.1 : W[1] - 0.1, len, 0.19, 0.2, shade(look.wood, 0.9), { mat: "grain", faces: 59, free: true }); }
      if (Q.entry) mat(r.d0 + 0.45, 0, 0.6, Math.min(1.3, wide - 0.3), 0x5d4a36);
      // the middle: a table with flowers where it stands clear of every line walked, else a rug; and a runner to the way out ahead
      const inlay = G0 && (MAN.floor === "inlaid" || MAN.floor === "clay"), h = inlay ? Math.min(MAN.floor === "clay" ? 0.95 : 1.55, Math.min(Q.t - W[0], W[1] - Q.t, len / 2 - 1.2) - 0.5) : 0, cloth = MAN.runner || "persian", sorts = MAN.bare ? "bordered" : cloth, dye = MAN.bare ? pick([0x3a4650, 0x6d5a48, 0x4c5a50], 49) : look.rug;
      let table = null; if (G0 && wide > 5 && len > 5.5) for (const q of [[0, 0], [0.5, 0], [-0.5, 0], [1, 0], [-1, 0], [0, -0.5], [0, 0.5]]) { const d = Q.d + q[0], t = Q.t + q[1]; if (inlay && (q[0] || q[1]) || offLines(r, d, t) < 1.05 || !island(r, d, t, 1.2, 1.2)) continue; table = { d: d, t: t }; FP.hallTable(fp(d, t, 1, 0), 1.2, look.wood, salt, { stone: MAN.top, h: FK.low ? 0.38 : 0.42, vase: MAN.light === "hoops" ? 0x2b2d30 : undefined }); break; }
      if (table && !inlay) { const q = clamp(wide - 5.2, 2.6, 3.4); rug(table.d, table.t, q, q, dye, sorts); }
      if (Q.ahead) { const a = Q.ahead.a, w = clamp(Math.min(a - W[0], W[1] - a) * 2 - 1.7, 0.9, 1.4), P = inlay && Math.abs(a - Q.t) < h ? [[r.d0 + 1.05, Q.d - h - 0.12], [Q.d + h + 0.12, r.d1 - 0.75]] : [[r.d0 + 1.05, r.d1 - 0.75]]; if (MAN.floor !== "genkan") { if (!table || Math.abs(table.t - a) > 1.4 + w / 2) for (const q of P) if (q[1] - q[0] > 1.5) rug((q[0] + q[1]) / 2, a, q[1] - q[0], w, dye, sorts); } else rug((r.d0 + 1.9 + r.d1 - 0.75) / 2, a, r.d1 - r.d0 - 2.65, 0.95, dye, sorts); }
      else if (!table && !inlay && wide > 1.9) rug(Q.d, Q.wc, clamp(len - 3.4, 1.8, 4.4), clamp(wide - 2.2, 0.9, 3), dye, sorts);
      // the longest stretch of a wall that is free to the floor
      const free1 = function (ws, least) { let b = null; for (const w of ws) for (const q of stretches(r, w, 0.12, 0.12)) { const lo = Math.max(q[0], w === "front" || w === "back" ? W[0] : r.d0), hi = Math.min(q[1], w === "front" || w === "back" ? W[1] : r.d1); if (hi - lo > least && (!b || hi - lo > b.n)) b = { w: w, a: (lo + hi) / 2, n: hi - lo }; } return b; };
      const side = [far, "back", "front", OPP[far]], deep = wide > 3.4 ? 0.42 : wide > 2.4 ? 0.34 : 0.28, frame = MAN.bare ? "black" : "gilt";
      // the console
      const g = free1([far], 1.35) || free1(side, 1.35), cl = g ? clamp(g.n * 0.42, 1.15, 1.8) : 0, C = g && put(r, g.w, g.a, cl, deep, 0.5, { noWin: true });
      if (C) {
        kit("credenza", C, { len: cl, h: 0.82, deep: deep, n: cl > 1.4 ? 3 : 2, style: MAN.bare ? "legs" : "console", tone: TC }); const f = pp(C, fy + 0.82), mh = Math.min(1.3, top - 1.5); mirror(r, C.wall, C.a, fy + 1.0 + mh / 2, MAN.bare ? mh * 0.8 : clamp(cl * 0.6, 0.7, 1), mh, { frame: frame });
        for (const e of cl > 1.3 ? [-1, 1] : [-1]) { const q = f.P(e * (cl / 2 - 0.17), 0.01); FP.tableLamp(B, q.x, q.z, fy + 0.82, { rect: loc(r), r: 2.8, i: 0.42, shade: look.shade, h: 0.52, base: C.wall === "lo" ? 0x3f6076 : 0xb8924a }); }
        if (table || MAN.bare) { TH.bowl(f, 0, 0, 0.02, salt, { d: 0.26, empty: true }); } else TH.flowers(f, 0, 0, 0.01, salt + 5, { h: 0.27, n: FK.low ? 5 : 10 });
        f.put({ round: 0.001 }, cl * 0.24, 0.004, 0.06, 0.2, 0.006, 0.11, 0xf2ecda, { turn: 0.3 }); f.put({ round: 0.001 }, cl * 0.25, 0.01, 0.05, 0.18, 0.005, 0.1, 0xd9e2e6, { turn: -0.2 });
        if (wide > 2.6) for (const e of [-1, 1]) { const q = put(r, C.wall, C.a + e * (cl / 2 + 0.46), 0.54, 0.55, 0.35); if (q) { if (Math.abs(q.a - C.a - e * (cl / 2 + 0.46)) > 0.5) { r._keep.pop(); r._sg = null; continue; } B.furn("chair", q.x, q.z, q.yaw, { style: MAN.dado === "wood" || MAN.beams ? "ladder" : "uph", tone: TC, frameCol: look.wood }); } }
      }
      // the coats: a stand by the door, or in a Japanese house the shoe chest at the step
      if (Q.entry) {
        const cc = pick(FP.COATS, 13);
        if (MAN.floor === "genkan") { for (const w of [far, "front"]) { const P = put(r, w, w === "front" ? Q.wc : r.d0 + 1, 1.1, 0.34, 0.4, { noWin: true }); if (!P) continue; kit("credenza", P, { len: 1.1, h: 0.95, deep: 0.34, n: 3, tone: TC }); TH.flowers(pp(P, fy + 0.95), 0.3, 0, 0, salt + 9, { h: 0.2, n: 4, col: 0x2b2d30 }); framed(r, P.wall, P.a, 0.9, 0.62, 5, true); break; } for (const e of [[-0.7, 0x2a2420], [-0.4, 0x6a3a22]]) { const p = F.P(r.d0 + 1.2, e[0]); FP.shoes(B, p.x, fy, p.z, dirL(-1, 0).x, dirL(-1, 0).z, e[1]); } }
        else for (const e of [[0.5, -1.5], [0.5, 1.5], [0.5, W[0] + 0.45], [0.5, W[1] - 0.45], [1.8, W[0] + 0.4], [1.8, W[1] - 0.4]]) { const R0 = { d0: r.d0 + e[0] - 0.27, d1: r.d0 + e[0] + 0.27, t0: e[1] - 0.27, t1: e[1] + 0.27 }; if (R0.t0 < W[0] || R0.t1 > W[1] || !free(r, R0) || splits(r, R0)) continue; r._keep.push(R0); FP.coatStand(fp(r.d0 + e[0], e[1], 1, 0), look.wood, [cc]); if (e[0] < 1) hung(r, "front", e[1], 0.5); break; }
      }
      // the clock, where it is seen from the door
      if (MAN.clock && G0 && top > 2.35) for (const w of ["back", far, "front", OPP[far]]) { const s1 = free1([w], 0.75); if (!s1 || s1.n > 2.6 && w === far) continue; const P = put(r, w, w === "back" ? (s1.a > Q.t ? s1.a - s1.n / 2 + 0.4 : s1.a + s1.n / 2 - 0.4) : s1.a, 0.56, 0.3, 0.45, { noWin: true, tall: 2.3 }); if (!P) continue; FP.longClock(wp(r, w), P.a, look.wood, { top: MAN.clock }); hung(r, w, P.a, 0.5); break; }
      // a chest under a large picture
      const s2 = free1(side, 1.75), D = s2 && put(r, s2.w, s2.a, clamp(s2.n * 0.55, 1.1, 1.7), wide > 3.4 ? 0.46 : 0.36, 0.5, { noWin: true });
      if (D) { const cw = clamp(s2.n * 0.55, 1.1, 1.7); kit("credenza", D, { len: cw, h: 0.88, deep: wide > 3.4 ? 0.46 : 0.36, n: 3, style: MAN.floor === "genkan" ? "drawers" : "both", tone: TC }); const f = pp(D, fy + 0.88); if (!FK.low) { TH.candle(f, -cw * 0.36, 0, 0, 0.3); TH.candle(f, -cw * 0.27, 0, -0.06, 0.24); } if (C && !table) TH.bowl(f, cw * 0.2, 0, 0, salt + 3); else TH.flowers(f, cw * 0.22, 0, 0, salt + 7, { h: 0.25, n: FK.low ? 4 : 9 }); const pw = clamp(cw * 0.85, 0.9, 1.4), ph = Math.min(pw * 0.68, top - 1.9); if (art(r, D.wall, D.a, fy + 1.3 + ph / 2, pw, ph, 33) && !FK.low) FP.barLight(wp(r, D.wall), D.a, 1.3 + ph + 0.1, 0.45, METAL); }
      if (G0 && MAN.bare && MAN.rail === "rod" && CBZ.cityPenthouse && CBZ.cityPenthouse.props) for (const e of [[r.d1 - 0.75, W[0] + 0.7], [r.d1 - 0.75, W[1] - 0.7], [r.d0 + 0.75, W[0] + 0.7]]) if (offLines(r, e[0], e[1]) > 0.9 && free(r, { d0: e[0] - 0.4, d1: e[0] + 0.4, t0: e[1] - 0.4, t1: e[1] + 0.4 })) { const p = F.P(e[0], e[1]); r._keep.push({ d0: e[0] - 0.3, d1: e[0] + 0.3, t0: e[1] - 0.3, t1: e[1] + 0.3 }); CBZ.cityPenthouse.props.plinth(B, p.x, p.z); break; }
      // and somewhere to sit in the far half of a wide one
      if (G0 && wide > 7.4 && !FK.low) { const spots = []; for (let d = r.d0 + 2; d < r.d1 - 1.6; d += 0.4) for (let t = W[0] + 1.8; t < W[1] - 1.8; t += 0.4) for (const a of [0, 1]) if (offLines(r, d, t) > (a ? 1.5 : 1.9)) spots.push([d, t, a, table ? -Math.hypot(d - table.d, t - table.t) : 0]); spots.sort(function (p, q) { return p[3] - q[3]; }); for (const q of spots) if ((!table || q[3] < -2.6) && sittingPair(r, q[0], q[1], dye, !!q[2])) { floorLamp(r, q[0] + (q[2] ? 1.4 : -0.95), q[1] + (q[2] ? -0.95 : 1.4), { r: 3, i: 0.4 }); break; } }
      let green = 0; for (const e of [["back", W[0] + 0.45], ["back", W[1] - 0.45], ["front", W[0] + 0.45], ["front", W[1] - 0.45]]) if (green < (FK.low ? 1 : 2) && plantAt(r, e[0], e[1], true, 3 + green * 4)) green++;
      warm(r, "front");
    };
    const R_hall = function (r) {
      if (MAN && Math.min(middle(r).walk[1] - middle(r).walk[0], r.d1 - r.d0) > 1.9 && (middle(r).walk[1] - middle(r).walk[0]) * (r.d1 - r.d0) > 11) return grandHall(r);
      // the walk: the way in and on to the passage stays clear
      const Q = middle(r), stair = Q.stair, s = plan.s, walk = Q.walk, wc = Q.wc, ww = walk[1] - walk[0], far = s > 0 ? "hi" : "lo", d0 = r.d0;
      if (Q.entry) mat(d0 + 0.42, clamp(0, r.t0 + 0.5, r.t1 - 0.5), 0.5, Math.min(0.9, r.t1 - r.t0 - 0.2));
      const from = d0 + (Q.entry ? 0.8 : 0.45), rl = Math.min(r.d1 - 0.45 - from, 2.8); if (rl > 0.9) rug(from + rl / 2, wc, rl, clamp(ww - 0.4, 0.6, 0.95), look.rug, CL ? "persian" : null);
      lightAt(r, d0 + Math.min(1.6, (r.d1 - d0) * 0.3), wc, { kind: CL === 2 && k === 0 ? "lantern" : "dome", drop: 0.4, r: 4.6 });
      if (r.cor) {
        const c = r.cor, cm = (c.d0 + c.d1) / 2;
        lightAt({ d0: c.d0, d1: c.d1, t0: c.t0, t1: c.t1 }, cm, (c.t0 + c.t1) / 2, { kind: "dome", r: 4.2, i: 0.5 });
        if (c.t1 - c.t0 > 3.2) rug(cm, (c.t0 + c.t1) / 2, 0.75, c.t1 - c.t0 - 1.0, look.rug, CL ? "persian" : null);
      }
      if (k > 0) {
        // the gallery: a plant at the window over the front door, a chair under it, the family on the wall
        plantAt(r, "front", wc + (stair && s > 0 ? 0.45 : -0.45), true, 3);
        const ch = CL ? put(r, "front", wc, 0.55, 0.55, 0.6) : null; if (ch) B.furn("chair", ch.x, ch.z, ch.yaw, { style: CL === 2 ? "uph" : look.chair, tone: TC, frameCol: look.wood });
        if (r.d1 - d0 > 2) gallery(r, far, clamp(d0 + 1.6, d0 + 0.9, r.d1 - 0.9), fy + 1.62, 1.9, 5);
        return;
      }
      const w = stair ? far : s > 0 ? "lo" : "hi", livW = OPP[w];
      // the wall by the door: a narrow table under a glass with the post and the keys on it (narrower again where the way past it is, and none where he would not get past it to the kitchen), coats and shoes across from it
      let P = null, deep = 0; for (const q of CL ? [0.34, 0.24] : [0.3, 0.22]) if (!P && (!stair || ww - q > 0.82) && (P = put(r, w, d0 + (stair ? 0.95 : 1.25), CL ? 1.0 : 0.9, q, 0.1, { gap: 0.02 }))) deep = q;
      if (P) {
        kit("credenza", P, { len: CL ? 1.0 : 0.9, h: 0.8, deep: Math.max(0.26, deep - 0.02), n: 2, style: CL ? "console" : "drawers", tone: TC });
        const f = pp(P, fy + 0.8); mirror(r, w, P.a, fy + 1.55, CL === 2 ? 0.75 : 0.62, CL === 2 ? 1.05 : 0.62);
        const lp = f.P(-0.3, 0); FP.tableLamp(B, lp.x, lp.z, fy + 0.8, { rect: loc(r), r: 2.4, i: 0.4, shade: look.shade }); TH.bowl(f, 0.22, 0, 0.02, salt, { d: 0.19, empty: true }); f.put({ round: 0.001 }, 0.02, 0.004, 0.03, 0.2, 0.006, 0.11, 0xf2ecda, { turn: 0.3 }); f.put({ round: 0.001 }, 0.04, 0.01, 0.02, 0.18, 0.005, 0.1, 0xd9e2e6, { turn: -0.2 });
      }
      const cc = pick(FP.COATS, 13), c2 = pick(FP.COATS, 14), ra = stair ? (P ? P.a + 1.15 : d0 + 1.0) : d0 + 0.72, rw0 = stair ? w : livW;
      for (const q of [[rw0, ra], ["front", wc + (s > 0 ? 1 : -1) * 0.95], [OPP[rw0], d0 + 0.75]]) { if (!clearOf(r, q[0], q[1], 0.7) || q[0] !== "front" && stair && q[0] === OPP[w]) continue; coatRail(r, q[0], q[1], fy + 1.72, 0.66, 4, CL ? [{ col: cc }, { col: c2, peg: 2, long: CL === 2 }] : [{ col: cc, peg: 1 }]); hung(r, q[0], q[1], 0.7); shoePair(r, q[0], q[1] - 0.2, 0.2, 0x2a2420); shoePair(r, q[0], q[1] + 0.12, 0.2, CL ? 0x6a3a22 : 0x5a4a3a, { boots: CL < 2 }); if (CL) umbrella(r, q[0], q[1] + 0.42); break; }
      if (!stair && r.d1 - d0 > 3.2) gallery(r, w, clamp(P ? P.a + 1.6 : d0 + 2.4, d0 + 1, r.d1 - 0.9), fy + 1.6, 1.5, 9);
      if (stair) warm(r, "front");
    };
    const umbrella = function (r, w, a) { const c = at(r, w, a, 0.18), p = F.P(c.d, c.t), f = FP.pen(B, p.x, p.z, 0); if (!free(r, { d0: c.d - 0.14, d1: c.d + 0.14, t0: c.t - 0.14, t1: c.t + 0.14 })) return; f.stand({ lathe: "pot", seg: 12 }, 0, 0, 0, 0.23, 0.48, 0.23, 0x5b7480); f.tube([[0.02, 0.05, 0], [0.05, 0.72, 0.01], [0.055, 0.82, 0.01], [0.02, 0.86, 0.01], [-0.005, 0.82, 0.01]], 0.011, 0x5a3a22, { seg: 6 }); f.put({ form: FK.pose(FK.shape({ cyl: 0.35, seg: 8 }, 0.075, 0.5, 0.075), 0, 0, -0.06) }, 0.03, 0.42, 0, 1, 1, 1, 0x23262e); };
    // A HOOK RAIL on wall w of room r, `a` along it, the board's middle at height y, `n` pegs; coats ({ col, peg, long }) on them
    const coatRail = function (r, w, a, y, len, n, coats) {
      const W = wallOf(r, w), p = at(r, w, a, 0.012), q = F.P(p.d, p.t), nv = dirL(W.dd, W.dt);
      const pegs = FP.hookRail(B, q.x, y, q.z, nv.x, nv.z, len, n, look.wood), worn = {};
      coats.forEach(function (c, i) { const j = c.peg != null ? c.peg : i, pg = pegs[j]; if (pg) { worn[j] = 1; FP.coat(B, pg.x, pg.y, pg.z, nv.x, nv.z, c.col, c); } });
      pegs.forEach(function (pg, i) { if (!worn[i]) FP.peg(B, pg.x, pg.y, pg.z, nv.x, nv.z, 0.07); });
      return pegs;
    };
    // a pair of shoes `off` out from wall w, `a` along it, the toes into the room
    const shoePair = function (r, w, a, off, col, o) {
      const W = wallOf(r, w), p = at(r, w, a, off), q = F.P(p.d, p.t), nv = dirL(W.dd, W.dt);
      FP.shoes(B, q.x, fy, q.z, nv.x, nv.z, col, o);
    };

    /* A FIRE on wall w about `a` (city/fitout_parts.js fireplace): its breast,
       what is on the mantel and over it. o.free: the caller has seen to its floor */
    const fireplace = function (r, w, a, o) {
      o = o || {}; const f = wp(r, w), V = FP.fireplace(f, a, plan.tier, { wall: r._fin && r._fin.up === "fabric" ? paintOf(r) : paintOf(r), rect: loc(r), seed: salt, crown: CROWN ? TRIM : null, style: o.style, w: o.w });
      const g = f.at(a, V.deep + 0.1, 0, V.shelf), top = ceil - fy, hgt = Math.min(1.0, top - V.shelf - 0.45), q = wp(r, w).at(a, V.deep - 0.004);
      if (o.over) o.over(q.at(0, 0, 0, V.shelf + 0.1 + hgt / 2), hgt);      // (the caller's own picture, `hgt` the height there is for it)
      else if (CL === 2 ? coin(r, 61, 0.5) : coin(r, 61, 0.35)) FP.mirror(q, 0, V.shelf + 0.1 + hgt / 2, Math.min(1.25, hgt * 1.3), hgt, { frame: CL === 2 ? "gilt" : "wood" }); else FP.picture(q, 0, V.shelf + 0.12 + hgt / 2, Math.min(1.3, hgt * 1.35), hgt, { cell: pick(CL === 2 ? ["oak", "sea", "hills"] : ["hills", "sea", "peaks"], 62), frame: look.frame });
      for (const e of [-1, 1]) TH.candle(g, e * V.w * 0.4, 0, 0, 0.3); TH.clock(g, 0, 0, 0, look.wood); TH.photo(g, V.w * 0.22, 0, 0, salt); TH.vase(g, -V.w * 0.22, 0, 0, salt + 3, { h: 0.17 });
      const b0 = at(r, w, a - V.w / 2 - 0.06, 0), b1 = at(r, w, a + V.w / 2 + 0.06, V.deep + 0.42);
      if (!o.free) r._keep.push({ d0: Math.min(b0.d, b1.d), d1: Math.max(b0.d, b1.d), t0: Math.min(b0.t, b1.t), t1: Math.max(b0.t, b1.t) });
      return V;
    };
    // the same, where there is wall for it: tried on each of `ws`
    const hearth = function (r, ws, o) { for (const w of ws) { const W = wallOf(r, w), P = put(r, w, (W.lo + W.hi) / 2, 1.95, 0.76, 0.55, { noWin: true, tall: 3 }); if (P) { fireplace(r, w, P.a, Object.assign({ free: true }, o || {})); return P; } } return null; };

    // THE ENTRY of a narrow house: a mat, coats on their hooks and shoes under them, a slim console where there is wall for it
    const R_foyer = function (r) {
      if (MAN && (r.d1 - r.d0) * (r.t1 - r.t0) > 11) return grandHall(r);
      const dc = (r.d0 + r.d1) / 2, tc = (r.t0 + r.t1) / 2, wide = r.t1 - r.t0, len = r.d1 - r.d0, near = clamp(0, r.t0 + 0.5, r.t1 - 0.5), cc = pick(FP.COATS, 13), c2 = pick(FP.COATS, 14);
      mat(Math.min(r.d0 + 0.42, dc), near, 0.5, 0.9);
      lightAt(r, dc, wide > 5 ? near : tc, { kind: CL === 2 ? "lantern" : "dome", drop: 0.3, r: 3.8, i: 0.6 });
      const sideW = r.openSide ? OPP[r.openSide] : (plan.s > 0 ? "hi" : "lo"), sa = clamp(r.d0 + 0.7, r.d0 + 0.4, r.d1 - 0.4);
      // the coats within an arm's reach of the door: on the wall one faces if the lobby is wide, else on its side
      const by = wide >= 3.6 && !r.openSide ? [["back", near + 1.3], ["back", near - 1.3], ["back", near + 1.9], ["back", near - 1.9], [sideW, sa]] : len >= 1.1 ? [[sideW, sa]] : []; let hook = null;
      for (const q of by) if (!hook && clearOf(r, q[0], q[1], 0.7)) { hook = q; coatRail(r, q[0], q[1], fy + 1.72, 0.58, 3, CL ? [{ col: cc }, { col: c2, peg: 2 }] : [{ col: cc, peg: 1 }]); hung(r, q[0], q[1], 0.7); shoePair(r, q[0], q[1] - 0.12, 0.2, 0x2a2420); shoePair(r, q[0], q[1] + 0.14, 0.2, 0x6a3a22); }
      // and a narrow table under a glass
      const T1 = wide >= 3.6 && !r.openSide ? [["back", near - 1.5], ["back", near + 1.5], ["back", near - 2.2], ["back", near + 2.2], [OPP[sideW], sa]] : []; let P = null;
      for (const q of T1) if (!P && clearOf(r, q[0], q[1], 0.8)) { P = put(r, q[0], q[1], 0.75, q[0] === "back" ? 0.24 : 0.3, 0, { gap: 0.02 }); if (P) { kit("credenza", P, { len: 0.75, h: 0.78, deep: q[0] === "back" ? 0.24 : 0.3, n: 2, style: "console", tone: TC }); TH.vase(pp(P, fy + 0.78), 0.18, 0, 0, salt); TH.bowl(pp(P, fy + 0.78), -0.16, 0, 0, salt, { d: 0.16, empty: true }); mirror(r, P.wall, P.a, fy + 1.5, 0.5, 0.75); } }
      if (!P && len > 1.7) mirror(r, sideW, clamp(r.d0 + 1.45, r.d0 + 0.4, r.d1 - 0.35), fy + 1.5, 0.5, 0.8);
    };

    // A larger room needs a second use. Reserve each group as one piece
    // and run the same door and walking checks used by the wall furniture.
    // This runs only with the floor's own streamed fit-out.
    const estate = plan.tier === "rich" && plan.kind !== "own" && !plan.flat && CBZ.homeProps && CBZ.cityPenthouse?.props;
    const island = function (r, d, t, sd, st) {
      const R = { d0: d - sd/2, d1: d + sd/2, t0: t - st/2, t1: t + st/2 };
      if (R.d0 < r.d0+.92 || R.d1 > r.d1-.92 || R.t0 < r.t0+.92 || R.t1 > r.t1-.92 || !free(r,R) || splits(r,R)) return false;
      r._keep.push(R);
      return true;
    };
    const sittingPair = function (r, d, t, col, alongD) {
      if (!island(r, d, t, alongD ? 3.45 : 1.32, alongD ? 1.32 : 3.45)) return false;
      const a = alongD ? 1 : 0, b = 1 - a; rug(d, t, alongD ? 3.84 : 2.18, alongD ? 2.18 : 3.84, col, CL === 2 ? "persian" : null);
      const m = F.P(d, t);
      B.furn("coffee", m.x, m.z, F.yaw(a, b), { len: 0.86, deep: 0.5, tone: TC }); onTable(fp(d, t, a, b, fy + 0.4), 0.86, salt + 11);
      for (const e of [-1, 1]) {
        const p = F.P(d + a * e * 1.24, t + b * e * 1.24);
        B.furn("armchair", p.x, p.z, F.yaw(-a * e, -b * e), { style: "wing", tone: { cloth: look.second, wood: look.wood, pillow: look.accent } });
      }
      return true;
    };
    // a large room with an empty half to it: a pair of chairs there, the nearest place to its middle with 0.7 m left all round
    const fillOut = function (r) {
      if (!CL || !/^(bed|living|great|study|landing)$/.test(r.type)) return;
      const dc = (r.d0 + r.d1) / 2, tc = (r.t0 + r.t1) / 2, spots = [];
      for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) spots.push([i * 0.5, j * 0.5]);
      spots.sort(function (p, q) { return p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]; });
      for (const q of spots) for (const a of [0, 1]) {
        const d = dc + q[0], t = tc + q[1], hd = a ? 2.45 : 1.4, ht = a ? 1.4 : 2.45;
        if (free(r, { d0: d - hd, d1: d + hd, t0: t - ht, t1: t + ht }) && sittingPair(r, d, t, null, !!a)) { floorLamp(r, d + (a ? 1.5 : 0.95), t + (a ? 0.95 : 1.5), { r: 3, i: 0.4 }); return; }
      }
    };
    // what is on a low table says who lives here: f stands on its top, `len` long
    const onTable = function (f, len, s) {
      if (CL === 0) {
        f.put({ round: 0.004 }, 0.12, 0.02, 0, 0.36, 0.04, 0.36, 0xc49a68, { turn: 0.2 }); f.put({ form: FK.pose(FK.shape({ round: 0.004 }, 0.36, 0.01, 0.36), -1.75, 0, 0) }, 0.085, 0.2, -0.2, 1, 1, 1, 0xb98f5e, { turn: 0.2 }); f.put({ cyl: 1, seg: 14 }, 0.12, 0.044, 0, 0.3, 0.01, 0.3, 0xd9963c);
        for (let q = 0; q < 3; q++) f.stand({ cyl: 0.97, seg: 9 }, -0.2 - q * 0.07, 0, (q - 1) * 0.09, 0.062, 0.12, 0.062, [0xb83028, 0x2f5a9a, 0xc9ccd0][q]); f.stand({ lathe: "bowl", seg: 10 }, -len * 0.32, 0, -0.12, 0.14, 0.03, 0.14, 0x8fa0a6);
        return;
      }
      const v = Math.floor(H(s, 7, 0x7AB) * 4), y = TH.books(f, -len * 0.27, 0, -0.03, s); if (v & 1) TH.candle(f, -len * 0.27, y, -0.03, 0.12, 0xe9e4d8); TH.mags(f, len * 0.08, 0, 0.07, s + 2);
      if (v < 2) TH.vase(f, len * 0.3, 0, -0.06, s, { h: 0.19 }); else TH.bowl(f, len * 0.3, 0, -0.04, s, { d: 0.24, empty: v === 3 }); TH.mug(f, len * 0.05, 0, -0.14, s); if (v !== 1) TH.remote(f, len * 0.2, 0, 0.13, 1.1);
    };
    // what stands on a sideboard: f on its top, `len` long
    const onBoard = function (f, len, s, lamp) {
      const v = H(s, 9, 0x7AC); if (lamp) { const p = f.P(-len * 0.38, 0); FP.tableLamp(B, p.x, p.z, f.fy, { shade: look.shade, h: 0.52 }); } else TH.vase(f, -len * 0.36, 0, 0, s, { h: 0.26 });
      TH.photo(f, -len * 0.14, 0, 0.02, s); if (len > 1.2) TH.photo(f, -len * 0.04, 0, -0.06, s + 5); if (v < 0.5) TH.bowl(f, len * 0.18, 0, 0, s + 2, { empty: CL === 0 }); else TH.books(f, len * 0.18, 0, 0, s + 2); if (len > 0.95) { if (CL === 2) { f.put({ round: 0.006 }, len * 0.38, 0.008, 0, 0.36, 0.016, 0.24, 0xb8924a); for (let i = 0; i < 3; i++) TH.bottle(f, len * 0.38 - 0.1 + i * 0.1, 0.016, -0.03, [0x6b3a16, 0x3a5a2e, 0x9a6a22][i], 0.27); TH.glass(f, len * 0.38 - 0.04, 0.016, 0.07); TH.glass(f, len * 0.38 + 0.07, 0.016, 0.07); } else TH.jar(f, len * 0.4, 0, 0, 0.2, pick(FP.GLAZE, s % 17)); }
    };
    const R_living = function (r) {
      const outer = outerOf(r), inner = OPP[outer], tier = plan.tier;
      const sofaLen = Math.min(T.sofa, r.d1 - r.d0 - (r.d1 - r.d0 < 3.4 ? 0.75 : 1.2));
      // the television on the hall wall, past the way in; the sofa across the
      // room from it, under the side windows
      const tvD = r.doors.length ? clamp(r.doors[0].a + r.doors[0].w / 2 + 0.25 + T.tv * 0.5 + 0.2, r.d0 + 1.2, r.d1 - T.tv * 0.5 - 0.3) : (r.d0 + r.d1) / 2;
      const tv = put(r, inner, tvD, Math.max(1.2, T.tv), 0.42, 0.5);
      const sd = tv ? tv.a : (r.d0 + r.d1) / 2;
      // In a ten-metre salon, bring the sofa up to the screen and leave
      // the garden windows and the walk behind its back open.
      const width = r.t1 - r.t0;
      let sofa = null, offset = 0;
      if (tv && width >= 6.5 && sofaLen >= 1.5) {
        const t = inFrom(r,inner,3.8);
        if (island(r,sd,t,sofaLen,.9)) {
          const q = F.P(sd,t);
          sofa = { x:q.x, z:q.z, yaw:yawOf(outer), a:sd };
          offset = width - 3.8 - .47;
        }
      }
      if (!sofa && sofaLen >= 1.5) sofa = put(r, outer, sd, sofaLen, 0.9, 0.9);
      if (tv) { FP.drawTV(B, tv.x, tv.z, tv.yaw, Math.max(1.2, T.tv), { wood: look.wood }); }
      let seat = null, sofaSeats = [];
      if (sofa) {
        const S = kit("sofa", sofa, { len: sofaLen, style: look.sofaStyle, tone: Object.assign({}, TC, coin(r, 3, 0.5) ? { throw: FP.mixHex(look.second, 0xf0e8d8, 0.35) } : {}) });
        if (S && S.seats && S.seats[0] && S.seats[0].rec) { seat = S.seats[0]; sofaSeats = S.seats.filter(function (q) { return q && q.rec; }); }
        const ct = at(r, outer, sofa.a, offset + 0.02 + 0.9 + 0.55), cl = Math.min(1.2, sofaLen - 0.6), cp = F.P(ct.d, ct.t);
        B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: cl, deep: 0.55, tone: TC });
        r._keep.push({ d0: ct.d - 0.7, d1: ct.d + 0.7, t0: ct.t - 0.4, t1: ct.t + 0.4 });
        rug(ct.d, ct.t, Math.min(sofaLen + 0.7, r.d1 - r.d0 - 0.5), Math.min(2.5, width - 1.3), look.rug);
        onTable(FP.pen(B, cp.x, cp.z, sofa.yaw, { y: fy + 0.4 }), cl, salt);
        // a floor lamp at one end of it, a little table with a lamp at the other
        const e = coin(r, 4, 0.5) ? 1 : -1, le = at(r, outer, sofa.a + e * (sofaLen / 2 + 0.32), offset + 0.3), se = at(r, outer, sofa.a - e * (sofaLen / 2 + 0.3), offset + 0.36);
        if (!floorLamp(r, le.d, le.t)) floorLamp(r, at(r, outer, sofa.a - e * (sofaLen / 2 + 0.32), 0).d, le.t); if (CL) sideTable(r, se.d, se.t, true);
        if (!offset) { if (CL === 1 && coin(r, 5, 0.4)) gallery(r, outer, sofa.a, fy + 1.68, sofaLen, 7); else if (CL) art(r, outer, sofa.a, fy + 1.66, 1.2, 0.8, 7); else art(r, outer, sofa.a, fy + 1.62, 0.7, 0.5, 7); }
      }
      // a fire: always in a house with money, in some ordinary ones, a brick one now and then in a poor street
      const fire = (CL === 2 || coin(r, 6, CL ? 0.5 : 0.2)) && width >= 3.6 ? hearth(r, ["back", "front"].concat(offset ? [outer] : []), CL === 0 ? { style: "brick" } : null) : null;
      // chairs that belong to the sofa's side of the room
      for (const q of CL === 2 ? ["front", "back"] : CL ? ["front"] : []) {
        const ac = put(r, q, outer === "hi" ? r.t1 - 1.5 : r.t0 + 1.5, 0.95, 0.92, 0.5);
        if (ac) kit("armchair", ac, { style: CL === 2 || coin(r, 8, 0.4) ? "wing" : null, tone: Object.assign({}, TC, { cloth: look.second }) });
      }
      // books, out of the windows' way: beside the fire in a rich house, on the back wall in another
      const nb = CL === 2 ? 2 : CL ? 1 : coin(r, 9, 0.45) ? 1 : 0, bh = Math.min(CL === 2 ? 2.35 : 1.95, ceil - fy - 0.3);
      for (let i = 0; i < nb; i++) { const bc = put(r, fire ? fire.wall : "back", fire ? fire.a + (i ? -1 : 1) * 1.55 : outer === "hi" ? r.t1 - 0.8 : r.t0 + 0.8, 1.0, 0.36, 0.5, { noWin: true }) || put(r, inner, r.d1 - 0.8, 1.0, 0.36, 0.5, { noWin: true }); if (bc) bookcase(r, bc, 1.0, bh); }
      if (offset && estate && width >= 9.25) sittingPair(r, (r.d0+r.d1)/2, inFrom(r,outer,2.72), look.rug);
      if (CL && !fire) { const cb = put(r, "front", null, 1.2, 0.42, 0.5, { noWin: true }); if (cb) { kit("credenza", cb, { len: 1.2, h: 0.82, deep: 0.42, style: "drawers", tone: TC }); onBoard(pp(cb, fy + 0.82), 1.2, salt + 3, true); if (!mirror(r, "front", cb.a, fy + 1.62, 0.8, 0.8)) art(r, "front", cb.a, fy + 1.6, 0.7, 0.6, 12); } }
      plantAt(r, outer, r.d0 + 0.45, true, 0) || plantAt(r, outer, r.d1 - 0.45, true, 0); if (CL === 2) plantAt(r, inner, r.d1 - 0.45, true, 4);
      for (const w of ["back", "front", inner]) { const W = wallOf(r, w); if (fire && fire.wall === w || tv && w === inner && Math.abs(tv.a - (W.lo + W.hi) / 2) < 1.4) continue; if (art(r, w, (W.lo + W.hi) / 2, fy + 1.62, CL ? 0.9 : 0.55, CL ? 0.62 : 0.42, 15 + w.length)) break; }
      warm(r);
      lightAt(r, sd, (r.t0 + r.t1) / 2, { drop: 0.45, r: 5.4 });
      if (r.d1 - r.d0 > 5.4) lightAt(r, sd > (r.d0 + r.d1) / 2 ? r.d0 + 1.3 : r.d1 - 1.3, (r.t0 + r.t1) / 2, { kind: "can", r: 3.8, i: 0.4 });
      if (CL === 0) { const p = at(r, "front", outer === "hi" ? r.t1 - 0.6 : r.t0 + 0.6, 0.4); if (free(r, { d0: p.d - 0.3, d1: p.d + 0.3, t0: p.t - 0.3, t1: p.t + 0.3 })) boxes(fp(p.d, p.t, 1, 0.0), salt); }
      void tier;
      // somebody home: on the sofa while they are up (city/household.js: the hours the windows keep), by day where there is no such answer
      if (seat && PP) for (let q = 0; q < HM.n + PP.kids && q < sofaSeats.length; q++) { const st = sofaSeats[q]; B.person(PP.spec(q < HM.n ? q : 10 + q - HM.n, "up", { x: st.x - B.ox, z: st.z - B.oz, face: st.face, seat: st.rec })); }
      else if (!seat && PP) { let n = 0; for (const o of [0, 0.9, -0.9, 1.6]) { const p = F.P((r.d0 + r.d1) / 2 + o, (r.t0 + r.t1) / 2); if (n < HM.n && B.clear(p.x, p.z, 0.35)) B.person(PP.spec(n++, "up", { x: p.x, z: p.z, face: F.yaw(-1, 0) })); } }      // (no sofa: on their feet)
      else if (seat && !owned && (HH || H(salt, 21, 0x9E0) < 0.5) &&
          B.person({ x: seat.x - B.ox, z: seat.z - B.oz, face: seat.face, seat: seat.rec, when: HH ? isUp : "day", opts: holder(), after: after }) && HH) HH.seated(B.ox, B.oz);
    };
    // cartons, stacked: what a poor room and a store have in their corners
    const boxes = function (f, s) {
      const one = function (x, y, z, w, h, d, t, c) { f.put({ round: 0.003 }, x, y + h / 2, z, w, h, d, c, { turn: t }); f.put({ round: 0 }, x, y + h + 0.0008, z, w * 0.99, 0.0016, 0.05, 0xd9c08a, { turn: t }); f.put({ round: 0 }, x, y + h / 2 + 0.05, z, 0.12, 0.05, d + 0.002, 0xe9e0c8, { turn: t }); };
      one(0, 0, 0, 0.5, 0.36, 0.4, 0.08, 0xb08a5c); one(0.03, 0.362, 0.01, 0.4, 0.28, 0.34, -0.16, 0xbd9868); if (s % 3) one(-0.02, 0.644, 0, 0.3, 0.2, 0.26, 0.25, 0xa67f52);
    };
    // the fitted run a flat has, along `len` of wall w from `from` (a coordinate along it)
    const kitchenRun = function (r, w, a0, a1) {
      const W = wallOf(r, w);
      let lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      // IT ENDS WHERE A DOOR'S FLOOR BEGINS. A flat's living room has its door in the back wall's
      // corner, and the run went on into that corner: 0.43 m of a 0.94 m door were left, and two
      // rooms of a house of two flats, forty per cent of it, had no way in.
      for (const q of r._keep) {
        if (!q.door) continue;
        const e0 = at(r, w, lo, 0), e1 = at(r, w, hi, 0.66);
        if (!hit({ d0: Math.min(e0.d, e1.d), d1: Math.max(e0.d, e1.d), t0: Math.min(e0.t, e1.t), t1: Math.max(e0.t, e1.t) }, q)) continue;
        const q0 = W.d != null ? q.t0 : q.d0, q1 = W.d != null ? q.t1 : q.d1;
        if (q0 - lo > hi - q1) hi = Math.min(hi, q0 - 0.02); else lo = Math.max(lo, q1 + 0.02);
      }
      if (a1 > a0) { a0 = lo; a1 = hi; } else { a0 = hi; a1 = lo; }
      if (hi - lo < 1.5) return false;
      // d of the part runs along the wall, from the end nearer the room's own door
      const dir = W.d != null ? dirL(0, a1 > a0 ? 1 : -1) : dirL(a1 > a0 ? 1 : -1, 0);
      const p0 = at(r, w, a0, 0), P0 = F.P(p0.d, p0.t), inw = dirL(W.dd, W.dt);
      const SF = subFrame(P0, dir.x, dir.z, r);
      const alongX = Math.abs(dir.z) > 0.5;
      const sK = -(alongX ? inw.x : inw.z);
      const U = { alongX: alongX, inX: dir.x, inZ: dir.z, n: salt & 255, floor: k };
      const tenant = plan.tier === "poor" ? "messy" : (H(salt, 31, 0x7E4) < 0.3 ? "family" : "tidy");
      let win = null; for (const q of winsOn(r, w)) { const u = Math.abs(q.a0 - a0), v = Math.abs(q.a1 - a0); win = [Math.min(u, v, win ? win[0] : 99), Math.max(u, v, win ? win[1] : 0)]; }
      let made = null;
      try {
        made = FP.kitchen(B, U, SF, { kitchen: { d0: 0.06, d1: hi - lo, tEdge: 0, tFront: -sK * 0.62, behindBath: false }, sK: sK, sB: -sK, wood: look.wood, tenant: tenant, tier: plan.tier, win: win, dark: true, rect: loc(r) }, Math.round(plan.ox * 3.1 + plan.oz * 7.7) + 5, false);
      } catch (e) { return false; }
      const c0 = at(r, w, lo, 0), c1 = at(r, w, hi, 0.66);
      const body = { d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) };
      r._keep.push(body);
      const R = F.R(body.d0, body.d1, body.t0, body.t1);
      B.loot((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2, "kitchen");
      return made || true;
    };
    // a table and its chairs, as near (d, t) as the room allows; a smaller one
    // where the one asked for does not fit. Returns { d, t, len } or null.
    // Its chairs reach 0.73 past its edge. Where it would cut the room in two
    // (`splits`) it is turned a quarter, or stands with one long side against a
    // wall and its chairs on the other; `must`: a dining room has its table,
    // whatever is behind it. (`along`: it lies along d.)
    const tableSet = function (r, d, t, len, deep, seats, alongD, must) {
      const set = function (L, al, side, n, dd, tt, body) {
        r._keep.push(body);
        const p = F.P(dd, tt);
        const piece = B.furn("table", p.x, p.z, al ? F.yaw(0, 1) : F.yaw(1, 0), { len: L, deep: deep, seats: n, side: side, style: look.table, chair: look.chair, frameCol: look.wood, tone: { wood: look.wood, cloth: look.second } });
        return { d: dd, t: tt, len: L, along: al, x: p.x, z: p.z, piece: piece };
      };
      const RING = [[0, 0]];
      for (let q = 1; q <= 6; q++) RING.push([q, 0], [-q, 0], [0, q], [0, -q], [q, q], [-q, -q], [q, -q], [-q, q]);
      for (const cut of must ? [false, true] : [false]) for (let L = len; L >= 0.85; L -= 0.3) {
        const n = L >= 1.9 ? Math.min(seats, 6) : L >= 1.3 ? Math.min(seats, 4) : Math.min(seats, 2);
        for (const al of [alongD, !alongD]) {
          const hx = al ? L / 2 + 0.05 : deep / 2 + 0.73, ht = al ? deep / 2 + 0.73 : L / 2 + 0.05;
          for (const o of RING) {
            const dd = d + o[0] * 0.25, tt = t + o[1] * 0.25, body = { d0: dd - hx, d1: dd + hx, t0: tt - ht, t1: tt + ht };
            if (free(r, body) && (cut || !splits(r, body))) return set(L, al, 0, n, dd, tt, body);
          }
        }
        for (const al of [alongD, !alongD]) for (const side of [1, -1]) {
          const lo = al ? r.t0 : r.d0, hi = al ? r.t1 : r.d1, c = side > 0 ? lo + deep / 2 + 0.03 : hi - deep / 2 - 0.03, want = al ? d : t;
          for (let q = 0; q <= 24; q++) {
            const a = want + (q & 1 ? 1 : -1) * Math.ceil(q / 2) * 0.25, c0 = c - (side > 0 ? deep / 2 : deep / 2 + 0.73), c1 = c + (side > 0 ? deep / 2 + 0.73 : deep / 2);
            const body = al ? { d0: a - L / 2 - 0.05, d1: a + L / 2 + 0.05, t0: c0, t1: c1 } : { d0: c0, d1: c1, t0: a - L / 2 - 0.05, t1: a + L / 2 + 0.05 };
            if (free(r, body) && (cut || !splits(r, body))) return set(L, al, side, Math.max(1, n >> 1), al ? a : c, al ? c : a, body);
          }
        }
      }
      return null;
    };
    const R_kitchen = function (r) {
      const inner = innerOf(r), outer = OPP[inner];
      // the run on the hall wall, from the front wall back to the doorway
      const dr = r.doors[0];
      const end = dr && dr.wall === "back" ? r.d1 - 1.12 : r.d1 - 0.1;
      const K = kitchenRun(r, inner, r.d0 + 0.08, end), body = K && K.body != null ? K.body : 0xe6e2da;
      const wd = r.t1 - r.t0;
      { const m = at(r, inner, r.d0 + (end - r.d0) * 0.42, 0.98), l = 1.1; if (W_isD(inner)) mat(m.d, m.t, 0.5, l, look.rug); else mat(m.d, m.t, l, 0.5, look.rug); }
      const isle = function () {
        if (!(estate ? wd >= 6 && r.d1 - r.d0 >= 4.8 : wd >= 4.7)) return;
        // a work island across from the fitted run, with stools on
        // its dry side. The end aisles stay open to the dining room.
        const e = outer === "hi" ? 1 : -1, d = (r.d0+r.d1)/2;
        const t = inFrom(r,inner,Math.min(3.35, Math.max(2.3, wd*.38))), len = Math.min(3.1,r.d1-r.d0-2.25);
        if (len >= 1.3 && island(r,d,t+e*.33,len,1.9)) {
          FP.islandUnit(fp(d, t, 0, e), len, { tier: plan.tier, body: body, top: K && K.top, seed: salt });
          for (const s of len > 2.4 ? [-1,0,1] : [-1,1]) { const p = F.P(d+s*len*(len > 2.4 ? .3 : .24),t+e*.99); B.furn("stool",p.x,p.z,F.yaw(0,-e),{ tone: TC }); }
          for (const s of len > 2.2 ? [-1, 1] : [0]) lightAt(r, d + s * len * 0.25, t, { kind: "pendant", over: true, r: 3.2, i: 0.42 });
        }
      };
      if (CL === 2) isle();                                   // (it has a dining room as well: the island is the kitchen's middle, the table takes the window)
      if (wd >= 3.1) {
        // Leave enough floor behind a pulled-out chair at the window.
        const tt = inFrom(r,outer,Math.min(wd >= 5.6 ? 2.12 : 1.45, (wd - 0.7) / 2));
        const big = wd >= 4.2 && plan.tier !== "poor";
        const tb = tableSet(r, r.d0 + (r.d1 - r.d0) * 0.46, tt, big ? 1.5 : 1.0, 0.85, big ? 4 : 2, true);
        // a small child's chair at the head of the table, where there is floor for it (the run used
        // to end with one: in a kitchen whose doorway comes after the run it stood in the doorway)
        if (tb && plan.tier !== "poor" && H(salt, 31, 0x7E4) < 0.3) for (const s of [1, -1]) {
          const q = tb.d + (tb.along ? s * (tb.len / 2 + 0.4) : 0), v = tb.t + (tb.along ? 0 : s * (tb.len / 2 + 0.4)), Q = { d0: q - 0.27, d1: q + 0.27, t0: v - 0.27, t1: v + 0.27 };
          if (free(r, Q) && !splits(r, Q)) { FP.highChair(B, F, q, v); r._keep.push(Q); break; }
        }
        if (tb) { atTable(tb); lightAt(r, tb.d, tb.t, { kind: CL ? "pendant" : "bulb", over: true, r: 3.8, i: 0.6 }); const f = pp({ x: tb.x, z: tb.z, yaw: tb.along ? F.yaw(0, 1) : F.yaw(1, 0) }, fy + 0.74); TH.bowl(f, 0, 0, 0, salt); if (CL) TH.vase(f, 0.24, 0, 0.06, salt + 2, { h: 0.15 }); TH.mug(f, -0.22, 0, 0.24, salt + 1); if (CL === 0) f.stand({ lathe: "bottle", seg: 8 }, 0.24, 0, 0.05, 0.06, 0.2, 0.06, 0xa8322a); }
      }
      if (CL === 1) isle();
      // a tall larder where there is wall for it, a bin by the back door
      const cb = put(r, outer, r.d1 - 0.6, 0.9, 0.5, 0.6, { noWin: true });
      if (cb && plan.tier !== "poor") kit("wardrobe", cb, { len: 0.9, h: 2.05, deep: 0.5, tone: { wood: body } });
      const bn = put(r, outer, r.d1 - 0.35, 0.36, 0.36, 0.3) || put(r, "front", null, 0.36, 0.36, 0.3); if (bn) FP.bin(pp(bn), CL ? 0xb7bcc0 : 0x4a4f55);
      for (const w of [outer, "front", "back"]) { const W = wallOf(r, w), a = (W.lo + W.hi) / 2; if (clearOf(r, w, a, 0.5)) { FP.wallClock(wp(r, w), a, 2.02, 0.32, look.wood); break; } }
      warm(r);
      lightAt(r, (r.d0 + r.d1) / 2, inFrom(r, inner, 1.25), { kind: CL === 2 ? "can" : CL ? "dome" : "dome", r: 4.8, i: 0.55 }); if (r.d1 - r.d0 > 4.2 && CL === 2) for (const e of [-1, 1]) lightAt(r, (r.d0 + r.d1) / 2 + e * 1.6, inFrom(r, inner, 1.25), { kind: "can", r: 3.6, i: 0.35 });
    };

    const R_dining = function (r) {
      const dc = (r.d0 + r.d1) / 2, tc = (r.t0 + r.t1) / 2, dp = r.d1 - r.d0, wd = r.t1 - r.t0;
      const alongD = dp > wd, room = Math.max(dp, wd);
      const len = clamp(room - 2.0, 1.2, plan.tier === "rich" ? 2.6 : 2.0);
      const tb = tableSet(r, dc, tc, len, 0.95, len >= 1.9 ? 6 : 4, alongD, true);
      if (tb) {
        atTable(tb, true);
        lightAt(r, tb.d, tb.t, { kind: CL === 2 ? "chandelier" : "pendant", over: true, r: 4.8, i: 0.65 });
        rug(tb.d, tb.t, Math.min(dp - 0.5, tb.along ? tb.len + 1.3 : 2.4), Math.min(wd - 0.5, tb.along ? 2.4 : tb.len + 1.3), look.rug, CL === 2 ? "persian" : null);
        layTable(fp(tb.d, tb.t, tb.along ? 0 : 1, tb.along ? 1 : 0, fy + 0.74), tb.len, 0.95, tb.len >= 1.9 ? 3 : 2, tb.side);
      } else lightAt(r, dc, tc, { kind: "dome" });
      if (estate && wd >= 7 && dp >= 6.4) {
        // Serve drinks from the wall by the kitchen. No bottles across the
        // windows, and no counter between the dining table and garden.
        const w = "front", side = outerOf(r);
        const bar = put(r,w,inFrom(r,side,2.15),2.26,2.76,.48,{ noWin:true });
        if (bar) {
          const m = F.P(r.d0+.02,bar.a);
          estate.homeBar(B,m.x,m.z,bar.yaw,2.2);
          for (const e of [-1,1]) {
            const p = F.P(r.d0+2.47,bar.a+.52*e);
            B.furn("stool",p.x,p.z,F.yaw(-1,0),{ tone });
          }
        }
      }
      if (CL === 2 && wd >= 3.8 && dp >= 3.8) hearth(r, ["front", "back"]);
      const sb = put(r, innerOf(r), dc, 1.6, 0.48, 0.6) || put(r, "back", null, 1.6, 0.48, 0.6, { noWin: true, tall: 1.2 });
      if (sb) { kit("credenza", sb, { len: 1.6, h: 0.88, deep: 0.46, style: "both", tone: TC }); onBoard(pp(sb, fy + 0.88), 1.6, salt + 6, true); if (coin(r, 2, 0.5) || !mirror(r, sb.wall, sb.a, fy + 1.66, 0.9, CL === 2 ? 1.0 : 0.9)) art(r, sb.wall, sb.a, fy + 1.66, 1.1, 0.76, 4); }
      // the good plates behind glass, and what is on the other walls
      const dr = CL ? put(r, OPP[innerOf(r)], null, 1.05, 0.42, 0.55, { noWin: true }) || put(r, "back", null, 1.05, 0.42, 0.55, { noWin: true }) : null; if (dr) FP.dresser(pp(dr), 1.05, look.wood, salt);
      for (const w of ["front", "back", "lo", "hi"]) { const W = wallOf(r, w); if (sb && w === sb.wall || dr && w === dr.wall) continue; if (art(r, w, (W.lo + W.hi) / 2, fy + 1.66, CL === 2 ? 0.7 : 0.8, CL === 2 ? 0.95 : 0.58, w.length * 5)) break; }
      plantAt(r, "back", r.t0 + 0.42, true, 8) || plantAt(r, "back", r.t1 - 0.42, true, 8); warm(r);
    };
    // a table laid: n places a side of a table `len` long, the flowers or the bowl in the middle, candles in a rich house
    const layTable = function (f, len, deep, n, side) {
      if (CL === 2) { f.put({ round: 0.002 }, 0, 0.004, 0, len * 0.72, 0.008, 0.3, 0xe9e0c8, { mat: "uph" }); for (const e of [-1, 1]) if (len > 1.5) TH.candle(f, e * 0.36, 0.008, 0, 0.32, 0xc9cdd1); TH.vase(f, 0, 0.008, 0, salt + 4, { h: 0.17 }); }
      else if (CL) { f.put({ round: 0.002 }, 0, 0.003, 0, len * 0.55, 0.006, 0.32, FP.mixHex(look.accent, 0xf0e8d8, 0.4), { mat: "uph" }); if (coin({ d0: len, t0: 1 }, 5, 0.5)) TH.bowl(f, 0, 0.006, 0, salt); else TH.vase(f, 0, 0.006, 0, salt + 4, { h: 0.2 }); TH.candle(f, 0.3, 0.006, 0.02, 0.2); }
      else TH.bowl(f, 0, 0, 0, salt);
      if (!CL) return; const step = len / n; for (const e of side ? [-side] : [-1, 1]) for (let i = 0; i < n; i++) { const g = f.at(-len / 2 + step * (i + 0.5), e * (deep / 2 - 0.19), e > 0 ? Math.PI : 0); TH.place(g, 0, 0, 0, CL === 2); }
    };

    // a pedestal desk (f: its middle on the floor, +z the visitor's side): drawers to the worker, panels to the room, a leather top at 0.74
    const pedestalDesk = function (f, L, wood) {
      const FK = CBZ.forms, G = { mat: "grain" }, g = f.at(0, 0, Math.PI), pw = 0.42, px = L / 2 - 0.25, dk = shade(wood, 0.72);
      for (const e of [-1, 1]) {
        f.put({ round: 0.004 }, e * px, 0.385, 0, pw, 0.63, 0.7, wood, G); f(e * px, 0.035, 0, pw - 0.04, 0.07, 0.66, dk, G);
        for (let i = 0; i < 3; i++) FP.front(g, e * px, [0.2, 0.405, 0.6][i], 0.35, pw - 0.03, [0.23, 0.17, 0.17][i], wood, { style: CL === 2 ? "raised" : "slab", pull: "knob", metal: 0xb08d4e, mat: "grain" });
        f.form(FK.panel(pw - 0.02, 0.6, 0.016, { rail: 0.06, deep: 0.01, bev: 0.012, raise: true }), e * px, 0.385, 0.35, wood, G);
      }
      f.form(FK.panel(L - 0.94, 0.5, 0.02, { rail: 0.07, deep: 0.01, bev: 0.012, raise: true }), 0, 0.44, 0.24, wood, G);
      FP.front(g, 0, 0.64, 0.33, L - 0.96, 0.1, wood, { style: "slab", pull: "knob", metal: 0xb08d4e, mat: "grain" });
      f.put({ round: 0.01 }, 0, 0.72, 0, L, 0.04, 0.8, wood, G); f.put({ round: 0.001 }, 0, 0.7405, -0.02, L - 0.3, 0.003, 0.52, CL === 2 ? 0x2c4a3c : 0x5a3026, { mat: "uph" });
      f.solid(-L / 2, L / 2, -0.4, 0.4, 0.74);
    };
    const R_study = function (r) {
      const outer = outerOf(r), inn = innerOf(r), dw = r.d1 - r.d0, tw = r.t1 - r.t0, d = (r.d0 + r.d1) / 2, t = (r.t0 + r.t1) / 2, S = outer === "hi" ? 1 : -1, salon = estate && dw >= 6.4 && tw >= 6.4;
      // what lies on a desk (f on its top, +z away from the worker)
      const dress = function (f, w) {
        const lp = f.P(w * 0.36, 0.12), q = f.P(0, -0.04); FP.tableLamp(B, lp.x, lp.z, f.fy, { rect: loc(r), shade: CL === 2 ? 0x1f5a3c : look.shade }); FP.drawLaptop(B, q.x, q.z, f.fy, f.yaw + Math.PI);
        TH.books(f, -w * 0.35, 0, 0.1, salt); TH.mug(f, w * 0.22, 0, -0.12, salt); f.stand({ lathe: "mug", seg: 8 }, -w * 0.19, 0, 0.2, 0.075, 0.1, 0.075, 0x33312e); for (let i = 0; i < 3; i++) f.tube([[-w * 0.19, 0.03, 0.2], [-w * 0.19 - 0.02 + i * 0.02, 0.17, 0.21 - i * 0.01]], 0.0035, [0xd9a441, 0x2f4a6b, 0x23211f][i], { seg: 4 });
        if (w > 1.6) { TH.photo(f, w * 0.2, 0, 0.24, salt + 3); f.put({ round: 0.001 }, -w * 0.22, 0.004, -0.14, 0.21, 0.005, 0.29, 0xf2eee2, { turn: 0.16 }); }
      };
      // a room with the floor for it: a pedestal desk out on the rug, whoever works there with the outer wall behind him and the door before him.
      // Else a writing table at the back window, looking out
      let own = false;
      if (CL && !salon && dw >= 3.7 && tw >= 3.7) {
        const L = CL === 2 ? 1.8 : 1.55, two = tw >= 4.6, st = two ? 2.3 : 1.75, c = t + S * (two ? 0 : 0.1);
        if (island(r, d, c, L + 0.1, st)) {
          own = true; const dt = c + S * (two ? 0 : -0.35), f = fp(d, dt, 0, -S), ch = F.P(d, dt + S * 0.68);
          rug(d, c, Math.min(dw - 0.9, L + 1.3), Math.min(tw - 0.9, st + 0.7), look.rug, CL === 2 ? "persian" : null); pedestalDesk(f, L, look.wood); dress(fp(d, dt, 0, -S, fy + 0.742), L);
          B.furn("taskChair", ch.x, ch.z, F.yaw(0, -S), { tone: Object.assign({}, TC, { cloth: CL === 2 ? 0x4a2a20 : look.second }) });
          if (two) for (const e of CL === 2 ? [-1, 1] : [0.6]) { const v = F.P(d + e * 0.45, dt - S * 0.84); B.furn("chair", v.x, v.z, F.yaw(-e * 0.18, S), { style: "uph", tone: Object.assign({}, TC, { cloth: look.second }) }); }
          const wb = f.P(-L / 2 - 0.02, -0.62); TH.basket(FP.pen(B, wb.x, wb.z, 0, { y: fy }), 0, 0, 0, 0.26, 0.3);
        }
      }
      if (!own) {
        const dk = put(r, "back", outer === "hi" ? r.t1 - 1.3 : r.t0 + 1.3, 1.5, 0.72, 0.95, { chair: true }) || put(r, outer, d, 1.5, 0.72, 0.95, { chair: true });
        if (dk) { const p = F.P(dk.d, dk.t); B.furn("desk", p.x, p.z, F.yaw(-dk.dd, -dk.dt), { len: 1.5, deep: 0.7, style: "home", tone: TC }); dress(fp(dk.d, dk.t, -dk.dd, -dk.dt, fy + 0.74), 1.5); }
      }
      // books on every wall that has the length for them
      const bh = Math.min(CL === 2 ? 2.4 : 2.05, ceil - fy - 0.28); let cases = CL === 2 ? 5 : CL && !CBZ.forms.low ? 3 : CL ? 2 : 1;
      for (const q of [[outer, r.d0 + 0.9], [outer, r.d1 - 0.8], [inn, null], ["front", null], ["back", null]]) { if (!cases) break; const b1 = put(r, q[0], q[1], 1.1, 0.36, 0.5, { noWin: true }); if (b1) { bookcase(r, b1, 1.1, bh); cases--; } }
      const ac = put(r, "front", outer === "hi" ? r.t1 - 0.9 : r.t0 + 0.9, 0.95, 0.92, 0.5) || CL && put(r, "back", outer === "hi" ? r.t1 - 0.9 : r.t0 + 0.9, 0.95, 0.92, 0.5);
      if (ac) {
        kit("armchair", ac, { style: "wing", tone: Object.assign({}, TC, { cloth: look.second }) }); const lp = at(r, ac.wall, ac.a + (outer === "hi" ? -0.75 : 0.75), 0.3); floorLamp(r, lp.d, lp.t, { r: 2.8, i: 0.45 });
        const o = at(r, ac.wall, ac.a, 1.34), Q = { d0: o.d - 0.3, d1: o.d + 0.3, t0: o.t - 0.3, t1: o.t + 0.3 }; if (CL && free(r, Q)) { r._keep.push(Q); FP.ottoman(fp(o.d, o.t, ac.dd, ac.dt), 0.56, look.second, look.wood); }
      }
      // a low cabinet: the printer and the post on it, a picture over it; a globe; a plant
      if (CL) for (const w of [inn, "front", "back", outer]) {
        const c = put(r, w, null, 1.2, 0.42, 0.5, { noWin: true }); if (!c) continue;
        kit("credenza", c, { len: 1.2, h: 0.78, deep: 0.4, n: 2, tone: TC }); const f = pp(c, fy + 0.78);
        f.put({ round: 0.02 }, -0.28, 0.08, 0, 0.42, 0.16, 0.32, 0xe4e3df); f.put({ round: 0.003 }, -0.28, 0.163, -0.02, 0.36, 0.008, 0.24, 0x2a2c30); f.put({ round: 0.002 }, -0.28, 0.045, 0.19, 0.24, 0.008, 0.1, 0xf6f4ee); f.put({ round: 0.002 }, -0.13, 0.13, 0.161, 0.07, 0.03, 0.004, 0x22303a);
        TH.vase(f, 0.36, 0, -0.02, salt + 4); TH.mags(f, 0.12, 0, 0.02, salt); art(r, w, c.a, fy + 1.6, 0.8, 0.6, 31); break;
      }
      if (CL) for (const w of ["back", "front"]) { if (plantAt(r, w, S > 0 ? r.t1 - 0.45 : r.t0 + 0.45, true, 9) || plantAt(r, w, S > 0 ? r.t0 + 0.45 : r.t1 - 0.45, true, 9)) break; }
      if (CL === 2) for (const w of ["front", "back"]) {
        const c = at(r, w, S > 0 ? r.t0 + 0.5 : r.t1 - 0.5, 0.42), Q = { d0: c.d - 0.28, d1: c.d + 0.28, t0: c.t - 0.28, t1: c.t + 0.28 }; if (!free(r, Q)) continue; r._keep.push(Q);
        const f = fp(c.d, c.t, 0, -S), ring = []; for (let i = 0; i <= 10; i++) { const a = -1.1 + i * 0.334; ring.push([Math.sin(a) * 0.21, 0.88 - Math.cos(a) * 0.21, 0]); }
        f.stand({ lathe: "stick", seg: 12 }, 0, 0, 0, 0.36, 0.68, 0.36, look.wood, { mat: "grain" }); f.put({ lathe: "orb", seg: 14 }, 0, 0.88, 0, 0.38, 0.38, 0.38, 0x6e93a4); f.tube(ring, 0.008, 0xb08d4e, { seg: 5 }); f.solid(-0.18, 0.18, -0.18, 0.18, 1.05); break;
      }
      if (salon && island(r,d,t,3.5,3.5)) {
        const c = F.P(d,t);
        rug(d,t,3.82,4.44,look.rug);
        if (H(plan.ox,plan.oz,0x570) < .48) {
          estate.grandPiano(B,c.x,c.z,F.yaw(-1,0));
        } else {
          estate.poolTable(B,c.x,c.z,F.yaw(1,0),pick([0x246658,0x324c69,0x7a3c35],17));
          const rack = put(r,inn,d,.9,.2,.55,{ noWin:true });
          if (rack) {
            const q = F.P(rack.a,inFrom(r,rack.wall,.025));
            estate.cueRack(B,q.x,q.z,rack.yaw);
          }
        }
      } else if (!own) rug(d,t,Math.min(2.4, dw - 1.2), Math.min(2.0, tw - 1.2), look.rug);
      for (const w of [inn, "front", outer, "back"]) { const W = wallOf(r, w); if (art(r, w, (W.lo + W.hi) / 2, fy + 1.64, 0.8, 0.6, 31)) break; }
      warm(r); lightAt(r,d,t,{ kind: CL === 2 ? "chandelier" : "dome" });
    };
    const R_bed = function (r, idx) {
      const outer = outerOf(r), inner = OPP[outer];
      const dp = r.d1 - r.d0, wd = r.t1 - r.t0;
      const small = Math.min(dp, wd) < 2.9;
      const wide0 = small ? 0.95 : (r.master ? T.bedW : Math.min(1.4, T.bedW));
      let wide = wide0;
      const L = 2.05, duvet = r.master ? look.linen : pick(DUVETS[CL], 20 + idx), warmT = FP.mixHex(duvet, 0xf0e8d8, 0.55);
      const ownSpot = plan.spots.wardrobe && plan.spots.wardrobe.room === r;
      // the head on a wall with no window behind it, the outside one first; a narrow room turns the bed to its end wall
      let head = outer, P = null, ns = true;
      const tryBed = function (w, withNs, dark) {
        const W = wallOf(r, w);
        return put(r, w, (W.lo + W.hi) / 2, wide + (withNs ? 1.0 : 0.1), L + 0.16, 0.55, { gap: 0, noWin: dark, tall: 1.12 });
      };
      // (first where it leaves the way round its foot, then a narrower one there, then anywhere)
      for (const go of [[true, wide0, true], [true, wide0], [true, Math.min(wide0, 1.35)], [true, 0.95], [false, wide0]]) {
        if (P) break;
        r._whole = go[0]; wide = go[1]; ns = true; head = outer; const dk = !!go[2];
        if (wd >= L + 1.3) P = tryBed(outer, true, dk) || (dk ? null : tryBed(outer, false, dk));
        if (P && P.R && (P.R.d1 - P.R.d0 < wide + 0.6 || P.R.t1 - P.R.t0 < wide + 0.6)) ns = false;
        if (!P) { for (const w of dk ? [inner, "back", "front"] : ["back", "front", outer, inner]) { P = tryBed(w, true, dk); if (P) { head = w; break; } } }
        if (!P) { ns = false; for (const w of ["back", outer, "front", inner]) { P = tryBed(w, false, dk); if (P) { head = w; break; } } }
      }
      r._whole = false;
      let bedRec = null;
      if (P) {
        const W = wallOf(r, head);
        const c = at(r, head, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t), sty = wide < 1.2 && look.bed === "four" ? "panel" : r.master ? look.bed : pick([["metal", "panel"], ["panel", "metal", "uph"], ["uph", "panel"]][CL], 25 + idx);
        const bd = B.furn("bed", cp.x, cp.z, F.yaw(-W.dd, -W.dt), { len: L, wide: wide, style: sty, two: !!(r.master && HM && HM.n > 1), tone: Object.assign({}, TC, { duvet: duvet, pillow: r.master ? look.accent : warmT, head: sty === "uph" ? FP.mixHex(duvet, look.second, 0.5) : null }, CL && (r.master || idx % 2) ? { throw: r.master ? look.second : FP.mixHex(look.accent, 0xe8dfcc, 0.3) } : {}) });
        // A rebuilt floor owns a fresh anchor. Never reattach to a retired bed.
        r._bedRec = bd && bd.beds && bd.beds[0] || null;
        bedRec = r._bedRec || null;
        if (PP && r.master && bd && bd.beds) for (let i = 0; i < HM.n && i < bd.beds.length; i++) B.person(PP.spec(i, "bed", { x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bd.beds[i] }));
        // (a room that is not the big one: a child's, or whoever found no room in that bed)
        else if (PP && bedRec) { const i = nextBed(r); if (i >= 0) B.person(PP.spec(i, "bed", { x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bedRec })); }
        else if (bedRec && r.master && (HH || H(salt, 22, 0x9E1) < 0.5) && !owned)
          B.person({ x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bedRec, when: HH ? isAbed : "night", opts: holder(), after: after });
        B.loot(cp.x, cp.z, "mattress");
        if (ns) {
          for (const e of [-1, 1]) {
            const na = P.a + e * (wide / 2 + 0.3);
            if (na < W.lo + 0.24 || na > W.hi - 0.24) continue;
            if (plan.tier === "poor" && e > 0) continue;
            const n0 = at(r, head, na, 0.25);
            const ty = FP.nightstand(B, G, n0.d, n0.t, look.wood, W.dd, W.dt, { style: pick(["drawer", "open", "drawer"], 26 + idx) });
            const lq = F.P(n0.d, n0.t);
            FP.tableLamp(B, lq.x, lq.z, ty, { rect: loc(r), shade: look.shade });
            const f = fp(n0.d, n0.t, W.dd, W.dt, ty); if (e > 0) TH.books(f, -0.02, 0, 0.12, salt + idx, { n: 2 }); else TH.photo(f, 0.13, 0, 0.06, salt + idx);
          }
        }
        // a rug under its foot
        const f = at(r, head, P.a, 0.14 + L * 0.78), rs = Math.min(wide + 1.1, W.hi - W.lo - 0.4);
        if (W.d != null) rug(f.d, f.t, 1.7, rs, r.master ? null : duvet, r.master ? null : CL === 2 ? "lattice" : "bordered"); else rug(f.d, f.t, rs, 1.7, r.master ? null : duvet, r.master ? null : CL === 2 ? "lattice" : "bordered");
        if (sty !== "four") art(r, head, P.a, fy + (sty === "uph" || CL === 2 ? 1.78 : 1.68), Math.min(1.1, wide * 0.75), 0.62, 9 + idx);
        // a bench at its foot where the room is long enough
        if (CL && r.master) { const b0 = at(r, head, P.a, 0.14 + L + 0.32), Q = { d0: b0.d - (W.d != null ? 0.22 : 0.6), d1: b0.d + (W.d != null ? 0.22 : 0.6), t0: b0.t - (W.d != null ? 0.6 : 0.22), t1: b0.t + (W.d != null ? 0.6 : 0.22) }; if (free(r, Q) && !splits(r, Q)) { r._keep.push(Q); const q = F.P(b0.d, b0.t); FP.ottoman(FP.pen(B, q.x, q.z, F.yaw(W.dd, W.dt)), 1.15, look.second, look.wood); } }
      }
      // the wardrobe: in the closet nook (the main bedroom's is the owner's:
      // the house's own piece stands on the place city/realestate.js asks for)
      const wOpt = { len: 1.2, h: 2.1, deep: 0.6, tone: { wood: look.wood } };
      if (ownSpot) {
        const sp = plan.spots.wardrobe, p = F.P(sp.d, sp.t);
        if (B.furn("wardrobe", p.x, p.z, F.yaw(-sp.fd, -sp.ft), wOpt)) B.loot(p.x, p.z, "closet");
      } else if (r.alc && r.alc.t1 - r.alc.t0 >= 1.5) {
        const A = { d0: r.alc.d0, d1: r.alc.d1, t0: r.alc.t0, t1: r.alc.t1, alc: null, ext: {}, _keep: r._keep, doors: [] };
        const wp = put(A, "front", (A.t0 + A.t1) / 2, 1.2, 0.62, 0.3);
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      } else {
        const wp = put(r, inner, (r.d0 + r.d1) / 2 + 0.6, 1.2, 0.62, 0.6, { noWin: true }) || put(r, "front", null, 1.2, 0.62, 0.6, { noWin: true });
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      }
      // the closet nook: a rail of clothes on its outer end
      if (r.alc && r.alc.t1 - r.alc.t0 >= 2.4) {
        // a round rail across the nook on its brackets, clothes on hangers on
        // it (their shoulders across the rail), a shelf over it
        const a = r.alc, e = outer === "hi" ? a.t1 : a.t0, sg = outer === "hi" ? -1 : 1, dm = (a.d0 + a.d1) / 2;
        const rl = a.d1 - a.d0 - 0.1, rp = F.P(dm, e + sg * 0.3), along = dirL(1, 0), across = dirL(0, 1);
        B.box(rp.x, fy + 1.74, rp.z, rl, 0.026, 0.026, 0xc9cdd1, { shape: "hcyl", seg: 8, yaw: Math.abs(along.x) > 0.5 ? 0 : Math.PI / 2 });
        for (const e2 of [-1, 1]) hb(dm + e2 * (rl / 2 + 0.02), fy + 1.74, e + sg * 0.3, 0.03, 0.08, 0.06, 0xc9cdd1);
        const nG = Math.max(4, Math.min(11, Math.floor(rl / 0.1)));
        for (let q = 0; q < nG; q++) {
          if (H(salt, q, 0xC10) < 0.18) continue;                                     // a gap on the rail
          const gp = F.P(a.d0 + 0.16 + q * ((a.d1 - a.d0 - 0.32) / Math.max(1, nG - 1)), e + sg * 0.3);
          FP.garment(B, gp.x, fy + 1.74, gp.z, across.x, across.z, [0xe9e4d8, 0x3f5064, 0x8a3a38, 0x5f6b5a, 0x23262b, 0xc9a36a, 0x7a6f84][(q * 3 + salt) % 7], { len: 0.62 + H(salt, q, 0xC11) * 0.3 });
        }
        const sh = fp(dm, e + sg * 0.22, 0, sg, fy + 1.98); sh.put({ round: 0.004 }, 0, 0.0, 0, a.d1 - a.d0 - 0.04, 0.03, 0.42, look.wood, { mat: "grain" }); for (let i = 0; i < Math.floor(rl / 0.42); i++) { sh.put({ round: 0.006 }, -rl / 2 + 0.24 + i * 0.42, 0.015 + 0.09, 0.02, 0.34, 0.18, 0.28, [0xd9cdb4, 0x6f7f8c, 0xb58a58][(i + salt) % 3]); sh.put({ round: 0.006 }, -rl / 2 + 0.24 + i * 0.42, 0.015 + 0.19, 0.02, 0.35, 0.03, 0.29, [0xc9bda2, 0x5f6f7c, 0xa57a48][(i + salt) % 3]); }
        for (let i = 0; i < Math.min(4, Math.floor(rl / 0.28)); i++) { const p = F.P(a.d0 + 0.2 + i * 0.28, e + sg * 0.28), nv = dirL(0, sg); FP.shoes(B, p.x, fy, p.z, nv.x, nv.z, [0x2a2420, 0xe6e2da, 0x6a3a22, 0x7a2f2c][i]); }
      }
      // a chest of drawers on the inside wall, a mirror over it
      if (!small) {
        const cd = put(r, inner, (r.d0 + r.d1) / 2, 1.1, 0.46, 0.6) || put(r, "front", null, 1.1, 0.46, 0.6, { noWin: true, tall: 1.1 });
        if (cd) {
          kit("credenza", cd, { len: 1.1, h: 0.86, deep: 0.46, n: 2, rows: 3, style: "drawers", tone: TC });
          const f = pp(cd, fy + 0.86); if (CL) mirror(r, cd.wall, cd.a, fy + 1.55, 0.75, 0.95); else art(r, cd.wall, cd.a, fy + 1.55, 0.45, 0.35, idx);
          TH.photo(f, -0.4, 0, 0.02, salt + idx * 3); TH.jar(f, 0.36, 0, -0.05, 0.12, pick(FP.GLAZE, 27 + idx)); f.stand({ lathe: "bottle", seg: 8 }, 0.24, 0, 0.02, 0.045, 0.12, 0.045, 0xd9b48a); f.stand({ lathe: "bottle", seg: 8 }, 0.17, 0, -0.06, 0.05, 0.09, 0.05, 0x9fb4bd); if (CL) TH.books(f, -0.12, 0, 0, salt + idx, { n: 2 });
        }
      }
      // a second bedroom is somebody's: a desk at the window, or a child's things
      const kid = !r.master && PP && PP.kids > 0 && idx <= PP.kids;
      if (!r.master && !small && plan.tier !== "poor") {
        const dk = put(r, "back", null, 1.2, 0.66, 0.9, { chair: true }) || put(r, "front", null, 1.2, 0.66, 0.9, { chair: true });
        if (dk) { const p = F.P(dk.d, dk.t), yaw = F.yaw(-dk.dd, -dk.dt), f = FP.pen(B, p.x, p.z, yaw + Math.PI, { y: fy + 0.74 }); B.furn("desk", p.x, p.z, yaw, { len: 1.2, deep: 0.62, style: "home", tone: TC }); FP.drawLaptop(B, p.x, p.z, fy + 0.74, yaw + Math.PI); TH.books(f, -0.42, 0, -0.08, idx); const q = f.P(0.44, -0.12); FP.tableLamp(B, q.x, q.z, fy + 0.74, { rect: loc(r), h: 0.42 }); }
        const bc = put(r, inner, null, 0.8, 0.34, 0.5, { noWin: true }); bookcase(r, bc, 0.8, kid ? 1.1 : 1.8, { base: 0 }); if (bc && kid) FP.toys(pp(bc, fy + 1.1), salt + idx);
        if (kid) { const q = at(r, inner, (r.d0 + r.d1) / 2 + 0.7, 0.55); if (free(r, { d0: q.d - 0.35, d1: q.d + 0.35, t0: q.t - 0.35, t1: q.t + 0.35 })) FP.toyBox(fp(q.d, q.t, 1, 0), salt); }
      } else if (r.master && CL) { const ac = put(r, "back", null, 0.95, 0.92, 0.5) || put(r, "front", null, 0.95, 0.92, 0.5); if (ac) { kit("armchair", ac, { style: CL === 2 ? "wing" : null, tone: Object.assign({}, TC, { cloth: look.second }) }); const q = at(r, ac.wall, ac.a + 0.72, 0.3); floorLamp(r, q.d, q.t, { r: 2.6, i: 0.4 }); } }
      if (estate && wd >= 7 && dp >= 4.7) {
        const dc = (r.d0+r.d1)/2, tc = (r.t0+r.t1)/2;
        if (r.master) {
          // Wardrobes are on an unbroken partition, leaving the owner's
          // own interactive closet and stash anchors available.
          const run = put(r,"back",tc,2.52,.65,.75,{ noWin:true }) || put(r,inner,dc,2.52,.65,.75,{ noWin:true });
          if (run) {
            const q = at(r,run.wall,run.a,.02), p = F.P(q.d,q.t);
            estate.wardrobeBays(B,p.x,p.z,run.yaw,2.45);
          }
          if (island(r,dc,tc,2.06,.93)) {
            const c = F.P(dc,tc);
            estate.dressIsland(B,c.x,c.z,F.yaw(0,1),1.94);
            rug(dc,tc,2.8,1.72,shade(look.rug,.75));
          }
        } else if ((idx+k)%2) {
          // A reading nook, with both seats facing the table.
          sittingPair(r,dc,inFrom(r,outer,4.88),null);
        } else {
          // The guest room has its own little lounge facing the partition.
          const t = inFrom(r,outer,wd*.54);
          if (island(r,dc,t,2.08,2.22)) {
            const e = outer === "hi" ? -1 : 1, p = F.P(dc,t-e*.55), q = F.P(dc,t+e*.55);
            B.furn("sofa",p.x,p.z,F.yaw(0,e),{ len:1.97,tone });
            B.furn("coffee",q.x,q.z,F.yaw(0,e),{ len:1.1,deep:.55,tone });
            rug(dc,t,2.58,2.38);
          }
        }
        const pc = put(r,outer,r.d1-.58,.82,.75,.22);
        if (pc) FP.plant(B,pc.x,pc.z,fy,true,salt+idx);
      }
      if (plan.tier === "poor") {
        // a heap of clothes on the floor
        const hp = at(r, inner, (r.d0 + r.d1) / 2 - 0.9, 0.5);
        if (free(r, { d0: hp.d - 0.3, d1: hp.d + 0.3, t0: hp.t - 0.3, t1: hp.t + 0.3 })) { hb(hp.d, fy + 0.04, hp.t, 0.55, 0.08, 0.45, 0x4a5a7a); hb(hp.d + 0.08, fy + 0.1, hp.t - 0.05, 0.36, 0.06, 0.3, 0x2a2a2e); hb(hp.d - 0.1, fy + 0.14, hp.t + 0.04, 0.26, 0.04, 0.22, 0xb8b0a0); }
      }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light === "pendant" ? "dome" : T.light, r: 4.6, i: 0.55 });
    };

    // a WC against wall w of room r at `a` along it, a basin likewise
    const MET = CL === 2 ? 0xb8924a : 0xcdd2d6, TOWEL = pick([[0x8fa0a6, 0xa86a4a, 0x9a9a72], [0x5f7f8c, 0xd8b06a, 0x8fa189, 0xc97a5a], [0xf0e9dc, 0x3f5a50, 0x2f4256]][CL], 28);
    const wcOn = function (r, w, a) {
      const W = wallOf(r, w), p = at(r, w, a, 0.012), P = F.P(p.d, p.t);
      FP.wc(B, P.x, P.z, F.yaw(W.dd, W.dt), { lid: H(salt, 5, 0x7C1) < 0.3, high: CL === 2 && ceil - fy > 2.5 && !winsOn(r, w).some(function (q) { return q.a1 > a - 0.3 && q.a0 < a + 0.4; }), seat: CL === 2 ? 0x5a3a24 : null });
      const c = at(r, w, a, 0.34);
      r._keep.push({ d0: c.d - 0.45, d1: c.d + 0.45, t0: c.t - 0.45, t1: c.t + 0.45 });
      const R = F.R(c.d - 0.22, c.d + 0.22, c.t - 0.22, c.t + 0.22);
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.42);
      // the paper beside it, on whichever hand has wall
      const s = a + 0.5 < W.hi ? 1 : -1; FP.paper(wp(r, w).at(a + s * 0.36, 0.012), 0, 0.7);
      FP.vent(wp(r, w), a - s * 0.42, 0.26, 0.2, 0.12, 0xf0eee8);
    };
    const vanityOn = function (r, w, a, wide) {
      const W = wallOf(r, w), f = wp(r, w).at(a, 0.012), P = f.P(0, 0), vw = wide || 0.6, kind = CL === 0 ? "pedestal" : vw < 0.72 && coin(r, 12, 0.35) ? "pedestal" : coin(r, 13, 0.3) && CL === 1 ? "wash" : "cabinet";
      if (kind === "cabinet" && vw >= 1.5) { FP.basin(f, -vw / 4, vw / 2, plan.tier, { kind: kind, seed: salt }); FP.basin(f, vw / 4, vw / 2, plan.tier, { kind: kind, seed: salt, col: null }); } else FP.basin(f, 0, vw, plan.tier, { kind: kind, seed: salt });
      const wide2 = vw >= 1.5 ? [-vw / 4, vw / 4] : [0];
      if (!winsOn(r, w).some(function (q) { return q.a1 > a - vw / 2 && q.a0 < a + vw / 2; })) for (const x of wide2) {
        if (CL === 0) { FP.mirrorCab(f, x, 1.55, 0.46, 0.56, 0xcdd2d6); }
        else if (CL === 2 || coin(r, 14, 0.5)) { FP.mirror(f, x, 1.56, Math.min(vw / wide2.length - 0.06, 0.8), 0.86, { frame: CL === 2 ? "gilt" : pick(["round", "wood", "none"], 29), z: 0 }); if (CL === 2) for (const e of [-1, 1]) FP.sconce(f, x + e * Math.min(0.5, vw / wide2.length / 2), 1.62, MET, 0xf6efdc, { r: 1.8, i: 0.25, rect: loc(r) }); else FP.barLight(f, x, 2.08, 0.42, MET); }
        else FP.mirrorCab(f, x, 1.56, Math.min(vw - 0.04, 0.7), 0.68, MET);
      }
      { const lp = f.P(0, 0.3); B.lamp(lp.x, lp.z, fy + 1.95, { r: 2.0, i: 0.32, color: 0xfff1d6, rect: loc(r) }); }
      B.loot(P.x, P.z, "medicine");
      const c = at(r, w, a, 0.24), hw = Math.max(0.45, vw / 2 + 0.05), isD = W.d != null;
      r._keep.push({ d0: c.d - (isD ? 0.45 : hw), d1: c.d + (isD ? 0.45 : hw), t0: c.t - (isD ? hw : 0.45), t1: c.t + (isD ? hw : 0.45) });
      const R = F.R(c.d - (isD ? 0.24 : vw / 2 + 0.02), c.d + (isD ? 0.24 : vw / 2 + 0.02), c.t - (isD ? vw / 2 + 0.02 : 0.24), c.t + (isD ? vw / 2 + 0.02 : 0.24));
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.86);
    };
    // tile on up a wall over a bath or a shower, from the dado's cap to `top`, a hair proud of what is under it
    const tileUp = function (r, w, a0, a1, top) {
      const Q = face(r, w), W = wallOf(r, w), lo = Math.max(W.lo, a0), hi = Math.min(W.hi, a1), N = finish(r); if (hi - lo < 0.05) return; const u = Q.to(lo), v = Q.to(hi);
      FP.wall(B, Q.axis, Q.at + Q.side * 0.009, Math.min(u, v), Math.max(u, v), Q.side, fy + (N.h || 0), Math.min(top == null ? fy + 2.2 : top, ceil - 0.02), N.mat, N.tint, winsOn(r, w).map(function (q) { const a = Q.to(q.a0), b = Q.to(q.a1); return { a0: Math.min(a, b) - CW - 0.03, a1: Math.max(a, b) + CW + 0.03, y0: q.y0 - 0.1, y1: q.y1 + CW + 0.02 }; }));
    };
    const showerAt = function (r, far, corner, sw, open) {      // corner: which end of the wall `far` it stands at (-1 | 1)
      const W = wallOf(r, far), a = corner < 0 ? W.lo : W.hi, p = at(r, far, a, 0), m = wp(r, far).at(a, 0.012);
      // (a pen whose +x runs from the corner along the wall)
      const f = corner < 0 ? m : FP.penAt(B, F, p.d + W.dd * 0.012, p.t + W.dt * 0.012, W.dd, W.dt, W.d != null ? 0 : -1, W.d != null ? -1 : 0);
      FP.shower(f.at(0.012, 0), sw, sw, { open: open, metal: MET });
      const side = W.d != null ? (corner < 0 ? "lo" : "hi") : corner < 0 ? "front" : "back", d0 = inFrom(r, far, 0), d1 = inFrom(r, far, sw + 0.06);
      tileUp(r, far, corner < 0 ? W.lo : W.hi - sw - 0.06, corner < 0 ? W.lo + sw + 0.06 : W.hi); tileUp(r, side, Math.min(d0, d1), Math.max(d0, d1));
      const c0 = at(r, far, a, 0), c1 = at(r, far, a - corner * (sw + 0.03), sw + 0.05);
      r._keep.push({ d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) });
    };
    // a towel rail near `pref` on wall w, or on the next that has 0.2 of bare wall either side of it
    const towels = function (r, w, pref, ladder) {
      const L = ladder ? 0.46 : 0.55, hw = L / 2 + 0.2;
      for (const v of [w].concat(["lo", "hi", "front", "back"].filter(function (q) { return q !== w; }))) {
        const W = wallOf(r, v), c0 = v === w ? pref : (W.lo + W.hi) / 2;
        for (let i = 0; i < 40; i++) {
          const a = c0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.1; if (a - hw < W.lo || a + hw > W.hi) continue;
          if (winsOn(r, v).some(function (q) { return q.a1 > a - hw && q.a0 < a + hw; }) || r.doors.some(function (q) { return q.wall === v && Math.abs(q.a - a) < q.w / 2 + hw; })) continue;
          const p = at(r, v, a - hw, 0.01), q = at(r, v, a + hw, 0.16), R = { d0: Math.min(p.d, q.d), d1: Math.max(p.d, q.d), t0: Math.min(p.t, q.t), t1: Math.max(p.t, q.t) };
          if (r._keep.some(function (k2) { return !k2.bath && !k2.way && hit(R, k2); })) continue;
          r._keep.push(R); FP.towelRail(wp(r, v).at(a, 0.012), 0, 1.16, L, TOWEL, ladder ? "ladder" : null, MET); return;
        }
      }
    };
    const R_bath = function (r) {
      /* A BATH ONE WALKS THROUGH has a second door, and the tub stood across it. It is read from the door that leaves a bath
         (or else a shower) its corner; then each thing slides along its wall, or goes to the next, until it is off every door's floor. */
      const many = r.doors.length > 1, utility = r.type === "wc";
      const boxOn = function (w, a0, a1, o0, o1) { const p = at(r, w, a0, o0), q = at(r, w, a1, o1); return { d0: Math.min(p.d, q.d), d1: Math.max(p.d, q.d), t0: Math.min(p.t, q.t), t1: Math.max(p.t, q.t) }; };
      const stood = function (R) { return free(r, R) && !splits(r, R); };
      const layOf = function (dr, turn) {
        const dw = dr.wall, Wd = wallOf(r, dw), sideLo = dw === "front" || dw === "back" ? "lo" : "front", side = (dr.a - Wd.lo) <= (Wd.hi - dr.a) !== !!turn;
        return { dr: dr, sideLo: sideLo, leafW: side ? sideLo : OPP[sideLo], Wd: Wd, tub: Math.min(1.7, Wd.hi - Wd.lo - 0.06) };
      };
      let Y = layOf(r.doors[0] || { wall: "front", a: (r.t0 + r.t1) / 2, w: 0.78 }), noTub = false, noShower = false;
      if (many) {
        const all = []; for (const q of r.doors) all.push(layOf(q), layOf(q, true));
        const corner = function (L, len, dp) { const w = OPP[L.dr.wall], end = L.leafW === L.sideLo; return stood(end ? boxOn(w, L.Wd.hi - len, L.Wd.hi, 0, dp) : boxOn(w, L.Wd.lo, L.Wd.lo + len, 0, dp)); };
        const T = utility ? null : all.find(function (L) { return L.Wd.hi - L.Wd.lo >= 1.55 && L.Wd.deep >= 2.3 && corner(L, L.tub + 0.06, 0.8); });
        const S = T || utility ? null : all.find(function (L) { return L.Wd.hi - L.Wd.lo >= 1.5 && L.Wd.deep >= 1.7 && corner(L, 0.95, 0.95); });
        noTub = !T; noShower = !S; Y = T || S || Y;
      }
      const seek = function (walls, a, hw, dp) {
        if (!many) return { w: walls[0], a: a };
        for (const w of walls) { const W = wallOf(r, w), c0 = w === walls[0] ? a : (W.lo + W.hi) / 2; for (let i = 0; i < 80; i++) { const c = c0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.1; if (c - hw >= W.lo - 0.01 && c + hw <= W.hi + 0.01 && stood(boxOn(w, c - hw, c + hw, 0, dp))) return { w: w, a: c }; } }
        return null;
      };
      const dr = Y.dr, dw = dr.wall, far = OPP[dw], Wd = Y.Wd;
      const depth = Wd.deep, width = Wd.hi - Wd.lo;
      // which side wall the open leaf lies on (the door is hung by it)
      const sideLo = Y.sideLo, leafW = Y.leafW, otherW = OPP[leafW], tapE = leafW === sideLo ? 1 : -1;
      // THE BATH along the far wall, a shower over its tap end behind a screen or a curtain
      const tubL = Math.min(1.7, width - 0.06), hasTub = !utility && !noTub && width >= 1.55 && depth >= 2.3, mid = (Wd.lo + Wd.hi) / 2 - tapE * 0.1, stand = CL === 2 && width >= 2.2 && depth >= 3.4 && (!many || stood(boxOn(far, mid - tubL / 2 - 0.12, mid + tubL / 2 + 0.12, 0, 1.02)));
      if (hasTub) {
        const ac = leafW === sideLo ? Wd.hi - 0.03 - tubL / 2 : Wd.lo + 0.03 + tubL / 2, a = stand ? mid : ac;
        const clearW = !winsOn(r, otherW).some(function (q) { const e = inFrom(r, far, 0.4); return q.a1 > e - 0.2 && q.a0 < e + 0.2; });
        const f = wp(r, far);
        if (stand) { FP.tub(f, a, tubL, 0.78, { free: true, tap: tapE, metal: MET, claw: true, z: 0.62 }); const c = at(r, far, a, 0.62); r._keep.push(W_isD(far) ? { d0: Math.min(c.d - 0.4, r.d0 < c.d - 0.6 ? c.d - 0.4 : r.d0), d1: c.d + 0.4, t0: c.t - tubL / 2 - 0.12, t1: c.t + tubL / 2 + 0.12 } : { d0: c.d - tubL / 2 - 0.12, d1: c.d + tubL / 2 + 0.12, t0: c.t - 0.4, t1: c.t + 0.4 }); }
        else {
          const sh = clearW;
          FP.tub(f.at(ac, 0.012), 0, tubL, 0.75, { tap: tapE, metal: MET, shower: sh, wall: 0.03, screen: sh && CL > 0, rail: sh && CL === 0 ? look.curtain : null, panel: CL === 1 && coin(r, 15, 0.5) ? TRIM : null });
          tileUp(r, far, ac - tubL / 2 - 0.05, ac + tubL / 2 + 0.05); const e0 = inFrom(r, far, 0), e1 = inFrom(r, far, 0.82); tileUp(r, otherW, Math.min(e0, e1), Math.max(e0, e1)); if (width - tubL < 0.2) tileUp(r, leafW, Math.min(e0, e1), Math.max(e0, e1));
          const c0 = at(r, far, ac - tubL / 2, 0), c1 = at(r, far, ac + tubL / 2, 0.76);
          r._keep.push({ d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) });
        }
        // a mat before it
        const m = at(r, far, a, stand ? 1.42 : 1.08);
        if (W_isD(far)) mat(m.d, m.t, 0.5, 0.8, TOWEL); else mat(m.d, m.t, 0.8, 0.5, TOWEL);
      }
      // (0.7 of floor along it: nothing tall stands between the door and the bath)
      const bathWay = hasTub ? (stand ? 1.02 : 0.76) + 0.7 : 0;
      if (hasTub) { const e0 = inFrom(r, far, 0.76), e1 = inFrom(r, far, bathWay); r._bath = Object.assign({ bath: true }, W_isD(far) ? { d0: Math.min(e0, e1), d1: Math.max(e0, e1), t0: r.t0, t1: r.t1 } : { d0: r.d0, d1: r.d1, t0: Math.min(e0, e1), t1: Math.max(e0, e1) }); }
      let hasShower = false;
      if (!hasTub && !utility && (!many || !noShower) && width >= 1.5 && depth >= 1.7) {
        // no room for a bath: a shower in the far corner away from the door
        hasShower = true; showerAt(r, far, leafW === sideLo ? 1 : -1, Math.min(0.92, width * 0.46), "z");
      }
      // the WC on the wall away from the door's leaf, the basin past the leaf
      const room = depth - (hasTub ? (stand ? 1.15 : 0.8) : hasShower ? 0.95 : 0.1);
      const wcX = clamp(room * 0.5, 0.8, room - 0.5);
      { const q = seek([otherW, leafW, dw, far], inFrom(r, dw, wcX), 0.42, 0.8); if (q) wcOn(r, q.w, q.a); }
      const vX = clamp(dr.w + 0.75, 1.2, room - 0.45), vMax = [0.6, 0.95, 1.6][CL], vw = clamp(2 * Math.min(vX - dr.w - 0.1, room - 0.02 - vX), 0.56, vMax);
      if (many) { for (const v of [vw, 0.95, 0.6]) { if (v > vw) continue; const q = seek([leafW, otherW, dw, far], inFrom(r, dw, vX), v / 2 + 0.05, 0.75); if (q) { vanityOn(r, q.w, q.a, v); break; } } }
      else if (room >= 1.75) vanityOn(r, leafW, inFrom(r, dw, vX), vw);
      else vanityOn(r, otherW, inFrom(r, dw, clamp(wcX - 0.95, 0.4, room)));
      if (r._bath) r._keep.push(r._bath);
      // towels: over a warm rail in a house that has one
      towels(r, otherW, inFrom(r, dw, clamp(wcX + 0.95, 0.9, room - 0.3)), CL > 0 && coin(r, 16, 0.6));
      if (hasTub && !stand && room > 2.4) { const q = put(r, leafW, inFrom(r, dw, room - 0.9), 0.4, 0.4, 0.05); if (q) TH.basket(pp(q), 0, 0, 0, 0.36, 0.48); }
      if (utility || (depth > 3.5 && plan.tier !== "poor")) {
        // room to spare: the washing machine, a dryer by it, the linen and what washes it
        const two = utility ? put(r, leafW, inFrom(r, dw, room - 0.8), 1.28, 0.62, 0.5) : null, wm = two || put(r, leafW, inFrom(r, dw, room - 0.45), 0.64, 0.62, 0.5);
        if (wm) {
          const f = pp(wm); if (two) { FP.washer(f.at(-0.32, 0), 0); FP.washer(f.at(0.32, 0), 1); } else FP.washer(f, 0);
          if (utility && !winsOn(r, wm.wall).some(function (q) { return q.a1 > wm.a - 0.7 && q.a0 < wm.a + 0.7; })) { const q = wp(r, wm.wall).at(wm.a, 0.012); q.put({ round: 0.004 }, 0, 1.45, 0.14, two ? 1.24 : 0.7, 0.03, 0.26, look.wood, { mat: "grain" }); for (const e of [-1, 1]) q(e * (two ? 0.5 : 0.26), 1.37, 0.1, 0.025, 0.13, 0.2, 0x33312e); for (let i = 0; i < (two ? 5 : 3); i++) q.stand({ round: 0.02 }, (i - (two ? 2 : 1)) * 0.2, 1.465, 0.14, 0.13, 0.2 + 0.05 * (i % 2), 0.09, [0x3f7fb0, 0xe9e4d8, 0xd87a3a, 0x5f9a6a, 0xf0ede4][i]); }
        }
        const lc = put(r, otherW, inFrom(r, dw, room - 0.4), 0.7, 0.42, 0.5, { noWin: true });
        if (lc) kit("wardrobe", lc, { len: 0.7, h: 1.9, deep: 0.42, tone: { wood: 0xe9e6de } });
        if (utility) { const q = at(r, otherW, inFrom(r, dw, room - 1.3), 0.28); if (free(r, { d0: q.d - 0.24, d1: q.d + 0.24, t0: q.t - 0.24, t1: q.t + 0.24 })) TH.basket(fp(q.d, q.t, 1, 0), 0, 0, 0, 0.42, 0.52); }
      }
      if (estate && room >= 6.6 && width >= 2.25) {
        const bench = put(r,leafW,inFrom(r,dw,room-2.0),1.25,.52,.54);
        if (bench) FP.ottoman(pp(bench), 1.2, TOWEL, look.wood);
      }
      if (CL && plantAt) { const q = at(r, far, leafW === sideLo ? Wd.lo + 0.3 : Wd.hi - 0.3, 0.3), Q = { d0: q.d - 0.22, d1: q.d + 0.22, t0: q.t - 0.22, t1: q.t + 0.22 }; if (free(r, Q)) { const p = F.P(q.d, q.t); FP.plant(B, p.x, p.z, fy, false, salt); } }
      const c = at(r, dw, (Wd.lo + Wd.hi) / 2, depth * 0.45);
      lightAt(r, c.d, c.t, { kind: CL === 2 && depth > 3 ? "chandelier" : "dome", grand: false, r: 4.0, i: 0.72 });
    };
    function W_isD(w) { return w === "front" || w === "back"; }

    const R_store = function (r) {
      // wardrobes along the inside wall and a long mirror: a dressing room; or
      // shelves of cartons and tins: the room the house keeps its things in
      const inner = innerOf(r), dress0 = r.type === "dress";
      const n = Math.max(1, Math.min(4, Math.floor((r.d1 - r.d0 - 0.4) / 1.25)));
      for (let i = 0; i < n; i++) {
        const wx = put(r, inner, r.d0 + 0.75 + i * 1.25, 1.2, dress0 ? 0.6 : 0.42, 0.5);
        if (wx) { if (dress0) kit("wardrobe", wx, { len: 1.2, h: 2.1, deep: 0.6, tone: { wood: CL === 2 ? look.wood : 0xe9e6de } }); else FP.rack(pp(wx), 1.2, 1.9, 0.4, salt + i); }
      }
      const outer = OPP[inner];
      if (dress0) {
        const mp = put(r, outer, (r.d0 + r.d1) / 2, 0.8, 0.05, 0.6, { noWin: true });
        if (mp) FP.mirror(wp(r, outer), mp.a, 1.05, 0.72, 1.8, { frame: CL === 2 ? "gilt" : "wood" });
        const c = { d: (r.d0 + r.d1) / 2, t: (r.t0 + r.t1) / 2 }; if (island(r, c.d, c.t, 1.1, 0.5)) FP.ottoman(fp(c.d, c.t, 0, 1), 1.0, look.second, look.wood); else rug(c.d, c.t, Math.min(1.8, r.d1 - r.d0 - 1), Math.min(1.1, r.t1 - r.t0 - 0.9), look.rug);
      } else for (let q = 0; q < 4; q++) { const bp = put(r, outer, r.d0 + 0.6 + q * 0.75, 0.6, 0.5, 0.2, { noWin: true }); if (bp) boxes(pp(bp), salt + q); }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: dress0 ? "dome" : "bulb", r: 4.2, i: 0.55 });
    };

    const R_great = function (r) {
      // the cottage's one room: cooking on the bathroom's wall, a table by it,
      // the sofa under the front window facing the television on the back wall
      const s = plan.s, g = plan.g || {};
      const kSide = s > 0 ? "lo" : "hi", lSide = OPP[kSide];
      let ran = false;
      if (g.tD != null) {
        const a0 = s > 0 ? r.t0 + 0.08 : r.t1 - 0.08, a1 = s > 0 ? g.tD - 0.1 : g.tD + 0.1;
        if (Math.abs(a1 - a0) >= 1.9) ran = kitchenRun(r, "back", a0, a1);
      }
      if (!ran) ran = kitchenRun(r, kSide, r.d0 + 0.1, r.d1 - 0.1);
      const kc = s > 0 ? r.t0 + 1.7 : r.t1 - 1.7;
      const tb = tableSet(r, r.d0 + Math.min(1.25, (r.d1 - r.d0) * 0.36), kc, 1.0, 0.8, 2, false);
      if (tb) { lightAt(r, tb.d, tb.t, { kind: plan.tier === "poor" ? "bulb" : "pendant", over: true, r: 3.8, i: 0.58 }); TH.bowl(pp({ x: tb.x, z: tb.z, yaw: 0 }, fy + 0.74), 0, 0, 0, salt); }
      const lc = s > 0 ? (0.9 + r.t1) / 2 : (r.t0 - 0.9) / 2;
      const sofaLen = Math.min(T.sofa, Math.abs((s > 0 ? r.t1 : r.t0) - (s > 0 ? 0.9 : -0.9)) - 0.5);
      const tv = put(r, "back", lc, Math.max(1.2, T.tv), 0.42, 0.5);
      const sofa = sofaLen >= 1.5 ? put(r, "front", tv ? tv.a : lc, sofaLen, 0.9, 0.8) : null;
      if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, Math.max(1.2, T.tv), { wood: look.wood });
      if (sofa) {
        kit("sofa", sofa, { len: sofaLen, style: look.sofaStyle, tone: TC });
        const ct = at(r, "front", sofa.a, 0.02 + 0.9 + 0.5), cp = F.P(ct.d, ct.t), cl = Math.min(1.1, sofaLen - 0.6);
        B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: cl, deep: 0.5, tone: TC }); onTable(FP.pen(B, cp.x, cp.z, sofa.yaw, { y: fy + 0.4 }), cl, salt);
        rug(ct.d, ct.t, 2.1, sofaLen + 0.4, look.rug); const le = at(r, "front", sofa.a + (s > 0 ? 1 : -1) * (sofaLen / 2 + 0.3), 0.3); floorLamp(r, le.d, le.t);
      }
      const ac = put(r, lSide, r.d0 + (r.d1 - r.d0) * 0.5, 0.95, 0.92, 0.4);
      if (ac && plan.tier !== "poor") kit("armchair", ac, { tone: Object.assign({}, TC, { cloth: look.second }) });
      if (coin(r, 17, 0.4)) hearth(r, [lSide], CL === 0 ? { style: "brick" } : null); else { const bc = put(r, lSide, r.d1 - 0.8, 0.9, 0.36, 0.5, { noWin: true }); bookcase(r, bc, 0.9, 1.8); }
      plantAt(r, "back", s > 0 ? r.t1 - 0.45 : r.t0 + 0.45, true, 2); for (const w of [lSide, "front", "back"]) { const W = wallOf(r, w); if (art(r, w, (W.lo + W.hi) / 2, fy + 1.6, 0.7, 0.5, 3)) break; } warm(r);
      lightAt(r, (r.d0 + r.d1) / 2, lc, { drop: 0.45, r: 5.2 });
      if (r.d0 < 0.1) {
        // compact cottage with no separate foyer wall: define a clear entry
        // vestibule zone right inside the front door (mat, coats, shoes)
        mat(0.45, 0, 0.5, 0.9);
        const cc = pick(FP.COATS, 13);
        const hSide = s > 0 ? -1.3 : 1.3;
        if (clearOf(r, "front", hSide, 0.6)) {
          coatRail(r, "front", hSide, fy + 1.72, 0.56, 3, [{ col: cc }]);
          shoePair(r, "front", hSide, 0.2, 0x2a2420);
        }
      }
    };
    /* ---- ROOMS OFF A CORRIDOR (house_plan.js lodging: the inn, the
       flophouse, the bunkhouse, the flats) -------------------------------- */
    const sideOf = function (r) { const sd = r.sd || 1; return { sd: sd, outer: sd > 0 ? "hi" : "lo", spine: sd > 0 ? "lo" : "hi" }; };
    // a bed: its head on wall w at P (from put), drawn and filed; nightstands where they fit
    const bedAt = function (r, w, P, L, wide, ns, idx, duvet) {
      const W = wallOf(r, w);
      const c = at(r, w, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t);
      const bd = B.furn("bed", cp.x, cp.z, F.yaw(-W.dd, -W.dt), { len: L, wide: wide, style: pick(CL ? ["panel", "uph", "metal"] : ["metal", "panel"], 25 + (plan.use === "inn" ? 0 : idx)), tone: Object.assign({}, TC, { duvet: duvet, pillow: FP.mixHex(duvet, 0xf0e8d8, 0.5) }, CL ? { throw: look.second } : {}) });
      if (bd && bd.beds && bd.beds[0]) r._bedRec = r._bedRec || bd.beds[0];
      B.loot(cp.x, cp.z, "mattress");
      if (ns) for (const e of ns) {
        const na = P.a + e * (wide / 2 + 0.3);
        if (na < W.lo + 0.24 || na > W.hi - 0.24) continue;
        const n0 = at(r, w, na, 0.25);
        const ty = FP.nightstand(B, G, n0.d, n0.t, look.wood, W.dd, W.dt);
        const lq = F.P(n0.d, n0.t);
        FP.tableLamp(B, lq.x, lq.z, ty, { rect: loc(r), shade: look.shade });
      }
      return { c: c, x: cp.x, z: cp.z, yaw: F.yaw(-W.dd, -W.dt) };
    };
    const R_corridor = function (r) {
      const len = r.d1 - r.d0;
      const S = plan.stair, walk = S ? (S.open > 0 ? [S.lane[1], r.t1] : [r.t0, S.lane[0]]) : [r.t0, r.t1];
      const wc = (walk[0] + walk[1]) / 2, ww = walk[1] - walk[0];
      // a runner down the walk, a light every three metres
      rug(len / 2 + 0.2, wc, len - 1.0, Math.min(0.95, ww - 0.4), look.rug, "bordered");
      const nL = Math.max(2, Math.round(len / 3));
      for (let i = 0; i < nL; i++) lightAt(r, r.d0 + len * (i + 0.5) / nL, wc, { kind: "dome", r: 3.6, i: 0.5 });
      if (k === 0) {
        mat(0.42, 0, 0.6, 1.1, 0x6a5a48);
        if (plan.use === "inn") {
          for (const w of S ? [S.open > 0 ? "hi" : "lo"] : ["lo", "hi"]) { const q = put(r, w, 1.8, 1.1, 0.42, 0.95); if (q) { kit("bench", q, { len: 1.1, tone: { wood: look.wood } }); art(r, w, q.a, fy + 1.6, 0.7, 0.5, 6); break; } }
        }
        // Flat blocks (Dock Row Flats, Quay Flats, etc.): dress the front of the
        // ground-floor corridor as a real apartment entrance lobby (mailboxes,
        // door-entry panel, notice board) instead of a bare blank hallway.
        if (plan.use === "flats" && CBZ.homeProps) {
          const mbWall = S && S.open > 0 ? "hi" : "lo";
          const nbWall = OPP[mbWall];
          const pM = at(r, mbWall, 1.2, 0.02), qM = F.P(pM.d, pM.t), yM = yawOf(mbWall);
          const pE = at(r, mbWall, 0.34, 0.02), qE = F.P(pE.d, pE.t);
          try { CBZ.homeProps.mailboxes(B, qM.x, qM.z, yM, 3, 3); } catch (e) {}
          try { CBZ.homeProps.entryPanel(B, qE.x, qE.z, yM); } catch (e) {}
          if (!S) {
            const pN = at(r, nbWall, 1.15, 0.02), qN = F.P(pN.d, pN.t);
            try { CBZ.homeProps.noticeBoard(B, qN.x, qN.z, yawOf(nbWall), 1.0, 5); } catch (e) {}
          }
        }
      }
      // the number by every door (a brass plate on the corridor side)
      for (const dr of r.doors) {
        if (dr.w > 1.2) continue;
        const wl = dr.wall, pa = dr.a + dr.w / 2 + 0.16;
        { const f = wp(r, wl); f.put({ round: 0.004 }, pa + 0.06, 1.5, 0.019, 0.11, 0.075, 0.012, plan.use === "flats" ? 0x2a2a2a : 0xb99347); }
      }
      // a plant at the corridor's far end, an extinguisher on the wall by the stair
      const pe = F.P(r.d1 - 0.4, wc);
      if (ww > 1.4) FP.plant(B, pe.x, pe.z, fy, true, salt + k);
      const exW = S && S.open > 0 ? "hi" : "lo";
      for (let ed = Math.min(r.d1 - 1.0, (S ? S.dT : 3) + 0.6); ed > 0.8; ed -= 0.35) {
        const ex = at(r, exW, ed, 0.09);
        if (!free(r, { d0: ed - 0.2, d1: ed + 0.2, t0: ex.t - 0.15, t1: ex.t + 0.15 })) continue;
        { const f = wp(r, exW); f.stand({ cyl: 1, seg: 12 }, ed, 0.72, 0.1, 0.15, 0.42, 0.15, 0xb3221c); f.put({ lathe: "dome", seg: 12, form: CBZ.forms.flip(CBZ.forms.pose(CBZ.forms.shape({ lathe: "dome", seg: 12 }, 0.15, 0.06, 0.15), Math.PI, 0, 0)) }, ed, 1.17, 0.1, 1, 1, 1, 0xb3221c); f.post(ed, 1.22, 0.1, 0.035, 0.06, 0x222222); f.put({ round: 0.004 }, ed, 1.265, 0.13, 0.025, 0.02, 0.13, 0x222222); f.tube([[ed + 0.02, 1.22, 0.1], [ed + 0.1, 1.16, 0.12], [ed + 0.095, 0.86, 0.14]], 0.01, 0x1a1a1a, { seg: 5 }); f(ed, 0.95, 0.018, 0.05, 0.4, 0.012, 0x6a6e72); f.put({ round: 0.002 }, ed, 1.52, 0.016, 0.16, 0.16, 0.004, 0xb3221c); }
        break;
      }
    };
    const R_office = function (r) {
      const O = sideOf(r), hatch = r.doors.filter(function (d) { return d.hatch; })[0];
      if (!hatch) return;
      // THE COUNTER: across the hatch, just inside it, with a lift flap at the
      // far end for the clerk; a bell and the register on it
      const FL = 0.94;                                       // (as wide as a room door: a body is 0.76, and at 0.62 nobody got behind his own counter)
      const cL = hatch.w - FL, ca = hatch.a - FL / 2;
      const W = wallOf(r, O.spine);
      const p0 = at(r, O.spine, ca, 0.3);
      if (W.d == null) {
        const cf = fp(p0.d, p0.t, 0, -O.sd), n = Math.max(2, Math.round(cL / 0.6)); cf(0, 0.5, 0, cL, 1.0, 0.54, shade(look.wood, 0.9), { mat: "grain" });
        for (let i = 0; i < n; i++) cf.form(CBZ.forms.panel(cL / n - 0.01, 0.84, 0.018, { rail: 0.075, deep: 0.01, bev: 0.012, raise: true }), -cL / 2 + (i + 0.5) * cL / n, 0.54, 0.27, look.wood, { mat: "grain" });
        cf.put({ round: 0.014 }, 0, 1.025, -0.02, cL + 0.08, 0.045, 0.68, shade(look.wood, 0.7), { mat: "grain" }); cf(0, 0.06, 0.29, cL, 0.12, 0.02, shade(look.wood, 0.6), { mat: "grain" });
        cf.stand({ lathe: "disc", seg: 12 }, 0.25, 1.048, 0.12, 0.1, 0.02, 0.1, 0x3a3430); cf.stand({ lathe: "dome", seg: 12, form: CBZ.forms.pose(CBZ.forms.shape({ lathe: "dome", seg: 12 }, 0.09, 0.045, 0.09), Math.PI, 0, 0) }, 0.25, 1.09, 0.12, 1, 0.045, 1, 0xc9a34a);        // the bell
        cf.put({ round: 0.004 }, -0.3, 1.06, 0, 0.36, 0.026, 0.25, 0x5a2a22); for (const e of [-1, 1]) cf.put({ round: 0.004 }, -0.3 + e * 0.088, 1.076, 0, 0.17, 0.012, 0.23, 0xf2eee2); { const lp = cf.P(-cL / 2 + 0.2, -0.05); FP.tableLamp(B, lp.x, lp.z, fy + 1.048, { rect: loc(r), shade: 0x1f5a3c, h: 0.42 }); }          // the register, a lamp
        hb(hatch.a + hatch.w / 2 - 0.045, fy + 1.03 + (FL - 0.08) / 2, p0.t, 0.045, FL - 0.08, 0.62, shade(look.wood, 0.7), { mat: "grain" });    // the flap, lifted on its hinge against the jamb
        const R = F.R(p0.d - cL / 2, p0.d + cL / 2, Math.min(p0.t - 0.28, p0.t + 0.28), Math.max(p0.t - 0.28, p0.t + 0.28));
        B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 1.05);
        r._keep.push({ d0: p0.d - cL / 2 - 0.1, d1: hatch.a + hatch.w / 2 + 0.1, t0: Math.min(p0.t, p0.t + O.sd * 1.4), t1: Math.max(p0.t, p0.t + O.sd * 1.4) });
      }
      // the board of keys and the pigeonholes under it, where the clerk turns to them from the hatch: a hook, a number and a
      // brass-tagged key for every room there is, less the ones that are out; letters in some of the holes
      { const nums = []; plan.floors.forEach(function (f) { f.rooms.forEach(function (q) { if (q.type === "guest" && q.n != null) nums.push(q.n); }); });
        const n = clamp(nums.length, 6, 16), cols = Math.ceil(n / 2), BW = Math.max(0.9, cols * 0.15 + 0.12), q = put(r, "back", O.sd > 0 ? r.t0 + 1.5 : r.t1 - 1.5, BW + 0.1, 0.34, 0.6, { noWin: true }) || put(r, "front", null, BW + 0.1, 0.34, 0.6, { noWin: true });
        if (q) B.whole(function () {
          const f = wp(r, q.wall).at(q.a, 0.012), dk = shade(look.wood, 0.55); hung(r, q.wall, q.a, BW + 0.1);
          FP.wallClock(f, 0, 2.29, 0.28, 0x3a3430);
          f.form(CBZ.forms.panel(BW, 0.74, 0.03, { rail: 0.045, deep: 0.014, bev: 0.005 }), 0, 1.72, 0, look.wood, { mat: "grain" });
          for (let i = 0; i < n; i++) {
            const x = -BW / 2 + 0.06 + (i % cols + 0.5) * (BW - 0.12) / cols, y = 1.95 - Math.floor(i / cols) * 0.31;
            f(x, y + 0.045, 0.024, 0.06, 0.036, 0.004, 0xd8b45c); f(x, y, 0.036, 0.008, 0.008, 0.03, 0xb99347);
            if (H(salt, i, 0xB0A) < 0.72) { f(x, y - 0.05, 0.046, 0.016, 0.085, 0.004, 0xc9cdd1); f(x, y - 0.14, 0.046, 0.052, 0.1, 0.01, 0x8a1f1c); f(x, y - 0.14, 0.0515, 0.03, 0.036, 0.002, 0xf2e9d2); }
          }
          // the pigeonholes stand on a cupboard, a door to every two of them
          const hc = Math.max(4, Math.round(BW / 0.2)), hw = BW / hc; f(0, 0.36, 0.16, BW, 0.72, 0.32, shade(look.wood, 0.92), { mat: "grain" }); f(0, 0.735, 0.165, BW + 0.03, 0.03, 0.36, dk, { mat: "grain" });
          for (let i = 0; i < Math.round(hc / 2); i++) { const dw = BW / Math.round(hc / 2); f.form(CBZ.forms.panel(dw - 0.012, 0.62, 0.016, { rail: 0.05, deep: 0.008, bev: 0.008 }), -BW / 2 + (i + 0.5) * dw, 0.38, 0.32, look.wood, { mat: "grain" }); f(-BW / 2 + (i + 0.5) * dw + dw * 0.34, 0.44, 0.345, 0.02, 0.05, 0.016, 0xb99347); }
          f(0, 1.03, 0.02, BW, 0.56, 0.02, dk); for (let i = 0; i <= hc; i++) f(-BW / 2 + i * hw, 1.03, 0.12, 0.014, 0.56, 0.2, look.wood, { mat: "grain" }); for (let j = 0; j < 4; j++) f(0, 0.76 + j * 0.18, 0.12, BW, 0.012, 0.2, look.wood, { mat: "grain" });
          for (let i = 0; i < hc; i++) for (let j = 0; j < 3; j++) if (H(salt + i, j, 0xB0B) < 0.42) for (let e = 0; e < 2; e++) f(-BW / 2 + (i + 0.5) * hw + (e - 0.5) * 0.03, 0.775 + j * 0.18 + 0.055, 0.13 + e * 0.012, 0.012, 0.11, 0.15, e ? 0xe9e2cf : 0xd9cba6);
          f.solid(-BW / 2, BW / 2, 0, 0.34, 0.75);
        }); }
      // the clerk's desk and chair, a filing cabinet, a safe-coloured cash box
      const dk = put(r, O.outer, r.d0 + 0.72, 1.2, 0.62, 0.8, { chair: true });
      if (dk) { B.furn("desk", dk.x, dk.z, F.yaw(-dk.dd, -dk.dt), { len: 1.2, deep: 0.6, style: "home", tone: TC }); FP.tableLamp(B, F.P(dk.d, dk.t).x, F.P(dk.d, dk.t).z, fy + 0.745, { rect: loc(r) }); }
      // a filing cabinet, four drawers or, under a window, two (the back wall is the key board's)
      let fc = null, dr = 4;
      for (const q of [["back", 4], ["front", 4], [O.outer, 4], ["front", 2], [O.outer, 2], ["back", 2]]) { fc = put(r, q[0], O.sd > 0 ? r.t1 - 0.4 : r.t0 + 0.4, 0.48, 0.62, 0.5, { noWin: true, tall: q[1] > 2 ? 2 : 0.7 }); if (fc) { dr = q[1]; break; } }
      if (fc) { const f = pp(fc), h = dr * 0.32 + 0.02; f.put({ round: 0.006 }, 0, 0.02 + h / 2, -0.01, 0.46, h, 0.58, 0x7d8288); for (let q = 0; q < dr; q++) { f.put({ round: 0.005 }, 0, 0.19 + q * 0.32, 0.286, 0.43, 0.3, 0.016, 0x8a9096); f.put({ round: 0.004 }, 0, 0.27 + q * 0.32, 0.3, 0.11, 0.018, 0.014, 0xc6cbce); f(0, 0.22 + q * 0.32, 0.2955, 0.08, 0.035, 0.002, 0xf2eee2); } f.solid(-0.23, 0.23, -0.3, 0.29, h + 0.02); const g = pp(fc, fy + h + 0.02); if (dr < 4) { TH.vase(g, 0.08, 0, 0, salt); TH.books(g, -0.1, 0, 0.1, salt + 1, { n: 2 }); } else TH.basket(g, 0, 0, 0, 0.3, 0.2); }
      if (dk) { const f = pp(dk, fy + 0.74); TH.books(f, 0.42, 0, -0.1, salt, { n: 3 }); TH.mug(f, 0.12, 0, 0.12, salt); f.put({ round: 0.001 }, -0.14, 0.004, 0.06, 0.3, 0.005, 0.22, 0xf2eee2, { turn: 0.12 }); const wb = pp(dk).at(0.76, 0); TH.basket(wb, 0, 0, 0, 0.24, 0.28); }
      // a safe on its plinth
      const sf = put(r, "front", O.sd > 0 ? r.t1 - 0.45 : r.t0 + 0.45, 0.56, 0.52, 0.5, { noWin: true });
      if (sf) {
        const f = pp(sf); f(0, 0.04, 0, 0.54, 0.08, 0.48, 0x2a2c2e); f.put({ round: 0.012 }, 0, 0.44, 0, 0.52, 0.72, 0.46, 0x3d4a45); f.put({ round: 0.006 }, 0, 0.44, 0.236, 0.44, 0.62, 0.02, 0x47564f); f.disc(-0.02, 0.52, 0.262, 0.1, 0.03, 0xb9bec0); f.disc(-0.02, 0.52, 0.283, 0.05, 0.014, 0x2a2c2e);
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; f.tube([[0.12, 0.4, 0.262], [0.12 + Math.cos(a) * 0.055, 0.4 + Math.sin(a) * 0.055, 0.268]], 0.006, 0xb9bec0, { seg: 5 }); } f.solid(-0.27, 0.27, -0.24, 0.24, 0.8);
      }
      if (r.d1 - r.d0 > 2.2 && r.t1 - r.t0 > 2.4) rug((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2 + O.sd * 0.3, Math.min(1.8, r.d1 - r.d0 - 1), Math.min(1.2, r.t1 - r.t0 - 1.4), look.rug);
      // his chair for the slow hours, the town in a frame
      { const ac = put(r, "front", null, 0.8, 0.82, 0.6) || put(r, O.outer, null, 0.8, 0.82, 0.6); if (ac) kit("armchair", ac, { tone: Object.assign({}, TC, { cloth: look.second }) }); }
      for (const w of ["front", "back", O.outer]) { const W2 = wallOf(r, w); if (art(r, w, (W2.lo + W2.hi) / 2, fy + 1.62, 0.8, 0.56, 4)) break; }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "dome", r: 4.2, i: 0.6 });
    };
    /* WHAT ELSE A ROOM THAT IS LET HAS, on whatever wall is bare once the bed, the set and the wardrobe stand: a desk and its
       chair where no table went to the window, a basin and its glass where the bath is down the hall, a rack for the bag, pegs. */
    const letThings = function (r, head, tb) {
      const O = sideOf(r), W4 = ["front", "back", O.outer, O.spine], want = function (len, deep, front, o) { for (const w of W4) { const q = put(r, w, null, len, deep, front, o); if (q) return q; } return null; };
      if (!tb) {
        const q = want(1.0, 0.52, 0.75, { chair: true });
        if (q) {
          B.furn("desk", q.x, q.z, F.yaw(-q.dd, -q.dt), { len: 1.0, deep: 0.5, style: "home", tone: TC }); const f = pp(q, fy + 0.745);
          { const p = f.P(-0.36, -0.06); FP.tableLamp(B, p.x, p.z, fy + 0.745, { rect: loc(r), shade: look.shade, h: 0.38 }); } TH.mags(f, 0.14, 0, 0.02, salt + r.n); TH.glass(f, 0.4, 0, -0.1);
          art(r, q.wall, q.a, fy + 1.55, 0.62, 0.46, 5 + r.n);
        }
      }
      if (!r.ens && !r.endBath) { const q = want(0.66, 0.5, 0.6, { noWin: true }); if (q) { vanityOn(r, q.wall, q.a, 0.52); FP.towelRail(wp(r, q.wall), q.a + (q.a + 0.75 < wallOf(r, q.wall).hi ? 0.5 : -0.5), 1.05, 0.36, pick([0xf2efe6, 0xc9d3cf, 0xd8c9b4], 61)); } }
      { const q = want(0.66, 0.46, 0.5); if (q) FP.luggageRack(pp(q), shade(look.wood, 0.85)); }
      if (CBZ.deviceClass !== "phone") { const q = want(0.62, 0.06, 0.5, { noWin: true }); if (q) B.whole(function () { coatRail(r, q.wall, q.a, fy + 1.66, 0.56, 4, []); }); }
    };
    const R_guest = function (r, idx) {
      let inBed = null; r._bedRec = null;                     // (the floor may have stood here before, with another bed)
      const O = sideOf(r), L = 2.05, len = r.d1 - r.d0, zone = r.t1 - r.t0;
      // the entry's mouth into the bedroom stays clear
      if (r.alc) r._keep.push({ d0: r.alc.d0 + (r.ens === "a" ? 0.45 : 0), d1: r.alc.d1 - (r.ens === "z" ? 0.45 : 0), t0: O.sd > 0 ? r.t0 : r.t1 - 0.8, t1: O.sd > 0 ? r.t0 + 0.8 : r.t1, way: true });
      const wide = len >= 3.6 || r.master ? 1.5 : 1.35;
      // the bed's head on the wall behind the shower room, along the room
      const headW = r.ens === "z" || r.endBath === "z" ? "back" : "front";
      let head = null, P = null, ns = [-1, 1];
      for (const whole of [true, false]) {
        if (P) break;
        r._whole = whole; ns = [-1, 1]; head = null;
        if (len >= L + 0.16 + 0.75) {
          P = put(r, headW, null, wide + 1.0, L + 0.16, 0, { gap: 0 });
          if (!P) { P = put(r, headW, O.sd > 0 ? r.t1 : r.t0, wide + 0.5, L + 0.16, 0, { gap: 0 }); ns = [O.sd > 0 ? -1 : 1]; }
          if (P) head = headW;
        }
        if (!P && zone >= L + 0.16) { P = put(r, O.outer, null, wide + 0.5, L + 0.16, 0, { gap: 0 }); head = O.outer; ns = [1]; }
        if (!P && zone >= L + 0.16) { P = put(r, O.outer, null, wide + 0.1, L + 0.16, 0, { gap: 0 }); head = O.outer; ns = null; }
        if (!P) { P = put(r, OPP[headW], null, wide + 0.1, L + 0.16, 0, { gap: 0 }); head = OPP[headW]; ns = null; }
      }
      r._whole = false;
      if (P) {
        const bd = bedAt(r, head, P, L, wide, ns, idx, pick(DUVETS[CL], 30 + idx));
        art(r, head, P.a, fy + 1.72, Math.min(1.0, wide), 0.6, 9 + idx);
        if (plan.use === "inn" && plan.lot) inBed = bd;
        else if (plan.use === "flats" && roomer(r, 0, r._bedRec, bd, bd.yaw)) { /* (his) */ }
        else if (PP && r._bedRec) { const i = nextBed(r); if (i >= 0) B.person(PP.spec(i, "bed", { x: bd.x, z: bd.z, face: bd.yaw, bed: r._bedRec })); }
        else if (r._bedRec && !owned && H(salt, 40 + idx, 0x9E4) < 0.35) B.person({ x: bd.x, z: bd.z, face: bd.yaw, bed: r._bedRec, when: HH ? isAbed : "night", opts: { resident: true }, after: after });
        // the TV on a dresser across from the foot of the bed
        let tv = put(r, OPP[head], P.a, 1.1, 0.42, 0.4) || put(r, O.outer, null, 1.1, 0.42, 0.5);
        // (a narrow room has its head to the window and the door across: the set goes past the foot of the bed, on a side wall)
        for (const w of ["front", "back"]) if (!tv && w !== head) tv = put(r, w, O.sd > 0 ? r.t0 : r.t1, 1.1, 0.42, 0.5, { noWin: true });
        if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.1, { wood: look.wood });
        { const f = at(r, head, P.a, 0.14 + L * 0.78), W2 = wallOf(r, head); if (W2.d != null) rug(f.d, f.t, 1.5, wide + 0.9); else rug(f.d, f.t, wide + 0.9, 1.5); }
      }
      // a small table and a chair at the window
      const tb = put(r, O.outer, null, 0.75, 0.6, 0.55);
      if (tb) { B.furn("table", tb.x, tb.z, tb.yaw, { len: 0.75, deep: 0.6, seats: 1, tone: { wood: look.wood, cloth: look.sofa } }); const f = pp(tb, fy + 0.74); TH.mags(f, -0.1, 0, 0, salt + idx); TH.glass(f, 0.2, 0, 0.05); if (CL) TH.vase(f, 0.24, 0, -0.14, salt + idx, { h: 0.15 }); }
      warm(r);
      // the wardrobe in the entry, across from the shower room's door
      const own = plan.spots.wardrobe && plan.spots.wardrobe.room === r;
      const wOpt = { len: 1.0, h: 2.0, deep: 0.58, tone: { wood: look.wood } };
      if (own) { const sp = plan.spots.wardrobe, p = F.P(sp.d, sp.t); if (B.furn("wardrobe", p.x, p.z, F.yaw(-sp.fd, -sp.ft), Object.assign({}, wOpt, { len: 1.2 }))) B.loot(p.x, p.z, "closet"); }
      else if (r.alc) {
        const a = r.alc, far = r.ens === "a", dC = far ? a.d1 - 0.31 : a.d0 + 0.31, tC = (a.t0 + a.t1) / 2, p = F.P(dC, tC);
        if (a.d1 - a.d0 >= 1.5 && B.furn("wardrobe", p.x, p.z, F.yaw(far ? -1 : 1, 0), Object.assign({}, wOpt, { len: Math.min(1.0, a.t1 - a.t0 - 0.9) }))) B.loot(p.x, p.z, "closet");
      } else {
        let wp = put(r, OPP[head || "front"], null, 1.0, 0.58, 0.5, { noWin: true });
        for (const w of ["back", "front"]) if (!wp && plan.use === "inn" && w !== head) wp = put(r, w, O.sd > 0 ? r.t0 : r.t1, 1.0, 0.58, 0.5, { noWin: true });
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      }
      if (plan.use === "inn") letThings(r, head, tb);
      // coats by the door, a lamp in the entry
      if (r.alc) { const a = r.alc, p = F.P((a.d0 + a.d1) / 2, (a.t0 + a.t1) / 2); B.light(p.x, p.z, { kind: "can", r: 2.6, i: 0.45, rect: loc(a) }); }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: plan.tier === "poor" ? "bulb" : "dome", r: 4.2, i: 0.55 });
      if (inBed && !owned) lodge(r, idx, inBed);
    };
    /* WHO HAS THIS ROOM TONIGHT. One room of an inn is somebody's with a reason
       (city/motelnight.js, the neighbour of a motel's cheap room); in about one of
       three of the others a guest is asleep. The landlady's spare room is nobody's.
       At night a room with somebody in it is bolted: knock, or kick it in and he
       has something to say about it (city/fitout_plans.js, a tenant's ladder). */
    const lodge = function (r, idx, bd) {
      const MN = CBZ.cityMotelNight, lot = plan.lot, O = sideOf(r), sd = O.sd;
      if (CBZ.cityLodgingLets && CBZ.cityLodgingLets(plan) === r) return;
      const dr = (r.alcDoors || r.doors).filter(function (q) { return q.wall === O.spine && q.leaf; })[0]; if (!dr) return;
      const cy = Math.cos(fy0), sy = Math.sin(fy0), W = function (d, t) { const p = F.P(d, t); return { x: B.ox + p.x * cy + p.z * sy, z: B.oz - p.x * sy + p.z * cy }; };
      const ts = r.alc ? (sd > 0 ? r.alc.t0 : r.alc.t1) : sd > 0 ? r.t0 : r.t1, nl = dirL(0, -sd), nx = nl.x * cy + nl.z * sy, nz = -nl.x * sy + nl.z * cy;
      const c = W((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2), dp = W(dr.a, ts), rm = function (d, t) { const p = W(d, t), dx = p.x - c.x, dz = p.z - c.z; return [dx * nz - dz * nx, dx * nx + dz * nz]; };
      const door = (plan.doors || []).filter(function (q) { return q.label === "room " + r.n && Math.hypot(q.x - dp.x, q.z - dp.z) < 0.8; })[0] || null;
      const rec = { label: String(r.n), x: c.x, z: c.z, gy: y0, nx: nx, nz: nz, door: door, walk: W(dr.a, ts - sd * 0.75), site: lot, inn: true, sill: rm(dr.a, ts + sd * 0.65), via: r.alc ? rm(dr.a, (sd > 0 ? r.t0 : r.t1) + sd * 0.3) : null,
        bag: rm(bd.c.d, bd.c.t), bagY: 0.66 };
      rec.inside = function (q) {
        if (Math.abs((q.y || 0) - y0) > 1.8) return false; const dx = q.x - B.ox, dz = q.z - B.oz, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy, o = F.P(0, 0), ux = F.P(1, 0), ut = F.P(0, 1);
        const d = (lx - o.x) * (ux.x - o.x) + (lz - o.z) * (ux.z - o.z), t = (lx - o.x) * (ut.x - o.x) + (lz - o.z) * (ut.z - o.z), a = r.alc;
        return (d > r.d0 && d < r.d1 && t > r.t0 && t < r.t1) || !!(a && d > a.d0 && d < a.d1 && t > a.t0 && t < a.t1);
      };
      // clear floor to stand on, and to walk between: the far end first, then one within a few steps of it, then another
      const ok = function (d, t, m) { return free(r, { d0: d - m, d1: d + m, t0: t - m, t1: t + m }); }, clear = function (a, b) { const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.15); for (let i = 1; i < n; i++) if (!ok(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.2)) return false; return true; };
      const mouth = [dr.a, (sd > 0 ? r.t0 : r.t1) + sd * 0.3], cand = []; for (let d = r.d0 + 0.3; d <= r.d1 - 0.3; d += 0.2) for (let t = r.t0 + 0.3; t <= r.t1 - 0.3; t += 0.2) if (ok(d, t, 0.25)) cand.push([d, t]);
      const far = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      const reach = cand.filter(function (q) { return clear(mouth, q); }); if (!reach.length) reach.push(mouth);
      const p0 = reach.reduce(function (a, b) { return far(b, mouth) > far(a, mouth) ? b : a; }), p1 = reach.reduce(function (a, b) { return Math.abs(far(b, p0) - 1.3) < Math.abs(far(a, p0) - 1.3) && clear(b, p0) ? b : a; }, mouth), p2 = reach.reduce(function (a, b) { return far(b, p0) + far(b, p1) > far(a, p0) + far(a, p1) && clear(b, p1) && clear(b, p0) ? b : a; }, p1);
      const s0 = rm(p0[0], p0[1]), s1 = rm(p1[0], p1[1]), s2 = rm(p2[0], p2[1]); rec.spots = { couple: [[s0, s1], [s2, s1], [s0, s1]], bag: [[s0], [s1], [s2]], hiding: [[s0], [s1], [s0]] }; rec._pts = [mouth, p0, p1, p2];

      let I = MN ? MN.place(lot) : null;
      if (MN && (!I || I.plan !== plan)) I = MN.place(lot, { plan: plan, inn: true, any: true, lets: [], rooms: {}, labels: null, get next() {
        if (!this.labels) { const spare = CBZ.cityLodgingLets ? CBZ.cityLodgingLets(plan) : null; this.labels = []; for (const f of plan.floors) for (const q of f.rooms) if (q.type === "guest" && q !== spare) this.labels.push(String(q.n)); }
        const q = this.rooms[MN.pick(lot, this.labels)]; return q && q.alive() ? q : null; } });
      const bedRec = r._bedRec; rec.alive = function () { return !CBZ.propBeds || CBZ.propBeds.indexOf(bedRec) >= 0; };
      if (I) I.rooms[rec.label] = rec;
      const his = function () { return !!I && I.next === rec; }, dark = function () { return (CBZ.nightAmount == null ? 0 : CBZ.nightAmount) > 0.45; };
      let man = null; const HR = RS && RS.roomId ? RS.byId(RS.roomId("inn", B.ox, B.oz, k, fl.rooms.indexOf(r))) : null;
      if (HR && bedRec && FP.folk) {       // (who has the room these three nights: city/residents.js)
        const home = { room: true, id: door ? door.id : "", door: door, warned: false, x0: 0, x1: 0, z0: 0, z1: 0, y: y0, dx: dp.x, dz: dp.z, inX: -nx, inZ: -nz, inside: rec.inside }, Q = FP.folk(HR, home, { off: his }), S = Q.spec(0, "bed", { x: bd.x, z: bd.z, face: bd.yaw, bed: bedRec }), was = S.after;
        S.after = function (ped) { man = ped; was(ped); }; B.person(S); const U0 = Q.spec(0, "up", { x: F.P(p1[0], p1[1]).x, z: F.P(p1[0], p1[1]).z, face: bd.yaw }), w2 = U0.after; U0.after = function (ped) { man = ped; w2(ped); }; B.person(U0);
      } else if (!HR && bedRec && H(salt, 40 + idx, 0x9E4) < 0.35) {
        const home = { room: true, id: door ? door.id : "", door: door, warned: false, x0: 0, x1: 0, z0: 0, z1: 0, y: y0, dx: dp.x, dz: dp.z, inX: -nx, inZ: -nz, inside: rec.inside };
        B.person({ x: bd.x, z: bd.z, face: bd.yaw, bed: bedRec, when: function () { return dark() && !his(); }, opts: { resident: true, job: "guest" }, after: function (ped) { man = ped; if (FP.tenantIn) FP.tenantIn(ped, home); } });
      }
      if (door) {
        door.motelRoom = rec; door.noForce = false; door.lodger = function () { return man && !man.dead && man._propBed && dark() && !his() ? man : null; };
        door.free = function (d) { return !!d.forced || !(MN && MN.someone(d)); };
      }
    };
    // A SHOWER ROOM: a shower in the far corner away from the door's leaf,
    // the WC beside it (or on the leaf's wall past the leaf), a basin by the door
    const R_ensuite = function (r) {
      const dr = r.doors[0]; if (!dr) return;
      const dw = dr.wall, far = OPP[dw], Wd = wallOf(r, dw);
      const width = Wd.hi - Wd.lo, depth = Wd.deep;
      const sideLo = W_isD(dw) ? "lo" : "front", sideHi = OPP[sideLo];
      const leafW = (dr.a - Wd.lo) <= (Wd.hi - dr.a) ? sideLo : sideHi, otherW = OPP[leafW];
      const sw = width >= 1.55 ? 0.82 : 0.72;
      showerAt(r, far, leafW === sideLo ? 1 : -1, sw, "z");
      // the WC: on the far wall at the leaf's corner where there is width, else on the leaf's wall past the leaf
      if (width - sw >= 0.78) wcOn(r, far, leafW === sideLo ? Wd.lo + 0.42 : Wd.hi - 0.42);
      else wcOn(r, leafW, inFrom(r, dw, Math.max(dr.w + 0.32, depth - 0.42)));
      // the basin by the door on the other wall, with its mirror
      if (depth - sw >= 0.66) vanityOn(r, otherW, inFrom(r, dw, 0.36));
      towels(r, leafW, inFrom(r, dw, Math.min(depth - 0.35, dr.w + 0.38)));
      const c = at(r, dw, (Wd.lo + Wd.hi) / 2, depth * 0.5), cp = F.P(c.d, c.t);
      B.light(cp.x, cp.z, { kind: "dome", r: 2.8, i: 0.7, rect: loc(r) });
    };
    const R_cubicle = function (r, idx) {
      const O = sideOf(r), L = 1.95;
      // a single bed with its head on the window wall, a chair, a hook rail
      const P = put(r, O.outer, null, 0.95, L + 0.1, 0.5, { gap: 0 }) || put(r, "back", null, 0.95, L + 0.1, 0.5, { gap: 0 });
      if (P) bedAt(r, P.wall, P, L, 0.9, null, idx, pick([0x6a6a5a, 0x5a6a7a, 0x7a5a4a, 0x8a8a7a], 50 + idx));
      const ch = put(r, "front", null, 0.5, 0.5, 0.5);
      if (ch) B.furn("chair", ch.x, ch.z, ch.yaw, { style: "slat", tone: TC, frameCol: look.wood });
      const cs = put(r, "back", null, 0.6, 0.42, 0.5);
      if (cs) { kit("credenza", cs, { len: 0.6, h: 0.75, deep: 0.42, n: 1, rows: 3, style: "drawers", tone: { wood: 0x8a765e } }); const f = pp(cs, fy + 0.75); f.put({ round: 0.015 }, 0.1, 0.08, 0, 0.24, 0.15, 0.1, 0x6a3a2a); f.disc(0.05, 0.08, 0.052, 0.09, 0.006, 0xc9b48a); f.disc(0.17, 0.1, 0.053, 0.03, 0.01, 0xd9c08a); TH.mug(f, -0.18, 0, 0.06, salt + idx); }
      const hw = O.spine, ha = Math.max(r.d0 + 0.45, Math.min(r.d1 - 0.45, (r.d0 + r.d1) / 2 + 0.6));
      const cc = FP.COATS[(H(salt, idx, 0xC0B) * FP.COATS.length) | 0];
      coatRail(r, hw, ha, fy + 1.7, 0.6, 3, [{ col: cc }]);
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "bulb", r: 3.2, i: 0.5 });
    };
    // A BUNK BED: two frames on four corner posts, a ladder at the foot, a
    // guard rail on the top bunk; the lower bunk is a bed you can sleep in
    const bunk = function (r, w, P, idx) {
      const W = wallOf(r, w), L = 1.95, wd = 0.9;
      const c = at(r, w, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t), yaw = F.yaw(-W.dd, -W.dt);
      const bd = B.furn("bed", cp.x, cp.z, yaw, { len: L, wide: wd, tone: { linen: 0xe8e8ee, duvet: pick([0x5a6a4a, 0x4a5a6a, 0x7a4a3a], 60 + idx), frame: 0x3a3a3a } });
      if (bd && bd.beds && bd.beds[0] && !r._bedRec) r._bedRec = bd.beds[0];
      r._bunk = bd && bd.beds && bd.beds[0] ? { rec: bd.beds[0], x: cp.x, z: cp.z, yaw: yaw } : null;
      // (the pen: +z out from the wall along the bed, +x across it; the lower one is the kit's own bed)
      const f = wp(r, w).at(P.a, 0.14 + L / 2), STEEL = 0x3a3d40, ST = { seg: 7 }, b = L / 2 + 0.02, a = wd / 2 + 0.025, tb = function (p) { f.tube(p, 0.019, STEEL, ST); };
      for (const e of [-1, 1]) { tb([[-a, 0.01, e * b], [-a, 1.72, e * b], [-a + 0.08, 1.8, e * b], [a - 0.08, 1.8, e * b], [a, 1.72, e * b], [a, 0.01, e * b]]); for (const y of [1.1, 1.45]) f.tube([[-a, y, e * b], [a, y, e * b]], 0.013, STEEL, ST); for (let i = 1; i < 5; i++) f.tube([[-a + i * 2 * a / 5, 1.1, e * b], [-a + i * 2 * a / 5, 1.8, e * b]], 0.008, STEEL, { seg: 5 }); }
      for (const e of [-1, 1]) f.tube([[e * a, 1.1, -b], [e * a, 1.1, b]], 0.018, STEEL, ST); for (let i = 0; i < 9; i++) f(0, 1.115, -b + 0.12 + i * (2 * b - 0.24) / 8, 2 * a, 0.014, 0.05, 0xa58a62, { mat: "grain" });
      const bl = pick([0x6a4a3a, 0x3a4a5a, 0x5a5a4a], 70 + idx); f.put({ soft: 0.04, crown: 0.01 }, 0, 1.195, 0, wd - 0.04, 0.14, L - 0.06, 0xe4e0d4, { mat: "uph" }); f.put({ soft: 0.03, crown: 0.012 }, 0, 1.245, 0.2, wd, 0.1, L * 0.76, bl, { mat: "uph" }); f.put({ soft: 0.012, crown: 0.004 }, 0, 1.3, -L * 0.5 + 0.55, wd - 0.01, 0.03, 0.2, 0xe9e6dc, { mat: "uph" }); f.put({ pillow: 1 }, 0, 1.33, -L / 2 + 0.26, wd - 0.26, 0.13, 0.38, 0xf0eee6, { mat: "uph" });
      f.tube([[a, 1.1, -b + 0.5], [a, 1.5, -b + 0.5], [a, 1.55, -b + 0.56], [a, 1.55, b - 0.6], [a, 1.5, b - 0.54], [a, 1.1, b - 0.54]], 0.012, STEEL, ST);
      for (const q of [-1, 1]) f.tube([[a + 0.045, 0.02, b - 0.27 + q * 0.17], [a + 0.045, 1.12, b - 0.27 + q * 0.17], [a, 1.2, b - 0.27 + q * 0.17]], 0.013, STEEL, ST); for (let i = 0; i < 4; i++) f.tube([[a + 0.045, 0.3 + i * 0.25, b - 0.44], [a + 0.045, 0.3 + i * 0.25, b - 0.1]], 0.011, STEEL, { seg: 6 });
      B.loot(cp.x, cp.z, "mattress");
    };
    const R_bunks = function (r, idx) {
      const O = sideOf(r), L = 1.95;
      // bunks with their heads on the side walls (the room's partitions), lockers by the door
      let n = 0;
      for (const w of ["front", "back"]) {
        const W = wallOf(r, w), span = W.hi - W.lo;
        const m = Math.max(1, Math.min(2, Math.floor((span - 0.9) / 1.4)));
        for (let i = 0; i < m; i++) {
          const pref = O.sd > 0 ? W.hi - 0.6 - i * 1.4 : W.lo + 0.6 + i * 1.4;
          const P = put(r, w, pref, 1.05, L + 0.16, 0.55, { gap: 0 });
          if (P) { bunk(r, w, P, idx * 4 + n); if (n < 2 && r._bunk) roomer(r, n, r._bunk.rec, r._bunk, r._bunk.yaw); n++; }
        }
      }
      const lk = put(r, O.spine, null, 1.26, 0.5, 0.7, {});
      if (lk) kit("locker", lk, { n: 3 });
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "bulb", r: 4.2, i: 0.55 });
    };
    // the mess: the kitchen run on the room's back partition, a long table with benches
    const R_mess = function (r) {
      const O = sideOf(r);
      const W = wallOf(r, "back");
      const a0 = O.sd > 0 ? W.hi - 0.08 : W.lo + 0.08, a1 = O.sd > 0 ? W.lo + 1.0 : W.hi - 1.0;
      kitchenRun(r, "back", a0, a1);
      const len = r.d1 - r.d0;
      // (a narrow one has its table by the outside wall: in the middle it left half a metre on
      // either side of its chairs, and nobody got past it to the far end)
      const wide = r.t1 - r.t0, tc = wide >= 3.7 ? (r.t0 + r.t1) / 2 : outerOf(r) === "hi" ? r.t1 - 0.95 : r.t0 + 0.95;
      const tb = tableSet(r, r.d0 + (len - 0.7) * 0.45, tc, Math.min(2.4, len - 2.2), 0.85, 6, true);
      if (tb) { lightAt(r, tb.d, tb.t, { kind: "pendant", style: "cone", shade: 0x3f5a50, over: true, r: 4.2, i: 0.6 }); const f = fp(tb.d, tb.t, tb.along ? 0 : 1, tb.along ? 1 : 0, fy + 0.74); for (let i = 0; i < 3; i++) { TH.plate(f, (i - 1) * tb.len * 0.28, 0, 0.2 * (i % 2 ? 1 : -1), 0.24, 0xdfe3e0); TH.mug(f, (i - 1) * tb.len * 0.28 + 0.2, 0, 0.16 * (i % 2 ? 1 : -1), salt + i); } f.stand({ lathe: "bottle", seg: 8 }, 0.06, 0, 0, 0.06, 0.2, 0.06, 0xa8322a); f.stand({ lathe: "jar", seg: 8 }, -0.05, 0, 0.03, 0.045, 0.08, 0.045, 0xe9e6dc); }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "dome", r: 4.6, i: 0.5 });
    };
    // a flat's lobby: a mat, coats on a rail, a light
    const R_lobby = function (r) {
      const O = sideOf(r);
      const md = (r.d0 + r.d1) / 2;
      const m = at(r, O.spine, md, 0.32);
      mat(m.d, m.t, 0.85, 0.5);
      // (between the front door, in the middle of this wall, and the end wall)
      const wa = Math.max(r.d0 + 0.3, r.d1 - 0.29);
      const cc = FP.COATS[(H(salt, 17, 0xC0C) * FP.COATS.length) | 0];
      coatRail(r, O.spine, wa, fy + 1.72, 0.36, 1, [{ col: cc }]);
      shoePair(r, O.spine, Math.max(r.d0 + 0.3, wa - 0.04), 0.18, 0x2a2420);
      lightAt(r, md, (r.t0 + r.t1) / 2, { kind: "dome", r: 2.6, i: 0.5 });
    };
    // a flat's living room: the kitchen on the corridor wall, the table by it,
    // the sofa against the lobby wall facing the window, the TV at the window
    const R_flatliv = function (r, idx, studio) {
      const O = sideOf(r);
      kitchenRun(r, O.spine, r.d0 + 0.08, r.d1 - (studio ? 1.15 : 0.12));
      const tb = tableSet(r, r.d0 + 1.2, O.sd > 0 ? r.t0 + 1.6 : r.t1 - 1.6, 1.0, 0.75, 2, true);
      if (tb) { lightAt(r, tb.d, tb.t, { kind: CL ? "pendant" : "bulb", over: true, r: 3.4, i: 0.55 }); const f = pp({ x: tb.x, z: tb.z, yaw: tb.along ? F.yaw(0, 1) : F.yaw(1, 0) }, fy + 0.74); TH.bowl(f, 0, 0, 0, salt + idx); TH.mug(f, -0.24, 0, 0.12, salt + idx); }
      if (studio) {
        const P = put(r, "back", O.sd > 0 ? r.t1 - 1.0 : r.t0 + 1.0, 1.4 + 0.6, 2.05 + 0.16, 0.5, { gap: 0 }) || put(r, O.outer, null, 1.4 + 0.1, 2.05 + 0.16, 0.5, { gap: 0 });
        if (P) { r._bedRec = null; r._stood = null; const bd = bedAt(r, P.wall, P, 2.05, 1.4, [O.sd > 0 ? -1 : 1], idx, look.linen); roomer(r, 0, r._bedRec, bd, bd.yaw); }
        const ac = put(r, "front", O.sd > 0 ? r.t1 - 0.8 : r.t0 + 0.8, 0.95, 0.92, 0.5);
        if (ac) kit("armchair", ac, { tone: tone });
        const tv = put(r, O.outer, (r.d0 + r.d1) / 2, 1.2, 0.42, 0.6);
        if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.2, { wood: look.wood });
      } else {
        // (the way in passes between its end and the kitchen's front: 0.66 of units, 0.86 of floor)
        const sofaLen = Math.min(T.sofa, (r.t1 - r.t0) - 1.86);
        const sofa = sofaLen >= 1.5 ? put(r, "back", O.sd > 0 ? r.t1 - sofaLen / 2 - 0.3 : r.t0 + sofaLen / 2 + 0.3, sofaLen, 0.9, 0.9) : null;
        if (sofa) {
          kit("sofa", sofa, { len: sofaLen, style: look.sofaStyle, tone: tone });
          const ct = at(r, "back", sofa.a, 0.02 + 0.9 + 0.5), cp = F.P(ct.d, ct.t);
          B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: Math.min(1.1, sofaLen - 0.6), deep: 0.5, tone: tone }); onTable(FP.pen(B, cp.x, cp.z, sofa.yaw, { y: fy + 0.4 }), Math.min(1.1, sofaLen - 0.6), salt + idx);
          r._keep.push({ d0: ct.d - 0.35, d1: ct.d + 0.35, t0: ct.t - 0.6, t1: ct.t + 0.6 });
          rug(ct.d, ct.t, 1.7, sofaLen + 0.4, look.rug);
          const tv = put(r, "front", sofa.a, 1.3, 0.42, 0.5);
          if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.3, { wood: look.wood }); art(r, "back", sofa.a, fy + 1.66, 0.9, 0.6, 7 + idx);
          const le = at(r, "back", sofa.a + (O.sd > 0 ? 1 : -1) * (sofaLen / 2 + 0.28), 0.3); floorLamp(r, le.d, le.t);
        }
        const ac = put(r, O.outer, r.d0 + 1.0, 0.95, 0.92, 0.5);
        if (ac && plan.tier !== "poor") kit("armchair", ac, { tone: Object.assign({}, TC, { cloth: look.second }) });
      }
      { const bc = put(r, "front", null, 0.8, 0.36, 0.5, { noWin: true }) || put(r, "back", null, 0.8, 0.36, 0.5, { noWin: true }); bookcase(r, bc, 0.8, 1.7, { base: 0 }); } plantAt(r, O.outer, r.d0 + 0.4, true, idx) || plantAt(r, O.outer, r.d1 - 0.4, true, idx); warm(r);
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light, drop: 0.5, r: 5 });
    };

    // rooms a house of its own brings along (CBZ.houseRooms[type], frontier/estate_rooms.js), with everything this file draws by
    const OWN = CBZ.houseRooms || {}, KITBAG = { man: MAN, B: B, F: F, FP: FP, plan: plan, k: k, fl: fl, fy: fy, ceil: ceil, T: T, look: look, tone: tone, shade: shade, hb: hb, rw: rw, at: at, put: put, free: free,
      kit: kit, light: lightAt, rug: rug, art: art, bookcase: bookcase, fireplace: fireplace, tableSet: tableSet, winsOn: winsOn, wallOf: wallOf, loc: loc, H: H, salt: salt,
      wp: wp, fp: fp, pp: pp, face: face, TC: TC, TH: TH, CL: CL, mirror: mirror, floorLamp: floorLamp, plantAt: plantAt, hearth: hearth, onTable: onTable, onBoard: onBoard, layTable: layTable, clearOf: clearOf, OPP: OPP };
    let bedIdx = 0;
    for (const r of fl.rooms) {
      prep(r); stairKeep(r);
      // the light switch, on the handle side of the room's first door (it works: city/household.js)
      { const q = r.doors[0], W = q && wallOf(r, q.wall); if (q) for (const e of [1, -1]) { const a = q.a + e * (q.w / 2 + 0.24); if (a < W.lo + 0.08 || a > W.hi - 0.08 || winsOn(r, q.wall).some(function (v) { return v.a1 > a - 0.1 && v.a0 < a + 0.1; })) continue; rw(r, q.wall, a, fy + 1.18, 0.026, 0.085, 0.13, 0.012, 0xf4f2ec); rw(r, q.wall, a, fy + 1.18, 0.035, 0.022, 0.045, 0.01, 0xd8d5cc); break; } }
      try {
        if (OWN[r.type]) OWN[r.type](r, KITBAG);
        else if (r.type === "corridor") R_corridor(r);
        else if (r.type === "office") R_office(r);
        else if (r.type === "guest") R_guest(r, bedIdx++);
        else if (r.type === "ensuite") R_ensuite(r);
        else if (r.type === "cubicle") R_cubicle(r, bedIdx++);
        else if (r.type === "bunks") R_bunks(r, bedIdx++);
        else if (r.type === "mess") R_mess(r);
        else if (r.type === "lobby") R_lobby(r);
        else if (r.type === "flatliv") R_flatliv(r, bedIdx++, false);
        else if (r.type === "flatstudio") R_flatliv(r, bedIdx++, true);
        else if (r.type === "foyer") R_foyer(r);
        else if (r.type === "hall" || r.type === "landing") R_hall(r);
        else if (r.type === "living") R_living(r);
        else if (r.type === "kitchen") R_kitchen(r);
        else if (r.type === "dining") R_dining(r);
        else if (r.type === "study") R_study(r);
        else if (r.type === "bed") R_bed(r, bedIdx++);
        else if (r.type === "bath" || r.type === "wc") R_bath(r);
        else if (r.type === "dress" || r.type === "store") R_store(r);
        else if (r.type === "great") R_great(r);
        else if (r.type === "studio") { R_great(r); R_bed(r, bedIdx++); }
        if (r.also && OWN[r.also]) OWN[r.also](r, KITBAG);
        fillOut(r); bareWalls(r); curtainsIn(r);       // (and what this one house adds to an ordinary room)
      } catch (e) { if (window.console) console.warn("[house] room " + r.type + " failed", e); }
    }

    // ---- 5. THE STAIR'S JOINERY ---------------------------------------------------
    const S = plan.stair;
    if (S) {
      const OAK = shade(look.wood, 1.12), RAIL = MAN && MAN.rail, DARK = MAN && MAN.trim != null ? MAN.trim : null, PNT = DARK != null ? DARK : 0xf1eee7;
      const tc = (S.lane[0] + S.lane[1]) / 2, lw = S.lane[1] - S.lane[0];
      const sg = S.open;                                   // the walk is on this side of the lane
      const hall = fl.rooms.filter(function (q) { return q.t0 < tc && q.t1 > tc && q.d0 < S.dT && q.d1 > S.dS; })[0];
      const inner = S.inner - sg * 0.02, wallF = !hall ? S.wall : sg > 0 ? Math.max(S.wall, hall.t0) : Math.min(S.wall, hall.t1), wallT = wallF + sg * 0.012;      // (the lane may run on into the wall)
      const PM = { mat: "paint" }, bar = function (d0, ya, t0, d1, yb, t1, sv, sl, col, o) { const p = F.P(d0, t0), q = F.P(d1, t1); B.beam(p.x, ya, p.z, q.x, yb, q.z, sv, sl, col, o || PM); };
      const FREE = { free: true, faces: 63, mat: "paint" }, FG = { free: true, mat: "grain" };
      const sp = FP.penAt(B, F, 0, 0, 0, 1, 1, 0);          // the stair's own pen: +x up the flight (d), +z along t
      // a turned newel under a cap and a ball (a square one with a flat cap in a poor house); y from the floor
      const newel = function (d, y, h) {
        const Y = y - fy; if (RAIL) { sp(d, Y + h / 2, inner, RAIL === "rod" ? 0.045 : 0.1, h, RAIL === "rod" ? 0.045 : 0.1, RAIL === "rod" ? METAL : PNT, FREE); if (RAIL === "slat") sp.put({ round: 0.006 }, d, Y + h + 0.01, inner, 0.13, 0.025, 0.13, PNT, FREE); return; }
        if (CL === 0) { sp(d, Y + h / 2, inner, 0.09, h, 0.09, PNT, FREE); sp.put({ round: 0.008 }, d, Y + h + 0.012, inner, 0.12, 0.028, 0.12, OAK, FG); return; }
        sp.put({ round: 0.005 }, d, Y + 0.16, inner, 0.105, 0.32, 0.105, CL === 2 ? OAK : PNT, CL === 2 ? FG : FREE); sp.put({ lathe: "post", seg: CBZ.forms.low ? 8 : 14 }, d, Y + 0.32 + (h - 0.54) / 2, inner, 0.1, h - 0.54, 0.1, CL === 2 ? OAK : PNT, CL === 2 ? FG : FREE);
        sp.put({ round: 0.005 }, d, Y + h - 0.11, inner, 0.105, 0.22, 0.105, CL === 2 ? OAK : PNT, CL === 2 ? FG : FREE); sp.put({ round: 0.01 }, d, Y + h + 0.012, inner, 0.135, 0.026, 0.135, OAK, FG); sp.put({ lathe: "acorn", seg: CBZ.forms.low ? 8 : 14 }, d, Y + h + 0.083, inner, 0.096, 0.118, 0.096, OAK, FG);
      };
      // one baluster, foot on y
      const balus = function (d, y, t, h) { const Y = y - fy; if (RAIL === "rod") sp.post(d, Y + h / 2, t, 0.014, h, METAL, { free: true, seg: 5 }); else if (RAIL) sp(d, Y + h / 2, t, 0.03, h, 0.045, PNT, FREE); else if (CL === 0) sp(d, Y + h / 2, t, 0.026, h, 0.026, PNT, FREE); else sp.put({ lathe: "balus", seg: CBZ.forms.low ? 5 : 6 }, d, Y + h / 2, t, CL === 2 ? 0.052 : 0.044, h, CL === 2 ? 0.052 : 0.044, PNT, FREE); };
      // a handrail through points [d, y, t], round and in the hand
      const hand = function (L) { const G = CBZ.forms.tube(null, L.map(function (q) { return [q[0], q[1] - fy, q[2]]; }), 0.031, { seg: CBZ.forms.low ? 6 : 9 }); sp.form(G, 0, 0, 0, OAK, FG); };
      for (const ft of S.flights) {
        if (ft.k === k) {
          const yN = function (d) { return ft.y0 + ft.rise + (d - S.dS) / S.g * ft.rise; };     // through the nosings
          // the strings: a board each side from the foot to the floor above, a bead along the open one's foot
          bar(S.dS - 0.04, yN(S.dS - 0.04) - 0.13, inner, S.dT + 0.02, yN(S.dT + 0.02) - 0.13, inner, 0.36, 0.04, PNT);
          bar(S.dS - 0.04, yN(S.dS - 0.04) - 0.1, wallT, S.dT + 0.02, yN(S.dT + 0.02) - 0.1, wallT, 0.3, 0.022, PNT);
          bar(S.dS - 0.02, yN(S.dS - 0.02) + 0.052, inner, S.dT, yN(S.dT) + 0.052, inner, 0.02, 0.062, CL === 2 ? OAK : PNT, { mat: CL === 2 ? "grain" : "paint" });
          // the handrail, 0.9 over the pitch; a newel at the foot
          hand([[S.dS - 0.03, yN(S.dS - 0.03) + 0.9, inner], [S.dT + 0.05, yN(S.dT + 0.05) + 0.9, inner]]);
          newel(S.dS - 0.07, ft.y0, ft.rise + 1.05);
          // balusters: two to a tread (one in a poor house)
          for (let j = 1; j < S.n; j++) for (const q of CL ? [0.27, 0.77] : [0.5]) { const dc = S.dS + (j - 1 + q) * S.g, y = yN(dc) + 0.06, h = yN(dc) + 0.875 - y; balus(dc, y, inner, h); }
          // a runner up the middle, held by a rod at each riser
          if (CL && !(MAN && MAN.bare)) { const cw = lw * 0.62, cc = FP.mixHex(look.second, 0x2a2624, 0.12); for (let j = 1; j < S.n; j++) { const top = ft.y0 + j * ft.rise - fy, d0 = S.dS + (j - 1) * S.g; sp(d0 + S.g / 2 - 0.006, top + 0.009, tc, S.g + 0.036, 0.01, cw, cc, { mat: "rug", free: true, faces: CBZ.forms.low ? 6 : 63 }); sp(d0 - 0.029, top - ft.rise / 2 + 0.004, tc, 0.01, ft.rise + 0.006, cw, cc, { mat: "rug", free: true, faces: CBZ.forms.low ? 2 : 63 }); if (CL === 2) sp.put({ form: CBZ.forms.pose(CBZ.forms.shape({ cyl: 1, seg: 6 }, 0.012, cw + 0.06, 0.012), Math.PI / 2, 0, 0) }, d0 - 0.036, top - ft.rise + 0.02, tc, 1, 1, 1, 0xb8924a, { free: true }); } }
          // the pictures climb with it
          const sw = sg > 0 ? "lo" : "hi", open = [];      // (what breaks that wall: windows if it is the house's own, doors)
          if (!hall || hall.ext[sw]) winsOn({ t0: S.lane[0], t1: S.lane[1] }, sw, true).forEach(function (q) { open.push([q.a0, q.a1]); }); if (hall) hall.doors.forEach(function (q) { if (q.wall === sw) open.push([q.a - q.w / 2, q.a + q.w / 2]); });
          for (let i = 0; i < 4; i++) {
            const d = S.dS + (S.dT - S.dS) * (0.16 + i * 0.22), h = MAN ? [0.78, 0.6, 0.78, 0.6][i] : [0.5, 0.36, 0.46, 0.34][i], w = MAN ? [0.6, 0.76, 0.6, 0.76][i] : [0.38, 0.46, 0.34, 0.44][i], y = yN(d) + 1.42 + (MAN ? 0.1 : 0);
            if (y + h / 2 > ceil - 0.08 && (y - h / 2 < ft.y1 + 0.1 || k + 1 >= plan.st) || y - h / 2 > ft.y1 + 0.7 || open.some(function (q) { return q[1] > d - w / 2 - 0.1 && q[0] < d + w / 2 + 0.1; })) continue;
            FP.picture(FP.penAt(B, F, 0, wallF + sg * 0.013, 0, sg, 1, 0, true), d, y - fy, w, h, { cell: pick(ART, 50 + i), frame: i % 2 && look.frame !== "gilt" ? "wood" : look.frame, mount: true });
          }
          if (k === 0) {
            // under the flight: panelled in, a cupboard door in its high end
            const under = function (d) { return yN(d) - 0.31; };
            for (let j = 2; j < S.n; j++) { const dc = S.dS + (j - 0.5) * S.g, top = ft.y0 + j * ft.rise - 0.3; if (top - fy > 0.06) hb(dc, (fy + top) / 2, inner, S.g + 0.004, top - fy, 0.03, PNT, FREE); }
            const pf = FP.penAt(B, F, 0, inner + sg * 0.015, 0, sg, 1, 0), PN = Math.max(2, Math.round((S.dT - S.dS) / 0.62)), pw = (S.dT - S.dS - 0.2) / PN;
            for (let i = 0; i < PN; i++) { const a = S.dS + 0.2 + pw * i, h = Math.min(under(a + 0.05), ceil - 0.2) - fy - 0.24; if (h > 0.3) pf.form(CBZ.forms.panel(pw - 0.07, h, 0.014, { rail: 0.03, deep: 0.009, bev: 0.012, raise: CL === 2 }), a + pw / 2, 0.16 + h / 2, 0, PNT, FREE); }
            { const p0 = F.P(S.dS + 0.25, 0), p1 = F.P(S.dT, 0), q0 = F.P(0, inner + sg * 0.004); FP.run(B, T.skirt, F.alongX ? "z" : "x", F.alongX ? q0.x : q0.z, Math.min(F.alongX ? p0.z : p0.x, F.alongX ? p1.z : p1.x), Math.max(F.alongX ? p0.z : p0.x, F.alongX ? p1.z : p1.x), F.alongX ? sg : dirL(0, sg).z, fy, TRIM, "paint"); }
            const hi = ft.y0 + (S.n - 1) * ft.rise - 0.3;
            hb(S.dT - 0.02, (fy + hi) / 2, tc, 0.04, hi - fy, lw - 0.02, PNT, FREE);
            const cd = FP.penAt(B, F, S.dT + 0.002, tc, 1, 0, 0, 1), cw = Math.min(0.72, lw - 0.24), ch = Math.min(1.9, hi - fy - 0.12);
            cd.form(CBZ.forms.panel(cw, ch, 0.022, { rail: 0.09, deep: 0.01, bev: 0.012, rows: 2, raise: CL === 2 }), 0, ch / 2 + 0.02, 0, PNT, FREE); FP.casing(cd, -cw / 2 - 0.01, cw / 2 + 0.01, 0, ch + 0.03, TRIM, 0); cd.put({ lathe: "knob", seg: 8, form: CBZ.forms.pose(CBZ.forms.shape({ lathe: "knob", seg: 8 }, 0.045, 0.05, 0.045), Math.PI / 2, 0, 0) }, cw / 2 - 0.06, 0.98, 0.045, 1, 1, 1, METAL, { free: true });
          } else {
            // an upper flight's soffit, seen from the flight below
            bar(S.dS, yN(S.dS) - 0.31, tc, S.dT, yN(S.dT) - 0.31, tc, 0.02, lw - 0.04, 0xf6f4f0, { mat: "plaster" });
          }
          // the well's edge, lined from this ceiling up to the floor above
          {
            // (a centimetre proud of the slab's own edge; by the wall up behind the next floor's skirting, by the balustrade as a lip)
            const yb = ceil - 0.02, edge = function (d, t, yt, dd, tt) { if (yt - yb > 0.05) hb(d, (yb + yt) / 2, t, dd, yt - yb, tt, 0xf6f4f0, FREE); }, mid = (S.dS + S.dT) / 2, run = S.dT - S.dS + 0.06, lip = ft.y1 + 0.026;
            edge(mid, S.inner + sg * 0.02, lip, run, 0.044); edge(mid, S.wall - sg * 0.02, ft.y1 + 0.04, run, 0.044);
            edge(S.dS + 0.033, tc, lip, 0.044, lw + 0.04); edge(S.dT + 0.012, tc, ft.y1 + 0.01, 0.044, lw + 0.04);
          }
          const lp = F.P((S.dS + S.dT) / 2, tc + sg * 0.6);
          B.light(lp.x, lp.z, { kind: "dome", r: 4.4, i: 0.5 });
        }
        if (ft.k + 1 === k) {
          // THE WELL, on the floor the flight arrives at: a newel where it lands,
          // and (where no flight carries on up) a balustrade round the opening
          const yU = ft.y1;
          newel(S.dT + 0.06, yU, 1.08);
          const more = S.flights.some(function (q) { return q.k === k; });
          if (!more) {
            const rail = function (d0, t0, d1, t1) {
              hand([[d0, yU + 0.93, t0], [d1, yU + 0.93, t1]]);
              bar(d0, yU + 0.06, t0, d1, yU + 0.06, t1, 0.05, 0.05, PNT);
              const len = Math.hypot(d1 - d0, t1 - t0), n = Math.max(2, Math.round(len / 0.125));
              for (let i = 1; i < n; i++) balus(d0 + (d1 - d0) * i / n, yU + 0.085, t0 + (t1 - t0) * i / n, 0.82);
            };
            rail(S.dS - 0.02, inner, S.dT, inner);
            rail(S.dS - 0.02, inner, S.dS - 0.02, S.wall);
            newel(S.dS - 0.02, yU, 1.08);
          }
        }
      }
    }
  });
})();
