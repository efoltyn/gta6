/* ============================================================
   entities/survivorwear.js: WHAT THE OTHER NINETY-NINE HAVE ON.

   The player on the island is dressed by the city's own wardrobe. The other
   ninety-nine were a flat colour for a top and a flat colour for trousers.
   They wear the same garments now (city/clothes.js cuts, entities/footwear.js,
   headwear.js, wornkit.js): who lives and works on a holiday island and who
   is only here till Sunday.

   ONE TABLE, SHARED CLOTH. A garment is one painted picture shared by
   everybody who has it on, and the crowd's draw pools follow the picture
   (entities/pedinstance.js). So there are a few dozen outfits, not
   ninety-nine: a phone holds them all in about four megabytes. A garment
   that shows the wearer's own skin (shorts, a sundress) is a picture per
   skin tone, so each of those goes to two tones and no more (BARE below).

     CBZ.survWear.pick(h, fem, skinI) -> row id     h in [0,1), a body's own hash
     CBZ.survWear.rec(id)             -> the wardrobe record
     CBZ.survWear.dress(ch, id)       -> puts it on a freshly made rig
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const JEANS = 0x3f5878, DARK = 0x27303f, KHAKI = 0xb29c74, SLATE = 0x3a3f49, WHITE = 0xe9e7e0;
  // raw rows, in the vocabulary of city/outfits.js's own trade table
  const M = [
    // who is only here till Sunday
    { cut: "shirt", print: 6, torso: 0x2f8a94, accent: 0xe6bd62, collar: 0xe8e2d2, legs: 0xc9b48a, shorts: 1, foot: "sandal", shoes: 0x4a3626, hat: "bucket", hatHex: 0xd8cdb0, worn: "hem+camera", n: 2 },
    { cut: "tee", mark: 12, torso: 0xe4e1d8, accent: 0xc8583a, collar: 0x2f5a4c, legs: 0x61809e, shorts: 1, foot: "sneaker", shoes: WHITE, hat: "ballcap", hatHex: 0xb8452f, worn: "hem", n: 2 },
    { cut: "polo", torso: 0xc4584a, accent: 0xf2ead8, legs: 0xe2dccb, shorts: 1, foot: "sandal", shoes: 0x3b2c20, worn: "belt", n: 2 },
    { cut: "hood", torso: 0x4a5f86, collar: 0xe6e3da, legs: JEANS, denim: 1, foot: "sneaker", shoes: WHITE, worn: "rucksack", n: 3 },
    // who lives here
    { cut: "tee", mark: 2, torso: 0x7d858d, accent: 0xe6e3da, legs: JEANS, denim: 1, wear: 1, foot: "sneaker", shoes: 0x2f3136, worn: "hem", n: 6 },
    { cut: "tee", mark: 9, torso: 0x24262b, accent: 0xc9a23a, legs: KHAKI, foot: "sneaker", shoes: WHITE, worn: "hem", n: 4 },
    { cut: "check", torso: 0x8a3a35, collar: 0xe4e1d8, legs: JEANS, denim: 1, wear: 1, foot: "work", worn: "belt", n: 4 },
    { cut: "check", torso: 0x4a6a55, collar: 0xe4e1d8, legs: 0x4a4334, wear: 1, foot: "work", hat: "flatcap", hatHex: 0x57513f, worn: "belt", n: 3 },
    { cut: "polo", torso: 0x2c3e5c, accent: 0xe6e3da, legs: KHAKI, foot: "loafer", worn: "belt", n: 5 },
    { cut: "knit", torso: 0x5a3a2c, collar: 0xd8d2c0, legs: DARK, denim: 1, foot: "work", n: 3 },
    { cut: "denimj", torso: 0x4f75a0, accent: 0x4f75a0, collar: 0xe4e1d8, legs: 0x2b2e34, foot: "work", n: 3 },
    { cut: "wind", torso: 0xb5752c, accent: 0x2b2f36, legs: SLATE, foot: "sneaker", shoes: 0x2f3136, n: 3 },
    // who was at work when it came
    { cut: "boiler", torso: 0x3b566e, accent: 0xc9b48a, legs: 0x3b566e, wear: 1, foot: "work", hat: "beanie:fisher", hatHex: 0x2a3440, n: 4 },              // the boats
    { cut: "shirt", long: 1, torso: 0x6b5a44, legs: 0x4a4334, wear: 1, foot: "work", worn: "hivest", n: 4 },                                         // the dock: the vest goes over a shirt (a work jacket is thicker than it is)
    { cut: "shirt", long: 1, torso: 0xc9d2da, accent: 0x6a86a8, stripe: 1, legs: SLATE, foot: "oxford", worn: "belt", n: 5 },                             // the office
    { cut: "shirt", torso: 0x7d95a8, legs: 0x3a3d44, foot: "loafer", worn: "bibapron", wornHex: 0x2f4a36, n: 3 },                                         // the shop
    { cut: "suit", torso: 0x3a4456, accent: 0x7a2432, collar: 0xecebe6, legs: 0x3a4456, foot: "oxford", n: 2 },
    // the bench
    { cut: "cardi", torso: 0x7a6a4c, collar: 0xe6e2d4, legs: 0x5a5448, foot: "loafer", hat: "trilby", hatHex: 0x5a4c3a, old: 1, n: 3 },
  ];
  const F = [
    { cut: "sundr", print: 6, torso: 0xe8e0cc, accent: 0x2f8fa0, collar: 0xd2614a, legs: 0x2a2326, foot: "sandal", shoes: 0x6a4a30, hat: "sun", hatHex: 0xd9c493, n: 2 },
    { cut: "tee", mark: 12, torso: 0xe6d8ba, accent: 0xc8583a, collar: 0x2f8fa0, legs: 0x61809e, shorts: 1, foot: "sandal", shoes: 0x4a3626, hat: "sun", hatHex: 0xd9c493, worn: "camera", n: 2 },
    { cut: "tank", torso: 0x2f8f90, accent: 0xe2e0d4, legs: 0x24262b, legg: 2, leg: "legg", foot: "sneaker", shoes: 0xc64f7e, n: 2 },
    { cut: "hood", torso: 0x7a5a78, collar: 0xe6e3da, legs: JEANS, denim: 1, foot: "sneaker", shoes: WHITE, worn: "rucksack", n: 3 },
    { cut: "tee", mark: 12, torso: 0xe4e1d8, accent: 0xb8626e, legs: 0x5f7fa0, denim: 1, leg: "slim", foot: "sneaker", shoes: WHITE, n: 6 },
    { cut: "tee", torso: 0x5a6f86, legs: DARK, denim: 1, leg: "slim", foot: "sneaker", shoes: 0x2f3136, n: 4 },
    { cut: "check", torso: 0x5a6f86, collar: 0xe4e1d8, legs: JEANS, denim: 1, leg: "slim", foot: "work", worn: "belt", n: 4 },
    { cut: "shirt", torso: 0xc4a08a, legs: KHAKI, leg: "slim", foot: "slipon", worn: "belt", n: 4 },
    { cut: "cardi", torso: 0xa8626e, collar: 0xece6da, legs: 0x5f7fa0, denim: 1, leg: "slim", foot: "slipon", n: 4 },
    { cut: "knit", print: 4, torso: 0xe4e0d4, accent: 0x24344d, legs: 0x2b2e34, leg: "slim", foot: "slipon", n: 4 },
    { cut: "denimj", torso: 0x6f93b8, accent: 0x6f93b8, collar: 0xe8e4da, legs: 0x2b2e34, leg: "slim", foot: "sneaker", shoes: WHITE, n: 3 },
    { cut: "wind", torso: 0x3f7a6a, accent: 0xe2dccb, legs: 0x2f3540, leg: "slim", foot: "sneaker", shoes: 0x2f3136, n: 3 },
    { cut: "tunic", torso: 0x4f8a9a, accent: 0xe8e4da, legs: 0x2c4a5a, foot: "sneaker", shoes: WHITE, worn: "pass", n: 4 },                                // the clinic
    { cut: "blazer", torso: 0x46536a, collar: 0xecebe6, legs: 0x2a2d34, leg: "slim", foot: "court", n: 4 },                                               // the office
    { cut: "shirt", torso: 0x5a7a86, legs: SLATE, foot: "slipon", worn: "bibapron", wornHex: 0xc9bd9e, n: 3 },                                            // the shop
    { cut: "shirt", long: 1, torso: 0x46648a, legs: 0x3a4658, denim: 1, foot: "work", worn: "hivest", n: 2 },                                        // the dock
    { cut: "frock", torso: 0x5a6a86, collar: 0xe2dccb, legs: 0x2a2326, foot: "slipon", old: 1, n: 3 },
  ];
  const BARE = (V) => !!(V.shorts || V.open || /^(slip|sundr|mesh|blouse|crop|tank|jersey|frock)$/.test(V.cut));
  const SHOE = { work: 0x4a3322, loafer: 0x33231a, slipon: 0x33363c, oxford: 0x1f1a17, court: 0x2a2126, sandal: 0x4a3626 };
  const COLOURS = ["cut", "accent", "wear", "mark", "tie", "denim", "stripe", "long", "print", "shorts", "legg", "socks"];

  const RECS = Object.create(null), POOLS = Object.create(null);
  function build(V, id) {
    const c = { torso: V.torso, arms: V.torso, collar: V.collar != null ? V.collar : 0xe6e2d6, legs: V.legs, shoes: V.shoes != null ? V.shoes : (SHOE[V.foot] || 0x24252a) };
    for (const k of COLOURS) if (V[k] != null) c[k] = V[k];
    if (BARE(V)) c.sheer = 1;
    return { id: "trade", trade: id, name: "Street Clothes", tier: "street", price: 0, drip: 1, footwear: V.foot || "sneaker", worn: V.worn,
      wornHex: V.worn ? (V.wornHex != null ? V.wornHex : V.torso) : undefined, cap: !!V.hat, hat: V.hat, capColor: V.hatHex, leg: V.leg, ink: "", colors: c };
  }
  function pool(fem, skinI) {
    skinI %= 7; const key = (fem ? "f" : "m") + skinI;
    if (POOLS[key]) return POOLS[key];
    const L = fem ? F : M, out = [];
    for (let i = 0; i < L.length; i++) {
      // a picture with the wearer's skin in it: two tones of the seven, no more
      if (BARE(L[i]) && (i * 2 + skinI) % 7 > 1) continue;
      for (let k = 0; k < L[i].n; k++) out.push((fem ? "f" : "m") + i);
    }
    return (POOLS[key] = out);
  }
  function rec(id) {
    if (RECS[id]) return RECS[id];
    const V = (id[0] === "f" ? F : M)[+id.slice(1)];
    return V ? (RECS[id] = build(V, "surv:" + id)) : null;
  }
  function pick(h, fem, skinI) { const p = pool(!!fem, skinI | 0); return p[Math.min(p.length - 1, Math.floor(h * p.length))]; }
  function old(id) { const V = (id[0] === "f" ? F : M)[+id.slice(1)]; return !!(V && V.old); }

  /* WITHOUT THE CITY'S DRESSER (the phone page has the garments, the shoes and
     what hangs over them, but not city/outfits.js): the same record, put on in
     the same order. */
  const NECK = { shirt: "shirtcollar", polo: "shirtcollar", check: "shirtcollar", work: "workfront", wind: "workfront", tee: "crewneck", knit: "crewneck", tunic: "standcollar", boiler: "shirtcollar",
    frock: "shirtcollar", denimj: "shirtcollar", blazer: "suitfront", suit: "suitfront" };
  const SLEEVE = { tee: "short", polo: "short", tunic: "short", frock: "short", shirt: "short", tank: null, sundr: null };
  const hex6 = (h) => ("00000" + (h >>> 0).toString(16)).slice(-6);
  const dim = (h) => (Math.round((h >> 16 & 255) * 0.92) << 16) | (Math.round((h >> 8 & 255) * 0.92) << 8) | Math.round((h & 255) * 0.92);
  function plainDress(ch, R) {
    const s = ch.skinSlots, c = R.colors;
    const flat = function (list, hex) { if (list && hex != null && CBZ.paintMesh) for (let i = 0; i < list.length; i++) if (list[i]) CBZ.paintMesh(list[i], hex); };
    if (CBZ.footwear && CBZ.footwear.restyle) CBZ.footwear.restyle(ch, R, c);
    const pp = CBZ.cityApplyClothes ? CBZ.cityApplyClothes(ch, R) : null;
    flat(s.pelvis, c.legs);
    if (!pp || !pp.legs) { flat(s.legs, c.legs); flat(s.legsLower, c.legs); }
    if (!pp || !pp.torso) flat(s.torso, c.torso);
    if (!pp || (!pp.arms && !pp.sleeves)) { flat(s.arms, c.arms); flat(s.armsLower, c.arms); }
    if (!pp || !pp.collar) flat(s.collar, c.torso);
    flat(s.shoes, c.shoes);
    if (CBZ.headwear) CBZ.headwear.wear(ch, R.cap ? R.hat : null, { owner: "outfit", color: R.capColor });
    if (!CBZ.wornKit) return;
    const parts = R.worn ? R.worn.split("+") : [], over = parts.filter((k) => k !== "hem"), list = [], hexW = R.wornHex != null ? R.wornHex : c.torso, neck = NECK[c.cut];
    if (neck) list.push(hexW === c.torso ? neck : neck + "@" + hex6(c.torso));
    if ((c.cut === "suit" || c.cut === "blazer") && c.collar != null) list.unshift("dresscollar@" + hex6(c.collar));
    if (over.length) list.push(over.join("+"));
    CBZ.wornKit.wear(ch, list.length ? list.join("+") : undefined, hexW);
    const sl = c.long ? "long" : c.cut in SLEEVE ? SLEEVE[c.cut] : "long";
    if (CBZ.wornKit.cuffs) CBZ.wornKit.cuffs(ch, sl === "roll" ? [["roll", dim(c.arms)]] : [[CBZ.wornKit.FINISH[c.cut] || "hem", c.collar]]);
    if (CBZ.wornKit.legs) CBZ.wornKit.legs(ch, R.leg, !!c.shorts);
    // (a round neck is a ring of ribbing, not a ring standing on a collar)
    if (neck && s.collar) for (const m of s.collar) if (m) m.visible = false;
    if (neck) ch._bareNeck = true;
  }
  function dress(ch, id) {
    const R = rec(id);
    if (!R || !ch || !ch.skinSlots) return false;
    try {
      if (CBZ.cityRecolorRig) CBZ.cityRecolorRig(ch, R.colors, R); else plainDress(ch, R);
      ch._survFit = id;
      return true;
    } catch (e) { return false; }                      // (the flat colours he was made in stand)
  }
  // it shows his own skin: he is of the ramp's tone nearest to his, so that a picture is one of a few
  function bare(id) { const V = (id[0] === "f" ? F : M)[+id.slice(1)]; return !!(V && BARE(V)); }
  CBZ.survWear = { bare: bare, pick: pick, rec: rec, dress: dress, old: old, rows: { m: M.length, f: F.length } };
})();
