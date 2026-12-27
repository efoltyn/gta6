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
      ["fishmonger", /FISH (MARKET|HALL)|PORTSIDE FISH|FISHMONGER/], ["butcher", /\bMEAT|BUTCHER/], ["bakery", /BREAD|BAKERY/], ["deli", /\bDELI\b/],
      ["pizza", /SLICE|PIZZA/], ["noodle", /NOODLE|RAMEN/], ["taqueria", /TRES HERMANOS|TACO|CANTINA/], ["tavern", /TAVERN|RUSTY ANCHOR|ALEHOUSE/],
      ["chowder", /CHOWDER|GALLEY|SEA ROOM|OLD SALT|SANDBAR|DOCKSIDE/], ["produce", /FARM STAND|FRUIT/],
      ["grocer", /GROCER/], ["corner", /CORNER STORE|COMPANY STORE|COUNTY STORE|STORES\b|GENERAL|MARKET/],
      ["cafe", /CAFE|COFFEE/], ["bistro", /FONDUE|HARVEST TABLE|KITCHEN/], ["grill", /GRILL|HOT PLATE|DRIVE-IN/]],
    electronics: [["books", /BOOK/], ["camera", /PICTURE|CAMERA|PHOTO/], ["optician", /OPTIC/], ["phones", /TELEGRAPH|PHONE/]],
    hardware: [["news", /NEWS|SUNDR/], ["feed", /FEED|FURROW|FENCE/], ["chandlery", /CHANDLERY|NET LOFT|DOCKERS|RIGGING/], ["parts", /PARTS/],
      ["general", /GENERAL|MERCANTILE|TRADING|DRY GOODS|GRANGE/]],
    store: [["produce", /FRUIT|VEG/], ["grocer", /GROCER/], ["books", /BOOK/], ["news", /NEWS/], ["liquor", /LIQUOR|WINE/]],
    bar: [["hall", /GRANGE HALL|UNION (LOCAL|HALL)|HIRING/], ["cocktail", /COCKTAIL|LOUNGE|BOARDROOM|BULL|HALO|GAVEL|QUORUM|CLOAKROOM|PORTCULLIS|BLACK CAT/],
      ["dockbar", /ANCHOR|WATCH|BILGE|GANGWAY|STEVEDORE|DROWNED|DOCK|FOGHORN|PARROT/], ["saloon", /SALOON|SPUR|RATTLESNAKE|WATERING|DEAD MAN|LA LINEA|ROUGHNECK/],
      ["lodge", /LODGE|\bSKI\b|FROZEN|CHAIR|TODDY|CROSSCUT/]],
  };
  // a trade the book names by another word
  const ALIAS = { fish: "fishmonger", bookshop: "books", newsstand: "news", grocery: "grocer", fruit: "produce", optics: "optician", coffee: "cafe", taco: "taqueria",
    tacos: "taqueria", seafood: "chowder", ramen: "noodle", phone: "phones", mercantile: "general", farm: "feed", ship: "chandlery", meat: "butcher" };
  function nameOf(lot, name) { const b = lot && lot.building; return String(name || (b && (b.name || (b.shop && (b.shop.name || b.shop.sign)))) || (lot && lot.name) || "").toUpperCase(); }
  function formOf(lot, kind, name) {
    let id = null;
    try { const T = lot && CBZ.shopTrade && CBZ.shopTrade(lot); id = T && T.id; } catch (e) { id = null; }
    if (id) { id = ALIAS[id] || id; if (LOOKS[id]) return id; }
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
    pharmacy: { floor: ["vinyl", 0xe6eae6], ceil: ["tbar", 0xffffff], wall: { tint: 0xeceee8, dado: { h: 1.0, mat: "flat", tint: 0xa9c9b4, cap: 0xd8dcd4 }, skirt: 0x5a6a60, casing: 0xdcdfd8 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xf0f2ee, trim: 0x2f8a5a, top: 0x3a3e40 } },
    hospital: { floor: ["vinyl", 0xdce4e4], ceil: ["tbar", 0xffffff], wall: { tint: 0xe6ebe9, dado: { h: 1.0, mat: "flat", tint: 0x9dbcc6, cap: 0xc6a878 }, skirt: 0x6a7a80, casing: 0xc6a878 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xc6a878, trim: 0x5b8bb0, top: 0xe8ecec } },
    barber: { floor: ["hex", 0xffffff], ceil: ["tin", 0xf0eadc, 0xf0eadc], wall: { tint: 0xd9dccb, dado: { h: 1.15, mat: "subway", tint: 0xffffff, cap: 0x8a2a28 }, skirt: 0x2a2c30, casing: 0x5a3c28 },
      lamp: GLOBE, cnt: { style: "panel", body: 0x6a4428, trim: BRASS, top: 0xf0ede6, topMat: "marble" } },
    gym: { floor: ["vinyl", 0x4a4d52], ceil: ["open", 0x26282b], wall: { tint: 0xc9cbc8, dado: { h: 1.3, mat: "flat", tint: 0x2c3034, cap: 0xd8a02a }, skirt: 0x1c1e21, casing: 0x2c3034 },
      lamp: { kind: "fluoro", module: 2.7, r: 5.2, i: 0.5, len: 1.4 }, cnt: { style: "steel", body: 0x34383d, trim: 0xd8a02a, top: 0x4a4e52 } },
    gas: { floor: ["vinyl", 0xe8e8e4], ceil: ["tbar", 0xffffff], wall: { tint: 0xe6e6e0, dado: { h: 1.0, mat: "subway", tint: 0xffffff, cap: 0xb8302a }, skirt: 0x3a3a3c, casing: 0xd8d8d2 },
      lamp: TROFF, cnt: { style: "laminate", body: 0xd8dadc, trim: 0xb8302a, top: 0x5a5e62 } },
    store: { floor: ["vinyl", 0xeae8e0], ceil: ["tbar", 0xffffff], wall: { tint: 0xe8e4d6, dado: { h: 1.0, mat: "flat", tint: 0xb9c4a6, cap: 0xd8d4c6 }, skirt: 0x4a4c48, casing: 0xdcd8ca },
      lamp: TROFF, cnt: { style: "laminate", body: 0xd8d4c8, trim: 0x4a7a4a, top: 0xb58a5a, topMat: "wood" } },
    eyewear: { floor: ["wood", 0xe2cba4], ceil: ["plaster", 0xf8f8f5, 0xffffff], wall: { tint: 0xe9ecea, skirt: 0xf6f6f2, casing: 0xf2f2ee },
      lamp: { kind: "can", module: 1.8, r: 4.4, i: 0.42, color: 0xfffaf0 }, cnt: { style: "laminate", body: 0xeef0ee, trim: 0x3a7a8a, top: 0xc09a68, topMat: "wood" } },
    drugs: { floor: ["concrete", 0xa89f90], ceil: ["tbar", 0xc4bca9], wall: { tint: 0xb0a68e, dado: { h: 1.0, mat: "bead", tint: 0x7a7258, cap: 0x5a5444 }, skirt: 0x4a4438, casing: 0x5a5444 },
      lamp: { kind: "bulb", module: 3.6, r: 4.2, i: 0.45, color: 0xffe0a0, drop: 0.5 }, cnt: { style: "plank", body: 0xc8b8a0, trim: 0x3a3428, top: 0x5a4c3a, topMat: "wood" } },
    security: { floor: ["vinyl", 0xccd0d6], ceil: ["tbar", 0xffffff], wall: { tint: 0xd8dcde, dado: { h: 1.0, mat: "flat", tint: 0x6a7a88, cap: 0x8a949c }, skirt: 0x3a4248, casing: 0x8a949c }, lamp: TROFF, cnt: { style: "laminate", body: 0x49566b, trim: 0x49a0c0, top: 0x5a6270 } },
    firestation: { floor: ["concrete", 0xb8b4ac], ceil: ["open", 0xe2e0da], wall: { mat: "subway", tint: 0xe8e4d8, dado: { h: 1.25, mat: "subway", tint: 0xa8322c, cap: 0x7a2420 }, skirt: 0x2a2c30, casing: 0x7a2420 }, lamp: { kind: "fluoro", module: 3.0, r: 5.4, i: 0.55, len: 1.5 }, cnt: { style: "panel", body: 0x6a3a28, trim: BRASS, top: 0x3a2a20, topMat: "wood" } },
    chop: { floor: null, ceil: ["open", 0xc8c6be], wall: { tint: 0xcfcdc4, dado: { h: 1.35, mat: "flat", tint: 0x5a6468, cap: 0xc8a02a }, skirt: 0x2a2c2e, casing: 0x4a4e50 }, lamp: { kind: "fluoro", module: 3.0, r: 5.4, i: 0.5, len: 1.5 } },
    clothing: { floor: ["wood", 0xd8b88c], ceil: ["open", 0xe8e6e0], wall: { tint: 0xe8e2d6, skirt: 0xf0ece4, casing: 0x3a3c40 }, lamp: { kind: "track", module: 2.5, r: 5.0, i: 0.5, color: 0xfff4e0 } },
    guns: { floor: ["concrete", 0xc8c2b6], ceil: ["tbar", 0xeeece4], wall: { mat: "veneer", tint: 0xa87e54, dado: { h: 0.16, mat: "flat", tint: 0x26221e }, skirt: 0x26221e, casing: 0x4a3626 }, lamp: TROFF },
    jewelry: { floor: ["carpet", 0x5a5e6a], ceil: ["plaster", 0xf4f1ea, 0xf8f6f0], wall: { tint: 0xd8d2c6, dado: { h: 1.0, mat: "veneer", tint: 0x6a4630, cap: BRASS }, skirt: 0x3a261a, casing: 0x5a3c28, crown: 0xf8f6f0 }, lamp: { kind: "can", module: 1.7, r: 4.4, i: 0.44, color: 0xfff2da } },
    pawn: { floor: ["vinyl", 0xcfc2aa], ceil: ["tbar", 0xe8e0cc], wall: { tint: 0xd2c6a8, dado: { h: 1.1, mat: "veneer", tint: 0x9a7650, cap: 0x4a3626 }, skirt: 0x3a2c22, casing: 0x5a4430 }, lamp: { kind: "strip", module: 2.6, r: 5.0, i: 0.42, len: 1.5 } },
    carlot: { floor: ["tile", 0xe6e8ea], ceil: ["plaster", 0xf4f5f5, 0xffffff], wall: { tint: 0xe6e8e8, skirt: 0x3a3e42, casing: 0x3a3e42 }, lamp: { kind: "can", module: 2.0, r: 5.4, i: 0.5, color: 0xfbfcff } },
    casino: { floor: ["carpet", 0x9a3a3e], ceil: ["plaster", 0x4a2a2c, 0xb8954a], wall: { tint: 0x7a2e30, dado: { h: 1.05, mat: "veneer", tint: 0x5a3a26, cap: BRASS }, skirt: 0x2a1a12, casing: BRASS, crown: BRASS }, lamp: { kind: "dome", module: 4.2, r: 4.5, i: 0.28, color: 0xffd9b0 } },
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
  function look(form, h) { let L = LOOKS[form]; if (typeof L === "string") L = LOOKS[L]; if (Array.isArray(L)) L = L[Math.min(L.length - 1, Math.floor((h || 0) * L.length))]; return L || null; }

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
        const n = Math.max(2, Math.round(span / 1.7)), pit = phone() ? 0.9 : 0.55, y1 = y - 0.012, y0 = y1 - dp;
        for (let i = 1; i < n; i++) {
          const p = lo + span * i / n;
          across(p, 0.05, function (a, b) {
            for (const q of [-0.028, 0.028]) { bar(p + q, a, b, y1 - 0.05, 0.05, 0.036, st, { faces: 1 | 2 | 8 }); bar(p + q, a, b, y0, 0.044, 0.036, st); }
            const k = Math.max(2, Math.round((b - a) / pit)); let up = true;
            for (let j = 0; j < k; j++) { const s0 = a + (b - a) * j / k, s1 = a + (b - a) * (j + 1) / k, ya = up ? y1 - 0.05 : y0 + 0.03, yb = up ? y0 + 0.03 : y1 - 0.05; up = !up;
              if (alongX) B.beam(p, ya, s0, p, yb, s1, 0.02, 0.02, st); else B.beam(s0, ya, p, s1, yb, p, 0.02, 0.02, st); }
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
        const gx = Math.round((x + 1.2) / 0.6) * 0.6, gz = Math.round((z + 0.6) / 0.6) * 0.6; if (gx > R.x1 - 0.4 || gz > R.z1 - 0.4 || skip(gx, gz)) return;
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
      if (nx * nz > 6 && ((i + j) & 1)) { B.fixture(x, z, o); return; }                     // every other fitting is a source: the bake is points times lamps
      if (nx * nz > 6) { o.r *= 1.3; o.i *= 1.12; }
      B.light(x, z, o);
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
    const lo = phone(), q = { seg: lo ? 5 : 7, faces: 3 };
    P.cyl(x, y, z, r, h * 0.6, col, q); P.cyl(x, y + h * 0.6, z, r * 0.42, h * 0.13, col, { seg: lo ? 5 : 7, faces: 3, taper: 2.38 });
    P.cyl(x, y + h * 0.73, z, r * 0.38, h * 0.21, col, { seg: 5, faces: 3 }); P.cyl(x, y + h * 0.93, z, r * 0.44, h * 0.07, cap, { seg: 5, faces: 7 });
    if (!lo) P.cyl(x, y + h * 0.17, z, r * 1.03, h * 0.28, lab, { seg: 7, faces: 3 });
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
  function books(P, B, L, y, z, clear, salt) {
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
    const y0 = o.base || 0.1, C = o.col, M = o.mat ? { mat: o.mat } : null, st = (H - y0 - 0.04) / n;
    if (!o.open) P.box(0, 0, 0.012, L, H, 0.02, o.back == null ? C : o.back, M);
    for (const e of [-1, 1]) P.box(e * (L / 2 - 0.015), 0, D / 2, 0.03, H, D, C, M);
    const bays = Math.max(1, Math.round(L / 1.1)); for (let i = 1; i < bays; i++) P.box(-L / 2 + i * L / bays, 0, D / 2, 0.022, H, D - 0.02, C, M);
    P.box(0, H - 0.035, D / 2, L + 0.04, 0.05, D + 0.03, C, M); P.box(0, 0, D / 2 - 0.02, L - 0.02, 0.08, D - 0.04, 0x241f1b);
    for (let i = 0; i < n; i++) { const y = y0 + i * st, d = o.step ? D - i * o.step : D; P.box(0, y - 0.022, d / 2 + 0.005, L - 0.05, 0.022, d - 0.02, o.shelf == null ? C : o.shelf, M);
      for (let b = 0; b < bays; b++) { const Q = shift(P, -L / 2 + (b + 0.5) * L / bays); fill(Q, L / bays - 0.05, i, y, st - 0.022, d, b); } }
    P.solid(-L / 2, L / 2, 0, D, H);
  }
  function shift(P, dx) { return { box: function (x, y, z, w, h, d, c, o) { return P.box(x + dx, y, z, w, h, d, c, o); }, cyl: function (x, y, z, r, h, c, o) { return P.cyl(x + dx, y, z, r, h, c, o); }, rod: function (x, y, z, l, r, a, c, s) { return P.rod(x + dx, y, z, l, r, a, c, s); }, sheet: function (x, y, z, w, h, i, u, o) { return P.sheet(x + dx, y, z, w, h, i, u, o); } }; }

  /* ---------------------------------------------------------- THE GLASS CASES
     Origin mid-length on the staff's edge... z runs out to the customer, depth 0.8. */
  const CD = 0.8;
  function caseShell(P, L, C, o) {
    const hb = o.body, H = o.h;
    P.box(0, 0, CD / 2, L - 0.04, 0.09, CD - 0.1, 0x1c1b1a); P.box(0, 0.09, CD / 2, L, hb - 0.09, CD, C.body, C.mat ? { mat: C.mat } : null);
    P.box(0, hb - 0.03, CD - 0.0, L + 0.01, 0.05, 0.03, C.trim); P.box(0, hb, CD / 2, L, 0.02, CD - 0.02, o.deck == null ? 0xe6e8e8 : o.deck);
    for (const e of [-1, 1]) { P.box(e * (L / 2 - 0.008), hb + 0.02, CD / 2, 0.012, H - hb - 0.06, CD - 0.02, 0xdfeaec, { glass: true }); P.box(e * (L / 2 - 0.012), hb, CD - 0.03, 0.024, H - hb - 0.02, 0.024, C.trim); }
    P.box(0, hb + 0.02, CD - 0.02, L - 0.03, H - hb - 0.06, 0.01, 0xdfeaec, { glass: true });              // the front pane
    P.box(0, H - 0.04, CD / 2, L + 0.02, 0.04, CD + 0.01, C.top, C.topMat ? { mat: C.topMat } : null);     // the top
    P.box(0, H - 0.052, CD - 0.07, L - 0.08, 0.012, 0.04, 0xfff2d8, { glow: true });                      // the strip light behind its lip
    P.box(0, hb + 0.02, 0.015, L - 0.02, H - hb - 0.06, 0.012, o.back == null ? 0xd8dcdc : o.back);          // sliding doors to the staff
    P.solid(-L / 2, L / 2, 0, CD, H);
  }
  function caseLamp(B, F, P, x, y, z, c) { B.lamp(F.x(P.u(x, z), P.v(x, z)), F.z(P.u(x, z), P.v(x, z)), B.fy + y, { r: 1.7, i: 0.5, color: c || 0xfff0d0 }); }
  // a whole fish lying on its side, nose to -x
  function fish(P, x, y, z, L, c) {
    const h = L * 0.13, W = 0xdfe3e0; P.bar(x - L * 0.36, y + h * 0.5, z, x - L * 0.5, y + h * 0.42, z, h * 0.7, c, { w: L * 0.13 });
    P.box(x - L * 0.12, y, z, L * 0.5, h, L * 0.25, c); P.box(x - L * 0.12, y + h * 0.1, z + L * 0.105, L * 0.48, h * 0.94, L * 0.07, W); P.bar(x + L * 0.12, y + h * 0.5, z, x + L * 0.36, y + h * 0.42, z, h * 0.8, c, { w: L * 0.14 });
    for (const e of [-1, 1]) P.bar(x + L * 0.35, y + h * 0.4, z, x + L * 0.5, y + h * 0.4, z + e * L * 0.11, h * 0.2, c, { w: L * 0.08 });
    P.bar(x - L * 0.2, y + h * 0.6, z - L * 0.12, x + L * 0.08, y + h * 0.6, z - L * 0.17, h * 0.2, c, { w: L * 0.06 }); P.box(x - L * 0.4, y + h * 0.86, z + L * 0.0, L * 0.04, h * 0.1, L * 0.04, 0x101010); P.box(x - L * 0.29, y + h, z, L * 0.015, 0.002, L * 0.2, 0x3a3436);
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
  function bookcase(B, P, w, H, salt) { shelving(P, w, H, 0.32, Math.max(5, Math.round(H / 0.36)), { base: 0.12, col: 0x7a4e30, mat: "wood", back: 0x4a2e1c }, function (Q, L, i, y, clear, d, b) { books(Q, B, L, y, 0.18, clear, salt + i * 11 + b * 5); }); }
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
    notice: function (P) { P.box(0, 1.15, 0.015, 1.3, 0.92, 0.02, 0xb08850); for (const e of [-1, 1]) { P.box(e * 0.66, 1.13, 0.02, 0.035, 0.96, 0.03, 0x6a4a30); P.box(0, e > 0 ? 2.07 : 1.13, 0.02, 1.35, 0.035, 0.03, 0x6a4a30); } if (!page()) return; const N = ["note1", "note2", "lost", "note3", "poster3", "note2", "note1"]; for (let i = 0; i < 7; i++) { const x = -0.5 + (i % 4) * 0.33 + (i > 3 ? 0.12 : 0), y = i < 4 ? 1.83 : 1.42, w = 0.23 + (i % 3) * 0.02; P.sheet(x, y + (i % 2) * 0.03, 0.0262 + i * 0.0004, w, w * 1.3, "shoppage", UVR[N[i]]); P.box(x, y + (i % 2) * 0.03 + w * 0.58, 0.03, 0.016, 0.016, 0.01, i % 2 ? 0xc03028 : 0x2f6ab0); } },
    shelfpots: function (P) { P.box(0, 1.55, 0.11, 1.1, 0.03, 0.2, OAK, { mat: "wood" }); for (const e of [-1, 1]) P.box(e * 0.4, 1.43, 0.08, 0.02, 0.12, 0.15, IRON); for (let i = 0; i < 5; i++) { const x = -0.44 + i * 0.22; if (i % 2) { P.cyl(x, 1.58, 0.11, 0.055, 0.1, [0xc87a50, 0xe8e2d4][i % 4 === 1 ? 0 : 1], { seg: 9, taper: 0.75 }); for (let k = 0; k < 7; k++) { const a = k * 0.9; P.bar(x, 1.67, 0.11, x + Math.cos(a) * 0.1, 1.76 + 0.03 * (k % 3), 0.11 + Math.sin(a) * 0.07, 0.03, k % 2 ? 0x3a6a34 : 0x4f8040, { w: 0.012 }); } } else for (let k = 0; k < 3; k++) P.box(x + k * 0.03 - 0.03, 1.58, 0.11, 0.026, 0.18 + 0.02 * k, 0.14, [0x7a2a24, 0x35506a, 0xd8c89a][k]); } },
    trophies: function (P) { P.box(0, 1.6, 0.12, 1.0, 0.03, 0.22, WALNUT, { mat: "wood" }); for (const e of [-1, 1]) P.box(e * 0.38, 1.48, 0.08, 0.02, 0.12, 0.15, 0x3a2618); for (let i = 0; i < 4; i++) { const x = -0.36 + i * 0.24, k = 0.8 + (i % 3) * 0.16; P.box(x, 1.63, 0.12, 0.1, 0.05, 0.1, 0x2a1e18); P.cyl(x, 1.68, 0.12, 0.012, 0.08 * k, 0xd0a83c); P.cyl(x, 1.68 + 0.08 * k, 0.12, 0.05, 0.12 * k, 0xd0a83c, { seg: 10, taper: 0.45 }); for (const e of [-1, 1]) P.box(x + e * 0.055, 1.71 + 0.08 * k, 0.12, 0.012, 0.07, 0.012, 0xd0a83c); } },
  };
  const TR = CBZ.fitoutTrades;
  ART.clock = function (P) { TR.clock(P, 1.85); }; ART.framed = function (P, h) { TR.framed(P, 1.42, 0.62 + h * 0.3, 0.5, [0x7fa3bd, 0xc99a5a, 0x9ab08a, 0xb88a7a][Math.floor(h * 4) % 4], h); }; ART.darts = function (P) { TR.dartboard(P, 1.45); }; ART.neon = function (P, h) { TR.neonCup(P, 1.55, [0xff4a6a, 0x4ad0ff, 0xffb84a][Math.floor(h * 3) % 3]); };
  const arts = function () { return Array.prototype.map.call(arguments, function (k) { return ART[k]; }); };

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
      const cu = Q.u(0, 1.52), cv = Q.v(0, 1.52), q = TR.furnSeats(B, B.furn("chair", F.x(cu, cv), F.z(cu, cv), F.yaw(s, 0), { tone: { wood: S.wood, frame: S.frame == null ? S.wood : S.frame, cloth: S.cloth } })); if (q.length) seats.push(q);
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
      const g = []; for (const e of ends) { const q = TR.furnSeats(B, B.furn("chair", F.x(uu + e[0] * 0.62, v + e[1] * 0.62), F.z(uu + e[0] * 0.62, v + e[1] * 0.62), F.yaw(-e[0], -e[1]), { tone: { wood: S.wood, frame: S.frame == null ? S.wood : S.frame, cloth: S.cloth } })); if (q.length) g.push(q[0]); }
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
  function notices(B, F, ctx, doorU, kind) {
    if (!page()) return; const y = B.fy, H = B.ceil - y, P = Piece(B, F, doorU, ctx.wt, 0, 1), ey = Math.min(H - 0.18, 2.62);
    if (ey > 2.36) { P.box(0, ey - 0.1, 0.045, 0.42, 0.2, 0.05, 0x1c2622); P.sheet(0, ey, 0.0705, 0.39, 0.175, "shoppage", UVR.exit); B.lamp(F.x(doorU, ctx.wt + 0.4), F.z(doorU, ctx.wt + 0.4), y + ey - 0.1, { r: 1.3, i: 0.18, color: 0x9affc0 }); }
    const wall = function (u, a, b) { return !(ctx.winFront && ctx.winFront(u - 0.24, u + 0.24, y + a, y + b)); };
    for (const s of [1, -1]) { const u = s * 0.92; if (!wall(doorU + u, 1.2, 1.9) || Math.abs(doorU + u) > ctx.Ti - 0.2) continue; P.box(u, 1.5, 0.008, 0.25, 0.33, 0.012, 0x2a2c30); P.sheet(u, 1.665, 0.015, 0.22, 0.3, "shoppage", UVR.permit); if (kind !== "drugs") { P.box(u, 0.85, 0.09, 0.15, 0.42, 0.15, 0xb8221c, { shape: "cyl", seg: 12 }); P.box(u, 1.27, 0.09, 0.04, 0.07, 0.04, BLK); P.box(u, 1.31, 0.13, 0.03, 0.03, 0.13, BLK); P.bar(u + 0.02, 1.3, 0.1, u + 0.085, 0.95, 0.12, 0.018, BLK); P.box(u, 1.0, 0.1665, 0.09, 0.14, 0.002, 0xf4f0e4); } break; }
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
  function lightbox(B, F, ctx) {                                          // the diner's three lit boards, over the hood
    const my = B.FH - 0.7 >= 2.6 + 0.4 ? Math.min(3.15, B.FH - 0.7) : 2.35, y = my - 0.35; void F;
    for (let i = -1; i <= 1; i++) { const P = Piece(B, F, i * 1.3, ctx.Bi - 0.03, 0, -1); P.box(0, y - 0.04, 0, 1.2, 0.78, 0.05, 0x1c1e22); P.box(0, y, 0.026, 1.12, 0.7, 0.004, 0xffeccb, { glow: true }); const f = [0xb5572a, 0xd9a441, 0x8e3b24][i + 1]; P.box(-0.28, y + 0.2, 0.03, 0.44, 0.34, 0.003, f, { glow: true }); P.cyl(-0.28, y + 0.27, 0.034, 0.001, 0.001, f); P.box(-0.28, y + 0.27, 0.033, 0.3, 0.05, 0.003, 0x6a3018, { glow: true }); P.box(-0.28, y + 0.32, 0.034, 0.28, 0.1, 0.003, 0xe0a050, { glow: true }); for (let r = 0; r < 5; r++) { P.box(0.2, y + 0.1 + r * 0.115, 0.03, 0.36 - (r % 3) * 0.05, 0.032, 0.003, 0x2a2018); P.box(0.47, y + 0.1 + r * 0.115, 0.03, 0.09, 0.032, 0.003, 0xa02a22); } }
  }
  Object.assign(ROOMS, {
    diner: eatIn({ art: ["framed", "neon", "coast", "clock", "framed", "night"], jukebox: true, after: lightbox }),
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
  function sacks(B, F, ctx) { islands(B, F, ctx, function (P) { P.box(0, 0, 0.55, 1.2, 0.12, 1.0, 0xb08a5a, { mat: "plank" }); for (let r = 0; r < 5; r++) for (const i of [-1, 1]) for (const k of [-1, 1]) { if (r === 4 && i > 0) continue; P.box(i * 0.29 + (r % 2) * 0.02, 0.12 + r * 0.13, 0.55 + k * 0.24, 0.55, 0.125, 0.46, [0xd8c49a, 0xe8e0cc, 0xc8b080][(r + (i > 0 ? 1 : 0)) % 3]); } P.box(-0.29, 0.31, 1.03, 0.3, 0.08, 0.004, 0x2f5a34); P.box(0.29, 0.44, 1.03, 0.3, 0.08, 0.004, 0xa03024); P.solid(-0.6, 0.6, 0.05, 1.05, 0.7); }, 1.2, 1.1, 3); }

  /* HOW ITS SHELVES ARE LAID (city/storegoods.js PROFILE's own fields), by form. */
  const SHOPLIKE = { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: false }, GOODS = {
    corner: { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 5, coffee: true }, grocer: SHOPLIKE, dutyfree: { walls: [1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false }, liquor: { walls: [1], wallStart: 3.4, lanes: 1, cooler: 5, coffee: false },
    news: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 3, coffee: false }, produce: { walls: [1], wallStart: 3.8, lanes: 0, cooler: 2, coffee: false },
    general: { walls: [1], wallStart: 3.8, lanes: 2, cooler: 0, coffee: false }, feed: { walls: [1], wallStart: 4.4, lanes: 1, cooler: 0, coffee: false }, chandlery: { walls: [1], wallStart: 4.0, lanes: 1, cooler: 0, coffee: false },
    books: { walls: [1], wallStart: 9, lanes: 0, cooler: 0, coffee: false, maxBays: 2, fromBack: true }, camera: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 0, coffee: false }, phones: { walls: [1], wallStart: 3.6, lanes: 1, cooler: 0, coffee: false }, optician: { walls: [-1, 1], wallStart: 3.4, lanes: 1, cooler: 0, coffee: false },
  };
  for (const k of ["cafe", "bakery", "deli", "butcher", "fishmonger", "gelato", "pizza"]) GOODS[k] = { walls: [1], wallStart: 7.0, lanes: 0, cooler: 2, coffee: false, maxBays: 2, fromBack: true };
  for (const k of ["bistro", "chowder", "tavern", "noodle", "taqueria", "grill"]) GOODS[k] = { walls: [1], wallStart: 7.0, lanes: 0, cooler: 2, coffee: false, maxBays: 2, fromBack: true, warmer: false };
  const RETAIL = { corner: 1, grocer: 1, liquor: 1, news: 1, dutyfree: 1, produce: 1, butcher: 1, fishmonger: 1, bakery: 1, deli: 1, books: 1 };       // no kitchen pass, a stockroom beside the counter

  CBZ.fitoutRooms = { formOf: formOf, look: look, ceiling: ceiling, counter: counter, LOOKS: LOOKS, room: function (f) { return ROOMS[f] || null; }, nameOf: nameOf,
    goodsProfile: function (lot, kind) { return GOODS[formOf(lot, kind)] || null; }, retail: function (f) { return !!RETAIL[f]; }, notices: notices, walls: walls, arts: arts, ART: ART, page: page, UVR: UVR };
})();
