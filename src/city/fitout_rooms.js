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
    store: [["produce", /FRUIT|VEG/], ["grocer", /GROCER/]],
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

  CBZ.fitoutRooms = { formOf: formOf, look: look, ceiling: ceiling, counter: counter, LOOKS: LOOKS, room: function (f) { return ROOMS[f] || null; }, goodsProfile: null, nameOf: nameOf };
  const ROOMS = CBZ.fitoutRooms.ROOMS = {};
})();
