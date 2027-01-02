/* ============================================================
   city/fitout_rooms.js: WHAT KIND OF PLACE IT IS, and what that looks like.

   A lot's kind is a till and a stock list; a room is a trade. "food" is a
   chowder house, a corner store, a liquor store and a gelato counter alike,
   "electronics" a bookshop and an optician. This file reads the trade
   (CBZ.shopTrade's id where the trades book has one, else the sign) and gives:

     formOf(lot, kind, name, h)   the room's form ("chowder", "corner", "pub" ...)
     look(form, kind, h)          its finishes: floor, ceiling, walls, light, counter, seats
     ceiling(B, R, look, skip)    the ceiling and the fittings that hang in it
     counter(B, F, K, look, top)  the counter's own joinery over its body
     goodsProfile(lot, kind)      how city/storegoods.js shelves it (null: the kind's own)
     room(form)                   the set pieces: fn(B, F, ctx), ctx as fitout_trades.js

   Frame F as everywhere in the shop fit-out: u along the door wall, v in from it.
   Nothing here holds state: a room dies with its floor.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const Piece = CBZ.fitoutTrades.Piece;
  const phone = function () { return CBZ.deviceClass === "phone"; };

  const ST = 0xc3c8cc, STD = 0x969da3, DK = 0x2a2c30, BLK = 0x17181a, CHROME = 0xd4d8dc, IRON = 0x2b2e33, WHITE = 0xf2f1ec, BRASS = 0xb8954a;
  const OAK = 0xa87c4c, WALNUT = 0x5c3d28, PINE = 0xc9a26c, EBON = 0x2c201a;

  const ROOMS = {};

  /* ---------------------------------------------------------------- THE TRADE */
  const SIGNS = {
    food: [["gelato", /GELATO|ICE CREAM/], ["liquor", /LIQUOR|WINE|SPIRITS/], ["news", /NEWS|TOBACCO/], ["dutyfree", /DUTY FREE/],
      ["fishmonger", /FISH (MARKET|HALL)|PORTSIDE FISH|FISHMONGER/], ["butcher", /\bMEAT|BUTCHER/], ["bakery", /BREAD|BAKERY/], ["deli", /\bDELI\b|SANDWICH/],
      ["pizza", /SLICE|PIZZA/], ["noodle", /NOODLE|RAMEN/], ["taqueria", /TRES HERMANOS|TACO|CANTINA/], ["tavern", /TAVERN|RUSTY ANCHOR|ALEHOUSE/],
      ["chowder", /CHOWDER|GALLEY|SEA ROOM|OLD SALT|SANDBAR|DOCKSIDE/], ["produce", /FARM STAND|FRUIT/],
      ["grocer", /GROCER/], ["corner", /CORNER STORE|COMPANY STORE|COUNTY STORE|STORES\b|GENERAL|MARKET/],
      ["cafe", /CAFE|COFFEE/], ["bistro", /FONDUE|BISTRO|BRASSERIE|HARVEST TABLE|KITCHEN/], ["grill", /GRILL|HOT PLATE|DRIVE-IN/]],
    electronics: [["books", /BOOK/], ["camera", /PICTURE|CAMERA|PHOTO/], ["optician", /OPTIC/], ["phones", /TELEGRAPH|PHONE/]],
    hardware: [["news", /NEWS|SUNDR/], ["feed", /FEED|FURROW|FENCE/], ["chandlery", /CHANDLERY|NET LOFT|DOCKERS|RIGGING/], ["parts", /PARTS/],
      ["general", /GENERAL|MERCANTILE|TRADING|DRY GOODS|GRANGE/]],
    security: [["sheriff", /SHERIFF|MARSHAL|POLICE/]],
    store: [["produce", /FRUIT|VEG/], ["grocer", /GROCER/], ["books", /BOOK/], ["news", /NEWS/], ["liquor", /LIQUOR|WINE/]],
    bar: [["hall", /GRANGE HALL|UNION (LOCAL|HALL)|HIRING/], ["cocktail", /COCKTAIL|LOUNGE|BOARDROOM|BULL|HALO|GAVEL|QUORUM|CLOAKROOM|PORTCULLIS|BLACK CAT/],
      ["dockbar", /ANCHOR|WATCH|BILGE|GANGWAY|STEVEDORE|DROWNED|DOCK|FOGHORN|PARROT/], ["saloon", /SALOON|SPUR|RATTLESNAKE|WATERING|DEAD MAN|LA LINEA|ROUGHNECK/],
      ["lodge", /LODGE|\bSKI\b|FROZEN|CHAIR|TODDY|CROSSCUT/]],
  };
  // a trade the book names by another word
  const ALIAS = { greengrocer: "produce", seafood: "chowder", chippy: "chowder", noodles: "noodle", tacos: "taqueria", steakhouse: "bistro", kitchen: "bistro", fondue: "bistro", automat: "diner",
    drivein: "diner", sundries: "grocer", gifts: "dutyfree", lamps: "general", implements: "lumber", outdoors: "outfitter", aero: "parts", carparts: "parts", dive: "chandlery", surf: "outfitter",
    western: "outfitter", workwear: "outfitter", boots: "outfitter", surplus: "outfitter", hatter: "outfitter", cloth: "outfitter", chemist: "pharmacy", law: "sheriff", club: "cocktail" };
  function nameOf(lot, name) { const b = lot && lot.building; return String(name || (b && (b.name || (b.shop && (b.shop.name || b.shop.sign)))) || (lot && lot.name) || "").toUpperCase(); }
  function formOf(lot, kind, name) {
    let id = null;
    try { const T = lot && CBZ.shopTrade && CBZ.shopTrade(lot); id = T && T.id; } catch (e) { id = null; }
    if (id) { id = ALIAS[id] || id; if (LOOKS[id]) return id; if (kind !== "clothing" && kind !== "boutique" && /^(ski|tailor|thrift)$/.test(id)) return "outfitter"; }      // (a clothes shop of those has city/clothingstore.js's room)
    const S = SIGNS[kind], n = nameOf(lot, name);
    if (S) for (const s of S) if (s[1].test(n)) return s[0];
    return kind === "food" ? "diner" : kind === "bar" ? "pub" : kind;
  }

  /* --------------------------------------------------------------- THE FINISHES
     floor [mat, tint]
     ceil  [kind, tint, trim]  tbar | tin | bead | plaster | open (joists, duct, conduit) | timber (boards on beams)
     wall  { mat, tint, dado { h, mat, tint, cap }, skirt, crown, casing }
     lamp  { kind, module, r, i, color, shade, drop }
     cnt   { style, body, trim, top, topMat }   panel | bead | tile | steel | plank | laminate | stone
     seat  { cloth, clothD, wood, metal, top, shade }  what the seating is made of */
  const TROFF = { kind: "panel", module: 2.4, r: 5.0, i: 0.42 };
  const GLOBE = { kind: "globe", module: 2.7, r: 4.8, i: 0.44, color: 0xffe9c8 };
  const LOOKS = {
    diner: [
      { floor: ["checker", 0xffffff], ceil: ["tbar", 0xf6f4ee], wall: { tint: 0xe6d9be, dado: { h: 1.08, mat: "subway", tint: 0xf4f2ec, cap: 0xa8322c }, skirt: 0x2a2b2e, casing: 0xd8d2c4 },
        lamp: TROFF, cnt: { style: "steel", body: 0xbcc2c6, trim: 0xa8322c, top: 0xe6e2d6 }, seat: { cloth: 0xa52f2a, clothD: 0x7a2320, wood: 0xe4decf, metal: CHROME, top: 0xe6e0d0, shade: 0xa8322c } },
      { floor: ["terrazzo", 0xf0e2cc], ceil: ["tbar", 0xf4efe2], wall: { tint: 0xeedcba, dado: { h: 0.98, mat: "tile", tint: 0x6fb3ac, cap: 0xc9ced0 }, skirt: 0x3a4a4a, casing: 0xe2d8c2 },
        lamp: TROFF, cnt: { style: "steel", body: 0x6aa6a0, trim: 0xe0a83c, top: 0xf0e8d6 }, seat: { cloth: 0x2f7f7c, clothD: 0x235f5d, wood: 0xe8e0ce, metal: CHROME, top: 0xeee6d4, shade: 0xe0a83c } },
      { floor: ["quarry", 0xffffff], ceil: ["tbar", 0xefe8d6], wall: { tint: 0xd9c49a, dado: { h: 1.3, mat: "veneer", tint: 0xb08456, cap: 0x4a3020 }, skirt: 0x3a281c, casing: 0x5a3c28 },
        lamp: { kind: "panel", module: 2.6, r: 5.0, i: 0.4, color: 0xffeccc }, cnt: { style: "panel", body: 0x7a5236, trim: 0xc08a2e, top: 0xd8c8a4 }, seat: { cloth: 0x9a5a24, clothD: 0x6e3f1a, wood: 0x7a5236, metal: 0xb0a48c, top: 0xcdb48a, shade: 0xc08a2e } },
    ],
    grill: { floor: ["concrete", 0xc8c0b4], ceil: ["open", 0x3a3836], wall: { mat: "brick", tint: 0xe8d8cc, skirt: 0x2a2623, casing: 0x2e2a27 },
      lamp: { kind: "cone", module: 2.8, r: 4.8, i: 0.5, color: 0xffdcae, shade: 0x22252a, drop: 0.55 }, cnt: { style: "plank", body: 0xffffff, trim: 0x2a2826, top: 0x8a6a4a, topMat: "wood" },
      seat: { cloth: 0x3a2a22, clothD: 0x271c17, wood: 0x7a5538, metal: 0x3a3c40, top: 0x8a6646, shade: 0x22252a } },
    cafe: [
      { floor: ["hex", 0xffffff], ceil: ["tin", 0xf2ede0, 0xf2ede0], wall: { tint: 0xe9e2d2, dado: { h: 1.12, mat: "bead", tint: 0x6f8478, cap: 0x5c7066 }, skirt: 0x55685e, casing: 0xe8e2d4 },
        lamp: GLOBE, cnt: { style: "bead", body: 0x6f8478, trim: 0x55685e, top: 0xb08050, topMat: "wood" }, seat: { cloth: 0x5a4636, clothD: 0x43342a, wood: 0x9a6c40, metal: 0x33363a, top: 0xb58a5a, shade: 0x33463c } },
      { floor: ["wood", 0xe0c49c], ceil: ["plaster", 0xf4f1ea, 0xf6f4ee], wall: { tint: 0xe4dccb, dado: { h: 1.0, mat: "subway", tint: 0xe8efec, cap: 0x3c5a66 }, skirt: 0xefece4, casing: 0xefece4 },
        lamp: { kind: "cone", module: 2.6, r: 4.6, i: 0.46, color: 0xffe6c0, shade: 0x2f4a56, drop: 0.7 }, cnt: { style: "tile", body: 0xe8efec, trim: 0x3c5a66, top: 0xc09464, topMat: "wood" }, seat: { cloth: 0x3c5a66, clothD: 0x2c434c, wood: 0xbd9058, metal: 0x2c3034, top: 0xc99e68, shade: 0x2f4a56 } },
    ],
    bistro: { floor: ["parquet", 0xd8b488], ceil: ["tin", 0xe9dcc0, 0xe9dcc0], wall: { tint: 0xd8bb84, dado: { h: 1.15, mat: "veneer", tint: 0x7c5236, cap: 0x4a2e1e }, skirt: 0x4a2e1e, casing: 0x5a3a26, crown: 0xe9dcc0 },
      lamp: { kind: "globe", module: 2.8, r: 4.6, i: 0.4, color: 0xffd9a2 }, cnt: { style: "panel", body: 0x6a4228, trim: BRASS, top: 0xd8d4cc, topMat: "marble" }, seat: { cloth: 0x6e2226, clothD: 0x4e181c, wood: 0x5a3a26, metal: BRASS, top: 0xf0ede4, shade: 0xe9d8b0 } },
    chowder: { floor: ["plank", 0xb8a890], ceil: ["timber", 0xd8d4c8, 0x7a6248], wall: { mat: "bead", tint: 0xdfe4e0, dado: { h: 1.05, mat: "bead", tint: 0x4a6a80, cap: 0xe8e6de }, skirt: 0x3a5466, casing: 0xe8e6de },
      lamp: { kind: "cone", module: 2.7, r: 4.8, i: 0.5, color: 0xffe2b4, shade: 0x2f5060, drop: 0.6 }, cnt: { style: "bead", body: 0x4a6a80, trim: 0xe8e6de, top: 0x9a7048, topMat: "wood" }, seat: { cloth: 0x35526a, clothD: 0x273e50, wood: 0x9a7048, metal: 0x4a4e52, top: 0xa87c50, shade: 0x2f5060 } },
    pizza: { floor: ["quarry", 0xffffff], ceil: ["tin", 0xe8e0cc, 0xe8e0cc], wall: { tint: 0xeadfc4, dado: { h: 1.2, mat: "subway", tint: 0xffffff, cap: 0x2f6a40 }, skirt: 0x2f4a34, casing: 0xe0d6be },
      lamp: { kind: "cone", module: 2.5, r: 4.6, i: 0.48, color: 0xffe4b6, shade: 0x9a2a22, drop: 0.7 }, cnt: { style: "tile", body: 0xffffff, trim: 0x2f6a40, top: ST }, seat: { cloth: 0x2f6a40, clothD: 0x224c2e, wood: 0xb08050, metal: 0x3a3c40, top: 0xe8e2d2, shade: 0x9a2a22 } },
    noodle: { floor: ["tile", 0x7c7a76], ceil: ["open", 0x2c2a28], wall: { mat: "veneer", tint: 0x9a7048, dado: { h: 1.1, mat: "tile", tint: 0x3a4a48, cap: 0x2a1c14 }, skirt: 0x221812, casing: 0x2a1c14 },
      lamp: { kind: "lantern", module: 2.5, r: 4.6, i: 0.46, color: 0xffc27c, shade: 0xc8402a, drop: 0.45 }, cnt: { style: "plank", body: 0xd8b48c, trim: 0x9a2a22, top: 0xc89a62, topMat: "wood" }, seat: { cloth: 0x8a2a22, clothD: 0x641f19, wood: 0x8a5e3a, metal: 0x2a2c30, top: 0xb98a56, shade: 0xc8402a } },
    taqueria: { floor: ["quarry", 0xffe8d0], ceil: ["timber", 0xe6d2ac, 0x6a4a2e], wall: { tint: 0xe2a24a, dado: { h: 1.05, mat: "tile", tint: 0x3f93a8, cap: 0xd8542c }, skirt: 0x2f6a7a, casing: 0x2f7f8c },
      lamp: { kind: "cone", module: 2.6, r: 4.8, i: 0.48, color: 0xffe0a8, shade: 0xc8782a, drop: 0.55 }, cnt: { style: "tile", body: 0x55a0b0, trim: 0xd8542c, top: 0xb07a48, topMat: "wood" }, seat: { cloth: 0xc8462c, clothD: 0x943420, wood: 0x3f8f9a, metal: 0x3a3c40, top: 0xc8965a, shade: 0xc8782a } },
    gelato: { floor: ["hex", 0xffffff], ceil: ["plaster", 0xf6f3ea, 0xffffff], wall: { tint: 0xf0c9c0, dado: { h: 1.1, mat: "subway", tint: 0xffffff, cap: 0x7ab8a8 }, skirt: 0xf2efe8, casing: 0xffffff, crown: 0xffffff },
      lamp: GLOBE, cnt: { style: "stone", body: 0xffffff, trim: BRASS, top: 0xffffff, topMat: "marble" }, seat: { cloth: 0x7ab8a8, clothD: 0x5b8f82, wood: 0xe8d8c0, metal: 0xf0ece4, top: 0xf6f4ee, shade: 0xf0c9c0 } },
    bakery: { floor: ["quarry", 0xffffff], ceil: ["tin", 0xf4efe2, 0xf4efe2], wall: { tint: 0xecdfc4, dado: { h: 1.35, mat: "subway", tint: 0xffffff, cap: 0x8a6a44 }, skirt: 0x7a5a3a, casing: 0xe6dcc8 },
      lamp: { kind: "cone", module: 2.5, r: 4.6, i: 0.5, color: 0xffe8c0, shade: 0xf0ece2, drop: 0.65 }, cnt: { style: "panel", body: 0xd8c8a8, trim: 0x8a6a44, top: 0xd8b07a, topMat: "wood" }, seat: { cloth: 0xb08a5a, clothD: 0x86683f, wood: 0xa87a4a, metal: 0x3a3c40, top: 0xe8ddc6, shade: 0xf0ece2 } },
    deli: { floor: ["checker", 0xe2eadb], ceil: ["tin", 0xeeeadc, 0xeeeadc], wall: { tint: 0xe6e0c8, dado: { h: 1.5, mat: "subway", tint: 0xffffff, cap: 0x2f5a3a }, skirt: 0x2a3a2e, casing: 0xe0dac6 },
      lamp: { kind: "panel", module: 2.5, r: 4.8, i: 0.42 }, cnt: { style: "tile", body: 0xffffff, trim: 0x2f5a3a, top: ST }, seat: { cloth: 0x2f5a3a, clothD: 0x22422b, wood: 0xa87a4a, metal: 0x9aa0a4, top: 0xe8e6dc, shade: 0x2f5a3a } },
    butcher: { floor: ["quarry", 0xf0d8d0], ceil: ["tbar", 0xffffff], wall: { tint: 0xeeeae0, dado: { h: 1.9, mat: "subway", tint: 0xffffff, cap: 0x8a2a28 }, skirt: 0x8a8d90, casing: 0xe8e6de },
      lamp: TROFF, cnt: { style: "tile", body: 0xffffff, trim: 0x8a2a28, top: ST }, seat: { cloth: 0x8a2a28, clothD: 0x641f1e, wood: 0xb58a5a, metal: STD, top: 0xe8e6dc, shade: 0x8a2a28 } },
    fishmonger: { floor: ["tile", 0x9fb0b4], ceil: ["bead", 0xeef0ec, 0xe4e8e4], wall: { tint: 0xe2eaea, dado: { h: 1.9, mat: "subway", tint: 0xffffff, cap: 0x2f5f8a }, skirt: 0x7a8a90, casing: 0xe6eaea },
      lamp: { kind: "cone", module: 2.5, r: 4.8, i: 0.5, color: 0xf6f8ff, shade: 0x2f5f8a, drop: 0.6 }, cnt: { style: "tile", body: 0xffffff, trim: 0x2f5f8a, top: ST }, seat: { cloth: 0x2f5f8a, clothD: 0x234766, wood: 0xa8865a, metal: STD, top: 0xe6e8e6, shade: 0x2f5f8a } },
    corner: { floor: ["vinyl", 0xe6e2d8], ceil: ["tbar", 0xf4f2ea], wall: { tint: 0xe2ddce, dado: { h: 0.22, mat: "flat", tint: 0x6e6a62 }, skirt: 0x3a3a3c, casing: 0xd2cdc0 },
      lamp: { kind: "strip", module: 2.4, r: 5.0, i: 0.44, len: 1.5 }, cnt: { style: "laminate", body: 0x7a5a40, trim: 0xb8302a, top: 0xd0c4ac } },
    grocer: { floor: ["wood", 0xc8a478], ceil: ["tin", 0xeae4d2, 0xeae4d2], wall: { tint: 0xe6ddc2, dado: { h: 1.05, mat: "bead", tint: 0x4c6a4e, cap: 0x3c5540 }, skirt: 0x34493a, casing: 0x4c6a4e },
      lamp: { kind: "cone", module: 2.6, r: 4.8, i: 0.48, color: 0xffecc8, shade: 0x2f4a36, drop: 0.6 }, cnt: { style: "bead", body: 0x4c6a4e, trim: 0x34493a, top: 0xb08050, topMat: "wood" } },
    liquor: { floor: ["wood", 0x9a7654], ceil: ["tbar", 0xeee8d8], wall: { mat: "veneer", tint: 0x9a7450, dado: { h: 0.2, mat: "flat", tint: 0x2a1e18 }, skirt: 0x2a1e18, casing: 0x4a3222 },
      lamp: { kind: "panel", module: 2.6, r: 5.0, i: 0.4, color: 0xffedd0 }, cnt: { style: "panel", body: 0x5a3a26, trim: 0x8a6a34, top: 0x3a2a20, topMat: "wood" } },
    news: { floor: ["checker", 0xe8e0cc], ceil: ["tin", 0xe6dcc4, 0xe6dcc4], wall: { tint: 0xd8cba6, dado: { h: 1.05, mat: "bead", tint: 0x3a5244, cap: 0x2c3e34 }, skirt: 0x26362d, casing: 0x3a5244 },
      lamp: GLOBE, cnt: { style: "panel", body: 0x3a5244, trim: BRASS, top: 0x8a5e3a, topMat: "wood" } },
    dutyfree: { floor: ["marble", 0xf0ece4], ceil: ["plaster", 0xf8f7f3, 0xffffff], wall: { tint: 0xeeece6, skirt: 0xb8a26a, casing: 0xd8d2c4 },
      lamp: { kind: "can", module: 1.7, r: 4.4, i: 0.4, color: 0xfff6e6 }, cnt: { style: "stone", body: 0xe8e4da, trim: BRASS, top: 0xffffff, topMat: "marble" } },
    produce: { floor: ["plank", 0xd8c4a4], ceil: ["bead", 0xf0ece0, 0xe2ddcc], wall: { mat: "bead", tint: 0xe8e2d0, dado: { h: 1.05, mat: "bead", tint: 0x6a8a56, cap: 0xe8e2d0 }, skirt: 0x4c6440, casing: 0xe8e2d0 },
      lamp: { kind: "cone", module: 2.6, r: 4.8, i: 0.5, color: 0xffeed0, shade: 0x4c6440, drop: 0.6 }, cnt: { style: "plank", body: 0xffffff, trim: 0x4c6440, top: 0xb08a5a, topMat: "wood" } },
    general: { floor: ["plank", 0xc4a47c], ceil: ["bead", 0xe6dcc4, 0x8a6a48], wall: { mat: "bead", tint: 0xdccfae, dado: { h: 1.0, mat: "plank", tint: 0xb48c60, cap: 0x5a3e28 }, skirt: 0x4a3222, casing: 0x5a3e28 },
      lamp: { kind: "cone", module: 2.7, r: 4.9, i: 0.5, color: 0xffe4b8, shade: 0x2f4a36, drop: 0.55 }, cnt: { style: "panel", body: 0x7a5434, trim: 0x4a3222, top: 0xa87a4a, topMat: "wood" } },
    feed: { floor: ["concrete", 0xcabfae], ceil: ["timber", 0xd8bc8c, 0x7a5a3a], wall: { mat: "plank", tint: 0xd8b890, skirt: 0x4a3626, casing: 0x6a4c32 },
      lamp: { kind: "cone", module: 2.9, r: 5.2, i: 0.52, color: 0xffe6bc, shade: 0x5a6a5a, drop: 0.5 }, cnt: { style: "plank", body: 0xffffff, trim: 0x4a3626, top: 0x9a7248, topMat: "wood" } },
    chandlery: { floor: ["plank", 0xa8967c], ceil: ["timber", 0xd0c8b4, 0x5a4a38], wall: { mat: "bead", tint: 0xd8dad2, dado: { h: 1.1, mat: "bead", tint: 0x33506a, cap: 0xd8b85a }, skirt: 0x263c50, casing: 0x33506a },
      lamp: { kind: "cone", module: 2.8, r: 5.0, i: 0.5, color: 0xffe4b8, shade: 0x33506a, drop: 0.55 }, cnt: { style: "plank", body: 0xe8dcc8, trim: 0x33506a, top: 0x8a6440, topMat: "wood" } },
    hardware: { floor: ["concrete", 0xd8d2c6], ceil: ["open", 0xd6d4cc], wall: { tint: 0xd8d2c2, dado: { h: 1.1, mat: "flat", tint: 0x8a4a2a }, skirt: 0x3a3632, casing: 0x6a625a },
      lamp: { kind: "fluoro", module: 2.7, r: 5.2, i: 0.46, len: 1.3 }, cnt: { style: "plank", body: 0xe8d0b0, trim: 0x2a2826, top: 0x9a7248, topMat: "wood" } },
    parts: { floor: ["concrete", 0xbcbcb8], ceil: ["open", 0xc8cacb], wall: { tint: 0xd2d4d2, dado: { h: 1.2, mat: "flat", tint: 0x2f4a6a }, skirt: 0x26282b, casing: 0x5a5e62 },
      lamp: { kind: "fluoro", module: 2.7, r: 5.2, i: 0.46, len: 1.3 }, cnt: { style: "steel", body: 0x9aa0a4, trim: 0xd8a02a, top: 0x3a3c40 } },
    electronics: { floor: ["vinyl", 0xdfe2e4], ceil: ["open", 0x33363a], wall: { tint: 0xe6e8ea, dado: { h: 0.16, mat: "flat", tint: 0x2a2d31 }, skirt: 0x2a2d31, casing: 0x3a3e44 },
      lamp: { kind: "track", module: 2.4, r: 5.0, i: 0.5, color: 0xf6f8ff }, cnt: { style: "laminate", body: 0xe8eaec, trim: 0x2f9a92, top: 0x2a2d31 } },
    phones: { floor: ["wood", 0xe8d8bc], ceil: ["plaster", 0xf6f6f4, 0xffffff], wall: { tint: 0xeef0f0, skirt: 0xf4f4f2, casing: 0xe2e4e4 },
      lamp: { kind: "can", module: 1.7, r: 4.4, i: 0.42, color: 0xfbfcff }, cnt: { style: "laminate", body: 0xf0f2f2, trim: 0x3a6ab8, top: 0xb58a5a, topMat: "wood" } },
    camera: { floor: ["wood", 0x9a7452], ceil: ["plaster", 0xe8e4da, 0xf0ece2], wall: { tint: 0x5e6664, dado: { h: 1.0, mat: "veneer", tint: 0x7a5236, cap: 0x3a2618 }, skirt: 0x2e2018, casing: 0x3a2618, crown: 0xe8e4da },
      lamp: { kind: "can", module: 1.8, r: 4.6, i: 0.46, color: 0xfff0d4 }, cnt: { style: "panel", body: 0x5a3a26, trim: BRASS, top: 0x3a2a20, topMat: "wood" } },
    books: { floor: ["wood", 0xa87c54], ceil: ["plaster", 0xeee6d4, 0xf0eada], wall: { tint: 0x45604f, dado: { h: 0.95, mat: "veneer", tint: 0x8a5e3c, cap: 0x4a3020 }, skirt: 0x3e281a, casing: 0x5a3c28, crown: 0xf0eada },
      lamp: { kind: "globe", module: 2.7, r: 4.8, i: 0.46, color: 0xffe2b4 }, cnt: { style: "panel", body: 0x6a4428, trim: BRASS, top: 0x8a5e3a, topMat: "wood" }, seat: { cloth: 0x7a2e2a, clothD: 0x5a221f, wood: 0x6a4428, metal: BRASS, top: 0x8a5e3a, shade: 0x2f5a44 } },
    optician: { floor: ["wood", 0xe2cba4], ceil: ["plaster", 0xf8f8f5, 0xffffff], wall: { tint: 0xe9ecea, dado: { h: 0.14, mat: "flat", tint: 0xf6f6f2 }, skirt: 0xf6f6f2, casing: 0xf2f2ee },
      lamp: { kind: "can", module: 1.7, r: 4.4, i: 0.42, color: 0xfffaf0 }, cnt: { style: "laminate", body: 0xeef0ee, trim: 0x3a7a8a, top: 0xc09a68, topMat: "wood" } },
    pharmacy: { floor: ["vinyl", 0xc4d0c6], ceil: ["tbar", 0xffffff], wall: { tint: 0xeceee8, dado: { h: 1.0, mat: "flat", tint: 0xa9c9b4, cap: 0xd8dcd4 }, skirt: 0x5a6a60, casing: 0xdcdfd8 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xf0f2ee, trim: 0x2f8a5a, top: 0x3a3e40 } },
    hospital: { floor: ["vinyl", 0xdce4e4], ceil: ["tbar", 0xffffff], wall: { tint: 0xe6ebe9, dado: { h: 1.0, mat: "flat", tint: 0x9dbcc6, cap: 0xc6a878 }, skirt: 0x6a7a80, casing: 0xc6a878 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xc6a878, trim: 0x5b8bb0, top: 0xe8ecec } },
    barber: { floor: ["hex", 0xffffff], ceil: ["tin", 0xf0eadc, 0xf0eadc], wall: { tint: 0xd9dccb, dado: { h: 1.15, mat: "subway", tint: 0xffffff, cap: 0x8a2a28 }, skirt: 0x2a2c30, casing: 0x5a3c28 },
      lamp: GLOBE, cnt: { style: "panel", body: 0x6a4428, trim: BRASS, top: 0xf0ede6, topMat: "marble" } },
    gym: { floor: ["rubber", 0x55585c], ceil: ["open", 0x26282b], wall: { tint: 0xc9cbc8, dado: { h: 1.3, mat: "flat", tint: 0x2c3034, cap: 0xd8a02a }, skirt: 0x1c1e21, casing: 0x2c3034 },
      lamp: { kind: "fluoro", module: 2.7, r: 5.2, i: 0.5, len: 1.4 }, cnt: { style: "steel", body: 0x34383d, trim: 0xd8a02a, top: 0x4a4e52 } },
    gas: { floor: ["vinyl", 0xe8e8e4], ceil: ["tbar", 0xffffff], wall: { tint: 0xe6e6e0, dado: { h: 1.0, mat: "subway", tint: 0xffffff, cap: 0xb8302a }, skirt: 0x3a3a3c, casing: 0xd8d8d2 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xd8dadc, trim: 0xb8302a, top: 0x5a5e62 } },
    store: { floor: ["vinyl", 0xeae8e0], ceil: ["tbar", 0xffffff], wall: { tint: 0xe8e4d6, dado: { h: 1.0, mat: "flat", tint: 0xb9c4a6, cap: 0xd8d4c6 }, skirt: 0x4a4c48, casing: 0xdcd8ca },
      lamp: TROFF, cnt: { style: "laminate", body: 0xd8d4c8, trim: 0x4a7a4a, top: 0xb58a5a, topMat: "wood" } },
    eyewear: { floor: ["wood", 0xe2cba4], ceil: ["plaster", 0xf8f8f5, 0xffffff], wall: { tint: 0xe9ecea, skirt: 0xf6f6f2, casing: 0xf2f2ee },
      lamp: { kind: "can", module: 1.8, r: 4.4, i: 0.42, color: 0xfffaf0 }, cnt: { style: "laminate", body: 0xeef0ee, trim: 0x3a7a8a, top: 0xc09a68, topMat: "wood" } },
    shoes: { floor: ["wood", 0xc8a478], ceil: ["plaster", 0xf2efe8, 0xf6f4ee], wall: { tint: 0x5d6660, dado: { h: 0.16, mat: "flat", tint: 0x22211f }, skirt: 0x22211f, casing: 0x22211f },
      lamp: { kind: "can", module: 1.8, r: 4.4, i: 0.46, color: 0xffefd8 }, cnt: { style: "panel", body: 0x6e4a30, trim: BRASS, top: 0xe8e2d6, topMat: "marble" } },
    drugs: { floor: ["concrete", 0xa89f90], ceil: ["tbar", 0xc4bca9], wall: { tint: 0xb0a68e, dado: { h: 1.0, mat: "bead", tint: 0x7a7258, cap: 0x5a5444 }, skirt: 0x4a4438, casing: 0x5a5444 },
      lamp: { kind: "bulb", module: 3.6, r: 4.2, i: 0.45, color: 0xffe0a0, drop: 0.5 }, cnt: { style: "plank", body: 0xc8b8a0, trim: 0x3a3428, top: 0x5a4c3a, topMat: "wood" } },
    security: { floor: ["vinyl", 0xccd0d6], ceil: ["tbar", 0xffffff], wall: { tint: 0xd8dcde, dado: { h: 1.0, mat: "flat", tint: 0x6a7a88, cap: 0x8a949c }, skirt: 0x3a4248, casing: 0x8a949c }, lamp: TROFF, cnt: { style: "laminate", body: 0x49566b, trim: 0x49a0c0, top: 0x5a6270 } },
    lumber: "feed",
    outfitter: [
      { floor: ["plank", 0xb8926a], ceil: ["bead", 0xe8dfca, 0x7a5a3c], wall: { tint: 0xe2d6b8, dado: { h: 1.0, mat: "plank", tint: 0x9a7048, cap: 0x4a3222 }, skirt: 0x3e2a1c, casing: 0x4a3222 }, lamp: { kind: "globe", module: 2.8, r: 4.8, i: 0.46, color: 0xffeacb }, cnt: { style: "panel", body: 0x8a5c3a, trim: BRASS, top: 0x5a3c26, topMat: "wood" } },
      { floor: ["wood", 0xc29a70], ceil: ["tin", 0xe6dfcc, 0xe6dfcc], wall: { tint: 0xcfd6c8, dado: { h: 1.0, mat: "bead", tint: 0x5a7064, cap: 0x3c4c44 }, skirt: 0x33403a, casing: 0x3c4c44 }, lamp: { kind: "cone", module: 2.7, r: 4.8, i: 0.48, color: 0xffe6c2, shade: 0x33463c }, cnt: { style: "bead", body: 0x5a7064, trim: 0x44564c, top: 0x9a6c44, topMat: "wood" } },
    ],
    blasting: { floor: ["concrete", 0xc4bcae], ceil: ["timber", 0xc8b48c, 0x6a5238], wall: { mat: "plank", tint: 0xc4a882, dado: { h: 1.1, mat: "flat", tint: 0xa8362a, cap: 0x2e2a28 }, skirt: 0x2e2a28, casing: 0x5a4632 }, lamp: { kind: "cone", module: 2.8, r: 4.8, i: 0.46, color: 0xffe2b4, shade: 0x2f3a36 }, cnt: { style: "plank", body: 0x8a6844, trim: 0x4a4e52, top: ST } },
    bail: { floor: ["vinyl", 0xb8b09c], ceil: ["tbar", 0xeee8da], wall: { tint: 0xd6ccae, dado: { h: 1.15, mat: "veneer", tint: 0x7a5636, cap: 0x4a3222 }, skirt: 0x2e221a, casing: 0x4a3222 }, lamp: TROFF, cnt: { style: "panel", body: 0x6e4a30, trim: BRASS, top: 0x3e2a1e, topMat: "wood" } },
    sheriff: { floor: ["plank", 0xb89470], ceil: ["bead", 0xe4dcc6, 0x8a6a48], wall: { tint: 0xd8cdae, dado: { h: 1.15, mat: "bead", tint: 0x7a5a3c, cap: 0x4a3322 }, skirt: 0x3a281c, casing: 0x5a3e28 }, lamp: { kind: "globe", module: 3.0, r: 5.0, i: 0.44, color: 0xffeacb }, cnt: { style: "panel", body: 0x7a5236, trim: BRASS, top: 0x5a3c26, topMat: "wood" } },
    firestation: { floor: ["concrete", 0xb8b4ac], ceil: ["open", 0xe2e0da], wall: { mat: "subway", tint: 0xe8e4d8, dado: { h: 1.25, mat: "subway", tint: 0xa8322c, cap: 0x7a2420 }, skirt: 0x2a2c30, casing: 0x7a2420 }, lamp: { kind: "fluoro", module: 3.0, r: 5.4, i: 0.55, len: 1.5 }, cnt: { style: "panel", body: 0x6a3a28, trim: BRASS, top: 0x3a2a20, topMat: "wood" } },
    chop: { floor: null, ceil: ["open", 0xc8c6be], wall: { tint: 0xcfcdc4, dado: { h: 1.35, mat: "flat", tint: 0x5a6468, cap: 0xc8a02a }, skirt: 0x2a2c2e, casing: 0x4a4e50 }, lamp: { kind: "fluoro", module: 3.0, r: 5.4, i: 0.5, len: 1.5 } },
    clothing: { floor: ["wood", 0xd8b88c], ceil: ["open", 0xe8e6e0], wall: { tint: 0xe8e2d6, skirt: 0xf0ece4, casing: 0x3a3c40 }, lamp: { kind: "track", module: 2.5, r: 5.0, i: 0.5, color: 0xfff4e0 } },
    guns: { floor: ["concrete", 0xc8c2b6], ceil: ["tbar", 0xeeece4], wall: { mat: "veneer", tint: 0xa87e54, dado: { h: 0.16, mat: "flat", tint: 0x26221e }, skirt: 0x26221e, casing: 0x4a3626 }, lamp: TROFF },
    jewelry: { floor: ["carpet", 0x9298a8], ceil: ["plaster", 0xf4f1ea, 0xf8f6f0], wall: { tint: 0xd8d2c6, dado: { h: 1.0, mat: "veneer", tint: 0x6a4630, cap: BRASS }, skirt: 0x3a261a, casing: 0x5a3c28, crown: 0xf8f6f0 }, lamp: { kind: "can", module: 1.7, r: 4.4, i: 0.44, color: 0xfff2da } },
    pawn: { floor: ["vinyl", 0xcfc2aa], ceil: ["tbar", 0xe8e0cc], wall: { tint: 0xd2c6a8, dado: { h: 1.1, mat: "veneer", tint: 0x9a7650, cap: 0x4a3626 }, skirt: 0x3a2c22, casing: 0x5a4430 }, lamp: { kind: "strip", module: 2.6, r: 5.0, i: 0.42, len: 1.5 } },
    carlot: { floor: ["terrazzo", 0xb6babd], ceil: ["plaster", 0xf4f5f5, 0xffffff], wall: { tint: 0xe6e8e8, skirt: 0x3a3e42, casing: 0x3a3e42 }, lamp: { kind: "can", module: 2.0, r: 5.4, i: 0.5, color: 0xfbfcff } },
    casino: { floor: ["gaming", 0xffffff], ceil: ["plaster", 0xc8a888, BRASS], wall: { tint: 0xa8484a, dado: { h: 1.05, mat: "veneer", tint: 0x7a4e32, cap: BRASS }, skirt: 0x3a2418, casing: BRASS, crown: BRASS }, lamp: { kind: "dome", module: 3.4, r: 5.0, i: 0.42, color: 0xffdcb4 } },
    bank: [
      { floor: ["terrazzo", 0xf2ebdc], ceil: ["plaster", 0xf4eedf, 0xf4eedf], wall: { tint: 0xe2d8c0, dado: { h: 1.08, mat: "marble", tint: 0xb9ad94, cap: 0x4a3a28 }, skirt: 0x2a221a, casing: 0x4a2e1c, crown: 0xf2ead8 }, lamp: { kind: "globe", module: 3.4, r: 5.4, i: 0.5, color: 0xfff0d4, drop: 0.5 } },
      { floor: ["marble", 0xe4dccc], ceil: ["plaster", 0xf6f3ea, 0xf6f3ea], wall: { tint: 0xdfdacb, dado: { h: 1.08, mat: "veneer", tint: 0x7a4e30, cap: BRASS }, skirt: 0x2e1c12, casing: 0x5a3822, crown: 0xf4f0e4 }, lamp: { kind: "can", module: 2.0, r: 5.2, i: 0.48, color: 0xfff4de } }],
    // the rooms behind a planned shop, or a bank's counter: painted block, lay-in tile, a tube
    backroom: { floor: null, ceil: ["tbar", 0xeeebe2], wall: { tint: 0xd9d5c8, dado: { h: 1.2, mat: "flat", tint: 0xa9ada4, cap: 0x8a8d86 }, skirt: 0x4a4a46, casing: 0x6a6e73 }, lamp: { kind: "panel", module: 3.0, r: 5.0, i: 0.42 } },
    realtor: { floor: ["wood", 0xffffff], ceil: ["plaster", 0xf6f5f1, 0xffffff], wall: { tint: 0xe8e6de, skirt: 0xf4f2ec, casing: 0xf0eee8 }, lamp: { kind: "can", module: 1.8, r: 4.4, i: 0.42, color: 0xfff6e6 } },
    // ---- bars
    pub: { floor: ["wood", 0x9a6c46], ceil: ["tin", 0x7a4a34, 0x6a3e2c], wall: { tint: 0x3f5a48, dado: { h: 1.2, mat: "veneer", tint: 0x6a4228, cap: 0x3a2214 }, skirt: 0x2e1c12, casing: 0x4a2e1c },
      lamp: { kind: "cone", module: 3.0, r: 4.6, i: 0.36, color: 0xffcf92, shade: 0x2f4a3a, drop: 0.6 }, cnt: { style: "panel", body: 0x4a2c1a, trim: BRASS, top: 0x5a3622, topMat: "wood" }, seat: { cloth: 0x5a2420, clothD: 0x421a17, wood: 0x6a4228, metal: BRASS, top: 0x7a4e30, shade: 0x2f4a3a } },
    tavern: "pub",
    saloon: { floor: ["plank", 0xb08a60], ceil: ["bead", 0xb08c5c, 0x6a4a2e], wall: { mat: "bead", tint: 0xc49a5e, dado: { h: 1.1, mat: "plank", tint: 0x8a5e3a, cap: 0x4a2e1c }, skirt: 0x3a2416, casing: 0x5a3a24 },
      lamp: { kind: "globe", module: 3.0, r: 4.6, i: 0.38, color: 0xffc888 }, cnt: { style: "panel", body: 0x5a341e, trim: BRASS, top: 0x6a4226, topMat: "wood" }, seat: { cloth: 0x7a2e22, clothD: 0x58221a, wood: 0x7a5030, metal: BRASS, top: 0x8a5c38, shade: 0x7a2e22 } },
    dockbar: { floor: ["plank", 0x9a8468], ceil: ["timber", 0xb8a684, 0x4a3a2a], wall: { mat: "bead", tint: 0x8fa0a0, dado: { h: 1.1, mat: "plank", tint: 0x7a6048, cap: 0x33241a }, skirt: 0x2a201a, casing: 0x3a4e58 },
      lamp: { kind: "cone", module: 3.0, r: 4.6, i: 0.38, color: 0xffd298, shade: 0x33464e, drop: 0.55 }, cnt: { style: "plank", body: 0xc8a884, trim: 0x33241a, top: 0x6a4a30, topMat: "wood" }, seat: { cloth: 0x33505e, clothD: 0x263c46, wood: 0x6a4a30, metal: 0x5a5e60, top: 0x7a5838, shade: 0x33464e } },
    lodge: { floor: ["plank", 0xc09a6c], ceil: ["timber", 0xc89c66, 0x6a4428], wall: { mat: "plank", tint: 0xc8945a, dado: { h: 0.9, mat: "brick", tint: 0xb0aca4, cap: 0x5a3a22 }, skirt: 0x3a2616, casing: 0x6a4428 },
      lamp: { kind: "cone", module: 3.0, r: 4.6, i: 0.4, color: 0xffcf94, shade: 0x6a2a22, drop: 0.5 }, cnt: { style: "plank", body: 0xe8b480, trim: 0x3a2616, top: 0x8a5c36, topMat: "wood" }, seat: { cloth: 0x7a2a26, clothD: 0x5a1f1c, wood: 0x9a6a3e, metal: 0x4a4038, top: 0xa8764a, shade: 0x6a2a22 } },
    cocktail: { floor: ["parquet", 0x8a6448], ceil: ["plaster", 0x2e3a3c, 0x3a484a], wall: { tint: 0x2f4a4e, dado: { h: 1.0, mat: "veneer", tint: 0x4a2e20, cap: BRASS }, skirt: 0x20140e, casing: 0x3a2418, crown: 0x3a484a },
      lamp: { kind: "can", module: 2.1, r: 4.2, i: 0.34, color: 0xffcf96 }, cnt: { style: "stone", body: 0x2a3638, trim: BRASS, top: 0x3a4648, topMat: "marble" }, seat: { cloth: 0x7a4a2a, clothD: 0x5a361f, wood: 0x4a2e20, metal: BRASS, top: 0x3a2a22, shade: 0xb8954a } },
    hall: { floor: ["wood", 0xc09468], ceil: ["bead", 0xe2dcc8, 0x8a6a48], wall: { tint: 0xdccfae, dado: { h: 1.2, mat: "bead", tint: 0x8a6a48, cap: 0x5a4028 }, skirt: 0x4a3422, casing: 0x5a4028 },
      lamp: { kind: "globe", module: 3.0, r: 4.8, i: 0.42, color: 0xffe0b0 }, cnt: { style: "bead", body: 0x8a6a48, trim: 0x5a4028, top: 0x7a5434, topMat: "wood" }, seat: { cloth: 0x4a5a3a, clothD: 0x37432b, wood: 0x9a7248, metal: STD, top: 0xb08a5a, shade: 0x4a5a3a } },
  };
  function look(form, h) { let L = LOOKS[form]; if (typeof L === "string") L = LOOKS[L]; if (Array.isArray(L)) L = L[Math.min(L.length - 1, Math.floor((h || 0) * L.length))]; return L || CIVIC[form] || null; }

  /* ----------------------------------------------------- THE CEILING, AND WHAT IS IN IT */
  function grid(R, m, skip, fn) {
    const nx = Math.max(1, Math.round((R.x1 - R.x0) / m)), nz = Math.max(1, Math.round((R.z1 - R.z0) / m));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = R.x0 + (i + 0.5) * (R.x1 - R.x0) / nx, z = R.z0 + (j + 0.5) * (R.z1 - R.z0) / nz; if (!skip(x, z)) fn(x, z, i, j, nx, nz); }
  }
  const inHoles = function (B, x, z, p) { for (const h of B.holes()) if (x > h.x0 - p && x < h.x1 + p && z > h.z0 - p && z < h.z1 + p) return true; return false; };
  function ceiling(B, R, L, rooms, lampOff) {
    const kind = L.ceil[0], tint = L.ceil[1], trim = L.ceil[2] == null ? tint : L.ceil[2], y = B.ceil, W = R.x1 - R.x0, D = R.z1 - R.z0, alongX = W >= D;
    const inRooms = function (x, z, m) { for (const r of rooms) if (x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return true; return false; };
    const skip = function (x, z) { return inRooms(x, z, 0.3) || inHoles(B, x, z, 0.4); };
    const mat = kind === "tbar" ? "ceiling" : kind === "tin" ? "tin" : kind === "bead" ? "bead" : kind === "open" ? "deck" : kind === "timber" ? "plank" : "plaster";
    B.plane(R.x0, R.z0, R.x1, R.z1, y - 0.012, mat, tint, { cell: 1.2, down: true });
    let under = 0;                                                     // how far the structure hangs: the lights clear it
    const lamps = []; if (!lampOff) grid(R, L.lamp.module, skip, function (x, z) { lamps.push([x, z]); });
    const lampBy = function (x, z) { return lamps.some(function (q) { return Math.abs(q[0] - x) < 0.63 && Math.abs(q[1] - z) < 0.63; }); };
    // a member across the short way at p along the long one, broken at a stair or a lift
    const across = function (p, half, fn) {
      const a = alongX ? R.z0 : R.x0, b = alongX ? R.z1 : R.x1; let segs = [[a, b]];
      for (const h of B.holes()) { const h0 = alongX ? h.x0 : h.z0, h1 = alongX ? h.x1 : h.z1, c0 = alongX ? h.z0 : h.x0, c1 = alongX ? h.z1 : h.x1; if (p + half < h0 || p - half > h1) continue;
        const n = []; for (const s of segs) { if (s[1] <= c0 || s[0] >= c1) n.push(s); else { if (c0 - s[0] > 0.3) n.push([s[0], c0]); if (s[1] - c1 > 0.3) n.push([c1, s[1]]); } } segs = n; }
      for (const s of segs) fn(s[0], s[1]);
    };
    const bar = function (p, a, b, yb, h, t, col, o) { const m = (a + b) / 2; if (alongX) B.box(p, yb + h / 2, m, t, h, b - a, col, o); else B.box(m, yb + h / 2, p, b - a, h, t, col, o); };
    const lo = alongX ? R.x0 : R.z0, hi = alongX ? R.x1 : R.z1, span = hi - lo;
    if (kind === "timber") {
      const n = Math.max(2, Math.round(span / 1.55)), bh = Math.min(0.2, B.ceil - B.fy - 2.55);
      if (bh > 0.08) { for (let i = 0; i <= n; i++) { const p = lo + span * i / n + (i === 0 ? 0.07 : i === n ? -0.07 : 0); across(p, 0.07, function (a, b) { bar(p, a, b, y - 0.012 - bh, bh, 0.14, trim, { mat: "wood", faces: 1 | 2 | 8 | 16 | 32 }); }); } under = bh; }
    } else if (kind === "open") {
      const dark = ((tint >> 16) & 255) < 110, st = dark ? 0x2c2d2f : 0xc4c4be, dp = Math.min(0.3, B.ceil - B.fy - 2.55);
      if (dp > 0.12) {
        const n = Math.max(2, Math.round(span / 1.7)), pit = phone() ? 1.7 : 0.85, y1 = y - 0.012, y0 = y1 - dp;
        for (let i = 1; i < n; i++) {
          const p = lo + span * i / n;
          across(p, 0.05, function (a, b) {
            for (const q of phone() ? [0] : [-0.028, 0.028]) { bar(p + q, a, b, y1 - 0.05, 0.05, 0.036, st, { faces: 1 | 2 | 8 }); bar(p + q, a, b, y0, 0.044, 0.036, st); }
            const k = Math.max(2, Math.round((b - a) / pit)); let up = true;
            for (let j = 0; j < k; j++) { const s0 = a + (b - a) * j / k, s1 = a + (b - a) * (j + 1) / k, ya = up ? y1 - 0.05 : y0 + 0.03, yb = up ? y0 + 0.03 : y1 - 0.05; up = !up;
              if (alongX) B.beam(p, ya, s0, p, yb, s1, 0.02, 0.02, st, { noEnds: true }); else B.beam(s0, ya, p, s1, yb, p, 0.02, 0.02, st, { noEnds: true }); }
          });
        }
        under = dp;
        // the supply duct down the long way: spiral pipe under the joists, a band each metre, registers cut in its side
        const r = 0.15, off = (alongX ? D : W) * 0.27, cy = y0 - r - 0.03, mid = alongX ? (R.z0 + R.z1) / 2 : (R.x0 + R.x1) / 2, side = B.h(3, 1, 0x5e1) < 0.5 ? 1 : -1;
        if (cy - r > B.fy + 2.22) for (const s of [side]) {
          const c = mid + s * off, a = lo + 0.5, b = hi - 0.5; let hit = false;
          for (let q = a; q <= b; q += 0.5) if (alongX ? (inRooms(q, c, 0.3) || inHoles(B, q, c, 0.3)) : (inRooms(c, q, 0.3) || inHoles(B, c, q, 0.3))) hit = true;
          if (hit) continue;
          const g = dark ? 0x55585c : 0xb9bdc0;
          const tube = function (p, L2, rr, col) { B.box(alongX ? p : c, cy, alongX ? c : p, L2, 2 * rr, 2 * rr, col, { shape: "hcyl", seg: 12, yaw: alongX ? 0 : Math.PI / 2 }); };
          tube((a + b) / 2, b - a, r, g);
          for (let q = a + 0.6; q < b - 0.3; q += 1.2) { tube(q, 0.03, r + 0.008, dark ? 0x44474a : 0xa2a7aa); for (const e of [-1, 1]) { const w = c + e * (r + 0.004); if (alongX) B.box(q, (cy + y0) / 2 + 0.05, w, 0.02, y0 - cy + 0.1, 0.004, 0x8a8e92); else B.box(w, (cy + y0) / 2 + 0.05, q, 0.004, y0 - cy + 0.1, 0.02, 0x8a8e92); } }
          for (let q = a + 1.2; q < b - 0.6; q += 2.4) { const w = c - s * (r - 0.004); if (alongX) B.box(q, cy - 0.02, w, 0.5, 0.11, 0.03, 0x2c2e30); else B.box(w, cy - 0.02, q, 0.03, 0.11, 0.5, 0x2c2e30); }
        }
      }
    } else if (kind === "tbar") {
      // supply diffusers and a return grille on tiles of their own, a sprinkler head to each bay
      let n = 0; const vm = 4.8;
      grid(R, vm, skip, function (x, z, i, j) {
        let gx = Math.round((x + 1.2) / 0.6) * 0.6; const gz = Math.round((z + 0.6) / 0.6) * 0.6; for (let k = 0; k < 2 && lampBy(gx, gz); k++) gx -= 0.6;      // (a tile with a lamp in it is taken)
        if (gx > R.x1 - 0.4 || gz > R.z1 - 0.4 || lampBy(gx, gz) || skip(gx, gz)) return;
        const u = y - 0.012;
        if ((n++) % 4 === 3) { B.box(gx, u - 0.008, gz, 0.6, 0.014, 0.6, 0xe4e4e0); for (let k = -5; k <= 5; k++) B.box(gx + k * 0.048, u - 0.017, gz, 0.012, 0.006, 0.54, 0x55585a, { faces: 8 }); }
        else for (let k = 0; k < 4; k++) { const s = 0.6 - k * 0.14; B.box(gx, u - 0.008 - k * 0.006, gz, s, 0.014, s, k % 2 ? 0x9a9d9e : 0xecece8, { faces: 1 | 2 | 8 | 16 | 32 }); }
      });
    }
    if (kind !== "timber" && kind !== "bead") grid(R, 3.3, skip, function (x, z) {                  // sprinklers
      const u = y - 0.012 - (kind === "open" ? under * 0.5 : 0), a = x + 0.55, c = z + 0.35; if (skip(a, c) || a > R.x1 - 0.2 || c > R.z1 - 0.2) return;
      if (kind === "open") B.box(a, u + under * 0.25, c, 0.022, under * 0.5, 0.022, 0x8a3a2c); else B.box(a, u - 0.004, c, 0.07, 0.008, 0.07, 0xd8d8d4, { shape: "cyl", seg: 8 });
      B.box(a, u - 0.028, c, 0.02, 0.04, 0.02, BRASS); B.box(a, u - 0.05, c, 0.036, 0.004, 0.036, BRASS, { shape: "cyl", seg: 6 });
    });
    if (lampOff) return under;
    const M = L.lamp, drop = Math.min(M.drop || 0.5, Math.max(0.12, B.ceil - B.fy - 2.42)), hung = M.kind === "cone" || M.kind === "globe" || M.kind === "lantern" || M.kind === "bulb";
    grid(R, M.module, skip, function (x, z, i, j, nx, nz) {
      const o = { kind: M.kind, r: M.r, i: M.i, color: M.color, shade: M.shade, len: M.len, axis: alongX ? "x" : "z", drop: hung ? Math.max(drop, under + 0.05) : 0 };
      if (M.kind === "fluoro" || M.kind === "track" || M.kind === "strip") { o.drop = under ? under + 0.06 : 0.03; }
      if (nx * nz > 6 && ((i + j) & 1)) { if (B.lampsLater) B.lampsLater.push([x, z, o, true]); else B.fixture(x, z, o); return; }                     // every other fitting is a source: the bake is points times lamps
      if (nx * nz > 6) { o.r *= 1.3; o.i *= 1.12; }
      if (B.lampsLater) B.lampsLater.push([x, z, o]); else B.light(x, z, o);
    });
    return under;
  }

  /* ------------------------------------------------------------------ THE COUNTER
     K { cIn, cLat, hIn, hLat }: the body the city stood (solid, to `top` less its
     own 4 cm), dressed as joinery: a recessed kick, a face built the way the trade
     builds one, a top that oversails it. */
  function face(B, F, K, C, y, h) {                                      // the customer's face, both ends, then the staff side plain
    const v0 = K.cIn - K.hIn, L = 2 * K.hLat, P = Piece(B, F, K.cLat, v0, 0, -1), kick = 0.1, t = 0.03;
    const e0 = Piece(B, F, K.cLat - K.hLat, K.cIn, -1, 0), e1 = Piece(B, F, K.cLat + K.hLat, K.cIn, 1, 0), D = 2 * K.hIn;
    const sides = [[P, L], [e0, D], [e1, D]];
    for (const s of sides) s[0].box(0, 0, 0.006, s[1] + 0.012, kick, 0.012, 0x1d1c1b);     // the kick, set back under the face
    const fh = h - kick;
    if (C.style === "panel") for (const s of sides) {                       // rails and stiles round fielded panels
      const Q = s[0], w = s[1] + (Q === P ? 0.06 : 0), n = Math.max(1, Math.round(w / 0.62)), pw = w / n;
      Q.box(0, kick, t / 2, w, fh, t, C.body, { mat: "wood" });
      Q.box(0, kick, t + 0.008, w, 0.13, 0.016, C.body, { mat: "wood" }); Q.box(0, h - 0.1, t + 0.008, w, 0.1, 0.016, C.body, { mat: "wood" });
      for (let i = 0; i <= n; i++) Q.box(-w / 2 + Math.max(0.04, Math.min(w - 0.04, i * pw)), kick + 0.13, t + 0.008, 0.08, fh - 0.23, 0.016, C.body, { mat: "wood" });
      for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * pw; if (pw > 0.3) { Q.box(x, kick + 0.19, t + 0.005, pw - 0.2, fh - 0.35, 0.01, C.body, { mat: "wood" }); } }
      Q.box(0, h - 0.115, t + 0.022, w, 0.015, 0.012, C.trim);
    } else if (C.style === "steel") for (const s of sides) {                // fluted stainless between two trim bands
      const Q = s[0], w = s[1] + (Q === P ? 0.05 : 0), n = Math.max(2, Math.round(w / (phone() ? 0.16 : 0.09)));
      Q.box(0, kick, 0.0125, w, fh, 0.025, C.body);
      for (let i = 0; i < n; i++) Q.box(-w / 2 + (i + 0.5) * w / n, kick + 0.1, 0.031, w / n * 0.62, fh - 0.24, 0.012, C.body);
      for (const yy of [kick + 0.02, h - 0.12]) { Q.box(0, yy, 0.032, w, 0.05, 0.016, C.trim); Q.box(0, yy + 0.05, 0.03, w, 0.012, 0.018, CHROME); Q.box(0, yy - 0.012, 0.03, w, 0.012, 0.018, CHROME); }
    } else if (C.style === "laminate") for (const s of sides) {
      const Q = s[0], w = s[1] + (Q === P ? 0.05 : 0), n = Math.max(1, Math.round(w / 1.2));
      Q.box(0, kick, 0.0125, w, fh, 0.025, C.body, { mat: "paint" });
      for (let i = 1; i < n; i++) Q.box(-w / 2 + i * w / n, kick, 0.0255, 0.005, fh, 0.002, 0x55504a);
      Q.box(0, h - 0.24, 0.031, w, 0.07, 0.012, C.trim); Q.box(0, kick, 0.03, w, 0.05, 0.01, STD);
    } else {                                                                // bead, tile, plank, stone: a finish between trims
      const mat = C.style === "tile" ? "subway" : C.style === "stone" ? "marble" : C.style === "plank" ? "plank" : "bead";
      for (const s of sides) {
        const Q = s[0], w = s[1] + (Q === P ? 0.05 : 0);
        Q.box(0, kick, 0.0125, w, fh, 0.025, C.body, { mat: mat });
        Q.box(0, h - 0.07, 0.033, w, 0.07, 0.016, C.trim);
        if (C.style !== "stone") Q.box(0, kick, 0.032, w, 0.09, 0.014, C.trim); else Q.box(0, kick, 0.03, w, 0.02, 0.01, C.trim);
        if (C.style === "plank" || C.style === "bead") for (const e of [-1, 1]) Q.box(e * (w / 2 - 0.03), kick + 0.09, 0.032, 0.06, fh - 0.16, 0.014, C.trim);
      }
    }
    F.box(B, K.cLat, K.cIn + K.hIn + 0.006, y + kick, L + 0.04, fh, 0.012, 0x6a6258);        // the staff side: open shelves under the top
    const S = Piece(B, F, K.cLat, K.cIn + K.hIn + 0.013, 0, 1), n = Math.max(1, Math.round(L / 1.1));
    for (let i = 0; i < n; i++) { const w = L / n - 0.08, x = -L / 2 + (i + 0.5) * L / n; S.box(x, 0.16, 0.002, w, 0.84, 0.004, 0x241f1b, { faces: 16 | 32 | 1 | 2 }); for (const yy of [0.42, 0.72]) S.box(x, yy, 0.012, w, 0.02, 0.022, 0x8a7a66); S.box(x - w * 0.2, 0.44, 0.012, w * 0.3, 0.2, 0.018, i % 2 ? 0xe6e2d6 : 0x9a7a52); S.box(x + w * 0.24, 0.17, 0.012, w * 0.34, 0.16, 0.018, 0x4a5a6a); }
  }
  function counter(B, F, K, L, cTop) {
    const C = L.cnt; if (!C) return false;
    const y = B.fy, h = cTop - y;
    face(B, F, K, C, y, h);
    F.box(B, K.cLat, K.cIn, cTop, 2 * K.hLat + 0.16, 0.04, 2 * K.hIn + 0.14, C.top, C.topMat ? { mat: C.topMat } : null);
    F.box(B, K.cLat, K.cIn - K.hIn - 0.062, cTop - 0.012, 2 * K.hLat + 0.14, 0.012, 0.012, C.style === "steel" || C.style === "stone" ? CHROME : 0x3a2a20);
    return true;
  }

  /* ------------------------------------------------------------- WHAT IS WRITTEN UP
     One painted page the shops share (posters, notices, permits, small signs), cut by cell; and a menu for the
     places that have one, painted the first time such a room is stood. */
  const PG = 1024, CELLS = {
    permit: [0, 0, 128, 170], hours: [128, 0, 128, 170], note1: [256, 0, 128, 170], note2: [384, 0, 128, 170], note3: [512, 0, 128, 170], lost: [640, 0, 128, 170], wanted: [768, 0, 128, 170], wanted2: [896, 0, 128, 170],
    poster1: [0, 170, 200, 290], poster2: [200, 170, 200, 290], poster3: [400, 170, 200, 290], poster4: [600, 170, 200, 290], poster5: [800, 170, 224, 290],
    chart: [0, 460, 400, 260], fish: [400, 460, 400, 260], cuts: [800, 460, 224, 260],
    exit: [0, 720, 200, 90], wc: [200, 720, 200, 90], order: [400, 720, 200, 90], staff: [600, 720, 200, 90], nosmoke: [800, 720, 112, 112], pull: [912, 720, 112, 112],
    sale: [0, 832, 256, 96], fresh: [256, 832, 256, 96], cold: [512, 832, 256, 96], pay: [768, 832, 256, 96], tag: [0, 928, 128, 96], tag2: [128, 928, 128, 96], tag3: [256, 928, 128, 96], flag: [384, 928, 256, 96], mapp: [640, 928, 384, 96],
  };
  const UVR = {}; for (const k in CELLS) { const c = CELLS[k]; UVR[k] = [(c[0] + 1.5) / PG, 1 - (c[1] + c[3] - 1.5) / PG, (c[0] + c[2] - 1.5) / PG, 1 - (c[1] + 1.5) / PG]; }
  function page() {
    if (CBZ.fitoutDecalTex("shoppage")) return true;
    if (!window.THREE || !window.document) return false;
    const N = phone() ? 512 : PG, cv = document.createElement("canvas"); cv.width = cv.height = N; const x = cv.getContext("2d"); if (!x) return false;
    x.scale(N / PG, N / PG); x.textAlign = "center"; x.textBaseline = "middle";
    const T = function (t, X, Y, f, c, w) { x.font = f; x.fillStyle = c; x.fillText(t, X, Y, w || 999); };
    const lines = function (X, Y, W, n, h, c) { x.fillStyle = c || "#555"; for (let i = 0; i < n; i++) x.fillRect(X, Y + i * h, W * (0.7 + 0.3 * (((i * 7 + 3) % 5) / 4)), Math.max(1.5, h * 0.22)); };
    const cell = function (k, bg) { const c = CELLS[k]; x.save(); x.beginPath(); x.rect(c[0], c[1], c[2], c[3]); x.clip(); x.translate(c[0], c[1]); x.fillStyle = bg; x.fillRect(0, 0, c[2], c[3]); return c; };
    const end = function () { x.restore(); };
    cell("permit", "#f3f0e4"); x.strokeStyle = "#2f4a7a"; x.lineWidth = 4; x.strokeRect(7, 7, 114, 156); T("PERMIT", 64, 28, "bold 17px serif", "#2f4a7a"); T("TO OPERATE", 64, 44, "10px serif", "#2f4a7a"); T("A", 64, 82, "bold 50px serif", "#2f4a7a"); lines(20, 118, 88, 5, 8); end();
    cell("hours", "#20242a"); T("OPEN", 64, 28, "bold 24px sans-serif", "#f4e6b0"); ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].forEach(function (d, i) { x.textAlign = "left"; T(d, 14, 56 + i * 15, "11px sans-serif", "#eee"); x.textAlign = "right"; T(i > 5 ? "10 - 6" : "8 - 9", 114, 56 + i * 15, "11px sans-serif", "#eee"); x.textAlign = "center"; }); end();
    cell("note1", "#fbf7d8"); T("FOR SALE", 64, 24, "bold 19px sans-serif", "#222"); x.fillStyle = "#8a9aa8"; x.fillRect(18, 40, 92, 56); x.fillStyle = "#3a4a5a"; x.fillRect(30, 62, 68, 22); lines(18, 106, 92, 5, 9); end();
    cell("note2", "#d8ecd6"); T("LESSONS", 64, 26, "bold 18px serif", "#1f4a2a"); lines(18, 46, 92, 7, 10, "#3a5a40"); for (let i = 0; i < 8; i++) { x.fillStyle = "#1f4a2a"; x.fillRect(i * 16, 132, 1, 38); } end();
    cell("note3", "#f4d8c8"); T("SATURDAY", 64, 26, "bold 18px sans-serif", "#7a2a1a"); T("7 PM", 64, 62, "bold 34px sans-serif", "#7a2a1a"); lines(18, 92, 92, 6, 11, "#7a4a3a"); end();
    cell("lost", "#ffffff"); T("LOST CAT", 64, 24, "bold 19px sans-serif", "#b02020"); x.fillStyle = "#c9c4ba"; x.fillRect(20, 38, 88, 74); x.fillStyle = "#5a4a3a"; x.beginPath(); x.arc(64, 82, 20, 0, 7); x.fill(); x.beginPath(); x.moveTo(46, 72); x.lineTo(50, 50); x.lineTo(60, 64); x.moveTo(82, 72); x.lineTo(78, 50); x.lineTo(68, 64); x.fill(); lines(20, 122, 88, 4, 10); end();
    for (const k of ["wanted", "wanted2"]) { cell(k, "#d8c49a"); T("WANTED", 64, 24, "bold 26px serif", "#3a2614"); x.fillStyle = "#b89c70"; x.fillRect(26, 42, 76, 72); x.fillStyle = "#4a3624"; x.beginPath(); x.arc(64, 72, 15, 0, 7); x.fill(); x.fillRect(40, 90, 48, 24); if (k === "wanted") { x.fillRect(38, 56, 52, 6); x.fillRect(50, 44, 28, 14); } T("REWARD", 64, 130, "bold 15px serif", "#3a2614"); T(k === "wanted" ? "$500" : "$250", 64, 150, "bold 17px serif", "#3a2614"); end(); }
    // travel, film, gig, drink, ship: five posters
    cell("poster1", "#e8c27a"); x.fillStyle = "#d8583a"; x.beginPath(); x.arc(100, 120, 52, 0, 7); x.fill(); x.fillStyle = "#2f5a6a"; x.fillRect(0, 150, 200, 70); x.fillStyle = "#f0e2bc"; x.beginPath(); x.moveTo(96, 70); x.lineTo(96, 170); x.lineTo(44, 170); x.fill(); x.beginPath(); x.moveTo(104, 86); x.lineTo(104, 170); x.lineTo(142, 170); x.fill(); x.fillStyle = "#4a2a1a"; x.fillRect(40, 172, 110, 12); T("SEE THE COAST", 100, 252, "bold 23px sans-serif", "#2f3a42"); end();
    cell("poster2", "#22252c"); x.fillStyle = "#c8402a"; x.fillRect(0, 0, 200, 120); x.fillStyle = "#101216"; for (let i = 0; i < 8; i++) x.fillRect(i * 26, 120 - 30 - ((i * 37) % 60), 24, 140); x.fillStyle = "#f4d88a"; for (let i = 0; i < 40; i++) x.fillRect((i * 53) % 196, 70 + (i * 29) % 90, 3, 4); T("NIGHT", 100, 208, "bold 40px serif", "#f0e8d8"); T("SHIFT", 100, 246, "bold 40px serif", "#f0e8d8"); end();
    cell("poster3", "#f0e4c8"); T("LIVE", 100, 44, "bold 54px serif", "#7a2a22"); x.fillStyle = "#3a5a4a"; x.beginPath(); x.ellipse(88, 158, 40, 50, 0.3, 0, 7); x.fill(); x.fillStyle = "#e0b050"; x.beginPath(); x.arc(92, 150, 14, 0, 7); x.fill(); x.save(); x.translate(110, 110); x.rotate(0.5); x.fillStyle = "#5a3a22"; x.fillRect(-7, -80, 14, 90); x.restore(); T("EVERY FRIDAY", 100, 250, "bold 22px serif", "#3a2a1a"); end();
    cell("poster4", "#2f5a4a"); x.fillStyle = "#e8b83a"; x.fillRect(66, 74, 68, 110); x.fillStyle = "#f8f2e0"; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(66 + i * 14, 72 + (i % 2) * 5, 15, 0, 7); x.fill(); } x.strokeStyle = "#e8b83a"; x.lineWidth = 12; x.beginPath(); x.arc(142, 128, 26, -1.3, 1.3); x.stroke(); T("COLD", 100, 224, "bold 38px serif", "#f4e8c8"); T("ON DRAUGHT", 100, 258, "bold 21px serif", "#f4e8c8"); end();
    cell("poster5", "#c9d8d6"); x.fillStyle = "#5a7a86"; x.fillRect(0, 190, 224, 100); x.fillStyle = "#2a3238"; x.beginPath(); x.moveTo(24, 170); x.lineTo(204, 170); x.lineTo(182, 206); x.lineTo(44, 206); x.fill(); x.fillStyle = "#f0ece0"; x.fillRect(70, 138, 90, 32); x.fillStyle = "#b8402a"; x.fillRect(90, 100, 18, 38); x.fillRect(122, 100, 18, 38); T("HARBOR LINE", 112, 250, "bold 27px serif", "#f0ece0"); end();
    cell("chart", "#e2dcc0"); x.strokeStyle = "rgba(60,90,110,.45)"; x.lineWidth = 1; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(i * 50, 0); x.lineTo(i * 50, 260); x.moveTo(0, i * 40); x.lineTo(400, i * 40); x.stroke(); } x.fillStyle = "#c9b98a"; x.strokeStyle = "#6a5a34"; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.lineTo(150, 0); x.quadraticCurveTo(120, 60, 170, 90); x.quadraticCurveTo(210, 130, 130, 160); x.quadraticCurveTo(110, 220, 40, 260); x.lineTo(0, 260); x.fill(); x.stroke(); x.beginPath(); x.ellipse(300, 170, 44, 26, 0.4, 0, 7); x.fill(); x.stroke(); x.fillStyle = "#44525a"; for (let i = 0; i < 46; i++) { x.font = "9px sans-serif"; x.fillText(String(4 + (i * 13) % 58), 180 + (i * 61) % 210, 14 + (i * 47) % 240); } x.strokeStyle = "#a03a2a"; x.beginPath(); x.arc(330, 60, 30, 0, 7); x.moveTo(330, 22); x.lineTo(330, 98); x.moveTo(292, 60); x.lineTo(368, 60); x.stroke(); end();
    cell("fish", "#f0ead6"); T("FISH OF THE COAST", 200, 24, "bold 22px serif", "#2a3a44"); for (let i = 0; i < 9; i++) { const X = 72 + (i % 3) * 128, Y = 74 + ((i / 3) | 0) * 66; x.fillStyle = ["#7a8a8a", "#b86a4a", "#6a7a5a", "#8a93a0", "#c08a4a", "#5a6a7a", "#9a5a4a", "#7a8898", "#a89a6a"][i]; x.beginPath(); x.ellipse(X, Y, 38, 11 + (i % 3) * 3, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(X + 34, Y); x.lineTo(X + 52, Y - 13); x.lineTo(X + 52, Y + 13); x.fill(); x.fillStyle = "#fff"; x.beginPath(); x.arc(X - 28, Y - 3, 3, 0, 7); x.fill(); x.fillStyle = "#55605a"; x.fillRect(X - 24, Y + 24, 48, 3); } end();
    cell("cuts", "#f2ead8"); T("BEEF", 112, 26, "bold 26px serif", "#7a2a22"); x.fillStyle = "#c86a5a"; x.beginPath(); x.moveTo(24, 110); x.quadraticCurveTo(40, 76, 90, 84); x.lineTo(180, 80); x.quadraticCurveTo(206, 90, 198, 140); x.lineTo(190, 206); x.lineTo(172, 206); x.lineTo(166, 156); x.lineTo(84, 158); x.lineTo(78, 206); x.lineTo(60, 206); x.lineTo(54, 146); x.quadraticCurveTo(30, 140, 24, 110); x.fill(); x.strokeStyle = "#f2ead8"; x.lineWidth = 3; for (const X of [66, 96, 128, 156]) { x.beginPath(); x.moveTo(X, 76); x.lineTo(X + 4, 160); x.stroke(); } x.beginPath(); x.moveTo(60, 126); x.lineTo(190, 122); x.stroke(); T("CUTS", 112, 236, "bold 20px serif", "#7a2a22"); end();
    cell("exit", "#0f3a22"); T("EXIT", 100, 47, "bold 62px sans-serif", "#d8ffe4"); end();
    cell("wc", "#2a3a4a"); T("RESTROOMS", 100, 47, "bold 27px sans-serif", "#f0f0ea"); end();
    cell("order", "#f4efe2"); T("ORDER HERE", 100, 47, "bold 27px serif", "#2a2622"); end();
    cell("staff", "#b8322a"); T("STAFF ONLY", 100, 47, "bold 28px sans-serif", "#ffffff"); end();
    cell("nosmoke", "#ffffff"); x.fillStyle = "#222"; x.fillRect(26, 52, 56, 10); x.strokeStyle = "#c02020"; x.lineWidth = 9; x.beginPath(); x.arc(56, 56, 42, 0, 7); x.moveTo(28, 28); x.lineTo(84, 84); x.stroke(); end();
    cell("pull", "#b8221c"); T("FIRE", 56, 38, "bold 30px sans-serif", "#fff"); T("EXTINGUISHER", 56, 70, "bold 14px sans-serif", "#fff"); x.fillStyle = "#fff"; x.fillRect(50, 84, 12, 20); end();
    cell("sale", "#d8302a"); T("SPECIALS", 128, 50, "bold 46px sans-serif", "#fff2c8"); end();
    cell("fresh", "#2f5a34"); T("FRESH TODAY", 128, 50, "bold 34px serif", "#f4ecd0"); end();
    cell("cold", "#1f4a7a"); T("ICE COLD", 128, 50, "bold 46px sans-serif", "#e8f6ff"); end();
    cell("pay", "#f0ece0"); T("PLEASE PAY HERE", 128, 50, "bold 27px sans-serif", "#2a2a2a"); end();
    ["tag", "tag2", "tag3"].forEach(function (k, i) { cell(k, ["#fff6c8", "#ffffff", "#ffe0a0"][i]); T(["2.50", "4.00", "1.25"][i], 64, 40, "bold 46px sans-serif", "#b02020"); lines(18, 72, 92, 2, 10); end(); });
    cell("flag", "#b22234"); x.fillStyle = "#f4f2ec"; for (let i = 0; i < 6; i++) x.fillRect(0, 7.4 + i * 14.8, 256, 7.4); x.fillStyle = "#3c3b6e"; x.fillRect(0, 0, 104, 52); x.fillStyle = "#fff"; for (let i = 0; i < 24; i++) x.fillRect(8 + (i % 6) * 16, 6 + ((i / 6) | 0) * 12, 4, 4); end();
    cell("mapp", "#dfe6da"); x.strokeStyle = "#fff"; x.lineWidth = 5; for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(i * 34, 0); x.lineTo(i * 34 + 10, 96); x.stroke(); } for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, i * 26 + 8); x.lineTo(384, i * 26 + 14); x.stroke(); } x.fillStyle = "#9ec4d8"; x.fillRect(250, 0, 134, 40); end();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); CBZ.fitoutDecalTex("shoppage", t); return true;
  }
  /* THE SECOND PAGE: what a public hall and an office have written up. The departures are to the towns this map has. */
  const HCELL = { bail: [0, 384, 512, 192], terms: [512, 384, 192, 256], danger: [704, 384, 320, 192], eyes: [704, 576, 128, 192], lineup: [832, 576, 192, 128], docket: [0, 576, 256, 192], reception: [256, 576, 256, 64], triage: [256, 640, 256, 64], waiting: [256, 704, 256, 64],
    keep: [512, 640, 192, 128], size: [832, 704, 192, 64], ward: [0, 768, 384, 256], refl: [384, 768, 256, 256], recall: [640, 768, 192, 256], hand: [832, 768, 192, 256],
    assembly: [0, 0, 192, 256], badge: [192, 0, 192, 256], memo: [384, 0, 192, 256], rota: [576, 0, 256, 192], spill: [832, 0, 192, 256], canteen: [576, 192, 256, 192] };
  const HUV = {}; for (const k in HCELL) { const c = HCELL[k]; HUV[k] = [(c[0] + 1.5) / 1024, 1 - (c[1] + c[3] - 1.5) / 1024, (c[0] + c[2] - 1.5) / 1024, 1 - (c[1] + 1.5) / 1024]; }
  function hallPage() {
    if (CBZ.fitoutDecalTex("hallpage")) return true;
    if (!window.THREE || !window.document) return false;
    const N = phone() ? 512 : 1024, cv = document.createElement("canvas"); cv.width = cv.height = N; const x = cv.getContext("2d"); if (!x) return false;
    x.scale(N / 1024, N / 1024); x.textBaseline = "middle";
    const T = function (t, X, Y, f, c, al, w) { x.font = f; x.fillStyle = c; x.textAlign = al || "center"; x.fillText(t, X, Y, w || 999); };
    const cell = function (k, bg, fn) { const c = HCELL[k]; x.save(); x.beginPath(); x.rect(c[0], c[1], c[2], c[3]); x.clip(); x.translate(c[0], c[1]); x.fillStyle = bg; x.fillRect(0, 0, c[2], c[3]); fn(c[2], c[3]); x.restore(); };
    const rows = function (X, Y, W, n, h, c) { x.fillStyle = c; for (let i = 0; i < n; i++) x.fillRect(X, Y + i * h, W * (0.62 + 0.38 * (((i * 7 + 3) % 5) / 4)), Math.max(1.5, h * 0.2)); };
    cell("bail", "#f2c832", function (W, H) { x.strokeStyle = "#1c1a16"; x.lineWidth = 8; x.strokeRect(8, 8, W - 16, H - 16); T("BAIL BONDS", W / 2, 74, "bold 74px sans-serif", "#1c1a16", "center", W - 50); T("DAY OR NIGHT  ·  TEN PER CENT", W / 2, 142, "bold 27px sans-serif", "#a02018", "center", W - 60); });
    cell("terms", "#f8f4e6", function (W) { T("TERMS", W / 2, 28, "bold 28px serif", "#2a2622"); const L = [["$500", "$50"], ["$1,000", "$100"], ["$2,500", "$250"], ["$5,000", "$500"], ["$10,000", "$1,000"]]; L.forEach(function (r, i) { T(r[0], 18, 68 + i * 26, "19px serif", "#2a2622", "left"); T(r[1], W - 18, 68 + i * 26, "bold 19px serif", "#a02018", "right"); }); T("MISS COURT AND", W / 2, 206, "bold 15px serif", "#2a2622"); T("WE COME FOR YOU", W / 2, 228, "bold 15px serif", "#2a2622"); });
    cell("danger", "#d8602a", function (W, H) { x.fillStyle = "#16130f"; x.fillRect(0, 0, W, 66); T("DANGER", W / 2, 35, "bold 54px sans-serif", "#f4ecd8"); T("EXPLOSIVES", W / 2, 106, "bold 44px sans-serif", "#16130f"); T("NO SMOKING · NO OPEN FLAME", W / 2, 156, "bold 18px sans-serif", "#16130f"); void H; });
    cell("eyes", "#ffffff", function (W) { ["E", "F P", "T O Z", "L P E D", "P E C F D", "E D F C Z P"].forEach(function (t, i) { T(t, W / 2, [26, 66, 98, 124, 146, 164][i], "bold " + [44, 30, 22, 16, 12, 9][i] + "px serif", "#111"); }); x.fillStyle = "#b02020"; x.fillRect(14, 178, W - 28, 3); });
    cell("lineup", "#b8b09c", function (W, H) { for (let i = 0; i < 8; i++) { const X = 26 + (i % 4) * 47, Y = i < 4 ? 32 : 94; x.fillStyle = "#f4f0e4"; x.fillRect(X - 20, Y - 27, 40, 54); x.fillStyle = "#9aa4a8"; x.fillRect(X - 17, Y - 24, 34, 38); x.fillStyle = ["#3a2a20", "#6a4a34", "#2a2420", "#7a5a40"][(i * 3) % 4]; x.beginPath(); x.arc(X, Y - 8, 8, 0, 7); x.fill(); x.fillRect(X - 12, Y + 2, 24, 12); if (i === 2 || i === 5) { x.strokeStyle = "#c02018"; x.lineWidth = 3; x.beginPath(); x.moveTo(X - 18, Y - 25); x.lineTo(X + 18, Y + 24); x.stroke(); } } void H; });
    cell("docket", "#f6f3e8", function (W) { T("DOCKET", W / 2, 22, "bold 24px serif", "#222"); for (let i = 0; i < 7; i++) { T(["9:00", "9:20", "9:40", "10:15", "11:00", "1:30", "2:45"][i], 14, 52 + i * 19, "15px serif", "#222", "left"); T(["Traffic", "Small claims", "Arraignment", "Hearing", "Sentencing", "Jury call", "Probate"][i], 74, 52 + i * 19, "15px serif", "#222", "left"); T(String(1 + (i * 2) % 5), W - 22, 52 + i * 19, "bold 15px serif", "#222"); } });
    for (const q of [["reception", "RECEPTION", "#1f5f7a"], ["triage", "TRIAGE", "#a83a2a"], ["waiting", "WAITING ROOM", "#2f6a5a"]]) cell(q[0], q[2], function (W, H) { T(q[1], W / 2, H / 2 + 2, "bold 32px sans-serif", "#ffffff", "center", W - 20); });
    cell("keep", "#fbf7e2", function (W) { T("PLEASE HAVE", W / 2, 30, "bold 20px serif", "#333"); T("YOUR PAPERS READY", W / 2, 56, "bold 17px serif", "#333"); rows(24, 80, W - 48, 3, 12, "#8a8478"); });
    cell("size", "#c8a058", function (W, H) { x.strokeStyle = "#3a2614"; for (let i = 0; i < 25; i++) { x.lineWidth = i % 4 ? 1 : 2.5; x.beginPath(); x.moveTo(6 + i * 7.5, 0); x.lineTo(6 + i * 7.5, i % 4 ? 18 : 30); x.stroke(); } T("SIZE", W / 2, 47, "bold 18px serif", "#3a2614"); void H; });
    cell("ward", "#ffffff", function (W) { x.fillStyle = "#1f5f7a"; x.fillRect(0, 0, W, 40); T("PATIENTS", 14, 21, "bold 24px sans-serif", "#fff", "left"); for (let r = 0; r < 6; r++) { const y = 62 + r * 33; x.strokeStyle = "#b8c4c8"; x.lineWidth = 1; x.strokeRect(6, y - 15, W - 12, 31); T(String(r + 1), 24, y, "bold 20px sans-serif", "#1f5f7a"); rows(54, y - 6, 110, 1, 14, "#2a4a8a"); rows(190, y - 6, 70, 2, 10, "#2a4a8a"); x.fillStyle = ["#2f8f4f", "#d8a020", "#2f8f4f", "#c03020", "#2f8f4f", "#d8a020"][r]; x.beginPath(); x.arc(W - 36, y, 9, 0, 7); x.fill(); } });
    cell("refl", "#f2ecdc", function (W) { T("CLASSES", W / 2, 34, "bold 34px sans-serif", "#a83a2a"); ["MON  Boxing  6", "TUE  Lift  7", "WED  Spin  6", "THU  Boxing  6", "FRI  Lift  7", "SAT  Open  9"].forEach(function (t, i) { T(t, 22, 78 + i * 28, "21px monospace", "#2a2622", "left", W - 40); }); });
    cell("recall", "#eef4f2", function (W) { T("KEEP YOUR", W / 2, 34, "bold 24px sans-serif", "#1f6a5a"); T("SHOTS UP", W / 2, 62, "bold 28px sans-serif", "#1f6a5a"); x.fillStyle = "#1f6a5a"; x.save(); x.translate(W / 2, 140); x.rotate(-0.6); x.fillRect(-44, -9, 70, 18); x.fillRect(26, -2, 34, 4); x.fillRect(-60, -3, 16, 6); x.fillRect(-64, -13, 5, 26); x.restore(); rows(24, 200, W - 48, 3, 13, "#7a948c"); });
    cell("hand", "#e4f0f6", function (W) { T("WASH", W / 2, 38, "bold 40px sans-serif", "#1f4f7a"); T("YOUR HANDS", W / 2, 72, "bold 24px sans-serif", "#1f4f7a"); x.fillStyle = "#f0c8a4"; x.beginPath(); x.ellipse(W / 2 - 16, 146, 40, 18, 0.3, 0, 7); x.fill(); x.fillStyle = "#e0b088"; x.beginPath(); x.ellipse(W / 2 + 16, 152, 40, 18, -0.3, 0, 7); x.fill(); x.fillStyle = "#5aa4d8"; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(56 + i * 20, 112 - (i % 2) * 10, 5, 0, 7); x.fill(); } rows(24, 204, W - 48, 3, 13, "#7a94a8"); });
    // an office's own board: where to gather, the badge, a memorandum, who is on leave, a wet floor, the canteen
    cell("assembly", "#1f6a3a", function (W) { T("FIRE", W / 2, 32, "bold 40px sans-serif", "#fff"); T("ASSEMBLY POINT", W / 2, 66, "bold 20px sans-serif", "#fff"); x.fillStyle = "#fff"; for (const q of [[78, 142], [114, 142], [96, 136]]) { x.beginPath(); x.arc(q[0], q[1] - 20, 8, 0, 7); x.fill(); x.fillRect(q[0] - 8, q[1] - 10, 16, 34); } for (const e of [-1, 1]) for (const f of [-1, 1]) { const X = 96 + e * 72, Y = 142 + f * 42; x.beginPath(); x.moveTo(X - e * 32, Y - f * 20); x.lineTo(X - e * 30, Y - f * 2); x.lineTo(X - e * 12, Y - f * 20); x.fill(); } T("FRONT LAWN", W / 2, 222, "bold 24px sans-serif", "#fff"); });
    cell("badge", "#f6f4ee", function (W) { x.fillStyle = "#1f3a6a"; x.fillRect(0, 0, W, 62); T("WEAR YOUR", W / 2, 22, "bold 22px sans-serif", "#fff"); T("BADGE", W / 2, 46, "bold 24px sans-serif", "#fff"); x.fillStyle = "#c9d2dc"; x.fillRect(56, 92, 80, 104); x.fillStyle = "#1f3a6a"; x.fillRect(56, 92, 80, 18); x.fillStyle = "#5a6a7a"; x.beginPath(); x.arc(96, 136, 13, 0, 7); x.fill(); x.fillRect(76, 151, 40, 18); x.fillRect(66, 178, 60, 5); x.fillRect(92, 76, 8, 16); rows(24, 214, W - 48, 3, 12, "#5a6470"); });
    cell("memo", "#fdfcf6", function (W) { T("MEMORANDUM", W / 2, 26, "bold 21px serif", "#222"); x.fillStyle = "#222"; x.fillRect(16, 42, W - 32, 2); T("TO:  ALL STAFF", 18, 60, "14px serif", "#222", "left"); T("RE:  PARKING", 18, 80, "14px serif", "#222", "left"); rows(18, 104, W - 36, 10, 12, "#6a6a6a"); T("The Director", W - 18, 238, "italic 15px serif", "#1f3a6a", "right"); });
    cell("rota", "#ffffff", function (W) { x.fillStyle = "#2a5a6a"; x.fillRect(0, 0, W, 34); T("ANNUAL LEAVE", W / 2, 18, "bold 22px sans-serif", "#fff"); for (let r = 0; r < 7; r++) { const y = 42 + r * 21; rows(8, y + 5, 52, 1, 10, "#4a4a4a"); x.strokeStyle = "#c2cace"; x.lineWidth = 1; for (let c = 0; c < 12; c++) x.strokeRect(68 + c * 15, y, 15, 18); x.fillStyle = ["#d88a3a", "#5a9a5a", "#4a7ab0"][r % 3]; x.fillRect(69 + ((r * 5) % 9) * 15, y + 2, 15 * (2 + r % 2) - 2, 14); } });
    cell("spill", "#f2c832", function (W) { T("CAUTION", W / 2, 34, "bold 34px sans-serif", "#1c1a16"); x.fillStyle = "#1c1a16"; x.beginPath(); x.moveTo(96, 62); x.lineTo(160, 168); x.lineTo(32, 168); x.fill(); x.fillStyle = "#f2c832"; x.fillRect(90, 98, 12, 36); x.fillRect(90, 142, 12, 12); T("REPORT SPILLS", W / 2, 194, "bold 19px sans-serif", "#1c1a16"); T("AT ONCE", W / 2, 222, "bold 24px sans-serif", "#1c1a16"); });
    cell("canteen", "#f4ecd8", function (W) { T("CANTEEN", W / 2, 24, "bold 25px serif", "#7a2a22"); ["MON  Meat loaf", "TUE  Chicken pie", "WED  Chili", "THU  Pot roast", "FRI  Fish"].forEach(function (t, i) { T(t, 24, 60 + i * 25, "18px serif", "#2a2622", "left", W - 40); }); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); CBZ.fitoutDecalTex("hallpage", t); return true;
  }
  /* THE LETTERED SIGNS of a public building: a cell to each, [the words, the ground, the letters]. A sign with nothing on it is
     a white bar on a board. signUV(name) is null for a word that is not here. */
  const PLATES = {};
  { const door = ["office", "meeting:MEETING ROOM", "jury:JURY ROOM", "consult:CONSULTATION", "wc:RESTROOMS", "staff:STAFF ONLY", "clerks:CLERKS", "records:RECORDS", "lawlib:LAW LIBRARY", "court:COURTROOM 2", "bunks:BUNK ROOM", "agency:FIELD OFFICE", "bullpen:INVESTIGATIONS", "testhall:TEST ROOM", "sorting:MAIL SORTING", "parcels:PARCELS", "evidence:EVIDENCE", "comms:RADIO ROOM", "planning:PLANNING", "mayor:OFFICE OF THE MAYOR", "secretary:SECRETARY", "lab:LABORATORY", "exam:EXAM ROOM", "ward:WARD", "chambers:CHAMBERS", "holding:HOLDING", "private:PRIVATE", "courtroom:COURTROOM 1", "clerk:CLERK OF COURT", "security:!SECURITY"];
    for (const d of door) { const q = d.split(":"), t = q[1] || q[0].toUpperCase(); PLATES[q[0]] = t[0] === "!" ? [t.slice(1), "#6b1f24", "#f4ecdc"] : [t, "#2a2f37", "#ece6d4"]; }
    Object.assign(PLATES, { emergency: ["EMERGENCY", "#c02a24", "#ffffff"], shop: ["TRAVEL SHOP", "#f4f6f8", "#157a82"], tickets: ["TICKETS", "#157a82", "#ffffff"], directory: ["DIRECTORY", "#b8923c", "#1f1a12"], enquiries: ["ENQUIRIES", "#1f3f7a", "#ffffff"], returns: ["RETURNS", "#5d4330", "#f0e4c8"], letters: ["LETTERS", "#1f3f7a", "#ffffff"], parcelbox: ["PARCELS", "#8a2620", "#ffffff"], keepclear: ["KEEP CLEAR", "#e8c23a", "#1c1a16"] });
    for (const d of ["library:LIBRARY", "server:SERVER ROOM", "training:TRAINING ROOM", "stores:STORES", "plant:PLANT ROOM", "lockers:LOCKER ROOM", "interview:INTERVIEW ROOM", "breakroom:BREAK ROOM"]) { const q = d.split(":"); PLATES[q[0]] = [q[1], "#2a2f37", "#ece6d4"]; } }
  const signUV = function (name) {
    const K = Object.keys(PLATES), i = K.indexOf(name); if (i < 0) return null;
    if (!CBZ.fitoutDecalTex("signpage")) {
      if (!window.THREE || !window.document) return null; const N = phone() ? 512 : 1024, cv = document.createElement("canvas"); cv.width = cv.height = N; const x = cv.getContext("2d"); if (!x) return null;
      x.scale(N / 1024, N / 1024); x.textAlign = "center"; x.textBaseline = "middle";
      K.forEach(function (k, j) { const X = (j % 4) * 256, Y = (j >> 2) * 85, q = PLATES[k]; x.fillStyle = q[1]; x.fillRect(X, Y, 256, 85); x.fillStyle = q[2]; x.font = "bold " + Math.min(50, 330 / q[0].length) + "px sans-serif"; x.fillText(q[0], X + 128, Y + 44, 236); });
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); CBZ.fitoutDecalTex("signpage", t);
    }
    const X = (i % 4) * 256, Y = (i >> 2) * 85; return [(X + 2) / 1024, 1 - (Y + 83) / 1024, (X + 254) / 1024, 1 - (Y + 2) / 1024];
  };
  // a sheet of it in a thin frame, its middle at height y
  // a cork board in its frame, for whatever is pinned to it
  const cork = function (P) { P.box(0, 1.15, 0.015, 1.3, 0.92, 0.02, 0xb08850); for (const e of [-1, 1]) { P.box(e * 0.66, 1.13, 0.02, 0.035, 0.96, 0.03, 0x6a4a30); P.box(0, e > 0 ? 2.07 : 1.13, 0.02, 1.35, 0.035, 0.03, 0x6a4a30); } };
  const hung = function (cellName, y, w, h, frame) { return function (P) { if (!hallPage()) return; if (frame != null) P.box(0, y - h / 2 - 0.02, 0.009, w + 0.05, h + 0.04, 0.016, frame); P.sheet(0, y, frame != null ? 0.017 : 0.003, w, h, "hallpage", HUV[cellName]); }; };
  const MENU = {
    cafe: ["COFFEE", [["Espresso", "2.50"], ["Flat white", "3.75"], ["Cappuccino", "3.75"], ["Filter", "2.00"], ["Mocha", "4.25"], ["Tea", "2.00"]], "FROM THE CASE", [["Croissant", "3.00"], ["Cinnamon bun", "3.50"], ["Banana bread", "3.00"], ["Toastie", "6.50"], ["Soup, bread", "6.00"]]],
    bakery: ["TODAY'S BREAD", [["Country loaf", "5.00"], ["Rye", "5.50"], ["Baguette", "2.75"], ["Milk loaf", "4.00"], ["Seeded", "5.50"]], "SWEET", [["Croissant", "2.75"], ["Morning bun", "3.00"], ["Fruit tart", "4.50"], ["Pie, slice", "4.00"], ["Doughnut", "1.75"]]],
    chowder: ["CHOWDER", [["Cup", "4.50"], ["Bowl", "7.00"], ["Bread bowl", "9.00"], ["Lobster roll", "16.00"], ["Clam strips", "11.00"], ["Fish & chips", "13.00"]], "THE BOAT", [["Oysters, half doz", "14.00"], ["Steamers", "12.00"], ["Crab cakes", "13.00"], ["Catch of the day", "18.00"], ["Pie", "5.00"]]],
    pizza: ["BY THE SLICE", [["Cheese", "3.00"], ["Pepperoni", "3.75"], ["Mushroom", "3.75"], ["Sausage", "4.00"], ["White", "4.00"]], "WHOLE PIES", [["Cheese 16in", "18.00"], ["Pepperoni", "21.00"], ["The works", "25.00"], ["Garlic knots", "5.00"], ["Soda", "2.00"]]],
    noodle: ["NOODLES", [["House broth", "11.00"], ["Beef brisket", "13.00"], ["Spicy pork", "12.50"], ["Dry tossed", "10.50"], ["Vegetable", "10.00"]], "SMALL", [["Dumplings", "7.00"], ["Greens", "6.00"], ["Pork bun", "3.50"], ["Pickles", "3.00"], ["Tea", "2.00"]]],
    taqueria: ["TACOS", [["Al pastor", "3.50"], ["Carnitas", "3.50"], ["Pescado", "4.00"], ["Pollo", "3.25"], ["Lengua", "4.00"]], "PLATOS", [["Burrito", "9.50"], ["Enchiladas", "11.00"], ["Pozole", "10.00"], ["Elote", "4.00"], ["Agua fresca", "3.00"]]],
    deli: ["SANDWICHES", [["Pastrami, rye", "12.00"], ["Turkey club", "10.50"], ["Reuben", "12.50"], ["Meatball", "10.00"], ["Egg salad", "8.00"]], "BY THE POUND", [["Pastrami", "19.00"], ["Swiss", "13.00"], ["Potato salad", "6.50"], ["Slaw", "5.00"], ["Pickles", "4.00"]]],
    gelato: ["GELATO", [["One scoop", "3.50"], ["Two scoops", "5.00"], ["Three", "6.50"], ["Pint", "10.00"], ["Affogato", "6.00"]], "TODAY", [["Pistachio", ""], ["Hazelnut", ""], ["Lemon", ""], ["Stracciatella", ""], ["Fig & honey", ""]]],
    grill: ["THE GRILL", [["Burger", "9.00"], ["Cheeseburger", "10.00"], ["Patty melt", "10.50"], ["Rib plate", "17.00"], ["Half chicken", "13.00"]], "SIDES", [["Fries", "4.00"], ["Onion rings", "5.00"], ["Beans", "3.50"], ["Slaw", "3.00"], ["Shake", "5.50"]]],
    fishmonger: ["THIS MORNING", [["Cod, lb", "11.00"], ["Haddock, lb", "10.00"], ["Bluefish, lb", "8.00"], ["Salmon, lb", "15.00"], ["Squid, lb", "7.00"]], "SHELL", [["Lobster, lb", "17.00"], ["Clams, doz", "9.00"], ["Oysters, doz", "20.00"], ["Mussels, lb", "5.00"], ["Crab, each", "8.00"]]],
    butcher: ["CUTS", [["Ribeye, lb", "18.00"], ["Sirloin, lb", "12.00"], ["Brisket, lb", "9.00"], ["Pork chop, lb", "7.00"], ["Lamb, lb", "14.00"]], "MADE HERE", [["Sausage, lb", "8.00"], ["Bacon, lb", "9.00"], ["Blood sausage", "6.00"], ["Pate", "7.00"], ["Bones, bag", "3.00"]]],
    bistro: ["TODAY", [["Onion soup", "9.00"], ["Steak frites", "26.00"], ["Trout, almond", "22.00"], ["Roast chicken", "19.00"], ["Mussels", "17.00"]], "WINE", [["House red", "7.00"], ["House white", "7.00"], ["Carafe", "19.00"], ["Cheese", "12.00"], ["Tart", "8.00"]]],
  };
  MENU.diner = ["ALL DAY BREAKFAST", [["Two eggs, toast", "7.50"], ["Pancakes", "8.00"], ["Hash and eggs", "11.00"], ["Omelette", "9.50"], ["Waffle", "7.50"]], "LUNCH", [["Cheeseburger", "9.50"], ["Club sandwich", "10.50"], ["Meat loaf", "12.00"], ["Shake", "5.50"], ["Coffee", "2.25"]]];
  MENU.tavern = MENU.pub = MENU.grill;
  function menuTex(form, dark) {
    const M = MENU[form]; if (!M || !window.document) return null; const id = "menu:" + form; if (CBZ.fitoutDecalTex(id)) return id;
    const k = phone() ? 0.5 : 1, cv = document.createElement("canvas"); cv.width = 768 * k; cv.height = 256 * k; const x = cv.getContext("2d"); if (!x) return null; x.scale(k, k);
    x.fillStyle = dark ? "#1d2220" : "#f2ecda"; x.fillRect(0, 0, 768, 256);
    if (dark) for (let i = 0; i < 60; i++) { x.fillStyle = "rgba(230,235,228," + (0.01 + (i % 5) * 0.006) + ")"; x.beginPath(); x.ellipse((i * 137) % 768, (i * 71) % 256, 60 + (i % 7) * 14, 14 + (i % 4) * 6, (i % 9) * 0.35, 0, 7); x.fill(); }
    const ink = dark ? "#eeeae0" : "#2a2622", hot = dark ? "#e8c878" : "#a02a22"; x.textBaseline = "middle";
    for (const c of [0, 1]) { const X = 26 + c * 384, W = 332; x.textAlign = "left"; x.fillStyle = hot; x.font = "bold 28px serif"; x.fillText(M[c * 2], X, 30, W); x.fillRect(X, 50, W, 2);
      M[c * 2 + 1].forEach(function (r, i) { const Y = 74 + i * 30; x.fillStyle = ink; x.font = "22px serif"; x.textAlign = "left"; x.fillText(r[0], X, Y, W - 74); x.textAlign = "right"; x.fillText(r[1], X + W, Y); if (r[1]) { const a = X + Math.min(W - 80, r[0].length * 11 + 10); x.globalAlpha = 0.4; for (let q = a; q < X + W - 66; q += 9) x.fillRect(q, Y + 6, 2, 2); x.globalAlpha = 1; } }); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); CBZ.fitoutDecalTex(id, t); return id;
  }

  /* ------------------------------------------------------------------- STOCK
     Drawn to size, a facing at a time: nothing here is for sale off the shelf
     (city/storegoods.js stands the goods you can take). */
  const pick = function (B, a, i, k) { return a[Math.floor(B.h(i * 3.1, k * 1.7, 0x51c) * a.length) % a.length]; };
  function bottle(P, x, y, z, h, r, col, lab, cap) {
    if (phone()) { P.cyl(x, y, z, r, h * 0.62, col, { seg: 4, faces: 3 }); P.cyl(x, y + h * 0.62, z, r * 0.36, h * 0.38, cap, { seg: 4, faces: 3, taper: 2.4 }); return; }
    const q = { seg: 7, faces: 3 };
    P.cyl(x, y, z, r, h * 0.6, col, q); P.cyl(x, y + h * 0.6, z, r * 0.42, h * 0.13, col, { seg: 7, faces: 3, taper: 2.38 });
    P.cyl(x, y + h * 0.73, z, r * 0.38, h * 0.21, col, { seg: 5, faces: 3 }); P.cyl(x, y + h * 0.93, z, r * 0.44, h * 0.07, cap, { seg: 5, faces: 7 });
    P.cyl(x, y + h * 0.17, z, r * 1.03, h * 0.28, lab, { seg: 7, faces: 3 });
  }
  const GLASSES = [[0x5a3212, 0xe6d6ac, 0x1a1a1a], [0x24361e, 0xf0ead8, 0x7a1f1f], [0xd8e0e0, 0x2f5a8a, 0xc9ccd0], [0x8a5a1a, 0x1f1a16, 0xb8954a], [0x2a1420, 0xe8dcc4, 0x3a1a2a], [0xc8d6d8, 0xa02a24, 0xe8e8e4], [0x6a3a12, 0xf0e2b8, 0x1a1a1a], [0x1f3a2a, 0xd8c078, 0xb8954a], [0xb87a2a, 0xf4ecd6, 0x5a1a14]];
  // a board of bottles: brands three to five wide, a gap where somebody bought one
  function bottles(P, B, L, y, z, clear, salt, wine) {
    let x = -L / 2 + 0.06, k = 0;
    while (x < L / 2 - 0.05) { const g = GLASSES[Math.floor(B.h(salt * 5.3 + k, L * 9, 0x51d) * GLASSES.length) % GLASSES.length], w = wine ? 0.04 : 0.034 + 0.012 * B.h(k, salt, 0x51e), h = Math.min(clear - 0.02, wine ? 0.3 : 0.22 + 0.1 * B.h(k, salt, 0x51f)), n = 3 + Math.floor(B.h(k, salt, 0x520) * 3);
      for (let i = 0; i < n && x < L / 2 - 0.05; i++) { if (B.h(x * 31, salt, 0x521) > 0.07) bottle(P, x, y, z, h, w, wine ? (k % 3 === 1 ? 0x8a9a5a : 0x1f2a1a) : g[0], g[1], g[2]); x += 2 * w + 0.012; } k++; }
  }
  const PACKS = [0xb8302a, 0x2f5a8a, 0xe0b040, 0x3a7a4a, 0xd8d4c8, 0x7a3a6a, 0xd8782a, 0x2a7a8a, 0x5a3a2a, 0xe8e2d0];
  // cartons and tins in facings
  function packs(P, B, L, y, z, clear, dep, salt) {
    let x = -L / 2 + 0.02, k = 0;
    while (x < L / 2 - 0.06) { const c = pick(B, PACKS, salt + k, k), tin = B.h(k, salt, 0x522) < 0.35, w = tin ? 0.075 : 0.07 + 0.07 * B.h(k, salt, 0x523), h = Math.min(clear - 0.03, tin ? 0.11 : 0.12 + 0.13 * B.h(k, salt, 0x524)), n = 2 + Math.floor(B.h(k, salt, 0x525) * 3), lab = pick(B, PACKS, k * 7, salt);
      if (x + w >= L / 2) { x += 0.02; k++; continue; }                       // (the next one may be narrow enough)
      for (let i = 0; i < n && x + w < L / 2; i++) { const cx = x + w / 2; if (B.h(cx * 17, salt, 0x526) > 0.06) {
        if (tin) { for (let q = 0; q < (clear > 0.26 ? 2 : 1); q++) { P.cyl(cx, y + q * 0.112, z + dep / 2 - 0.05, 0.036, 0.11, c, { seg: phone() ? 6 : 9, faces: 7 }); P.cyl(cx, y + 0.03 + q * 0.112, z + dep / 2 - 0.05, 0.0368, 0.05, lab, { seg: phone() ? 6 : 9, faces: 3 }); } }
        else { P.box(cx, y, z, w - 0.006, h, dep, c, { faces: 1 | 2 | 4 | 16 | 32 }); P.box(cx, y + h * 0.45, z + dep / 2 + 0.001, w - 0.02, h * 0.34, 0.002, lab, { faces: 16 | 32 }); } } x += w + 0.004; } k++; }
  }
  function jars(P, B, L, y, z, r, cols, salt) { for (let x = -L / 2 + r + 0.02, i = 0; x < L / 2 - r; x += 2 * r + 0.03, i++) { const c = cols[(i + salt) % cols.length], h = r * 2.3; P.cyl(x, y, z, r, h * 0.8, c, { seg: 10 }); P.cyl(x, y, z, r * 1.06, h, 0xe8f0f0, { seg: 10, glass: true }); P.cyl(x, y + h, z, r * 0.8, 0.03, 0x4a3a2a, { seg: 10 }); } }
  function loaves(P, B, L, y, z, salt) {
    const kind = salt % 3, c = [0xb8783a, 0x9a5c28, 0xc9954e][kind];
    if (kind === 1) for (let x = -L / 2 + 0.13; x < L / 2 - 0.1; x += 0.22) { P.cyl(x, y, z, 0.1, 0.05, c, { seg: 10, taper: 0.92 }); P.cyl(x, y + 0.05, z, 0.062, 0.045, c, { seg: 10, taper: 1.6 }); P.box(x, y + 0.094, z, 0.09, 0.004, 0.012, 0xe8cf9a); P.box(x, y + 0.094, z, 0.012, 0.005, 0.09, 0xe8cf9a); }
    else if (kind === 0) for (let x = -L / 2 + 0.05; x < L / 2 - 0.04; x += 0.085) { P.rod(x, y + 0.035, z, 0.36, 0.034, "z", c, 7); for (const q of [-0.1, 0, 0.1]) P.box(x, y + 0.066, z + q, 0.03, 0.004, 0.05, 0xe8cf9a); }
    else for (let x = -L / 2 + 0.08; x < L / 2 - 0.06; x += 0.15) { P.box(x, y, z, 0.12, 0.09, 0.26, c); P.rod(x, y + 0.09, z, 0.26, 0.058, "z", c, 8); }
  }
  function pastries(P, B, L, D, y, z, salt) {
    P.box(0, y, z, L - 0.02, 0.012, D, 0xf4efe2);                                           // the paper
    const rows = Math.max(1, Math.floor(D / 0.13)), kinds = ["croissant", "bun", "tart", "muffin", "slice", "donut"];
    let x = -L / 2 + 0.09, k = 0;
    while (x < L / 2 - 0.06) { const t = kinds[(k + salt) % kinds.length], n = 2 + (k + salt) % 2;
      for (let i = 0; i < n && x < L / 2 - 0.06; i++, x += 0.115) for (let r = 0; r < rows; r++) { const q = z - D / 2 + 0.07 + r * 0.13; if (B.h(x * 41, r + salt, 0x52a) < 0.12) continue; const yb = y + 0.012;
        if (t === "croissant") { P.box(x, yb, q, 0.085, 0.04, 0.05, 0xc07a30, { shape: "oct" }); P.box(x, yb + 0.004, q, 0.05, 0.05, 0.062, 0xb06a26, { shape: "oct" }); }
        else if (t === "bun") { P.cyl(x, yb, q, 0.045, 0.028, 0xc98a44, { seg: 8 }); P.cyl(x, yb + 0.028, q, 0.03, 0.016, 0xb87832, { seg: 8, taper: 1.45 }); P.box(x, yb + 0.045, q, 0.04, 0.003, 0.01, 0xf8f4ea); }
        else if (t === "tart") { P.cyl(x, yb, q, 0.045, 0.022, 0xd8a868, { seg: 9, taper: 0.8 }); P.cyl(x, yb + 0.018, q, 0.038, 0.012, r % 2 ? 0xa02030 : 0xe8b030, { seg: 9 }); }
        else if (t === "muffin") { P.cyl(x, yb, q, 0.034, 0.035, 0xf0e4c4, { seg: 8, taper: 0.75 }); P.cyl(x, yb + 0.035, q, 0.03, 0.026, 0x9a6230, { seg: 8, taper: 1.35 }); }
        else if (t === "donut") { P.cyl(x, yb, q, 0.044, 0.03, [0xe08aa0, 0x5a3018, 0xe8c890][(r + k) % 3], { seg: 10 }); P.cyl(x, yb + 0.03, q, 0.014, 0.002, 0x4a3420, { seg: 8 }); }
        else { P.box(x, yb, q, 0.07, 0.055, 0.1, 0x6a3a20); P.box(x, yb + 0.055, q, 0.07, 0.012, 0.1, 0xf2e6d0); } }
      k++; x += 0.02; P.box(x - 0.02, y + 0.012, z + D / 2 - 0.006, 0.003, 0.05, 0.004, 0xffffff); }
  }
  /* A SHELF OF BOOKS, PRINTED: eight metre-long rows of spines on one page, 0.35 m tall with the dark over them. What a phone's
     shelves are, and on any machine the boards nobody's eye is level with. */
  function spines() {
    if (CBZ.fitoutDecalTex("spines")) return true; if (!window.THREE || !window.document) return false;
    const S = phone() ? 512 : 1024, cv = document.createElement("canvas"); cv.width = cv.height = S; const x = cv.getContext("2d"); if (!x) return false; x.scale(S / 1024, S / 1024);
    const C = ["#7a2a24", "#24405a", "#2f5a3a", "#c8a860", "#e6dcc4", "#4a2a4a", "#26282d", "#b8602a", "#5a7a8a", "#8a8070", "#d8d0b8", "#6a4a2a"]; let s = 91; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    x.fillStyle = "#1d140d"; x.fillRect(0, 0, 1024, 1024);
    for (let q = 0; q < 8; q++) { const base = (q + 1) * 128; let X = 0, set = 0, c = C[0], w = 0, h = 0;
      while (X < 1024) { if (set-- <= 0) { set = r() < 0.25 ? 3 + (r() * 5 | 0) : 0; c = C[r() * C.length | 0]; w = 20 + r() * 26; h = 68 + r() * 40; }
        const g = x.createLinearGradient(X, 0, X + w, 0); g.addColorStop(0, "rgba(0,0,0,0.42)"); g.addColorStop(0.22, "rgba(255,255,255,0.10)"); g.addColorStop(0.7, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.38)");
        x.fillStyle = c; x.fillRect(X, base - h, w, h); x.fillStyle = r() < 0.5 ? "rgba(236,214,150,0.8)" : "rgba(244,238,220,0.75)"; x.fillRect(X + 3, base - h * 0.84, w - 6, 3); if (w > 28) x.fillRect(X + 6, base - h * 0.76, w - 12, h * 0.16); x.fillRect(X + 3, base - h * 0.16, w - 6, 3);
        x.fillStyle = g; x.fillRect(X, base - h, w, h); X += w; if (r() < 0.04) { X += 20 + r() * 40; set = 0; } } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); CBZ.fitoutDecalTex("spines", t); return true;
  }
  // put(x, y, w, h, uv): a sheet of the caller's, x along the board from its middle
  function printedBooks(L, y, clear, salt, put) {
    if (!spines()) return false; const n = Math.max(1, Math.ceil(L / 1.15)), w = L / n, h = Math.min(clear, 0.35);
    for (let i = 0; i < n; i++) { const q = Math.abs(Math.floor(salt * 3 + i * 5)) % 8, u = Math.max(0, 1 - w) * (((salt * 0.37 + i * 0.61) % 1 + 1) % 1); put(-L / 2 + (i + 0.5) * w, y + h / 2, w, h, [u, 1 - (q + 1) / 8 + 0.001, u + Math.min(1, w), 1 - (q + 1) / 8 + 0.125 * h / 0.35 - 0.001]); }
    return true;
  }
  function books(P, B, L, y, z, clear, salt, flat) {
    if ((flat || phone() || y > 1.72 || y < 0.3) && printedBooks(L - 0.02, y, clear, salt, function (x, ym, w, h, uv) { P.sheet(x, ym, z + 0.085, w, h, "spines", uv); })) return;
    const C = [0x7a2a24, 0x24405a, 0x2f5a3a, 0xc8a860, 0xe6dcc4, 0x4a2a4a, 0x1f2226, 0xb8602a, 0x5a7a8a, 0x8a8070, 0xd8d0b8, 0x6a4a2a];
    let x = -L / 2 + 0.01, i = 0;
    while (x < L / 2 - 0.05) { const h0 = B.h(i * 1.3, salt, 0x52b), t = phone() ? 0.05 + h0 * 0.04 : 0.02 + h0 * 0.032, h = Math.min(clear - 0.03, 0.19 + 0.1 * B.h(i, salt * 3, 0x52c)), d = 0.14 + 0.05 * h0, c = C[Math.floor(B.h(i * 2.7, salt, 0x52d) * C.length) % C.length];
      if (B.h(i, salt, 0x52e) > 0.94) { for (let q = 0; q < 4; q++) P.box(x + 0.12, y + q * 0.035, z, 0.21, 0.033, 0.15, C[(i + q * 3) % C.length], { faces: 1 | 2 | 4 | 16 | 32 }); x += 0.25; i++; continue; }     // a pile lying down
      P.box(x + t / 2, y, z + (0.1 - d / 2) - 0.02, t - 0.002, h, d, c, { faces: 1 | 2 | 4 | 16 | 32 });
      if (!phone() && h0 > 0.45) P.box(x + t / 2, y + h * 0.68, z + 0.0805, t - 0.004, h * 0.1, 0.002, 0xe8dcb0, { faces: 16 | 32 });
      x += t; i++; }
  }
  // a shelf case against a wall: origin at the wall's face, z out of it. fill(i, y, clear) dresses each board
  function shelving(P, L, H, D, n, o, fill) {
    // (each board by the sides that show: the back by its front, a post by its edge and its two faces, a board by its edge, and its top or its
    //  underside as it lies lower or higher than the eye)
    const y0 = o.base || 0.1, C = o.col, st = (H - y0 - 0.04) / n, see = function (m, mat) { const q = P.sides ? { faces: P.sides(m), one: true } : {}; if (mat !== false && o.mat) q.mat = o.mat; return q; };
    if (!o.open) P.box(0, 0, 0.012, L, H, 0.02, o.back == null ? C : o.back, see(16));
    for (const e of [-1, 1]) P.box(e * (L / 2 - 0.015), 0, D / 2, 0.03, H, D, C, see(o.open ? 51 : 19));
    const bays = Math.max(1, Math.round(L / 1.1)); for (let i = 1; i < bays; i++) P.box(-L / 2 + i * L / bays, 0, D / 2, 0.022, H, D - 0.02, C, see(o.open ? 51 : 19));
    P.box(0, H - 0.035, D / 2, L + 0.04, 0.05, D + 0.03, C, see((H < 1.9 ? 31 : 27) | (o.open ? 32 : 0))); P.box(0, 0, D / 2 - 0.02, L - 0.02, 0.08, D - 0.04, 0x241f1b, see(o.open ? 48 : 16, false));
    for (let i = 0; i < n; i++) { const y = y0 + i * st, d = o.step ? D - i * o.step : D; P.box(0, y - 0.022, d / 2 + 0.005, L - 0.05, 0.022, d - 0.02, o.shelf == null ? C : o.shelf, see((o.open ? 48 : 16) | (y < 1.75 ? 4 : 0) | (y > 0.85 ? 8 : 0)));
      for (let b = 0; b < bays; b++) { const Q = shift(P, -L / 2 + (b + 0.5) * L / bays); fill(Q, L / bays - 0.05, i, y, st - 0.022, d, b); } }
    P.solid(-L / 2, L / 2, 0, D, H);
  }
  function shift(P, dx, dz) {
    dz = dz || 0; return { box: function (x, y, z, w, h, d, c, o) { return P.box(x + dx, y, z + dz, w, h, d, c, o); }, cyl: function (x, y, z, r, h, c, o) { return P.cyl(x + dx, y, z + dz, r, h, c, o); }, rod: function (x, y, z, l, r, a, c, s) { return P.rod(x + dx, y, z + dz, l, r, a, c, s); },
      bar: function (x0, y0, z0, x1, y1, z1, t, c, o) { return P.bar(x0 + dx, y0, z0 + dz, x1 + dx, y1, z1 + dz, t, c, o); }, sheet: function (x, y, z, w, h, i, u, o) { return P.sheet(x + dx, y, z + dz, w, h, i, u, o); }, ball: function (x, y, z, r, c, o) { return P.ball(x + dx, y, z + dz, r, c, o); },
      body: function (L, c, o) { return P.body(L.map(function (r) { return o && o.up ? [r[0], r[1] + dx, r[2] + dz, r[3], r[4]] : [r[0] + dx, r[1], r[2] + dz, r[3], r[4]]; }), c, o); }, drape: function (p, a, b, c, o) { return P.drape(p.map(function (q) { return [q[0] + dx, q[1] + dz]; }), a, b, c, o); },
      sides: P.sides, solid: function (x0, x1, z0, z1, h) { return P.solid(x0 + dx, x1 + dx, z0 + dz, z1 + dz, h); }, u: function (x, z) { return P.u(x + dx, z + dz); }, v: function (x, z) { return P.v(x + dx, z + dz); } };
  }

  /* ---------------------------------------------------------- THE GLASS CASES
     Origin mid-length on the staff's edge... z runs out to the customer, depth 0.8. */
  const CD = 0.8;
  function caseShell(P, L, C, o) {
    const hb = o.body, H = o.h;
    P.box(0, 0, CD / 2, L - 0.04, 0.09, CD - 0.1, 0x1c1b1a); P.box(0, 0.09, CD / 2, L, hb - 0.09, CD, C.body, C.mat ? { mat: C.mat } : null);
    P.box(0, hb - 0.03, CD - 0.0, L + 0.01, 0.05, 0.03, C.trim); P.box(0, hb, CD / 2, L, 0.02, CD - 0.02, o.deck == null ? 0xe6e8e8 : o.deck);
    for (const e of [-1, 1]) { P.box(e * (L / 2 - 0.008), hb + 0.02, CD / 2, 0.012, H - hb - 0.06, CD - 0.02, 0xdfeaec, { glass: true }); P.box(e * (L / 2 - 0.012), hb, CD - 0.03, 0.024, H - hb - 0.02, 0.024, C.trim); }
    P.box(0, hb + 0.02, CD - 0.03, L - 0.044, H - hb - 0.06, 0.01, 0xdfeaec, { glass: true });             // the front pane, between the posts
    P.box(0, H - 0.04, CD / 2, L + 0.02, 0.04, CD + 0.01, C.top, C.topMat ? { mat: C.topMat } : null);     // the top
    P.box(0, H - 0.052, CD - 0.07, L - 0.08, 0.012, 0.04, 0xfff2d8, { glow: true });                      // the strip light behind its lip
    P.box(0, hb + 0.02, 0.015, L - 0.02, H - hb - 0.06, 0.012, o.back == null ? 0xd8dcdc : o.back);          // sliding doors to the staff
    P.solid(-L / 2, L / 2, 0, CD, H);
  }
  function caseLamp(B, F, P, x, y, z, c) { B.lamp(F.x(P.u(x, z), P.v(x, z)), F.z(P.u(x, z), P.v(x, z)), B.fy + y, { r: 1.7, i: 0.5, color: c || 0xfff0d0 }); }
  // a whole fish lying on its side, nose to -x
  function fish(P, x, y, z, L, c) {
    const h = L * 0.07, W = 0xe4e8e4, seg = phone() ? 6 : 9, X = function (t) { return x - L / 2 + t * L; };
    P.body([[X(0), y + h * 0.95, z, 0.002, 0.004], [X(0.06), y + h, z, h * 0.5, L * 0.05], [X(0.18), y + h, z, h * 0.92, L * 0.098], [X(0.34), y + h, z, h, L * 0.125], [X(0.54), y + h * 0.95, z, h * 0.86, L * 0.1], [X(0.74), y + h * 0.8, z, h * 0.5, L * 0.052], [X(0.86), y + h * 0.7, z, h * 0.28, L * 0.03]], c, { seg: seg });
    P.body([[X(0.1), y + h * 0.9, z + L * 0.03, h * 0.5, L * 0.04], [X(0.3), y + h * 0.86, z + L * 0.055, h * 0.9, L * 0.08], [X(0.56), y + h * 0.84, z + L * 0.042, h * 0.74, L * 0.064], [X(0.72), y + h * 0.76, z + L * 0.02, h * 0.4, L * 0.034]], W, { seg: seg });      // the pale belly, to you
    for (const e of [-1, 1]) P.bar(X(0.84), y + h * 0.7, z, X(1), y + h * 0.7, z + e * L * 0.085, 0.004, c, { w: L * 0.07 });
    P.bar(X(0.34), y + h, z - L * 0.115, X(0.62), y + h * 0.8, z - L * 0.125, 0.004, c, { w: L * 0.06 }); P.bar(X(0.27), y + h * 1.7, z + L * 0.02, X(0.4), y + h * 1.82, z + L * 0.045, 0.004, c, { w: L * 0.05 });
    P.cyl(X(0.09), y + h * 1.52, z + L * 0.012, L * 0.016, 0.004, 0xf0e8c8, { seg: 7 }); P.cyl(X(0.09), y + h * 1.52 + 0.004, z + L * 0.012, L * 0.009, 0.002, 0x101010, { seg: 6 });
  }
  const CASES = {
    bakery: function (B, F, P, L, C) {
      caseShell(P, L, C, { body: 0.42, h: 1.24 });
      pastries(P, B, L - 0.06, 0.62, 0.44, 0.4, 1); P.box(0, 0.8, 0.36, L - 0.04, 0.012, 0.5, 0xdfeaec, { glass: true }); pastries(P, B, L - 0.06, 0.44, 0.812, 0.36, 3);
      for (let x = -L / 2 + 0.4; x < L / 2 - 0.2; x += 0.75) { P.cyl(x, 1.24, 0.45, 0.13, 0.015, 0xf4f2ec, { seg: 14 }); P.cyl(x, 1.255, 0.45, 0.1, 0.09, [0x5a3018, 0xf4e8d0, 0xd8a060][Math.round(x * 3 + 9) % 3], { seg: 14 }); P.cyl(x, 1.345, 0.45, 0.1, 0.012, 0xf4e8d0, { seg: 14 }); P.cyl(x, 1.255, 0.45, 0.125, 0.16, 0xe8f0f0, { seg: 14, glass: true }); }
      caseLamp(B, F, P, 0, 1.15, 0.6);
    },
    deli: function (B, F, P, L, C) {
      caseShell(P, L, C, { body: 0.42, h: 1.24, deck: 0xc9cdd0 });
      const M = [0xa84a3a, 0xc8705a, 0x7a2a22, 0xd89a80, 0x8a3a30]; let x = -L / 2 + 0.16, i = 0;
      while (x < L / 2 - 0.12) { const k = i % 4; P.box(x, 0.44, 0.42, 0.25, 0.02, 0.56, 0xf0f2f2);
        if (k === 3) for (let q = 0; q < 2; q++) { P.cyl(x, 0.46, 0.26 + q * 0.28, 0.11, 0.09, [0xe8c050, 0xf0e4b0][q], { seg: 14 }); P.cyl(x, 0.46, 0.26 + q * 0.28, 0.112, 0.07, [0xa02a20, 0xd8c890][q], { seg: 14, faces: 3 }); }
        else for (let q = 0; q < 2; q++) { P.rod(x - 0.055 + q * 0.11, 0.515, 0.42, 0.42, 0.052, "z", M[(i + q) % M.length], 10); P.rod(x - 0.055 + q * 0.11, 0.515, 0.634, 0.006, 0.046, "z", 0xe0988a, 10); }
        P.box(x, 0.46, 0.71, 0.09, 0.055, 0.004, 0xffffff); x += 0.28; i++; }
      P.box(0, 0.82, 0.32, L - 0.04, 0.012, 0.44, 0xdfeaec, { glass: true });
      for (let q = -L / 2 + 0.15, k = 0; q < L / 2 - 0.1; q += 0.24, k++) { P.cyl(q, 0.832, 0.32, 0.1, 0.07, 0xf4f4f0, { seg: 12, taper: 0.7 }); P.cyl(q, 0.89, 0.32, 0.092, 0.02, [0xe8d8a0, 0xc8d090, 0xd86a40, 0xf0ead8, 0x7a9a4a][k % 5], { seg: 12, faces: 4 }); }
      P.box(L / 2 - 0.4, 1.24, 0.34, 0.42, 0.06, 0.36, ST); P.rod(L / 2 - 0.46, 1.44, 0.3, 0.02, 0.15, "x", CHROME, 18); P.box(L / 2 - 0.36, 1.3, 0.34, 0.16, 0.22, 0.2, ST); P.box(L / 2 - 0.54, 1.3, 0.36, 0.12, 0.015, 0.3, ST);   // the slicer
      caseLamp(B, F, P, 0, 1.15, 0.6);
    },
    butcher: function (B, F, P, L, C) {
      caseShell(P, L, C, { body: 0.42, h: 1.24, deck: 0xeef0f0 }); let x = -L / 2 + 0.17, i = 0;
      while (x < L / 2 - 0.12) { const k = i % 5; P.box(x, 0.44, 0.42, 0.29, 0.018, 0.6, 0xf4f4f2); for (const z of [0.2, 0.42, 0.64]) {
        if (k === 0) { P.box(x, 0.458, z, 0.2, 0.03, 0.15, 0xa02a28); P.box(x + 0.09, 0.459, z, 0.03, 0.032, 0.15, 0xf0dcd0); P.box(x - 0.03, 0.489, z, 0.1, 0.002, 0.012, 0xf0dcd0); }
        else if (k === 1) for (let q = 0; q < 4; q++) P.rod(x - 0.1 + q * 0.066, 0.482, z, 0.17, 0.022, "z", 0xb8604a, 7);
        else if (k === 2) { P.box(x, 0.458, z, 0.19, 0.045, 0.16, 0xc87068); P.box(x, 0.503, z, 0.19, 0.012, 0.16, 0xf4e4d8); }
        else if (k === 3) { P.box(x, 0.458, z, 0.22, 0.05, 0.17, 0x8a201e, { shape: "oct" }); P.box(x, 0.458, z, 0.24, 0.02, 0.18, 0x8a201e); }
        else { P.cyl(x, 0.458, z, 0.08, 0.05, 0xc89080, { seg: 10 }); P.cyl(x, 0.508, z, 0.03, 0.003, 0xf4e4d8, { seg: 8 }); } }
        P.box(x + 0.152, 0.458, 0.42, 0.012, 0.03, 0.6, 0x3a7a34); P.box(x, 0.46, 0.745, 0.1, 0.06, 0.004, 0xffffff); x += 0.32; i++; }
      caseLamp(B, F, P, 0, 1.15, 0.6, 0xffe4dc);
    },
    fishmonger: function (B, F, P, L, C) {                                                       // open crushed ice, sloped to you, a splash guard
      P.box(0, 0, CD / 2, L - 0.06, 0.1, CD - 0.1, 0x2a2c2e); P.box(0, 0.1, CD / 2, L, 0.62, CD, C.body, { mat: C.mat || "subway" }); P.box(0, 0.7, CD / 2, L + 0.03, 0.04, CD + 0.03, ST);
      const n = 5; for (let i = 0; i < n; i++) P.box(0, 0.74, 0.06 + (i + 0.5) * (CD - 0.12) / n, L - 0.06, 0.2 - i * 0.034, (CD - 0.12) / n + 0.002, i % 2 ? 0xeaf4f8 : 0xf4fafc);
      for (const e of [-1, 1]) P.box(e * (L / 2 - 0.01), 0.74, CD / 2, 0.02, 0.26, CD, ST); P.box(0, 0.74, 0.02, L, 0.3, 0.03, ST);
      const S = [0x7a8c96, 0xb86a4a, 0x5a6a70, 0xc8a080, 0x8a98a0]; let x = -L / 2 + 0.2, k = 0;
      while (x < L / 2 - 0.12) { const t = k % 4;
        if (t < 3) for (let r = 0; r < 3; r++) { const z = 0.17 + r * 0.22, yy = 0.955 - r * 0.05, c = S[(k + r) % S.length]; fish(P, x, yy, z, 0.36, c); }
        else for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) { const z = 0.14 + r * 0.15; P.box(x - 0.13 + q * 0.085, 0.94 - r * 0.036, z, 0.075, 0.04, 0.07, r % 2 ? 0x3a3c44 : 0xb8b0a0, { shape: "oct" }); }
        P.box(x, 0.86, CD - 0.02, 0.12, 0.08, 0.006, 0xffffff); if (k % 2) for (let q = 0; q < 3; q++) P.box(x + 0.21, 0.9 + (2 - q) * 0.035, 0.2 + q * 0.2, 0.05, 0.045, 0.05, 0xe8c832, { shape: "oct" });
        x += 0.42; k++; }
      P.box(0, 1.02, CD - 0.03, L - 0.04, 0.24, 0.01, 0xdfeaec, { glass: true }); for (const e of [-1, 0, 1]) P.box(e * (L / 2 - 0.03), 0.74, CD - 0.03, 0.02, 0.53, 0.02, CHROME);
      P.solid(-L / 2, L / 2, 0, CD, 1.0);
    },
    gelato: function (B, F, P, L, C) {
      const H = 1.2; P.box(0, 0, CD / 2, L - 0.04, 0.09, CD - 0.1, 0x1c1b1a); P.box(0, 0.09, CD / 2, L, 0.79, CD, C.body, { mat: C.mat || "marble" }); P.box(0, 0.09, CD + 0.004, L, 0.03, 0.012, C.trim); P.box(0, 0.85, CD + 0.004, L, 0.03, 0.012, C.trim);
      P.box(0, 0.88, CD / 2, L, 0.03, CD, ST); const T = [0xb8cc88, 0x8a5a34, 0xf6eec0, 0xf0eee6, 0xe08aa0, 0x4a2a1a, 0xf4d8a0, 0xa83a50, 0xd8c09a, 0x9ac8c0, 0xe8a050, 0xc9a0c8];
      let i = 0; for (let x = -L / 2 + 0.14; x < L / 2 - 0.1; x += 0.2) for (const z of [0.25, 0.55]) { const c = T[i++ % T.length]; P.box(x, 0.905, z, 0.185, 0.03, 0.28, CHROME); P.box(x, 0.93, z, 0.165, 0.012, 0.26, c); P.box(x - 0.02, 0.915, z - 0.03, 0.15, 0.11, 0.2, c, { shape: "oct" }); P.box(x + 0.03, 0.915, z + 0.05, 0.12, 0.09, 0.16, c, { shape: "oct" }); if (i % 3 === 0) P.box(x + 0.05, 0.97, z + 0.02, 0.016, 0.09, 0.016, 0xc8c8c8); P.box(x, 0.936, z + (z > 0.4 ? 0.15 : -0.15), 0.1, 0.04, 0.004, 0xffffff); }
      P.box(0, 0.9, CD - 0.012, L - 0.03, 0.34, 0.01, 0xdfeaec, { glass: true }); P.box(0, H + 0.04, CD * 0.62, L - 0.02, 0.012, 0.46, 0xdfeaec, { glass: true }); for (const e of [-1, 1]) P.box(e * (L / 2 - 0.01), 0.9, CD * 0.62, 0.012, 0.35, 0.46, 0xdfeaec, { glass: true });
      P.box(0, H + 0.03, CD - 0.02, L, 0.024, 0.03, C.trim); P.box(0, H + 0.018, CD - 0.05, L - 0.08, 0.01, 0.03, 0xfff6e8, { glow: true });
      for (let q = 0; q < 3; q++) for (let k = 0; k < 6; k++) P.cyl(-L / 2 + 0.12 + q * 0.09, 0.0 + H + 0.055 + k * 0.03, CD * 0.5, 0.03, 0.05, 0xd8a058, { seg: 8, taper: 0.8, faces: 7 });   // cones, stacked
      caseLamp(B, F, P, 0, 1.2, 0.5, 0xfff6e8); P.solid(-L / 2, L / 2, 0, CD, 1.24);
    },
  };
  CASES.pizza = function (B, F, P, L, C) {                                                        // the slice case: pies on pans under lamps
    caseShell(P, L, C, { body: 0.62, h: 1.24, deck: 0x8d9296 });
    for (let x = -L / 2 + 0.27, i = 0; x < L / 2 - 0.2; x += 0.5, i++) { P.cyl(x, 0.65, 0.4, 0.235, 0.012, 0x6a6e70, { seg: 18 }); P.cyl(x, 0.662, 0.4, 0.225, 0.02, 0xc98a44, { seg: 18 }); P.cyl(x, 0.684, 0.4, 0.2, 0.004, i % 3 === 1 ? 0xf2dc9a : 0xd8702a, { seg: 18, faces: 4 });
      for (let k = 0; k < 9; k++) { const a = k * 0.7 + i, r = k % 3 === 0 ? 0.06 : 0.145; P.cyl(x + Math.cos(a) * r, 0.687, 0.4 + Math.sin(a) * r, 0.022, 0.004, i % 3 === 2 ? 0xe8e0c8 : 0xa8241c, { seg: 7 }); } for (let k = 0; k < 4; k++) P.box(x, 0.692, 0.4, 0.44, 0.001, 0.004, 0x7a4a20, k % 2 ? { yaw: 0 } : null); }
    caseLamp(B, F, P, 0, 1.15, 0.6, 0xffd090);
  };

  /* ----------------------------------------------------- BEHIND THE COUNTER
     Units along the back wall, z = 0 at the wall, out to the staff's walk. */
  function backCab(P, w, C, h, d) {
    P.box(0, 0, d / 2 - 0.03, w, 0.09, d - 0.06, 0x1c1b1a); P.box(0, 0.09, d / 2, w, h - 0.13, d, C.body, C.mat ? { mat: C.mat } : null); P.box(0, h - 0.04, d / 2 + 0.01, w + 0.01, 0.04, d + 0.03, C.top, C.topMat ? { mat: C.topMat } : null);
    const n = Math.max(1, Math.round(w / 0.5)); for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n, dw = w / n; P.box(x, 0.13, d + 0.009, dw - 0.014, h - 0.38, 0.018, C.body, C.mat ? { mat: C.mat } : null); P.box(x, h - 0.23, d + 0.009, dw - 0.014, 0.16, 0.018, C.body, C.mat ? { mat: C.mat } : null); P.box(x, h - 0.155, d + 0.026, 0.1, 0.012, 0.018, C.trim); P.box(x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), h - 0.4, d + 0.026, 0.012, 0.1, 0.018, C.trim); }
    P.solid(-w / 2, w / 2, 0, d, h);
  }
  function espresso(P, y) {                                                                     // two groups, facing the barista at -z; its back to the room
    P.box(0, y, 0, 0.78, 0.05, 0.5, BLK); for (const a of [-1, 1]) for (const c of [-1, 1]) P.cyl(a * 0.34, y - 0.0, c * 0.2, 0.02, 0.05, CHROME);
    P.box(0, y + 0.05, 0.1, 0.76, 0.42, 0.28, 0x8d9398); P.box(0, y + 0.3, -0.08, 0.76, 0.17, 0.2, 0x8d9398); for (const e of [-1, 1]) P.box(e * 0.385, y + 0.05, 0.04, 0.014, 0.42, 0.4, 0x5a3626, { mat: "wood" }); P.box(0, y + 0.05, -0.12, 0.7, 0.03, 0.24, CHROME); P.box(0, y + 0.47, 0.03, 0.78, 0.02, 0.4, CHROME);
    P.box(0, y + 0.12, 0.243, 0.6, 0.24, 0.008, 0x8a2a22); P.box(0, y + 0.2, 0.249, 0.34, 0.06, 0.004, 0xf0e8d8);
    for (const a of [-0.19, 0.19]) { P.cyl(a, y + 0.24, -0.12, 0.035, 0.07, CHROME); P.box(a, y + 0.235, -0.24, 0.025, 0.022, 0.16, 0x2a1a12); P.cyl(a, y + 0.08, -0.12, 0.032, 0.05, 0xf4f2ec); }
    for (const a of [-1, 1]) { P.bar(a * 0.36, y + 0.36, -0.18, a * 0.34, y + 0.12, -0.24, 0.012, CHROME); P.cyl(a * 0.33, y + 0.4, -0.185, 0.022, 0.02, BLK); }
    for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) P.cyl(-0.3 + i * 0.12, y + 0.49 + k * 0.045, 0.06, 0.04, 0.05, 0xf4f2ec, { seg: 8, taper: 0.7 });
    for (const g of [0.62]) { P.box(g, y, 0, 0.18, 0.1, 0.3, BLK); P.box(g, y + 0.1, 0.03, 0.17, 0.26, 0.2, 0x2a2c30); P.cyl(g, y + 0.36, 0.03, 0.09, 0.2, 0x4a2c18, { seg: 10, taper: 0.55 }); P.cyl(g, y + 0.36, 0.03, 0.1, 0.22, 0xdfe8ea, { seg: 10, taper: 0.55, glass: true }); P.cyl(g, y + 0.58, 0.03, 0.1, 0.02, BLK, { seg: 10 }); }
  }
  const BACK = {
    coffee: { w: 2.4, d: 0.56, draw: function (B, F, P, w, C) {
      backCab(P, w, C, 0.92, 0.56); const y = 0.92;
      for (const a of [-1, 1]) { P.box(-w / 2 + 0.4 + a * 0.13, y, 0.3, 0.22, 0.06, 0.4, BLK); P.box(-w / 2 + 0.4 + a * 0.13, y + 0.06, 0.18, 0.2, 0.42, 0.14, ST); P.box(-w / 2 + 0.4 + a * 0.13, y + 0.4, 0.3, 0.2, 0.1, 0.36, ST); P.cyl(-w / 2 + 0.4 + a * 0.13, y + 0.06, 0.36, 0.07, 0.16, 0x2a1408, { seg: 10, taper: 1.15 }); P.cyl(-w / 2 + 0.4 + a * 0.13, y + 0.06, 0.36, 0.078, 0.2, 0xdfe8ea, { seg: 10, taper: 1.1, glass: true }); }
      jars(shift(P, w / 2 - 0.62), B, 1.0, y, 0.26, 0.07, [0x3a1c0c, 0x5a3018, 0x6a7a3a, 0x8a5a2a, 0x2a1408], 1);
      for (const q of [0, 1]) { const yy = 1.42 + q * 0.36; if (yy + 0.3 > B.ceil - B.fy) break; P.box(0, yy, 0.14, w, 0.03, 0.26, OAK, { mat: "wood" }); for (let k = 0; k < Math.floor(w / 0.8); k++) P.box(-w / 2 + 0.3 + k * 0.8, yy - 0.14, 0.12, 0.02, 0.14, 0.2, IRON);
        for (let x = -w / 2 + 0.08, k = 0; x < w / 2 - 0.05; x += 0.095, k++) { const g = Math.floor(k / 6) % 3; if (q ? g === 1 : g === 2) { if (k % 2) continue; P.cyl(x + 0.03, yy + 0.03, 0.14, 0.055, 0.16, [0x9a2a22, 0xb8954a, 0x2f4a56][Math.floor(k / 2) % 3], { seg: 9 }); P.cyl(x + 0.03, yy + 0.19, 0.14, 0.05, 0.015, 0x2a2420, { seg: 9 }); } else for (let r = 0; r < 2 + (k % 2); r++) P.cyl(x, yy + 0.03 + r * 0.05, 0.14, 0.038, 0.055, g ? 0xf2efe8 : C.body, { seg: 8, taper: 0.72, faces: 7 }); } }
    } },
    bread: { w: 2.2, d: 0.5, draw: function (B, F, P, w) { shelving(P, w, Math.min(2.2, B.ceil - B.fy - 0.3), 0.46, 5, { base: 0.42, col: PINE, mat: "wood" }, function (Q, L, i, y, clear) { loaves(Q, B, L, y, 0.24, i + 1); }); P.box(0, 0.08, 0.23, w - 0.05, 0.3, 0.42, 0xb89058, { mat: "wood" }); } },
    spirits: { w: 3.0, d: 0.36, draw: function (B, F, P, w, C, n0) { shelving(P, w, Math.min(2.35, B.ceil - B.fy - 0.12), 0.34, 5, { base: 0.62, col: C.wood || WALNUT, mat: "wood" }, function (Q, L, i, y, clear, d, b) { bottles(Q, B, L, y, 0.2, clear, i * 7 + b + (n0 || 0)); if (i < 4) bottles(Q, B, L, y, 0.1, clear, i * 7 + b + 40); }); P.box(0, 0.08, 0.17, w - 0.05, 0.52, 0.32, C.wood || WALNUT, { mat: "wood" }); } },
    tobacco: { w: 2.2, d: 0.3, draw: function (B, F, P, w, C) {                                 // the gantry: packs in spring trays, cigars and lighters below
      backCab(P, w, C, 0.92, 0.42); const y0 = 1.02, H = Math.min(1.05, B.ceil - B.fy - 1.3); P.box(0, y0, 0.05, w, H, 0.06, 0x2a2826); for (const e of [-1, 1]) P.box(e * (w / 2 - 0.015), y0, 0.11, 0.03, H, 0.18, 0x3a3632); P.box(0, y0 + H, 0.13, w + 0.04, 0.16, 0.24, C.trim); 
      const rows = Math.floor(H / 0.17); for (let r = 0; r < rows; r++) { const y = y0 + 0.03 + r * 0.17; P.box(0, y - 0.012, 0.12, w - 0.06, 0.012, 0.12, 0xb0b4b6); for (let x = -w / 2 + 0.07, k = 0; x < w / 2 - 0.06; x += 0.062, k++) { const c = PACKS[(Math.floor(k / 3) * 5 + r * 3) % PACKS.length]; P.box(x, y, 0.13, 0.056, 0.088, 0.06, k % 7 === 3 ? 0xf2efe6 : c, { faces: 1 | 2 | 4 | 16 | 32 }); P.box(x, y + 0.05, 0.1612, 0.056, 0.026, 0.002, 0xf4f0e2, { faces: 16 | 32 }); } }
      P.box(-w * 0.25, 0.92, 0.22, 0.5, 0.1, 0.3, 0x7a4a28, { mat: "wood" }); P.box(-w * 0.25, 1.02, 0.18, 0.5, 0.02, 0.3, 0x7a4a28, { mat: "wood" }); for (let i = 0; i < 9; i++) P.rod(-w * 0.25 - 0.2 + i * 0.05, 1.045, 0.3, 0.13, 0.009, "z", 0x5a3418, 6); packs(shift(P, w * 0.26), B, 0.8, 0.92, 0.2, 0.2, 0.14, 5);
    } },
    grocery: { w: 2.4, d: 0.34, draw: function (B, F, P, w, C, n0) { shelving(P, w, Math.min(2.2, B.ceil - B.fy - 0.3), 0.32, 5, { base: 0.12, col: C.wood || 0xe4e0d4, mat: C.wood ? "wood" : null }, function (Q, L, i, y, clear, d, b) { packs(Q, B, L, y, 0.18, clear, 0.2, i * 9 + b + (n0 || 0)); }); } },
    hams: { w: 2.4, d: 0.5, draw: function (B, F, P, w, C) {                                    // the block, the rail, what hangs on it
      P.box(0, 0, 0.36, 0.95, 0.12, 0.6, 0x3a2a1e); for (const a of [-1, 1]) for (const c of [-1, 1]) P.box(a * 0.4, 0, 0.36 + c * 0.22, 0.1, 0.6, 0.1, PINE, { mat: "wood" }); P.box(0, 0.6, 0.36, 1.0, 0.28, 0.62, 0xd8b480, { mat: "wood" }); P.box(-0.2, 0.88, 0.4, 0.3, 0.004, 0.06, 0xd8dcdf); P.box(0.04, 0.88, 0.4, 0.13, 0.025, 0.03, BLK); P.box(0.22, 0.88, 0.3, 0.2, 0.06, 0.16, 0xa02a28); P.solid(-0.5, 0.5, 0.05, 0.67, 0.9);
      P.rod(0, 2.08, 0.26, w, 0.016, "x", CHROME); for (const e of [-1, 1]) P.box(e * (w / 2 - 0.1), 2.07, 0.13, 0.03, 0.03, 0.26, CHROME);
      for (let x = -w / 2 + 0.2, i = 0; x < w / 2 - 0.1; x += 0.24, i++) { P.box(x, 1.98, 0.26, 0.008, 0.11, 0.008, CHROME); if (i % 3 === 0) { P.cyl(x, 1.62, 0.26, 0.05, 0.36, 0x8a4a34, { seg: 10, taper: 2.1 }); P.cyl(x, 1.55, 0.26, 0.105, 0.07, 0xa85a40, { seg: 10, taper: 0.6 }); } else if (i % 3 === 1) for (let k = 0; k < 6; k++) P.cyl(x + (k % 2 ? 0.02 : -0.02), 1.86 - k * 0.11, 0.26, 0.026, 0.1, 0x8a3226, { seg: 7 }); else { P.cyl(x, 1.55, 0.26, 0.055, 0.42, 0x6a2a20, { seg: 9 }); P.cyl(x, 1.62, 0.26, 0.057, 0.02, 0xe8dcc0, { seg: 9 }); P.cyl(x, 1.82, 0.26, 0.057, 0.02, 0xe8dcc0, { seg: 9 }); } }
    } },
    syrups: { w: 2.2, d: 0.5, draw: function (B, F, P, w, C) { backCab(P, w, C, 0.92, 0.5); jars(shift(P, -w * 0.22), B, w * 0.5, 0.92, 0.26, 0.075, [0xd8a058, 0x5a3018, 0xe8d8b0, 0xa83a50, 0x6a8a4a], 0); for (let i = 0; i < 5; i++) { P.cyl(w * 0.12 + i * 0.1, 0.92, 0.2, 0.036, 0.22, [0xb03050, 0x5a2a14, 0xe0a030, 0x7a9a3a, 0xf0e8d0][i], { seg: 8 }); P.cyl(w * 0.12 + i * 0.1, 1.14, 0.2, 0.01, 0.09, CHROME); } for (let i = 0; i < 4; i++) for (let k = 0; k < 7; k++) P.cyl(w * 0.12 + i * 0.09, 0.92 + k * 0.012, 0.38, 0.042, 0.05, [0xf4f0e4, 0xe8b0b0, 0xb0d8cc, 0xf4e0a8][i], { seg: 8, taper: 0.75, faces: 7 });
      P.box(0, 1.5, 0.12, w, 0.035, 0.24, 0xffffff, { mat: "marble" }); for (let x = -w / 2 + 0.12, i = 0; x < w / 2 - 0.06; x += 0.15, i++) { P.cyl(x, 1.535, 0.12, 0.035, 0.012, 0xdcecf2, { glass: true, seg: 9 }); P.cyl(x, 1.547, 0.12, 0.008, 0.05, 0xdcecf2, { glass: true, seg: 6 }); P.cyl(x, 1.597, 0.12, 0.045, 0.08, 0xdcecf2, { glass: true, seg: 9, taper: 0.5 }); } } },
    photo: { w: 2.4, d: 0.36, draw: function (B, F, P, w) { shelving(P, w, 2.15, 0.34, 5, { base: 0.5, col: WALNUT, mat: "wood", back: 0x2a3230 }, function (Q, L, i, y, clear, d, b) { for (let x = -L / 2 + 0.12, k = 0; x < L / 2 - 0.08; x += 0.19, k++) { const c = k % 3 === 1 ? 0xb8b4a8 : 0x1f2124; if (i === 4) { Q.cyl(x, y, 0.18, 0.04, 0.12, c, { seg: 10 }); Q.cyl(x, y + 0.12, 0.18, 0.035, 0.01, 0x3a5a7a, { seg: 10 }); continue; } Q.box(x, y, 0.17, 0.14, 0.085, 0.05, 0x1f2124); Q.box(x, y + 0.06, 0.17, 0.14, 0.03, 0.052, c); Q.box(x, y + 0.085, 0.17, 0.05, 0.022, 0.04, c); Q.box(x, y + 0.012, 0.225, 0.062, 0.062, 0.06, 0x2a2c30); Q.box(x, y + 0.022, 0.256, 0.042, 0.042, 0.003, 0x4a6a8a); } }); } },
    tools: { w: 2.4, d: 0.16, draw: function (B, F, P, w) { hang(B, P, w, 0.95, 1.25, 0xc8a878, ["wrench", "saw", "coil", "hammer", "plier"]); } },
    books: { w: 2.2, d: 0.34, draw: function (B, F, P, w, C, n0) { bookcase(B, P, w, Math.min(2.3, B.ceil - B.fy - 0.35), n0 || 0); } },
    ropes: { w: 2.4, d: 0.3, draw: function (B, F, P, w) { hang(B, P, w, 0.95, 1.25, 0x8a6440, ["coil", "block", "coil", "hook", "lamp"]); } },
    sacks: { w: 2.4, d: 0.6, draw: function (B, F, P, w) { for (let i = 0; i < 4; i++) for (let r = 0; r < 5 - (i % 2); r++) { const x = -w / 2 + 0.3 + i * 0.6; P.box(x + (r % 2 ? 0.02 : -0.02), r * 0.14, 0.3, 0.52, 0.13, 0.4, [0xd8c49a, 0xe8e0cc, 0xb89a68, 0xd0b888][(i + r) % 4]); P.box(x, r * 0.14 + 0.03, 0.502, 0.3, 0.07, 0.004, [0x2f5a34, 0xa03024, 0x24405a][i % 3]); } P.solid(-w / 2, w / 2, 0, 0.55, 0.7); } },
  };
  function bookcase(B, P, w, H, salt, flat) { shelving(P, w, H, 0.32, Math.max(5, Math.round(H / 0.36)), { base: 0.12, col: 0x7a4e30, mat: "wood", back: 0x4a2e1c }, function (Q, L, i, y, clear, d, b) { books(Q, B, L, y, 0.18, clear, salt + i * 11 + b * 5, flat); }); }
  // a board hung with the trade's own things
  function hang(B, P, w, yb, h, col, kinds) {
    P.box(0, yb, 0.02, w, h, 0.02, col); P.box(0, yb - 0.02, 0.03, w + 0.04, 0.03, 0.04, 0x4a3626); P.box(0, yb + h, 0.03, w + 0.04, 0.03, 0.04, 0x4a3626);
    let i = 0; for (let y = yb + 0.12; y < yb + h - 0.25; y += 0.4) for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.24, i++) { const k = kinds[i % kinds.length], z = 0.05;
      P.box(x, y + 0.26, 0.045, 0.012, 0.012, 0.05, CHROME);
      if (k === "wrench") { P.box(x, y, z, 0.022, 0.22, 0.008, CHROME); P.box(x, y + 0.2, z, 0.05, 0.05, 0.01, CHROME); P.box(x, y - 0.03, z, 0.045, 0.045, 0.01, CHROME); }
      else if (k === "saw") { P.box(x, y + 0.06, z, 0.1, 0.2, 0.004, 0xc8ccd0); P.box(x, y - 0.05, z, 0.09, 0.11, 0.024, 0x9a6a3a); }
      else if (k === "hammer") { P.box(x, y - 0.04, z, 0.026, 0.26, 0.022, 0xb07a40); P.box(x, y + 0.21, z, 0.11, 0.035, 0.035, 0x4a4e52); }
      else if (k === "plier") { for (const e of [-1, 1]) P.bar(x + e * 0.03, y, z, x - e * 0.008, y + 0.16, z, 0.016, 0xb03028); P.box(x, y + 0.16, z, 0.03, 0.08, 0.012, CHROME); }
      else if (k === "coil") for (let q = 0; q < 10; q++) { const a = q * 0.628, b = a + 0.628; for (const r of [0.09, 0.074]) P.bar(x + Math.cos(a) * r, y + 0.14 + Math.sin(a) * r * 1.25, z + 0.01, x + Math.cos(b) * r, y + 0.14 + Math.sin(b) * r * 1.25, z + 0.01, 0.018, r > 0.08 ? 0xd8c090 : 0xc8a870); }
      else if (k === "block") { P.box(x, y + 0.04, z + 0.02, 0.09, 0.14, 0.06, 0x8a5e34, { shape: "oct" }); P.box(x, y + 0.06, z + 0.02, 0.07, 0.1, 0.05, 0x8a5e34); P.box(x, y + 0.17, z + 0.02, 0.02, 0.08, 0.02, BRASS); P.box(x, y + 0.0, z + 0.02, 0.02, 0.07, 0.02, BRASS); }
      else if (k === "hook") { P.box(x, y + 0.08, z, 0.018, 0.17, 0.018, 0x7a7e82); P.bar(x, y + 0.08, z, x + 0.05, y + 0.03, z, 0.018, 0x7a7e82); P.bar(x + 0.05, y + 0.03, z, x + 0.08, y + 0.09, z, 0.018, 0x7a7e82); }
      else { P.cyl(x, y + 0.02, z + 0.04, 0.045, 0.03, 0xa03024); P.cyl(x, y + 0.05, z + 0.04, 0.036, 0.1, 0xe8e0b0, { seg: 9 }); P.cyl(x, y + 0.15, z + 0.04, 0.045, 0.03, 0xa03024); P.box(x, y + 0.2, z + 0.02, 0.01, 0.07, 0.01, IRON); } }
  }

  /* ------------------------------------------------------- WHAT HANGS ON THE WALLS
     fn(P, h): P on the wall's face, z into the room, h 0..1 off the spot. */
  const sheetOf = function (cell, y, w, h, frame) { return function (P) { const id = page() ? "shoppage" : null; if (frame != null) { P.box(0, y - h / 2 - 0.03, 0.012, w + 0.06, h + 0.06, 0.024, frame); if (id) P.sheet(0, y, 0.025, w, h, id, UVR[cell]); } else if (id) P.sheet(0, y, 0.004, w, h, id, UVR[cell]); }; };
  function ring(P, x, y, z, r, t, cols, n) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; P.bar(x + Math.cos(a) * r, y + Math.sin(a) * r, z, x + Math.cos(b) * r, y + Math.sin(b) * r, z, t, cols[Math.floor(i * cols.length / n * (cols.length > 1 ? 4 : 1)) % cols.length], { w: t * 0.8 }); } }
  const ART = {
    ship: sheetOf("poster5", 1.75, 0.62, 0.8, 0x4a3222), chart: sheetOf("chart", 1.72, 1.0, 0.65, 0x3a2a1c), fish: sheetOf("fish", 1.72, 1.0, 0.65, 0xe8e2d0), coast: sheetOf("poster1", 1.72, 0.56, 0.8, 0x2a2622), night: sheetOf("poster2", 1.72, 0.56, 0.8, 0x1c1c1e),
    gig: sheetOf("poster3", 1.72, 0.52, 0.75, 0x3a2a1c), beer: sheetOf("poster4", 1.72, 0.52, 0.75, 0x6a5230), cuts: sheetOf("cuts", 1.72, 0.7, 0.8, 0x3a2a1c), flag: sheetOf("flag", 1.8, 1.1, 0.42, null), map: sheetOf("mapp", 1.72, 1.3, 0.34, 0x2a2c30),
    lifebuoy: function (P) { ring(P, 0, 1.75, 0.06, 0.29, 0.1, [0xf2ede0, 0xb8322a], 16); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; P.bar(Math.cos(a) * 0.35, 1.75 + Math.sin(a) * 0.35, 0.06, Math.cos(a + 1.57) * 0.35, 1.75 + Math.sin(a + 1.57) * 0.35, 0.06, 0.014, 0xd8c49a); } },
    wheel: function (P) { ring(P, 0, 1.75, 0.05, 0.32, 0.05, [0x7a4a28], 14); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; P.bar(-Math.cos(a) * 0.46, 1.75 - Math.sin(a) * 0.46, 0.06, Math.cos(a) * 0.46, 1.75 + Math.sin(a) * 0.46, 0.06, 0.028, 0x8a5a34); } P.box(0, 1.69, 0.06, 0.12, 0.12, 0.06, BRASS); },
    oars: function (P) { for (const e of [-1, 1]) { P.bar(-e * 0.62, 1.38, 0.04 + 0.025 * (e + 1), e * 0.5, 2.02, 0.04 + 0.025 * (e + 1), 0.036, 0xc09058); P.bar(e * 0.44, 1.986, 0.04 + 0.025 * (e + 1), e * 0.78, 2.18, 0.04 + 0.025 * (e + 1), 0.12, 0x35607a, { w: 0.02 }); } },
    buoys: function (P, h) { const C = [[0xe8b83a, 0x24405a], [0xb8322a, 0xf2ede0], [0x2f6a4a, 0xe8b83a], [0xf2ede0, 0xd8702a]]; P.box(0, 2.1, 0.03, 0.9, 0.05, 0.04, 0x6a4a30); for (let i = 0; i < 4; i++) { const x = -0.33 + i * 0.22, y = 1.52 + (i % 2) * 0.12, c = C[(i + Math.floor(h * 4)) % 4]; P.box(x, y + 0.36, 0.08, 0.01, 2.1 - y - 0.36, 0.01, 0xd8c49a); P.cyl(x, y, 0.08, 0.055, 0.17, c[0], { seg: 9, taper: 0.8 }); P.cyl(x, y + 0.17, 0.08, 0.055, 0.1, c[1], { seg: 9 }); P.cyl(x, y + 0.27, 0.08, 0.03, 0.06, c[0], { seg: 9, taper: 1.8 }); P.cyl(x, y - 0.08, 0.08, 0.012, 0.44, 0xd8c49a, { seg: 6 }); } },
    net: function (P) { const W = 1.5, H = 0.8, n = 10, m = 6, y = function (i, j) { const u = i / n; return 2.25 - H * (j / m) - 0.24 * Math.sin(u * Math.PI) * (1 - 0.3 * j / m); }; for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) P.bar(-W / 2 + W * i / n, y(i, j), 0.05, -W / 2 + W * (i + 1) / n, y(i + 1, j), 0.05, 0.008, 0xb8a27a); for (let i = 0; i <= n; i++) P.bar(-W / 2 + W * i / n, y(i, 0), 0.05, -W / 2 + W * i / n, y(i, m), 0.05, 0.008, 0xb8a27a); for (let i = 1; i < 6; i++) P.box(-W / 2 + W * i / 6, y(i * n / 6, 0) - 0.04, 0.05, 0.075, 0.075, 0.075, i % 2 ? 0x4a8a8a : 0xd8893a, { shape: "oct" }); },
    trophyfish: function (P, h) { const c = h < 0.5 ? 0x3a5a78 : 0x5a6a4a; P.box(0, 1.52, 0.02, 0.96, 0.4, 0.03, 0x5a3a24, { mat: "wood" }); P.box(0, 1.6, 0.09, 0.78, 0.24, 0.12, c, { shape: "oct" }); P.box(-0.03, 1.6, 0.095, 0.6, 0.14, 0.13, 0xd8dcd4, { shape: "oct" }); for (const e of [-1, 1]) P.bar(0.33, 1.72, 0.09, 0.47, 1.72 + e * 0.13, 0.09, 0.05, c, { w: 0.014 }); P.bar(-0.05, 1.83, 0.09, 0.12, 1.88, 0.09, 0.07, c, { w: 0.012 }); P.box(-0.3, 1.735, 0.14, 0.02, 0.02, 0.012, 0x101010); },
    plates: function (P) { const C = [0x2f7f9a, 0xd8542c, 0xe0a83a, 0x3a8a5a, 0x9a3a6a]; for (let i = 0; i < 5; i++) { const x = [-0.42, 0, 0.42, -0.21, 0.21][i], y = i < 3 ? 1.92 : 1.6, r = i < 3 ? 0.14 : 0.12; for (let k = 0; k < 4; k++) P.rod(x, y, 0.012 + k * 0.004, 0.012, r * (1 - k * 0.24), "z", k === 0 ? C[i] : k === 1 ? 0xf4ead0 : k === 2 ? C[(i + 2) % 5] : 0xf0c040, 14); } },
    tinmirror: function (P) { P.box(0, 1.4, 0.015, 0.56, 0.72, 0.02, 0xb0a48a); for (let i = 0; i < 9; i++) for (const e of [-1, 1]) P.box(e * 0.3, 1.42 + i * 0.08, 0.02, 0.07, 0.07, 0.02, 0xc8bca0, { shape: "oct" }); P.box(0, 1.48, 0.027, 0.42, 0.56, 0.006, 0x9fb4bc); P.box(0, 2.1, 0.02, 0.2, 0.14, 0.02, 0xd8542c, { shape: "oct" }); },
    serape: function (P) { const C = [0xc8462c, 0xe0a83a, 0x2f7f9a, 0xf0e4c8, 0x3a6a3a, 0x7a2a4a]; P.rod(0, 2.12, 0.05, 1.0, 0.015, "x", 0x4a3222, 8); for (let i = 0; i < 18; i++) P.box(-0.425 + i * 0.05, 1.36, 0.035, 0.05, 0.76, 0.012, C[(i * i + i) % 6]); for (let i = 0; i < 24; i++) P.box(-0.44 + i * 0.038, 1.3, 0.035, 0.006, 0.06, 0.006, 0xf0e4c8); },
    longhorn: function (P) { P.box(0, 1.56, 0.02, 0.4, 0.46, 0.03, 0x6a4428, { mat: "wood" }); P.box(0, 1.62, 0.09, 0.17, 0.34, 0.12, 0xe8dcc0, { shape: "oct" }); P.box(0, 1.76, 0.09, 0.24, 0.12, 0.11, 0xe8dcc0); for (const e of [-1, 1]) { P.bar(e * 0.1, 1.86, 0.09, e * 0.4, 1.84, 0.1, 0.07, 0xcdbf9c); P.bar(e * 0.4, 1.84, 0.1, e * 0.62, 1.98, 0.11, 0.05, 0x9a8660); P.bar(e * 0.62, 1.98, 0.11, e * 0.72, 2.14, 0.11, 0.028, 0x3a2e24); P.box(e * 0.055, 1.77, 0.148, 0.035, 0.03, 0.01, 0x1c1814); } },
    wagon: function (P) { ring(P, 0, 1.75, 0.05, 0.4, 0.055, [0x8a6440], 16); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6; P.bar(-Math.cos(a) * 0.38, 1.75 - Math.sin(a) * 0.38, 0.05, Math.cos(a) * 0.38, 1.75 + Math.sin(a) * 0.38, 0.05, 0.03, 0x9a7048); } P.rod(0, 1.75, 0.06, 0.12, 0.06, "z", 0x5a4030, 10); },
    wanted: function (P) { if (!page()) return; P.sheet(-0.24, 1.75, 0.004, 0.36, 0.48, "shoppage", UVR.wanted); P.sheet(0.2, 1.68, 0.005, 0.36, 0.48, "shoppage", UVR.wanted2); for (const x of [-0.24, 0.2]) P.box(x, 1.93, 0.01, 0.015, 0.015, 0.008, 0x3a3430); },
    antlers: function (P) { P.box(0, 1.62, 0.02, 0.26, 0.34, 0.03, 0x4a2e1c, { mat: "wood" }); for (const e of [-1, 1]) { P.bar(e * 0.03, 1.82, 0.06, e * 0.2, 2.06, 0.14, 0.032, 0xb89a70); P.bar(e * 0.2, 2.06, 0.14, e * 0.18, 2.3, 0.2, 0.024, 0xb89a70); P.bar(e * 0.14, 1.97, 0.11, e * 0.06, 2.12, 0.22, 0.02, 0xc8ac84); P.bar(e * 0.2, 2.1, 0.15, e * 0.33, 2.24, 0.18, 0.02, 0xc8ac84); P.bar(e * 0.19, 2.2, 0.17, e * 0.29, 2.34, 0.22, 0.016, 0xc8ac84); } },
    skis: function (P, h) { const c = h < 0.5 ? 0xb8402a : 0x35607a; for (const e of [-1, 1]) { P.bar(-e * 0.36, 1.18, 0.03 + 0.012 * (e + 1), e * 0.36, 2.3, 0.03 + 0.012 * (e + 1), 0.02, c, { w: 0.02 }); P.bar(-e * 0.33, 1.18, 0.034 + 0.012 * (e + 1), e * 0.39, 2.3, 0.034 + 0.012 * (e + 1), 0.05, c, { w: 0.014 }); P.box(-e * 0.02, 1.68, 0.05 + 0.012 * (e + 1), 0.07, 0.12, 0.03, 0x2a2622); } },
    snowshoes: function (P) { for (const e of [-1, 1]) { ring(P, e * 0.17, 1.86, 0.03, 0.13, 0.02, [0xb08a58], 12); P.bar(e * 0.28, 1.8, 0.03, e * 0.17, 1.42, 0.03, 0.02, 0xb08a58); P.bar(e * 0.06, 1.8, 0.03, e * 0.17, 1.42, 0.03, 0.02, 0xb08a58); for (let i = 0; i < 4; i++) P.bar(e * 0.17 - 0.1, 1.78 + i * 0.05, 0.03, e * 0.17 + 0.1, 1.82 + i * 0.05, 0.03, 0.006, 0xe0cfa8); } },
    gilt: function (P) { P.box(0, 1.22, 0.02, 1.3, 1.0, 0.03, 0xa8843c); P.box(0, 1.26, 0.036, 1.22, 0.92, 0.012, 0xc8a452); P.box(0, 1.3, 0.044, 1.12, 0.84, 0.006, 0x9fb0b4); P.box(0, 2.2, 0.03, 0.34, 0.12, 0.04, 0xb8944a, { shape: "oct" }); },
    sconce: function (P) { P.box(0, 1.62, 0.02, 0.07, 0.24, 0.03, BRASS); P.bar(0, 1.68, 0.03, 0, 1.72, 0.13, 0.016, BRASS); P.cyl(0, 1.72, 0.14, 0.05, 0.14, 0xffe2ac, { glow: true, seg: 10, taper: 1.5 }); },
    slats: function (P, h) { P.box(0, 1.24, 0.02, 1.2, 0.98, 0.03, 0x2a1c14); const C = [0xd8b48c, 0xc89a62]; for (let i = 0; i < 6; i++) { P.box(-0.48 + i * 0.192, 1.3, 0.045, 0.16, 0.86, 0.016, C[i % 2], { mat: "wood" }); for (let k = 0; k < 4; k++) P.box(-0.48 + i * 0.192, 1.42 + k * 0.17, 0.0545, 0.05 + 0.04 * ((i * 3 + k) % 3) / 2, 0.02 + 0.06 * ((i + k) % 2), 0.002, k === 3 ? 0xa02a20 : 0x1c1612); } void h; },
    notice: function (P) { cork(P); if (!page()) return; const N = ["note1", "note2", "lost", "note3", "poster3", "note2", "note1"]; for (let i = 0; i < 7; i++) { const x = -0.5 + (i % 4) * 0.33 + (i > 3 ? 0.12 : 0), y = i < 4 ? 1.83 : 1.42, w = 0.23 + (i % 3) * 0.02; P.sheet(x, y + (i % 2) * 0.03, 0.0262 + i * 0.0004, w, w * 1.3, "shoppage", UVR[N[i]]); P.box(x, y + (i % 2) * 0.03 + w * 0.58, 0.03, 0.016, 0.016, 0.01, i % 2 ? 0xc03028 : 0x2f6ab0); } },
    shelfpots: function (P) { P.box(0, 1.55, 0.11, 1.1, 0.03, 0.2, OAK, { mat: "wood" }); for (const e of [-1, 1]) P.box(e * 0.4, 1.43, 0.08, 0.02, 0.12, 0.15, IRON); for (let i = 0; i < 5; i++) { const x = -0.44 + i * 0.22; if (i % 2) { P.cyl(x, 1.58, 0.11, 0.055, 0.1, [0xc87a50, 0xe8e2d4][i % 4 === 1 ? 0 : 1], { seg: 9, taper: 0.75 }); for (let k = 0; k < 7; k++) { const a = k * 0.9; P.bar(x, 1.67, 0.11, x + Math.cos(a) * 0.1, 1.76 + 0.03 * (k % 3), 0.11 + Math.sin(a) * 0.07, 0.03, k % 2 ? 0x3a6a34 : 0x4f8040, { w: 0.012 }); } } else for (let k = 0; k < 3; k++) P.box(x + k * 0.03 - 0.03, 1.58, 0.11, 0.026, 0.18 + 0.02 * k, 0.14, [0x7a2a24, 0x35506a, 0xd8c89a][k]); } },
    trophies: function (P) { P.box(0, 1.6, 0.12, 1.0, 0.03, 0.22, WALNUT, { mat: "wood" }); for (const e of [-1, 1]) P.box(e * 0.38, 1.48, 0.08, 0.02, 0.12, 0.15, 0x3a2618); for (let i = 0; i < 4; i++) { const x = -0.36 + i * 0.24, k = 0.8 + (i % 3) * 0.16; P.box(x, 1.63, 0.12, 0.1, 0.05, 0.1, 0x2a1e18); P.cyl(x, 1.68, 0.12, 0.012, 0.08 * k, 0xd0a83c); P.cyl(x, 1.68 + 0.08 * k, 0.12, 0.05, 0.12 * k, 0xd0a83c, { seg: 10, taper: 0.45 }); for (const e of [-1, 1]) P.box(x + e * 0.055, 1.71 + 0.08 * k, 0.12, 0.012, 0.07, 0.012, 0xd0a83c); } },
  };
  const TR = CBZ.fitoutTrades;
  ART.clock = function (P) { TR.clock(P, 1.85); }; ART.framed = function (P, h) { TR.framed(P, 1.42, 0.62 + h * 0.3, 0.5, [0x7fa3bd, 0xc99a5a, 0x9ab08a, 0xb88a7a][Math.floor(h * 4) % 4], h); }; ART.darts = function (P) { TR.dartboard(P, 1.45); }; ART.neon = function (P, h) { TR.neonCup(P, 1.55, [0xff4a6a, 0x4ad0ff, 0xffb84a][Math.floor(h * 3) % 3]); };
  const arts = function () { return Array.prototype.map.call(arguments, function (k) { return ART[k]; }); };

  // what you sit on goes with the trade (city/fitout_trades.js chairAt); a trade not here has the house chair
  const CHAIR = { cafe: "bent", bistro: "bent", gelato: "bent", bakery: "bent", diner: "chrome", pizza: "chrome", deli: "chrome", chowder: "captain", tavern: "captain", grill: "captain", noodle: "bent", hospital: "shell", hall: "shell",
    pub: "captain", dockbar: "captain", saloon: "captain", lodge: "captain", cocktail: "bent" };

  /* ------------------------------------------------------------------- THE ROOMS */
  // the staff's line along the back wall behind the counter: units in order while they fit
  function backLine(B, F, ctx, list, C, span) {
    const K = ctx.K; if (!K) return 0; const lo = span ? span[0] : Math.max(-(ctx.Ti - 0.05), K.cLat - K.hLat - 0.5), hi = span ? span[1] : Math.min(ctx.Ti - 0.05, K.cLat + K.hLat + 0.5);
    let cur = lo, n = 0; const room = ctx.Bi - (K.cIn + K.hIn);
    for (let i = 0; i < list.length; i++) {
      const isU = typeof list[i] === "string" && !BACK[list[i]] && TR.UNITS[list[i]], U = isU ? TR.UNITS[list[i]] : BACK[list[i]]; if (!U) continue;
      const d = isU ? TR.KD : U.d; if (room - d < 0.85) continue;
      let w = U.w, at = null; const last = i === list.length - 1;
      if (!isU) w = last ? Math.max(1.2, Math.min(hi - cur, U.w * 1.7)) : Math.min(U.w, Math.max(1.2, hi - cur));
      for (let u0 = cur; u0 + w <= hi + 1e-6; u0 += 0.2) if (ctx.freeStaff(F.rect(u0, ctx.Bi - d - 0.02, u0 + w, ctx.Bi))) { at = u0; break; }
      if (at == null && !isU && w > 1.3) { w = 1.2; for (let u0 = cur; u0 + w <= hi + 1e-6; u0 += 0.2) if (ctx.freeStaff(F.rect(u0, ctx.Bi - d - 0.02, u0 + w, ctx.Bi))) { at = u0; break; } }
      if (at == null) continue;
      ctx.take(F.rect(at, ctx.Bi - d, at + w, ctx.Bi));
      if (isU) U.draw(Piece(B, F, at + w / 2, ctx.Bi - TR.KD / 2, 0, -1), w); else U.draw(B, F, Piece(B, F, at + w / 2, ctx.Bi - 0.02, 0, -1), w - 0.02, C, i * 17);
      cur = at + w + 0.02; n++;
    }
    return n;
  }
  // a glass case standing on in the counter's line: on the side with the longer clear floor, the other end left for the staff
  function flank(B, F, ctx, type, C, want) {
    const K = ctx.K; if (!K) return null; let best = null;
    for (const s of [-1, 1]) { const e = K.cLat + s * (K.hLat + 0.035); let L = 0; for (let q = 0.4; q <= want; q += 0.2) { if (Math.abs(e + s * q) > ctx.Ti - 0.95) break; if (!ctx.freeStaff(F.rect(Math.min(e, e + s * q), K.cIn - 0.42, Math.max(e, e + s * q), K.cIn + 0.42))) break; if (q > 0.6 && !ctx.free(F.rect(Math.min(e + s * 0.5, e + s * q), K.cIn - 0.5, Math.max(e + s * 0.5, e + s * q), K.cIn + 0.42))) break; L = q; } if (!best || L > best.L) best = { s: s, e: e, L: L }; }
    if (!best || best.L < 1.2) return null;
    const c = best.e + best.s * best.L / 2, P = Piece(B, F, c, K.cIn + CD / 2, 0, -1);
    ctx.take(F.rect(best.e + (best.s < 0 ? -best.L : 0), K.cIn - 1.4, best.e + (best.s > 0 ? best.L : 0), K.cIn + 1.2));
    CASES[type](B, F, P, best.L - 0.02, C); best.c = c; return best;
  }
  // a board over the staff's line: chalk or card, with the menu on it
  function menuBoard(B, F, ctx, form, o) {
    const K = ctx.K; if (!K) return; o = o || {}; const id = menuTex(form, !!o.chalk), H = B.ceil - B.fy, h = o.h || 0.72, w = h * 3, y = Math.min(H - h / 2 - 0.12, o.y || 2.5); if (!id || y - h / 2 < 1.55) return;
    const v = o.wall ? ctx.Bi - 0.03 : Math.min(ctx.Bi - 0.12, K.cIn + K.hIn + 0.72), P = Piece(B, F, K.cLat + (o.du || 0), v, 0, -1);
    P.box(0, y - h / 2 - 0.035, 0, w + 0.07, h + 0.07, 0.03, o.frame == null ? 0x4a3222 : o.frame, { mat: "wood" }); P.sheet(0, y, 0.0155, w, h, id);
    if (!o.wall) for (const e of [-1, 1]) P.box(e * (w / 2 - 0.2), y + h / 2 + 0.03, 0, 0.012, Math.max(0.02, H - y - h / 2 - 0.04), 0.012, 0x2a2622);
    B.lamp(F.x(P.u(0, 0.7), P.v(0, 0.7)), F.z(P.u(0, 0.7), P.v(0, 0.7)), B.fy + y + 0.1, { r: 1.9, i: 0.35, color: 0xfff0d4 });
  }
  function onCounter(B, F, ctx, du) { const K = ctx.K; return Piece(B, F, K.cLat + du, K.cIn, 0, -1); }          // z out to the customer, y from the floor
  /* SEATS FOR A CAFE: a bench along the side wall under its row of small tables, round ones on the floor. */
  function benchWall(B, F, ctx, s, v0, v1, seats) {
    const S = ctx.S, y = B.fy, Ti = ctx.Ti; let run = [];
    const n = Math.floor((v1 - v0) / 1.15); for (let i = 0; i < n; i++) { const v = v0 + (i + 0.5) * 1.15, R = F.rect(Math.min(s * Ti, s * (Ti - 1.75)), v - 0.57, Math.max(s * Ti, s * (Ti - 1.75)), v + 0.57); if (ctx.free(R)) { run.push(v); ctx.take(R); } }
    if (!run.length) return 0;
    const P = Piece(B, F, s * Ti, 0, -s, 0), W = { mat: "wood" }; void P;
    for (const v of run) {
      const Q = Piece(B, F, s * Ti, v, -s, 0);
      Q.box(0, 0, 0.24, 1.15, 0.09, 0.4, 0x1d1b1a); Q.box(0, 0.09, 0.26, 1.15, 0.27, 0.5, S.wood, W); Q.box(0, 0.36, 0.27, 1.145, 0.09, 0.52, S.cloth); Q.box(0, 0.45, 0.06, 1.15, 0.6, 0.12, S.clothD);
      for (let k = 0; k < 6; k++) Q.box(-0.48 + k * 0.1917, 0.49, 0.135, 0.18, 0.5, 0.04, S.cloth); Q.box(0, 1.05, 0.07, 1.15, 0.04, 0.17, S.wood, W); Q.solid(-0.575, 0.575, 0, 0.52, 0.45); Q.solid(-0.575, 0.575, 0, 0.12, 1.05);
      roundTable(Q, 0, 0.98, S, 0.33);
      const sx = F.x(Q.u(0, 0.32), Q.v(0, 0.32)), sz = F.z(Q.u(0, 0.32), Q.v(0, 0.32)), face = F.yaw(-s, 0), rec = TR.seatAt(B, sx, sz, face, "booth", 0.45); if (rec) seats.push([{ x: sx, z: sz, face: face, rec: rec }]);
      const cu = Q.u(0, 1.52), cv = Q.v(0, 1.52), q = TR.chairAt(B, F.x(cu, cv), F.z(cu, cv), F.yaw(s, 0), S, ctx.chair); if (q.length) seats.push(q);
    }
    return run.length;
  }
  function roundTable(P, x, z, S, r, o) { P.cyl(x, 0, z, r * 0.72, 0.03, S.metal, { seg: 14, taper: 1.1 }); P.cyl(x, 0.03, z, 0.032, 0.69, S.metal, { seg: 8 }); P.cyl(x, 0.72, z, r * 0.55, 0.012, S.metal, { seg: 10 }); P.cyl(x, 0.732, z, r, 0.026, S.top, { seg: 20, mat: S.topMat || null }); P.cyl(x, 0.728, z, r + 0.006, 0.016, S.metal, { seg: 20, faces: 3 });
    if (o && o.cloth) { P.cyl(x, 0.759, z, r + 0.01, 0.004, 0xf4f1e8, { seg: 20 }); P.cyl(x, 0.52, z, r + 0.02, 0.24, 0xf0ede2, { seg: 20, taper: 1.06, faces: 3 }); }
    P.solid(x - r * 0.8, x + r * 0.8, z - r * 0.8, z + r * 0.8, 0.76); }
  function laid(P, B, x, z, k, kind) {                                    // what the last people left, or what is set
    const y = 0.758; if (kind === "set") { for (const e of [-1, 1]) { P.cyl(x, y + 0.002, z + e * 0.17, 0.115, 0.012, 0xf8f6f0, { seg: 14 }); P.box(x - 0.15, y + 0.002, z + e * 0.17, 0.018, 0.004, 0.17, CHROME); P.box(x + 0.15, y + 0.002, z + e * 0.17, 0.014, 0.004, 0.18, CHROME); P.cyl(x + 0.1, y + 0.002, z + e * 0.03, 0.03, 0.005, 0xdcecf2, { glass: true, seg: 8 }); P.cyl(x + 0.1, y + 0.08, z + e * 0.03, 0.036, 0.08, 0xdcecf2, { glass: true, seg: 8, taper: 0.7 }); } P.cyl(x, y, z, 0.03, 0.06, 0xe8d0a0, { glow: true, seg: 8 }); P.cyl(x, y, z, 0.036, 0.075, 0xdcecf2, { glass: true, seg: 8 }); return; }
    if (k < 0.45) { P.cyl(x - 0.08, y, z + 0.05, 0.068, 0.01, 0xf4f1e8, { seg: 12 }); P.cyl(x - 0.08, y + 0.01, z + 0.05, 0.036, 0.055, 0xf4f1e8, { seg: 10, taper: 0.75 }); P.cyl(x - 0.08, y + 0.057, z + 0.05, 0.032, 0.004, 0x4a2a14, { seg: 10 }); P.box(x - 0.04, y + 0.012, z + 0.09, 0.012, 0.004, 0.1, CHROME); }
    if (k > 0.25 && k < 0.7) { P.cyl(x + 0.12, y, z - 0.06, 0.09, 0.01, 0xe8e2d4, { seg: 12 }); P.box(x + 0.12, y + 0.01, z - 0.06, 0.09, 0.04, 0.05, 0xc07a30, { shape: "oct" }); }
    P.cyl(x + 0.02, y, z + 0.17 * (k > 0.5 ? 1 : -1), 0.028, 0.08, 0xdfe8ea, { glass: true, seg: 8 }); for (let i = 0; i < 3; i++) P.box(x + 0.02 + (i - 1) * 0.012, y + 0.05, z + 0.17 * (k > 0.5 ? 1 : -1), 0.01, 0.09, 0.006, [0xf0f0ea, 0xe8a0a8, 0xa8c890][i]);
  }
  function floorTables(B, F, ctx, seats, o) {
    const S = ctx.S, K = ctx.K, v0 = ctx.wt + 2.2, v1 = K ? K.cIn - K.hIn - 1.7 : ctx.Bi - 3, lo = Math.min(0, K ? K.cLat : 0) - 1.25, hi = Math.max(0, K ? K.cLat : 0) + 1.25; let n = 0; const px = o.px || 2.3, pv = o.pv || 2.2, four = !!o.four;
    for (const s of [-1, 1]) for (let u = s * 2.35; Math.abs(u) <= ctx.Ti - (o.wall || 1.0); u += s * px) for (let v = v0 + 0.8, j = 0; v + 0.7 <= v1; v += pv, j++) {
      const uu = u + (j % 2 ? 0.25 : -0.1) * s * (px > 2.4 ? 1 : 0.5); if (uu + 0.8 > lo && uu - 0.8 < hi) continue; if (n >= (o.max || 16)) return n;
      const R = F.rect(uu - 0.78, v - (four ? 0.95 : 0.9), uu + 0.78, v + (four ? 0.95 : 0.9)); if (!ctx.free(R)) continue; ctx.take(R);
      const P = Piece(B, F, uu, v, 0, 1), k = B.h(uu, v, 0x5a1); roundTable(P, 0, 0, S, four ? 0.42 : 0.35, o); laid(P, B, 0, 0, k, o.set ? "set" : null);
      const ends = four ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : (j % 2 ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]]);
      const g = []; for (const e of ends) { const q = TR.chairAt(B, F.x(uu + e[0] * 0.62, v + e[1] * 0.62), F.z(uu + e[0] * 0.62, v + e[1] * 0.62), F.yaw(-e[0], -e[1]), S, ctx.chair); if (q.length) g.push(q[0]); }
      if (g.length) seats.push(g); n++;
    }
    return n;
  }
  function people(B, seats, most) { const g = seats.filter(function (q) { return q.length; }); if (g.length < 2) return; const n = Math.min(phone() ? 2 : most || 4, Math.floor(g.length / 2)), out = []; for (let i = 0; i < n; i++) { const q = g[Math.floor((i + 0.5) * g.length / n)]; out.push(q[Math.floor(B.h(i, 3, 0x5a2) * q.length) % q.length]); } TR.postPatrons(B, out, 0x5a3); }
  // hang the trade's things down the side walls where there is wall for them
  function walls(B, F, ctx, list, o) {
    const y = B.fy; let k = Math.floor(B.h(2, 9, 0x5a4) * list.length); o = o || {};
    for (const s of o.sides || [-1, 1]) for (let v = ctx.wt + (o.from || 0.95), last = -9; v < ctx.Bi - 0.7; v += 0.25) { if (v - last < (o.pitch || 1.9)) continue; const P = Piece(B, F, s * ctx.Ti, v, -s, 0); if ((ctx.winSide && ctx.winSide(s, v - 0.6, v + 0.6, y + 1.2, y + 2.3)) || (ctx.shelf && ctx.shelf(s, v - 0.55, v + 0.55)) || (ctx.inRoom && ctx.inRoom(P.rect(-0.5, 0.5, 0, 0.2)))) continue; list[k++ % list.length](P, B.h(v, s, 0x5a5)); last = v; }
  }
  // the bits every public room must have: the lit exit over the door, a permit and the hours by it, an extinguisher and its sign
  function fireBottle(P, u) { P.box(u, 0.85, 0.09, 0.15, 0.42, 0.15, 0xb8221c, { shape: "cyl", seg: 12 }); P.box(u, 1.27, 0.09, 0.04, 0.07, 0.04, BLK); P.box(u, 1.31, 0.13, 0.03, 0.03, 0.13, BLK); P.bar(u + 0.02, 1.3, 0.1, u + 0.085, 0.95, 0.12, 0.018, BLK); P.box(u, 1.0, 0.1665, 0.09, 0.14, 0.002, 0xf4f0e4); }
  function notices(B, F, ctx, doorU, kind) {
    if (!page()) return; const y = B.fy, H = B.ceil - y, P = Piece(B, F, doorU, ctx.wt, 0, 1), ey = Math.min(H - 0.18, 2.62);
    if (ey > 2.36) { P.box(0, ey - 0.1, 0.045, 0.42, 0.2, 0.05, 0x1c2622); P.sheet(0, ey, 0.0705, 0.39, 0.175, "shoppage", UVR.exit); B.lamp(F.x(doorU, ctx.wt + 0.4), F.z(doorU, ctx.wt + 0.4), y + ey - 0.1, { r: 1.3, i: 0.18, color: 0x9affc0 }); }
    const wall = function (u, a, b) { return !(ctx.winFront && ctx.winFront(u - 0.24, u + 0.24, y + a, y + b)); };
    for (const s of [1, -1]) { const u = s * 0.92; if (!wall(doorU + u, 1.2, 1.9) || Math.abs(doorU + u) > ctx.Ti - 0.2) continue; P.box(u, 1.5, 0.008, 0.25, 0.33, 0.012, 0x2a2c30); P.sheet(u, 1.665, 0.015, 0.22, 0.3, "shoppage", UVR.permit); if (kind !== "drugs") { fireBottle(P, u); } break; }
  }

  // ---- places to eat
  function eatIn(o) { return function (B, F, ctx) {
    const L = ctx.look, C = Object.assign({}, L.cnt, { mat: MATS[L.cnt.style], wood: o.wood }); ctx.line = o.line; ctx.booth = o.booth; ctx.art = { hang: arts.apply(null, o.art), jukebox: !!o.jukebox };
    const cs = o.case ? flank(B, F, ctx, o.case, C, 2.4) : null; void cs;
    if (ctx.K) { TR.dinerKitchen(B, F, ctx); if (o.chalk != null) menuBoard(B, F, ctx, o.menu || o.case || ctx.form, { chalk: o.chalk, y: 2.62, h: 0.56 }); }
    if (o.after) o.after(B, F, ctx, C);
    TR.dinerRoom(B, F, ctx);
  }; }
  const MATS = { panel: "wood", bead: "bead", tile: "subway", plank: "plank", stone: "marble", laminate: "paint", steel: null };
  Object.assign(ROOMS, {
    diner: eatIn({ art: ["framed", "neon", "coast", "clock", "framed", "night"], jukebox: true, chalk: false }),
    grill: eatIn({ booth: "wood", art: ["beer", "framed", "neon", "clock", "gig"], chalk: true, line: ["fridge", "griddle", "griddle", "fryer", "prep", "sink"] }),
    chowder: eatIn({ booth: "wood", art: ["lifebuoy", "fish", "net", "buoys", "ship", "oars", "trophyfish", "chart", "wheel"], chalk: true, line: ["fridge", "kettles", "range", "fryer", "prep", "sink"] }),
    tavern: eatIn({ booth: "wood", art: ["beer", "darts", "ship", "framed", "gig", "oars", "clock"], chalk: true, line: ["fridge", "fryer", "griddle", "prep", "sink"] }),
    pizza: eatIn({ art: ["framed", "neon", "coast", "gig", "clock"], case: "pizza", chalk: true, line: ["deckoven", "prep", "fridge", "sink"] }),
    noodle: eatIn({ booth: "wood", art: ["slats", "framed", "clock", "slats"], chalk: false, line: ["steamer", "wok", "range", "prep", "sink"] }),
    taqueria: eatIn({ booth: "wood", art: ["plates", "serape", "tinmirror", "gig", "longhorn"], chalk: true, line: ["fridge", "griddle", "range", "prep", "sink"], after: function (B, F, ctx) {        // cut paper across the room
      const y = B.ceil - B.fy - 0.34, C = [0xd8402c, 0xe8b030, 0x2f8f6a, 0xd85a90, 0x3a8ab8, 0xf0ece0]; for (let v = ctx.wt + 1.6, r = 0; v < (ctx.K ? ctx.K.cIn - 1.2 : ctx.Bi - 1); v += 2.6, r++) { const n = Math.floor(2 * ctx.Ti / 0.36), P = Piece(B, F, 0, v, 0, -1), at = function (q) { return y - 0.16 * (1 - Math.pow(((q % 6) / 6) * 2 - 1, 2)); }; for (let q = 0; q < n; q++) { const x = -ctx.Ti + (q + 0.5) * 2 * ctx.Ti / n, yy = at(q); if (ctx.inRoom(P.rect(x - 0.2, x + 0.2, -0.1, 0.1))) continue; P.box(x, yy - 0.2, 0, 0.27, 0.2, 0.004, C[(q + r) % 6]); P.box(x, yy, 0, 0.36, 0.008, 0.008, 0xf0ece0); for (let k = 0; k < 4; k++) P.box(x - 0.1 + k * 0.068, yy - 0.235, 0, 0.045, 0.036, 0.004, C[(q + r) % 6]); } } } }),
    cafe: function (B, F, ctx) {
      const L = ctx.look, C = Object.assign({}, L.cnt, { mat: MATS[L.cnt.style] }), seats = [], K = ctx.K;
      if (K) { flank(B, F, ctx, "bakery", C, 2.2); backLine(B, F, ctx, ["coffee", "sink"], C); menuBoard(B, F, ctx, "cafe", { chalk: true, y: 2.62, h: 0.62 }); if (K.hLat > 1.1) espresso(onCounter(B, F, ctx, K.hLat - 0.95), 1.24); }
      const s = B.h(4, 1, 0x5a6) < 0.5 ? 1 : -1, v1 = K ? K.cIn - K.hIn - 0.6 : ctx.Bi - 2; benchWall(B, F, ctx, s, ctx.wt + 1.5, v1, seats); floorTables(B, F, ctx, seats, {}); walls(B, F, ctx, arts("shelfpots", "coast", "framed", "clock", "gig")); people(B, seats, 5);
    },
    bistro: function (B, F, ctx) {
      const L = ctx.look, C = Object.assign({}, L.cnt, { mat: "wood", wood: WALNUT }), seats = [], K = ctx.K; ctx.S = Object.assign({}, ctx.S);
      if (K) { backLine(B, F, ctx, ["spirits"], C); menuBoard(B, F, ctx, "bistro", { chalk: true, y: 2.72, h: 0.5 }); const P = onCounter(B, F, ctx, K.hLat - 0.7); for (let i = 0; i < 5; i++) for (let k = 0; k < 2; k++) { P.cyl(-0.2 + i * 0.09, 1.24, -0.06 - k * 0.09, 0.028, 0.006, 0xdcecf2, { glass: true, seg: 8 }); P.cyl(-0.2 + i * 0.09, 1.246, -0.06 - k * 0.09, 0.006, 0.07, 0xdcecf2, { glass: true, seg: 5 }); P.cyl(-0.2 + i * 0.09, 1.316, -0.06 - k * 0.09, 0.036, 0.08, 0xdcecf2, { glass: true, seg: 8, taper: 0.7 }); } }
      const v1 = K ? K.cIn - K.hIn - 0.6 : ctx.Bi - 2; for (const s of [-1, 1]) benchWall(B, F, ctx, s, ctx.wt + 1.5, v1, seats); floorTables(B, F, ctx, seats, { cloth: true, set: true, four: true, px: 2.5, pv: 2.5, wall: 2.6 }); walls(B, F, ctx, arts("gilt", "sconce", "framed", "sconce", "coast"), { pitch: 1.7 }); people(B, seats, 5);
    },
    gelato: function (B, F, ctx) {
      const C = { body: 0xffffff, mat: "marble", trim: BRASS, top: 0xffffff, topMat: "marble" }, seats = []; if (ctx.K) { flank(B, F, ctx, "gelato", C, 3.0); backLine(B, F, ctx, ["syrups", "sink"], C); menuBoard(B, F, ctx, "gelato", { y: 2.6, h: 0.62, frame: 0xf0e8dc }); }
      floorTables(B, F, ctx, seats, { max: 10 }); walls(B, F, ctx, arts("coast", "framed", "clock", "coast")); people(B, seats, 3);
    },
    bakery: function (B, F, ctx) {
      const L = ctx.look, C = Object.assign({}, L.cnt, { mat: "wood" }), seats = []; if (ctx.K) { flank(B, F, ctx, "bakery", C, 3.0); backLine(B, F, ctx, ["bread", "deckoven", "bread"], C); menuBoard(B, F, ctx, "bakery", { chalk: true, y: 2.68, h: 0.52 }); breadBasket(onCounter(B, F, ctx, ctx.K.hLat - 0.5), B); }
      sideShelves(B, F, ctx, "bread", C, 2); floorTables(B, F, ctx, seats, { max: 5 }); walls(B, F, ctx, arts("framed", "clock", "shelfpots", "coast")); people(B, seats, 2);
    },
    deli: function (B, F, ctx) {
      const L = ctx.look, C = Object.assign({}, L.cnt, { mat: "subway" }), seats = []; if (ctx.K) { flank(B, F, ctx, "deli", C, 3.0); backLine(B, F, ctx, ["hams", "prep", "fridge", "sink"], C); menuBoard(B, F, ctx, "deli", { y: 2.7, h: 0.5, frame: 0x2f5a3a }); }
      sideShelves(B, F, ctx, "grocery", C, 2); floorTables(B, F, ctx, seats, { max: 8 }); walls(B, F, ctx, arts("framed", "cuts", "clock", "gig")); people(B, seats, 3);
    },
    butcher: function (B, F, ctx) { const C = Object.assign({}, ctx.look.cnt, { mat: "subway" }); if (ctx.K) { flank(B, F, ctx, "butcher", C, 3.2); backLine(B, F, ctx, ["hams", "sink", "fridge"], C); menuBoard(B, F, ctx, "butcher", { chalk: true, y: 2.7, h: 0.5 }); } sideShelves(B, F, ctx, "grocery", C, 1); walls(B, F, ctx, arts("cuts", "clock", "framed")); },
    fishmonger: function (B, F, ctx) {
      const C = Object.assign({}, ctx.look.cnt, { mat: "subway" }); if (ctx.K) { flank(B, F, ctx, "fishmonger", C, 3.6); backLine(B, F, ctx, ["sink", "prep", "fridge"], C); menuBoard(B, F, ctx, "fishmonger", { chalk: true, y: 2.7, h: 0.5 }); }
      islands(B, F, ctx, function (P) { CASES.fishmonger(B, F, P, 2.6, C); }, 2.6, 0.8, 2); crates(B, F, ctx, "fish"); walls(B, F, ctx, arts("fish", "lifebuoy", "net", "chart", "clock", "buoys"));
    },
    // ---- places to buy: the shelves on the floor are city/storegoods.js; these are the trade's own walls and counters
    corner: shopRoom({ back: ["tobacco", "spirits"], extra: function (B, F, ctx, C) { iceChest(B, F, ctx); paperRack(B, F, ctx); }, art: ["beer", "night", "gig"] }),
    grocer: shopRoom({ back: ["grocery", "tobacco"], case: "deli", extra: function (B, F, ctx) { crates(B, F, ctx, "fruit"); }, art: ["framed", "coast", "clock"] }),
    produce: shopRoom({ back: ["grocery"], extra: function (B, F, ctx) { crates(B, F, ctx, "fruit", 4); }, art: ["framed", "coast"] }),
    liquor: shopRoom({ back: ["spirits", "tobacco"], side: "spirits", sideN: 3, extra: function (B, F, ctx) { iceChest(B, F, ctx); caseStacks(B, F, ctx); }, art: ["beer", "gig", "neon"] }),
    news: shopRoom({ back: ["tobacco", "grocery"], extra: function (B, F, ctx) { paperRack(B, F, ctx, 3); }, art: ["night", "coast", "map", "clock"] }),
    dutyfree: shopRoom({ back: ["spirits", "spirits"], side: "spirits", sideN: 2, art: ["coast", "night", "ship"] }),
    general: shopRoom({ back: ["grocery", "tools"], side: "ropes", sideN: 1, extra: function (B, F, ctx) { barrels(B, F, ctx); paperRack(B, F, ctx); }, art: ["framed", "clock", "flag", "antlers"] }),
    // boards on a cantilever rack, sheets on edge, the big saws over them: a timber yard's shop, and the machinery dealer's
    lumber: shopRoom({ back: ["tools", "ropes"], extra: function (B, F, ctx) { barrels(B, F, ctx); islands(B, F, ctx, boardRack, 2.6, 1.0, 2); wallPiece(B, F, ctx, 1.9, 0.3, sawWall, { from: 2.0, low: 0.9, high: 2.2 }); }, art: ["antlers", "clock", "map", "flag"] }),
    feed: shopRoom({ back: ["tools", "ropes"], extra: function (B, F, ctx) { sacks(B, F, ctx); barrels(B, F, ctx); }, art: ["antlers", "flag", "wagon", "clock"] }),
    chandlery: shopRoom({ back: ["ropes", "tools"], side: "ropes", sideN: 2, extra: function (B, F, ctx) { barrels(B, F, ctx); }, art: ["chart", "lifebuoy", "wheel", "net", "buoys", "oars"] }),
    parts: shopRoom({ back: ["tools", "grocery"], side: "tools", sideN: 1, art: ["night", "clock", "map"] }),
    hardware: shopRoom({ back: ["tools", "grocery"], art: ["clock", "flag", "framed"] }),
    books: function (B, F, ctx) {
      const C = Object.assign({}, ctx.look.cnt, { mat: "wood" }), seats = []; if (ctx.K) backLine(B, F, ctx, ["books", "books"], C);
      sideShelves(B, F, ctx, "books", C, 9); islands(B, F, ctx, function (P) { bookTable(P, B); }, 1.7, 0.95, 4);
      for (const s of [1, -1]) { const u = s * (ctx.Ti - 1.3), v = ctx.wt + 1.5, R = F.rect(u - 0.8, v - 0.8, u + 0.8, v + 0.8); if (!ctx.free(R)) continue; ctx.take(R); B.box(F.x(u, v), B.fy + 0.006, F.z(u, v), 1.7, 0.012, 1.7, 0x7a3a34, { mat: "rug", faces: 4 }); B.furn("armchair", F.x(u, v), F.z(u, v), F.yaw(-s * 0.7, 0.7), { tone: { cloth: ctx.S.cloth } }); break; }
      walls(B, F, ctx, arts("framed", "map", "clock")); void seats;
    },
    camera: shopRoom({ back: ["photo", "photo"], art: ["coast", "night", "ship", "gig", "framed"] }),
    phones: shopRoom({ back: ["grocery"], art: ["night", "map"] }),
  });
  function shopRoom(o) { return function (B, F, ctx) {
    const L = ctx.look, C = Object.assign({}, L.cnt, { mat: MATS[L.cnt.style], wood: L.cnt.topMat === "wood" ? (L.cnt.style === "panel" ? L.cnt.body : 0x8a6440) : null });
    if (ctx.K) { if (o.case) flank(B, F, ctx, o.case, C, 2.2); backLine(B, F, ctx, o.back, C); }
    if (o.extra) o.extra(B, F, ctx, C); if (o.side) sideShelves(B, F, ctx, o.side, C, o.sideN || 2); walls(B, F, ctx, arts.apply(null, o.art), { pitch: 2.2 });
  }; }
  // the trade's shelving along the side walls, where no window, room or city/storegoods.js bay is
  function sideShelves(B, F, ctx, kind, C, most) {
    const U = BACK[kind], w = Math.min(2.0, U.w); let n = 0;
    for (const s of [-1, 1]) for (let v = ctx.wt + 1.4; v + w < ctx.Bi - 1.0 && n < most; v += 0.4) { const u0 = s * ctx.Ti, R = F.rect(Math.min(u0, u0 - s * (U.d + 0.9)), v, Math.max(u0, u0 - s * (U.d + 0.9)), v + w); if (!ctx.free(R) || (ctx.winSide && ctx.winSide(s, v, v + w, B.fy + 0.6, B.fy + 2.1))) continue;
      ctx.take(F.rect(Math.min(u0, u0 - s * (U.d + 0.5)), v, Math.max(u0, u0 - s * (U.d + 0.5)), v + w)); ctx.shelves.push([s, v, v + w]); U.draw(B, F, Piece(B, F, u0 - s * 0.018, v + w / 2, -s, 0), w - 0.02, C, n * 23 + (s > 0 ? 100 : 0)); n++; v += w - 0.4 + 0.02; }
    return n;
  }
  // free-standing things on the floor either side of the walk in
  function islands(B, F, ctx, draw, w, d, most) {
    const K = ctx.K, v0 = ctx.wt + 2.6, v1 = K ? K.cIn - K.hIn - 1.7 : ctx.Bi - 2; let n = 0;
    for (let v = v0 + d / 2; v + d / 2 <= v1 && n < most; v += d + 1.5) for (const s of [-1, 1]) for (let u = s * (1.5 + w / 2); Math.abs(u) + w / 2 < ctx.Ti - 1.0 && n < most; u += s * (w + 1.2)) { const R = F.rect(u - w / 2 - 0.3, v - d / 2 - 0.4, u + w / 2 + 0.3, v + d / 2 + 0.4); if (!ctx.free(R)) continue; ctx.take(R); draw(Piece(B, F, u, v + d / 2, 0, -1), n); n++; }
    return n;
  }
  function bookTable(P, B) { P.box(0, 0.66, 0.475, 1.66, 0.05, 0.92, OAK, { mat: "wood" }); P.box(0, 0.16, 0.475, 1.4, 0.03, 0.7, OAK, { mat: "wood" }); for (const a of [-1, 1]) for (const c of [-1, 1]) P.box(a * 0.76, 0, 0.475 + c * 0.39, 0.07, 0.66, 0.07, OAK, { mat: "wood" }); P.solid(-0.83, 0.83, 0.02, 0.94, 0.75);
    const C = [0x9a2f26, 0x24506a, 0xd8a83a, 0x3a6a4a, 0xf0e8d4, 0x5a2a50, 0xc86a3a, 0x1f2226]; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const x = -0.67 + i * 0.27, z = 0.2 + j * 0.275, n = 2 + Math.floor(B.h(i * 2 + P.u(0, 0), j + P.v(0, 0), 0x5b0) * 5), c = C[(i * 3 + j * 5) % 8]; for (let k = 0; k < n; k++) { P.box(x + (k % 2) * 0.004, 0.71 + k * 0.032, z, 0.155, 0.03, 0.225, 0xf2ecdc, { faces: 1 | 2 | 16 | 32 }); P.box(x + (k % 2) * 0.004, 0.71 + k * 0.032 + 0.027, z, 0.16, 0.004, 0.23, c); } P.box(x, 0.7115 + n * 0.032, z + 0.03, 0.11, 0.001, 0.05, 0xf4ecd4); } }
  function breadBasket(P, B) { P.cyl(0, 1.24, 0.12, 0.17, 0.13, 0xb08a50, { seg: 12, taper: 0.8 }); for (let i = 0; i < 6; i++) P.bar(-0.07 + i * 0.028, 1.28, 0.06 + (i % 3) * 0.05, -0.12 + i * 0.05, 1.72 - (i % 2) * 0.05, 0.1 + (i % 2) * 0.06, 0.055, i % 2 ? 0xb8783a : 0xc98a48); void B; }
  function wallRun(B, F, ctx, w, d, fn, most, o) {                        // against the front glass or a side wall by the door
    let n = 0; o = o || {}; for (const s of [1, -1]) for (let u = s * 1.7; Math.abs(u) + w < ctx.Ti - 0.75 && n < most; u += s * (w + 0.12)) { const c = u + s * w / 2, R = F.rect(c - w / 2, ctx.wt, c + w / 2, ctx.wt + d + 0.8); if (!ctx.free(R)) continue; ctx.take(F.rect(c - w / 2, ctx.wt, c + w / 2, ctx.wt + d + 0.4)); fn(Piece(B, F, c, ctx.wt + 0.02, 0, 1), n); n++; } return n;
  }
  const FRUIT = [[0xb8262a, 0.04], [0xe88a2a, 0.042], [0x7a9a3a, 0.04], [0xe8c838, 0.036], [0x5a2a50, 0.032], [0x3a6a34, 0.055], [0xc87a40, 0.045], [0xd85a3a, 0.038]];
  function crates(B, F, ctx, kind, most) {
    islands(B, F, ctx, function (P, n) { P.box(0, 0, 0.45, 1.9, 0.42, 0.7, 0xb08a5a, { mat: "plank" }); for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { const x = -0.72 + i * 0.48, y = 0.42 + (r ? 0 : 0.16), z = r ? 0.66 : 0.24; if (!r) P.box(x, 0.42, z, 0.46, 0.16, 0.4, 0xa07a4a); P.box(x, y, z, 0.44, 0.03, 0.4, 0xc8a878); for (const e of [-1, 1]) { P.box(x + e * 0.215, y + 0.03, z, 0.014, 0.1, 0.4, 0xc8a878); P.box(x, y + 0.03, z + e * 0.193, 0.44, 0.1, 0.014, 0xc8a878); }
      const f = kind === "fish" ? [0x8a9aa2, 0.05] : FRUIT[(n * 4 + r * 4 + i) % 8], st = f[1] * 2; if (kind === "fish") { P.box(x, y + 0.08, z, 0.42, 0.05, 0.37, 0xf0f8fb); for (let q = 0; q < 4; q++) fish(P, x + (q % 2 ? 0.015 : -0.015), y + 0.125, z - 0.13 + q * 0.09, 0.33, q % 2 ? 0x7a8c96 : 0x9aa8ae); } else { P.box(x, y + 0.03, z, 0.42, 0.06, 0.37, f[0]); for (let a = -0.17; a < 0.18; a += st) for (let c = -0.145; c < 0.15; c += st) P.box(x + a + 0.008 * ((a * 91 | 0) % 2), y + 0.085, z + c, st * 1.05, st * (0.95 + 0.2 * B.h(a * 77 + x, c * 53 + z, 0x5b1)), st * 1.05, f[0], { shape: "oct" }); }
      P.box(x, y + 0.045, z + 0.202, 0.13, 0.09, 0.004, 0x1f2420); P.box(x, y + 0.08, z + 0.2045, 0.07, 0.03, 0.002, 0xf4f0e0); } P.solid(-0.95, 0.95, 0.04, 0.88, 0.7); }, 1.9, 0.9, most || 2);
  }
  function iceChest(B, F, ctx) { wallRun(B, F, ctx, 1.3, 0.7, function (P) { P.box(0, 0, 0.36, 1.26, 0.1, 0.6, BLK); P.box(0, 0.1, 0.36, 1.3, 0.74, 0.68, 0xe8ecec); P.box(0, 0.84, 0.36, 1.32, 0.04, 0.7, 0x9aa0a4); for (const e of [-1, 1]) { P.box(e * 0.31, 0.872, 0.36, 0.6, 0.012, 0.62, 0xdfeaec, { glass: true }); P.box(e * 0.02, 0.885, 0.36, 0.02, 0.016, 0.6, STD); } P.box(0, 0.8, 0.36, 1.2, 0.04, 0.6, 0xeaf4f8); for (let i = 0; i < 12; i++) P.box(-0.5 + (i % 6) * 0.2, 0.83, 0.2 + Math.floor(i / 6) * 0.28, 0.13, 0.03, 0.2, PACKS[i % 10]); if (page()) P.sheet(0, 0.5, 0.7015, 0.95, 0.36, "shoppage", UVR.cold); P.solid(-0.65, 0.65, 0.02, 0.7, 0.88); }, 1); }
  function paperRack(B, F, ctx, most) { wallRun(B, F, ctx, 1.0, 0.4, function (P, n) { for (const e of [-1, 1]) P.box(e * 0.48, 0, 0.2, 0.03, 1.35, 0.36, 0x2a2826); const ID = page() ? "shoppage" : null, N = ["poster1", "poster2", "poster3", "poster4", "poster5"]; for (let r = 0; r < 5; r++) { const y = 0.1 + r * 0.25, z = 0.36 - r * 0.055; P.box(0, y, z - 0.06, 0.94, 0.012, 0.14, 0x3a3632); P.box(0, y, z + 0.012, 0.94, 0.05, 0.008, STD); for (let i = 0; i < 4; i++) { const x = -0.345 + i * 0.23; P.box(x, y + 0.012, z - 0.03, 0.205, 0.26, 0.03, 0xe8e4d8); if (ID) P.sheet(x, y + 0.142, z - 0.0145, 0.2, 0.255, ID, UVR[N[(i + r * 2 + n) % 5]]); } } P.solid(-0.5, 0.5, 0, 0.4, 1.3); }, most || 1); }
  function caseStacks(B, F, ctx) { islands(B, F, ctx, function (P, n) { for (let i = 0; i < 3; i++) for (let r = 0; r < 4 - i % 2 - (n % 2 && i === 2 ? 1 : 0); r++) { const x = -0.44 + i * 0.44, c = [0xc8a878, 0xb8322a, 0x2f5a34][i]; P.box(x, r * 0.26, 0.36, 0.42, 0.255, 0.6, c); P.box(x, r * 0.26 + 0.07, 0.662, 0.3, 0.12, 0.004, 0xf2ecd8); P.box(x, r * 0.26 + 0.2, 0.662, 0.12, 0.03, 0.005, 0x3a2a1c); } P.solid(-0.66, 0.66, 0.06, 0.66, 1.0); }, 1.4, 0.72, 2); }
  function barrels(B, F, ctx) { wallRun(B, F, ctx, 0.66, 0.66, function (P, n) { P.cyl(0, 0, 0.34, 0.27, 0.2, 0x8a5e34, { seg: 14, taper: 0.86, mat: "wood" }); P.cyl(0, 0.2, 0.34, 0.29, 0.28, 0x8a5e34, { seg: 14, taper: 0.94, mat: "wood" }); P.cyl(0, 0.48, 0.34, 0.25, 0.22, 0x8a5e34, { seg: 14, taper: 1.15, mat: "wood" }); for (const y of [0.08, 0.24, 0.46, 0.62]) P.cyl(0, y, 0.34, y > 0.15 && y < 0.6 ? 0.296 : 0.268, 0.035, 0x3a3c3e, { seg: 14, faces: 3 }); P.cyl(0, 0.66, 0.34, 0.235, 0.03, [0xc87a40, 0x4a3420, 0xd8c49a][n % 3], { seg: 14 }); if (n % 2) for (let i = 0; i < 6; i++) P.bar(Math.cos(i) * 0.1, 0.4, 0.34 + Math.sin(i) * 0.1, Math.cos(i) * 0.2, 1.25, 0.34 + Math.sin(i) * 0.12, 0.028, 0xc09058); P.solid(-0.28, 0.28, 0.06, 0.62, 0.75); }, 3); }
  function boardRack(P) {
    const ST = 0x3f5a3a, W = [0xd8b07a, 0xc89a62, 0xe0c090, 0xb8854e];
    for (const e of [-0.85, 0.85]) { P.box(e, 0, 0.5, 0.08, 0.08, 0.96, ST); P.box(e, 0.08, 0.5, 0.08, 1.4, 0.08, ST); for (let r = 0; r < 3; r++) for (const s of [-1, 1]) P.box(e, 0.28 + r * 0.45, 0.5 + s * 0.24, 0.06, 0.05, 0.42, ST); }
    for (let r = 0; r < 3; r++) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const n = [4, 3, 5][(r + k) % 3], w = 0.38 / n; for (let i = 0; i < n; i++) P.box(((r * 7 + i * 3 + k) % 5 - 2) * 0.02, 0.33 + r * 0.45 + k * 0.05, 0.5 + s * (0.07 + (i + 0.5) * w), 2.4, 0.045, w - 0.006, W[(r + i + k) % 4], { mat: "wood" }); }
    P.solid(-1.2, 1.2, 0.02, 0.98, 1.48);
  }
  const sawWall = function (P) {
    P.box(0, 1.0, 0.012, 1.8, 1.15, 0.02, 0x9a7446, { mat: "plank" }); for (const [x, y, r] of [[-0.55, 1.6, 0.27], [0.08, 1.72, 0.2], [0.55, 1.6, 0.24]]) { P.rod(x, y, 0.036, 0.005, r, "z", 0xb4bac0, 26); P.rod(x, y, 0.041, 0.008, r * 0.36, "z", 0xb8322a, 18); P.rod(x, y, 0.046, 0.006, 0.02, "z", 0x2a2d31, 10); }
    P.bar(-0.8, 1.16, 0.04, 0.7, 1.1, 0.04, 0.006, 0xa8aeb4, { w: 0.13 }); for (const e of [-0.86, 0.76]) P.cyl(e, 1.05, 0.05, 0.018, 0.2, 0x7a4e2c, { seg: 8 });
  };
  function sacks(B, F, ctx) { islands(B, F, ctx, function (P) { P.box(0, 0, 0.55, 1.2, 0.12, 1.0, 0xb08a5a, { mat: "plank" }); for (let r = 0; r < 5; r++) for (const i of [-1, 1]) for (const k of [-1, 1]) { if (r === 4 && i > 0) continue; P.box(i * 0.29 + (r % 2) * 0.02, 0.12 + r * 0.13, 0.55 + k * 0.24, 0.55, 0.125, 0.46, [0xd8c49a, 0xe8e0cc, 0xc8b080][(r + (i > 0 ? 1 : 0)) % 3]); } P.box(-0.29, 0.31, 1.03, 0.3, 0.08, 0.004, 0x2f5a34); P.box(0.29, 0.44, 1.03, 0.3, 0.08, 0.004, 0xa03024); P.solid(-0.6, 0.6, 0.05, 1.05, 0.7); }, 1.2, 1.1, 3); }

  /* ----------------------------------------------------------------- THE BARS */
  // the back bar: cold cabinets below, a mirror between turned posts above, the bottles on their boards in front of it
  function backBarOf(B, F, ctx, o) {
    const K = ctx.K, H = Math.min(2.55, B.ceil - B.fy - 0.12), W = { mat: "wood" }, w0 = o.wood; if (!K || ctx.Bi - 0.56 - (K.cIn + K.hIn) < 0.85) return;
    let L = Math.min(2 * K.hLat + 0.4, 2 * ctx.Ti - 0.4); while (L > 1.6 && !ctx.freeStaff(F.rect(K.cLat - L / 2, ctx.Bi - 0.56, K.cLat + L / 2, ctx.Bi))) L -= 0.4; if (L <= 1.6) return;
    ctx.take(F.rect(K.cLat - L / 2, ctx.Bi - 0.56, K.cLat + L / 2, ctx.Bi)); const P = Piece(B, F, K.cLat, ctx.Bi - 0.02, 0, -1), y = 0.92;
    P.box(0, 0, 0.24, L, 0.1, 0.46, 0x141210); P.box(0, 0.1, 0.26, L, y - 0.14, 0.5, w0, W); P.box(0, y - 0.04, 0.27, L + 0.05, 0.045, 0.56, o.top || EBON, o.topMat ? { mat: o.topMat } : W); P.solid(-L / 2, L / 2, 0, 0.54, y);
    const n = Math.max(2, Math.round(L / 0.62)), dw = L / n;
    for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * dw, cold = o.cold !== false && (i + (n >> 1)) % 3 !== 0;
      if (cold) { P.box(x, 0.14, 0.512, dw - 0.05, y - 0.24, 0.01, 0x8d9398); P.box(x, 0.18, 0.517, dw - 0.13, y - 0.32, 0.004, 0xcfe2ea, { glow: true }); for (let r = 0; r < 2; r++) for (let j = 0; j < 4; j++) { const c = GLASSES[(i * 3 + j + r) % 9]; P.cyl(x - dw * 0.27 + j * dw * 0.18, 0.2 + r * 0.29, 0.54, 0.026, 0.14, c[0], { seg: 7, faces: 7 }); P.cyl(x - dw * 0.27 + j * dw * 0.18, 0.34 + r * 0.29, 0.54, 0.011, 0.07, c[0], { seg: 5 }); } P.box(x, 0.18, 0.575, dw - 0.13, y - 0.32, 0.006, 0xdfeaec, { glass: true }); P.box(x + dw * 0.4, 0.4, 0.53, 0.016, 0.26, 0.024, CHROME); }
      else { P.box(x, 0.14, 0.514, dw - 0.03, y - 0.2, 0.016, w0, W); P.box(x, 0.2, 0.524, dw - 0.17, y - 0.34, 0.012, w0, W); P.box(x + dw * 0.36, 0.52, 0.535, 0.022, 0.022, 0.02, BRASS); } }
    const bays = L > 3.4 ? 3 : L > 2.2 ? 2 : 1, bw = L / bays, yt = H - 0.2;
    P.box(0, y, 0.014, L, yt - y, 0.02, o.back == null ? w0 : o.back, o.back == null ? W : null);
    for (let b = 0; b < bays; b++) { const x = -L / 2 + (b + 0.5) * bw, mw = bw - 0.2;
      if (o.lit) { P.box(x, y + 0.06, 0.027, mw, yt - y - 0.12, 0.004, o.lit, { glow: true }); }
      else if (o.mirror !== false) { P.box(x, y + 0.06, 0.03, mw, yt - y - 0.14, 0.012, 0x93a4aa); if (o.arch) { P.box(x, yt - 0.2, 0.05, mw, 0.12, 0.03, w0, W); P.box(x, yt - 0.23, 0.05, mw * 0.72, 0.06, 0.03, w0, W); P.cyl(x, yt - 0.17, 0.07, 0.05, 0.04, BRASS, { seg: 10 }); } }
      for (let r = 0; r < 3; r++) { const yy = y + 0.3 + r * 0.36; if (yy + 0.3 > yt) break; P.box(x, yy, 0.15, mw, 0.022, 0.2, o.lit ? 0xcfe4ec : w0, o.lit ? { glass: true } : W); const Q = shift(P, x); bottles(Q, B, mw, yy + 0.022, 0.19, 0.33, r * 7 + b * 3 + 200); if (r < 2) bottles(Q, B, mw, yy + 0.022, 0.1, 0.33, r * 7 + b * 3 + 240); }
      bottles(shift(P, x), B, mw - 0.25, y, 0.12, 0.29, b * 3 + 260);
    }
    for (let b = 0; b <= bays; b++) { const x = -L / 2 + b * bw + (b === 0 ? 0.05 : b === bays ? -0.05 : 0); if (o.arch) { P.box(x, y, 0.16, 0.12, 0.1, 0.24, w0, W); P.cyl(x, y + 0.1, 0.2, 0.04, yt - y - 0.2, w0, { seg: 10, mat: "wood" }); P.cyl(x, y + 0.14, 0.2, 0.05, 0.03, BRASS, { seg: 10 }); P.cyl(x, yt - 0.16, 0.2, 0.05, 0.03, BRASS, { seg: 10 }); P.box(x, yt - 0.1, 0.16, 0.12, 0.1, 0.24, w0, W); } else P.box(x, y, 0.14, 0.05, yt - y, 0.24, w0, W); }
    P.box(0, yt, 0.17, L + 0.04, 0.12, 0.32, w0, W); P.box(0, yt + 0.12, 0.19, L + 0.14, 0.05, 0.4, w0, W); if (o.arch) for (let b = 0; b < bays; b++) P.box(-L / 2 + (b + 0.5) * bw, yt + 0.02, 0.335, bw * 0.5, 0.08, 0.01, BRASS);
    P.box(0, yt - 0.012, 0.28, L - 0.2, 0.012, 0.03, 0xffd9a0, { glow: true }); caseLamp(B, F, P, 0, yt - 0.2, 0.5, 0xffc88a);
    for (let i = 0; i < 14; i++) P.cyl(L * 0.18 + (i % 7) * 0.075, y + 0.005 + Math.floor(i / 7) * 0.105, 0.44, 0.032, 0.1, 0xdcecf2, { glass: true, seg: 8, taper: 0.8 });
  }
  function taps(B, F, ctx, metal) {
    const K = ctx.K; if (K.hLat < 1.0) return; const P = onCounter(B, F, ctx, 0), top = ctx.top - B.fy, x0 = -Math.min(0.75, K.hLat - 0.45) , HC = [0x1a1a1a, 0xb8862a, 0x1f4a78, 0x8a2320, 0x2a5a34];
    P.box(x0, top, 0.02, 0.62, 0.02, 0.18, 0x3a3c40); for (let i = 0; i < 9; i++) P.box(x0 - 0.28 + i * 0.07, top + 0.02, 0.02, 0.014, 0.004, 0.15, CHROME); for (const e of [-0.2, 0.2]) { P.cyl(x0 + e, top, -0.12, 0.05, 0.02, metal, { seg: 10 }); P.cyl(x0 + e, top + 0.02, -0.12, 0.032, 0.36, metal, { seg: 10 }); }
    P.rod(x0, top + 0.4, -0.12, 0.62, 0.045, "x", metal, 12); for (const e of [-0.32, 0.32]) P.rod(x0 + e, top + 0.4, -0.12, 0.03, 0.052, "x", BRASS, 12);
    for (let i = 0; i < 5; i++) { const x = x0 - 0.24 + i * 0.12; P.rod(x, top + 0.4, -0.05, 0.09, 0.012, "z", CHROME, 8); P.cyl(x, top + 0.3, -0.01, 0.009, 0.1, CHROME, { seg: 6 }); P.cyl(x, top + 0.45, -0.12, 0.013, 0.05, CHROME, { seg: 6 }); P.box(x, top + 0.5, -0.12, 0.045, 0.17, 0.02, HC[i]); P.box(x, top + 0.56, -0.109, 0.034, 0.07, 0.003, 0xf0e6cc); }
    P.box(-x0 * 0.4, top, 0.12, 0.42, 0.012, 0.2, 0x1c1c1c); for (let i = 0; i < 3; i++) { P.cyl(-x0 * 0.4 - 0.12 + i * 0.12, top + 0.012, 0.12, 0.036, 0.13, i === 1 ? 0xd89a2a : 0xe8f0f0, { seg: 10, taper: 0.8, glass: i !== 1 }); if (i === 1) P.cyl(-x0 * 0.4, top + 0.142, 0.12, 0.036, 0.018, 0xf6f0de, { seg: 10 }); }
  }
  // stools to the bar, the rail for your feet, the till's end left open
  function barStools(B, F, ctx, seats, rail) {
    const K = ctx.K, S = ctx.S, vR = K.cIn - K.hIn - 0.14, P = Piece(B, F, K.cLat, vR, 0, -1); P.rod(0, 0.2, 0, 2 * K.hLat - 0.1, 0.022, "x", rail, 8);
    for (let u = K.cLat - K.hLat + 0.35; u <= K.cLat + K.hLat - 0.3; u += 0.68) { if (Math.abs(u - (K.cLat - 0.7)) < 0.7) continue; F.box(B, u, vR + 0.05, B.fy, 0.03, 0.2, 0.03, rail); const q = TR.furnSeats(B, B.furn("stool", F.x(u, K.cIn - K.hIn - 0.42), F.z(u, K.cIn - K.hIn - 0.42), F.yaw(0, 1), { tone: { cloth: S.cloth } })); if (q.length) seats.push(q); }
  }
  const pints = function (P, B, x, z, y, k) { for (const e of [-1, 1]) { const f = B.h(x + e, z + k, 0x5c0); P.cyl(x + e * 0.13, y, z + 0.1 * e, 0.034, 0.13 * (0.35 + 0.6 * f), 0xc8862a, { seg: 9, taper: 0.85 }); P.cyl(x + e * 0.13, y, z + 0.1 * e, 0.038, 0.145, 0xe8f0f0, { seg: 9, taper: 0.85, glass: true }); P.cyl(x + e * 0.13, y - 0.002, z + 0.1 * e, 0.05, 0.004, 0xd8c49a, { seg: 9 }); } P.cyl(x, y, z - 0.02, 0.05, 0.035, 0x2a2622, { seg: 10, taper: 0.8 }); };
  // a high table for people who stand; the dock bar's is a barrel
  function highTop(B, F, ctx, u, v, seats, barrel) {
    const S = ctx.S, P = Piece(B, F, u, v, 0, 1), R = F.rect(u - 0.85, v - 0.85, u + 0.85, v + 0.85); if (!ctx.free(R)) return false; ctx.take(R);
    if (barrel) { cask(P, 0, 0, 0); P.cyl(0, 0.94, 0, 0.36, 0.035, S.top, { seg: 18, mat: "wood" }); } else { P.cyl(0, 0, 0, 0.26, 0.03, S.metal, { seg: 16, taper: 1.1 }); P.cyl(0, 0.03, 0, 0.035, 0.99, 0x2a2826, { seg: 8 }); P.cyl(0, 0.3, 0, 0.2, 0.018, S.metal, { seg: 14 }); P.cyl(0, 1.02, 0, 0.33, 0.03, S.top, { seg: 20, mat: "wood" }); }
    P.solid(-0.28, 0.28, -0.28, 0.28, 1.0); pints(P, B, 0, 0, barrel ? 0.976 : 1.052, u); for (const e of [-1, 1]) { const q = TR.furnSeats(B, B.furn("stool", F.x(u + e * 0.6, v), F.z(u + e * 0.6, v), F.yaw(-e, 0), { tone: { cloth: S.cloth } })); if (q.length) seats.push(q); } return true;
  }
  function cask(P, x, y, z) { const w = 0x8a5e34, m = { seg: 16, mat: "wood" }; P.cyl(x, y, z, 0.3, 0.3, w, Object.assign({ taper: 0.86 }, m)); P.cyl(x, y + 0.3, z, 0.31, 0.32, w, m); P.cyl(x, y + 0.62, z, 0.265, 0.3, w, Object.assign({ taper: 1.16 }, m)); for (const q of [[0.05, 0.268], [0.27, 0.302], [0.62, 0.313], [0.86, 0.272]]) P.cyl(x, y + q[0], z, q[1], 0.045, 0x3a3c3e, { seg: 16, faces: 3 }); }
  function upright(P) {                                                    // the piano against the wall
    const W = { mat: "wood" }, c = 0x4a2a18; P.box(0, 0, 0.3, 1.45, 0.06, 0.55, c, W); P.box(0, 0.06, 0.16, 1.45, 1.1, 0.3, c, W); P.box(0, 1.16, 0.18, 1.52, 0.035, 0.38, c, W); P.box(0, 0.6, 0.46, 1.45, 0.1, 0.32, c, W); for (const e of [-1, 1]) { P.box(e * 0.68, 0.06, 0.55, 0.08, 0.54, 0.08, c, W); P.box(e * 0.7, 0.7, 0.45, 0.05, 0.13, 0.28, c, W); P.bar(e * 0.4, 1.0, 0.33, e * 0.4, 1.0, 0.42, 0.02, BRASS); P.cyl(e * 0.4, 1.0, 0.42, 0.02, 0.1, 0xf4ead0, { seg: 7 }); }
    P.box(0, 0.7, 0.5, 1.34, 0.022, 0.15, 0xf4f0e4); for (let i = 0; i < 36; i++) if ([1, 1, 0, 1, 1, 1, 0][i % 7]) P.box(-0.655 + i * 0.0372, 0.722, 0.465, 0.02, 0.012, 0.085, 0x141210); for (let i = 1; i < 36; i++) P.box(-0.67 + i * 0.0372, 0.7221, 0.5, 0.002, 0.001, 0.15, 0x6a655a); P.box(0, 0.86, 0.325, 0.6, 0.24, 0.02, c, W); P.box(-0.05, 0.88, 0.34, 0.3, 0.2, 0.006, 0xf4efe0); P.box(0, 0.12, 0.6, 0.2, 0.02, 0.1, BRASS);
    P.box(0, 0.44, 0.98, 0.7, 0.06, 0.32, 0x6a2a22); for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(a * 0.3, 0, 0.98 + b * 0.12, 0.05, 0.44, 0.05, c, W); P.solid(-0.73, 0.73, 0, 0.62, 1.15);
  }
  function hearth(B, F, P) {                                               // field stone to the ceiling, a fire in it
    const H = B.ceil - B.fy, S = { mat: "brick" }, c = 0xa8a298; P.box(0, 0, 0.55, 2.3, 0.2, 1.1, 0x8a8378, S); for (const e of [-1, 1]) P.box(e * 0.8, 0.2, 0.3, 0.6, 1.0, 0.6, c, S); P.box(0, 1.0, 0.3, 1.0, 0.2, 0.6, 0x8a8378, S); P.box(0, 1.2, 0.27, 2.2, H - 1.2, 0.54, c, S); P.box(0, 1.24, 0.42, 2.5, 0.12, 0.62, 0x6a4426, { mat: "wood" }); P.box(0, 0.2, 0.06, 1.0, 0.8, 0.06, 0x1a1613);
    for (const e of [-1, 1]) P.bar(e * 0.3, 0.22, 0.2, e * 0.3, 0.3, 0.55, 0.03, IRON); for (let i = 0; i < 3; i++) P.rod(0, 0.34 + (i === 2 ? 0.11 : 0), 0.26 + (i % 2) * 0.16 + (i === 2 ? 0.08 : 0), 0.66, 0.06, "x", i === 1 ? 0x4a3020 : 0x3a261a, 9); P.box(0, 0.21, 0.34, 0.7, 0.03, 0.32, 0xff7a2a, { glow: true });
    for (let i = 0; i < 7; i++) { const x = -0.27 + i * 0.09, h = 0.2 + 0.18 * ((i * 5) % 4) / 3; P.box(x, 0.4, 0.33 + (i % 2) * 0.05, 0.07, h * 0.55, 0.05, 0xffa030, { glow: true, shape: "oct" }); P.box(x, 0.4 + h * 0.5, 0.34 + (i % 2) * 0.05, 0.036, h * 0.5, 0.03, 0xffd060, { glow: true, shape: "oct" }); }
    P.solid(-1.15, 1.15, 0, 0.62, H); P.solid(-1.15, 1.15, 0, 1.1, 0.2); B.lamp(F.x(P.u(0, 0.9), P.v(0, 0.9)), F.z(P.u(0, 0.9), P.v(0, 0.9)), B.fy + 0.6, { r: 4.2, i: 0.9, color: 0xff9a4a }); return P;
  }
  function logs(P) { for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - r; i++) P.rod(-0.28 + i * 0.14 + r * 0.07, 0.07 + r * 0.12, 0.2, 0.4, 0.066, "z", (i + r) % 2 ? 0x8a6440 : 0x6a4a2e, 8); P.solid(-0.36, 0.36, 0, 0.42, 0.5); }
  // the first clear run of side wall for one big piece: w along the wall, d off it
  function wallPiece(B, F, ctx, w, d, fn, o) {
    o = o || {}; const s0 = B.h(w * 7, 4, 0x5c2) < 0.5 ? 1 : -1; for (const s of o.sides || [s0, -s0]) for (let v = ctx.wt + (o.from || 1.2) + w / 2; v + w / 2 < ctx.Bi - 0.4; v += 0.3) { const R = F.rect(Math.min(s * ctx.Ti, s * (ctx.Ti - d)), v - w / 2 - 0.1, Math.max(s * ctx.Ti, s * (ctx.Ti - d)), v + w / 2 + 0.1); if (!ctx.free(R) || (ctx.winSide && ctx.winSide(s, v - w / 2, v + w / 2, B.fy + (o.low || 0.9), B.fy + (o.high || 1.9)))) continue; ctx.take(R); ctx.shelves.push([s, v - w / 2, v + w / 2]); fn(Piece(B, F, s * (ctx.Ti - 0.005), v, -s, 0), s, v); return true; } return false;
  }
  function poolTable(B, F, ctx) {
    const K = ctx.K, v0 = ctx.wt + 2.0, v1 = K.cIn - K.hIn - 1.8; if (v1 - v0 < 4.2) return false;
    for (const s of K.cLat > 0 ? [-1, 1] : [1, -1]) for (const up of [3.2, 3.8, 2.7]) { const u = s * Math.min(ctx.Ti - 2.6, up), vp = v0 + 1.6 + (v1 - v0 - 3.2) * 0.35, R = F.rect(u - 2.4, vp - 1.9, u + 2.4, vp + 1.9); if (Math.abs(u) < 2.5 || !ctx.free(R)) continue; ctx.take(R);
      const x = F.x(u, vp), z = F.z(u, vp), yaw = F.yaw(1, 0), P = Piece(B, F, u, vp, 1, 0); B.kit("pooltable", x, B.fy, z, yaw, { cloth: 0x1f6b47, wood: 0x4a2a1a }); P.solid(-1.27, 1.27, -0.7, 0.7, 0.84); CBZ.fitoutWork.poolLight(B, x, z, yaw); return true; }
    return false;
  }
  function barOf(o) { return function (B, F, ctx) {
    const seats = [], K = ctx.K, S = ctx.S; if (!K) return;
    backBarOf(B, F, ctx, o); taps(B, F, ctx, o.metal || CHROME); barStools(B, F, ctx, seats, o.rail || BRASS);
    if (o.big) o.big(B, F, ctx, seats); if (o.pool !== false && poolTable(B, F, ctx)) wallPiece(B, F, ctx, 0.8, 0.3, function (P) { B.kit("cuerack", F.x(P.u(0, 0), P.v(0, 0)), B.fy, F.z(P.u(0, 0), P.v(0, 0)), F.yaw(P.u(0, 1) - P.u(0, 0), P.v(0, 1) - P.v(0, 0))); }, { low: 0.5 });
    const v0 = ctx.wt + 1.6, v1 = K.cIn - K.hIn - 1.6; if (o.bench) for (const s of o.bench === 2 ? [-1, 1] : [B.h(3, 7, 0x5c1) < 0.5 ? 1 : -1]) benchWall(B, F, ctx, s, v0, v1, seats);
    if (o.high) { let n = 0; for (let v = v0 + 1.0; v + 0.9 < v1 && n < o.high; v += 2.3) for (const s of [-1, 1]) if (n < o.high && highTop(B, F, ctx, s * 2.35, v, seats, o.barrel)) n++; }
    if (o.tables !== false) floorTables(B, F, ctx, seats, Object.assign({ max: 8 }, o.tables || {})); walls(B, F, ctx, arts.apply(null, o.art), { pitch: 1.8 }); people(B, seats, 5);
  }; }
  Object.assign(ROOMS, {
    pub: barOf({ wood: 0x4a2c1a, arch: true, bench: 1, high: 2, art: ["beer", "framed", "darts", "neon", "gig", "clock", "framed"], big: function (B, F, ctx) { wallPiece(B, F, ctx, 0.95, 1.0, TR.jukebox, { low: 0.2, high: 1.5 }); } }),
    saloon: barOf({ wood: 0x5a341e, arch: true, cold: false, metal: BRASS, tables: { four: true, px: 2.6, pv: 2.5, max: 8 }, high: 0, art: ["longhorn", "wanted", "wagon", "serape", "wanted", "antlers"], big: function (B, F, ctx) { wallPiece(B, F, ctx, 1.6, 1.4, upright, { low: 0.2, high: 1.3 }); wallPiece(B, F, ctx, 0.7, 0.7, function (P) { cask(P, 0, 0, 0.33); P.solid(-0.3, 0.3, 0.03, 0.63, 0.92); }, { low: 0.2, high: 1 }); } }),
    dockbar: barOf({ wood: 0x6a4a30, back: 0x33464e, mirror: false, rail: 0x8a7a5a, bench: 1, high: 4, barrel: true, art: ["lifebuoy", "net", "oars", "buoys", "chart", "ship", "trophyfish", "wheel"] }),
    lodge: barOf({ wood: 0x8a5c36, rail: 0x4a4038, metal: 0xb87a4a, tables: { four: true, px: 2.6, pv: 2.5, max: 6 }, art: ["skis", "antlers", "snowshoes", "coast", "framed"], big: function (B, F, ctx, seats) {
      wallPiece(B, F, ctx, 2.6, 3.4, function (P, s, v) { hearth(B, F, P); const S = ctx.S; B.box(F.x(P.u(0, 2.35), P.v(0, 2.35)), B.fy + 0.006, F.z(P.u(0, 2.35), P.v(0, 2.35)), Math.abs(F.ax) > 0.5 ? 1.9 : 2.4, 0.012, Math.abs(F.ax) > 0.5 ? 2.4 : 1.9, 0x8a3a30, { mat: "rug", faces: 4 }); for (const e of [-1, 1]) { const u = P.u(e * 0.85, 2.7), w = P.v(e * 0.85, 2.7), q = TR.furnSeats(B, B.furn("armchair", F.x(u, w), F.z(u, w), F.yaw(s, 0), { tone: { cloth: S.cloth, wood: S.wood } })); if (q.length) seats.push(q); } logs(shift(P, 1.55)); void v; }, { low: 0.3, high: 2.4 }); } }),
    cocktail: barOf({ wood: 0x3a2418, lit: 0xffc27a, topMat: "marble", top: 0x3a4648, metal: BRASS, pool: false, bench: 2, high: 2, tables: { max: 6, set: true }, art: ["gilt", "sconce", "night", "sconce", "coast"] }),
    hall: barOf({ wood: 0x8a6a48, mirror: false, back: 0xdccfae, tables: false, art: ["flag", "trophies", "framed", "notice", "framed", "clock"], big: function (B, F, ctx, seats) {        // long tables and forms: suppers, meetings, dances
      const S = ctx.S, K = ctx.K; for (const s of [-1, 1]) for (let u = 2.7; u + 0.9 < ctx.Ti - 0.6; u += 2.7) for (let v = ctx.wt + 2.6; v + 1.0 < K.cIn - K.hIn - 1.7; v += 2.6) { const R = F.rect(s * u - 1.05, v - 1.25, s * u + 1.05, v + 1.25); if (!ctx.free(R)) continue; ctx.take(R); const P = Piece(B, F, s * u, v, 1, 0); P.box(0, 0.71, 0, 2.2, 0.035, 0.76, S.top, { mat: "wood" }); for (const e of [-1, 1]) { P.bar(e * 0.8, 0, -0.28, e * 0.8, 0.7, 0.18, 0.05, 0x6a4a2e); P.bar(e * 0.8, 0, 0.28, e * 0.8, 0.7, -0.18, 0.05, 0x6a4a2e); } P.solid(-1.1, 1.1, -0.38, 0.38, 0.74); P.box(0, 0.745, 0, 2.0, 0.003, 0.3, 0xf0ece0); P.cyl(0.1, 0.748, 0, 0.045, 0.13, 0x7a9a5a, { seg: 9 }); for (let k = 0; k < 6; k++) P.bar(0.1, 0.87, 0, 0.1 + Math.cos(k) * 0.09, 1.0, Math.sin(k) * 0.09, 0.03, [0xe8b030, 0xd8d8e8, 0xc84a5a][k % 3]);
        for (const e of [-1, 1]) { const cu = P.u(0, e * 0.72), cv = P.v(0, e * 0.72), q = TR.furnSeats(B, B.furn("bench", F.x(cu, cv), F.z(cu, cv), F.yaw(-e, 0), { len: 1.9, back: false, tone: { wood: S.wood } })); if (q.length) seats.push(q); } } } }),
  });

  /* ------------------------------------------------------------------- THE GYM */
  function bagStand(P) {                                                         // a heavy bag on its steel stand, the straps and the chain
    const I = 0x2b2e33; for (const e of [-1, 1]) { P.box(e * 0.62, 0, 0.7, 0.07, 0.05, 1.3, I); P.box(e * 0.62, 0.05, 0.14, 0.07, 2.2, 0.07, I); P.cyl(e * 0.62, 0.05, 1.2, 0.2, 0.08, BLK, { seg: 14 }); P.bar(e * 0.62, 1.7, 0.16, e * 0.62, 2.22, 0.62, 0.05, I); }
    P.box(0, 0, 0.14, 1.24, 0.05, 0.07, I); P.box(0, 2.22, 0.14, 1.31, 0.07, 0.07, I); P.box(0, 2.22, 0.5, 0.07, 0.07, 0.8, I); for (const e of [-1, 1]) for (const c of [-1, 1]) P.bar(0, 2.2, 0.8, e * 0.13, 1.93, 0.8 + c * 0.13, 0.012, CHROME);
    P.cyl(0, 0.86, 0.8, 0.175, 1.07, 0x8c2a22, { seg: 18 }); P.cyl(0, 1.72, 0.8, 0.179, 0.09, BLK, { seg: 18 }); P.cyl(0, 0.9, 0.8, 0.179, 0.06, BLK, { seg: 18 }); P.cyl(0, 1.28, 0.8, 0.178, 0.12, 0xe8e2d4, { seg: 18 }); P.solid(-0.66, 0.66, 0.08, 1.0, 2.0);
  }
  function kettles(P) {                                                          // three shelves: bells by weight, medicine balls, slam balls
    const I = 0x2b2e33, K = [0x2a6ab0, 0xd8a02a, 0x3a8a4a, 0xb8322a, 0x1c1d20]; for (const e of [-1, 1]) { P.box(e * 0.92, 0, 0.26, 0.06, 1.3, 0.44, I); } for (let r = 0; r < 3; r++) { P.box(0, 0.2 + r * 0.46, 0.26, 1.8, 0.04, 0.42, 0x4a4e54); P.box(0, 0.24 + r * 0.46, 0.46, 1.8, 0.03, 0.02, I); }
    for (let i = 0; i < 6; i++) { const x = -0.74 + i * 0.295, r = 0.075 + i * 0.01; P.cyl(x, 0.24, 0.26, r * 0.8, r * 1.0, BLK, { seg: 12, taper: 1.25 }); P.cyl(x, 0.24 + r, 0.26, r, r * 0.9, BLK, { seg: 12, taper: 0.55 }); P.cyl(x, 0.24 + r * 0.8, 0.26, r * 1.015, 0.022, K[i % 5], { seg: 12 }); for (const e of [-1, 1]) P.bar(x + e * r * 0.5, 0.24 + r * 1.7, 0.26, x + e * r * 0.62, 0.24 + r * 2.5, 0.26, 0.022, 0x3a3d42); P.box(x, 0.24 + r * 2.5, 0.26, r * 1.4, 0.026, 0.026, 0x3a3d42); }
    for (let k = 0; k < 2; k++) for (let i = 0; i < 5; i++) { const x = -0.7 + i * 0.35, r = 0.11 + (i % 2) * 0.02, y = 0.7 + k * 0.46, c = K[(i + k * 2) % 5]; P.cyl(x, y, 0.25, r * 0.86, r * 0.55, c, { seg: 12, taper: 1.16 }); P.cyl(x, y + r * 0.55, 0.25, r, r * 0.7, c, { seg: 12, taper: 0.96 }); P.cyl(x, y + r * 1.25, 0.25, r * 0.95, r * 0.5, c, { seg: 12, taper: 0.55 }); }
    P.solid(-0.95, 0.95, 0, 0.5, 1.3);
  }
  function lockers(P, w) { const n = Math.round(w / 0.32), c = 0x3f5a78; P.box(0, 0, 0.23, n * 0.32, 0.1, 0.42, BLK); P.box(0, 0.1, 0.235, n * 0.32, 1.76, 0.45, 0x33485f); for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const x = (i - (n - 1) / 2) * 0.32, y = 0.115 + k * 0.875, open = (i * 7 + k * 3) % 11 === 4; if (open) P.box(x - 0.15, y, 0.6, 0.012, 0.85, 0.29, c); else P.box(x, y, 0.466, 0.302, 0.85, 0.014, c); if (open) { P.box(x, y, 0.462, 0.29, 0.85, 0.004, BLK); P.box(x + 0.02, y, 0.47, 0.2, 0.3, 0.02, 0xb8322a); continue; } for (let j = 0; j < 4; j++) P.box(x, y + 0.7 + j * 0.03, 0.474, 0.16, 0.008, 0.003, 0x1c2836); P.box(x + 0.11, y + 0.4, 0.48, 0.02, 0.09, 0.02, CHROME); P.box(x, y + 0.6, 0.4745, 0.07, 0.04, 0.003, 0xe8e4d8); } P.solid(-w / 2, w / 2, 0, 0.47, 1.9); }
  function fountain(P) { P.box(0, 0.62, 0.17, 0.44, 0.36, 0.34, ST); P.box(0, 0.98, 0.19, 0.46, 0.025, 0.38, 0xd8dcde); P.box(0, 1.0, 0.2, 0.34, 0.004, 0.26, 0x8a9094); P.cyl(-0.14, 1.0, 0.1, 0.02, 0.07, CHROME, { seg: 8 }); P.box(0, 0.7, 0.345, 0.3, 0.2, 0.006, 0xb0b4b6); P.box(0, 1.02, 0.02, 0.46, 0.42, 0.02, 0xd8dcde); P.solid(-0.23, 0.23, 0, 0.38, 1.0); }
  function mirrorBay(P, w) { const n = Math.round(w / 1.1); for (let i = 0; i < n; i++) P.box((i - (n - 1) / 2) * (w / n), 0.42, 0.008, w / n - 0.012, 1.82, 0.012, 0xa9b8bc); P.box(0, 0.385, 0.015, w, 0.035, 0.028, CHROME); P.box(0, 2.24, 0.015, w, 0.03, 0.028, CHROME); }
  function bike(P) {                                                             // a spin bike: the flywheel in its fork, the seat, the bars, the panel
    const I = 0x1f2226, R = 0xb8322a; for (const z of [-0.5, 0.52]) P.box(0, 0.02, z, 0.5, 0.05, 0.07, I); P.bar(0, 0.09, -0.5, 0, 0.4, 0.0, 0.07, I); P.bar(0, 0.09, 0.52, 0, 0.42, 0.0, 0.07, I); P.rod(0, 0.42, 0.42, 0.05, 0.25, "x", R, 22); P.rod(0, 0.42, 0.42, 0.056, 0.2, "x", 0x8d9398, 20); P.rod(0, 0.42, 0.42, 0.12, 0.03, "x", CHROME, 10); P.bar(0, 0.4, 0.0, 0, 0.93, -0.22, 0.05, I); P.box(0, 0.94, -0.24, 0.17, 0.055, 0.27, BLK); P.box(0, 0.95, -0.1, 0.07, 0.04, 0.14, BLK);
    for (const e of [-1, 1]) P.bar(e * 0.05, 0.42, 0.42, e * 0.05, 0.98, 0.34, 0.03, I); P.bar(0, 0.94, 0.36, 0, 1.1, 0.32, 0.05, I); P.rod(0, 1.1, 0.34, 0.42, 0.017, "x", BLK, 8); for (const e of [-1, 1]) P.rod(e * 0.2, 1.1, 0.44, 0.22, 0.017, "z", BLK, 8); P.bar(0, 1.12, 0.36, 0, 1.24, 0.4, 0.016, BLK, { w: 0.13 }); P.rod(0, 0.36, 0.05, 0.2, 0.09, "x", CHROME, 14); P.box(0.13, 0.22, 0.05, 0.02, 0.15, 0.03, CHROME); P.box(0.18, 0.2, 0.05, 0.09, 0.025, 0.2, BLK); P.box(-0.13, 0.36, 0.05, 0.02, 0.15, 0.03, CHROME); P.box(-0.18, 0.5, 0.05, 0.09, 0.025, 0.2, BLK); P.solid(-0.25, 0.25, -0.5, 0.6, 1.1);
  }
  ROOMS.gym = function (B, F, ctx) {
    const wt = ctx.wt, seats = []; TR.gymFloor(B, F, ctx);
    // along the walls, between the racks: the bag, the bells, the lockers, water, and glass wherever there is still wall
    wallPiece(B, F, ctx, 1.4, 2.0, bagStand, { low: 0.4, high: 2.2, from: 3 }); wallPiece(B, F, ctx, 1.9, 1.2, kettles, { low: 0.2, high: 1.3, from: 3 }); if (ctx.Ti > 6) wallPiece(B, F, ctx, 1.4, 2.0, bagStand, { low: 0.4, high: 2.2, from: 3 });
    wallPiece(B, F, ctx, 2.56, 1.3, function (P) { lockers(P, 2.56); const cu = P.u(0, 0.95), cv = P.v(0, 0.95); B.furn("bench", F.x(cu, cv), F.z(cu, cv), F.yaw(P.u(0, 1) - P.u(0, 0), P.v(0, 1) - P.v(0, 0)), { len: 1.8, back: false }); }, { low: 0.1, high: 1.95, from: 4 });
    wallPiece(B, F, ctx, 0.6, 0.9, fountain, { low: 0.6, high: 1.5 }); for (let i = 0; i < 6; i++) if (!wallPiece(B, F, ctx, 3.3, 0.25, function (P) { mirrorBay(P, 3.3); }, { low: 0.4, high: 2.2 })) break;
    // the middle: a class of bikes, and the turf with what is left lying on it
    const K = ctx.K, v0 = wt + 4.2, v1 = K ? K.cIn - K.hIn - 1.8 : ctx.Bi - 2.4; let done = 0;
    for (const s of [1, -1]) { for (let v = v0 + 1.7; v + 1.7 <= v1 && done < 2; v += 0.5) { const u = s * 2.85, R = F.rect(u - 1.5, v - 1.7, u + 1.5, v + 1.7); if (!ctx.free(R)) continue; ctx.take(R);
      if (done === 0) { for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) bike(Piece(B, F, u - 0.95 + c * 0.95, v - 0.9 + r * 1.75, 0, -1)); }
      else { const P = Piece(B, F, u, v, 0, 1); P.box(0, 0, 0, 2.9, 0.012, 3.3, 0x2f6a3e, { mat: "carpet" }); for (const e of [-1, 1]) P.box(e * 1.38, 0.012, 0, 0.06, 0.002, 3.3, 0xe8e8e0); P.rod(-0.7, 0.09, 0.9, 0.6, 0.075, "x", 0x2a2c30, 14); P.rod(0.55, 0.09, 1.1, 0.45, 0.075, "x", 0x2a6ab0, 14); P.box(-0.75, 0.012, -0.5, 0.6, 0.012, 1.7, 0x5a3a7a); P.rod(0.7, 0.07, -0.9, 0.62, 0.055, "x", 0x3f8a8a, 12); for (let k = 0; k < 2; k++) { P.box(0.75, 0.012 + k * 0.16, 0.0, 1.0, 0.15, 0.36, k ? 0x3a3d42 : 0xb8322a); } P.solid(0.25, 1.25, -0.18, 0.18, 0.34); }
      done++; break; } }
    walls(B, F, ctx, arts("gig", "clock", "notice"), { pitch: 2.4 }); void seats;
  };

  /* ---------------------------------------------------------------- THE BARBER */
  function barberChair(B, F, P, c) {
    const E = 0xf0eee6; P.cyl(0, 0, 0, 0.3, 0.035, CHROME, { seg: 18, taper: 1.12 }); P.cyl(0, 0.035, 0, 0.11, 0.06, CHROME, { seg: 14, taper: 1.5 }); P.cyl(0, 0.09, 0, 0.065, 0.28, CHROME, { seg: 12 }); P.cyl(0, 0.33, 0, 0.13, 0.06, E, { seg: 14, taper: 0.6 }); P.bar(0.12, 0.2, 0, 0.4, 0.3, -0.12, 0.02, CHROME); P.cyl(0.41, 0.28, -0.125, 0.022, 0.05, BLK, { seg: 8 });
    P.box(0, 0.385, 0.0, 0.58, 0.06, 0.56, E); P.box(0, 0.445, 0.01, 0.52, 0.1, 0.52, c); P.box(0, 0.545, 0.01, 0.47, 0.018, 0.46, c); for (let i = -1; i <= 1; i++) P.box(i * 0.13, 0.5635, 0.01, 0.008, 0.002, 0.44, 0x3a1210);
    P.bar(0, 0.56, -0.27, 0, 1.08, -0.37, 0.12, c, { w: 0.5 }); for (let i = -1; i <= 1; i++) P.bar(i * 0.13, 0.62, -0.215, i * 0.13, 1.04, -0.296, 0.008, 0x3a1210); P.bar(0, 0.53, -0.335, 0, 1.1, -0.445, 0.02, E, { w: 0.44 }); for (const e of [-1, 1]) P.bar(e * 0.07, 1.06, -0.38, e * 0.07, 1.2, -0.41, 0.016, CHROME); P.bar(0, 1.16, -0.385, 0, 1.31, -0.41, 0.085, c, { w: 0.27 });
    for (const e of [-1, 1]) { P.bar(e * 0.32, 0.43, 0.16, e * 0.32, 0.7, 0.19, 0.04, CHROME, { w: 0.03 }); P.bar(e * 0.32, 0.5, -0.25, e * 0.32, 0.72, -0.2, 0.035, CHROME, { w: 0.03 }); P.box(e * 0.32, 0.71, 0, 0.075, 0.03, 0.48, E); P.box(e * 0.32, 0.74, -0.03, 0.08, 0.035, 0.38, c); P.rod(e * 0.32, 0.725, 0.25, 0.076, 0.035, "x", E, 12); P.bar(e * 0.17, 0.4, 0.28, e * 0.17, 0.17, 0.5, 0.022, CHROME); }
    P.bar(0, 0.13, 0.5, 0, 0.19, 0.66, 0.02, CHROME, { w: 0.42 }); P.rod(0, 0.17, 0.5, 0.42, 0.015, "x", CHROME, 8); P.bar(0, 0.4, 0.29, 0, 0.27, 0.41, 0.05, c, { w: 0.36 }); P.solid(-0.34, 0.34, -0.42, 0.34, 0.75);
    return TR.seatAt(B, F.x(P.u(0, 0), P.v(0, 0)), F.z(P.u(0, 0), P.v(0, 0)), null, "chair", 0.56);
  }
  ROOMS.barber = function (B, F, ctx) {
    const Ti = ctx.Ti, RED = 0x7a2320, W = { mat: "wood" }, y = B.fy; let n = 0;
    const end = ctx.K ? ctx.K.cIn - 0.6 : ctx.Bi - 1, all = [];
    // a row down one wall, never before a window; in a wide shop two more back to back on a screen across from it, the seats
    // where you wait behind them. A row: [the face it hangs on, the way it looks, its basin, its chairs]
    const spot = function (u0, dir, from, wall) { const at = []; for (let v = from, last = 0; v + 0.8 < end; v += 0.1) { if (last && v - last < 1.75) continue; const R = F.rect(Math.min(u0, u0 + dir * 2.35), v - 0.72, Math.max(u0, u0 + dir * 2.35), v + 0.72); if (!ctx.free(R) || (wall && ctx.winSide && ctx.winSide(-dir, v - 0.8, v + 0.8, y + 0.9, y + 2.2))) continue; at.push(v); last = v; } return at; };
    { const at = spot(-Ti, 1, ctx.wt + 1.75, true); if (at.length) all.push([-Ti, 1, at.length > 2 ? at.pop() : null, at]); }
    if (Ti > 6.4) { const m = (1.35 + Ti - 0.95) / 2, a = spot(m, 1, ctx.wt + 2.6), c = spot(m, -1, ctx.wt + 2.6).filter(function (v) { return a.indexOf(v) >= 0; }); if (c.length) { all.push([m, 1, null, c]); all.push([m, -1, null, c]); } }
    else if (Ti > 5.2) { const at = spot(Ti, -1, ctx.wt + 6.0, true); if (at.length) all.push([Ti, -1, null, at]); }
    for (const row of all) { const u0 = row[0], dir = row[1], basin = row[2], at = row[3], onWall = Math.abs(u0) === Ti;
    for (const v of at) {
      ctx.take(F.rect(Math.min(u0, u0 + dir * 2.35), v - 0.7, Math.max(u0, u0 + dir * 2.35), v + 0.7)); const P0 = Piece(B, F, u0, v, dir, 0), P = shift(P0, 0, 0.075); if (onWall) ctx.shelves.push([-dir, v - 0.8, v + 0.8]);
      const tall = Math.min(2.45, B.ceil - B.fy - 0.1); P0.box(0, 0, 0.04, 1.56, tall, 0.07, 0x5a3622, W); P0.box(0, tall, 0.05, 1.62, 0.06, 0.11, 0x4a2c1a, W); for (const e of [-1, 1]) P0.box(e * 0.755, 0, 0.055, 0.05, tall, 0.1, 0x4a2c1a, W);
      // the station: drawers and a cupboard under a marble shelf, a framed glass over it with its lamps, the tools
      P.box(0, 0.12, 0.2, 1.25, 0.66, 0.38, 0x5a3622, W); P.box(0, 0, 0.18, 1.2, 0.12, 0.32, 0x1c1512); P.box(0, 0.78, 0.225, 1.32, 0.035, 0.46, 0xffffff, { mat: "marble" }); for (let i = 0; i < 3; i++) for (let r = 0; r < 2; r++) { if (i === 1 && r === 0) { P.box(0, 0.16, 0.396, 0.38, 0.32, 0.014, 0x5a3622, W); P.box(0.14, 0.3, 0.408, 0.014, 0.08, 0.014, BRASS); continue; } P.box((i - 1) * 0.41, 0.16 + r * 0.32 + (r ? 0.02 : 0), 0.396, 0.38, r ? 0.24 : 0.32, 0.014, 0x5a3622, W); P.box((i - 1) * 0.41, 0.28 + r * 0.32, 0.408, 0.11, 0.014, 0.014, BRASS); }
      P.solid(-0.63, 0.63, 0, 0.42, 0.82); P.box(0, 0.98, 0.015, 1.16, 1.16, 0.03, 0x4a2c1a, W); P.box(0, 1.03, 0.032, 1.04, 1.04, 0.006, 0x9fb0b4); P.box(0, 2.14, 0.03, 1.26, 0.07, 0.07, 0x4a2c1a, W);
      for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { P.cyl(e * 0.55, 1.2 + k * 0.33, 0.05, 0.02, 0.02, BRASS, { seg: 8 }); P.box(e * 0.55, 1.215 + k * 0.33, 0.06, 0.05, 0.06, 0.05, 0xfff0cc, { glow: true, shape: "cyl", seg: 9 }); } B.lamp(F.x(P.u(0, 0.7), P.v(0, 0.7)), F.z(P.u(0, 0.7), P.v(0, 0.7)), y + 1.6, { r: 1.8, i: 0.5, color: 0xffeacc });
      const T = 0.815; P.cyl(-0.45, T, 0.16, 0.045, 0.17, 0x2a7ab0, { seg: 10 }); P.cyl(-0.45, T, 0.16, 0.05, 0.19, 0xdfeaec, { seg: 10, glass: true }); P.cyl(-0.45, T + 0.19, 0.16, 0.052, 0.025, CHROME, { seg: 10 }); for (let k = 0; k < 3; k++) P.box(-0.46 + k * 0.014, T + 0.05, 0.16, 0.008, 0.18, 0.02, 0x1a1a1c);
      for (let k = 0; k < 4; k++) { const c = [0xe8e2d0, 0x2f5a3a, 0xa8722a, 0x24405a][k]; P.cyl(-0.3 + k * 0.075, T, 0.12, 0.028, 0.13 + 0.02 * (k % 2), c, { seg: 9 }); P.cyl(-0.3 + k * 0.075, T + 0.13 + 0.02 * (k % 2), 0.12, 0.012, 0.04, 0x1a1a1c, { seg: 7 }); } for (let k = 0; k < 3; k++) P.box(0.42, T + k * 0.032, 0.18, 0.24, 0.03, 0.17, k % 2 ? 0xf6f4ee : 0xe4e8ea); P.box(0.12, T, 0.3, 0.16, 0.012, 0.24, 0x1c1c1e); P.box(0.09, T + 0.012, 0.3, 0.045, 0.035, 0.15, 0x2a2a2e); P.box(0.155, T + 0.012, 0.3, 0.012, 0.006, 0.16, CHROME);
      const C = Piece(B, F, u0 + dir * 1.42, v, -dir, 0); barberChair(B, F, C, RED); const sx = F.x(C.u(0, 0), C.v(0, 0)), sz = F.z(C.u(0, 0), C.v(0, 0)); TR.seatAt(B, sx, sz, F.yaw(-dir, 0), "chair", 0.56); n++;
    }
    if (basin != null) { const v = basin; ctx.take(F.rect(Math.min(u0, u0 + dir * 1.9), v - 0.7, Math.max(u0, u0 + dir * 1.9), v + 0.7)); const P = Piece(B, F, u0, v, dir, 0); P.box(0, 0, 0.32, 0.6, 0.8, 0.56, 0x2a2c30); P.box(0, 0.8, 0.34, 0.66, 0.14, 0.62, 0xf6f6f2); P.box(0, 0.935, 0.32, 0.5, 0.006, 0.42, 0xc8d4d8); P.cyl(0, 0.9, 0.3, 0.16, 0.036, 0xaebcc2, { seg: 14 }); P.box(0, 0.94, 0.62, 0.24, 0.05, 0.08, BLK); P.cyl(0, 0.94, 0.06, 0.02, 0.2, CHROME, { seg: 8 }); P.bar(0, 1.12, 0.06, 0, 1.06, 0.22, 0.02, CHROME); for (let k = 0; k < 3; k++) P.cyl(-0.2 + k * 0.08, 1.35, 0.08, 0.03, 0.18, [0xe8d8b0, 0x7a9a8a, 0xb87a8a][k], { seg: 8 }); P.box(0, 1.32, 0.09, 0.7, 0.03, 0.16, 0x5a3622, W); P.solid(-0.33, 0.33, 0, 0.65, 0.95);
      P.box(0, 0.05, 1.1, 0.56, 0.38, 0.52, BLK); P.box(0, 0.43, 1.12, 0.54, 0.08, 0.54, RED); P.bar(0, 0.48, 0.86, 0, 0.9, 0.7, 0.09, RED, { w: 0.5 }); TR.seatAt(B, F.x(P.u(0, 1.12), P.v(0, 1.12)), F.z(P.u(0, 1.12), P.v(0, 1.12)), F.yaw(dir, 0), "chair", 0.51); }
    }
    // inside the door: the row where you wait, the paper table
    const seats = [], o = 1; let c = 0; for (let v = ctx.wt + 1.6; v < end - 1 && c < 5; v += 0.64) { const R = F.rect(Math.min(o * Ti, o * (Ti - 0.75)), v - 0.32, Math.max(o * Ti, o * (Ti - 0.75)), v + 0.32); if (!ctx.free(R)) continue; ctx.take(R); const P = Piece(B, F, o * Ti, v, -o, 0); if (c === 2) { P.box(0, 0.42, 0.35, 0.5, 0.03, 0.5, OAK, W); TR.legs(shift(P, 0, 0.35), 0.46, 0.46, 0.42, 0.018, 0x3a2618); for (let k = 0; k < 4; k++) P.box(-0.06 + k * 0.03, 0.45 + k * 0.006, 0.32 + k * 0.03, 0.21, 0.006, 0.28, [0xb83a30, 0x2f5a8a, 0xe8c050, 0xe8e4d8][k]); } else { const q = TR.furnSeats(B, B.furn("chair", F.x(P.u(0, 0.36), P.v(0, 0.36)), F.z(P.u(0, 0.36), P.v(0, 0.36)), F.yaw(-o, 0), { frameCol: 0x5a3622, tone: { wood: 0x5a3622, cloth: RED } })); if (q.length) seats.push(q); } c++; }
    if (ctx.K) backLine(B, F, ctx, ["tonics"], { body: 0x5a3622, mat: "wood", trim: BRASS, top: 0xffffff, topMat: "marble", wood: 0x5a3622 });
    // the pole, turning red white and blue by the way in
    for (const e of [1, -1]) { if (ctx.winFront && ctx.winFront(e * 1.5 - 0.1, e * 1.5 + 0.1, y + 1.3, y + 2.2)) continue; const P = Piece(B, F, e * 1.5, ctx.wt, 0, 1); P.cyl(0, 1.4, 0.12, 0.075, 0.07, CHROME, { seg: 12, taper: 0.6 }); P.cyl(0, 2.05, 0.12, 0.075, 0.07, CHROME, { seg: 12, taper: 1.6 }); for (let k = 0; k < 12; k++) P.cyl(0, 1.47 + k * 0.0483, 0.12, 0.055, 0.0483, [0xf6f4ee, 0xb8282a, 0xf6f4ee, 0x24489a][k % 4], { seg: 12, faces: 3 }); P.box(0, 1.7, 0.03, 0.05, 0.05, 0.12, CHROME); break; }
    walls(B, F, ctx, arts("cuts", "framed", "clock", "gig"), { pitch: 2.0 }); people(B, seats, 2); void n;
  };
  BACK.tonics = { w: 2.6, d: 0.3, draw: function (B, F, P, w, C) { shelving(P, w, Math.min(2.15, B.ceil - B.fy - 0.4), 0.28, 5, { base: 0.5, col: C.wood || WALNUT, mat: "wood" }, function (Q, L, i, y, clear, d, b) { let x = -L / 2 + 0.06, k = 0; while (x < L / 2 - 0.05) { const c = [0xe8e2d0, 0x2f5a3a, 0xa8722a, 0x24405a, 0x7a2320, 0xc8ccd0][(k + i * 2 + b) % 6], r = 0.03 + 0.008 * (k % 3), h = 0.13 + 0.05 * ((k + i) % 3); for (let q = 0; q < 3 && x < L / 2 - 0.05; q++, x += 2 * r + 0.012) { Q.cyl(x, y, 0.16, r, h, c, { seg: 8 }); Q.cyl(x, y + h, 0.16, r * 0.45, 0.04, 0x1c1c1e, { seg: 6 }); Q.box(x, y + h * 0.25, 0.16 + r, r * 1.3, h * 0.45, 0.003, 0xf4ecd8); } x += 0.02; k++; } }); } };

  /* -------------------------------------------------------- THE CHEMIST, THE WARD */
  BACK.meds = { w: 3.2, d: 0.34, draw: function (B, F, P, w, C, n0) { shelving(P, w, Math.min(2.25, B.ceil - B.fy - 0.45), 0.32, 6, { base: 0.14, col: 0xeef0ee, back: 0xdfe4e2 }, function (Q, L, i, y, clear, d, b) { const CT = [0xf4f4f0, 0xd8e6f2, 0xe4f2e6, 0xf4e8d8, 0xe8dcee]; let x = -L / 2 + 0.02, k = 0; while (x < L / 2 - 0.05) { const g = (k + i + b + n0) % 5; if (g === 4) { for (let q = 0; q < 4 && x < L / 2 - 0.05; q++, x += 0.062) { Q.cyl(x + 0.028, y, 0.2, 0.026, 0.085, 0xd8882a, { seg: 8 }); Q.cyl(x + 0.028, y + 0.085, 0.2, 0.028, 0.02, 0xf6f6f2, { seg: 8 }); Q.box(x + 0.028, y + 0.02, 0.2265, 0.036, 0.045, 0.002, 0xf8f8f4); } } else { const cw = 0.06 + 0.03 * ((k * 3 + i) % 4), h = Math.min(clear - 0.04, 0.1 + 0.05 * ((k + i * 2) % 3)); Q.box(x + cw / 2, y, 0.18, cw - 0.006, h, 0.18, CT[(k + b * 2 + i) % 5], { faces: 1 | 2 | 4 | 16 | 32 }); Q.box(x + cw / 2, y + h * 0.55, 0.2712, cw - 0.006, h * 0.18, 0.002, [0x2f8a5a, 0x2f6ab0, 0xc83a4a, 0xe08a2a][(k + i) % 4]); x += cw; } k++; } }); } };
  function greenCross(P, y) { for (const q of [[0.52, 0.17], [0.17, 0.52]]) { P.box(0, y - q[1] / 2 - 0.025, 0.03, q[0] + 0.05, q[1] + 0.05, 0.05, 0xf2f4f2); P.box(0, y - q[1] / 2, 0.057, q[0], q[1], 0.006, 0x2fc070, { glow: true }); } }
  const waitRow = function (B, F, ctx, n, tone, seats) { let c = 0; for (const s of [1, -1]) for (let v = ctx.wt + 1.5; v < ctx.Bi - 3 && c < n; v += 0.62) { const R = F.rect(Math.min(s * ctx.Ti, s * (ctx.Ti - 0.8)), v - 0.3, Math.max(s * ctx.Ti, s * (ctx.Ti - 0.8)), v + 0.3); if (!ctx.free(R)) continue; ctx.take(R); const u = s * (ctx.Ti - 0.36), q = TR.furnSeats(B, B.furn("chair", F.x(u, v), F.z(u, v), F.yaw(-s, 0), typeof tone === "string" ? { tone: tone } : tone)); if (q.length && seats) seats.push(q); c++; } return c; };
  ROOMS.pharmacy = function (B, F, ctx) {
    const C = Object.assign({}, ctx.look.cnt, { mat: "paint", topMat: null }), seats = [], K = ctx.K; if (K) { backLine(B, F, ctx, ["meds"], C); const P = Piece(B, F, K.cLat, ctx.Bi - 0.36, 0, -1), H = B.ceil - B.fy; if (H > 2.75) greenCross(P, H - 0.36);
      const Q = onCounter(B, F, ctx, 0); for (const e of [-1, 1]) if (K.hLat > 1.4) { Q.box(e * (K.hLat - 0.35), 1.24, 0.02, 0.62, 0.62, 0.012, 0xdfeaec, { glass: true }); for (const k of [-1, 1]) Q.box(e * (K.hLat - 0.35) + k * 0.31, 1.24, 0.02, 0.02, 0.64, 0.03, CHROME); } Q.box(0.55, 1.24, 0.1, 0.24, 0.01, 0.3, 0xf6f4ee); for (let k = 0; k < 3; k++) { Q.box(0.9 + k * 0.1, 1.24, -0.05, 0.085, 0.16, 0.06, 0xf6f4ee); Q.box(0.9 + k * 0.1, 1.32, -0.019, 0.05, 0.03, 0.002, 0x2f8a5a); } }
    wallPiece(B, F, ctx, 1.1, 1.3, function (P) {                          // the blood pressure chair
      P.box(-0.28, 0, 0.4, 0.4, 1.35, 0.6, 0xe8ecec); P.bar(-0.28, 1.0, 0.72, -0.28, 1.3, 0.62, 0.02, 0x2a3a48, { w: 0.32 }); P.box(-0.28, 1.1, 0.702, 0.24, 0.12, 0.006, 0x7fd0c8, { glow: true }); P.rod(-0.28, 0.82, 0.8, 0.24, 0.09, "z", 0x2f5a8a, 14); P.box(-0.28, 0.66, 0.78, 0.3, 0.07, 0.3, 0xd0d6d8); P.solid(-0.48, -0.08, 0.1, 0.9, 1.35); const q = TR.furnSeats(B, B.furn("stool", F.x(P.u(0.28, 0.7), P.v(0.28, 0.7)), F.z(P.u(0.28, 0.7), P.v(0.28, 0.7)), F.yaw(0, 1), {})); void q; }, { low: 0.4, high: 1.5 });
    waitRow(B, F, ctx, 3, { frameCol: 0x8d9398, tone: { wood: 0x5a6a60, cloth: 0x4a7a62 } }, seats); walls(B, F, ctx, arts("framed", "clock", "coast"), { pitch: 2.4 }); people(B, seats, 1);
  };
  function wardBay(B, F, ctx, s, v, seats) {
    const Ti = ctx.Ti, P = Piece(B, F, s * Ti, v, -s, 0), H = B.ceil - B.fy, W = 2.5, D = 2.5, cy = Math.min(2.25, H - 0.35);
    // the head wall: a rail of outlets, the lamp, the monitor on its arm
    P.box(0, 1.15, 0.03, 1.9, 0.24, 0.05, 0xe2e6e4); P.box(0, 1.15, 0.058, 1.9, 0.05, 0.006, 0x5b8bb0); for (let i = 0; i < 6; i++) P.box(-0.8 + i * 0.32, 1.25, 0.06, 0.08, 0.09, 0.012, [0xf4f4f0, 0x2f8a5a, 0xf4f4f0, 0xe0b030, 0xf4f4f0, 0xb8322a][i]); P.box(0, 1.8, 0.06, 0.9, 0.09, 0.1, 0xeef0ee); P.box(0, 1.79, 0.07, 0.84, 0.012, 0.08, 0xfff4e0, { glow: true }); B.lamp(F.x(P.u(0, 0.7), P.v(0, 0.7)), F.z(P.u(0, 0.7), P.v(0, 0.7)), B.fy + 1.7, { r: 2.0, i: 0.4, color: 0xfff2dc });
    P.box(0.72, 1.52, 0.08, 0.1, 0.1, 0.12, 0x8d9398); P.bar(0.72, 1.57, 0.12, 0.72, 1.57, 0.32, 0.03, 0x8d9398); P.box(0.72, 1.42, 0.36, 0.38, 0.3, 0.06, 0xe4e8ea); P.box(0.72, 1.445, 0.3915, 0.33, 0.25, 0.004, 0x0c1416); for (let r = 0; r < 3; r++) { const c = [0x3ae06a, 0x4ac8f0, 0xf0d040][r], y = 1.64 - r * 0.075; for (let i = 0; i < 6; i++) { const x = 0.58 + i * 0.034; P.bar(x, y + (i % 3 === 1 ? 0.028 : 0), 0.394, x + 0.034, y + ((i + 1) % 3 === 1 ? 0.028 : 0), 0.394, 0.005, c, { w: 0.002 }); } P.box(0.835, y - 0.012, 0.394, 0.05, 0.032, 0.002, c, { glow: true }); }
    const u = s * (Ti - 1.12), bed = B.furn("bed", F.x(u, v), F.z(u, v), F.yaw(s, 0), { len: 2.0, wide: 0.95, tone: "clinic" }); void bed;
    for (const e of [-1, 1]) { P.bar(e * 0.5, 0.72, 0.75, e * 0.5, 0.72, 1.35, 0.024, 0xc8ced2); for (const z of [0.78, 1.05, 1.32]) P.bar(e * 0.5, 0.5, z, e * 0.5, 0.72, z, 0.016, 0xc8ced2); }
    P.box(-0.86, 0, 0.3, 0.44, 0.72, 0.42, 0xe8e4d8); P.box(-0.86, 0.72, 0.3, 0.47, 0.025, 0.45, 0xc6a878, { mat: "wood" }); for (const r of [0.12, 0.42]) { P.box(-0.86, r, 0.515, 0.4, 0.26, 0.012, 0xf2efe6); P.box(-0.86, r + 0.18, 0.525, 0.1, 0.014, 0.014, 0x8d9398); } P.cyl(-0.8, 0.745, 0.3, 0.035, 0.1, 0xdfeaec, { seg: 9, glass: true }); P.cyl(-0.95, 0.745, 0.28, 0.05, 0.16, 0x7ab0c8, { seg: 9, taper: 1.1 }); P.solid(-1.08, -0.64, 0.08, 0.52, 0.74);
    P.cyl(0.78, 0, 0.62, 0.2, 0.04, 0x8d9398, { seg: 5 }); P.cyl(0.78, 0.04, 0.62, 0.013, 1.86, CHROME, { seg: 7 }); P.bar(0.66, 1.88, 0.62, 0.9, 1.88, 0.62, 0.012, CHROME); P.box(0.68, 1.62, 0.62, 0.1, 0.2, 0.035, 0xe6f0f2, { glass: true }); P.box(0.68, 1.63, 0.62, 0.086, 0.1, 0.028, 0xd8e8ec); P.box(0.78, 1.05, 0.66, 0.13, 0.2, 0.12, 0xdfe4e6); P.box(0.78, 1.17, 0.722, 0.09, 0.05, 0.003, 0x50d0a0, { glow: true }); P.bar(0.68, 1.62, 0.62, 0.76, 1.22, 0.66, 0.006, 0xeef4f4); P.bar(0.76, 1.05, 0.68, 0.42, 0.66, 0.9, 0.006, 0xeef4f4);
    // the curtain on its track, drawn half round
    for (const e of [-1]) P.bar(e * W / 2, cy + 0.03, 0.02, e * W / 2, cy + 0.03, D, 0.022, 0xd8dcde); P.bar(-W / 2, cy + 0.03, D, W / 2, cy + 0.03, D, 0.022, 0xd8dcde); for (const q of [[-W / 2, D], [W / 2, D], [-W / 2, 0.9]]) P.box(q[0], cy + 0.03, q[1], 0.014, H - cy - 0.05, 0.014, 0xd8dcde);
    const fold = function (x0, z0, x1, z1, m) { const L = [], l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l, nz = (x1 - x0) / l; for (let i = 0; i <= m; i++) { const t = i / m, k = 0.045 * Math.sin(t * l * 32) * (0.7 + 0.3 * Math.sin(t * 9)); L.push([x0 + (x1 - x0) * t + nx * k, z0 + (z1 - z0) * t + nz * k]); } return L; };
    const run = fold(-W / 2, 0.08, -W / 2, 1.72, phone() ? 26 : 52); P.drape(run, 0.34, cy + 0.01, 0x9cc4cf); P.drape(run, 0.3, 0.34, 0x6f9fae); const tail = fold(W / 2 - 0.42, D, W / 2, D, phone() ? 10 : 20); P.drape(tail, 0.34, cy + 0.01, 0x9cc4cf); P.drape(tail, 0.3, 0.34, 0x6f9fae); for (let i = 0; i < 12; i++) P.box(-W / 2, cy + 0.008, 0.1 + i * 0.145, 0.012, 0.03, 0.012, 0xd8dcde);
    const cu = P.u(-0.8, 1.5), cv = P.v(-0.8, 1.5), q = TR.chairAt(B, F.x(cu, cv), F.z(cu, cv), F.yaw(s, 0), { wood: 0x8d9398, cloth: 0x4a7f8a }, "shell"); if (q.length) seats.push(q);
  }
  /* THE WARD IS PARTED FROM THE WAITING ROOM: a wall down each side with a wide way through to every pair of bays, glass over
     its sill between them, so the middle of the floor is a hall with the reception at its end. */
  const PARTS = {
    hospital: function (B, F, c) {
      const DEEP = 3.3, u = c.Ti - DEEP, va = c.wt + 2.6, vb = (c.K ? c.K.cIn - c.K.hIn : c.Bi) - 0.9; if (u < 2.9 || vb - va < 5.2) return null;
      // the longest clear stretch of each side wall: a ward shorter than the wall, rather than beds open to the waiting room
      const clear = function (s, a, z) { return c.free(F.rect(Math.min(s * u, s * c.Ti), a, Math.max(s * u, s * c.Ti), z)); };
      let v0 = va, v1 = vb, got = 0; for (let len = vb - va; len >= 5.2 && !got; len -= 0.3) for (let a = va; a + len <= vb + 1e-6; a += 0.3) if (clear(-1, a, a + len) || clear(1, a, a + len)) { v0 = a; v1 = a + len; got = 1; break; }
      if (!got) return null;
      const n = Math.max(1, Math.floor((v1 - v0) / 5.3)), L = (v1 - v0) / n, out = { u: u, v0: v0, v1: v1, L: L, sides: [] };
      for (const s of [-1, 1]) {
        if (!clear(s, v0, v1)) continue;
        const gaps = [], ua = Math.min(s * u, s * c.Ti), ub = Math.max(s * u, s * c.Ti); for (let i = 0; i < n; i++) gaps.push({ c: v0 + (i + 0.5) * L, w: 1.5, h: 2.2 });
        F.wallV(B, s * u, v0, v1, gaps, { tint: 0xf0f2ee }); for (const v of vb - v1 > 0.1 ? [v0, v1] : [v0]) { F.wallU(B, v, ua, ub, [], { tint: 0xf0f2ee }); c.take(F.rect(ua, v - 0.1, ub, v + 0.1)); }
        c.take(F.rect(s * u - 0.12, v0, s * u + 0.12, v1)); out.sides.push(s);
      }
      return out.sides.length ? out : null;
    },
  };
  // a bank of seats on one beam: pressed steel shells, an arm between each, bolted feet
  function seatBank(B, F, P, n, seats) {
    const w = 0.56, L = n * w, M = 0x8d9398, S2 = 0x4a7f8a, dir = [P.u(0, 1) - P.u(0, 0), P.v(0, 1) - P.v(0, 0)], g = [];
    P.box(0, 0.34, 0.27, L - 0.1, 0.05, 0.07, M); for (const e of [-1, 1]) { P.box(e * (L / 2 - 0.3), 0.03, 0.27, 0.05, 0.31, 0.06, M); P.box(e * (L / 2 - 0.3), 0, 0.27, 0.07, 0.03, 0.52, M); }
    for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * w; P.box(x, 0.425, 0.28, 0.5, 0.022, 0.44, S2); P.bar(x, 0.44, 0.5, x, 0.415, 0.52, 0.02, S2, { w: 0.5 }); P.bar(x, 0.46, 0.055, x, 0.86, -0.03, 0.02, S2, { w: 0.5 }); P.box(x, 0.39, 0.27, 0.08, 0.035, 0.2, M); for (let k = 0; k < 4; k++) P.box(x, 0.4475, 0.14 + k * 0.09, 0.36, 0.0015, 0.018, 0x2f5a64);
      const sx = F.x(P.u(x, 0.27), P.v(x, 0.27)), sz = F.z(P.u(x, 0.27), P.v(x, 0.27)), face = F.yaw(dir[0], dir[1]), rec = TR.seatAt(B, sx, sz, face, "chair", 0.45); if (rec) g.push({ x: sx, z: sz, face: face, rec: rec }); }
    for (let i = 0; i <= n; i++) { const x = -L / 2 + i * w; P.bar(x, 0.38, 0.27, x, 0.62, 0.14, 0.022, M); P.bar(x, 0.62, 0.12, x, 0.62, 0.42, 0.03, BLK, { w: 0.04 }); }
    P.solid(-L / 2, L / 2, 0.02, 0.5, 0.46); if (g.length) seats.push(g);
  }
  ROOMS.hospital = function (B, F, ctx) {
    const C = { body: 0xe4e8e6, trim: 0x8d9398, top: 0xc6a878, topMat: "wood" }, seats = [], K = ctx.K, W = ctx.parts, H = B.ceil - B.fy; if (K) backLine(B, F, ctx, ["meds", "sink"], C); hallPage(); page();
    if (K && H > 2.5) { const P = Piece(B, F, K.cLat, Math.min(ctx.Bi - 0.12, K.cIn + K.hIn + 0.6), 0, -1); P.box(0, 2.12, 0, 1.7, 0.42, 0.04, 0x1f5f7a); P.sheet(0, 2.33, 0.021, 1.6, 0.4, "hallpage", HUV.reception); for (const e of [-1, 1]) P.box(e * 0.7, 2.54, 0, 0.012, Math.max(0.02, H - 2.56), 0.012, 0x8d9398); }
    // the bays: two to a way through, the curtain between them
    const end = W ? W.v1 : K ? K.cIn - 0.7 : ctx.Bi - 1; let n = 0;
    for (const s of W ? W.sides : [-1, 1]) for (let v = (W ? W.v0 : ctx.wt + 2.0) + 1.38; v + 1.3 < end && n < 8; v += 0.2) { const R = F.rect(Math.min(s * ctx.Ti, s * (ctx.Ti - 2.75)), v - 1.26, Math.max(s * ctx.Ti, s * (ctx.Ti - 2.75)), v + 1.26); if (!ctx.free(R)) continue; ctx.take(R); ctx.shelves.push([s, v - 1.3, v + 1.3]); wardBay(B, F, ctx, s, v, seats); n++; v += 2.4; }
    // the hall: seats in banks back to back down the middle, a sign over them, what there is on its walls
    const lim = W ? W.u : ctx.Ti - 3, most = lim > 5.2 ? 2 : 1; let b = 0;
    for (let v = ctx.wt + 3.2; v + 1.2 < (K ? K.cIn - K.hIn : ctx.Bi) - 1.5 && b < 4; v += 2.6) for (const u of most > 1 ? [-1, 1] : [K && K.cLat > 0 ? -1 : 1]) { const c = u * Math.max(1.55 + 0.9, lim * 0.52), m = lim - Math.abs(c) > 1.5 ? 4 : 3, R = F.rect(c - m * 0.29, v - 0.7, c + m * 0.29, v + 1.3); if (Math.abs(c) + m * 0.29 > lim - 0.3 || !ctx.free(R)) continue; ctx.take(R); for (const e of [-1, 1]) seatBank(B, F, Piece(B, F, c, v + 0.3 + e * 0.04, 0, e), m, seats); b++; }
    if (W) for (const s of W.sides) { const G = W.L, list = [hung("ward", 1.6, 0.96, 0.64, 0xb8c0c4), hung("hand", 1.55, 0.42, 0.56, 0x2f5a7a), hung("recall", 1.55, 0.42, 0.56, 0x1f6a5a), ART.clock]; let k = s < 0 ? 0 : 2;
      for (let v = W.v0 + 0.8; v < W.v1 - 0.5; v += 1.25) { const q = ((v - W.v0) % G) - G / 2; if (Math.abs(q) < 1.25 || (ctx.winSide && ctx.winSide(s, v - 0.5, v + 0.5, B.fy + 1.3, B.fy + 1.95))) continue; list[k++ % list.length](Piece(B, F, s * (W.u - 0.075), v, -s, 0), 0.5); } }
    else { waitRow(B, F, ctx, 4, "clinic", seats); walls(B, F, ctx, [ART.framed, ART.clock, hung("hand", 1.55, 0.42, 0.56, 0x2f5a7a), hung("ward", 1.6, 0.96, 0.64, 0xb8c0c4)], { pitch: 2.4 }); }
    const hall = W ? [-1, 1].filter(function (s) { return W.sides.indexOf(s) < 0; }) : null, side = { sides: hall && hall.length ? hall : null };
    wallPiece(B, F, ctx, 0.7, 0.55, function (P) { P.box(0, 0.12, 0.27, 0.62, 0.82, 0.46, 0xb8282a); for (let r = 0; r < 5; r++) { P.box(0, 0.16 + r * 0.155, 0.506, 0.58, 0.14, 0.012, 0xc83a36); P.box(0, 0.25 + r * 0.155, 0.518, 0.3, 0.014, 0.014, CHROME); } P.box(0, 0.94, 0.27, 0.66, 0.03, 0.5, 0xd8dcde); P.box(-0.1, 0.97, 0.24, 0.34, 0.2, 0.28, 0xe8ecec); P.box(-0.1, 1.05, 0.382, 0.2, 0.09, 0.004, 0x3ad080, { glow: true }); P.box(0.22, 0.97, 0.26, 0.12, 0.14, 0.12, 0xf0c838); for (const a of [-1, 1]) for (const b of [-1, 1]) P.rod(a * 0.26, 0.06, 0.27 + b * 0.18, 0.03, 0.06, "x", BLK, 10); P.solid(-0.33, 0.33, 0.02, 0.52, 0.97); }, Object.assign({ low: 0.5, high: 1.2 }, side));
    // on the hall's own side: the drinks machine, and two wheelchairs waiting by the door
    if (H > 2.4) wallPiece(B, F, ctx, 1.0, 0.95, function (P) { if (P.kit("vending", 0, 0, 0.45)) P.solid(-0.48, 0.48, 0.02, 0.88, 1.85); }, Object.assign({ low: 0.2, high: 1.9, from: 3 }, side));
    const KC = CBZ.civicRooms && CBZ.civicRooms.kit; if (KC && KC.wheelchair) wallPiece(B, F, ctx, 1.7, 1.0, function (P) { for (const e of [-0.42, 0.42]) KC.wheelchair({ box: function (x, z, y, w, h, d, col, o) { P.box(x + e, y, z + 0.4, w, h, d, col, o); }, hcylR: function (x, z, y, l, d, col, o) { P.rod(x + e, y, z + 0.4, l, d / 2, "x", col, o && o.seg); }, solid: function (x0, z0, x1, z1, y0, y1) { P.solid(x0 + e, x1 + e, z0 + 0.4, z1 + 0.4, y1); } }); }, Object.assign({ low: 0.95, high: 1.0 }, side));
    people(B, seats, 3);
  };

  /* --------------------------------------------- GAS, THE OPTICIAN, THE SHERIFF, THE TRAP HOUSE */
  // behind an optician's counter: the lens drawers, and over them the jobs waiting to be fetched, each in its tray
  BACK.lenses = { w: 2.0, d: 0.34, draw: function (B, F, P, w) {
    const n = Math.max(3, Math.floor(w / 0.24)), t = (w - 0.06) / n, H = 2.1;
    P.box(0, 0, 0.15, w, 0.06, 0.28, 0x2a2826); P.box(0, 0.06, 0.16, w, 0.98, 0.30, 0xe9ecea); P.box(0, 1.04, 0.165, w + 0.03, 0.035, 0.34, 0xb98d5c, { mat: "wood" }); P.solid(-w / 2, w / 2, 0, 0.34, 1.08);
    for (let r = 0; r < 7; r++) for (let i = 0; i < n; i++) { const x = -w / 2 + 0.03 + (i + 0.5) * t, y = 0.09 + r * 0.134; P.box(x, y, 0.314, t - 0.012, 0.122, 0.012, 0xf7f8f6); P.box(x, y + 0.074, 0.3205, 0.075, 0.03, 0.002, 0xfdf6d8); P.box(x, y + 0.042, 0.324, 0.05, 0.01, 0.012, 0x9aa2a6); }
    P.box(0, 1.075, 0.02, w, H - 1.075, 0.03, 0xf2f3f0); for (const e of [-1, 1]) P.box(e * (w / 2 - 0.012), 1.075, 0.1, 0.024, H - 1.075, 0.18, 0xb98d5c, { mat: "wood" });
    for (let r = 0; r < 4; r++) { const y = 1.30 + r * 0.24; P.box(0, y, 0.1, w - 0.04, 0.018, 0.17, 0xb98d5c, { mat: "wood" }); if (r === 3) continue; const m = Math.floor((w - 0.1) / 0.21); for (let i = 0; i < m; i++) { if (B.h(i, r, 0x5d0) < 0.16) continue; const x = -w / 2 + 0.05 + (i + 0.5) * (w - 0.1) / m, c = [0x2f6f9a, 0xc8542a, 0x4a8a5a, 0xd8a83a, 0x8a8f94][Math.floor(B.h(i, r, 0x5d1) * 5)]; P.box(x, y + 0.018, 0.105, 0.175, 0.05, 0.13, c); P.box(x, y + 0.066, 0.105, 0.155, 0.004, 0.11, 0xf4f4f0); P.box(x - 0.03, y + 0.036, 0.1712, 0.07, 0.024, 0.002, 0xffffff); } }
    P.box(0, H, 0.1, w + 0.03, 0.05, 0.2, 0xb98d5c, { mat: "wood" }); } };
  ROOMS.optician = ROOMS.eyewear = function (B, F, ctx) {
    const C = Object.assign({}, ctx.look.cnt, { mat: "paint" }), seats = []; if (ctx.K) backLine(B, F, ctx, ["lenses", "lenses"], C);      // (the frames themselves are real ones, on city/storegoods.js's racks and tables)
    wallPiece(B, F, ctx, 1.9, 2.6, function (P, s) {                       // the test chair, the lens head on its arm, the chart across from it
      P.cyl(0, 0, 0.75, 0.28, 0.05, 0x3a3e42, { seg: 16 }); P.cyl(0, 0.05, 0.75, 0.07, 0.3, 0x8d9398, { seg: 10 }); P.box(0, 0.36, 0.77, 0.52, 0.12, 0.52, 0x24506a); P.bar(0, 0.48, 0.52, 0, 1.1, 0.42, 0.1, 0x24506a, { w: 0.48 }); P.bar(0, 1.14, 0.42, 0, 1.3, 0.4, 0.07, 0x24506a, { w: 0.24 }); for (const e of [-1, 1]) P.box(e * 0.3, 0.6, 0.72, 0.06, 0.05, 0.4, 0x24506a); P.solid(-0.32, 0.32, 0.35, 1.05, 0.9); TR.seatAt(B, F.x(P.u(0, 0.78), P.v(0, 0.78)), F.z(P.u(0, 0.78), P.v(0, 0.78)), F.yaw(-s, 0), "chair", 0.48);
      P.box(0.62, 0, 0.5, 0.36, 0.78, 0.5, 0xe8ecec); P.cyl(0.62, 0.78, 0.4, 0.035, 1.0, 0xc8ced2, { seg: 9 }); P.bar(0.62, 1.68, 0.4, 0.1, 1.68, 0.95, 0.035, 0xc8ced2); P.box(0.1, 1.42, 0.98, 0.012, 0.26, 0.012, 0x3a3e42); for (const e of [-1, 1]) { P.rod(0.1 + e * 0.085, 1.36, 0.98, 0.05, 0.085, "z", 0x1c1e20, 14); P.rod(0.1 + e * 0.085, 1.36, 1.006, 0.006, 0.03, "z", 0x9fb8c0, 10); } P.solid(0.44, 0.8, 0.25, 0.75, 0.8);
      if (hallPage()) { P.box(-0.62, 1.18, 0.012, 0.56, 0.84, 0.02, 0x8d9398); P.sheet(-0.62, 1.6, 0.0225, 0.52, 0.78, "hallpage", HUV.eyes); B.lamp(F.x(P.u(-0.62, 0.5), P.v(-0.62, 0.5)), F.z(P.u(-0.62, 0.5), P.v(-0.62, 0.5)), B.fy + 1.7, { r: 1.1, i: 0.4, color: 0xffffff }); } }, { low: 1.0, high: 2.1, from: ctx.K ? Math.max(1.2, ctx.K.cIn - ctx.wt - 3.4) : 1.2 });
    // out on the floor: the fitting desk with a chair either side of it
    islands(B, F, ctx, function (P) { P.box(0, 0.72, 0.5, 1.3, 0.03, 0.66, 0xf6f7f5); for (const e of [-1, 1]) P.box(e * 0.6, 0, 0.5, 0.04, 0.72, 0.58, 0xc8a878, { mat: "wood" }); P.box(0, 0.45, 0.5, 1.16, 0.25, 0.02, 0xc8a878, { mat: "wood" }); P.cyl(0.36, 0.75, 0.5, 0.08, 0.02, CHROME, { seg: 12 }); P.cyl(0.36, 0.77, 0.5, 0.009, 0.14, CHROME, { seg: 6 }); P.rod(0.36, 1.03, 0.5, 0.012, 0.12, "z", 0xa8b8be, 18); P.box(-0.3, 0.75, 0.55, 0.3, 0.016, 0.2, 0x24506a); P.solid(-0.65, 0.65, 0.17, 0.83, 0.75);
        for (const e of [-1, 1]) for (const q of TR.chairAt(B, F.x(P.u(0, 0.5 + e * 0.72), P.v(0, 0.5 + e * 0.72)), F.z(P.u(0, 0.5 + e * 0.72), P.v(0, 0.5 + e * 0.72)), F.yaw(0, e), { wood: 0xc8ced2, cloth: 0x3a7a8a }, "shell")) seats.push([q]); }, 1.4, 1.5, 1);
    waitRow(B, F, ctx, 2, { frameCol: 0xc8a878, tone: { wood: 0xc8a878, cloth: 0x3a7a8a } }, seats); walls(B, F, ctx, arts("coast", "framed", "clock"), { pitch: 2.4 });
  };
  ROOMS.gas = shopRoom({ back: ["tobacco", "grocery"], extra: function (B, F, ctx) { iceChest(B, F, ctx); paperRack(B, F, ctx); oilStack(B, F, ctx); }, art: ["map", "night", "clock", "beer"] });
  ROOMS.store = shopRoom({ back: ["grocery", "tobacco"], extra: function (B, F, ctx) { crates(B, F, ctx, "fruit", 1); paperRack(B, F, ctx); }, art: ["framed", "clock", "notice"] });
  ROOMS.electronics = shopRoom({ back: ["phonesboard", "grocery"], art: ["night", "map", "neon"] });
  function oilStack(B, F, ctx) { islands(B, F, ctx, function (P) { for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) for (let j = 0; j < 3; j++) { const x = -0.5 + i * 0.2 + r * 0.1, z = 0.2 + j * 0.2; P.box(x, r * 0.235, z, 0.17, 0.19, 0.1, [0xd8a02a, 0x2a5a9a, 0xb8322a, 0x2a2c30][r]); P.box(x, r * 0.235 + 0.05, z + 0.051, 0.12, 0.09, 0.002, 0xf4f0e4); P.cyl(x - 0.05, r * 0.235 + 0.19, z, 0.022, 0.03, 0x1a1a1c, { seg: 7 }); } P.solid(-0.6, 0.6, 0.1, 0.7, 0.7); }, 1.3, 0.8, 1); }
  BACK.phonesboard = { w: 2.4, d: 0.12, draw: function (B, F, P, w) { P.box(0, 0.7, 0.02, w, 1.4, 0.03, 0x2a2d31); for (let r = 0; r < 4; r++) for (let i = 0; i < Math.floor(w / 0.2); i++) { const x = -w / 2 + 0.13 + i * 0.2, y = 0.8 + r * 0.33, c = [0xf4f4f0, 0x2f9a92, 0xe0663a, 0x3a6ab8, 0x1c1c1e][(i + r * 2) % 5]; P.box(x, y + 0.27, 0.06, 0.01, 0.01, 0.07, CHROME); P.box(x, y, 0.06, 0.13, 0.25, 0.02, c); P.box(x, y + 0.03, 0.0715, 0.08, 0.13, 0.004, (i + r) % 2 ? 0x15171a : 0x7ac0d0); P.box(x, y + 0.19, 0.0715, 0.09, 0.03, 0.003, 0xf4f4f0); } } };
  ROOMS.sheriff = function (B, F, ctx) {
    const seats = [], C = { body: 0x8a6440, mat: "wood", trim: 0x4a4e52, top: 0x4a3a2c, topMat: "wood", wood: 0x6a4a30 }; if (ctx.K) backLine(B, F, ctx, ["rifles", "files"], C);
    // the cell: bars on two sides of a corner, a bunk and a steel pan, its gate shut
    const made = wallPiece(B, F, ctx, 2.6, 2.9, function (P) { const H = Math.min(2.5, B.ceil - B.fy - 0.05), g = 0x5a5e62; for (let x = -1.3; x <= 1.301; x += 0.1) P.cyl(x, 0.04, 2.2, 0.011, H - 0.08, g, { seg: 6 }); for (const e of [-1, 1]) for (let z = 0.06; z < 2.2; z += 0.1) P.cyl(e * 1.3, 0.04, z, 0.011, H - 0.08, g, { seg: 6 }); for (const y of [0.02, 1.05, H - 0.05]) { P.box(0, y, 2.2, 2.64, 0.045, 0.03, g); for (const e of [-1, 1]) P.box(e * 1.3, y, 1.1, 0.03, 0.045, 2.2, g); } for (const x of [0.2, 1.05]) P.box(x, 0.02, 2.2, 0.05, H - 0.04, 0.05, g); P.box(0.28, 0.95, 2.225, 0.12, 0.2, 0.05, 0x3a3e42); P.box(0.28, 1.03, 2.253, 0.02, 0.04, 0.006, 0x101010);
      P.box(-0.95, 0.38, 1.0, 0.68, 0.05, 1.95, 0x7a7e82); P.box(-0.95, 0.43, 1.0, 0.64, 0.09, 1.88, 0x8a9a86); P.box(-0.95, 0.52, 0.26, 0.5, 0.08, 0.32, 0xe4e0d4); P.box(-0.95, 0.52, 1.45, 0.66, 0.02, 0.9, 0x5a6a5a); for (const z of [0.2, 1.8]) P.box(-0.64, 0, z, 0.04, 0.38, 0.04, 0x7a7e82); P.cyl(0.95, 0, 0.36, 0.13, 0.36, 0xb8bec2, { seg: 12, taper: 0.8 }); P.cyl(0.95, 0.36, 0.36, 0.19, 0.04, 0xc8ced2, { seg: 14 }); P.box(0.95, 0.3, 0.1, 0.4, 0.7, 0.18, 0xb8bec2); P.box(0.95, 1.0, 0.16, 0.36, 0.05, 0.28, 0xc8ced2);
      P.solid(-1.33, 1.33, 2.17, 2.23, H); for (const e of [-1, 1]) P.solid(Math.min(e * 1.27, e * 1.33), Math.max(e * 1.27, e * 1.33), 0, 2.2, H); }, { from: 3.2, low: 1.2, high: 2.1 }); void made;
    islands(B, F, ctx, function (P) { const c = P.v(0, 0.4), u = P.u(0, 0.4), yaw = F.yaw(0, -1); B.furn("desk", F.x(u, c), F.z(u, c), F.yaw(0, 1), { len: 1.5, deep: 0.75 }); const q = TR.furnSeats(B, B.furn("chair", F.x(u, c + 0.75), F.z(u, c + 0.75), yaw, { frameCol: 0x6a4a30, tone: { wood: 0x6a4a30, cloth: 0x3a4a3a } })); void q; }, 1.6, 1.9, 2);
    waitRow(B, F, ctx, 3, { frameCol: 0x6a4a30, tone: { wood: 0x6a4a30, cloth: 0x4a5a4a } }, seats); walls(B, F, ctx, arts("wanted", "map", "flag", "notice", "clock", "wanted"), { pitch: 1.9 }); people(B, seats, 1);
  };
  BACK.rifles = { w: 1.8, d: 0.34, draw: function (B, F, P, w) { P.box(0, 0, 0.16, w, 0.5, 0.32, 0x6a4a30, { mat: "wood" }); P.box(0, 0.5, 0.02, w, 1.5, 0.03, 0x4a3422, { mat: "wood" }); for (const e of [-1, 1]) P.box(e * (w / 2 - 0.02), 0.5, 0.16, 0.04, 1.5, 0.32, 0x6a4a30, { mat: "wood" }); P.box(0, 2.0, 0.17, w + 0.05, 0.06, 0.36, 0x6a4a30, { mat: "wood" }); P.box(0, 1.35, 0.1, w - 0.08, 0.05, 0.1, 0x6a4a30, { mat: "wood" }); for (let i = 0; i < Math.floor((w - 0.2) / 0.17); i++) { const x = -w / 2 + 0.16 + i * 0.17; P.bar(x, 0.52, 0.2, x, 0.86, 0.15, 0.03, 0x6a3a1e, { w: 0.05 }); P.bar(x, 0.86, 0.15, x, 1.06, 0.13, 0.035, 0x2a2c2e, { w: 0.04 }); P.bar(x, 1.06, 0.13, x, 1.7, 0.09, 0.016, 0x2a2c2e); P.bar(x, 1.06, 0.15, x, 1.3, 0.13, 0.026, 0x6a3a1e, { w: 0.03 }); } P.box(0, 0.5, 0.31, w - 0.08, 1.5, 0.008, 0xdfeaec, { glass: true }); P.box(0, 1.2, 0.325, 0.05, 0.08, 0.02, BRASS); P.solid(-w / 2, w / 2, 0, 0.32, 2.0); } };
  BACK.files = { w: 1.9, d: 0.62, draw: function (B, F, P, w) { const n = Math.floor(w / 0.47); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.235 + i * 0.47, c = i % 3 === 1 ? 0x6a7268 : 0x7a7e74; P.box(x, 0, 0.31, 0.455, 1.32, 0.6, c); for (let r = 0; r < 4; r++) { P.box(x, 0.04 + r * 0.318, 0.616, 0.43, 0.3, 0.014, c); P.box(x, 0.2 + r * 0.318, 0.63, 0.1, 0.018, 0.02, CHROME); P.box(x, 0.26 + r * 0.318, 0.6245, 0.08, 0.035, 0.003, 0xf4f0e0); } } for (let k = 0; k < 3; k++) P.box(-w / 2 + 0.35 + k * 0.42, 1.32, 0.3, 0.32, 0.24, 0.38, k % 2 ? 0xc8a878 : 0xb89868); P.solid(-w / 2, -w / 2 + n * 0.47, 0, 0.61, 1.32); } };

  const tradeId = function (B, kind) { try { const t = B.lot && CBZ.shopTrade && CBZ.shopTrade(B.lot, kind); return (t && t.id) || ""; } catch (e) { return ""; } };
  // folded cloth on a board: stacks of three to seven, a fold's lip to the front
  function folded(P, B, L, y, z, clear, salt, pal) {
    for (let x = -L / 2 + 0.17, i = 0; x < L / 2 - 0.12; x += 0.33, i++) { const n = Math.min(Math.floor((clear - 0.03) / 0.034), 3 + Math.floor(B.h(i, salt, 0x611) * 5)), c = pal[Math.floor(B.h(i * 1.7, salt, 0x612) * pal.length) % pal.length];
      for (let k = 0; k < n; k++) { const w = 0.27 + 0.02 * B.h(i, k + salt, 0x613), cc = B.h(k, i + salt, 0x614) < 0.75 ? c : pal[(k + i) % pal.length]; P.box(x, y + k * 0.034, z - 0.012, w, 0.031, 0.23, cc); P.rod(x, y + k * 0.034 + 0.0155, z + 0.103, w, 0.0155, "x", cc, 6); } }
  }
  const DENIM = [0x2f4668, 0x3c5a84, 0x22334c, 0x8a6a42, 0x6a7a58, 0xd8cfb8, 0x7a2e28], CLOTHS = [0xb8402a, 0xe0a83a, 0x2f7f7a, 0x5a2a50, 0x24406a, 0xe6dcc4, 0x7a8a3a, 0xc86a8a], KHAKI = [0x6a6a48, 0x55583c, 0x8a7a54, 0x4a4a3a, 0x2f3a4a];
  /* AN OUTFITTER'S WALL (behind the counter): what the trade keeps in stock boxes. Hats in round boxes with a few out on
     their stands, boots in lidded boxes with a pair out, cloth on the bolt and folded, else work clothes folded. */
  BACK.outfit = { w: 2.4, d: 0.42, draw: function (B, F, P, w, C, n0) {
    const id = tradeId(B), H = Math.min(2.3, B.ceil - B.fy - 0.25), wood = C.wood || 0x7a5236;
    shelving(P, w, H, 0.4, id === "hatter" ? 5 : 6, { base: 0.14, col: wood, mat: "wood" }, function (Q, L, i, y, clear, d, b) {
      const salt = i * 13 + b * 7 + n0;
      if (id === "hatter") { for (let x = -L / 2 + 0.21, k = 0; x < L / 2 - 0.15; x += 0.41, k++) { if ((k + i + b) % 3 === 1 && i < 4) hat(Q, x, y + 0.1, 0.2, [0x2a2422, 0xc8b89a, 0x8a6a48, 0xe6dcc6][(k * 3 + i) % 4], true, y); else { const c = [0xe8dcc0, 0x6a2a2a, 0x2f4a5a, 0xc8a868][(k + i * 2 + b) % 4]; Q.cyl(x, y, 0.2, 0.18, 0.2, c, { seg: 14 }); Q.cyl(x, y + 0.2, 0.2, 0.187, 0.035, c, { seg: 14 }); Q.cyl(x, y + 0.13, 0.2, 0.1812, 0.02, BRASS, { seg: 14, faces: 7 }); } } }
      else if (id === "boots") { for (let x = -L / 2 + 0.2, k = 0; x < L / 2 - 0.15; x += 0.37, k++) { if ((k + i) % 4 === 2) { boot(Q, x - 0.07, y, 0.2, [0x5a3420, 0x2a2220, 0x8a5a30][(k + b) % 3]); boot(Q, x + 0.07, y, 0.2, [0x5a3420, 0x2a2220, 0x8a5a30][(k + b) % 3]); continue; } for (let q = 0; q < Math.floor(clear / 0.135); q++) { const c = [0xb8925e, 0xe6dcc6, 0x7a2e28, 0x3a4a44][Math.floor(B.h(k * 3, q + salt, 0x615) * 4)]; Q.box(x, y + q * 0.135, 0.2, 0.34, 0.1, 0.3, c); Q.box(x, y + q * 0.135 + 0.098, 0.2, 0.348, 0.03, 0.308, c); Q.box(x, y + q * 0.135 + 0.03, 0.3515, 0.12, 0.045, 0.002, 0xf4eedc); } } }
      else if (id === "cloth" && i % 2) { for (let x = -L / 2 + 0.07, k = 0; x < L / 2 - 0.05; x += 0.125, k++) { const c = CLOTHS[(k * 3 + salt) % CLOTHS.length], r = 0.045 + 0.012 * B.h(k, salt, 0x616); Q.cyl(x, y, 0.22, r, clear - 0.05, c, { seg: 10 }); Q.cyl(x, y + clear - 0.05, 0.22, 0.017, 0.02, 0xc8a878, { seg: 8 }); } }
      else folded(Q, B, L, y, 0.22, clear, salt, id === "cloth" ? CLOTHS : id === "surplus" ? KHAKI : id === "surf" ? CLOTHS : DENIM);
    });
  } };
  // a hat on its stand: a pinched crown, a brim turned up at the sides
  function hat(P, x, y, z, c, stand, yb) {
    if (stand) { P.cyl(x, yb, z, 0.06, 0.012, WALNUT, { seg: 12 }); P.cyl(x, yb + 0.012, z, 0.011, y - yb, WALNUT, { seg: 8 }); }
    P.body([[y, x, z, 0.165, 0.2], [y + 0.006, x, z, 0.17, 0.205], [y + 0.012, x, z, 0.1, 0.12], [y + 0.02, x, z, 0.084, 0.102], [y + 0.075, x, z, 0.078, 0.096], [y + 0.112, x, z, 0.062, 0.088], [y + 0.124, x, z, 0.03, 0.06], [y + 0.118, x, z, 0.001, 0.02]], c, { up: true, seg: phone() ? 10 : 16 });
    P.body([[y + 0.02, x, z, 0.0852, 0.1032], [y + 0.042, x, z, 0.083, 0.101]], 0x2a2220, { up: true, seg: phone() ? 10 : 16 });
  }
  // a boot standing, its toe to you
  function boot(P, x, y, z, c) {
    P.body([[y + 0.1, x, z - 0.055, 0.036, 0.048], [y + 0.17, x, z - 0.06, 0.038, 0.05], [y + 0.26, x, z - 0.062, 0.046, 0.06], [y + 0.262, x, z - 0.062, 0.04, 0.054]], c, { up: true, seg: 8 });
    P.box(x, y, z - 0.09, 0.064, 0.03, 0.06, 0x2a1c14); P.box(x, y + 0.012, z + 0.03, 0.074, 0.014, 0.18, 0x2a1c14); P.box(x, y + 0.026, z - 0.03, 0.07, 0.08, 0.17, c, { shape: "hcyl" }); P.box(x, y + 0.026, z + 0.075, 0.072, 0.052, 0.09, c);
  }
  // the long glass, the fitting bench with its foot rule, a pull for boots
  const longGlass = function (P) { P.box(0, 0.16, 0.02, 0.72, 1.9, 0.035, WALNUT, { mat: "wood" }); P.box(0, 0.22, 0.04, 0.6, 1.78, 0.008, 0xa8b8be); for (const e of [-1, 1]) P.box(e * 0.33, 0.16, 0.042, 0.06, 1.9, 0.014, WALNUT, { mat: "wood" }); P.box(0, 2.06, 0.03, 0.8, 0.07, 0.07, WALNUT, { mat: "wood" }); };
  function fittingBench(P, B) { P.box(0, 0.38, 0.45, 1.3, 0.05, 0.42, WALNUT, { mat: "wood" }); P.box(0, 0.43, 0.45, 1.24, 0.06, 0.38, 0x7a3a28); for (const e of [-1, 1]) { P.box(e * 0.55, 0, 0.45, 0.06, 0.38, 0.36, WALNUT, { mat: "wood" }); P.box(0, 0.14, 0.45, 1.06, 0.05, 0.05, WALNUT, { mat: "wood" }); P.seat && P.seat(e * 0.32, 0.45, 0.49); }
    P.box(0.05, 0.0, 0.92, 0.12, 0.014, 0.32, 0xb8bcc0); P.box(0.05, 0.014, 0.8, 0.12, 0.03, 0.02, 0x2a2d31); P.box(0.05, 0.014, 0.98, 0.13, 0.02, 0.02, 0xa8322c); P.solid(-0.65, 0.65, 0.24, 0.66, 0.5); void B; }
  ROOMS.outfitter = function (B, F, ctx) {
    const C = { wood: ctx.look.cnt.body, body: ctx.look.cnt.body, trim: ctx.look.cnt.trim, mat: "wood" }, id = tradeId(B); backLine(B, F, ctx, ["outfit"], C);
    wallPiece(B, F, ctx, 0.9, 0.7, longGlass, { from: 2.2, low: 0.2, high: 2.0 });
    if (id === "outdoors") { islands(B, F, ctx, camp, 2.3, 2.3, 1); packWall(B, F, ctx); }
    islands(B, F, ctx, function (P) { fittingBench(P, B); }, 1.3, 1.0, 1);
    if (id === "surf") { const n = [0xf2ead6, 0x2f8f9a, 0xe0683a, 0xe8c040]; wallPiece(B, F, ctx, 2.0, 0.55, function (P) { P.box(0, 0, 0.24, 1.9, 0.12, 0.44, PINE, { mat: "wood" }); P.box(0, 1.5, 0.06, 1.9, 0.08, 0.05, PINE, { mat: "wood" }); for (let i = 0; i < 4; i++) { const x = -0.7 + i * 0.47, h = 1.9 + 0.2 * (i % 2); surfboard(P, x, 0.12, 0.2, Math.min(h, B.ceil - B.fy - 0.25), n[i], n[(i + 2) % 4]); } P.solid(-0.95, 0.95, 0, 0.45, 1.9); }, { low: 0.3, high: 2.1 }); }
    walls(B, F, ctx, id === "surf" ? arts("coast", "beer", "clock") : id === "western" || id === "hatter" || id === "boots" ? arts("longhorn", "framed", "clock", "wagon") : id === "surplus" ? arts("flag", "map", "clock") : arts("framed", "coast", "clock"), { pitch: 2.4 });
  };
  // a tent pitched on the shop floor, its flaps tied back on the bag laid out in it, a lantern at the door
  function camp(P) {
    const W2 = 0.82, H = 1.22, Z0 = 0.2, Z1 = 2.15, can = 0xc8812e, dk = 0x9a5f1e, web = 0x2a2c30, t = 0.012;
    P.box(0, 0, 1.18, 2.2, 0.03, 2.2, 0x5f7a45, { mat: "carpet" }); P.box(0, 0.03, (Z0 + Z1) / 2, 2 * W2, 0.008, Z1 - Z0, 0x4a4e44);
    const at = function (f) { return W2 * (1 - f) - 0.035 * Math.sin(Math.PI * f); };       // (the wall hangs in a little between ridge and peg)
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) P.bar(e * at(i / 4), 0.04 + H * i / 4, (Z0 + Z1) / 2, e * at((i + 1) / 4), 0.04 + H * (i + 1) / 4, (Z0 + Z1) / 2, t, i ? can : dk, { w: Z1 - Z0 });
    for (const z of [Z0, Z1]) { P.bar(0, 0.03, z, 0, H + 0.12, z, 0.011, 0xc4c9ce); for (const e of [-1, 1]) P.bar(0, H + 0.06, z, e * 0.5, 0.03, z + (z > 1 ? 0.12 : -0.12), 0.003, 0xe6e0cc); } P.bar(0, H + 0.045, Z0, 0, H + 0.045, Z1, 0.012, web);
    for (let i = 0; i < 12; i++) P.box(0, 0.04 + H * i / 12, Z0 + 0.02, 2 * at((i + 1) / 12) - 0.02, H / 12, 0.012, i > 2 ? can : dk);                      // the back wall
    for (const e of [-1, 1]) P.bar(e * (W2 - 0.08), 0.1, Z1 + 0.01, e * 0.1, H - 0.05, Z1 + 0.01, 0.05, dk);                                                        // the flaps, rolled and tied to the poles
    P.box(0.3, 0.04, 1.25, 0.56, 0.05, 1.5, 0x2f4f6e); P.box(0.3, 0.09, 1.3, 0.5, 0.04, 1.36, 0x3a5f82); P.box(0.3, 0.13, 0.72, 0.46, 0.05, 0.26, 0xb8402f);
    P.cyl(-0.62, 0.03, 2.05, 0.07, 0.06, 0xb52c24, { seg: 12 }); P.cyl(-0.62, 0.09, 2.05, 0.04, 0.1, 0xf4e6b4, { seg: 12, glow: true }); P.cyl(-0.62, 0.19, 2.05, 0.045, 0.05, 0x861d18, { seg: 12 });
    P.solid(-W2, W2, Z0, Z1, H);
  }
  // packs on their pegs, snowshoes and paddles between them
  function packWall(B, F, ctx) {
    wallPiece(B, F, ctx, 2.2, 0.4, function (P) {
      P.box(0, 0.55, 0.012, 2.2, 1.65, 0.02, 0xb08a5a, { mat: "plank" }); P.box(0, 1.98, 0.035, 2.1, 0.05, 0.03, 0x6a4a2a, { mat: "wood" }); P.box(0, 1.2, 0.035, 2.1, 0.05, 0.03, 0x6a4a2a, { mat: "wood" });
      const C = [0x5c6a43, 0xa8402c, 0x2f4f6e, 0xc8812e]; for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { const x = -0.81 + i * 0.54, y = 0.66 + r * 0.78, c = C[(i + r * 2) % 4], d = (((c >> 16) * 0.7) << 16) | ((((c >> 8) & 255) * 0.7) << 8) | ((c & 255) * 0.7);
        P.box(x, y, 0.15, 0.3, 0.44, 0.17, c); P.box(x, y + 0.4, 0.155, 0.315, 0.07, 0.19, d); P.box(x, y + 0.04, 0.265, 0.2, 0.18, 0.07, d); for (const e of [-1, 1]) P.box(x + e * 0.07, y + 0.22, 0.241, 0.02, 0.2, 0.012, 0x7a4a28); P.rod(x, y + 0.5, 0.15, 0.36, 0.05, "x", C[(i + r + 1) % 4], 10); P.box(x, y + 0.5, 0.05, 0.03, 0.06, 0.09, 0x6a4a2a, { mat: "wood" }); }
      P.solid(-1.1, 1.1, 0, 0.32, 2.0);
    }, { from: 2.0, low: 0.4, high: 2.2 });
  }
  function surfboard(P, x, y, z, h, c, stripe) { const L = []; for (let i = 0; i <= 8; i++) { const t = i / 8, w = 0.255 * Math.pow(Math.sin(Math.PI * (0.06 + t * 0.9)), 0.55); L.push([y + t * h, x, z - 0.05 + 0.09 * t * t, i === 8 ? 0.01 : w, i === 0 || i === 8 ? 0.006 : 0.03]); } P.body(L, c, { up: true, seg: 10 }); P.bar(x, y + 0.1, z - 0.018, x, y + h * 0.55, z + 0.008, 0.005, stripe, { w: 0.03 }); P.bar(x, y + h * 0.55, z + 0.008, x, y + h * 0.93, z + 0.053, 0.005, stripe, { w: 0.03 }); }
  // the powderman's store: a steel day box with its placards, reels of cord, a plunger
  BACK.magazine = { w: 2.0, d: 0.62, draw: function (B, F, P, w) {
    const O = 0xc8562a; P.box(0, 0, 0.3, w, 0.08, 0.56, 0x2a2d31); P.box(0, 0.08, 0.3, w, 1.12, 0.56, O); P.box(0, 1.2, 0.3, w + 0.03, 0.04, 0.6, O); for (const e of [-1, 1]) { P.box(e * w / 4, 0.13, 0.586, w / 2 - 0.03, 1.02, 0.014, 0xd0602e); for (const y of [0.3, 0.94]) P.cyl(e * (w / 2 - 0.02), y, 0.6, 0.014, 0.12, 0x3a3e42, { seg: 8 }); P.box(e * 0.07, 0.6, 0.606, 0.05, 0.14, 0.03, 0x8a9094); P.cyl(e * 0.07, 0.56, 0.62, 0.018, 0.05, BRASS, { seg: 8 }); }
    if (hallPage()) for (const e of [-1, 1]) P.sheet(e * w / 4, 0.86, 0.594, Math.min(0.52, w / 2 - 0.2), 0.3, "hallpage", HUV.danger);
    for (let i = 0; i < 3; i++) { const x = -w / 2 + 0.24 + i * 0.32; for (const e of [-1, 1]) P.rod(x + e * 0.07, 1.36, 0.28, 0.012, 0.12, "x", 0x8a6440, 14); P.rod(x, 1.36, 0.28, 0.13, 0.085, "x", [0xd8a020, 0xc03828, 0xe6dcc4][i], 12); }
    P.box(w / 2 - 0.28, 1.24, 0.28, 0.2, 0.26, 0.2, 0x7a4e2c, { mat: "wood" }); P.cyl(w / 2 - 0.28, 1.5, 0.28, 0.012, 0.14, CHROME, { seg: 8 }); P.rod(w / 2 - 0.28, 1.64, 0.28, 0.2, 0.014, "x", 0x2a2422, 8); for (const e of [-1, 1]) P.cyl(w / 2 - 0.28 + e * 0.06, 1.5, 0.22, 0.012, 0.02, BRASS, { seg: 8 });
    P.solid(-w / 2, w / 2, 0, 0.6, 1.24);
  } };
  const firePails = function (P) { P.box(0, 1.5, 0.02, 1.1, 0.09, 0.03, 0x5a4632, { mat: "wood" }); for (let i = 0; i < 3; i++) { const x = -0.36 + i * 0.36; P.box(x, 1.53, 0.05, 0.02, 0.02, 0.06, 0x3a3e42); P.cyl(x, 1.14, 0.16, 0.1, 0.24, 0xb8281e, { seg: 12, taper: 1.35 }); P.cyl(x, 1.37, 0.16, 0.128, 0.004, 0xc8b488, { seg: 12 }); for (const e of [-1, 1]) P.bar(x + e * 0.13, 1.38, 0.16, x, 1.53, 0.08, 0.006, 0x3a3e42); } };
  ROOMS.blasting = function (B, F, ctx) {
    const C = { wood: 0x7a5a3a, body: 0x8a6844, trim: 0x4a4e52, mat: "wood" }; backLine(B, F, ctx, ["magazine", "tools"], C);
    islands(B, F, ctx, function (P, n) { const h = [0.34, 0.68][n % 2]; for (let k = 0; k * 0.34 < h; k++) for (const e of [-1, 1]) { const y = k * 0.34; P.box(e * 0.36, y, 0.42, 0.66, 0.31, 0.48, 0xc09a68, { mat: "wood" }); for (const q of [0.03, 0.24]) P.box(e * 0.36, y + q, 0.42, 0.672, 0.045, 0.492, 0xa8824e, { mat: "wood" }); P.sheet(e * 0.36, y + 0.157, 0.664, 0.3, 0.12, "hallpage", HUV.danger); } P.solid(-0.7, 0.7, 0.17, 0.67, h); }, 1.4, 0.8, 3);
    barrels(B, F, ctx); hallPage(); walls(B, F, ctx, [hung("danger", 1.75, 0.8, 0.48, 0x2a2826), firePails, ART.clock, function (P) { if (page()) P.sheet(0, 1.75, 0.003, 0.4, 0.4, "shoppage", UVR.nosmoke); }], { pitch: 2.0 });
  };
  /* THE BONDSMAN. Nothing is for sale: a counter where the family waits, his desk with two chairs across from it, the files of
     everybody he has out, the safe the collateral goes in, and a wall of the ones who did not come to court. */
  BACK.safe = { w: 0.95, d: 0.72, draw: function (B, F, P) {
    const G = 0x2f3a36; P.box(0, 0, 0.35, 0.86, 0.08, 0.62, 0x1c1f22); P.box(0, 0.08, 0.35, 0.84, 1.24, 0.64, G); P.box(0, 0.14, 0.676, 0.72, 1.1, 0.03, 0x3a4742); P.box(0, 0.2, 0.693, 0.6, 0.98, 0.006, G); for (const y of [0.32, 0.98]) P.cyl(-0.38, y, 0.69, 0.022, 0.16, 0x8a9094, { seg: 10 });
    P.rod(0.08, 0.82, 0.71, 0.03, 0.06, "z", CHROME, 18); P.rod(0.08, 0.82, 0.728, 0.012, 0.035, "z", 0x1a1c1e, 14); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + 0.4; P.bar(0.08 - Math.cos(a) * 0.1, 0.56 - Math.sin(a) * 0.1, 0.75, 0.08 + Math.cos(a) * 0.1, 0.56 + Math.sin(a) * 0.1, 0.75, 0.016, CHROME); } P.rod(0.08, 0.56, 0.72, 0.07, 0.016, "z", CHROME, 10); P.box(0, 1.08, 0.698, 0.3, 0.05, 0.004, BRASS); P.solid(-0.43, 0.43, 0.02, 0.72, 1.32);
    for (let k = 0; k < 4; k++) P.box(-0.1 + (k % 2) * 0.02, 1.32 + k * 0.035, 0.34, 0.33, 0.03, 0.26, [0xd8c89a, 0xc8b27a, 0xe6dcc0, 0xb89a68][k]);
  } };
  ROOMS.bail = function (B, F, ctx) {
    const seats = [], C = { body: 0x6e4a30, mat: "wood", wood: 0x6e4a30, trim: 0x4a3222, top: 0x3e2a1e, topMat: "wood" }, CH = { frameCol: 0x4a3222, tone: { wood: 0x5a3c28, cloth: 0x6a2a26 } }; backLine(B, F, ctx, ["safe", "files"], C); hallPage(); page();
    if (ctx.K) { const P = Piece(B, F, ctx.K.cLat, ctx.Bi, 0, -1), H = B.ceil - B.fy; if (H > 2.62 && !(ctx.win && ctx.win(ctx.K.cLat - 0.8, ctx.K.cLat + 0.8, B.fy + 1.9, B.fy + 2.5))) hung("bail", 2.2, 1.5, 0.56, 0x2a2622)(P); }
    // the desk stands out from the wall, he sits behind it, the two chairs across from him
    let done = 0; islands(B, F, ctx, function (P) { const at = function (x, z) { return [F.x(P.u(x, z), P.v(x, z)), F.z(P.u(x, z), P.v(x, z))]; }, away = F.yaw(0, 1), face = F.yaw(0, -1), d = at(0, 1.25), top = B.furn("desk", d[0], d[1], face, { len: 1.6, deep: 0.8 }), y = ((top && top.topY) || (B.fy + 0.75)) - B.fy;
      const b = at(0, 0.5); TR.furnSeats(B, B.furn("taskChair", b[0], b[1], face, {})); for (const e of [-1, 1]) { const c = at(e * 0.42, 2.05), q = TR.furnSeats(B, B.furn("chair", c[0], c[1], away, CH)); if (q.length) seats.push(q); }
      P.box(-0.5, y, 1.2, 0.24, 0.05, 0.32, 0xd8c89a); P.box(-0.5, y + 0.05, 1.21, 0.23, 0.03, 0.31, 0xe6dcc0); P.box(0.1, y, 1.1, 0.22, 0.003, 0.3, 0xf8f6ee); P.box(0.55, y, 1.15, 0.2, 0.05, 0.2, 0x1c1e21); P.rod(0.55, y + 0.07, 1.15, 0.21, 0.02, "x", 0x1c1e21, 8); P.cyl(0.32, y, 1.0, 0.035, 0.09, 0xf0ece0, { seg: 10 }); P.box(-0.05, y, 1.55, 0.34, 0.05, 0.05, BRASS); done++; }, 1.8, 2.5, 2); void done;
    waitRow(B, F, ctx, 3, CH, seats);
    walls(B, F, ctx, [ART.wanted, hung("lineup", 1.7, 0.96, 0.64, 0x4a3222), ART.notice, hung("terms", 1.62, 0.54, 0.72, 0x2a2622), ART.wanted, ART.clock], { pitch: 1.45 }); people(B, seats, 1);
  };

  /* ------------------------------------------------------------- THE PUBLIC HALLS
     What their walls, ceilings and lamps are made of; the rooms themselves are city/civic_rooms.js, downtown_rooms.js, civic_upper.js. */
  const HALLLAMP = { kind: "globe", module: 3.4, r: 5.4, i: 0.5, color: 0xffeed2, drop: 0.45 }, STONEWALL = { tint: 0xe2dac6, dado: { h: 1.02, mat: "marble", tint: 0xd6cdba, cap: 0xb8a070 }, skirt: 0x4a4238, casing: 0x6a4a30, crown: 0xf0eadc };
  const CIVIC = {
    courthouse: { wall: { tint: 0xded3ba, dado: { h: 1.0, mat: "veneer", tint: 0x8a5a38, cap: 0x5a3822 }, skirt: 0x3a2416, casing: 0x5a3822, crown: 0xf0e8d6 }, ceil: ["plaster", 0xf2ecde, 0xf2ecde], lamp: HALLLAMP },
    library: { wall: { tint: 0xd8ceb4, dado: { h: 1.0, mat: "veneer", tint: 0x9a6c44, cap: 0x5a3c26 }, skirt: 0x3e2a1a, casing: 0x5a3c26, crown: 0xf0e8d6 }, ceil: ["plaster", 0xf0eadc, 0xf0eadc], lamp: HALLLAMP },
    postoffice: { wall: STONEWALL, ceil: ["plaster", 0xf2eee2, 0xf2eee2], lamp: HALLLAMP },
    cityhall: { wall: STONEWALL, ceil: ["plaster", 0xf4efe2, 0xf4efe2], lamp: HALLLAMP },
    federal: { wall: { tint: 0xdedcd4, dado: { h: 1.02, mat: "marble", tint: 0xc4c6ca, cap: 0x2a3a58 }, skirt: 0x2a3038, casing: 0x4a4e56, crown: 0xf2f1ec }, ceil: ["tbar", 0xffffff], lamp: TROFF },
    cityannex: { wall: { tint: 0xe0d8c4, dado: { h: 1.0, mat: "veneer", tint: 0xb48a5e, cap: 0x7a5636 }, skirt: 0x4a3828, casing: 0x7a5636 }, ceil: ["tbar", 0xfaf6ee], lamp: TROFF },
    dmv: { wall: { tint: 0xd8dcd8, dado: { h: 1.0, mat: "flat", tint: 0x8fa3a6, cap: 0xb8beb8 }, skirt: 0x3e484c, casing: 0x8a949a }, ceil: ["tbar", 0xffffff], lamp: TROFF },
    hospital: { wall: { tint: 0xe2e8e4, dado: { h: 0.96, mat: "flat", tint: 0x9dbcc2, cap: 0xc6a878 }, skirt: 0x5e7076, casing: 0xc0a274 }, ceil: ["tbar", 0xffffff], lamp: TROFF },
    firestation: { wall: { tint: 0xe6e0d0, dado: { h: 1.2, mat: "subway", tint: 0xa8322c, cap: 0x7a2420 }, skirt: 0x2a2c30, casing: 0x7a2420 }, ceil: ["open", 0xe2e0da], lamp: { kind: "fluoro", module: 3.0, r: 5.6, i: 0.55, len: 1.5 } },
    transit: { wall: { tint: 0xe2e2da, dado: { h: 1.5, mat: "subway", tint: 0xe8ece8, cap: 0x2a5a7a }, skirt: 0x3a4248, casing: 0x5a6268 }, ceil: ["tbar", 0xf4f6f6], lamp: { kind: "strip", module: 3.0, r: 5.4, i: 0.5, len: 1.5 } },
    raceway: { wall: { tint: 0xe2dccb, dado: { h: 1.05, mat: "flat", tint: 0x2f5a3a, cap: 0xc8a23a }, skirt: 0x24302a, casing: 0x4a4e50 }, ceil: ["open", 0xd8d6ce], lamp: { kind: "cone", module: 3.0, r: 5.2, i: 0.5, color: 0xffeccc, shade: 0x2f5a3a, drop: 0.5 } },
    eyewear: { wall: { tint: 0xe8ebe8, skirt: 0xf4f4f0, casing: 0xc09a68 }, ceil: ["plaster", 0xf8f8f5, 0xffffff], lamp: { kind: "can", module: 1.9, r: 4.6, i: 0.44, color: 0xfffaf0 } },
  };
  // the ceiling of one of its rooms; false: a kind with no finish of its own
  function civicCeiling(B, kind, R, o) {
    const L = CIVIC[kind]; if (!L) return false; const W = R.x1 - R.x0, D = R.z1 - R.z0, small = W * D < 16, lamp = o && (o.color != null || o.i != null) && !small ? Object.assign({}, L.lamp, { color: o.color == null ? L.lamp.color : o.color, i: o.i == null ? L.lamp.i : o.i }) : L.lamp;
    ceiling(B, R, { ceil: small && L.ceil[0] === "open" ? ["plaster", 0xf0eee6] : L.ceil, lamp: small ? { kind: L.ceil[0] === "tbar" ? "panel" : "dome", module: 3.2, r: 4.0, i: 0.55, color: lamp.color } : lamp }, []); return true;
  }
  // walls of this storey that stood before it was fitted out are among its walls: those of its tenant's own rooms (games/government.js the council's)...
  function joinRuns(B, list) { for (const r of list) if (r && r.top > B.fy + 1.8 && r.top < B.ceil + 0.3 && B.runs.indexOf(r) < 0) { r.cased = true; B.runs.push(r); } }
  function tenantWalls(B) { if (B.k === 0 && B.lot && CBZ.councilWall) joinRuns(B, [CBZ.councilWall(B.lot)]); }
  // ...and every partition written down with the house (interior_programs.js CBZ.stoodWall)
  function stood(B) { if (CBZ.stoodWalls) joinRuns(B, CBZ.stoodWalls(B.b)); tenantWalls(B); }
  // ...and its walls: the shell's from inside, and both faces of every partition that goes up to the ceiling
  function civicWalls(B, kind) {
    const L = CIVIC[kind]; if (!L || !B.lining) return; stood(B); B.lining(L.wall);
    for (const r of B.runs.slice()) if (r.t > 0.09 && r.top > B.ceil - 0.4) for (const s of [1, -1]) B.lining.run(r, s, r.lo, r.hi, L.wall);
  }

  /* THE HALL OF A PUBLIC BUILDING UNDER ANOTHER PLAN. Somebody holds the building and stands a lobby in it (city/occupy.js: City Hall, in a
     world with bodies to spare for it): the hall's walls stay the building's own. This is the kind it was declared as first, or null. */
  function hallOf(B) { for (const q of B.floor.extra || []) if (q.info && CIVIC[q.info.kind] && (q.prog === "shop" || q.prog === "civicroom")) return q.info.kind; return null; }
  // a finish in the hexes this plan's colours are given in (fitout.js TRUE_COLOUR: a plan not named there gives light, not paint)
  function hexesOf(B, W) {
    if (!W || (CBZ.fitoutTrueColour || {})[B.floor.prog]) return W;
    const c = function (h) { let n = 0; for (const s of [16, 8, 0]) { const v = ((h >> s) & 255) / 255; n |= Math.round(255 * (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))) << s; } return n; }, o = Object.assign({}, W);
    for (const k of ["tint", "skirt", "casing", "crown"]) if (o[k] != null) o[k] = c(o[k]);
    if (o.dado) { o.dado = Object.assign({}, o.dado); for (const k of ["tint", "cap"]) if (o.dado[k] != null) o.dado[k] = c(o.dado[k]); }
    return o;
  }

  /* THE WALLS OF A FLOOR OF ROOMS: the shell's from inside, and both faces of every partition, each in the finish of the room it
     faces, W wherever it faces none of them. S the shell's inner faces; a room { x0, x1, z0, z1, wall: its finish (null: whoever stood
     the room has done its walls), part: the finish of its partitions where that is another, near: how far past its edge it still is }.
     T how thick the partitions are; short: a stretch no longer than that which faces no room lies inside a crossing partition. */
  function roomWalls(B, S, W, rooms, T, short) {
    if (!B.lining) return; T = T || 0.12;
    const at = function (x, z) { for (const r of rooms) { const m = r.near || 0; if (x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return r; } return null; };
    const part = function (r) { return !r ? W : r.part === undefined ? r.wall : r.part; };
    B.lining(Object.assign({ skip: rooms.map(function (r) { return { x0: r.x0 - 0.02, x1: r.x1 + 0.02, z0: r.z0 - 0.02, z1: r.z1 + 0.02 }; }) }, W));
    const bare = rooms.filter(function (r) { return r.wall === null; });
    for (const r of rooms) {
      const fin = r.wall; if (!fin) continue;
      for (const f of [["0", S.z0, "z0", "x"], ["1", S.z1, "z1", "x"], ["2", S.x0, "x0", "z"], ["3", S.x1, "x1", "z"]]) {
        if (Math.abs(r[f[2]] - f[1]) > 0.15) continue;
        const skip = f[3] === "x" ? [{ x0: -999, x1: r.x0 - 0.001, z0: -999, z1: 999 }, { x0: r.x1 + 0.001, x1: 999, z0: -999, z1: 999 }] : [{ z0: -999, z1: r.z0 - 0.001, x0: -999, x1: 999 }, { z0: r.z1 + 0.001, z1: 999, x0: -999, x1: 999 }];
        B.lining(Object.assign({ sides: f[0], skip: skip.concat(bare) }, fin));
      }
      B.lining.core(Object.assign({ only: r }, fin));
    }
    // a partition's face belongs to the room a point just off it stands in
    for (const q of B.runs) for (const side of [1, -1]) {
      const c = q.at + side * (q.t / 2 + 0.2), pts = [q.lo, q.hi];
      if (q.axis === "x" ? (c < S.z0 || c > S.z1) : (c < S.x0 || c > S.x1)) continue;
      for (const r of rooms) for (const e of q.axis === "x" ? [r.x0, r.x1] : [r.z0, r.z1]) for (const k of [e, e - T, e + T]) if (k > q.lo + 0.02 && k < q.hi - 0.02) pts.push(k);
      pts.sort(function (a, d) { return a - d; });
      const of = function (i) { const m = (pts[i] + pts[i + 1]) / 2, r = q.axis === "x" ? at(m, c) : at(c, m); return short && !r && pts[i + 1] - pts[i] < short ? undefined : part(r); };      // (undefined: the head of a cross wall, or a corner: as the wall beside it)
      let from = null, cur = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        let fin = of(i); if (fin === undefined) { fin = cur; for (let j = i + 1; !fin && j + 1 < pts.length; j++) fin = of(j) || null; }
        if (fin !== cur) { if (cur) B.lining.run(q, side, from, pts[i], cur); from = pts[i]; cur = fin; }
      }
      if (cur) B.lining.run(q, side, from, q.hi, cur);
    }
  }

  /* A STOREY OF A SEAT OF GOVERNMENT, FINISHED FROM ITS PLAN'S OWN BOOK (city/interior_programs.js: the legislature, City Hall, the
     Governor's house, the agencies; city/gov_rooms.js, gov_federal.js). What stands there from the start is the walls, the doors and the
     furniture; the book says what each room's floor is, where its rug lies, which finish its walls wear and what of its joinery is
     timber or stone, and all of it is laid here when the storey is fitted out:

       rooms   ceilings { x0, z0, x1, z1, tint, m, y }  (top: where hung ceilings stop the walls)      lights  { x, z, r, i }
       floors  { x0, z0, x1, z1, k }   k a name in LAID, or a colour: that stone. A later one lies in an earlier one's place
       rugs    { x0, z0, x1, z1, field, border, bw }
       looks   { x0, z0, x1, z1, k }   k a name in WALLS (null: no finish there); wall the name for everywhere else
       runs    the partitions, as B.runs       wears   boxes { m, t, x, y, z, w, h, d, yaw, f } a finish over what stands
       rounds  columns { x, z, y, h, r }, rings { x, z, r0, r1 } in the floor (with y0, y1: a beam), stars { x, z, half }
       cases   bookcases { x, z, nx, nz, w, h } by the middle of their backs       furn  pieces { n, x, z, yaw, o } of city/furniture.js
       pics    paintings { x, y, z, nx, nz, w, h, f, home } by the middle of their backs, w by h over the frame (f: a plain one of dark wood)
       marks   what is put up in a corridor { k, x, z, nx, nz, n }, k a name in MARKS or ART (n: the words by a door)
       sets    built pieces { k, x, z, nx, nz, … } of a country house, k a name in SETS
       ground  the floor between all of them */
  const BOARD = 0x7c4e30, BOARDD = 0x4e3220, HALLWALL = { tint: 0xe4dbc6, dado: { h: 1.1, mat: "marble", tint: 0xd2c8b6, cap: 0xb09a72 }, skirt: 0x4e463c, skirtH: 0.16, casing: 0x62432c, crown: 0xf2ecdd, crownH: 0.17 };
  const joinery = function (tint, h) { return { tint: tint, dado: { h: h || 1.0, mat: "veneer", tint: BOARD, cap: BOARDD }, skirt: 0x3c2618, skirtH: 0.15, casing: 0x5a3a24, crown: 0xf0e9d8, crownH: 0.15 }; };
  const painted = function (tint) { return { tint: tint, dado: { h: 0.9, mat: "plaster", tint: 0xeee9dc, cap: 0xf3efe5 }, skirt: 0xf1ede3, skirtH: 0.16, casing: 0xf3efe5, crown: 0xf6f3ea, crownH: 0.14 }; };
  const WALLS = {
    hall: HALLWALL, office: joinery(0xd9d2be), clerks: joinery(0xddd8c8, 0.9), library: joinery(0xb7bd9f), hearing: joinery(0xd6c9a8, 1.1), leader: joinery(0xbcc4b2, 1.1),
    senate: joinery(0xd8c6a2, 1.1), assembly: joinery(0xc9cdb2, 1.1), drawing: painted(0xc9d2c4), dining: painted(0xc98f7c), study: joinery(0x9fae9a), bedroom: painted(0xd3d9dc), sitting: painted(0xe0d3b4), house: painted(0xe6dec8),
    bath: { tint: 0xe4e8e4, dado: { h: 1.5, mat: "subway", tint: 0xf2f4f2, cap: 0xdfe3e0 }, casing: 0xf3efe5 }, service: { tint: 0xe2dfd4, skirt: 0x6a665e, casing: 0x8a7a64 },
    agency: { tint: 0xdedcd4, dado: { h: 1.02, mat: "marble", tint: 0xc4c6ca, cap: 0x2a3a58 }, skirt: 0x2a3038, skirtH: 0.13, casing: 0x4a4e56, crown: 0xf2f1ec, crownH: 0.1 },
    desk: { tint: 0xdcdcd6, dado: { h: 0.92, mat: "plaster", tint: 0xa9b3bb, cap: 0x5a636c }, skirt: 0x2e343b, casing: 0x4a4e56 },
    director: { tint: 0xd2cfc2, dado: { h: 1.05, mat: "veneer", tint: 0x6e4830, cap: 0x3c271a }, skirt: 0x2e1f16, skirtH: 0.14, casing: 0x4a3020, crown: 0xf0ede4, crownH: 0.12 },
    plant: { tint: 0xd0d0ca, skirt: 0x54585c, casing: 0x54585c },
    // the country houses: oak to the shoulder; limewash over a band of fired tile; plain plaster and pale oak
    manor: { tint: 0xd6c7a4, dado: { h: 1.25, mat: "veneer", tint: 0x74482c, cap: 0x3e281a }, skirt: 0x2e1f16, skirtH: 0.16, casing: 0x4a3020, crown: 0x5a3c26, crownH: 0.13 },
    hacienda: { tint: 0xefe6d4, dado: { h: 0.92, mat: "plaster", tint: 0xbf7350, cap: 0x7d4630 }, skirt: 0x6e3c28, skirtH: 0.12, casing: 0x4f3220 },
    villa: { tint: 0xe9e4d9, skirt: 0xa98258, skirtH: 0.1, casing: 0xb08a5e },
  };
  // a wide doorway of a public building has a wide architrave, deep enough for the rail and the skirting to die into it
  for (const k in WALLS) { const W = WALLS[k]; W.cased = true; W.casingW = k === "desk" || k === "plant" || k === "service" ? 0.08 : 0.12; W.casingD = 0.05; }
  const LAID = {
    marble: { m: "marble", t: 0xe7e0d0, band: [0.34, 0x8d8270] }, ground: { m: "marble", t: 0xdad2c1 }, cabochon: { m: "cabochon", t: 0xf0e8d8, band: [0.3, 0x6f6a5c] }, lozenge: { m: "lozenge", t: 0xf2ece0, band: [0.3, 0x6f6a5c] },
    parquet: { m: "parquet", t: 0xf2e6d6, band: [0.2, 0xa88664] }, tile: { m: "tile", t: 0xf6f6f2 }, terrazzo: { m: "terrazzo", t: 0xe6e5e0 }, corridor: { m: "terrazzo", t: 0xe6e5e0, band: [0.26, 0x7c8690] }, vinyl: { m: "vinyl", t: 0xdcdad0 }, boards: { m: "wood", t: 0xd0bba0 }, cotto: { m: "quarry", t: 0xffeedd }, concrete: { m: "concrete", t: 0xc6c6c2 }, rubber: { m: "rubber", t: 0xffffff },
    // wall to wall, a small figure woven through it
    blue: { m: "carpet", t: 0x4d6596, fig: 0xa8976a }, red: { m: "carpet", t: 0x94403e, fig: 0xb39a62 }, green: { m: "carpet", t: 0x4a7558, fig: 0xaa9c68 }, sand: { m: "carpet", t: 0xb0a080, fig: 0x8a7350 }, grey: { m: "carpet", t: 0x7c8a9c, fig: 0x9aa4b0 }, navy: { m: "carpet", t: 0x46587c, fig: 0x8c97a8 },
  };
  function hexMix(a, b, t) { const q = function (s) { return Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); }; return q(16) << 16 | q(8) << 8 | q(0); }
  const meets = function (a, b) { return a.x0 < b.x1 - 0.001 && a.x1 > b.x0 + 0.001 && a.z0 < b.z1 - 0.001 && a.z1 > b.z0 + 0.001; };
  // the figure of a carpet: a lozenge at every step of the weave and a dot between them, only where the piece has room for it
  function figure(B, key, pieces, y, col, step, grow) {
    const k = grow || 1, P = [], x0 = Math.min.apply(null, pieces.map(function (p) { return p.x0; })), z0 = Math.min.apply(null, pieces.map(function (p) { return p.z0; })), x1 = Math.max.apply(null, pieces.map(function (p) { return p.x1; })), z1 = Math.max.apply(null, pieces.map(function (p) { return p.z1; }));
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
    const put = function (x, z, r) { if (pieces.some(function (p) { return x - r > p.x0 && x + r < p.x1 && z - r > p.z0 && z + r < p.z1; })) P.push(x, z, r); };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { put(x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz, 0.085 * k); if (i && j) put(x0 + i * dx, z0 + j * dz, 0.045 * k); }
    if (!P.length) return;
    const bk = B.bucket(key), c = B.paint(col), sc = (CBZ.FITOUT_TEX_SCALE || {})[key] || 2;
    const fn = function () {
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], z = P[i + 1], r = P[i + 2], n = bk.pos.length / 3;
        for (const q of [[x, z - r], [x - r, z], [x, z + r], [x + r, z]]) { bk.pos.push(q[0], y, q[1]); bk.nor.push(0, 1, 0); bk.col.push(c[0], c[1], c[2]); bk.uv.push((q[0] + B.ox) / sc, -(q[1] + B.oz) / sc); }
        bk.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }; fn.w = P.length / 3 * 2; fn.s = 9; B.later.push(fn);
  }
  // a rug: a bound edge, the border, a pale guard line, the field with its figure. It lies on the floor, a finger thick
  function carpetOf(B, R, H) {
    const y = B.fy + 0.012, deep = function (c) { return hexMix(c, 0x1a1410, 0.18); }, field = deep(R.field), edge = deep(R.border), line = hexMix(R.border, 0xf0e6cc, 0.55), dark = hexMix(field, 0x120c0a, 0.45), cell = phone() ? 1.7 : 1.2, open = { holes: H, cell: cell }, fine = { holes: H, cell: phone() ? 3.4 : 1.2 }, grow = Math.max(1, Math.min(1.7, Math.sqrt((R.x1 - R.x0) * (R.z1 - R.z0) / 32)));
    let q = { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1 };
    const ring = function (w, c) {
      const i = { x0: q.x0 + w, x1: q.x1 - w, z0: q.z0 + w, z1: q.z1 - w }; if (i.x1 - i.x0 < 0.2 || i.z1 - i.z0 < 0.2) return;
      const long = w < 0.1 ? fine : open;
      B.plane(q.x0, q.z0, q.x1, i.z0, y, "rug", c, long); B.plane(q.x0, i.z1, q.x1, q.z1, y, "rug", c, long); B.plane(q.x0, i.z0, i.x0, i.z1, y, "rug", c, long); B.plane(i.x1, i.z0, q.x1, i.z1, y, "rug", c, long); q = i;
    };
    const w = Math.max(0.08, R.bw == null ? 0.3 : R.bw); ring(0.035, dark); ring(w * 0.72, edge); ring(0.03, line); ring(w * 0.2, dark); ring(0.02, line);
    const pcs = B.cut(q.x0, q.z0, q.x1, q.z1, H); for (const p of pcs) B.plane(p.x0, p.z0, p.x1, p.z1, y, "rug", field, { holes: [], cell: cell });
    if (q.x1 - q.x0 > 1 && q.z1 - q.z0 > 1) figure(B, "rug", pcs, y + 0.002, hexMix(field, R.border, 0.62), (phone() ? 1.1 : 0.72) * grow, grow);
    if (!H.some(function (h) { return meets(h, R); })) B.box((R.x0 + R.x1) / 2, y - 0.006, (R.z0 + R.z1) / 2, R.x1 - R.x0, 0.012, R.z1 - R.z0, dark, { mat: "rug", faces: 51, free: true });
  }
  /* the partitions as whole walls. A plan files a wall room by room, and each piece stops in the middle of the one it meets: pieces in
     one line become one (the hand's breadth between them, where a cross wall stands behind, showed bare down a whole corridor), and an
     end that turns a corner goes on to the other wall's far face, so the corner is closed from outside. */
  function joined(list, S) {
    const near = function (a, b, d) { return Math.abs(a - b) < d; }, out = [];
    const L = list.map(function (r) { return { axis: r.axis, at: r.at, t: r.t, lo: r.lo, hi: r.hi, gaps: (r.gaps || []).slice(), top: r.top }; }).sort(function (a, b) { return a.lo - b.lo; });
    for (const r of L) {
      const q = out.find(function (o) { return o.axis === r.axis && near(o.at, r.at, 0.02) && near(o.t, r.t, 0.01) && near(o.top, r.top, 0.05) && r.lo - o.hi < r.t * 1.8; });
      if (q) { q.hi = Math.max(q.hi, r.hi); q.gaps = q.gaps.concat(r.gaps); } else out.push(r);
    }
    for (const r of out) r.end = [r.lo, r.hi];
    for (const r of out) for (const s of [0, 1]) {
      const e = r.end[s], X = r.axis === "x"; if (near(e, X ? (s ? S.x1 : S.x0) : (s ? S.z1 : S.z0), 0.2)) continue;
      const w = out.find(function (q) { return q.axis !== r.axis && near(q.at, e, q.t * 0.8) && r.at > q.end[0] - q.t && r.at < q.end[1] + q.t; });
      if (w) { const to = w.at + (s ? 1 : -1) * (w.t / 2); if (s) r.hi = Math.max(r.hi, to); else r.lo = Math.min(r.lo, to); }
    }
    return out;
  }
  // the k-th painting of a storey: a gilt frame with a darker slip inside it, the picture, a brass lamp over it
  function painting(B, p, k) {
    const FP = CBZ.fitoutProps, FK = CBZ.forms, CP = CBZ.cityPictures, f = FP.pen(B, p.x, p.z, Math.atan2(p.nx, p.nz), { y: 0, free: true }), R = p.f ? 0.045 : Math.min(0.11, p.w * 0.085), w = p.w - 2 * R - 0.03, h = p.h - 2 * R - 0.03, L = Math.min(0.8, p.w * 0.5), top = p.y + p.h / 2;
    f.form(FK.panel(p.w, p.h, 0.07, { rail: R, deep: 0.04, bev: R * 0.55, open: true }), 0, p.y, 0.016, p.f ? 0x4a3324 : 0xc39a4c, p.f ? { mat: "grain" } : undefined);
    for (const e of [-1, 1]) { f(e * (w / 2 + 0.008), p.y, 0.036, 0.022, h + 0.034, 0.012, 0x7d5c2a, { faces: 16 | (e < 0 ? 1 : 2) }); f(0, p.y + e * (h / 2 + 0.008), 0.036, w, 0.022, 0.012, 0x7d5c2a, { faces: 16 }); }
    if (!B.decalWall(CP.id, p.x + p.nx * 0.028, p.y, p.z + p.nz * 0.028, w, h, p.nx, p.nz, phone() ? 1.2 : 0.6, CP.hang(k, w, h))) f(0, p.y, 0.026, w, h, 0.008, 0x3a3026, { faces: 16 });
    if (p.f) return;
    f(0, top + 0.055, 0.08, 0.02, 0.02, 0.15, 0xb8914a, { faces: 55 }); f(0, top + 0.07, 0.165, L, 0.035, 0.06, 0xb8914a); f(0, top + 0.05, 0.165, L - 0.04, 0.006, 0.042, 0xfff0cc, { glow: true, faces: 8 });
  }
  /* THE BUILT PIECES OF A COUNTRY HOUSE: the penthouse's bar, billiards, piano and bookcases (city/penthouse.js), the homes' own hearth
     (city/fitout_parts.js). (s.x, s.z) the middle of its back or of itself, yaw the way it faces, s.h the house's timber. */
  // the grid of the building itself as a room's frame (u = x, v = z), for a piece whose place is known
  const GRID = { ax: 1, az: 0, nx: 0, nz: 1, x: function (u) { return u; }, z: function (u, v) { return v; }, rect: function (x0, z0, x1, z1) { return { x0: x0, z0: z0, x1: x1, z1: z1 }; }, box: function (Q, u, v, yb, du, h, dv, col, o) { return Q.box(u, yb + h / 2, v, du, h, dv, col, o); } };
  /* WHAT IS PUT UP IN A PUBLIC CORRIDOR beside what hangs in the other rooms (ART): the name by a door, a fire point, a seal. */
  const MARKS = {
    sign: function (P, m) { const U = signUV(m.n); if (!U) return; P.box(0, 1.56, 0.007, 0.36, 0.125, 0.014, 0x9a9ea2, { faces: P.sides(31) }); P.sheet(0, 1.6225, 0.0155, 0.34, 0.105, "signpage", U); },
    fire: function (P) { P.box(0, 1.1, 0.008, 0.34, 0.66, 0.014, 0xe9e6de, { faces: P.sides(31) }); fireBottle(P, 0); if (page()) P.sheet(0, 1.55, 0.0165, 0.24, 0.24, "shoppage", UVR.pull); },
    wanted: function (P) { if (page()) for (const e of [-1, 1]) { P.box(e * 0.26, 1.4, 0.01, 0.42, 0.56, 0.02, 0x2a2622, { faces: P.sides(31) }); P.sheet(e * 0.26, 1.68, 0.0215, 0.37, 0.5, "shoppage", e < 0 ? UVR.wanted : UVR.wanted2); } },
    // an office's board: its own notices, not the corner shop's (ART.notice)
    notice: function (P) {
      cork(P); if (!hallPage()) return;
      [["memo", -0.49, 1.8, 0.24], ["rota", -0.13, 1.84, 0.4], ["assembly", 0.27, 1.78, 0.25], ["badge", 0.52, 1.72, 0.2], ["canteen", -0.44, 1.38, 0.34], ["memo", -0.08, 1.44, 0.21], ["spill", 0.2, 1.39, 0.23]].forEach(function (q, i) {
        const c = HCELL[q[0]], h = q[3] * c[3] / c[2]; P.sheet(q[1], q[2], 0.0262 + i * 0.0004, q[3], h, "hallpage", HUV[q[0]]); P.box(q[1], q[2] + h / 2 - 0.02, 0.03, 0.016, 0.016, 0.01, i % 2 ? 0xc03028 : 0x2f6ab0);
      });
    },
    // a bronze seal on a stone wall: two rings, a field, a star standing on it
    seal: function (P, m, B, yaw) {
      const FP = CBZ.fitoutProps, FK = CBZ.forms, R = m.r, f = FP.pen(B, m.x, m.z, yaw, { free: true }), y = m.y, n = phone() ? 28 : 44, BZ = 0x8a6a35, disc = function (z, dia, d, c) { f.put({ form: FK.pose(FK.shape({ cyl: 1, seg: n }, dia, d, dia), Math.PI / 2, 0, 0) }, 0, y, z, 1, 1, 1, c, { mat: "paint" }); };
      disc(0.02, 2 * R, 0.04, BZ); disc(0.032, 1.84 * R, 0.04, 0x1f2c48); disc(0.038, 1.36 * R, 0.04, BZ); disc(0.046, 1.28 * R, 0.04, 0x2a3a5c);
      f.form(FK.sheet("star5", 10, 1, function (u, v) { const i = Math.round(u * 10), a = Math.PI / 2 - i * Math.PI / 5, q = (i % 2 ? 0.2 : 0.52) * v; return [Math.cos(a) * q, Math.sin(a) * q, 0.05 * (1 - v)]; }), 0, y, 0.068, 0xd0a24a, { mat: "paint" });
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; f.put({ form: FK.pose(FK.shape({ cyl: 1, seg: 5 }, 0.07 * R, 0.014, 0.07 * R), Math.PI / 2, 0, 0) }, Math.cos(a) * 0.8 * R, y + Math.sin(a) * 0.8 * R, 0.056, 1, 1, 1, 0xd0a24a, { mat: "paint" }); }
    },
  };
  const ATCORE = { free: true }, SETS = {      // (the stair's own wall is a wall to stand against)
    fire: function (B, s, yaw) {
      const FP = CBZ.fitoutProps, T = FP.things, f = FP.pen(B, s.x, s.z, yaw).at(0, 0.012), V = FP.fireplace(f, 0, "rich", Object.assign({ w: 1.6, seed: 3, wall: 0xe4d9bf }, s.o)), m = f.at(0, V.deep + 0.06, 0, V.shelf);
      painting(B, { x: s.x + s.nx * (V.deep + 0.02), z: s.z + s.nz * (V.deep + 0.02), y: B.fy + V.shelf + 0.85, nx: s.nx, nz: s.nz, w: 1.25, h: 0.95, f: s.o.style === "brick" }, 2);
      for (const e of [-1, 1]) T.candle(m, e * 0.62, 0, 0.02, 0.3); T.clock(m, 0, 0, 0.01, s.h); T.vase(m, -0.36, 0, 0.02, 5, { h: 0.2 });
    },
    screen: function (B, s, yaw) { CBZ.cityPenthouse.props.mediaWall(B, s.x, s.z, yaw, s.len, ATCORE); if (B.tv) B.tv(s.x + s.nx * 0.172, s.z + s.nz * 0.172, yaw, { w: 2.1, mount: "wall", atWall: true, y: B.fy + 1.75 }); },
    bar: function (B, s, yaw) { CBZ.cityPenthouse.props.homeBar(B, s.x, s.z, yaw, s.len, ATCORE); },
    books: function (B, s, yaw) { CBZ.cityPenthouse.props.bookWall(B, s.x, s.z, yaw, s.len, 2.7, s.h, ATCORE); },
    pool: function (B, s, yaw) { const P = CBZ.cityPenthouse.props; P.poolTable(B, s.x, s.z, yaw, s.cloth); P.barLight(B, s.x, s.z, yaw, 1.7); },
    piano: function (B, s, yaw) { const P = CBZ.cityPenthouse.props; P.roundRug(B, s.x, s.z, 3.1, s.col); P.grandPiano(B, s.x, s.z, yaw); },
    clock: function (B, s, yaw) { const FP = CBZ.fitoutProps; FP.longClock(FP.pen(B, s.x, s.z, yaw, ATCORE).at(0, 0.03), 0, s.h); },
    middle: function (B, s, yaw) { const FP = CBZ.fitoutProps, T = FP.things, f = FP.pen(B, s.x, s.z, yaw); FP.hallTable(f, 1.2, s.h, 4); const g = FP.pen(B, s.x, s.z, yaw, { y: B.fy + 0.74 }); T.vase(g, 0, 0, 0, 11, { h: 0.42, n: 9 }); T.books(g, 0.36, 0, 0.1, 3, { n: 2 }); T.bowl(g, -0.34, 0, 0.16, 5); },
    round: function (B, s) { CBZ.cityPenthouse.props.roundRug(B, s.x, s.z, s.dia, s.col); },
    // a long table laid: a runner, two candlesticks either side of the flowers, a bowl, and a plate at every place
    laid: function (B, s, yaw) {
      const FP = CBZ.fitoutProps, T = FP.things, f = FP.pen(B, s.x, s.z, yaw, { y: B.fy + 0.74 }), n = (s.n - 2) / 2;
      f.put({ round: 0.002 }, 0, 0.004, 0, s.len * 0.72, 0.008, 0.34, 0xd9cfb8, { mat: "uph" }); T.vase(f, 0, 0.008, 0, 9, { h: 0.24 });
      for (const e of [-1, 1]) { T.candle(f, e * 0.5, 0.008, 0, 0.32); T.bowl(f, e * s.len * 0.27, 0.008, 0, 3 + e, { d: 0.26, empty: e > 0 }); for (let i = 0; i < n; i++) T.place(f.at(0, 0, e > 0 ? 0 : Math.PI), -s.len / 2 + s.len * (i + 0.5) / n, 0, -(s.deep / 2 - 0.2), true); }
    },
    // what stands on a sideboard
    onit: function (B, s, yaw) {
      const FP = CBZ.fitoutProps, T = FP.things, f = FP.pen(B, s.x, s.z, yaw, { y: B.fy + s.top }), p = f.P(-0.5, 0), k = Math.abs(Math.round(s.x * 7 + s.z * 3));
      FP.tableLamp(B, p.x, p.z, B.fy + s.top, { shade: s.shade, h: 0.5 }); if (k % 3) T.vase(f, 0.45, 0, 0, k, { h: 0.24 }); else { T.bottle(f, 0.42, 0, -0.04, 0x26303a, 0.3); T.bottle(f, 0.53, 0, 0.02, 0x7a3a1a, 0.27); } T.photo(f, 0.1, 0, 0.02, k);
    },
  };
  function* storey(B, I) {
    const b = B.b, wt = b.wt != null ? b.wt : 0.4, S = { x0: -b.w / 2 + wt, x1: b.w / 2 - wt, z0: -b.d / 2 + wt, z1: b.d / 2 - wt }, low = phone();
    B.most = low ? 72000 : 130000;          // (a whole storey of a public building: thirty rooms, not one)
    // (a floor runs under its skirting: 2 cm into a partition, to the face of the shell)
    const under0 = function (f) { const q = { x0: f.x0 - 0.02, x1: f.x1 + 0.02, z0: f.z0 - 0.02, z1: f.z1 + 0.02, k: f.k }; for (const e of ["x0", "x1", "z0", "z1"]) if (Math.abs(q[e] - S[e]) < 0.16) q[e] = S[e]; return q; };
    const floors = [Object.assign({ k: I.ground || "ground" }, S)].concat((I.floors || []).map(under0)), rugs = I.rugs || [], holes = B.holes();
    // what is laid: every piece cut round what lies in its place
    const named = function (k) { return typeof k === "string" ? LAID[k] || LAID.ground : { m: "marble", t: k }; };
    const stars = I.stars || [], squares = stars.map(function (q) { return { x0: q.x - q.half, x1: q.x + q.half, z0: q.z - q.half, z1: q.z + q.half }; }), under = rugs.map(function (r) { return { x0: r.x0 + 0.02, x1: r.x1 - 0.02, z0: r.z0 + 0.02, z1: r.z1 - 0.02 }; }).concat(squares);
    floors.forEach(function (f, i) {
      const K = named(f.k), over = holes.concat(floors.slice(i + 1).filter(function (q) { return meets(q, f); }), under.filter(function (q) { return meets(q, f); }));
      const lay = function (x0, z0, x1, z1, tint) { const out = B.cut(x0, z0, x1, z1, over); for (const p of out) { const w = Math.min(p.x1 - p.x0, p.z1 - p.z0); if (w > 0.01) B.plane(p.x0, p.z0, p.x1, p.z1, B.fy, K.m, tint, { holes: [], cell: w < 0.5 ? 4 : low ? 1.6 : 1.5 }); } return out; };
      let q = f; const g = K.band;
      if (g && f.x1 - f.x0 > 2.2 && f.z1 - f.z0 > 2.2) {
        const n = { x0: f.x0 + g[0], x1: f.x1 - g[0], z0: f.z0 + g[0], z1: f.z1 - g[0] };
        lay(f.x0, f.z0, f.x1, n.z0, g[1]); lay(f.x0, n.z1, f.x1, f.z1, g[1]); lay(f.x0, n.z0, n.x0, n.z1, g[1]); lay(n.x1, n.z0, f.x1, n.z1, g[1]); q = n;
      }
      const out = lay(q.x0, q.z0, q.x1, q.z1, K.t);
      if (K.fig != null && out.length) figure(B, K.m, out, B.fy + 0.002, hexMix(K.t, K.fig, 0.7), low ? 1.6 : 0.9, low ? 1.15 : 1);
    });
    for (const r of rugs) carpetOf(B, r, holes.concat(squares));
    yield;
    // the walls
    const looks = (I.looks || []).map(function (r) {
      // (a room's edge is the face of its partition; where it is the shell, the shell's)
      const q = { x0: r.x0 - 0.02, x1: r.x1 + 0.02, z0: r.z0 - 0.02, z1: r.z1 + 0.02, wall: r.k ? WALLS[r.k] || HALLWALL : null };
      for (const e of ["x0", "x1", "z0", "z1"]) if (Math.abs(q[e] - S[e]) < 0.16) q[e] = S[e];
      return q;
    });
    for (const r of joined(I.runs || [], S)) B.runs.push(r);
    const thick = (I.runs || []).length ? I.runs[0].t : 0.2;
    // the rooms with a wall on every side of them: what stands against it shows nobody its back (B.walled: city/fitout.js seenOnly)
    const shut = function (q, e) {
      const X = e === "z0" || e === "z1"; if (Math.abs(q[e] - S[e]) < 0.03) return true;
      const a = X ? q.x0 : q.z0, d = X ? q.x1 : q.z1; let n = 0;
      for (const r of B.runs) if (r.axis === (X ? "x" : "z") && Math.abs(r.at - q[e]) < r.t / 2 + 0.06) n += Math.max(0, Math.min(d, r.hi) - Math.max(a, r.lo));
      return n > (d - a) * 0.95;
    };
    for (const q of looks) if (["x0", "x1", "z0", "z1"].every(function (e) { return shut(q, e); })) B.walled.push(q);
    // (under a hung ceiling the walls are finished to it)
    const up = function (w) { return w && I.top ? Object.assign({}, w, { top: I.top }) : w; }; for (const q of looks) q.wall = up(q.wall);
    roomWalls(B, S, up(WALLS[I.wall] || HALLWALL), looks, thick, thick + 0.03);
    yield;
    // the joinery and the stone
    for (const w of I.wears || []) B.box(w.x, w.y, w.z, w.w, w.h, w.d, w.t, { mat: w.m, yaw: w.yaw || 0, faces: w.f, free: true, uv: w.uv });
    const FP = CBZ.fitoutProps || {}, cyl = low ? 14 : 22;
    for (const c of I.columns || []) {
      const r = c.r, T = c.t == null ? 0xe9e3d6 : c.t, D = c.d == null ? 0xb5aa98 : c.d, q = { mat: "stone", free: true }, turn = function (y, h, dia, tp, f) { B.box(c.x, c.y + y + h / 2, c.z, dia, h, dia, T, { mat: "stone", free: true, shape: "cyl", seg: cyl, taper: tp || 1, faces: f == null ? 3 : f }); }, H = c.h, cap = r * 0.95;
      B.box(c.x, c.y + r * 0.25, c.z, r * 2.7, r * 0.5, r * 2.7, D, Object.assign({ faces: 55 }, q)); if (low) { turn(r * 0.5, r * 0.22, r * 2.26, 1.11); turn(r * 0.72, r * 0.16, r * 2.02, 1.12); } else { turn(r * 0.5, r * 0.22, r * 2.5, 1, 7); turn(r * 0.72, r * 0.16, r * 2.2, 1.06, 7); }
      turn(r * 0.88, H - r * 0.88 - cap, r * 1.72, 1.163); turn(H - cap, r * 0.12, r * 1.95, 1, 8); turn(H - cap + r * 0.12, r * 0.38, r * 2.55, 0.7); B.box(c.x, c.y + H - r * 0.225, c.z, r * 2.8, r * 0.45, r * 2.8, T, q);
    }
    for (const g of I.rings || []) ringOf(B, g);
    yield;
    // the books, and what nobody has a post at
    (I.cases || []).forEach(function (c, i) { B.whole(function () { bookcase(B, Piece(B, GRID, c.x, c.z, Math.round(c.nx), Math.round(c.nz)), c.w, c.h - 0.06, 3 + i * 7, I.cases.length > 10); }); });
    if (I.pics && CBZ.cityPictures && CBZ.fitoutProps) { yield* CBZ.cityPictures.ready(); const n = [(B.floor.k | 0) * 2, (B.floor.k | 0) * 2]; 
      // (nothing hangs behind a bookcase)
      const behind = function (p) { return (I.cases || []).some(function (c) { return c.nx * p.nx + c.nz * p.nz > 0.9 && Math.abs((p.x - c.x) * c.nx + (p.z - c.z) * c.nz) < 0.3 && Math.abs((p.x - c.x) * c.nz - (p.z - c.z) * c.nx) < (c.w + p.w) / 2 && p.y - p.h / 2 < c.h; }); };
      for (const p of I.pics) if (!behind(p)) { const k = n[p.h > p.w * 0.95 ? 0 : 1]++; painting(B, p, p.home ? 3 * (k >> 1) + 1 + (k & 1) : k); }      // (the state house hangs in no home)
    }
    if (I.marks) { page(); hallPage(); yield; for (const m of I.marks) { const P = Piece(B, GRID, m.x, m.z, Math.round(m.nx), Math.round(m.nz)), q = MARKS[m.k] || ART[m.k]; if (q) q(P, MARKS[m.k] ? m : 0.5, B, Math.atan2(m.nx, m.nz)); } }
    for (const f of I.furn || []) { yield; B.furn(f.n, f.x, f.z, f.yaw, f.o || undefined); }
    for (const s of I.sets || []) { yield; SETS[s.k](B, s, Math.atan2(s.nx, s.nz)); }
    if (FP.wheel) for (const s of stars) FP.wheel(B, s.x, s.z, s.half, B.fy, s.cols || { light: 0xe9e0cc, dark: 0x7d6a4c, ground: 0xcfc4ae, ring: 0x5f6e62, line: 0xb89a5c, corner: 0xded5c3 });
    // the ceiling, and the light on all of it: each lamp in its own room
    for (const r of I.rooms || []) B.plane(r.x0, r.z0, r.x1, r.z1, r.y == null ? B.ceil - 0.012 : r.y, r.m || "plaster", r.tint, { down: true, cell: low ? 1.7 : 1.5 });
    const roomAt = function (x, z) { for (const r of looks) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return r; for (let i = floors.length - 1; i > 0; i--) { const f = floors[i]; if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return f; } return null; };
    for (const l of I.lights || []) { const r = roomAt(l.x, l.z); if (l.lit === false) B.fixture(l.x, l.z, l); else B.light(l.x, l.z, { kind: l.kind || "none", r: l.r, i: l.i, wide: l.wide, metal: l.metal, rect: r ? { x0: r.x0 - 0.3, x1: r.x1 + 0.3, z0: r.z0 - 0.3, z1: r.z1 + 0.3 } : undefined }); }
  }
  // a ring round a point: flat in the floor (y0 alone), or a beam round a rotunda with its two faces and its soffit
  function ringOf(B, g) {
    const n = phone() ? 40 : 64, yf = B.fy + 0.003, key = g.m || "stone", bk = B.bucket(key), c = B.paint(g.t), sc = (CBZ.FITOUT_TEX_SCALE || {})[key] || 2, flat = g.y1 == null;
    const fn = function () {
      const strip = function (at, nrm) { const o = bk.pos.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, C = Math.cos(a), Z = Math.sin(a), q = at(C, Z, a), m = nrm(C, Z); for (const p of q) { bk.pos.push(p[0], p[1], p[2]); bk.nor.push(m[0], m[1], m[2]); bk.col.push(c[0], c[1], c[2]); bk.uv.push(p[3] / sc, p[4] / sc); } } for (let i = 0; i < n; i++) { const a = o + i * 2; bk.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } };
      const P = function (r, C, Z, y, u, v) { return [g.x + C * r, y, g.z + Z * r, u, v]; };
      if (flat) return strip(function (C, Z) { const a = P(g.r0, C, Z, yf), d = P(g.r1, C, Z, yf); return [a, d].reverse().map(function (p) { p[3] = p[0] + B.ox; p[4] = -(p[2] + B.oz); return p; }); }, function () { return [0, 1, 0]; });
      strip(function (C, Z, a) { return [P(g.r1, C, Z, g.y1, a * g.r1, g.y1), P(g.r1, C, Z, g.y0, a * g.r1, g.y0)]; }, function (C, Z) { return [C, 0, Z]; });
      strip(function (C, Z, a) { return [P(g.r0, C, Z, g.y0, a * g.r0, g.y0), P(g.r0, C, Z, g.y1, a * g.r0, g.y1)]; }, function (C, Z) { return [-C, 0, -Z]; });
      strip(function (C, Z) { return [P(g.r0, C, Z, g.y0), P(g.r1, C, Z, g.y0)].reverse().map(function (p) { p[3] = p[0] + B.ox; p[4] = p[2] + B.oz; return p; }).reverse(); }, function () { return [0, -1, 0]; });
    }; fn.w = n * (flat ? 2 : 6); fn.s = 9; B.later.push(fn);
  }

  /* HOW ITS SHELVES ARE LAID (city/storegoods.js PROFILE's own fields), by form. */
  const SHOPLIKE = { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: false }, GOODS = {
    corner: { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 5, coffee: true }, grocer: SHOPLIKE, dutyfree: { walls: [1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false }, liquor: { walls: [1], wallStart: 3.4, lanes: 1, cooler: 5, coffee: false },
    news: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 3, coffee: false }, produce: { walls: [1], wallStart: 3.8, lanes: 0, cooler: 2, coffee: false },
    general: { walls: [1], wallStart: 3.8, lanes: 2, cooler: 0, coffee: false }, feed: { walls: [1], wallStart: 4.4, lanes: 1, cooler: 0, coffee: false }, chandlery: { walls: [1], wallStart: 4.0, lanes: 1, cooler: 0, coffee: false },
    books: { walls: [1], wallStart: 9, lanes: 0, cooler: 0, coffee: false, maxBays: 2, fromBack: true }, camera: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 0, coffee: false }, phones: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 0, coffee: false },
  };
  GOODS.outfitter = { walls: [-1, 1], wallStart: 3.2, lanes: 2, cooler: 0, coffee: false }; GOODS.outdoors = { walls: [1], wallStart: 3.2, lanes: 2, laneSide: 1, cooler: 0, coffee: false }; GOODS.lumber = { walls: [1], wallStart: 4.0, lanes: 2, laneSide: 1, cooler: 0, coffee: false }; for (const k of ["feed", "chandlery"]) GOODS[k].laneSide = 1; GOODS.blasting = { walls: [1], wallStart: 3.6, lanes: 1, cooler: 0, coffee: false };
  GOODS.sheriff = { walls: [1], wallStart: 9, lanes: 0, cooler: 0, coffee: false, maxBays: 2, fromBack: true };
  for (const k of ["cafe", "bakery", "deli", "butcher", "fishmonger", "gelato", "pizza"]) GOODS[k] = { walls: [1], wallStart: 7.0, lanes: 0, cooler: 2, coffee: false, maxBays: 2, fromBack: true };
  for (const k of ["bistro", "chowder", "tavern", "noodle", "taqueria", "grill"]) GOODS[k] = { walls: [1], wallStart: 7.0, lanes: 0, cooler: 2, coffee: false, maxBays: 2, fromBack: true, warmer: false };
  const RETAIL = { lumber: 1, corner: 1, grocer: 1, liquor: 1, news: 1, dutyfree: 1, produce: 1, butcher: 1, fishmonger: 1, bakery: 1, deli: 1, books: 1, outfitter: 1, blasting: 1 };       // no kitchen pass, a stockroom beside the counter

  CBZ.fitoutRooms = { formOf: formOf, tenantWalls: tenantWalls, look: look, ceiling: ceiling, counter: counter, LOOKS: LOOKS, room: function (f) { return ROOMS[f] || null; }, nameOf: nameOf,
    goodsProfile: function (lot, kind) { let T = null; try { T = lot && CBZ.shopTrade && CBZ.shopTrade(lot, kind); } catch (e) { /* a lot with no sign */ } return (T && T.id === "outdoors" && GOODS.outdoors) || GOODS[formOf(lot, kind)] || null; }, retail: function (f) { return !!RETAIL[f]; }, civic: function (k) { return CIVIC[k] || null; }, civicCeiling: civicCeiling, civicWalls: civicWalls, rug: carpetOf, hallOf: hallOf, stood: stood, hexesOf: hexesOf, roomWalls: roomWalls, storey: storey, notices: notices, parts: function (f) { return PARTS[f] || null; }, chairOf: function (f) { return CHAIR[f] || null; }, walls: walls, arts: arts, ART: ART, page: page, UVR: UVR, hallPage: hallPage, signUV: signUV, HUV: HUV, books: books, printedBooks: printedBooks };
})();
