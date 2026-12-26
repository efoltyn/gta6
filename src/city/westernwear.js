/* ============================================================
   city/westernwear.js: CBZ.westernWear, A COWBOY'S CLOTHES.

   Hats, pearl snap shirts, denim, jackets, waistcoats, chaps, belts and their
   buckles, bandanas and boots, from what a feed store hangs by the door to
   what is made for one man. Each is a piece of the wardrobe like any other
   (city/clothes.js composables: owned, worn, taken off at a mirror, saved,
   seen by other players); what is on him together is made one outfit here, in
   real pieces: city/clothes.js paints the cut "pearl", entities/wornkit.js
   hangs the collar, waistcoat, belt and buckle, entities/chaps.js the chaps,
   entities/footwear.js the boots, entities/headwear.js the hat.

     CBZ.westernWear.PIECES            [{ id, slot, label, price, level, ... }]
     CBZ.westernWear.list(slot)        cheapest first
     CBZ.westernWear.record(items, f, base)   the outfit they make (city/outfits.js)
     CBZ.westernWear.look(ids)         the same, for a dummy or a clerk
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PIECES = [], BY = {};
  const add = (slot, id, label, price, drip, color, western) => { const p = { id: "west_" + id, slot, label, price, drip, color, western }; PIECES.push(p); BY[p.id] = p; };
  const JEAN = 0x39414f;

  // ---- hats: straw and felt
  add("hat", "straw", "Feed store straw hat", 25, 1, 0xd9c48f, { hat: "straw:cattleman", accent: 0x3a2615 });
  add("hat", "wool", "Wool felt hat", 65, 2, 0x5a4128, { hat: "cowboy:cattleman", accent: 0x2a1a10 });
  add("hat", "straw_open", "Palm leaf hat, open crown", 90, 2, 0xc9b27a, { hat: "straw:open", accent: 0x6b4526 });
  add("hat", "gus", "Fur felt hat, Gus crease", 220, 4, 0x8a6f4c, { hat: "cowboy:gus", accent: 0x3a2615 });
  add("hat", "black", "20X beaver hat, black", 540, 7, 0x17161a, { hat: "cowboy:cattleman", accent: 0x17161a });
  add("hat", "tele", "Telescope hat, bone", 620, 7, 0xd8ccb2, { hat: "cowboy:tele", accent: 0x8a5a34 });
  add("hat", "silver", "100X silverbelly hat", 1800, 12, 0xcabfa6, { hat: "cowboy:cattleman", accent: 0xb6bac1 });
  add("hat", "custom", "Hat made to your head", 9500, 22, 0xf0ebe0, { hat: "cowboy:pinch", accent: 0xc79a3c });

  // ---- shirts: pearl snaps
  const shirt = (id, label, price, drip, c) => add("shirt", id, label, price, drip, c.torso, { shirt: c });
  shirt("snap_blue", "Blue snap shirt", 32, 1, { torso: 0x4a6d96, yoke: 0x3c5b80, pipe: 0x2a4260 });
  shirt("snap_red_plaid", "Red plaid snap shirt", 38, 2, { torso: 0x9c2f2a, accent: 0x1f2a3f, pipe: 0xe9dcc0, plaid: 1 });
  shirt("snap_green_plaid", "Green plaid snap shirt", 38, 2, { torso: 0x3f5a42, accent: 0x1c2a22, pipe: 0xd9c98a, plaid: 1 });
  shirt("snap_white", "White snap shirt", 55, 2, { torso: 0xeceae2, yoke: 0xe2dfd4, pipe: 0xb0aca0 });
  shirt("snap_two", "Two tone snap shirt", 95, 4, { torso: 0x2f4f7a, yoke: 0x1d2f4c, pipe: 0xe8e2d2 });
  shirt("snap_wine", "Wine shirt, black yoke", 140, 5, { torso: 0x6e1f2b, yoke: 0x17181c, pipe: 0xd9c9a0 });
  shirt("snap_turq", "Turquoise shirt, brown yoke", 165, 5, { torso: 0x2b8488, yoke: 0x4a2f1c, pipe: 0xe9dcc0 });
  shirt("snap_rose", "Black shirt, sewn roses", 780, 13, { torso: 0x17181c, yoke: 0x17181c, pipe: 0xb8a068, rose: 0xb02a35 });
  shirt("snap_ivory", "Ivory shirt, sewn roses", 1400, 17, { torso: 0xece4d0, yoke: 0x7a1f2a, pipe: 0xc79a3c, rose: 0xd9b34c });

  // ---- denim
  const jeans = (id, label, price, drip, hex, jean) => add("legs", id, label, price, drip, hex, { legs: hex, jean });
  jeans("jean_work", "Work jeans", 35, 1, 0x3f5577, 1);
  jeans("jean_dark", "Dark bootcut jeans", 70, 2, 0x26344d, 1);
  jeans("jean_starch", "Starched jeans, a crease", 110, 3, 0x2b3c5c, 2);
  jeans("jean_black", "Black jeans", 85, 3, 0x1b1c20, 2);
  jeans("jean_white", "White show jeans", 190, 5, 0xe4e0d6, 2);

  // ---- over the shirt
  add("jacket", "denim", "Denim jacket", 95, 4, 0x3f5f86, { jkt: "denim", hex: 0x3f5f86, worn: "jacketcollar@3f5f86" });
  add("jacket", "denim_black", "Black denim jacket", 110, 4, 0x26272c, { jkt: "denim", hex: 0x26272c, worn: "jacketcollar@26272c" });
  add("jacket", "duster", "Oilskin duster", 260, 8, 0x5a4a36, { jkt: "duster", hex: 0x5a4a36, worn: "coatfront@4a2f1c+longcoat@5a4a36" });
  add("jacket", "duster_black", "Black duster", 340, 10, 0x1d1c1e, { jkt: "duster", hex: 0x1d1c1e, worn: "coatfront@131214+longcoat@1d1c1e" });
  add("jacket", "fringe", "Fringed suede jacket", 890, 13, 0x8a5a34, { jkt: "suede", hex: 0x8a5a34, worn: "jacketcollar@8a5a34+yokefringe@7a4c2a" });
  add("jacket", "vest_canvas", "Canvas waistcoat", 60, 2, 0x8a7550, { worn: "westvest@8a7550" });
  add("jacket", "vest_leather", "Leather waistcoat", 210, 6, 0x4a3324, { worn: "westvest@4a3324" });
  add("jacket", "vest_black", "Black calf waistcoat", 420, 8, 0x1b1817, { worn: "westvest@1b1817" });

  // ---- chaps
  const chaps = (id, label, price, drip, style, hex, trim) => add("chaps", id, label, price, drip, hex, { chaps: { style, hex, trim } });
  chaps("chaps_work", "Shotgun chaps", 180, 5, "shotgun", 0x5a3a22);
  chaps("chaps_chinks", "Fringed chinks", 320, 8, "chinks", 0x8a5a34);
  chaps("chaps_black", "Black shotgun chaps", 450, 9, "shotgun", 0x1b1817);
  chaps("chaps_bat", "Batwing chaps, conchos", 980, 14, "batwing", 0x3a2415, 0xa9784a);

  // ---- belts, and what shuts them
  add("belt", "belt_plain", "Leather belt", 28, 1, 0x4a2f1c, { worn: "belt" });
  add("belt", "belt_tooled", "Tooled belt, silver buckle", 95, 3, 0x5a3218, { worn: "westbelt@5a3218+silverbuckle" });
  add("belt", "belt_trophy", "Belt, trophy buckle", 340, 8, 0x3a2415, { worn: "westbelt@3a2415+trophybuckle" });
  add("belt", "belt_gold", "Belt, champion's gold buckle", 4200, 19, 0x17120f, { worn: "westbelt@17120f+goldbuckle" });

  add("neck", "rag_red", "Red bandana", 6, 1, 0xa5242c, { worn: "neckrag@a5242c" });
  add("neck", "rag_navy", "Navy bandana", 6, 1, 0x22355c, { worn: "neckrag@22355c" });
  add("neck", "rag_silk", "Gold silk wild rag", 65, 3, 0xc99a3a, { worn: "neckrag@c99a3a" });

  // ---- boots
  const boots = (id, label, price, drip, style, hex) => add("feet", id, label, price, drip, hex, { boot: style, hex });
  boots("boot_work", "Work boots, square toe", 85, 2, "boot_work", 0x4a2f1c);
  boots("boot_roper", "Ropers", 140, 3, "boot_roper", 0x6b4526);
  boots("boot_stitch", "Stitched boots, blue shaft", 380, 7, "boot_stitch", 0x6a3f22);
  boots("boot_red", "Wingtip boots, red shaft", 650, 9, "boot_red", 0x17120f);
  boots("boot_star", "Lone Star boots", 850, 11, "boot_star", 0x5a3a22);
  boots("boot_rose", "Black boots, inlaid roses", 1650, 14, "boot_rose", 0x17120f);
  boots("boot_croc", "Caiman boots", 3200, 18, "boot_croc", 0x3a2214);
  boots("boot_silver", "Silver tipped boots, made for you", 12500, 26, "boot_silver", 0x17120f);

  // five levels of any shelf, by what a thing costs beside the others on it
  for (const slot of ["hat", "shirt", "legs", "jacket", "chaps", "belt", "neck", "feet"]) { const L = PIECES.filter((p) => p.slot === slot).sort((a, b) => a.price - b.price); L.forEach((p, i) => { p.level = 1 + Math.floor(i / L.length * 5); }); }

  /* WHAT THEY MAKE TOGETHER. `base` is the outfit without them: over a suit only the hat and the boots
     are put on, otherwise it is a shirt with everything on it, one record like a tradesman's. */
  function record(items, f, base) {
    const P = {}; let other = false, last = null, drip = 0;
    for (const id of items) { const p = BY[id], sp = !p && CBZ.cityComposableSpec && CBZ.cityComposableSpec(id); if (p) { P[p.slot] = p.western; last = p; drip += p.drip; } else if (sp) { drip += sp.drip || 0; if (sp.slot === "outfit" || sp.slot === "jacket" || sp.slot === "neck" || (sp.comp && sp.comp.collar)) other = true; } }
    if (!last) return base;
    let rec;
    if (other && base) rec = Object.assign({}, base, { colors: Object.assign({}, base.colors) });
    else {
      const sh = P.shirt && P.shirt.shirt, over = P.jacket, legs = P.legs, tee = f && f.shirt != null ? f.shirt : 0xf2f2f2, jean = legs ? legs.jean : 1, worn = [];
      const c = Object.assign({ cut: sh || (over && over.jkt) ? "pearl" : "tee", torso: tee }, sh || {}, { legs: legs ? legs.legs : f && f.legs != null ? f.legs : JEAN, jean });
      if (!sh && c.cut === "pearl") c.tee = 1;
      if (over && over.jkt) { c.jkt = over.jkt; c.jhex = c.arms = over.hex; if (sh) worn.push("dresscollar@" + hex6(c.torso)); }
      if (over) worn.push(over.worn);
      worn.push(P.belt ? P.belt.worn : "belt"); if (P.chaps) worn.push("chapyoke@" + hex6(P.chaps.chaps.hex)); if (P.neck) worn.push(P.neck.worn);
      rec = { id: "trade", tier: "fit", who: "you", price: 0, colors: c, worn: worn.join("+") };
      if (P.chaps) rec.chaps = P.chaps.chaps;
    }
    if (P.feet) { rec.footwear = P.feet.boot; rec.colors.shoes = P.feet.hex; } else if (rec.id === "trade") { rec.footwear = "sneaker"; rec.colors.shoes = 0x2b2b2b; }
    if (P.hat) { rec.cap = true; rec.hat = P.hat.hat; rec.capColor = last.slot === "hat" && last.western === P.hat ? last.color : PIECES.find((p) => p.western === P.hat).color; rec.capAccent = P.hat.accent; }
    rec.western = items.slice(); rec.name = last.label; rec.drip = drip;
    return rec;
  }
  const hex6 = (h) => ("00000" + (h >>> 0).toString(16)).slice(-6);
  const full = (id) => (BY[id] ? id : "west_" + id);
  const look = (ids, f) => record(ids.map(full), f || { shirt: 0xf2f2f2, legs: JEAN }, null);

  // the wardrobe knows them, and the till
  if (CBZ.cityAddComposable) for (const p of PIECES) CBZ.cityAddComposable(p.id, { slot: p.slot, drip: p.drip, color: p.color, label: p.label, western: p.western, legsHex: p.western.legs });
  const E = CBZ.cityEcon && CBZ.cityEcon.ITEMS;
  if (E) for (const p of PIECES) E[p.label] = { value: p.price, tag: "western", slot: p.slot, drip: p.drip, visualId: p.id, label: p.label, hex: p.color };
  CBZ.westernWear = { PIECES, BY, record, look, get: (id) => BY[full(id)] || null, list: (slot) => PIECES.filter((p) => p.slot === slot).sort((a, b) => a.price - b.price) };
})();
