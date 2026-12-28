/* Frontier's towns, each its own shape (pure data and geometry, no THREE).

   Owner, 2026-12-22: Frontier was "dumb because it's random squares identical
   sized cities". Fifteen of its sixteen towns were the same two by two table of
   blocks, 110 m square, dropped on the highway, which stopped at one side and
   began again at the other.

   A town here is AUTHORED: where its streets run (points, smoothed), who trades
   on them in what order, how deep its lots are, what stands at the end. It
   grows off the road: the highway is never cut, it runs on past, and the street
   leaves it. This file turns that into the plan city/towngen.js raises
   (cfg.layout: the shape a village's plan already had): lanes, their straight
   road records, and lots cut along the streets, each square to the world and
   fronting its street, none on a street, a road or another lot.

     F.layouts[i]   the plan of town i, or undefined (still the old table)
     F.townReach(i,x,z) metres past the level ground town i keeps round its
                    streets: a valley town has its mountain at the back doors
     F.valleyAt(x,z) how fast the mountain climbs there (world.js elevation) */
(function (C) {
  "use strict";
  const F = C && C.frontier;
  if (!F) return;
  const RET = { retail: true };
  const shop = (name, shopKind, color, storeys, more) => Object.assign({ name, shopKind, color, storeys: storeys || 1, opts: RET, lotKind: "shop" }, more);
  /* the sheriff (law.js): a county office of his own, rooms and cells
     (city/lawoffice.js), in what his town is built of. mat and form as
     city/facades/lawoffice.js spells them; c: { body, trim, roof, laps }. */
  const law = (name, color, mat, form, c) => shop(name, "security", color, 1, { law: true,
    opts: { retail: false, storefront: false, dress: Object.assign({ style: "lawoffice", mat, form, police: /POLICE/.test(name) }, c) } });
  // (three storeys or more under one name is flats, and wears facades/walkup.js unless its line says otherwise)
  const home = (name, color, more) => {
    const h = Object.assign({ name, storeys: 1, color, lotKind: "home" }, more);
    if (h.storeys > 2 && !(h.opts && h.opts.dress)) h.opts = Object.assign({ stairs: true }, h.opts, { dress: { style: "walkup" } });
    return h;
  };
  // a car dealer with his stock outside: k is what he asks against the catalogue (carlots.js)
  const lot = (name, color, storeys, k, cars) => shop(name, "carlot", color, storeys, { opts: { showroom: true }, sale: { k, cars } });
  const DEAD = "dead";                       // a shop nobody opened today, or this year

  // what a city street is made of between the places with names: tenements, corner shops, the shut ones
  const flats = (st, rent, ...cols) => cols.map((c, i) => [home(["Tenement", "Walk-up", "Harrow Flats", "Row Flats"][i % 4], c, { storeys: st - (i % 2), rent }), 20 + (i % 3) * 2, 18 + (i % 2) * 2]);
  const DOWNTOWN = [...flats(7, 130, 0x8a5c4a), [DEAD, 23, 20, "block"], [DEAD, 20, 19, "block"], [DEAD, 25, 20, "block"], [DEAD, 21, 19, "block"], [shop("CORNER DELI", "food", 0x7f5a3c, 2), 15, 15], [shop("LUCKY'S BAR", "bar", 0x3c3a44, 2), 15, 15], 9, [shop("GATE OPTICIANS", "eyewear", 0x55606a, 3, { opts: { retail: true, dress: { style: "stone" } } }), 16, 16], [DEAD, 22, 20, "block"], [DEAD, 24, 19, "block"], [shop("HARROW BARBER", "barber", 0x8c4a40, 2), 14, 14]];
  const DOCKSIDE = [[DEAD, 22, 18, "block"], [DEAD, 20, 18, "block"], [DEAD, 22, 19, "warehouse"], [DEAD, 26, 21, "warehouse"], 22, [shop("NIGHT SHIFT CAFE", "food", 0x6d5a40), 15, 15]];
  const SLUM = [[DEAD, 22, 18, "block"], [DEAD, 21, 18, "tenement"], [DEAD, 18, 17, "tenement"], [DEAD, 23, 18, "tenement"], 20, [home("SHACK", 0x5f523f, { rent: 25 }), 13, 13], [home("SHACK", 0x574a3a, { rent: 25 }), 13, 13]];
  /* Each street: pts [x, z] from the town's place on the map; half its width;
     left / right: what stands on each side in order as you leave the highway.
     A row is [what, frontage, depth] (metres); a number is that much gap. */
  const TOWNS = {
    // IRON PASS: up a valley on one crooked street, the company at the bottom,
    // the bars in the middle, the miners' rows off it, the mine at the top
    9: {
      palette: { ground: 0x57524a, verge: 0x4d4a40, road: 0x6a6257, wood: 0x6b5a44, accent: 0x7a4a2c, sidewalk: 0x6a655c, edge: 0x7b7974 }, biome: "foundry", level: 22, valley: 1.65, boards: true, poles: -1, surface: { street: "snow", yard: "trodden" },
      woods: { kind: "firSnow", step: 9.4, reach: 430, from: 24, inside: 40, top: 190, grade: 1.05, bare: 0.40, up: true, h: [6, 15] }, earth: { hex: 0x8d8a85, reach: 46, k: 0.62 },
      park: [[-11.3, 72.4, 0.25, "Bison Hauler"], [-0.5, 114.8, -2.39, "Bison Hauler"], [28.3, 172.3, -0.25, "Bison Rampart"], [-51.4, 102.3, 1.6, "Bison Vista"], [5, 225.7, 2.9, "Bison Hauler"]],
      streets: [
        { name: "Pass Street", half: 4.8, main: true, pts: [[0, 12], [0, 34], [-15, 64], [-9, 98], [17, 130], [25, 168], [5, 204], [0, 236]],
          left: [[shop("PASS FUEL", "gas", 0x5a544a), 26, 20], [shop("IRON PASS HARDWARE", "hardware", 0x6b5a44), 16, 15], [shop("THE LAST SHIFT", "bar", 0x6a4a32, 2), 15, 15],
            [shop("ASSAY & LOAN", "pawn", 0x5f6b70), 15, 15], 4, [home("Foreman's House", 0x8a7a62, { rent: 120 }), 20, 24], [shop("BLASTING SUPPLY", "guns", 0x504a40), 15, 15], [home("Miner's House", 0x7d6f5a), 17, 20], [home("Miner's House", 0x74685a), 17, 20]],
          right: [6, [shop("COMPANY DINER", "food", 0x8a5a3a), 16, 15], [shop("MINERS' BANK", "bank", 0x736d63, 2), 22, 18], [shop("PASS OUTFITTERS", "clothing", 0x6f6a62), 15, 15],
            [shop("UNION HALL TAP", "bar", 0x6a3a2c, 2), 19, 17], [law("IRON PASS SHERIFF", 0x6b665a, "stone", "gable", { body: 0x8b8578, trim: 0x3f3a33, roof: 0x3d4144 }), 18, 18], 2, [home("Bunkhouse", 0x6b5a44, { storeys: 2, rent: 55 }), 20, 18], [home("Miner's House", 0x7d6f5a), 17, 20], [home("Miner's House", 0x6d6252), 17, 20]] },
        { name: "Miners Row", half: 3.2, lamps: 44, pts: [[-14, 92], [-46, 100], [-82, 94], [-112, 104]],
          left: [8, [home("SHACK", 0x6b5a44, { rent: 40 }), 13, 14], [home("SHACK", 0x74624a, { rent: 40 }), 13, 14], [home("SHACK", 0x5f523f, { rent: 40 }), 13, 14], [home("SHACK", 0x6b5a44, { rent: 40 }), 13, 14]],
          right: [14, [home("SHACK", 0x74624a, { rent: 40 }), 13, 14], [home("SHACK", 0x6b5a44, { rent: 40 }), 13, 14], [home("SHACK", 0x5f523f, { rent: 40 }), 13, 14]] },
        { name: "Tailings Road", half: 3.2, pts: [[22, 132], [54, 140], [92, 130]],
          left: [12, [home("Miner's House", 0x74685a), 17, 18], [home("Miner's House", 0x7d6f5a), 17, 18]], right: [18, [home("SHACK", 0x6b5a44, { rent: 40 }), 13, 14], [home("SHACK", 0x74624a, { rent: 40 }), 13, 14]] },
      ],
      mine: { x: 0, z: 256, ry: 0 }, mayor: { x: 7, z: 30 }, tower: { x: 58, z: 104 }, church: { x: 116, z: 128, nx: -1, nz: 0, style: "chapel" },
      ghost: { on: "bank", text: ["IRON PASS COAL & COPPER CO."] },
      // [thing, street, how far along it, side, turned by, name for `people`]
      life: [["plough", "Pass Street", 0.06, 1, 0.5, "plough"], ["fire", "Pass Street", 0.90, 1, 0, "minefire"], ["tubs", "Pass Street", 0.96, -1, 0.3], ["coal", "Pass Street", 0.86, -1, 0], ["logs", "Pass Street", 0.78, 1, 1.57], ["logs", "Tailings Road", 0.75, 1, 1.2], ["logs", "Miners Row", 0.95, -1, 1.7],
        ["bench", "Pass Street", 0.30, 1, 0, "bench"], ["board", "Pass Street", 0.42, -1, 0, "board"], ["fire", "Miners Row", 0.45, 1, 0, "rowfire"], ["mast", "by:pass fuel", 0.25, 0, 0], ["mast", "by:mine", 0.8, 0, 0], ["drums", "Pass Street", 0.93, -1, 0], ["junk", "Miners Row", 0.8, 1, 0.6], ["tyres", "Pass Street", 0.10, -1, 0], ["coal", "Tailings Road", 0.4, -1, 0]],
      // [where, metres right, metres out, job, more]: they face the thing unless told otherwise
      people: [["minefire", -1.1, 0.9, "miner"], ["minefire", 1.2, 0.8, "miner"], ["minefire", 0.1, -1.3, "miner"], ["mine", -7, -7, "miner", { face: 0.6 }], ["mine", 9, -9, "miner", { face: 3.4 }], ["door:last shift", 2.2, 2.0, "miner", { face: 0.9 }], ["door:last shift", 3.1, 2.7, "miner", { face: -2.2 }],
        ["door:union hall", -2.4, 2.1, "miner", { face: 0.3 }], ["board", 0.5, 1.2, "miner"], ["bench", 0, 0, "retired miner", { sit: 0, as: "resident" }], ["rowfire", 1.1, 0.7, "miner"], ["rowfire", -0.9, 1.1, "resident", { as: "resident" }], ["plough", 2.4, 2.6, "plough driver"], ["door:hardware", 2.0, 1.8, "shop hand", { face: 0 }], ["door:diner", -1.9, 2.0, "miner", { face: -0.7 }]],
    },
    // CAPE HARBOR: one street bent right round its bay, shops with their backs to
    // the hill, boats at the end of the piers, cottages out along the cape to the light
    4: {
      palette: { ground: 0x8d8f86, verge: 0x6f7560, road: 0x6d6c69, wood: 0x6b5a48, accent: 0x33505f, sidewalk: 0x8b8a84, edge: 0x7d7b74 }, biome: "port", level: 40, poles: -1, earth: { hex: 0x7f7c72, reach: 60, k: 0.5 }, surface: { street: "setts", yard: "slabs" },
      woods: { kind: "oak", step: 13, reach: 420, from: 30, inside: 60, top: 60, grade: 0.7, bare: 0.6, h: [5, 9.5] },
      bay: [[250, 330, 190, 250], [330, 760, 150, 400], [380, 1120, 260, 260]],
      kerbs: true, hauled: [["trawler", 76, 200, 2.69, 1], ["dory", 98, 147, 0.55, 2], ["trawler", 427, 208, -2.69, 0]],      // (granite both sides of the setts; boats out of the water on blocks)
      streets: [
        { name: "Harbour Street", half: 4.4, main: true, pts: [[12, 262], [36, 246], [44, 222], [70, 169], [124, 101], [193, 60], [250, 50], [307, 59], [376, 101], [430, 169], [457, 234], [470, 300]],
          left: [[home("Fisherman's Cottage", 0xb5654a), 15, 17], [home("Fisherman's Cottage", 0x8fa9b5), 15, 17], 4, [shop("NET LOFT", "hardware", 0x6b5a48), 16, 16], [shop("THE DROWNED BELL", "bar", 0x2f4a52, 2), 16, 16], [shop("SALT & PLEDGE", "pawn", 0x5f6b70), 16, 16], [shop("HARBOUR BANK", "bank", 0x8b8478, 2), 21, 17], [shop("CAPE CHANDLERY", "hardware", 0x35505c), 17, 16], 12, [shop("THE GALLEY", "food", 0xa9573c), 17, 16], [shop("OILSKINS", "clothing", 0xb99a3a), 16, 16],
            [shop("HARPOON & GUN", "guns", 0x46525a), 17, 16], [shop("BAY FUEL", "gas", 0x5a6a72), 28, 21], 4, [home("Captain's House", 0xe3ddd0, { storeys: 2, rent: 160 }), 20, 22], 14, [home("Fisherman's Cottage", 0x7d9a7f), 15, 17], 6, [home("Fisherman's Cottage", 0xd7c08a), 15, 17], 5, [home("Fisherman's Cottage", 0x9b5a52), 15, 17], 9, [home("Fisherman's Cottage", 0xc7d1cb), 15, 17], 6, [home("Fisherman's Cottage", 0x6f8f9f), 15, 17], 12, [home("Fisherman's Cottage", 0xb98a4e), 15, 17]],
          right: [150, [shop("FISH MARKET", "store", 0x4d7480), 21, 13], 40, [shop("BOAT SHED", "chop", 0x7a5a44, 1, { opts: { showroom: true } }), 20, 14], 30, [DEAD, 24, 14]] },
        { name: "Cape Lane", half: 3, lamps: 52, surf: "lane", pts: [[40, 238], [38, 290], [52, 360], [42, 430], [64, 505], [96, 572]],
          left: [24, [home("Fisherman's Cottage", 0x9b5a52), 14, 15], 10, [home("Fisherman's Cottage", 0xd9cfae), 14, 15], 18, [home("Fisherman's Cottage", 0x6f8f9f), 14, 15], 20, [home("Fisherman's Cottage", 0xb98a4e), 14, 15]], right: [150, [home("Fisherman's Cottage", 0xc7d1cb), 14, 15], 16, [home("Fisherman's Cottage", 0x8c6a5a), 14, 15]] },
        { name: "Ferry Lane", half: 3.4, pts: [[206, 12], [204, 34], [198, 58]], right: [[law("CAPE HARBOR SHERIFF", 0x8b8478, "clap", "gable", { body: 0xcdd3cf, trim: 0xf1ede2, roof: 0x4a5257 }), 20, 18]] },
      ],
      light: { x: 112, z: 612 }, mayor: { x: 200, z: 66 },
      view: { street: [96, 128, 62, 200], night: [110, 112, 84, 300] },
      piers: [[214, 84, 0, 1, 58], [292, 86, 0, 1, 66], [66, 300, 1, 0, 44], [434, 312, -1, 0, 46]],
      boats: [["trawler", 220, 118, 0, 0], ["trawler", 285.5, 128, 3.14, 1], ["trawler", 298.5, 112, 0, 2], ["dory", 209, 104, 0.1, 0], ["dory", 209.4, 122, -0.1, 1], ["dory", 92, 304, 1.57, 2], ["trawler", 402, 306, 1.57, 1], ["dory", 414, 317, 1.5, 0], ["trawler", 240, 230, 0.7, 2]],
      moor: [[295.2, 138, 0, "Speedboat"], [100, 296.8, 1.57, "Speedboat"]],
      life: [["nets", "Harbour Street", 0.20, -1, 0, "nets"], ["pots", "Harbour Street", 0.235, -1, 0.3, "pots"], ["fishboxes", "Harbour Street", 0.17, -1, 0.2], ["gulls", "Harbour Street", 0.22, -1, 0], ["gulls", "Harbour Street", 0.52, -1, 0], ["fire", "Harbour Street", 0.15, -1, 0, "quayfire"], ["nets", "Harbour Street", 0.42, -1, 0], ["fishboxes", "Harbour Street", 0.50, -1, 0], ["fishboxes", "by:fish market", 0.1, 0, 0], ["upturned", "Harbour Street", 0.36, -1, 0.5], ["anchor", "Harbour Street", 0.47, 1, 0], ["bench", "Harbour Street", 0.56, -1, 3.14, "bench"], ["board", "Harbour Street", 0.45, -1, 0, "board"], ["pots", "Harbour Street", 0.66, -1, 0], ["fishboxes", "Harbour Street", 0.55, -1, 0.4], ["nets", "Harbour Street", 0.53, -1, 0.3], ["upturned", "Harbour Street", 0.58, -1, 1.3], ["pots", "Harbour Street", 0.40, -1, 0.2], ["fishboxes", "Harbour Street", 0.63, -1, 0.1], ["drums", "Harbour Street", 0.51, -1, 0], ["bench", "Harbour Street", 0.38, -1, 3.14], ["crane", "Harbour Street", 0.60, -1, 3.14],
        // (out by the water: the quay is twenty metres deep, and what the boats need lies near the boats)
        ["nets", "Harbour Street", 0.10, -1, 0.5, "", 9], ["pots", "Harbour Street", 0.13, -1, 0.1, "", 14], ["bench", "Harbour Street", 0.24, -1, 3.14, "", 13], ["fishboxes", "Harbour Street", 0.29, -1, 0.3, "", 12], ["pots", "Harbour Street", 0.33, -1, 0.7, "", 14], ["nets", "Harbour Street", 0.47, -1, 0.2, "", 14], ["pots", "Harbour Street", 0.49, -1, 0, "", 18], ["bench", "Harbour Street", 0.53, -1, 3.14, "", 17], ["gulls", "Harbour Street", 0.45, -1, 0, "", 15], ["fishboxes", "Harbour Street", 0.70, -1, 0.2, "", 12], ["nets", "Harbour Street", 0.76, -1, 0.9, "", 12],
        ["fire", "Harbour Street", 0.72, -1, 0, "fire"], ["upturned", "Cape Lane", 0.4, -1, 0.8], ["pots", "Cape Lane", 0.7, -1, 0.2], ["nets", "Cape Lane", 0.25, 1, 0], ["mast", "by:fish market", 0.3, 0, 0], ["drums", "by:boat shed", 0.2, 0, 0], ["mast", "by:bay fuel", 0.2, 0, 0], ["logs", "by:boat shed", 0.6, 0, 1]],
      people: [["nets", -1.2, 1.3, "fisherman"], ["nets", 1.3, 1.2, "fisherman"], ["pots", 0.6, 1.9, "fisherman"], ["door:drowned bell", 2.1, 2.1, "deckhand", { face: 0.6 }], ["door:drowned bell", 2.9, 2.9, "deckhand", { face: -2.3 }], ["door:fish market", -2.2, 2.2, "fishmonger", { face: 0.2 }], ["bench", 0, 0, "old captain", { sit: 0, as: "resident" }], ["board", 0.4, 1.3, "deckhand"], ["fire", 1.1, 0.7, "fisherman"], ["fire", -1.0, 0.9, "deckhand"], ["quayfire", 1.1, 0.8, "fisherman"], ["quayfire", -1.0, 0.9, "deckhand"], ["quayfire", 0.2, -1.3, "fisherman"], ["door:salt", 2.0, 2.0, "deckhand", { face: 0.8 }], ["light", 6, 5, "lighthouse keeper", { face: 2.4 }], ["door:galley", -1.9, 2.1, "deckhand", { face: -0.6 }]],
    },
    // ORCHARD ROW: a crossroads, six buildings, and apples as far as you can see
    13: {
      palette: { ground: 0x7a7a52, verge: 0x66703f, road: 0x84745a, wood: 0x7a5a3c, accent: 0x8a3a2c, sidewalk: 0x8a8270, edge: 0x6b6a44 }, biome: "farmland", level: 34, poles: 1, earth: { hex: 0x74714a, reach: 90, k: 0.45 }, surface: { street: "lane", yard: "gravel" },
      woods: { kind: "apple", rows: [[-232, -150, -30, -34], [-232, 44, -30, 170], [30, 60, 190, 176], [44, -210, 190, -112]], step: 7.6, reach: 330, from: 8, inside: 400, top: 40, grade: 0.4, bare: 0, h: [3.6, 4.8] },
      road: { half: 11, line: [[12, 0], [210, 0]] },
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[14, 0], [190, 0]], left: [[shop("ROW GARAGE", "gas", 0x8a5a42), 28, 21]], right: [6, [shop("THE GRANGE STORE", "hardware", 0x9c4a38), 18, 17], 5, [shop("ROW DINER", "food", 0xb9a06a), 17, 16]] },
        { name: "Grange Lane", half: 3.1, main: true, lamps: 0, pts: [[-12, 0], [-48, 5], [-96, -7], [-150, 4], [-206, 0]], left: [62, [home("Orchard House", 0xe6dfcc, { storeys: 2, rent: 110 }), 22, 24]], right: [30, [shop("GRANGE HALL", "bar", 0xd9d2c0), 20, 18], 6, [law("SHERIFF, ORCHARD ROW", 0xb9b09a, "brick", "gable", { body: 0x8f4c37, trim: 0xece5d4, roof: 0x4d4a47 }), 20, 18], 31, [home("Picker's House", 0xc9b48a, { rent: 60 }), 16, 18]] },
        // the farmhouses, each with its own trees behind it, and the pickers' cottages
        { name: "Cider Lane", half: 3, lamps: 0, pts: [[13, -58], [60, -62], [120, -56], [176, -64]], left: [8, [home("Farmhouse", 0xe9e2cf, { storeys: 2, rent: 95 }), 21, 23], 8, [home("Farmhouse", 0xb5543c, { rent: 85 }), 20, 22], 10, [home("Farmhouse", 0xd8cfae, { storeys: 2, rent: 95 }), 21, 23], 8, [home("Farmhouse", 0x9fae96, { rent: 85 }), 20, 22]], right: [22, [home("Picker's House", 0xc9b48a, { rent: 60 }), 15, 17], 5, [home("Picker's House", 0xb9a27a, { rent: 60 }), 15, 17], 5, [home("Picker's House", 0xd2c3a0, { rent: 60 }), 15, 17], 5, [home("Picker's House", 0xa88f6a, { rent: 60 }), 15, 17]] },
        { name: "Windfall Lane", half: 3, lamps: 0, pts: [[-13, -98], [-70, -102], [-140, -94], [-206, -100]], left: [10, [home("Picker's House", 0xc4b08c, { rent: 60 }), 15, 17], 6, [home("Farmhouse", 0xe2d6bc, { rent: 85 }), 20, 22], 10, [home("Farmhouse", 0x8fa39a, { storeys: 2, rent: 95 }), 21, 23], 8, [home("Farmhouse", 0xc8a27e, { rent: 85 }), 20, 22], 8, [home("Picker's House", 0xb7a582, { rent: 60 }), 15, 17]], right: [14, [home("Farmhouse", 0xf0ead8, { storeys: 2, rent: 95 }), 21, 23], 12, [home("Picker's House", 0xcbb792, { rent: 60 }), 15, 17], 6, [home("Picker's House", 0xa99872, { rent: 60 }), 15, 17]] },
      ],
      barn: { x: -128, z: -30, ry: 0 }, mill: { x: -172, z: 26 }, stand: { x: -26, z: 24, ry: 0 }, mayor: { x: 30, z: 22 },
      park: [[-60, 14, 1.2, "Bison Hauler"], [66, 22, 0.2, "Bison Hauler"], [-104, -20, 2.9, "Bison Vista"]],
      life: [["tractor", "Grange Lane", 0.50, -1, 0.9, "tractor"], ["bales", "by:barn", 0.3, 0, 0.4], ["bales", "by:barn", 0.55, 0, 1.2], ["applecrates", "by:stand", 0.1, 0, 0, "crates"], ["applecrates", "by:barn", 0.8, 0, 0.3], ["scarecrow", "Grange Lane", 0.30, 1, 0], ["scarecrow", "Grange Lane", 0.86, -1, 0], ["bench", "by:grange store", 0.24, 0, 0, "bench"], ["kennel", "by:orchard house", 0.4, 0, 0], ["mast", "by:row garage", 0.2, 0, 0], ["mast", "by:barn", 0.0, 0, 0], ["board", "by:grange hall", 0.2, 0, 0, "board"]],
      people: [["tractor", 1.7, 1.2, "farmer", { face: 3.6 }], ["crates", 1.4, 1.1, "apple picker"], ["crates", -1.3, 1.2, "apple picker"], ["stand", 0, 3.2, "farm hand", { face: 3.14 }], ["bench", 0, 0, "farmer", { sit: 0, as: "resident" }], ["bench", 0, 0, "farmer", { sit: 1, as: "resident" }], ["door:grange hall", 2.2, 2.2, "farmer", { face: 0.5 }], ["barn", 6, 15, "farm hand", { face: 2.8 }]],
    },
    // RIVERGATE: the big dirty city. Towers and money by the exchange, warehouses down
    // Dock Road, Crown Hill behind its hedges, and the Bottoms, where nobody sweeps
    14: {
      palette: { ground: 0x7d7c74, verge: 0x67694f, road: 0x4a4a4b, wood: 0x5d5148, accent: 0x3c4046, sidewalk: 0x8a8881, edge: 0x77756c }, biome: "city", level: 26, tall: 11, poles: 1, wealth: 0.5, earth: { hex: 0x77736a, reach: 74, k: 0.55 }, surface: { street: "avenue", yard: "slabs" },
      woods: { kind: "oak", step: 15, reach: 430, from: 34, inside: 60, top: 90, grade: 0.8, bare: 0.66, h: [6, 11] },
      knoll: [[-175, -330, 150, 95, 46], [-330, -190, 90, 130, 38]],
      streets: [
        { name: "Market Street", fill: [DOWNTOWN], half: 5.6, main: true, pts: [[150, -12], [152, -80], [146, -160], [158, -262]],
          left: [[shop("GATE NEWS & TOBACCO", "store", 0x6d5a48), 15, 15], [shop("RIVERGATE TRUST", "bank", 0xb0a893, 9, { opts: { retail: true, stairs: true, dress: { style: "artdeco" } } }), 26, 24], [shop("GILT & SONS", "jewelry", 0x3f3a44, 3, { opts: { retail: true, dress: { style: "stone" } } }), 17, 17], [shop("THE BLACK CAT", "bar", 0x40303a, 3, { opts: { retail: true, dress: { style: "brick" } } }), 17, 17], [shop("NORTH GATE DRUGS", "pharmacy", 0x7d8a86), 16, 16], [home("Gate Apartments", 0x9a6b52, { storeys: 6, rent: 130 }), 24, 22]],
          right: [[shop("THE MERIDIAN", "clothing", 0x8d8375, 8, { opts: { retail: true, stairs: true, dress: { style: "artdeco" } } }), 24, 24], [shop("EXCHANGE ELECTRICAL", "electronics", 0x556068, 4, { opts: { retail: true, dress: { style: "stone" } } }), 18, 18], [shop("IRONSIDE GYM", "gym", 0x5a4a44, 2), 20, 18], [shop("CORNER BARBER", "barber", 0x8c4a40), 14, 14], [home("Exchange Flats", 0x7f7a70, { storeys: 7, rent: 150 }), 24, 22]] },
        { name: "Exchange Street", fill: [DOWNTOWN], half: 5, pts: [[12, -112], [80, -114], [148, -118], [236, -112], [318, -122]],
          left: [[shop("CITY PAWN & LOAN", "pawn", 0x5f6b70, 2), 16, 16], [shop("ANVIL ARMS", "guns", 0x4a4c50), 17, 16], 40, [home("Meridian House", 0x8a5c4a, { storeys: 5, rent: 120 }), 22, 20], [shop("GRAND EXCHANGE", "bank", 0xa79f8c, 11, { opts: { retail: true, stairs: true, dress: { style: "gothic" } } }), 28, 26], [home("Harrow Buildings", 0x6d6258, { storeys: 5, rent: 95 }), 22, 20]],
          right: [44, [shop("AUTOMAT", "food", 0xa43f35, 2), 18, 17], 40, [shop("SAINT BRIGID'S", "hospital", 0xc4c0b2, 4, { opts: { retail: false, stairs: true } }), 32, 26], [shop("SECOND ACT", "clothing", 0x7a6a70, 2), 16, 16], [home("Tenement", 0x7a4a3c, { storeys: 5, rent: 70 }), 22, 20]] },
        { name: "Gate Street", fill: [DOWNTOWN], half: 4.4, pts: [[12, -212], [88, -206], [150, -212], [250, -202]],
          left: [[home("Tenement", 0x6f4436, { storeys: 5, rent: 75 }), 22, 20], [shop("THE PORTCULLIS", "bar", 0x44352c, 2), 16, 16], [law("CITY MARSHAL", 0x7a746a, "stone", "flat", { body: 0xa39c8d }), 20, 18], 12, [home("Tenement", 0x84604c, { storeys: 4, rent: 80 }), 20, 20]], right: [[home("Tenement", 0x7d5343, { storeys: 5, rent: 75 }), 22, 20], 60, [home("Gate Flats", 0x6b6a66, { storeys: 6, rent: 100 }), 22, 20]] },
        { name: "Dock Road", wealth: 0.2, fill: [DOCKSIDE], half: 5.4, pts: [[152, 12], [158, 74], [148, 142], [172, 236]],
          left: [[shop("GATE MOTORS", "carlot", 0x54606a, 1, { opts: { showroom: true } }), 26, 24], [shop("DOCK ROAD AUTO", "chop", 0x4c4a46, 1, { opts: { showroom: true } }), 24, 22], [DEAD, 24, 22, "warehouse"], [shop("STEVEDORES'", "bar", 0x3f3a34), 16, 16]], right: [70, [shop("DOCKERS' SUPPLY", "hardware", 0x6b5a48, 2), 20, 18], [DEAD, 26, 22, "warehouse"]] },
        { name: "Foundry Row", wealth: 0.2, fill: [DOCKSIDE], half: 4.6, pts: [[12, 128], [78, 134], [148, 142], [246, 136]],
          left: [[shop("FOUNDRY FUEL", "gas", 0x5f5a54), 28, 22], [DEAD, 20, 18, "warehouse"], 34, [home("Foundry Houses", 0x6a4536, { storeys: 3, rent: 60 }), 20, 18]], right: [[home("Foundry Houses", 0x73503f, { storeys: 3, rent: 60 }), 20, 18], [shop("SLOPES CAFE", "food", 0x7f6a50), 15, 15], [DEAD, 18, 16, "warehouse"], 30, [home("Foundry Houses", 0x5f4034, { storeys: 3, rent: 60 }), 20, 18]] },
        { name: "Bottoms Road", wealth: 0.06, fill: [SLUM], half: 4.2, surf: "slum", yard: "gravel", lamps: 58, pts: [[-12, 98], [-60, 104], [-128, 92], [-188, 114], [-212, 184]],
          left: [[DEAD, 20, 18, "tenement"], [home("Tenement", 0x5d4136, { storeys: 4, rent: 45 }), 20, 18], [DEAD, 18, 18, "tenement"], 16, [shop("LAST ROUND", "bar", 0x3a2c28, 1), 15, 15], [home("SHACK", 0x5f523f, { rent: 25 }), 13, 13], [DEAD, 19, 17, "tenement"]], right: [[home("Tenement", 0x4f3a32, { storeys: 4, rent: 45 }), 20, 18], [shop("BOTTOMS LIQUOR", "store", 0x6a5a3c), 15, 15], 40, [DEAD, 18, 17, "tenement"], [home("SHACK", 0x6b5a44, { rent: 25 }), 13, 13], [home("SHACK", 0x574a3a, { rent: 25 }), 13, 13]] },
        { name: "Ash Alley", wealth: 0.04, fill: [SLUM], half: 3, surf: "slum", yard: "gravel", lamps: 0, pts: [[-118, 95], [-110, 150], [-70, 190], [-12, 188]],
          left: [16, [DEAD, 17, 17, "tenement"], [home("SHACK", 0x4d4337, { rent: 20 }), 13, 13], [home("SHACK", 0x5a4c3c, { rent: 20 }), 13, 13]], right: [18, [home("SHACK", 0x615340, { rent: 20 }), 13, 13], [home("Tenement", 0x54403a, { storeys: 4, rent: 40 }), 20, 18], [DEAD, 18, 17, "tenement"]] },
        { name: "Harrow Street", fill: [DOWNTOWN], half: 4.6, pts: [[244, -12], [240, -60], [236, -112], [250, -202], [256, -268]], left: [[shop("HARROW GRILL", "food", 0x8a3f32, 2), 17, 16]], right: [[shop("LANTERN PICTURES", "electronics", 0x4a3550, 4, { opts: { retail: true, dress: { style: "artdeco" } } }), 24, 22]] },
        { name: "Kiln Street", wealth: 0.08, fill: [SLUM], half: 3.8, surf: "slum", yard: "gravel", lamps: 70, pts: [[-190, 12], [-196, 60], [-188, 114]], left: [10], right: [14] },
        { name: "Crown Hill Drive", half: 4, yard: "lawn", grand: true, wealth: 0.96, lamps: 34, pts: [[-12, -84], [-62, -92], [-112, -140], [-104, -206], [-160, -250], [-232, -226], [-244, -160], [-196, -112], [-134, -122]],
          left: [22, [home("Crown Hill Villa", 0xe8e2d2, { storeys: 2, rent: 900, opts: { stairs: true, dress: { style: "greekrev" } } }), 32, 32], [home("Crown Hill Villa", 0xd9c7a4, { storeys: 2, rent: 950, opts: { stairs: true, dress: { style: "manor" } } }), 34, 32], [home("Crown Hill Villa", 0xe5dcc8, { storeys: 2, rent: 980, opts: { stairs: true, dress: { style: "spanish" } } }), 32, 32], 8, [home("Crown Hill Villa", 0xf0ebe0, { storeys: 2, rent: 1200, opts: { stairs: true, dress: { style: "romanvilla" } } }), 36, 34]],
          right: [30, [home("Crown Hill Villa", 0xcfc4b0, { storeys: 2, rent: 880, opts: { stairs: true, dress: { style: "queenanne" } } }), 30, 30], [home("Crown Hill Villa", 0xe2dccf, { storeys: 2, rent: 940, opts: { stairs: true, dress: { style: "manor" } } }), 32, 30], 40, [home("Crown Hill Villa", 0xd8d2c2, { storeys: 2, rent: 990, opts: { stairs: true, dress: { style: "greekrev" } } }), 32, 30]] },
      ],
      gate: { x: 0, z: -292 }, mayor: { x: 134, z: -92 },
      school: { x: 72, z: 47, nx: 0, nz: -1 }, stops: [[25, -13.4]],
      ghost: { on: "LAST ROUND", text: ["LAST ROUND  -  COLD BEER"], side: 1 },
      camps: [[-84, 132, 3.6, 4.0, 0.3], [-131, 67, -4.2, 2.8, 2.6]],
      view: { street: [151, -36, 148, -150], night: [153, -60, 146, -170], end: [-70, 104, -170, 98], row: [-108, -152, -150, -240], road: [7, -205, 0, -292] },
      park: [[128, 44, 0.1, "Bison Hauler"], [-66, 88, 1.5, "Bison Vista"], [-111.5, -132.1, 0.55, "Falcone Rondine"], [-224, -244, 1.9, "Adler 901 Turbo"], [-100, -190, 2.96, "Vitesse Millenne"], [166.9, 202.5, -2.85, "Bison Rampart"], [61, 136.1, 1.48, "Bison Hauler"], [150.8, -150, -3.12, "Metro Cab"], [146.5, -39.1, -0.04, "Metro Cab"]],
      life: [["newsstand", "Market Street", 0.18, 1, 0, "news"], ["hydrant", "Market Street", 0.3, -1, 0], ["dumpster", "by:black cat", 0.7, 0, 0], ["dumpster", "by:automat", 0.4, 0, 0], ["bench", "Market Street", 0.5, 1, 0, "bench"], ["statue", "Exchange Street", 0.36, 1, 0], ["board", "Exchange Street", 0.5, -1, 0], ["hydrant", "Exchange Street", 0.7, 1, 0], ["dumpster", "by:grand exchange", 0.6, 0, 0], ["hydrant", "Gate Street", 0.4, -1, 0], ["dumpster", "by:meridian house", 0.5, 0, 0],
        ["fishboxes", "Dock Road", 0.4, -1, 0, "dock"], ["drums", "Dock Road", 0.55, 1, 0], ["crane", "Dock Road", 0.9, -1, 0], ["logs", "Foundry Row", 0.5, 1, 0], ["coal", "Foundry Row", 0.62, -1, 0], ["mast", "Dock Road", 0.75, 1, 0], ["tyres", "by:dock road auto", 0.2, 0, 0], ["wreck", "by:dock road auto", 0.45, 0, 1],
        ["fire", "Bottoms Road", 0.30, 1, 0, "fire1"], ["fire", "Bottoms Road", 0.68, -1, 0, "fire2"], ["fire", "Ash Alley", 0.5, 1, 0, "fire3"], ["wreck", "Bottoms Road", 0.42, -1, 0.6], ["wreck", "Ash Alley", 0.3, -1, 1.1], ["wreck", "Bottoms Road", 0.9, 1, 0.2], ["shanty", "Bottoms Road", 0.55, 1, 0, "shanty"], ["shanty", "Ash Alley", 0.62, -1, 0.3], ["shanty", "Ash Alley", 0.8, 1, -0.2], ["junk", "Bottoms Road", 0.22, -1, 0], ["junk", "Ash Alley", 0.42, 1, 0.8], ["junk", "Bottoms Road", 0.78, 1, 1.5], ["dumpster", "Ash Alley", 0.15, 1, 0.2], ["burnt", "Bottoms Road", 0.6, -1, 0], ["burnt", "Ash Alley", 0.9, -1, 0], ["tyres", "Bottoms Road", 0.48, 1, 0], ["washing", "Ash Alley", 0.7, 1, 1.57],
        ["fountain", "by:crown", 0.4, 0, 0], ["gatehouse", "Crown Hill Drive", 0.03, 1, 0, "lodge"], ["statue", "Crown Hill Drive", 0.45, -1, 0]],
      people: [["news", 0.6, 1.6, "newspaper man", { as: "resident" }], ["door:rivergate trust", 2.2, 2.2, "bank guard", { face: 0, as: "professional" }], ["door:grand exchange", -2.6, 2.6, "broker", { face: 0.4, as: "professional" }], ["door:grand exchange", -3.4, 3.3, "broker", { face: -2.6, as: "professional" }], ["door:meridian", 2.0, 2.0, "doorman", { face: 0, as: "professional" }], ["door:black cat", 2.1, 2.1, "doorman", { face: 0.2 }], ["bench", 0, 0, "clerk", { sit: 0, as: "professional" }],
        ["dock", 0.8, 1.6, "docker"], ["dock", -1.0, 1.7, "docker"], ["door:stevedores", 2.0, 2.2, "docker", { face: 0.7 }], ["door:dockers", -2.2, 2.0, "docker", { face: -0.4 }],
        ["fire1", 1.1, 0.8, "vagrant"], ["fire1", -1.0, 0.9, "vagrant"], ["fire1", 0.1, -1.3, "vagrant"], ["fire2", 1.0, 0.9, "vagrant"], ["fire2", -1.1, 0.6, "vagrant"], ["fire3", 1.1, 0.7, "vagrant"], ["fire3", -0.9, 1.0, "vagrant"], ["shanty", 0.4, 2.3, "vagrant", { face: 0.4 }], ["door:last round", 2.1, 2.1, "tough", { face: 0.6 }], ["door:last round", 2.9, 2.8, "tough", { face: -2.3 }], ["door:bottoms liquor", -2.0, 2.0, "tough", { face: 0.1 }],
        ["lodge", 1.8, 2.0, "gate guard", { face: 0, as: "professional" }]],
    },
    // SALT FLATS: the last town before the line. A fence across the desert, one way
    // through it, and everybody here lives off somebody who is waiting
    1: {
      palette: { ground: 0xb79a6c, verge: 0xa88d63, road: 0x8d7650, wood: 0x8a6a44, accent: 0x2f6f74, sidewalk: 0xb8a884, edge: 0x7a6346 }, biome: "desert", level: 34, poles: 1, wealth: 0.3, earth: { hex: 0x9a7f58, reach: 150, k: 0.8 }, surface: { street: "dirt", yard: "gravel" },
      woods: { kind: "sage", step: 8.5, reach: 380, from: 14, inside: 260, top: 60, grade: 0.7, bare: 0.55, h: [0.6, 1.5], rare: { kind: "dead", share: 0.012, h: [4, 7] } },
      road: { half: 11, set: 9, line: [[14, 0], [236, 0]] },
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[108, 0], [226, 0]], left: [4, [shop("DUTY FREE", "store", 0x2f6f74, 2), 22, 20], 3, [shop("LAST FUEL", "gas", 0xb79a6c), 28, 22]], right: [[shop("CASA DE CAMBIO", "bank", 0xd9c79a, 2), 22, 19], 2, [shop("LA LINEA", "bar", 0xa8473a), 17, 16], 2, [shop("LINE ARMS", "guns", 0x6a6250), 17, 16], 3, [shop("ORO Y PLATA", "pawn", 0xc99a4a), 16, 16]] },
        { name: "Calle Real", half: 4.4, main: true, pts: [[12, 74], [62, 66], [116, 84], [168, 78], [226, 92]],
          left: [[home("Adobe House", 0xe4d2b0, { opts: { dress: { style: "adobe" } } }), 16, 16], [shop("FARMACIA", "pharmacy", 0xe0dccb), 15, 15], [home("Adobe House", 0xd39a78, { opts: { dress: { style: "adobe" } } }), 16, 16], [law("BORDER SHERIFF", 0xc9ab84, "adobe", "portal", { body: 0xcfae86 }), 18, 17], [shop("BOTAS FINAS", "clothing", 0xb5713e), 16, 15], [home("Adobe House", 0x9fb9a6, { opts: { dress: { style: "adobe" } } }), 16, 16]],
          right: [44, [shop("TRES HERMANOS", "food", 0xc4553a), 18, 16], [shop("LLANTERA DEL SUR", "chop", 0x8a6a4a, 1, { opts: { showroom: true } }), 22, 20], [home("Adobe House", 0xe8dcc2, { opts: { dress: { style: "adobe" } } }), 16, 16], [home("Adobe House", 0xc98f6a, { opts: { dress: { style: "adobe" } } }), 16, 16]] },
        { name: "Mercado", half: 3.2, pts: [[116, 86], [110, 126], [138, 162], [192, 168], [224, 146]],
          left: [16, [home("Adobe House", 0xd9b48c, { opts: { dress: { style: "adobe" } } }), 15, 15], 6, [home("SHACK", 0x9c7b4e, { rent: 25 }), 13, 13], [home("SHACK", 0x8a6a48, { rent: 25 }), 13, 13]], right: [12, [home("Adobe House", 0xb7c4b2, { opts: { dress: { style: "adobe" } } }), 15, 15], [home("SHACK", 0x8d6f48, { rent: 25 }), 13, 13], 8, [home("Trailer", 0xd8d2c0, { rent: 35 }), 20, 9]] },
        { name: "Line Road", half: 3.4, lamps: 60, pts: [[222, -12], [218, -64], [226, -124], [214, -186]], right: [26], left: [30, [home("SHACK", 0x7f6242, { rent: 20 }), 13, 13], [home("SHACK", 0x94744c, { rent: 20 }), 13, 13], 10, [home("Trailer", 0xc9c0a8, { rent: 35 }), 20, 9], [home("SHACK", 0x86694a, { rent: 20 }), 13, 13]] },
      ],
      church: { x: 58, z: 104, nx: 0, nz: -1, style: "mission" }, border: { x: 250, z: 0, half: 420 }, mayor: { x: 84, z: 74 },
      view: { street: [148, 5, 250, 0], end: [70, 76, 160, 80], night: [186, 6, 250, 0], row: [222, -38, 214, -130], road: [282, 5, 200, 0] },
      park: [[126, 11.5, 1.57, "Bison Rampart"], [139, 11.5, 1.57, "Bison Hauler"], [170, -11.5, 1.57, "Bison Rampart"], [186, -11.5, 1.57, "Bison Vista"], [204, 11.5, 1.57, "Bison Hauler"], [30, 82, 0.3, "Bison Vista"], [149, 83.4, 1.77, "Bison Hauler"]],
      life: [["stall", "Mercado", 0.10, 1, 0, "stall1"], ["stall", "Mercado", 0.16, -1, 0, "stall2"], ["stall", "Mercado", 0.24, 1, 0], ["stall", "Mercado", 0.32, -1, 0, "stall3"], ["stall", "Mercado", 0.40, 1, 0], ["stall", "Calle Real", 0.55, -1, 0], ["applecrates", "Mercado", 0.28, 1, 0.2], ["luggage", "Highway", 0.60, 1, 0, "queue1"], ["luggage", "Highway", 0.80, -1, 0, "queue2"], ["bench", "Highway", 0.70, 1, 0, "bench"],
        ["fountain", "Calle Real", 0.36, 1, 0], ["washing", "Mercado", 0.6, 1, 0.4], ["washing", "Line Road", 0.4, 1, 0.3], ["fire", "Line Road", 0.30, 1, 0, "linefire"], ["fire", "Mercado", 0.55, -1, 0, "campfire"], ["shanty", "Line Road", 0.5, -1, 0.2, "camp"], ["shanty", "Line Road", 0.6, -1, -0.3], ["shanty", "Line Road", 0.75, 1, 0.1], ["wreck", "Line Road", 0.9, -1, 0.7], ["tyres", "by:llantera", 0.2, 0, 0], ["tyres", "by:llantera", 0.3, 0, 0], ["wreck", "by:llantera", 0.6, 0, 1.2], ["junk", "Line Road", 0.35, -1, 0.4], ["kennel", "Mercado", 0.7, -1, 0], ["board", "Calle Real", 0.2, -1, 0], ["mast", "by:last fuel", 0.2, 0, 0], ["mast", "Line Road", 0.15, 1, 0], ["drums", "by:last fuel", 0.6, 0, 0]],
      people: [["border", -2.6, 11, "border guard", { face: -1.57, as: "professional", opts: { armed: true, weapon: "Carbine" } }], ["border", -2.6, -11, "border guard", { face: -1.57, as: "professional", opts: { armed: true, weapon: "Carbine" } }], ["border", -9, 16, "border guard", { face: 0, as: "professional", opts: { armed: true, weapon: "Pistol" } }], ["border", 6, -12, "border guard", { face: 1.57, as: "professional", opts: { armed: true, weapon: "Pistol" } }],
        ["queue1", 0.8, 1.4, "traveller", { as: "resident" }], ["queue1", -0.9, 1.5, "traveller", { as: "resident" }], ["queue2", 0.7, 1.5, "traveller", { as: "resident" }], ["bench", 0, 0, "traveller", { sit: 0, as: "resident" }], ["bench", 0, 0, "traveller", { sit: 1, as: "resident" }],
        ["stall1", 0, -0.9, "stallholder", { face: 0 }], ["stall1", 0.6, 1.8, "shopper", { as: "resident" }], ["stall2", 0, -0.9, "stallholder", { face: 0 }], ["stall3", 0, -0.9, "stallholder", { face: 0 }], ["stall3", -0.7, 1.9, "shopper", { as: "resident" }], ["linefire", 1.1, 0.8, "drifter"], ["linefire", -1.0, 0.9, "drifter"], ["campfire", 1.0, 0.8, "drifter"], ["camp", 0.4, 2.3, "drifter", { face: 0.3 }], ["door:la linea", 2.1, 2.1, "money changer", { face: 0.2 }], ["door:cambio", -2.4, 2.4, "money changer", { face: 0 }]],
    },
    // WESTHAVEN: a mile of cars. Two highways cross here and every lot on the
    // front sells, mends or strips; the auction and the breakers are behind it
    3: {
      palette: { ground: 0x76785a, verge: 0x66703f, road: 0x55565a, wood: 0x6b5a48, accent: 0xb0412f, sidewalk: 0x8b8a84, edge: 0x6f6e5a }, biome: "farmland", level: 34, poles: 1, wealth: 0.45, earth: { hex: 0x7c776a, reach: 70, k: 0.55 }, surface: { street: "avenue", yard: "gravel" },
      woods: { kind: "oak", step: 15, reach: 400, from: 26, inside: 130, top: 60, grade: 0.7, bare: 0.72, h: [5, 9.5] },
      road: { half: 11, set: 23, line: [[-330, 0], [330, 0]] },
      streets: [
        { name: "Motor Mile West", highway: true, half: 11, yard: "tarmac", pts: [[-322, 0], [-22, 0]],
          left: [[lot("PRAIRIE TRUCKS", 0x3f5a78, 1, 0.9, ["Bison Rampart", "Bison Hauler", "Bison Frontier", "Bison Rampart", "Bison Rampart", "Bison Frontier", "Bison Hauler", "Voltra Colossus", "Bison Rampart", "Bison Hauler"]), 30, 21], 14, [shop("THE BLUE PLATE", "food", 0x7fa0a8), 18, 15], 14, [lot("HONEST AL'S USED CARS", 0xc9a23a, 1, 0.5, ["Kotori Sprout", "Bison Vista", "Kotori Pip", "Bison Vista", "Bison Hauler", "Kotori Sprout", "Metro Cab", "Kotori Pip", "Bison Vista", "Kotori Kaze", "Bison Stampede", "Kotori Sprout"]), 24, 18], 16, [shop("AUTO CREDIT BANK", "bank", 0xa8a294, 2), 24, 18], 9, [lot("BIG SKY VANS", 0x5f7f8f, 1, 0.75, ["Bison Hauler", "Bison Hauler", "Bison Frontier", "Bison Hauler", "Bison Hauler", "Bison Frontier", "Bison Hauler", "Bison Hauler"]), 24, 18], 14, [lot("MIDWAY AUTO SALES", 0xb0412f, 1, 0.7, ["Bison Vista", "Bison Eldorado", "Kotori Kaze", "Bison Stampede", "Bison Vista", "Kotori Pip", "Bison Apex", "Bison Vista", "Voltra Ion", "Bison Stampede"]), 26, 18]],
          right: [[shop("MILE FUEL", "gas", 0xb0412f), 30, 22], 12, [lot("SECOND CHANCE AUTO", 0x8a5a3a, 1, 0.6, ["Bison Vista", "Kotori Kaze", "Bison Stampede", "Kotori Pip", "Bison Eldorado", "Bison Vista", "Kotori Sprout", "Bison Rampart"]), 24, 18]] },
        { name: "Motor Mile East", highway: true, half: 11, yard: "tarmac", pts: [[22, 0], [322, 0]],
          left: [100, 14, [shop("THE DIPSTICK", "bar", 0x5a4a3a), 19, 16], 92, [lot("GRAND MARQUE", 0xd8d4c8, 2, 1, ["Falcone Vortice", "Vitesse Aurore", "Albion Kestrel", "Falcone Saetta", "Albion Obelisk", "Falcone Lido", "Adler Massiv", "Vitesse Millenne", "Falcone Tempesta", "Falcone Furia", "Adler 901 Turbo", "Albion Menhir", "Albion Spinnaker", "Adler Schwinge", "Vitesse Couronne", "Falcone Artiglio", "Albion Halcyon", "Falcone Maratona", "Adler Meridian"]), 30, 22]],
          right: [4, [shop("PARTS BARN", "hardware", 0x7a3a2c, 1), 26, 20], 12, [lot("WESTHAVEN MOTORS", 0x9aa7ad, 2, 1, ["Bison Vista", "Bison Stampede", "Voltra Ion", "Voltra Halo", "Bison Apex", "Voltra Surge", "Bison Frontier", "Voltra Nova", "Bison Eldorado", "Kotori Kaze"]), 34, 22], 16, [shop("CHROME & CUSTOM", "chop", 0x7a2f6a, 1, { opts: { showroom: true } }), 26, 22], 12, [shop("PAWN & TITLE LOANS", "pawn", 0xb79a3a), 17, 16]] },
        { name: "Auction Road", half: 4.4, main: true, pts: [[-150, 13], [-154, 70], [-140, 126], [-104, 166], [-62, 184]],
          left: [34, [law("WESTHAVEN SHERIFF", 0x9a9384, "brick", "hip", { body: 0x9a624a, roof: 0x55595b }), 20, 18], 10, [shop("TWO BROTHERS BODY SHOP", "chop", 0x5f6b70, 1, { opts: { showroom: true } }), 22, 20], 6, [home("House", 0xa9a28c), 17, 20]], right: [66, [DEAD, 24, 20, "warehouse"], [home("House", 0x8fa08c), 17, 20], [DEAD, 22, 19, "warehouse"], [shop("THE GAVEL", "bar", 0x6a4a32), 16, 16]] },
        { name: "Breakers Lane", half: 3.6, surf: "gravel", pts: [[13, 128], [62, 136], [118, 122], [172, 132], [214, 126]],
          left: [22, [home("Trailer", 0xb9b4a4, { rent: 35 }), 20, 9], [shop("COUNTY SALVAGE", "chop", 0x6e4a34, 1, { opts: { showroom: true } }), 22, 20], [home("Trailer", 0xc9c0a8, { rent: 35 }), 20, 9]], right: [20, [DEAD, 24, 20, "warehouse"], 34, [home("Trailer", 0xa8b0ac, { rent: 35 }), 20, 9], 12, [home("SHACK", 0x7a6a54, { rent: 25 }), 13, 13]] },
        { name: "Orchard Street", half: 4.0, pts: [[-13, -92], [-60, -100], [-112, -92], [-160, -108], [-204, -104]],
          left: [14, [home("House", 0xd8cdb4), 18, 20], [home("House", 0x9fb0b8), 18, 20], [home("House", 0xc7a58a), 18, 20], [home("House", 0xb9c0a8), 18, 20], [shop("ORCHARD STREET GROCERY", "store", 0x8a5a3a), 15, 15]],
          right: [16, [home("House", 0xc9c2b0, { storeys: 2, rent: 120 }), 18, 20], [home("House", 0xa88f7a), 18, 20], [home("House", 0xd2c8a0), 18, 20], [home("House", 0x93a59a), 18, 20]] },
      ],
      auction: { x: -58, z: 206 }, outfitter: { x: 45.4, z: -186, q: 1, name: "Westhaven Horse Exchange", sub: "TACK   BOOTS   HATS   HORSES EVERY DAY", sign: "#22405a", tone: { wall: 0x6f7a63, batten: 0x58624e, front: 0x8d9478, gate: 0x8a2f24 } }, mayor: { x: -140, z: 60 }, church: { x: 60, z: -128, nx: 0, nz: 1, style: "chapel" },
      view: { street: [-252, -13, -172, -30], end: [-54, 186, -60, 204], row: [96, 131, 180, 128], road: [250, 5, 150, 22], night: [-206, -8, -120, -34], scene: [-58, 194, -58.6, 212] },
      park: [[-110, 128, 0.9, "Bison Hauler"], [-88, 142, 1.1, "Bison Rampart"], [-110, 165.6, 0.86, "Bison Hauler"], [30, 122, 1.6, "Bison Hauler"], [-61, -96.6, 1.63, "Bison Vista"]],
      life: [["wreck", "Breakers Lane", 0.18, 1, 0.4], ["crushed", "Breakers Lane", 0.30, -1, 0, "stacks", 2.6], ["crushed", "Breakers Lane", 0.42, -1, 0.1, "", 2.6], ["wreck", "Breakers Lane", 0.36, 1, 1.3], ["tyres", "Breakers Lane", 0.5, 1, 0], ["crushed", "Breakers Lane", 0.62, -1, 0, "", 2.6], ["crushed", "Breakers Lane", 0.7, -1, 0.05, "", 2.6], ["wreck", "Breakers Lane", 0.78, 1, 2.2], ["crane", "Breakers Lane", 0.55, -1, 0.8, "magnet"], ["junk", "Breakers Lane", 0.86, 1, 0.4], ["fire", "Breakers Lane", 0.66, 1, 0, "breakfire"], ["crushed", "Breakers Lane", 0.94, -1, 0, "", 2.6], ["kennel", "Breakers Lane", 0.24, -1, 0], ["drums", "Breakers Lane", 0.9, 1, 0],
        ["tyres", "by:two brothers", 0.2, 0, 0], ["wreck", "by:two brothers", 0.55, 0, 0.8], ["tyres", "by:county salvage", 0.7, 0, 0], ["wreck", "by:county salvage", 0.45, 0, 2.0], ["tyres", "by:chrome", 0.3, 0, 0], ["bench", "Auction Road", 0.3, 1, 0, "bench"], ["board", "Auction Road", 0.12, -1, 0, "board"], ["mast", "by:mile fuel", 0.2, 0, 0], ["mast", "Auction Road", 0.5, 1, 0], ["mast", "Breakers Lane", 0.35, 1, 0], ["hydrant", "Orchard Street", 0.3, 1, 0], ["washing", "Breakers Lane", 0.98, 1, 0.3]],
      people: [["door:prairie", 3.2, 4.4, "car salesman", { face: 0, as: "professional", opts: { wealth: 0.5 } }], ["door:honest al", -3.0, 5.2, "car salesman", { face: 0.3, as: "professional", opts: { wealth: 0.4 } }], ["door:second chance", 2.8, 4.8, "car salesman", { face: 0, as: "professional" }], ["door:grand marque", 3.4, 4.2, "car salesman", { face: 0, as: "professional", opts: { wealth: 0.8 } }], ["door:westhaven motors", -3.4, 4.2, "car salesman", { face: 0, as: "professional", opts: { wealth: 0.6 } }],
        ["door:honest al", 2.6, 11.4, "shopper", { face: 2.6, as: "resident" }], ["door:honest al", 1.8, 12.0, "shopper", { face: 3.4, as: "resident" }], ["door:prairie", -2.2, 11.8, "farmer", { face: 3.6, as: "resident" }], ["door:westhaven motors", 2.4, 11.6, "shopper", { face: 2.8, as: "resident" }],
        ["breakfire", 1.1, 0.8, "scrap dealer"], ["breakfire", -1.0, 0.9, "mechanic"], ["stacks", 0.4, 3.6, "scrap dealer", { face: 3.14 }], ["door:two brothers", 3.4, 2.6, "mechanic", { face: 0.4 }], ["door:county salvage", -3.2, 2.6, "mechanic", { face: -0.3 }], ["bench", 0, 0, "farmer", { sit: 0, as: "resident" }], ["board", 0.5, 1.2, "farmer", { as: "resident" }]],
    },
    // MESA VERDE: oil. The field and its flare south of the road, the company
    // town facing it across the highway, and the mesa it is named after behind (mesas.js)
    7: {
      palette: { ground: 0xb58f62, verge: 0xa3835a, road: 0x6f665a, wood: 0x7f6242, accent: 0x2f5a4a, sidewalk: 0xb09a78, edge: 0x7a5f42 }, biome: "desert", level: 46, poles: 1, wealth: 0.4, earth: { hex: 0x6f5a42, reach: 110, k: 0.72 }, surface: { street: "avenue", yard: "gravel" },
      woods: { kind: "sage", step: 9, reach: 380, from: 16, inside: 240, top: 60, grade: 0.7, bare: 0.6, h: [0.6, 1.4], rare: { kind: "dead", share: 0.008, h: [4, 6] } },
      road: { half: 11, set: 9, line: [[-150, 0], [330, 0]] },
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[-60, 0], [330, 0]],
          left: [186, 6, [shop("DERRICK DINER", "food", 0xb5533a), 20, 16], 3, [shop("ROUGHNECK SALOON", "bar", 0x5a3a2a, 2), 20, 18], 3, [shop("MESA SUPPLY", "hardware", 0x7a6a4a), 22, 18]],
          right: [92, [shop("COMPANY FUEL", "gas", 0x2f5a4a), 30, 22], 90, [shop("PAYDAY LOANS", "pawn", 0xb79a3a), 16, 15], 3, [shop("TRUCK & RIG REPAIR", "chop", 0x5f6b70, 1, { opts: { showroom: true } }), 26, 22]] },
        { name: "Company Street", half: 4.4, main: true, pts: [[124, -13], [128, -54], [116, -96], [140, -138], [176, -160]],
          left: [22, [shop("MESA NATIONAL BANK", "bank", 0xcfb98a, 2), 22, 18], [shop("DESERT OUTFITTERS", "clothing", 0xb5713e), 16, 15], [home("Bunkhouse", 0x9a8a6a, { storeys: 2, rent: 55 }), 20, 18], [home("Bunkhouse", 0x8a7a5c, { storeys: 2, rent: 55 }), 20, 18], [law("MESA VERDE SHERIFF", 0xb08a5a, "adobe", "portal", { body: 0xb07a52, trim: 0x4f3626 }), 20, 18]],
          right: [22, [shop("COMPANY STORE", "store", 0x2f5a4a, 2), 20, 17], [shop("DR. HALE, PHARMACY", "pharmacy", 0xd8d2bc), 15, 15], [home("Foreman's House", 0xd8c49a, { rent: 140 }), 20, 22], [home("Bunkhouse", 0xa08e6c, { storeys: 2, rent: 55 }), 20, 18]] },
        { name: "Camp Road", half: 3.6, surf: "dirt", lamps: 48, pts: [[134, -98], [176, -90], [216, -104], [262, -96], [300, -110]],
          left: [18, [home("Trailer", 0xc9c0a8, { rent: 35 }), 20, 9], [home("Trailer", 0xb9b4a4, { rent: 35 }), 20, 9], [home("Trailer", 0xa8b0ac, { rent: 35 }), 20, 9], [home("Trailer", 0xd2c8ae, { rent: 35 }), 20, 9]], right: [16, [home("Trailer", 0xbfb59c, { rent: 35 }), 20, 9], [home("Trailer", 0x9fa8a4, { rent: 35 }), 20, 9], [home("Trailer", 0xc4baa2, { rent: 35 }), 20, 9], [home("SHACK", 0x86694a, { rent: 25 }), 13, 13]] },
        { name: "Tank Road", half: 4.2, surf: "gravel", lamps: 56, pts: [[152, 13], [156, 46], [150, 78]] },
      ],
      outfitter: { x: 60, z: 45, q: 0, name: "Mesa Verde Stock & Saddlery", sub: "SADDLES   ROPE   BOOTS   GOOD HORSES", sign: "#7a4a1c", tone: { wall: 0xb98a5c, batten: 0xa67a50, front: 0xa8835a, trim: 0x4b7f78, gate: 0x4b7f78 }, dirt: 0x4c3822, gravel: 0x574733 }, yard: { x: -30, z: -90, q: 3, name: "Republic Range Office", dirt: 0x4c3822 },
      oil: { x: 153, z: 146 }, jacks: [[-46, -40, 0.6], [-20, 62, 2.1], [6, 54, 1.2], [66, 108, 0.2], [262, 62, 2.8], [250, 100, 1.6], [250, 150, 0.4], [242, 196, 2.2], [40, 164, 1.0], [62, 206, 2.6]], mayor: { x: 92, z: -72 }, church: { x: 178, z: -196, nx: 0, nz: 1, style: "mission" },
      view: { scene: [158, 26, 153, 140], street: [250, 3, 160, 60], end: [128, -58, 116, -130], row: [250, -100, 180, -92], road: [330, 5, 240, 20], night: [214, 14, 150, 130] },
      park: [[120, -67.6, 0.4, "Bison Rampart"], [152.4, -90.6, 1.32, "Bison Hauler"], [252, -84, 1.5, "Bison Rampart"], [217.8, -106.6, -1.54, "Bison Frontier"], [158.1, 30.5, -2.99, "Bison Hauler"], [226, -17, 1.57, "Bison Rampart"]],
      life: [["drums", "Tank Road", 0.4, 1, 0], ["board", "Company Street", 0.12, -1, 0, "board"], ["bench", "Company Street", 0.3, 1, 0, "bench"], ["fire", "Camp Road", 0.5, 1, 0, "campfire"], ["washing", "Camp Road", 0.3, -1, 0.3], ["washing", "Camp Road", 0.8, 1, 0.2], ["mast", "Tank Road", 0.8, 1, 0], ["mast", "by:company fuel", 0.2, 0, 0], ["junk", "Camp Road", 0.92, -1, 0.4], ["wreck", "by:truck & rig", 0.4, 0, 0.8], ["tyres", "by:truck & rig", 0.7, 0, 0], ["kennel", "Camp Road", 0.65, -1, 0], ["dumpster", "by:roughneck", 0.6, 0, 0], ["logs", "Tank Road", 0.15, -1, 0.2]],
      people: [["oil", -36, -38, "roughneck", { face: 0.4 }], ["oil", -30, -46, "tanker driver", { face: 2.0 }], ["oil", 40, 16, "roughneck", { face: 0.6 }], ["oil", 46, 15, "roughneck", { face: -0.5 }], ["oil", 26, -4, "engineer", { face: 1.8, as: "professional" }], ["oil", 14, -20, "roughneck", { face: 0.9 }], ["oil", -8, -66, "gate guard", { face: 3.14, as: "professional", opts: { armed: true, weapon: "Pistol" } }],
        ["campfire", 1.1, 0.8, "roughneck"], ["campfire", -1.0, 0.9, "roughneck"], ["campfire", 0.2, -1.2, "roughneck"], ["bench", 0, 0, "retired driller", { sit: 0, as: "resident" }], ["board", 0.5, 1.2, "roughneck"], ["door:roughneck", 2.2, 2.2, "roughneck", { face: 0.3 }], ["door:roughneck", -2.4, 2.4, "roughneck", { face: -0.2 }], ["door:derrick diner", 2.4, 2.4, "waitress", { face: 0 }]],
    },
    // MARIGOLD: a desert strip that blooms orange after rain. Planes for sale on
    // the apron, a field of dead airliners past the runway, and a town that lives off both
    10: {
      palette: { ground: 0xc19a5e, verge: 0xb58a45, road: 0x7a7266, wood: 0x8a6a44, accent: 0xd0761f, sidewalk: 0xc2ab84, edge: 0x7a6346 }, biome: "desert", level: 40, poles: 1, wealth: 0.55, earth: { hex: 0xc58a34, reach: 170, k: 0.5 }, surface: { street: "avenue", yard: "gravel" },
      woods: { kind: "bloom", step: 2.7, reach: 270, from: 5, inside: 270, top: 60, grade: 0.6, bare: 0.53, drift: 1, h: [0.75, 1.35], rare: { kind: "sage", share: 0.06, h: [0.6, 1.3] } },
      road: { half: 11, set: 9, line: [[0, -190], [0, 150]] },
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[0, -196], [0, 120]],
          left: [[shop("STARLITE DRIVE-IN", "food", 0xd0761f), 22, 18], 40, [shop("SKYWAY FUEL", "gas", 0x3f7f8a), 30, 22]], right: [[shop("BLOOM & BOOTS", "clothing", 0xb5713e), 17, 16], 3, [shop("HIGH DESERT PAWN", "pawn", 0x6a5a7a), 16, 15]] },
        { name: "Flightline Road", half: 4.4, main: true, pts: [[13, -76], [60, -80], [110, -70], [146, -44], [150, -4], [152, 40]],
          left: [16, [shop("AERO PARTS", "hardware", 0x7a8a8f), 20, 18], [shop("THE PROPWASH", "bar", 0x5a3f2f), 18, 16], [law("MARIGOLD SHERIFF", 0xcdb890, "stucco", "hip", { body: 0xe4d3ae, trim: 0x7a5236, roof: 0xa4573a }), 20, 18]], right: [18, [shop("WINDSOCK CAFE", "food", 0xd8c49a), 18, 16], [shop("FIRST DESERT BANK", "bank", 0xcfb98a, 2), 22, 18], [home("House", 0xd9b48c), 17, 20]] },
        { name: "Tailwind Lane", half: 3.8, pts: [[13, -168], [54, -176], [98, -164], [138, -178]],
          left: [14, [home("House", 0xe4d2b0), 17, 20], [home("House", 0xb7c4b2), 17, 20], [home("House", 0xd39a78), 17, 20], [home("House", 0xc9b48a), 17, 20]], right: [14, [home("House", 0xc98f6a), 17, 20], [home("House", 0x9fb9a6), 17, 20], [home("House", 0xe8dcc2), 17, 20]] },
        { name: "Bone Road", half: 3.4, surf: "dirt", lamps: 70, pts: [[152, 40], [176, 88], [236, 118], [300, 104]], left: [40, [home("Trailer", 0xb9b4a4, { rent: 35 }), 20, 9]], right: [26, [shop("BONEYARD SALVAGE", "chop", 0x6e4a34, 1, { opts: { showroom: true } }), 22, 20], [home("Trailer", 0xc9c0a8, { rent: 35 }), 20, 9], [home("SHACK", 0x86694a, { rent: 25 }), 13, 13]] },
      ],
      strip: { x: 262, z0: -262, z1: 86, half: 9 }, pads: [[250, 274, -276, 96], [162, 240, -128, 40], [292, 438, -204, -4]], mayor: { x: 92, z: -46 }, outfitter: { x: -45.4, z: 80, q: 3, name: "Marigold Saddle & Boot", sub: "BOOTS MADE HERE   HATS   HORSES", sign: "#b4571a", tone: { wall: 0xe0cfa6, batten: 0xcdb98a, front: 0xc98f4a, trim: 0x7a3a18, gate: 0xb4571a }, dirt: 0x523a1f, gravel: 0x5c4a2e }, church: { x: -50, z: -110, nx: 1, nz: 0, style: "mission" }, tower: { x: 168, z: 58 },
      view: { scene: [196, -130, 214, -40], street: [34, -80, 112, -68], end: [290, -30, 372, -120], row: [262, 70, 262, -80], road: [-3, -196, 20, -90], night: [262, 78, 262, -60] },
      park: [[158, -112, 1.6, "Bison Rampart"], [190, 24, 0.3, "Bison Hauler"], [96, -86, 1.4, "Bison Vista"], [130, -176, 0.4, "Bison Frontier"], [214, 96, 1.2, "Bison Hauler"]],
      life: [["board", "Flightline Road", 0.12, 1, 0, "board"], ["bench", "Flightline Road", 0.62, -1, 0, "bench"], ["drums", "Flightline Road", 0.9, 1, 0], ["fire", "Bone Road", 0.6, 1, 0, "bonefire"], ["junk", "Bone Road", 0.4, -1, 0.3], ["wreck", "Bone Road", 0.75, -1, 1.1], ["tyres", "by:boneyard", 0.4, 0, 0], ["mast", "Flightline Road", 0.5, 1, 0], ["mast", "Bone Road", 0.3, 1, 0], ["mast", "by:skyway", 0.2, 0, 0], ["washing", "Bone Road", 0.9, 1, 0.3], ["umbrella", "by:windsock", 0.25, 0, 0, "shade"], ["umbrella", "by:starlite", 0.2, 0, 0]],
      people: [["tower", 33, -29, "aircraft broker", { face: 1.57, as: "professional", opts: { wealth: 0.7 } }], ["tower", 26, -112, "aircraft mechanic", { face: 1.2 }], ["tower", 22, -92, "aircraft mechanic", { face: 0.4 }], ["tower", 44, -164, "pilot", { face: 2.4, as: "professional" }], ["tower", 60, -110, "fuel hand", { face: 0.8 }], ["tower", 45, -76, "pilot", { face: 1.9, as: "professional" }],
        ["bonefire", 1.1, 0.8, "salvager"], ["bonefire", -1.0, 0.9, "salvager"], ["bench", 0, 0, "retired pilot", { sit: 0, as: "resident" }], ["board", 0.5, 1.2, "pilot", { as: "professional" }], ["door:windsock", 2.2, 2.2, "waitress", { face: 0 }], ["door:propwash", 2.4, 2.2, "pilot", { face: 0.3, as: "professional" }], ["door:boneyard", 2.6, 2.4, "salvager", { face: 0.2 }]],
    },
    // PINECREST: under the highest slopes. A lift, a run down to the lodge, and the
    // chalets of people who are here two weeks a year
    2: {
      palette: { ground: 0xdfe4e8, verge: 0xcfd6dc, road: 0x8f949a, wood: 0x6a4a32, accent: 0x9a3a2c, sidewalk: 0xc9ccd0, edge: 0xb9bfc5 }, biome: "pinecrest", level: 26, valley: 1.15, boards: true, poles: -1, wealth: 0.8, surface: { street: "snow", yard: "trodden" },
      woods: { kind: "firSnow", step: 10, reach: 430, from: 24, inside: 60, top: 170, grade: 0.95, bare: 0.42, up: true, h: [7, 16] },
      streets: [
        { name: "Lodge Road", half: 4.6, main: true, pts: [[-13, 118], [-56, 122], [-104, 138], [-140, 168], [-160, 198]],
          left: [[shop("PINECREST FUEL", "gas", 0x7a3a2c), 28, 21], [shop("POWDER & EDGE", "clothing", 0x2f5f7a, 2), 20, 17], [shop("THE HOT TODDY", "bar", 0x6a3a2c, 2), 19, 17], [home("Hotel Edelweiss", 0x8a5a3a, { storeys: 4, rent: 260, opts: { stairs: true, dress: { style: "queenanne" } } }), 26, 22]],
          right: [[shop("FONDUE HOUSE", "food", 0x8a4a32, 2), 20, 17], [shop("SUMMIT SAVINGS", "bank", 0x7f7468, 2), 22, 18], [shop("SILVER FIR JEWELLERS", "jewelry", 0x4a5f6a, 2), 17, 17], [shop("SLOPESIDE CAFE", "food", 0xb08a5a), 17, 15], [shop("MOUNTAIN PHARMACY", "pharmacy", 0xc9c4b4), 15, 15], [law("PINECREST SHERIFF", 0x7a6a56, "log", "gable", { body: 0x7d5a3c, trim: 0x3f5240, roof: 0x3f5a4a }), 20, 18]] },
        { name: "Chalet Way", half: 3.8, grand: true, wealth: 0.95, lamps: 36, pts: [[-104, 138], [-150, 112], [-204, 116], [-252, 92], [-296, 104]],
          left: [14, [home("Chalet", 0x7a4a2e, { storeys: 2, rent: 640, opts: { stairs: true, dress: { style: "chalet", design: "chalet" } } }), 27, 25], 5, [home("Chalet", 0x6a4632, { storeys: 2, rent: 690, opts: { stairs: true, dress: { style: "chalet", design: "lodge" } } }), 28, 26], 5, [home("Chalet", 0x8a5a38, { storeys: 2, rent: 620, opts: { stairs: true, dress: { style: "chalet", design: "farm" } } }), 27, 25]],
          right: [16, [home("Chalet", 0x5f4030, { storeys: 2, rent: 720, opts: { stairs: true, dress: { style: "chalet", design: "lodge" } } }), 28, 26], 5, [home("Chalet", 0x83553a, { storeys: 2, rent: 660, opts: { stairs: true, dress: { style: "chalet", design: "chalet" } } }), 27, 25], 5, [home("Chalet", 0x74492f, { storeys: 2, rent: 640, opts: { stairs: true, dress: { style: "chalet", design: "farm" } } }), 28, 26]] },
        { name: "Season Row", half: 3.4, lamps: 46, pts: [[13, 74], [52, 82], [98, 72], [136, 84]],
          left: [10, [home("Staff Lodge", 0x6b5a48, { storeys: 2, rent: 45 }), 20, 17], [home("Staff Lodge", 0x5f5244, { storeys: 2, rent: 45 }), 20, 17], [home("Cabin", 0x74583f, { rent: 60, opts: { dress: { style: "ranch" } } }), 15, 15], [home("Cabin", 0x6a5038, { rent: 60, opts: { dress: { style: "ranch" } } }), 15, 15]], right: [14, [shop("THE LAST CHAIR", "bar", 0x5a4030), 17, 15], [home("Cabin", 0x7d6046, { rent: 60, opts: { dress: { style: "ranch" } } }), 15, 15], [shop("SECOND TRACKS", "pawn", 0x5f6b70), 16, 15]] },
      ],
      // the run: from the top station down to the lodge; the lift stands straight beside it
      ski: { half: 15, run: [[-640, 372], [-598, 340], [-548, 336], [-500, 304], [-452, 306], [-408, 272], [-362, 276], [-318, 246], [-270, 250], [-222, 228]], base: [-206, 212], head: [-628, 398] },
      mayor: { x: -60, z: 96 }, church: { x: 62, z: 122, nx: -1, nz: 0, style: "chapel" },
      view: { street: [-34, 121, -110, 146], end: [-150, 184, -300, 260], scene: [-190, 200, -420, 300], row: [-150, 113, -240, 100], road: [-4, 20, -60, 130], night: [-60, 122, -140, 166], top: [-622, 366, -400, 280] },
      park: [[-29.8, 115.2, -1.52, "Bison Frontier"], [-81.8, 125, -1.25, "Voltra Halo"], [-126, 176, 0.6, "Bison Frontier"], [-177.4, 117, 1.75, "Voltra Nova"], [-228, 116, 1.8, "Adler 901 Turbo"], [67.7, 81.7, 1.86, "Bison Hauler"], [33.7, 76.7, -1.83, "Bison Rampart"]],
      life: [["plough", "Lodge Road", 0.05, 1, 0.4], ["fire", "Lodge Road", 0.88, 1, 0, "lodgefire"], ["bench", "Lodge Road", 0.80, -1, 0, "bench1"], ["bench", "Lodge Road", 0.5, 1, 0, "bench2"], ["board", "Lodge Road", 0.93, -1, 0, "board"], ["skis", "Lodge Road", 0.84, -1, 0, "skis"], ["skis", "by:powder", 0.3, 0, 0], ["skis", "by:hot toddy", 0.3, 0, 0], ["skis", "by:hotel edel", 0.3, 0, 0], ["logs", "Season Row", 0.4, 1, 0.1], ["logs", "Chalet Way", 0.15, 1, 0.2], ["snowman", "Chalet Way", 0.5, -1, 0], ["snowman", "Lodge Road", 0.62, -1, 0.3], ["fire", "Season Row", 0.7, -1, 0, "stafffire"], ["mast", "by:pinecrest fuel", 0.2, 0, 0], ["mast", "Season Row", 0.5, 1, 0], ["dumpster", "by:hotel edel", 0.7, 0, 0]],
      people: [["lodgefire", 1.1, 0.8, "skier", { as: "resident" }], ["lodgefire", -1.0, 0.9, "skier", { as: "resident" }], ["lodgefire", 0.1, -1.3, "ski instructor", { as: "professional" }], ["bench1", 0, 0, "skier", { sit: 0, as: "resident" }], ["bench2", 0, 0, "tourist", { sit: 1, as: "resident" }], ["board", 0.5, 1.2, "skier", { as: "resident" }], ["skis", 0.4, 1.6, "ski instructor", { as: "professional" }], ["stafffire", 1.0, 0.8, "lift hand"], ["stafffire", -1.0, 0.9, "chambermaid"], ["door:hot toddy", 2.2, 2.2, "skier", { face: 0.3, as: "resident" }], ["door:fondue", -2.2, 2.4, "waiter", { face: 0 }], ["door:hotel edel", 2.6, 2.6, "doorman", { face: 0, as: "professional" }]],
    },
    // TIMBERLINE: one street through the trees to the mill. The iron cone behind it
    // burns the waste day and night; past the last lamp there are only cabins
    15: {
      palette: { ground: 0xd6dbde, verge: 0xc4cbc8, road: 0x857a6c, wood: 0x6a4e36, accent: 0x7a3a26, sidewalk: 0xb9b4a8, edge: 0x9aa098 }, biome: "pinecrest", level: 26, boards: true, poles: 1, wealth: 0.35, earth: { hex: 0x8d7a64, reach: 80, k: 0.45 }, surface: { street: "snow", yard: "trodden" },
      woods: { kind: "firSnow", step: 7.4, reach: 430, from: 15, inside: 200, top: 190, grade: 1.05, bare: 0.2, up: true, h: [9, 20] },
      road: { half: 11, set: 9, line: [[-60, 0], [80, 0]] },
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[-70, 0], [70, 0]], left: [[shop("TIMBER FUEL", "gas", 0x7a3a26), 28, 21], 3, [shop("HAUL ROAD DINER", "food", 0x8a5a3a), 20, 16], 3, [shop("LOGGERS' CREDIT", "bank", 0x6f665a, 2), 20, 17], 3, [law("TIMBERLINE SHERIFF", 0x6a5a46, "log", "front", { body: 0x6e4c32, trim: 0x47331f, roof: 0x5a4a40 }), 20, 18]] },
        { name: "Mill Street", half: 4.4, main: true, pts: [[18, 13], [23, 48], [8, 82], [22, 122]],
          left: [[shop("SAW & CHAIN", "hardware", 0x7a5a3a), 18, 16], [shop("THE CROSSCUT", "bar", 0x5a3a28, 2), 19, 17], [home("Bunkhouse", 0x6b5440, { storeys: 2, rent: 45 }), 20, 18]], right: [[shop("TIMBERLINE GENERAL", "store", 0x4a5f4a, 2), 20, 17], [shop("BUCK & BARREL", "guns", 0x5f4a36), 17, 15], [home("Bunkhouse", 0x5f4a38, { storeys: 2, rent: 45 }), 20, 18]] },
        { name: "Cabin Road", half: 3.0, lamps: 90, pts: [[-150, 13], [-164, 58], [-212, 92], [-262, 88], [-312, 124], [-366, 118]],
          left: [16, [home("Cabin", 0x74583f, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15], 22, [home("Cabin", 0x6a5038, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15], 26, [home("Cabin", 0x7d6046, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15], 24, [home("Cabin", 0x64492f, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15]], right: [30, [home("Cabin", 0x7a5c42, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15], 28, [home("Trapper's Cabin", 0x5c442e, { rent: 40, opts: { dress: { style: "ranch" } } }), 14, 14], 30, [home("Cabin", 0x6f543a, { rent: 50, opts: { dress: { style: "ranch" } } }), 15, 15]] },
      ],
      sawmill: { x: 24, z: 184 }, mayor: { x: -14, z: 62 }, church: { x: -36, z: 104, nx: 1, nz: 0, style: "chapel" },
      view: { street: [21, 20, 16, 70], end: [16, 104, 40, 190], scene: [2, 132, 40, 200], row: [-168, 66, -230, 92], road: [-120, 5, 0, 60], night: [18, 92, 56, 200] },
      park: [[22.6, 58.5, 2.61, "Bison Hauler"], [-180.4, 76.8, 2.22, "Bison Rampart"], [-236.8, 92.1, 1.34, "Bison Rampart"], [-20, 120, 0.4, "Bison Hauler"]],
      life: [["logs", "Mill Street", 0.35, 1, 0.1], ["logs", "Mill Street", 0.75, -1, 0.1], ["logs", "Cabin Road", 0.2, 1, 0.3], ["logs", "Cabin Road", 0.45, -1, 0], ["logs", "Cabin Road", 0.8, 1, 0.2], ["plough", "Mill Street", 0.1, -1, 0.3], ["fire", "Mill Street", 0.9, 1, 0, "millfire"], ["fire", "Cabin Road", 0.62, -1, 0, "cabinfire"], ["bench", "Mill Street", 0.5, 1, 0, "bench"], ["board", "Mill Street", 0.22, -1, 0, "board"], ["mast", "by:timber fuel", 0.2, 0, 0], ["mast", "Mill Street", 0.95, -1, 0], ["washing", "Cabin Road", 0.3, 1, 0.3], ["junk", "Cabin Road", 0.55, 1, 0.4], ["wreck", "Cabin Road", 0.95, -1, 0.7]],
      people: [["millfire", 1.1, 0.8, "sawyer"], ["millfire", -1.0, 0.9, "sawyer"], ["millfire", 0.1, -1.3, "truck driver"], ["sawmill", -10, 3, "sawyer", { face: 0.2 }], ["sawmill", 4, 3, "sawyer", { face: 0 }], ["sawmill", -26, -14, "logger", { face: 1.2 }], ["sawmill", 24, -20, "yard hand", { face: 2.6 }], ["cabinfire", 1.0, 0.8, "trapper", { as: "resident" }], ["bench", 0, 0, "retired logger", { sit: 0, as: "resident" }], ["board", 0.5, 1.2, "logger"], ["door:crosscut", 2.2, 2.2, "logger", { face: 0.3 }], ["door:crosscut", -2.3, 2.4, "logger", { face: -0.2 }], ["door:haul road", 2.4, 2.4, "waitress", { face: 0 }]],
    },
    // COLDWATER: a garrison town, eight hundred metres from Fort Brandt's fence. Bars,
    // pawn shops, a street of army houses all alike, and what the army sold off
    6: {
      palette: { ground: 0xd9dee2, verge: 0xc6ccd0, road: 0x77787a, wood: 0x5f5548, accent: 0x4c5a38, sidewalk: 0xb6b8b8, edge: 0x9ea5aa }, biome: "pinecrest", level: 26, poles: -1, wealth: 0.35, surface: { street: "avenue", yard: "trodden" },
      woods: { kind: "firSnow", step: 10, reach: 430, from: 26, inside: 90, top: 150, grade: 0.95, bare: 0.42, up: true, h: [7, 15] },
      streets: [
        { name: "Barracks Street", half: 4.6, main: true, pts: [[-13, 46], [-60, 43], [-112, 56], [-162, 47], [-208, 60]],
          left: [28, [shop("ARMY & NAVY", "clothing", 0x4c5a38, 2), 20, 17], [shop("THE LAST POST", "bar", 0x5a3a2a, 2), 19, 17], [shop("HOT PLATE", "food", 0x9a4a32), 17, 15], [shop("HIGH & TIGHT", "barber", 0x3f5a78), 15, 14], [law("COLDWATER SHERIFF", 0x6f6a5c, "brick", "gable", { body: 0x8c6a4e, trim: 0xd8d2c0, roof: 0x54604f }), 20, 18]],
          right: [10, [shop("COLDWATER ARMS", "guns", 0x4f4a40), 17, 15], [shop("PAYDAY PAWN", "pawn", 0xb79a3a), 16, 15], [shop("THE FURLOUGH", "bar", 0x6a2f3a), 18, 16], [shop("SERVICEMEN'S SAVINGS", "bank", 0x7f7a70, 2), 22, 18], [shop("BOARDING HOUSE", "lodging", 0x7a6a58, 2), 20, 18]] },
        { name: "Married Quarters", half: 3.8, pts: [[-62, 40], [-62, -8], [-62, -60], [-62, -124]],
          left: [20, [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19]], right: [20, [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19], [home("Quarters", 0xb9b7a6, { rent: 80, opts: { dress: { style: "ranch" } } }), 17, 19]] },
        { name: "Depot Road", half: 3.8, surf: "dirt", lamps: 50, pts: [[-162, 47], [-176, 92], [-170, 142]], left: [18, [DEAD, 20, 17, "warehouse"], [home("Trailer", 0xb9b4a4, { rent: 35 }), 20, 9]], right: [22, [home("Trailer", 0xc9c0a8, { rent: 35 }), 20, 9], [DEAD, 20, 17, "warehouse"]] },
      ],
      surplus: { x: -166, z: 170 }, plinth: { x: -26, z: 24, ry: 2.4 }, mayor: { x: -104, z: 88 }, church: { x: -104, z: -20, nx: 1, nz: 0, style: "chapel" },
      trail: [[-212, 62], [-268, 96], [-318, 150], [-372, 196], [-430, 238], [-482, 286], [-514, 340]],
      view: { street: [-24, 46, -110, 54], end: [-168, 128, -158, 180], scene: [-10, 40, -30, 20], row: [-62, 6, -62, -90], road: [5, -110, -30, 30], night: [-70, 44, -150, 50], trail: [-214, 63, -300, 130] },
      park: [[-91.4, 55.4, 1.87, "Bison Rampart"], [-140.7, 46.8, 1.32, "Bison Hauler"], [-59.1, -30.5, 3.14, "Bison Vista"], [-72, -80, 0.1, "Bison Vista"], [-184, 120, 0.2, "Bison Hauler"], [-30, 60, 1.5, "Bison Stampede"]],
      life: [["fire", "Depot Road", 0.55, 1, 0, "depotfire"], ["bench", "Barracks Street", 0.3, 1, 0, "bench"], ["board", "Barracks Street", 0.16, -1, 0, "board"], ["dumpster", "by:last post", 0.6, 0, 0], ["dumpster", "by:furlough", 0.6, 0, 0], ["drums", "Depot Road", 0.8, -1, 0], ["tyres", "Depot Road", 0.3, 1, 0], ["junk", "Depot Road", 0.7, 1, 0.4], ["mast", "Depot Road", 0.5, -1, 0], ["washing", "Married Quarters", 0.4, 1, 0.2], ["washing", "Married Quarters", 0.7, -1, 0.2], ["snowman", "Married Quarters", 0.55, 1, 0.2], ["hydrant", "Barracks Street", 0.45, -1, 0], ["newsstand", "Barracks Street", 0.62, 1, 0]],
      people: [["door:last post", 2.2, 2.2, "soldier on leave", { face: 0.3, outfit: "soldier" }], ["door:last post", -2.3, 2.6, "soldier on leave", { face: -0.2, outfit: "soldier" }], ["door:furlough", 2.4, 2.4, "soldier on leave", { face: 0.2, outfit: "soldier" }], ["door:furlough", 3.4, 3.2, "bar girl", { face: 2.8, as: "resident" }], ["door:payday", 2.0, 2.2, "soldier on leave", { face: 0.4, outfit: "soldier" }], ["bench", 0, 0, "soldier on leave", { sit: 0, outfit: "soldier" }], ["board", 0.5, 1.2, "recruit", { as: "resident" }], ["depotfire", 1.1, 0.8, "surplus dealer"], ["depotfire", -1.0, 0.9, "drifter"], ["surplus", -10, -9, "surplus dealer", { face: 3.0 }], ["surplus", 6, 0, "mechanic", { face: 0.4 }], ["plinth", 5, -4, "veteran", { face: 2.4, as: "resident" }]],
    },
    // RED BLUFF: the prison under the cliff, and everything that lives off it: bail,
    // visiting hours, the Iron Saints, and the trailers where the families wait
    8: {
      palette: { ground: 0xcfc6bd, verge: 0xa58a78, road: 0x6f6b68, wood: 0x64503f, accent: 0x8a2f26, sidewalk: 0xaaa29a, edge: 0x927a6c }, biome: "pinecrest", level: 24, valley: 1.55, poles: 1, wealth: 0.3, earth: { hex: 0x95604a, reach: 95, k: 0.55 }, surface: { street: "avenue", yard: "gravel" },
      cliff: { reach: 760, tint: [2.15, 0.92, 0.6] },
      woods: { kind: "fir", step: 13, reach: 420, from: 28, inside: 140, top: 150, grade: 0.9, bare: 0.55, up: true, h: [6, 13] },
      pads: [[-450, -120, -302, -24]], prison: { x: -312, z: -162 },
      road: { half: 11, set: 9, line: [[0, 40], [0, 260]] },
      streets: [
        { name: "County Road", highway: true, half: 11, pts: [[0, 40], [0, 260]],
          left: [28, [shop("RED BLUFF FUEL", "gas", 0x8a2f26), 28, 21], 26, [shop("THE LAST MILE", "bar", 0x4a2f28, 2), 20, 18]], right: [26, [shop("SAINTS' CUSTOMS", "chop", 0x3c3a3a, 1, { opts: { showroom: true } }), 26, 22], 4, [shop("COUNTY LINE LIQUOR", "store", 0x7a5a3a), 17, 15], 4, [DEAD, 22, 18, "warehouse"]] },
        { name: "Court Street", half: 4.4, main: true, pts: [[4, -13], [9, -58], [-6, -104], [4, -150], [40, -198]],
          left: [6, [shop("THE HALO", "bar", 0x5a2320, 2), 19, 17], [shop("BLUFF PAWN & GUN", "guns", 0x6a5a48), 17, 15], 18, [shop("BLUFF SAVINGS", "bank", 0x8f8577, 2), 21, 17]],
          right: [4, [shop("FREE BY FRIDAY BAIL BONDS", "pawn", 0xc29a2c), 17, 15], [shop("COUNTY STORE", "store", 0x5f6b58, 2), 20, 17], [shop("SHORT BACK BARBER", "barber", 0x3f5a78), 14, 14], [home("Guards' Quarters", 0x8f8b80, { storeys: 3, rent: 70, opts: { stairs: true } }), 22, 18], [law("RED BLUFF SHERIFF", 0x8f6a58, "stone", "flat", { body: 0xa9684a }), 20, 18]] },
        { name: "Visitors Road", half: 3.8, lamps: 30, pts: [[-12, -118], [-50, -136], [-86, -150], [-114, -150]],
          left: [4, [shop("VISITING HOURS DINER", "food", 0xb5533a), 19, 16], [shop("BOARDING HOUSE", "lodging", 0x7a6a58, 2), 20, 18]], right: [2, [shop("OUTSIDE CLOTHES", "clothing", 0x7a6a8a), 15, 14], [shop("SECOND CHANCE LOANS", "pawn", 0x9a4a32), 16, 15], [DEAD, 18, 15]] },
        { name: "Widows' Row", half: 3.4, surf: "dirt", lamps: 50, pts: [[13, 158], [58, 166], [110, 154], [160, 168], [212, 158]],
          left: [26, [home("Trailer", 0xb9b4a4, { rent: 30 }), 20, 9], [home("Trailer", 0xc2a58f, { rent: 30 }), 20, 9], 6, [home("Trailer", 0xa8b0ac, { rent: 30 }), 20, 9], [home("Trailer", 0xc9c0a8, { rent: 30 }), 20, 9]], right: [34, [home("Trailer", 0xb0a090, { rent: 30 }), 20, 9], [home("Trailer", 0xbdbdb0, { rent: 30 }), 20, 9], 8, [home("SHACK", 0x7a6a54, { rent: 25 }), 13, 13], [home("Trailer", 0xb8a898, { rent: 30 }), 20, 9]] },
      ],
      mayor: { x: 52, z: -96 }, church: { x: 74, z: -160, nx: -1, nz: 0, style: "chapel" },
      view: { street: [5, -18, 2, -110], end: [-72, -143, -170, -150], row: [44, 164, 150, 160], road: [5, 270, -4, 60], night: [-84, -143, -150, -160], scene: [-250, 4, -312, -60], yard: [-350, -196, -400, -250], bluff: [-60, -60, -300, -190], prison: [-300, 14, -320, -60] },
      park: [[-246, -21, 3.14, "Bison Vista"], [-239, -21, 3.14, "Kotori Pip"], [-228, -21, 3.14, "Bison Rampart"], [-100, -138, 1.57, "Bison Rampart"], [-100, -160, 1.57, "Bison Vista"], [3.7, -84.2, -2.73, "Bison Stampede"], [-11.4, 176, 0.1, "Bison Hauler"], [77.9, 164.2, 1.86, "Bison Vista"], [148.4, 162.8, 1.26, "Kotori Pip"]],
      life: [["bench", "Visitors Road", 0.62, 1, 0, "bench"], ["board", "Visitors Road", 0.5, -1, 0, "board"], ["fire", "Widows' Row", 0.5, 1, 0, "rowfire"], ["washing", "Widows' Row", 0.3, 1, 0.2], ["washing", "Widows' Row", 0.72, -1, 0.3], ["junk", "Widows' Row", 0.6, 1, 0.4], ["wreck", "Widows' Row", 0.93, -1, 0.7], ["dumpster", "by:halo", 0.6, 0, 0], ["dumpster", "by:last mile", 0.6, 0, 0], ["drums", "by:saints' customs", 0.3, 0, 0], ["tyres", "by:saints' customs", 0.7, 0, 0], ["hydrant", "Court Street", 0.4, -1, 0], ["newsstand", "Court Street", 0.3, 1, 0], ["mast", "Court Street", 0.9, 1, 0], ["mast", "by:red bluff fuel", 0.2, 0, 0], ["bench", "Court Street", 0.55, -1, 0, "bench2"]],
      people: [["bench", 0, 0, "visitor", { sit: 0, as: "resident" }], ["bench", 1.6, 1.0, "visitor", { face: 2.6, as: "resident" }], ["board", 0.5, 1.2, "visitor", { as: "resident" }], ["door:visiting hours", 2.2, 2.2, "off-duty guard", { face: 0.3, outfit: "corrections" }], ["door:visiting hours", 3.2, 2.7, "off-duty guard", { face: -2.4, outfit: "corrections" }], ["door:free by friday", 2.0, 2.2, "bail bondsman", { face: 0.2, as: "professional" }], ["door:halo", 2.2, 2.3, "biker", { face: 0.3 }], ["door:halo", -2.2, 2.5, "biker", { face: -0.2 }], ["door:last mile", 2.4, 2.4, "biker", { face: 0.2 }], ["rowfire", 1.1, 0.8, "drifter"], ["rowfire", -1.0, 0.9, "resident", { as: "resident" }], ["bench2", 0, 0, "bailiff", { sit: 0, as: "professional" }]],
    },
    // SOUTHPORT: the container port. A dug basin with a ship at the quay, a field of
    // steel boxes behind a fence, and the streets where the dockers drink and sleep
    12: {
      palette: { ground: 0x85877c, verge: 0x6c7258, road: 0x5f6062, wood: 0x6b5a48, accent: 0x2f5f86, sidewalk: 0x8f8e88, edge: 0x74746c }, biome: "port", level: 34, poles: 1, wealth: 0.35, earth: { hex: 0x7a776c, reach: 80, k: 0.5 }, surface: { street: "avenue", yard: "slabs" },
      woods: { kind: "oak", step: 16, reach: 420, from: 34, inside: 60, top: 60, grade: 0.7, bare: 0.75, h: [5, 9] },
      bay: [[0, 330, 186, 120, 1], [70, 820, 84, 400, 1], [90, 1230, 210, 200]], port: { x: 0, z: 162 }, pads: [[-176, 176, 106, 206]],
      streets: [
        { name: "Port Road", half: 5.2, main: true, pts: [[0, 13], [-3, 48], [2, 82], [0, 114]], left: [6, [law("HARBOUR MARSHAL", 0x6a7a84, "clap", "front", { body: 0x7f97a3, trim: 0xeee9dc, roof: 0x5b6469, laps: "seam" }), 20, 18]], right: [6, [shop("THE HIRING HALL", "bar", 0x2f4a52, 2), 20, 17]] },
        { name: "Dock Street", half: 4.2, pts: [[-14, 80], [-62, 74], [-112, 80], [-164, 70], [-222, 78], [-276, 62], [-322, 70]],
          left: [34, [DEAD, 26, 15, "warehouse"], 8, [DEAD, 24, 15, "warehouse"], 30, [DEAD, 26, 15, "warehouse"]], right: [30, [shop("THE ANCHOR & CHAIN", "bar", 0x6a2f2a, 2), 19, 17], [shop("SEAMEN'S PAWN", "pawn", 0xb79a3a), 16, 15], [shop("GALLEY SLICE", "food", 0xb5533a), 16, 14], [shop("SLOP CHEST", "clothing", 0xb99a3a), 16, 15], [shop("PORT & HARBOUR BANK", "bank", 0x8b8478, 2), 21, 17], [DEAD, 22, 18, "warehouse"], [DEAD, 22, 18, "warehouse"], 10, [home("Trailer", 0xb9b4a4, { rent: 30 }), 20, 9], [home("Trailer", 0xa8b0ac, { rent: 30 }), 20, 9], [home("SHACK", 0x7a6a54, { rent: 25 }), 13, 13]] },
        { name: "Customs Road", half: 4.2, pts: [[14, 82], [70, 84], [128, 80], [186, 86], [238, 80]],
          left: [78, 60, [shop("CUSTOMS HOUSE CAFE", "food", 0x4d7480), 18, 15], [shop("RIGGING & TOOL", "hardware", 0x35505c), 18, 16], [DEAD, 24, 20, "warehouse"]], right: [] },
        { name: "Rope Street", half: 3.8, pts: [[-13, -52], [-60, -56], [-110, -48], [-160, -58], [-212, -50]],
          left: [16, [home("Docker\'s House", 0x8f5a48, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x9a6a50, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x7f5444, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [shop("ROPE STREET STORES", "store", 0x4a5f4a), 15, 15], [home("Docker\'s House", 0x94604a, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x86584a, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x9d6e56, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17]],
          right: [16, [home("Docker\'s House", 0x86584a, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x9a6a50, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [shop("BOARDING HOUSE", "lodging", 0x7a6a58, 3), 22, 18], [home("Docker\'s House", 0x8f5a48, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x7f5444, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17], [home("Docker\'s House", 0x94604a, { rent: 55, opts: { dress: { style: "brickhouse" } } }), 14, 17]] },
        { name: "Highway", highway: true, half: 11, pts: [[150, 0], [260, 0]], left: [[shop("SOUTHPORT FUEL", "gas", 0x2f5f86), 28, 21]], right: [[shop("LONG HAUL DINER", "food", 0xa9573c), 20, 16]] },
      ],
      mayor: { x: -30, z: 36 }, church: { x: -92, z: 30, nx: 0, nz: 1, style: "mission" },
      view: { street: [-20, 76, -120, 76], end: [3, 96, -30, 200], scene: [-22, 180, 10, 232], row: [-30, -53, -130, -52], road: [240, 5, 60, 30], night: [-60, 214, 40, 190], boxes: [-97, 136, -60, 122], quay: [-120, 217, 40, 226] },
      park: [[-20, 60, 0.2, "Bison Hauler"], [-137.8, 76.6, 1.5, "Bison Vista"], [100, 82, 1.6, "Bison Hauler"], [160, 84, 1.5, "Bison Rampart"], [-90, -52, 1.5, "Kotori Sprout"], [-180, -54, 1.5, "Bison Vista"]],
      life: [["fire", "Port Road", 0.62, 1, 0, "gatefire"], ["bench", "Dock Street", 0.3, 1, 0, "bench"], ["board", "Port Road", 0.5, -1, 0, "board"], ["drums", "Dock Street", 0.7, 1, 0], ["tyres", "Customs Road", 0.7, -1, 0], ["dumpster", "by:anchor", 0.6, 0, 0], ["dumpster", "by:hiring hall", 0.6, 0, 0], ["anchor", "Port Road", 0.75, -1, 0], ["washing", "Rope Street", 0.3, 1, 0.2], ["washing", "Rope Street", 0.7, -1, 0.3], ["hydrant", "Rope Street", 0.5, 1, 0], ["newsstand", "Dock Street", 0.2, 1, 0], ["mast", "by:southport fuel", 0.2, 0, 0], ["mast", "Customs Road", 0.5, 1, 0], ["gulls", "Port Road", 0.9, -1, 0], ["junk", "Dock Street", 0.92, -1, 0.4], ["pots", "Dock Street", 0.5, 1, 0.2]],
      people: [["gatefire", 1.1, 0.8, "docker"], ["gatefire", -1.0, 0.9, "docker"], ["gatefire", 0.1, -1.3, "docker"], ["bench", 0, 0, "old sailor", { sit: 0, as: "resident" }], ["board", 0.5, 1.2, "docker"], ["door:anchor", 2.2, 2.2, "sailor", { face: 0.3 }], ["door:anchor", -2.3, 2.6, "sailor", { face: -0.2 }], ["door:hiring hall", 2.4, 2.4, "docker", { face: 0.2 }], ["door:hiring hall", 3.3, 3.0, "docker", { face: 2.8 }], ["door:seamen", 2.0, 2.2, "sailor", { face: 0.4 }], ["door:customs house", 2.0, 2.4, "customs officer", { face: 0.2, as: "professional" }]],
    },
    // LANTERN KEY: the resort. Hotels along the front, palms, a beach, and the wheel
    // at the end of the pier, lit up where you can see it from the bridge
    5: {
      palette: { ground: 0xd8c69a, verge: 0x8fa05a, road: 0x5a5a5e, wood: 0xd8d2c4, accent: 0x2f8f92, sidewalk: 0xd9cdb8, edge: 0xc9b88f }, biome: "beach", level: 36, tall: 8, poles: 0, beach: true, wealth: 0.8, surface: { street: "avenue", yard: "slabs" },
      woods: { kind: "palm", step: 21, reach: 330, from: 12, inside: 130, top: 40, grade: 0.6, bare: 0.5, h: [7, 11], avenue: ["The Esplanade", 13], shore: 6 },
      bay: [[0, 356, 480, 236]],
      streets: [
        { name: "Lantern Road", half: 5, pts: [[-2, 0], [34, 4], [58, 34], [60, 92]], left: [30, [law("BEACH MARSHAL", 0xe3d9c4, "stucco", "gable", { body: 0xf0e9d8, trim: 0x3f7f86, roof: 0xb56a48 }), 20, 18]] },
        { name: "The Esplanade", half: 5.4, main: true, pts: [[-262, 40], [-176, 76], [-60, 93], [60, 95], [176, 88], [268, 58]],
          left: [[home("Beach Villa", 0xf2e6d0, { storeys: 2, rent: 420, opts: { stairs: true, dress: { style: "spanish" } } }), 24, 24], [shop("SURF SHACK", "clothing", 0x2f8f92), 16, 15], [home("Hotel Miramar", 0xf0c9b8, { storeys: 7, rent: 260, opts: { stairs: true, dress: { style: "artdeco" } } }), 30, 24], [shop("GELATO LUNA", "food", 0xf2b8c6), 15, 14], [shop("THE GOLDEN LANTERN", "casino", 0xc99a3a, 3, { opts: { retail: true, stairs: true, dress: { style: "artdeco" } } }), 36, 28], 14,
            [home("Coral Court", 0xbfe0d8, { storeys: 6, rent: 240, opts: { stairs: true, dress: { style: "artdeco" } } }), 28, 24], [shop("PEARL & CO", "jewelry", 0xe6ddd0, 2), 17, 17], [shop("KEY BANK", "bank", 0xd9d2c0, 2), 22, 18], [shop("THE SEA ROOM", "food", 0x3a7f9a, 2), 20, 18], [shop("KEY FUEL", "gas", 0xdfe6e4), 28, 21]],
          right: [96, [shop("BLUE PARROT", "bar", 0x2f7fa0), 18, 13], 133, [shop("SANDBAR GRILL", "food", 0xe08a4a), 18, 13]] },
        { name: "Reef Lane", half: 3.6, yard: "lawn", grand: true, wealth: 0.95, lamps: 34, pts: [[-178, 74], [-196, 26], [-236, -34], [-222, -104]],
          left: [12, [home("Reef House", 0xf4f0e6, { storeys: 2, rent: 700, opts: { stairs: true, dress: { style: "intl" } } }), 28, 26], 6, [home("Reef House", 0xf2e2cc, { storeys: 2, rent: 720, opts: { stairs: true, dress: { style: "spanish" } } }), 28, 26]], right: [10, [home("Reef House", 0xe8efe9, { storeys: 2, rent: 690, opts: { stairs: true, dress: { style: "intl" } } }), 28, 26], 8, [home("Reef House", 0xf6e6d8, { storeys: 2, rent: 740, opts: { stairs: true, dress: { style: "romanvilla" } } }), 30, 28]] },
      ],
      piers: [[0, 112, 0, 1, 150, 8], [0, 262, 0, 1, 36, 34], [-200, 138, 0, 1, 64]], wheel: { x: 0, z: 280 }, mayor: { x: 74, z: 80 },
      moor: [[-5.6, 176, 0, "Speedboat"], [5.6, 196, 0, "Speedboat"]],
      camps: [[0, 64, 4.4, -2.4, 0.2]],
      view: { street: [-60, 98, 40, 92], end: [-8, 118, 0, 280], night: [-160, 87, -64, 122], nightsea: [26, 112, -2, 280], row: [-150, 122, -20, 190] },
      park: [[-120.3, 82.1, 1.7, "Falcone Rondine"], [108.2, 89.3, 1.5, "Vitesse Millenne"], [130.1, 88.3, 1.5, "Voltra Halo"], [-206.6, 8.5, 0.4, "Adler 901 Turbo"], [18, 91, 1.57, "Falcone Tempesta"]],
      life: [["umbrella", "The Esplanade", 0.18, -1, 0.2, "sun1", 22], ["umbrella", "The Esplanade", 0.22, -1, -0.2, "sun2", 27], ["umbrella", "The Esplanade", 0.26, -1, 0.1, "sun3", 20], ["umbrella", "The Esplanade", 0.30, -1, 0.3, "sun4", 25], ["umbrella", "The Esplanade", 0.34, -1, -0.1, "sun5", 19], ["umbrella", "The Esplanade", 0.38, -1, 0.2, "", 23], ["umbrella", "The Esplanade", 0.62, -1, 0.1, "sun6", 21], ["umbrella", "The Esplanade", 0.66, -1, -0.2, "sun7", 25], ["umbrella", "The Esplanade", 0.70, -1, 0.2, "", 20], ["umbrella", "The Esplanade", 0.74, -1, 0, "sun8", 24], ["umbrella", "The Esplanade", 0.79, -1, 0.3, "", 26],
        ["lifeguard", "The Esplanade", 0.42, -1, 3.14, "guard1", 24], ["lifeguard", "The Esplanade", 0.72, -1, 3.14, "guard2", 30], ["surfboards", "The Esplanade", 0.33, -1, 0, "", 3], ["volley", "The Esplanade", 0.28, -1, 0.1, "volley", 12], ["volley", "The Esplanade", 0.68, -1, -0.1, "", 10], ["icecart", "The Esplanade", 0.46, -1, 0, "ice", 1.2], ["icecart", "The Esplanade", 0.60, -1, 0, "", 1.2], ["bench", "The Esplanade", 0.40, -1, 3.14, "bench1"], ["bench", "The Esplanade", 0.55, -1, 3.14, "bench2"], ["bench", "The Esplanade", 0.64, -1, 3.14], ["fountain", "by:golden lantern", 0.75, 0, 0], ["upturned", "The Esplanade", 0.82, -1, 0.6, "", 22], ["gulls", "The Esplanade", 0.36, -1, 0, "", 16], ["gulls", "The Esplanade", 0.76, -1, 0, "", 14], ["newsstand", "The Esplanade", 0.35, 1, 0]],
      people: [["sun1", 0, 0, "bather", { sit: 0, as: "resident" }], ["sun2", 0, 0, "bather", { sit: 1, as: "resident" }], ["sun3", 0, 0, "bather", { sit: 0, as: "resident" }], ["sun4", 0, 0, "bather", { sit: 0, as: "resident" }], ["sun5", 0, 0, "bather", { sit: 1, as: "resident" }], ["sun6", 0, 0, "bather", { sit: 0, as: "resident" }], ["sun7", 0, 0, "bather", { sit: 1, as: "resident" }], ["sun8", 0, 0, "bather", { sit: 0, as: "resident" }], ["guard1", 1.6, 1.8, "lifeguard", { face: 0 }], ["guard2", 1.6, 1.8, "lifeguard", { face: 0 }], ["volley", -3, 1.5, "bather", { as: "resident" }], ["volley", 3, -1.5, "bather", { as: "resident" }], ["volley", 2.4, 2, "bather", { as: "resident" }],
        ["ice", 0, -1.1, "ice cream man", { face: 0 }], ["ice", 0.6, 1.5, "tourist", { as: "resident" }], ["bench1", 0, 0, "tourist", { sit: 0, as: "resident" }], ["bench2", 0, 0, "tourist", { sit: 1, as: "resident" }], ["door:golden lantern", 2.8, 2.4, "doorman", { face: 0, as: "professional" }], ["door:golden lantern", -2.8, 2.4, "doorman", { face: 0, as: "professional" }], ["wheel", 8, -12, "ticket seller", { face: 2.6, as: "resident" }], ["wheel", 3, -9, "tourist", { face: 0, as: "resident" }], ["wheel", 1.8, -9.6, "tourist", { face: 0.3, as: "resident" }]],
    },
    // COPPER BEND: what is left of it. The smelter shut, the highway did not:
    // a strip of fronts along the road, most of them boarded, trailers behind
    11: {
      palette: { ground: 0xb79a6c, verge: 0xa88d63, road: 0x8d7650, wood: 0x9c7b4e, accent: 0x8a5a3a, sidewalk: 0xb8a884, edge: 0x6e5a42 }, biome: "desert", level: 46, dying: true, poles: 1, surface: { street: "dirt", yard: "gravel" },
      woods: { kind: "sage", step: 7.5, reach: 300, from: 16, inside: 200, top: 60, grade: 0.6, bare: 0.52, h: [0.7, 1.7], rare: { kind: "dead", share: 0.018, h: [5, 9] } }, earth: { hex: 0x6f5a43, reach: 270, k: 0.92 },
      park: [[-8, -11.4, 1.57, "Bison Hauler"], [-52, -11.4, 1.57, "Bison Stampede"], [20, 11.4, -1.57, "Bison Hauler"], [42.4, 74.9, 1.96, "Bison Vista"]],
      road: { half: 11, set: 8 },           // it has no street of its own at the front: the lots stand along the highway
      streets: [
        { name: "Highway", highway: true, half: 11, pts: [[-150, 0], [150, 0]],
          left: [[DEAD, 15, 15], 22, [shop("LAST CHANCE GAS", "gas", 0xb79a6c), 28, 22], 9, [DEAD, 15, 15], 3, [DEAD, 15, 15], 12, [shop("THE BEND DINER", "food", 0xa8683a), 17, 16], 26, [law("COPPER BEND SHERIFF", 0x9a7a5c, "brick", "front", { body: 0xa06a4c, trim: 0xe6dcc6, roof: 0x7d8f84 }), 20, 18]],
          right: [44, [DEAD, 15, 15], 10, [shop("SMELTERMEN'S BAR", "bar", 0x8a5a3a), 16, 16], 3, [DEAD, 15, 15], 3, [DEAD, 20, 18], 16, [shop("BEND SALVAGE", "chop", 0x7a6a52, 1, { opts: { showroom: true } }), 22, 20]] },
        { name: "Smelter Road", half: 3.2, lamps: 0, pts: [[-22, 12], [-26, 40], [-8, 66], [34, 74], [72, 62], [104, 70]],
          left: [30, [home("Trailer", 0xd8d2c0, { rent: 45 }), 20, 9], 6, [home("Trailer", 0xc9c0a8, { rent: 45 }), 20, 9], 10, [home("SHACK", 0x9c7b4e, { rent: 35 }), 13, 14]],
          right: [34, [home("Trailer", 0xd8d2c0, { rent: 45 }), 20, 9], 14, [home("SHACK", 0x8d6f48, { rent: 35 }), 13, 14], 6, [home("Trailer", 0xc4b99c, { rent: 45 }), 20, 9]] },
        // the company's rows: one house like the next, wall by wall, a third of them still painted
        { name: "Furnace Row", half: 3.2, lamps: 60, pts: [[-46, -13], [-48, -52], [-20, -78], [40, -82], [112, -76]],
          left: [64, ...[0x9c5a3c, 0xa8683a, 0x8a4f3a, 0xb07a52, 0x9c5a3c, 0x7d4a36, 0xa8683a].map((c) => [home("Smelter's House", c, { rent: 40 }), 12, 16])],
          right: [70, ...[0xb07a52, 0x8a4f3a, 0x9c5a3c, 0xa8683a, 0x7d4a36, 0xb07a52].map((c) => [home("Smelter's House", c, { rent: 40 }), 12, 16])] },
      ],
      stack: { x: -62, z: 78 }, mayor: { x: 8, z: 18 },
      camps: [[-56, 40, 4.2, 3.0, 5.8], [12, 47, 4.6, 2.4, 0.2]],
      view: { night: [-34, 7, -95, 12] },
      life: [["wreck", "by:salvage", 0.25, 0, 0.7], ["wreck", "by:salvage", 0.12, 0, 2.3], ["wreck", "by:salvage", 0.40, 0, 1.2], ["tyres", "by:salvage", 0.0, 0, 0], ["wreck", "Smelter Road", 0.55, 1, 0.4], ["wreck", "Smelter Road", 0.92, -1, 1.1], ["wreck", "Highway", 0.33, 1, 1.9], ["junk", "Smelter Road", 0.40, -1, 0.5], ["junk", "Highway", 0.62, -1, 2.1], ["bench", "Highway", 0.56, 1, 0, "bench"],
        ["fire", "Smelter Road", 0.34, -1, 0, "lanefire"], ["mast", "by:last chance", 0.25, 0, 0], ["mast", "Smelter Road", 0.62, 1, 0], ["mast", "by:diner", 0.2, 0, 0], ["mast", "by:salvage", 0.7, 0, 0], ["fire", "by:stack", 0.10, 0, 0, "hallfire"], ["fire", "by:smeltermen", 0.02, 0, 0, "barfire"], ["board", "Highway", 0.45, 1, 0, "board"], ["drums", "Smelter Road", 0.25, 1, 0], ["junk", "by:stack", 0.95, 0, 1.2], ["wreck", "by:stack", 0.85, 0, 0.2], ["drums", "by:stack", 0.20, 0, 0.4], ["logs", "Smelter Road", 0.82, -1, 1.5]],
      people: [["bench", 0, 0, "smelterman", { sit: 0, as: "resident" }], ["bench", 0, 0, "smelterman", { sit: 1, as: "resident" }], ["lanefire", 1.1, 0.8, "drifter"], ["lanefire", -1.0, 0.9, "drifter"], ["hallfire", 1.0, 0.7, "drifter"], ["hallfire", -1.1, 0.6, "drifter"], ["hallfire", 0.2, -1.2, "scrapper"],
        ["door:smeltermen", 2.1, 2.2, "smelterman", { face: 0.4 }], ["barfire", 1.1, 0.7, "smelterman"], ["barfire", -1.0, 0.9, "smelterman"], ["door:salvage", -3.2, 3.0, "scrapper", { face: 1.1 }], ["door:diner", 2.0, 2.2, "trucker", { face: -0.5 }], ["board", -0.4, 1.3, "drifter"]],
    },
  };

  /* PORT DAWN: a whole city on an island, round a harbour. The avenue goes up from the ferry pier to the house of whoever rules, five
     streets cross it, tall in the middle and lower to the shore; bars and sheds along the quay, villas on the west cape. No road
     from anywhere: one comes by boat or by air. */
  const DECO = (n, c, st, rent) => home(n, c, { storeys: st, rent, opts: { stairs: true, dress: { style: "artdeco" } } }), STONE = (o) => ({ opts: { retail: true, stairs: true, dress: { style: o || "stone" } } });
  const MIDTOWN = [[DECO("Dawn Flats", 0xd8cdb8, 7, 190), 22, 21], [DECO("Harbour View", 0xb9c9cc, 6, 170), 24, 21], [home("Consul House", 0xa88f76, { storeys: 6, rent: 160 }), 21, 20], [DECO("Pilot Buildings", 0xcfae92, 5, 140), 22, 20], [home("Mercer Flats", 0x8f7462, { storeys: 5, rent: 120 }), 20, 19], [DECO("Lantern Court", 0xe2dccb, 8, 210), 24, 22],
    [shop("DAWN DELI", "food", 0x7f5a3c, 2), 15, 15], [shop("THE LONG WATCH", "bar", 0x34404c, 2), 15, 15], [shop("ISLAND OPTICS", "eyewear", 0x5b6a72, 3, STONE()), 16, 16], 22, 16, [shop("SALT & THREAD", "clothing", 0x8d7f92, 2), 15, 15]];
  const UPTOWN = [18, 24, 14, [home("Garden Flats", 0xb7a98f, { storeys: 4, rent: 110 }), 20, 19], [home("Garden Flats", 0x93a08c, { storeys: 4, rent: 110 }), 20, 19], [home("House", 0xe4ddcb, { storeys: 2, rent: 150 }), 18, 20], [home("House", 0xc7b299, { storeys: 2, rent: 150 }), 18, 20], [home("House", 0xa9b7bd, { storeys: 2, rent: 150 }), 18, 20], [shop("CORNER STORE", "store", 0x8a5a3a), 15, 15]];
  if (F.places[16]) TOWNS[16] = {
    palette: { ground: 0x9a9b7c, verge: 0x7c8f58, road: 0x4c4d50, wood: 0x8b8074, accent: 0x2b5a78, sidewalk: 0xa9a59a, edge: 0x8d8a80 }, biome: "city", level: 30, tall: 14, poles: 0, wealth: 0.65, surface: { street: "avenue", yard: "slabs" },
    woods: { kind: "palm", step: 24, reach: 330, from: 14, inside: 80, top: 40, grade: 0.6, bare: 0.5, h: [7, 11], avenue: ["Dawn Avenue", 10], shore: 6 },
    bay: [[0, 470, 250, 160], [0, 640, 190, 230]],
    streets: [
      { name: "Dawn Avenue", half: 6, main: true, pts: [[0, 288], [4, 200], [0, 100], [-4, 0], [0, -120], [0, -260]], fill: [MIDTOWN],
        left: [[DECO("Harbour House Hotel", 0xcabfa8, 9, 300), 28, 24], [shop("DAWN MERCANTILE BANK", "bank", 0xb5ab97, 12, STONE("gothic")), 28, 26], [shop("AURORA", "jewelry", 0x3b3f4c, 3, STONE()), 17, 17], [shop("NORTHLIGHT", "clothing", 0x9a9184, 8, STONE("artdeco")), 24, 24]],
        right: [[DECO("Hotel Meridian", 0xe0cdb4, 11, 320), 30, 25], [shop("ISLAND TELEGRAPH", "electronics", 0x5a6b78, 6, STONE("artdeco")), 24, 22], [shop("THE ASSEMBLY ROOMS", "casino", 0xb08a45, 3, STONE("artdeco")), 34, 27], [DECO("Beacon Tower", 0xc9d3d6, 13, 340), 28, 26]] },
      { name: "Harbour Street", half: 5.4, pts: [[-330, 470], [-276, 408], [-190, 334], [-96, 296], [0, 288], [96, 296], [190, 334], [276, 408], [330, 470]], fill: [[[DEAD, 24, 20, "warehouse"], [home("Quay Flats", 0x84604c, { storeys: 4, rent: 90 }), 20, 19], 20, [shop("NET LOFT", "hardware", 0x6b5a48, 2), 18, 17], [home("Quay Flats", 0x6f5648, { storeys: 3, rent: 85 }), 20, 18]]],
        left: [[DEAD, 24, 20, "warehouse"], [shop("THE BILGE", "bar", 0x3f3a34, 2), 16, 16], [shop("DAWN CHANDLERY", "hardware", 0x5a5246, 2), 20, 18], [shop("FISH HALL", "store", 0x6d8790), 24, 19], [shop("ROPEWALK ARMS", "guns", 0x4a4c50, 2), 17, 16], [home("Quay Flats", 0x8a5c4a, { storeys: 5, rent: 100 }), 22, 20], [shop("FERRY CAFE", "food", 0xd0a25a), 17, 15], 26, [shop("CUSTOMS & LOAN", "pawn", 0x6b7278, 2), 17, 16], [home("Quay Flats", 0x7a5546, { storeys: 5, rent: 100 }), 22, 20], [shop("THE GANGWAY", "bar", 0x2f4656, 2), 16, 16], [DEAD, 26, 21, "warehouse"], [DEAD, 24, 20, "warehouse"], [shop("SLIPWAY MOTORS", "chop", 0x55534d, 1, { opts: { showroom: true } }), 24, 21]] },
      { name: "Exchange Street", half: 5, pts: [[-240, 202], [-130, 196], [0, 200], [130, 196], [240, 204]], fill: [MIDTOWN],
        left: [[shop("SAINT ELMO'S HOSPITAL", "hospital", 0xd0ccc0, 5, { opts: { retail: false, stairs: true } }), 34, 27]], right: [[law("PORT DAWN POLICE", 0x6d7580, "brick", "flat", { body: 0x74463a }), 20, 18], [shop("DAWN DRUGS", "pharmacy", 0xb9c6bd, 2), 16, 16]] },
      { name: "Consul Street", half: 5, pts: [[-240, 96], [-140, 100], [0, 96], [140, 100], [240, 94]], fill: [MIDTOWN], left: [30, [shop("CAPSTAN GYM", "gym", 0x5a4a44, 2), 20, 18]], right: [24, [shop("KEEL & COMB", "barber", 0x8c4a40, 2), 14, 14]] },
      { name: "Market Street", half: 5, pts: [[-300, -6], [-150, -2], [0, -4], [150, -2], [236, -8]], fill: [MIDTOWN, UPTOWN], left: [[shop("ISLAND MOTORS", "carlot", 0x54606a, 1, { opts: { showroom: true } }), 26, 24]], right: [[shop("MARKET FUEL", "gas", 0x3f6f86), 28, 22]] },
      { name: "Garden Street", half: 4.4, pts: [[-216, -112], [-140, -104], [0, -106], [140, -104], [216, -112]], fill: [UPTOWN], left: [12], right: [12] },
      { name: "North Street", half: 4.4, pts: [[-206, -206], [-120, -200], [0, -204], [120, -200], [206, -204]], fill: [UPTOWN], left: [12], right: [12] },
      { name: "Barrack Road", half: 4, lamps: 60, pts: [[206, -204], [300, -200], [420, -206]] },
      { name: "Airport Road", half: 4.4, lamps: 40, pts: [[-165, -203], [-165, -240], [-165, -272]] },      // (to the kerb of its airport: airports.js)
      { name: "Mercer Street", half: 4.6, pts: [[-150, 312], [-146, 196], [-150, 98], [-146, -2], [-150, -104], [-146, -204]], left: [24], right: [24] },
      { name: "Pilot Street", half: 4.6, pts: [[150, 312], [146, 196], [150, 98], [146, -2], [150, -104], [146, -204]], left: [24], right: [24] },
      { name: "Cape Road", half: 4, yard: "lawn", grand: true, wealth: 0.95, lamps: 36, pts: [[-300, -6], [-372, 10], [-440, 60], [-470, 140], [-440, 230]],
        left: [40, [home("Cape Villa", 0xf0ebe0, { storeys: 2, rent: 900, opts: { stairs: true, dress: { style: "intl" } } }), 32, 30], [home("Cape Villa", 0xe8dcc6, { storeys: 2, rent: 950, opts: { stairs: true, dress: { style: "spanish" } } }), 32, 30], [home("Cape Villa", 0xe4e8e6, { storeys: 2, rent: 940, opts: { stairs: true, dress: { style: "intl" } } }), 32, 30]],
        right: [20, [home("Cape Villa", 0xf2e6d0, { storeys: 2, rent: 990, opts: { stairs: true, dress: { style: "romanvilla" } } }), 34, 32], 6, [home("Cape Villa", 0xdfe3da, { storeys: 2, rent: 920, opts: { stairs: true, dress: { style: "intl" } } }), 32, 30]] },
    ],
    // the ferry's pier in the middle, wide and lit; the working boats left and right of it
    piers: [[0, 312, 0, 1, 112, 9], [-128, 330, 0, 1, 74], [128, 330, 0, 1, 74], [-246, 452, 1, 0, 46], [246, 452, -1, 0, 46]],
    pads: [[-33, 33, -326, -260]], mayor: { x: 14, z: -238 },
    boats: [["trawler", -122.6, 372, 0, 0], ["trawler", -133.6, 388, 3.14, 1], ["trawler", 133.6, 380, 0, 2]],
    moor: [[124.8, 352, 0, "Speedboat"], [124.8, 392, 0, "Speedboat"], [-210, 455.4, 1.57, "Speedboat"]],
    light: { x: -540, z: 250 },
    view: { street: [2, 250, 0, 60], end: [0, 420, 0, 250], night: [-60, 300, 80, 290], air: [380, 620, 0, 60] },
    park: [[8.4, 150, 0, "Adler Massiv"], [-8.4, 44, 3.14, "Vitesse Millenne"], [8.4, -60, 0, "Bison Vista"], [-60, 285, 1.4, "Bison Hauler"], [110, 290, 1.7, "Bison Rampart"], [-200, 106.4, 1.57, "Kotori Kaze"], [204, 90, 1.57, "Voltra Ion"]],
    life: [["nets", "Harbour Street", 0.30, -1, 0, "nets"], ["pots", "Harbour Street", 0.36, -1, 0.3, "pots"], ["fishboxes", "Harbour Street", 0.33, -1, 0.2], ["gulls", "Harbour Street", 0.42, -1, 0], ["gulls", "Harbour Street", 0.62, -1, 0], ["bench", "Harbour Street", 0.45, -1, 3.14, "bench1"], ["bench", "Harbour Street", 0.55, -1, 3.14, "bench2"], ["luggage", "Harbour Street", 0.52, -1, 0, "queue"], ["icecart", "Harbour Street", 0.58, -1, 0, "ice", 1.2], ["fire", "Harbour Street", 0.14, -1, 0, "quayfire"], ["drums", "Harbour Street", 0.10, -1, 0], ["newsstand", "Dawn Avenue", 0.30, 1, 0], ["board", "Dawn Avenue", 0.12, -1, 0, "board"], ["hydrant", "Consul Street", 0.3, 1, 0], ["hydrant", "Exchange Street", 0.7, -1, 0], ["bench", "Garden Street", 0.4, 1, 0, "bench3"], ["mast", "by:market fuel", 0.2, 0, 0]],
    people: [["nets", -1.2, 1.3, "fisherman"], ["nets", 1.3, 1.2, "fisherman"], ["pots", 0.6, 1.9, "fisherman"], ["queue", 0.8, 1.4, "traveller", { as: "resident" }], ["queue", -0.9, 1.5, "traveller", { as: "resident" }], ["bench1", 0, 0, "traveller", { sit: 0, as: "resident" }], ["bench2", 0, 0, "tourist", { sit: 1, as: "resident" }], ["ice", 0, -1.1, "ice cream man", { face: 0 }], ["quayfire", 1.1, 0.7, "docker"], ["quayfire", -1.0, 0.9, "docker"], ["door:harbour house", 2.8, 2.4, "doorman", { face: 0, as: "professional" }], ["door:hotel meridian", 2.8, 2.4, "doorman", { face: 0, as: "professional" }], ["door:bilge", 2.2, 2.1, "deckhand", { face: 0.4 }], ["door:gangway", -2.2, 2.1, "deckhand", { face: -0.4 }], ["board", 0.4, 1.3, "clerk"], ["bench3", 0, 0, "retired pilot", { sit: 0, as: "resident" }]],
  };

  /* JUNIPER'S QUARTERS. The old middle of the capital is a table of blocks of its own (world.js F.plan: city/world.js builds it), and
     round it nobody lived. These are the streets that lead on from it: north-east as far as the White House's meadow, west to the
     Capitol's lawn. Stone and brick, four to seven floors, a shop under every fourth house, limes along the pavements, row houses
     where it gets quiet. It is a plan like any other town's; only the crossing is not its own (places.js F.roads: the highway stops
     at the old middle as it did). */
  const FLATS = (n, c, st, rent, style) => home(n, c, { storeys: st, rent, opts: { stairs: true, dress: { style: st > 1 && style !== "brutalist" ? "walkup" : style } } }), UNDER = (n, k, c, st, style) => shop(n, k, c, st, { opts: { retail: true, stairs: true, dress: { style: style || "stone" } } }), ROW = (c, style) => home("Row House", c, { storeys: 3, rent: 160, opts: { stairs: true, dress: { style: style || "brickhouse" } } });
  const CAPITAL = [[FLATS("Summit House", 0xcdc4b0, 5, 170, "stone"), 24, 21], [FLATS("Senate Flats", 0x9a5f4a, 4, 140, "brick"), 22, 20], [FLATS("Juniper Buildings", 0xb9ae98, 5, 150, "stone"), 23, 20], [FLATS("Ridge Flats", 0x86523f, 4, 120, "brick"), 21, 20], [FLATS("Clerks' House", 0xa56a50, 5, 130, "brick"), 22, 20], [FLATS("Ministry Flats", 0xd6cebc, 6, 180, "stone"), 25, 21],
    [UNDER("CAPITAL GROCER", "store", 0x8f5a44, 4, "brick"), 18, 17], [UNDER("LINDEN CAFE", "food", 0xc4b89e, 3), 16, 16], [UNDER("THE CLOAKROOM", "bar", 0x6d4438, 4, "brick"), 17, 17], [UNDER("SILK & COUNSEL", "clothing", 0xbfb5a0, 4), 18, 17], 14, 26, 18, 22, 30, 28, 24];
  const QUIET = [[ROW(0x9a5a45), 11, 19], [ROW(0x7f4838), 11, 19], [ROW(0xc9bfa9, "stone"), 11, 19], [ROW(0xa86c53), 11, 19], [FLATS("Garden Court", 0xc6baa2, 4, 140, "stone"), 22, 20], [FLATS("Lime Court", 0x8e5644, 4, 130, "brick"), 22, 20], 12, 20, 26];
  TOWNS[0] = {
    quarter: true, palette: { ground: 0x6f7a50, verge: 0x66763f, road: 0x4e4f52, wood: 0x7a6a56, accent: 0x2c4a3c, sidewalk: 0xa6a196, edge: 0x8f8b80 }, biome: "city", level: 26, tall: 8, poles: 0, wealth: 0.6, surface: { street: "avenue", yard: "slabs" },
    woods: { kind: "lime", step: 19, reach: 560, from: 20, inside: 10, top: 60, grade: 0.6, bare: 0.70, h: [7.5, 11], avenue: [["Ridge Avenue", 11], ["Consort Street", 12], ["Depot Street", 12], ["Assembly Street", 12], ["Chancery Street", 12]] },
    streets: [
      { name: "Ridge Avenue", half: 5.6, main: true, pts: [[104, -110], [104, -152], [108, -230], [104, -306]], fill: [CAPITAL], left: [6], right: [6] },
      { name: "Depot Street", half: 5, pts: [[162, -52], [260, -54], [310, -51], [356, -53]], fill: [CAPITAL], left: [14, [UNDER("DEPOT PHARMACY", "pharmacy", 0xcfc7b6, 5), 20, 18]], right: [14, [UNDER("GROVE STREET BANK", "bank", 0xd2cab8, 5), 24, 20]] },
      { name: "Consort Street", half: 5, pts: [[12, -156], [104, -152], [220, -158], [300, -153], [356, -157]], fill: [CAPITAL], left: [20], right: [70, [UNDER("HATTER & DAUGHTERS", "clothing", 0xb7ab94, 4), 18, 17]] },
      { name: "Mint Street", half: 4.4, pts: [[106, -240], [200, -236], [262, -240], [316, -236], [348, -210], [356, -157]], fill: [QUIET], left: [14] },
      { name: "Linden Street", half: 4.4, pts: [[262, -12], [260, -54], [264, -156], [258, -239]], left: [68, [ROW(0x9a5a45), 11, 19], [ROW(0x7f4838), 11, 19], [ROW(0xc9bfa9, "stone"), 11, 19]], right: [68, [ROW(0xa86c53), 11, 19], [ROW(0x8a4c3c), 11, 19]] },
      { name: "Regent Street", half: 4.4, pts: [[356, -12], [356, -53], [360, -110], [356, -157]], left: [68, [FLATS("Regent House", 0xcdc4b0, 5, 160, "stone"), 23, 20]], right: [68, [FLATS("Regent House", 0x9a5f4a, 4, 140, "brick"), 23, 20]] },
      { name: "Assembly Street", half: 5, pts: [[-252, -104], [-330, -106], [-400, -102], [-438, -108], [-455, -144], [-440, -178], [-400, -186]], fill: [CAPITAL], left: [12, [UNDER("THE QUORUM", "bar", 0x7a4a3a, 4, "brick"), 18, 17]], right: [12, [UNDER("ASSEMBLY BOOKS", "store", 0xc9bea6, 4), 18, 17]] },
      { name: "Chancery Street", half: 5, pts: [[-252, -186], [-330, -182], [-400, -186]], fill: [QUIET], left: [12], right: [12] },
      { name: "Usher's Row", half: 4.4, pts: [[-352, -12], [-350, -104], [-352, -184]], left: [30, [FLATS("Usher House", 0xc4baa4, 4, 140, "stone"), 22, 20]], right: [30, [FLATS("Usher House", 0x8e5644, 4, 130, "brick"), 22, 20]] },
      { name: "Willow Street", half: 4.6, pts: [[-162, -104], [-200, -106], [-228, -104]] },
    ],
    park: [[238, -45.9, 1.57, "Bison Vista"], [330, -60.6, -1.57, "Adler Massiv"], [180, -145.6, 1.57, "Voltra Ion"], [-300, -96, 1.57, "Bison Vista"], [-380, -112.6, -1.57, "Kotori Kaze"]],
    life: [["bench", "Consort Street", 0.4, 1, 0, "bench1"], ["bench", "Depot Street", 0.5, -1, 0, "bench2"], ["newsstand", "Ridge Avenue", 0.25, 1, 0], ["board", "Ridge Avenue", 0.5, -1, 0, "board"], ["hydrant", "Consort Street", 0.7, -1, 0], ["hydrant", "Assembly Street", 0.4, 1, 0], ["bench", "Assembly Street", 0.7, -1, 0, "bench3"], ["bench", "Chancery Street", 0.5, 1, 0]],
    people: [["bench1", 0, 0, "retired judge", { sit: 0, as: "resident" }], ["bench2", 0, 0, "clerk", { sit: 1, as: "resident" }], ["board", 0.4, 1.3, "clerk"], ["bench3", 0, 0, "usher", { sit: 0, as: "resident" }], ["door:cloakroom", 2.2, 2.2, "aide", { face: 0.4, as: "professional" }], ["door:quorum", -2.2, 2.2, "lobbyist", { face: -0.4, as: "professional" }]],
  };

  // ground a town keeps for its own landmarks, and how much of it (metres from the middle)
  const MARKS = F.MARKS = { mine: 17, tower: 8, stack: 8, church: 13, light: 9, barn: 17, mill: 5, stand: 6, gate: 27, auction: 25, oil: 70, sawmill: 58, surplus: 25, plinth: 7, school: 18, outfitter: 31, yard: 17 };
  // level ground a landmark needs past its town's own `level`, if more than the usual 14 m (the flare: 60 m all round it)
  const FLAT = { oil: 34, sawmill: 44, outfitter: 40, yard: 26 };
  // the points as a smooth line (Catmull-Rom), a point every couple of metres
  function smooth(P) {
    if (P.length < 3) { const out = [], n = Math.max(1, Math.round(Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / 3)); for (let i = 0; i <= n; i++) out.push([P[0][0] + (P[1][0] - P[0][0]) * i / n, P[0][1] + (P[1][1] - P[0][1]) * i / n]); return out; }
    const out = [];
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
      for (let k = 0; k < n; k++) { const t = k / n, u = t * t, v = u * t; out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * v))); }
    }
    out.push(P[P.length - 1].slice());
    return out;
  }
  function near(pts, x, z) {
    let bd = Infinity, bx = 0, bz = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; bx = px; bz = pz; }
    }
    return { d: bd, x: bx, z: bz };
  }
  // Only streets within the setback can reject a frontage. Bound the
  // sampled centreline once, and stop at the first point inside the margin.
  function streetClearance(s) {
    const m=s.half+(s.highway?5:1.8), m2=m*m;
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for (const [x,z] of s.line) {
      x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
    }
    return r=>{
      if (r.x1<=x0-m || r.x0>=x1+m || r.z1<=z0-m || r.z0>=z1+m) return true;
      for(let i=0;i<s.line.length;i++){
        const p=s.line[i],dx=Math.max(r.x0-p[0],0,p[0]-r.x1);
        if(dx>=m)continue;
        const dz=Math.max(r.z0-p[1],0,p[1]-r.z1);
        if(dx*dx+dz*dz<m2)return false;
      }
      return true;
    };
  }
  const SIDE = (nx, nz) => nx > 0 ? "east" : nx < 0 ? "west" : nz > 0 ? "south" : "north";

  /* LOTS ALONG A STREET. Walk the line; each row's next building takes the first
     place from there on where its rectangle, square to the world and fronting
     the street, clears every street, the highway and everything already down. */
  function* layout(i) {
    const now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
    let budget = now() + 2, checked = 0;
    const T = TOWNS[i];
    if (!T) return undefined;
    const [, cx, cz] = F.places[i], streets = T.streets.map((s) => Object.assign({}, s, { line: smooth(s.pts.map((p) => [p[0] + cx, p[1] + cz])) }));
    const streetTests = streets.map(streetClearance);
    let flatN = 0, keptEmpty = 0;
    const taken = [], lots = [], dead = [];
    const roads = F.routes.map(([a,b,u,v]) => ({x0: Math.min(a,u)-15, x1: Math.max(a,u)+15, z0: Math.min(b,v)-15, z1: Math.max(b,v)+15}));
    function keep(r) {
      // Work back from the neighbour most recently placed on this street.
      const x0=r.x0-1.2, x1=r.x1+1.2, z0=r.z0-1.2, z1=r.z1+1.2;
      for (let k=taken.length-1;k>=0;k--) {
        const q=taken[k];
        if (!(x1<q.x0 || x0>q.x1 || z1<q.z0 || z0>q.z1)) return false;
      }
      for (const q of roads) if (!(r.x1<q.x0 || r.x0>q.x1 || r.z1<q.z0 || r.z0>q.z1)) return false;
      for (const clear of streetTests) if (!clear(r)) return false;
      return true;
    }
    for (const k in MARKS) if (T[k]) { const h = MARKS[k]; taken.push({ x0: cx + T[k].x - h, x1: cx + T[k].x + h, z0: cz + T[k].z - h, z1: cz + T[k].z + h }); }
    for (const [a, b, c, d] of T.pads || []) taken.push({ x0: cx + a, x1: cx + b, z0: cz + c, z1: cz + d });      // (a runway, an apron: big level ground of the town's own)
    // the motel and the crew house by the road are this town's too
    for (const m of F.motels || (F.motels = F.motelSites())) if (m.town === i) taken.push({ x0: m.x - 16, x1: m.x + 16, z0: m.z - 16, z1: m.z + 16 });
    // (a crew's yard: 12 either way along the road, from the back of the house to its fence)
    for (const m of F.crewLots || (F.crewLots = F.crewSites())) if (m.town === i) { const f = 16.5, b = 7.5, q = [m.nx ? (m.nx > 0 ? [b, f] : [f, b]) : [12, 12], m.nz ? (m.nz > 0 ? [b, f] : [f, b]) : [12, 12]]; taken.push({ x0: m.x - q[0][0], x1: m.x + q[0][1], z0: m.z - q[1][0], z1: m.z + q[1][1] }); }
    // (the survey's own lots for sale are taken ground as well)
    for (const p of F.plots) if (Math.abs(p.x - cx) < 500 && Math.abs(p.z - cz) < 500) taken.push({ x0: p.x - 22.6, x1: p.x + 22.6, z0: p.z - 22.6, z1: p.z + 22.6, plot: true });
    const misses = [];
    // a mix is dealt like a pack of cards: everything in it once before anything twice, no two alike in a row
    const packs = new Map(); let hand = 0;
    const deal = (mix) => { let p = packs.get(mix); if (!p || !p.length) { p = mix.slice(); for (let k = p.length - 1; k > 0; k--) { const j = Math.floor((C.hash01 ? C.hash01(cx + k * 3.7, cz + hand * 1.9, 0x72) : 0.5) * (k + 1)); [p[k], p[j]] = [p[j], p[k]]; } packs.set(mix, p); } hand++; return p.pop(); };
    // A second pass fills only unused frontage. Existing lots, street order,
    // story landmarks and their IDs are fixed before we deal a single new home.
    const extraRows = [];
    const quota = [22,0,0,0,9,8,0,0,0,0,0,0,8,0,18,0,32][i] || 0;
    let added = 0;
    if (quota) {
      const shore = T.biome === "beach" || T.biome === "port" || i === 16;
      const row = shore ? [0xd6c7a7,0xbeb7a7,0xb77558,0xa4b2a8] : [0x97634f,0xb09074,0xc5bead,0x786355];
      const mix = row.map((color, j) => {
        const storeys = (i === 16 || i === 0 ? 3 : 2) + j % 3;
        return [FLATS(["Mews","Court","Terrace","Place"][j],color,storeys,60 + storeys*20,shore ? "stone" : j%2 ? "brick" : "stone"), 13 + j%2, 14 + j%3];
      });
      for (const s of streets) {
        if (s.highway || s.grand || s.half < 4 || s.yard === "lawn" ||
            /cape|airport|barrack|dock|wharf|quay|beach|pier|marina|gate|mill|linden|willow|hill|runway/i.test(s.name)) continue;
        extraRows.push(Object.assign({},s,{ infill:true,fill:[mix],left:[7],right:[7] }));
      }
    }
    for (const s of streets.concat(extraRows)) for (const sg of [1, -1]) {
      if (s.infill && added >= quota) break;
      const row = sg > 0 ? s.left : s.right; if (!row) continue;
      let at = 0; const L = s.line, cum = [0]; for (let k = 1; k < L.length; k++) cum.push(cum[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1]));
      const on = (d) => { let k = 1; while (k < L.length - 1 && cum[k] < d) k++; const t = (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), ux = L[k][0] - L[k - 1][0], uz = L[k][1] - L[k - 1][1], n = Math.hypot(ux, uz) || 1; return { x: L[k - 1][0] + ux * t, z: L[k - 1][1] + uz * t, ux: ux / n, uz: uz / n }; };
      // (a street with `fill` goes on to its end with whatever that mix turns up)
      const more = s.fill ? s.fill[sg > 0 ? 0 : 1] || s.fill[0] : null, items = row.slice(); let extra = 0;
      for (let q = 0; q < items.length || (more && extra < 40 && at < cum[cum.length - 1] - 12); q++) {
        if (s.infill && (added >= quota || extra >= 6)) break;
        const filler = q >= items.length, it = filler ? deal(more) : items[q]; if (filler) extra++;
        if (typeof it === "number") { at += it; continue; }
        let [what, front, depth, hulk] = it; let put = null;
        /* THE OLD TENEMENTS AND WALK-UP BLOCKS ARE FLATS, like the one next door: the same builder, the same fit-out and the people who live in such a
           house. Twelve of the forty stay empty for good (hulks.js: a derelict shell with a bare inside). The warehouses and the shut shops stay as they are. */
        if (what === DEAD && (hulk === "tenement" || hulk === "block")) {
          const n = flatN++;
          if (!(n % 10 < 3 && keptEmpty++ < 12)) { const h = (k) => C.hash01 ? C.hash01(n * 1.7 + k, front * 2.3, 0xc1) : 0.5, tall = hulk === "block";
            what = home(["Tenement", "Walk-up", "Harrow Flats", "Row Flats"][n % 4], (tall ? [0x8a5c4a, 0x9a7a62, 0x7f6a5c, 0x8d8577, 0x754a3c, 0xa08a70] : [0x6a3f31, 0x5a3a30, 0x74503c, 0x54423a, 0x5e4a40])[Math.floor(h(2) * (tall ? 6 : 5))],
              { storeys: tall ? 3 + Math.floor(h(1) * 3) : 3 + (h(1) < 0.45 ? 1 : 0), rent: tall ? 70 : 45 }); }
        }
        for (let d = at + front / 2; d < cum[cum.length - 1] + 6 && !put; d += 1.5) {
          if ((++checked & 31) === 0 && now() >= budget) { yield; budget = now() + 2; }
          const p = on(Math.min(d, cum[cum.length - 1])), lx = p.uz * sg, lz = -p.ux * sg;                        // out from the street, on this side
          const nx = Math.abs(lx) >= Math.abs(lz) ? -Math.sign(lx) : 0, nz = nx ? 0 : -Math.sign(lz);              // the way the front faces
          const w = nx ? depth : front, dp = nx ? front : depth, set = s.highway ? (T.road && T.road.set) || 7 : 2.6;
          for (let push = 0; push < 9 && !put; push += 0.75) {
            const o = s.half + set + depth / 2 + push, x = p.x - nx * o, z = p.z - nz * o, r = { x0: x - w / 2, x1: x + w / 2, z0: z - dp / 2, z1: z + dp / 2 };
            if (s.infill) {
              if (push > 1.5) break;
              if (d + front/2 > cum[cum.length-1] - 5 ||
                  (!i && r.x1 > -167 && r.x0 < 167 && r.z0 < -585 && r.z1 > -815) ||
                  (T.park||[]).some(([u,v])=>Math.abs(x-cx-u)<w/2+3 && Math.abs(z-cz-v)<dp/2+3) ||
                  F.plots.some(m=>Math.abs(x-m.x)<w/2+26 && Math.abs(z-m.z)<dp/2+26)) continue;
            }
            if (keep(r) && (!T.bay || [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].every((q) => F.coast(q[0], q[1]) > 5)) && (i || Object.values(F.government).every((q) => r.x1 < q[0] - 175 || r.x0 > q[0] + 175 || r.z1 < q[1] - 190 || r.z0 > q[1] + 190))) put = { x, z, w, dp, nx, nz, r, d };
          }
        }
        if (!put) { if (filler) { if (extra > 3) break; continue; } misses.push(what === DEAD ? "dead shop" : what.name); continue; }
        taken.push(put.r); at = put.d + front / 2 + 1.2;
        const door = { x: put.x + put.nx * put.w / 2, z: put.z + put.nz * put.dp / 2, nx: put.nx, nz: put.nz }, n = near(s.line, door.x, door.z);
        const lot = { cx: put.x, cz: put.z, w: put.w, d: put.dp, zone: what.lotKind === "home" ? "residential" : "commercial", ring: 0, door, doorSide: SIDE(put.nx, put.nz), street: s.name, yard: s.yard, wealth: s.wealth, grand: !!s.grand,
          laneTarget: { x: n.x + (door.x - n.x) * Math.min(1, s.half / Math.max(0.1, n.d)), z: n.z + (door.z - n.z) * Math.min(1, s.half / Math.max(0.1, n.d)) }, laneGap: Math.max(0.5, n.d - s.half) };
        if (s.infill) {
          const title = s.name.replace(/ (Street|Avenue|Road|Drive|Row)$/,"") + " " + what.name;
          what = Object.assign({},what,{ name:title, opts: Object.assign({},what.opts) });
          lot.infill = true;
          added++;
        }
        if (what === DEAD) { lot.hulk = hulk; dead.push(lot); } else { lot.pick = Object.assign({}, what, { opts: what.opts }); lots.push(lot); }
      }
    }
    // the town's streets as straight records (lamps, the map and the navigator read those)
    const lanes = [], records = [];
    for (const s of streets) {
      if (s.highway) continue;
      lanes.push({ pts: s.line, half: s.half, main: !!s.main, name: s.name, lamps: s.lamps, surf: s.surf });
      for (let k = 0; k + 1 < s.line.length;) {
        let e = k + 1; const hz = (a, b) => Math.abs(s.line[b][0] - s.line[a][0]) >= Math.abs(s.line[b][1] - s.line[a][1]), H = hz(k, e);
        while (e + 1 < s.line.length && hz(e, e + 1) === H && Math.hypot(s.line[e + 1][0] - s.line[k][0], s.line[e + 1][1] - s.line[k][1]) < 20) e++;
        const a = s.line[k], b = s.line[e], len = H ? Math.abs(b[0] - a[0]) : Math.abs(b[1] - a[1]);
        if (len > 3) records.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, vertical: !H, len, w: s.half * 2, main: s.main || undefined, name: s.name });
        k = e;
      }
    }
    fronts(i, lots, dead);
    const xs = [], zs = []; for (const r of taken) if (!r.plot) { xs.push(r.x0, r.x1); zs.push(r.z0, r.z1); } for (const s of streets) if (!s.highway) for (const p of s.line) { xs.push(p[0]); zs.push(p[1]); }
    return { id: i, def: T, lanes, records, lots, dead, misses, square: null, rect: { minX: Math.min(...xs) - 4, maxX: Math.max(...xs) + 4, minZ: Math.min(...zs) - 4, maxZ: Math.max(...zs) + 4 } };
  }

  /* WHAT EACH TOWN'S SHOPS ARE BUILT OF. A town is a short list of buildings, `n`
     how many of them out of all; fronts() below deals them along each side of each
     street, so that no shop has its neighbour's colour, height or line.
       s style (city/facades), m its material, v its variant, st storeys, c the
       shell's colours, u the upper wall's, t trims, r roofs, a accents, i iron shop
       fronts, k cornices, f window frames, shape parapets, form "gable" (a pitched
       roof behind a false front), w how many have a covered walk, wk its kinds,
       wd how deep, awn canvas over the windows, bank what its bank is built of
     and for the town: sign [board, letters, lettering], gap metres each side of a
     shell (1.2 m more lies between two lots), snow, set how far back the plain ones
     stand. */
  const SIGNS = {
    west: [[0xe6d9b8, 0x5a2a1a, "slab"], [0x4a2a1c, 0xe8d8a8, "slab"], [0x2f4a44, 0xeadcb0, "serif"], [0x8e3a26, 0xf0e2be, "slab"], [0xd2b063, 0x3a2416, "serif"]],
    trade: [[0x23302a, 0xe6d6a4, "serif"], [0x3a1f1a, 0xe9dcc0, "serif"], [0x1f2a3a, 0xe4d8bc, "serif"], [0xe9e2cf, 0x2a2a28, "serif"], [0x5a1f1c, 0xecd9a0, "slab"]],
    sea: [[0xe9e7dc, 0x1f3f5a, "slab"], [0x1f3f5a, 0xf0ead8, "slab"], [0x8f3428, 0xf2e8d2, "plain"], [0x2f5f58, 0xefe8d0, "plain"], [0xd9b85a, 0x23282c, "slab"]],
    hill: [[0x4a2e1c, 0xefdfb4, "serif"], [0x2c4636, 0xefe2bc, "serif"], [0x7a2a22, 0xf2e6c8, "slab"], [0xe2d5b4, 0x4a2a1a, "serif"], [0x2f3f5a, 0xefe4c4, "serif"]],
    sun: [[0xe8ddc2, 0x7a3a22, "script"], [0x2f6a72, 0xf0e6cc, "serif"], [0x7a3522, 0xf0e2c0, "slab"], [0xcf9f45, 0x3f2416, "script"], [0x3a4f6a, 0xf0e6cc, "serif"]],
    resort: [[0xf2f0ea, 0x23292e, "thin"], [0x23292e, 0xf2f0ea, "thin"], [0x2f7f86, 0xffffff, "plain"], [0xcf6a4a, 0xffffff, "plain"], [0xe8c25a, 0x2a2a2a, "plain"]],
  };
  /* THE JOINERY of a shop front: [the door and the panels under the glass, the frames and mouldings], in the town's paints;
     which door (city/buildings.js timberLeaf) and which arrangement of glass (its dress.lay) go with what it is built of. */
  const DOORS = {
    west: [[0x2f4a3c, 0xcdbb8a], [0x6a2a20, 0xd8c69a], [0x2c4858, 0xd8cfae], [0x5a3a22, 0xb89a68], [0x8a6a2a, 0x3a2a1c]],
    trade: [[0x1f3a30, 0xb8a06a], [0x5a1f1a, 0xcdb47a], [0x1f2c44, 0xc9bfa0], [0x2a2826, 0x9a8a64], [0x5c3a20, 0xa88452]],
    sea: [[0x1f4a6a, 0xe6e2d4], [0x8e3226, 0xe8e0cc], [0x2a5f54, 0xe4e0d0], [0xc08a2c, 0x2f3a40], [0xdedacb, 0x2f4f62]],
    hill: [[0x2f4f38, 0xd2b780], [0x7a2a20, 0xdcc89a], [0x5c3a1e, 0xc69a5a], [0x2c4462, 0xd8cba4], [0x8a5a2a, 0x3c2616]],
    sun: [[0x2a7a82, 0xcfae7a], [0x3a5c92, 0xdcc8a0], [0x6a4428, 0xa87c4c], [0x8a3a22, 0xd8b884], [0x4f6a4a, 0xd0b888]],
    resort: [[0x2a3036, 0x2a3036], [0xcf6a4a, 0x2a3036], [0x2f7f86, 0xe8e6de], [0xe8e4da, 0x4a4f54], [0xdca83e, 0x2a3036]],
  };
  const BUILT = {
    log: [["plank", "half"], ["small", "odd"]], chalet: [["half", "plank", "panel"], ["odd", "small", "trio"]], lodge: [["half", "panel", "plank"], ["trio", "small", "odd"]],
    tin: [["plank", "half"], ["barn", "odd", "bays"]], shingle: [["half", "panel", "plank"], ["small", "odd", "trio"]], gallery: [["pair", "half"], ["trio", "small", "odd"]],
    pueblo: [["carved", "plank", "half"], ["small", "odd"]], timber: [["half", "pair", "plank"], ["trio", "odd", "small"]], painted: [["pair", "half", "panel"], ["bays", "trio", "odd"]],
    brick: [["pair", "half", "panel"], ["bays", "trio", "odd"]], stone: [["panel", "pair", "half"], ["trio", "odd", "bays"]], seafront: [["steel"], ["bays", "trio"]],
  };
  const LOOK = {
    // Juniper: the capital's stone and pressed brick, arcades round the Capitol
    0: { wear: 0, over: true, gap: 0.15, set: [0.6, 0.95], sign: SIGNS.trade, doors: DOORS.trade, of: [
      { n: 5, bank: true, s: "mainstreet", m: "stone", st: [2, 3, 3], c: [0xb0a68e, 0x9f9786, 0xbcae92, 0xa89a80], shape: ["balustrade", "pediment", "flat"], w: 0.5, wk: ["arcade"], wd: [2.1, 2.4], awn: false },
      { n: 4, s: "mainstreet", m: "brick", st: [2, 3], c: [0x74352a, 0x864a36, 0x6a3c30], k: [0xb8ae98, 0x3c4640], i: [0x2c4438, 0x2a2f33, 0x4a2420], w: 0.2, wk: ["arcade"], wd: [2.1] },
      { n: 2, s: "mainstreet", m: "painted", st: [2, 3], c: [0xc4b68e, 0xa9b0a4, 0xbf9f7c], i: [0x2a2f33, 0x2c4438] }] },
    // Salt Flats: whitewash and bleached boards on the salt road
    1: { wear: 2, gap: 0.8, set: [0.8, 1.3], sign: SIGNS.sun, doors: DOORS.sun, of: [
      { n: 5, bank: true, s: "pueblo", v: ["territorial", "pueblo"], st: [1, 1, 2], c: [0xd2c6ac, 0xc9b592, 0xdcd3bf, 0xb99a72], t: [0x2f7078, 0x6b4a2e, 0x35608a], w: 0.65, wd: [1.8, 2.2] },
      { n: 4, s: "mainstreet", m: "timber", st: [1, 1, 2], c: [0x948a78, 0xa8a090, 0x7e7466, 0xb8a888], t: [0x6a6054, 0x8a8070], r: [0x8a6a54, 0x9a958c], form: "gable", shape: ["square", "stepped"], w: 0.8, wd: [1.8, 2.3] }] },
    // Pinecrest: logs, dark stain, river stone, green and rust iron roofs
    2: { gap: 0.8, set: [0.8, 1.2], snow: 0.6, sign: SIGNS.hill, doors: DOORS.hill, of: [
      { n: 5, s: "alpine", v: ["log"], st: [1, 2], c: [0x7d776c, 0x8a7f70, 0x6f6c66], u: [0x6a4226, 0x7c5230, 0x593823], r: [0x3f5448, 0x5c4232, 0x4a4844], w: 0.75, wd: [1.8, 2.2] },
      { n: 4, bank: true, s: "alpine", v: ["lodge"], st: [2, 2, 3], c: [0x7d776c, 0x8f8676], u: [0x44302a, 0x2f4036, 0x6e2f26], t: [0xb8a47e, 0x2a201a], r: [0x3c4a44, 0x4a4844], w: 0.35, wd: [1.8, 2.1] },
      { n: 2, s: "mainstreet", m: "timber", st: [1, 2], c: [0x74382a, 0x4c5f50, 0x8a6a42], t: [0xd8ceb4], r: [0x4a4844, 0x5c4232], form: "gable", shape: ["gable", "square"], w: 0.8, wd: [1.8, 2.1] }] },
    // Westhaven: a county town in red brick, tin cornices, canvas, adverts on the ends
    3: { gap: 0.15, set: [0.6, 0.95], sign: SIGNS.trade, doors: DOORS.trade, of: [
      { n: 6, bank: true, s: "mainstreet", m: "brick", st: [1, 2, 2, 3], c: [0x7f3a28, 0x6c3426, 0x95513a, 0xa07a54, 0x5e3a30], k: [0xc9c0a8, 0x3a463e, 0x5a2a22], i: [0x2c4438, 0x7a2e24, 0x2a2f33], shape: ["flat", "stepped", "pediment", "panel"] },
      { n: 3, s: "mainstreet", m: "painted", st: [1, 2], c: [0xc8bb92, 0x7f9382, 0xa9b4b8, 0xb98a78], i: [0x3a2a24, 0x2f4a5a] },
      { n: 1, s: "mainstreet", m: "timber", st: [1, 2], c: [0xd0c9b8, 0x8a3c2c], form: "gable", w: 1, wd: [1.8], r: [0x7a7d7e] }] },
    // Cape Harbor: grey cedar and white boards, nets and tar
    4: { wear: 2, gap: 0.75, set: [0.7, 1.2], sign: SIGNS.sea, doors: DOORS.sea, of: [
      { n: 5, s: "harbour", v: ["shingle"], st: [1, 2, 2], c: [0x7e7a70, 0x8d877a, 0x6f7272], t: [0xe2e0d6, 0xe2e0d6, 0x2f4a5c], r: [0x55595c, 0x6a5a50, 0x7c8488], ridge: ["along", "in"], w: 0.6, wd: [1.7, 2.1] },
      { n: 3, bank: true, s: "harbour", v: ["shingle"], st: [2, 1], c: [0xd6d3c6, 0xb8c4c0, 0xc9b88a, 0x8f3a2e], t: [0xeeece2, 0x3a4a52], r: [0x55595c, 0x7c8488], ridge: ["in", "along"], w: 0.4, wd: [1.7] },
      { n: 2, s: "harbour", v: ["tin"], st: [1, 2], c: [0x7f8a8c, 0x5a6f72], t: [0x3c4448], r: [0x7a5240, 0x868c8e], a: [0x2f5f7a, 0x8f3a2e] }] },
    // Lantern Key: painted boards, louvres, galleries on both floors
    5: { wear: 1, gap: 0.75, set: [0.8, 1.2], sign: SIGNS.sea, doors: DOORS.sea, of: [
      { n: 7, s: "harbour", v: ["gallery"], st: [2, 1, 2], c: [0xe0b9a4, 0xb9d3c6, 0xe6d79a, 0xa9c8d4, 0xe8e2d2, 0xd7a7a4, 0xc6d3a0], a: [0x2f7f86, 0x2f5a7a, 0x3f7a55, 0xc9634a], r: [0xa8b0b2, 0x9aa8a4, 0xb5665a], form: ["hip", "gable"], w: 1, wd: [1.7, 2.1] },
      { n: 2, bank: true, s: "mainstreet", m: "painted", st: [1, 2], c: [0xe8d3b4, 0x9fcac8, 0xe3a890], t: [0xf0ece0], shape: ["mission", "stepped", "flat"], w: 0.5, wd: [1.8], wk: ["gallery"], r: [0xa8b0b2] }] },
    // Coldwater: granite and dark brick under steep iron roofs
    6: { gap: 0.6, set: [0.6, 1.1], snow: 0.7, sign: SIGNS.trade, doors: DOORS.trade, of: [
      { n: 4, bank: true, s: "mainstreet", m: "stone", st: [2, 1, 3], c: [0x7c7d7c, 0x57595c, 0xa39c8c, 0x7a6a5c], shape: ["pediment", "flat"], f: [0xd8d4c8, 0x2f3a33], awn: false },
      { n: 4, s: "mainstreet", m: "brick", st: [2, 1, 2], c: [0x5a3029, 0x4c3a34, 0x6c4636], k: [0x9aa09c, 0x2f3836], shape: ["stepped", "gable", "flat"], form: "gable", r: [0x4c5558, 0x5a4238], i: [0x23282b, 0x2c4438] },
      { n: 3, s: "alpine", v: ["lodge"], st: [2, 1], c: [0x6e6c68, 0x7c7d7c], u: [0x5a6468, 0x3f5244, 0x7a5c40, 0x8c9490], t: [0xcfcabc], r: [0x4c5558, 0x3f4a48], w: 0.6, wd: [1.8] }] },
    // Mesa Verde: earth, roof beams, turquoise frames, a portal down the street
    7: { gap: 0.5, set: [0.7, 1.4], sign: SIGNS.sun, doors: DOORS.sun, of: [
      { n: 8, s: "pueblo", v: ["pueblo", "pueblo", "mission"], st: [1, 2, 1], c: [0xa9764c, 0xc08f60, 0x8a5a3c, 0xd0a878, 0xb8906e], t: [0x2f7f86, 0x3a5a8a, 0x2f7f86, 0x7a3a22], w: 0.75, wd: [2.0, 2.4] },
      { n: 2, bank: true, s: "pueblo", v: ["territorial"], st: [2, 1], c: [0xd0ae82, 0xa9764c], t: [0xe8e0cc], w: 0.5, wd: [2.0] }] },
    // Red Bluff: the bluff's own sandstone, and boards bought by the wagon
    8: { wear: 2, gap: 0.45, set: [0.6, 1.1], sign: SIGNS.west, doors: DOORS.west, of: [
      { n: 5, bank: true, s: "mainstreet", m: "stone", st: [2, 1, 2], c: [0x93492f, 0xa25a3a, 0x844030, 0xaf6d4a], t: [0xc99a74, 0xb8845c], shape: ["pediment", "flat", "stepped"], w: 0.5, wd: [1.9, 2.2], r: [0x7a5a48] },
      { n: 5, s: "mainstreet", m: "timber", st: [1, 2, 1], c: [0x8a6a48, 0x6a4a34, 0xa88a5c, 0x7c4434, 0x6e7468], t: [0xc8b48c, 0x4a3426], r: [0x7a4a38, 0x6e6a64], form: "gable", shape: ["square", "stepped", "gable", "crest"], w: 0.9, wk: ["shed", "shed", "gallery"], wd: [1.9, 2.3] }] },
    // Iron Pass: company brick black with soot, clapboard false fronts, rust
    9: { wear: 2, gap: 0.45, set: [0.6, 1.0], sign: SIGNS.west, doors: DOORS.west, of: [
      { n: 5, s: "mainstreet", m: "timber", st: [1, 2, 1], c: [0x6f7068, 0x5f4a3a, 0x7c6a4c, 0x4f5c5a, 0x8a7f6c], t: [0xb4aa92, 0x3a3029], r: [0x6e4634, 0x5c5a56, 0x7c5a44], form: "gable", shape: ["square", "crest", "stepped"], w: 0.75, wd: [1.8, 2.1] },
      { n: 4, bank: true, s: "mainstreet", m: "brick", st: [2, 2, 3, 1], c: [0x4e2e26, 0x74432f, 0x3c3230, 0x866048], k: [0x2f3230, 0x5a4a3c], f: [0x2a2f33, 0x4a5a52], i: [0x23282b, 0x3a3029], shape: ["flat", "stepped", "panel"] },
      { n: 2, s: "harbour", v: ["tin"], st: [1, 2], c: [0x6c6a64, 0x8a5e44, 0x9a968a], t: [0x33383a], r: [0x7c4a34, 0x5c5a56], a: [0x6a4a2a, 0x4a5a52] }] },
    // Marigold: gold money, painted fronts with bracketed cornices, iron galleries
    10: { gap: 0.3, set: [0.6, 0.95], sign: SIGNS.west, doors: DOORS.west, of: [
      { n: 7, bank: true, s: "mainstreet", m: "painted", st: [2, 2, 3, 1], c: [0xc9963e, 0x7f8f7a, 0xa8574a, 0xd8c48e, 0x6f8494, 0xb8735a, 0x8d6a82], t: [0xe6dcc0], k: [0xe2d4a8, 0x5a2a22, 0x2f4a44], shape: ["pediment", "stepped", "crest", "flat"], w: 0.6, wk: ["gallery", "flat", "shed"], wd: [1.9, 2.2], r: [0x8a5a44, 0x7a7d7a] },
      { n: 3, s: "mainstreet", m: "timber", st: [1, 2], c: [0xd2bf94, 0x8a3f30, 0x74867a], t: [0xe6dcc0, 0x5a3a2a], r: [0x8a5a44], form: "gable", shape: ["gable", "crest"], w: 0.9, wd: [1.9, 2.3] }] },
    // Copper Bend: what is left when the copper is gone: silver boards, rust
    11: { wear: 3, gap: 0.9, set: [0.8, 1.4], sign: SIGNS.west, doors: DOORS.west, of: [
      { n: 6, s: "mainstreet", m: "timber", st: [1, 1, 2], c: [0x8f877a, 0x665c52, 0xb09c7c, 0x7c5a44], t: [0x5c5248, 0x7a6c5a], r: [0x7c4630, 0x8a5a40], form: "gable", shape: ["square", "stepped", "crest"], w: 0.75, wd: [1.8, 2.2] },
      { n: 3, s: "harbour", v: ["tin"], st: [1], c: [0x8f5c40, 0x7f7f78, 0xa7a398], t: [0x4a3a30], r: [0x7c4630, 0x6a4030], a: [0x4f7f70, 0x5a4636] }] },
    // Southport: iron sheds, hoists, brick warehouses gone to shops
    12: { wear: 2, gap: 0.6, set: [0.6, 1.1], sign: SIGNS.sea, doors: DOORS.sea, of: [
      { n: 5, s: "harbour", v: ["tin"], st: [1, 2, 2], c: [0x5f7a80, 0x7f8a88, 0x8a5a44, 0x4f625a, 0x9a9484], t: [0x33393c, 0x2f4a5c], r: [0x7c4c38, 0x868c8e, 0x5c6264], a: [0xc9963a, 0x8f3a2e, 0x2f5f7a], w: 0.35, wd: [1.8] },
      { n: 4, bank: true, s: "mainstreet", m: "brick", st: [2, 3, 2], c: [0x6c3a2c, 0x7d4a38, 0x8d6a52], k: [0x3a4448, 0x6b6357], f: [0x23292e, 0x3f5a58], i: [0x2f4a5c, 0x23282b], shape: ["stepped", "flat", "panel"] },
      { n: 2, s: "mainstreet", m: "painted", st: [1, 2], c: [0x8fa6a4, 0xc7c0aa, 0x5f7f8c], i: [0x23292e], w: 0.4, wd: [1.8], r: [0x868c8e] }] },
    // Orchard Row: white boards, green trim, a porch to sit on, one red barn
    13: { gap: 0.9, set: [0.9, 1.3], sign: SIGNS.hill, doors: DOORS.hill, of: [
      { n: 5, s: "harbour", v: ["shingle"], st: [1, 2], c: [0xd8d5c8, 0xcfd2be, 0xd9cda4], t: [0x3f5f48, 0xeceadf, 0x4a3a2e], r: [0x5c6a60, 0x6e5a4c, 0x7e8486], ridge: ["in", "along"], w: 1, wd: [2.0, 2.3] },
      { n: 3, s: "mainstreet", m: "timber", st: [1, 2], c: [0x8a3226, 0xd8d5c8], t: [0xe6e2d4], r: [0x7e8486, 0x5c6a60], form: "gable", shape: ["gable", "stepped"], w: 1, wd: [2.0] }] },
    // Rivergate: river trade, tall brick lofts with iron fronts, painted stone on the square
    14: { wear: 1, over: true, gap: 0.15, set: [0.6, 0.95], sign: SIGNS.trade, doors: DOORS.trade, of: [
      { n: 6, s: "mainstreet", m: "brick", st: [2, 3, 3, 1], c: [0x6a3428, 0x7f4632, 0x8f6446, 0x573a32, 0x9a5a40], k: [0x2f3a36, 0xb8ae98, 0x4f4b44], f: [0x23292e, 0x2f3a33, 0xd8d2c2], i: [0x23282b, 0x2c4438, 0x5a2a22], shape: ["flat", "stepped", "pediment", "panel"] },
      { n: 3, s: "mainstreet", m: "painted", st: [2, 3, 2], c: [0xb8ac8e, 0x7d8f94, 0xa88a72, 0x98a58c], i: [0x2a2f33, 0x5a2a22], w: 0.25, wk: ["flat"], wd: [1.9], r: [0x3a4448] },
      { n: 2, bank: true, s: "mainstreet", m: "stone", st: [3, 2], c: [0xb0a488, 0x857f73, 0x6b665f], shape: ["balustrade", "flat"], w: 0.4, wk: ["arcade"], wd: [2.2], awn: false }] },
    // Timberline: a ski village: limewash below, honey boards above, cut balconies
    15: { wear: 0, gap: 0.8, set: [0.9, 1.2], snow: 1, sign: SIGNS.hill, doors: DOORS.hill, of: [
      { n: 8, bank: true, s: "alpine", v: ["chalet"], st: [2, 2, 3, 1], c: [0xcfc6b2, 0xd8d2c4, 0xbfb49c, 0xc9b48e], u: [0x8a5a30, 0xa87a48, 0x5a3a24, 0x74502f], t: [0xa06c3a, 0x7a4e2c, 0x5a3a22], a: [0x8e2f26, 0x2f5a44, 0x2c4a6a, 0xa86a2a], r: [0x4a4844], w: 0.15, wd: [1.9] },
      { n: 2, s: "alpine", v: ["log"], st: [1, 2], c: [0x7d776c], u: [0x7c5230, 0x593823], r: [0x4a4844], w: 0.7, wd: [1.9] }] },
    // Port Dawn: poured concrete, glass, one bright colour to a building
    16: { wear: 0, over: true, gap: 0.5, set: [1.1, 1.5], sign: SIGNS.resort, doors: DOORS.resort, of: [
      { n: 9, bank: true, s: "seafront", v: ["frame", "fins", "screen", "band"], st: [2, 3, 2, 1], c: [0xdedbd0, 0xc9b99a, 0xb9c3c2, 0xd2a78c, 0xa9a69c, 0xe2d6b8], a: [0xcf6a4a, 0x2f7f86, 0xdca83e, 0x2f5f7a, 0x5f7a5a, 0x9c5a7a], w: 0.45, wd: [1.8, 2.2] },
      { n: 2, s: "mainstreet", m: "painted", st: [2, 1], c: [0xd9b49a, 0x9fc0bc, 0xdcd0ae], t: [0xece8dc], shape: ["mission", "flat"], w: 0.4, wk: ["arcade"], wd: [2.0] }] },
  };
  /* THE FRONTS OF A TOWN, dealt after its lots are cut and before anybody asks
     what stands on them. Every plain shop and every dead one gets lot.front:
       wall, w, d, st, fh   the shell city/towngen.js raises on the lot's middle
       reach                how far it stands back, and how far its dressing may come out
       walk                 depth of the covered walk before it, or 0
       roof                 "flat" | "gable" | "hip", for its far copy
       blade                where a bar's sign hangs: how far the front juts out up
                            there, how high, how far in from its end (street.js)
       dress                the grammar's spec, also on the pick's own opts
     A trade with rooms planned for it keeps the storeys it was written with. */
  const AS_WRITTEN = { security: 1, bank: 1, guns: 1, pawn: 1, jewelry: 1, gym: 1, lodging: 1 };
  const OWN_BUILDING = { gas: 1, casino: 1, hospital: 1 };
  const SPEC = { variant: "v", upper: "u", trim: "t", roof: "r", accent: "a", iron: "i", corn: "k", frame: "f", shape: "shape", ridge: "ridge", form: "form" };
  const apart = (a, b) => Math.hypot((a >> 16) - (b >> 16), (a >> 8 & 255) - (b >> 8 & 255), (a & 255) - (b & 255));
  const plainShop = (p, over) => p.lotKind === "shop" && !OWN_BUILDING[p.shopKind] && !p.civic && !p.opts.showroom && !p.opts.garageGround && (p.storeys || 1) <= 3 && (over || !p.opts.dress);
  function fronts(i, lots, dead) {
    const K = LOOK[i], sum = K.of.reduce((a, q) => a + q.n, 0), last = new Map();
    const at = (l) => (l.door.nx ? l.cz : l.cx), sideOf = (l) => l.street + "|" + l.door.nx + "|" + l.door.nz;
    const open = lots.filter((l) => plainShop(l.pick, K.over)).concat(dead.filter((l) => !l.hulk));
    // in the order they stand along the street, not the order they were cut in
    open.sort((a, b) => (sideOf(a) < sideOf(b) ? -1 : sideOf(a) > sideOf(b) ? 1 : at(a) - at(b)));
    for (const l of open) {
      const nx = l.door.nx, across = nx ? l.d : l.w, deep = nx ? l.w : l.d, kind = l.pick ? l.pick.shopKind : null;
      const h = (k) => (C.hash01 ? C.hash01(l.cx + k * 1.31, l.cz - k * 2.17, 0xf3) : 0.5), side = sideOf(l), was = last.get(side) || [], got = {};
      const any = (list, k) => list[Math.min(list.length - 1, Math.floor(h(k) * list.length))];
      // one of a list, but not what the shop next door has, nor the one beyond it when there is a third
      const one = (name, list, k) => { const free = list.filter((v) => !was.some((w, j) => w[name] === v && (j === 0 || list.length > 2))); return (got[name] = any(free.length ? free : list, k)); };
      // the colour the eye reads the front by: clear of next door's whatever that is built of, or as far from it as the list goes
      const shade = (name, list, k) => { if (!was.length) return (got.seen = one(name, list, k)); const far = (c) => apart(c, was[0].seen), free = list.filter((c) => far(c) >= 40 && c !== was[0].wall && !(was[1] && list.length > 2 && c === was[1].seen)); return (got.seen = free.length ? any(free, k) : list.reduce((a, c) => (far(c) > far(a) ? c : a))); };

      let r = h(1) * sum, Q = K.of.find((q) => (r -= q.n) < 0) || K.of[0];
      if (K.of.length > 1 && was.length === 2 && was.every((w) => w.Q === Q)) Q = K.of[(K.of.indexOf(Q) + 1) % K.of.length];
      if (kind === "bank") Q = K.of.find((q) => q.bank) || Q;
      got.Q = Q;
      const tall = Q.st.filter((n) => n > 1);
      const st = !l.pick ? 1 : AS_WRITTEN[kind] ? l.pick.storeys || 1 : one("st", kind === "bar" && tall.length ? tall : Q.st, 2);      // (a bar's blade hangs from its upper storey)
      got.st = st;
      const wall = (Q.u ? one : shade)("wall", Q.c, 3), sign = one("sign", K.sign, 6), fh = st > 2 ? 3.2 : one("fh", [3.2, 3.35, 3.5], 5);
      const D = { style: Q.s, front: true, sign: { bg: sign[0], fg: sign[1], face: sign[2] }, lift: one("lift", [0, 0.35, 0.7, 1], 4), side: K.gap + 0.4 };
      for (const name in SPEC) { const v = Q[SPEC[name]]; if (v != null) D[name] = (name === "upper" ? shade : one)(name, [].concat(v), 10 + name.length + name.charCodeAt(0)); }
      if (Q.m) D.material = Q.m;
      const how = BUILT[Q.m || D.variant] || BUILT[Q.s], wood = one("wood", K.doors.filter((c) => apart(c[0], wall) > 48), 51);
      D.lay = one("lay", l.pick ? how[1] : how[1].filter((v) => v !== "barn"), 52);      // (nobody leaves an empty barn open)
      D.door = { kind: kind === "bar" && Q.s !== "seafront" ? "pair" : kind === "bank" && Q.s !== "seafront" ? "panel" : one("doorKind", how[0], 53), paint: wood[0], trim: wood[1] };
      D.door.metal = { plank: 0x2b2b2d, carved: 0x2b2b2d, steel: 0xc4c8cc }[D.door.kind] || 0xa8843f;
      if (K.wear != null) D.wear = Math.min(D.material === "timber" ? (l.pick ? 1 : 2) : 3, K.wear + (l.pick ? 0 : 1));      // (paint comes off boards long before it comes off brick)
      if (Q.awn === false || !l.pick) D.awn = false;
      if (K.snow && h(41) < K.snow) D.snow = true;

      /* THE DOOR IS TO ONE SIDE in a third of them, a pane or a pier from the corner, never on the same side as next door's. It goes
         into the lot itself: whoever walks to it, stands by it or sets something down before it reads l.door. */
      const wide = Math.max(8, across - 2 * K.gap), most = wide / 2 - 3.1;
      if (kind !== "bank" && D.lay !== "barn" && most > 1 && h(61) < 0.42) {
        const T = +(Math.min(most, wide * (0.2 + 0.08 * h(62))) * (was[0] && was[0].T ? -Math.sign(was[0].T) : h(63) < 0.5 ? -1 : 1)).toFixed(2);
        got.T = T; if (nx) { l.door.z += T; l.laneTarget.z += T; } else { l.door.x += T; l.laneTarget.x += T; }
      }

      // how far back: room for its walk, or for its eaves, and ten metres of shop left; never on the neighbour's line
      const room = (deep - 10) / 2, over = Q.s === "alpine" ? 1.35 : 0.6;
      let walk = Q.w && kind !== "bank" && h(42) < Q.w ? Math.min(any(Q.wd, 43), room - 0.2) : 0; if (walk < 1.45) walk = 0;
      let set = Math.max(over, walk ? walk + 0.2 : kind === "bank" ? 0.75 : Math.min(one("setback", K.set, 7), room));
      if (was[0] && Math.abs(was[0].set - set) < 0.15) set = was[0].set + (walk ? -0.25 : 0.25);
      if (walk) walk = +(set - 0.2).toFixed(2);
      got.set = D.reach = set;
      D.walk = walk ? { d: walk } : false;
      if (walk && Q.wk) { D.walk.kind = any(Q.wk, 44); if (D.walk.kind === "gallery" && st < 2) D.walk.kind = "shed"; }

      const gallery = walk && st > 1 && (Q.s === "alpine" || D.variant === "gallery" || D.walk.kind === "gallery"), balcony = st > 1 && (Q.s === "alpine" ? 1.1 : D.variant === "frame" ? 0.9 : 0);
      const jut = gallery ? walk : balcony || (D.variant === "fins" || D.variant === "screen" ? 0.42 : 0);
      const w = Math.max(8, across - 2 * K.gap), d = Math.max(8, deep - 2 * set);
      l.front = { wall, w: nx ? d : w, d: nx ? w : d, st, fh, reach: set, walk, dress: D,
        roof: D.form === "hip" ? "hip" : Q.s === "alpine" || Q.s === "harbour" || D.form === "gable" ? "gable" : "flat",
        blade: [jut, st > 1 ? fh + 1.75 : 3.2, jut > 1.2 ? 0.1 : 0.85] };
      const opts = Object.assign({}, l.pick ? l.pick.opts : { retail: true, stairs: false, vacant: true }, { dress: D, fh }); if (got.T) opts.doorT = got.T;
      if (l.front.roof !== "flat" || Q.s === "seafront" || Q.s === "pueblo") opts.openRoof = false;
      if (l.pick) { l.pick.opts = opts; l.pick.storeys = st; } else l.front.opts = opts;
      // what of a side wall shows over the house next door (the grammar's painted adverts): [the lower side's roof, the higher's]
      const tops = st * fh + (l.front.roof === "flat" ? 1.5 : 3.4), lo = at(l) - across / 2; got.top = tops; got.end = at(l) + across / 2; got.D = D;
      D.next = [0, 0]; if (was[0] && lo - was[0].end < 6) { D.next[0] = was[0].top; was[0].D.next[1] = tops; }
      last.set(side, [got, was[0]].filter(Boolean));
    }
  }

  const made = {};
  // A first height query needs every town's road clearance. The loading
  // iterator can pause mid-street. A synchronous query for the same town
  // finishes that exact iterator, never exposing a partially planned street.
  const planning = new Map();
  function advance(i) {
    let task = planning.get(i);
    if (!task) planning.set(i, task = layout(i));
    const step = task.next();
    if (step.done) { made[i] = step.value; planning.delete(i); }
    return step.done;
  }
  F.layoutOf = i => {
    if (!(i in made)) while (!advance(i)) {}
    return made[i];
  };
  F.layoutSteps = function* () {
    for (let i=0; i<F.places.length; i++) {
      if (!TOWNS[i] || i in made) continue;
      while (!(i in made) && !advance(i)) yield;
      yield;
    }
  };
  // Static harbour marks belong to the definition. Reading them should not
  // force every street and parcel in a distant town to finish planning.
  F.townDefinition = i => TOWNS[i];
  F.hasLayout = (i) => !!TOWNS[i];
  // how far from its place a town's streets reach, and the level ground past them (the land asks no further)
  const span = {};
  F.townSpan = (i) => (i in span ? span[i] : (span[i] = TOWNS[i] ? Math.max(420, ...(TOWNS[i].pads || []).flatMap((p) => p.map((v) => Math.abs(v) + TOWNS[i].level + 60)), ...TOWNS[i].streets.flatMap((s) => s.pts.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) + TOWNS[i].level + 60)), ...Object.keys(MARKS).filter((k) => TOWNS[i][k]).map((k) => Math.max(Math.abs(TOWNS[i][k].x), Math.abs(TOWNS[i][k].z)) + TOWNS[i].level + 60)) : 420));
  /* The level ground a town has: `level` metres either side of its streets. (The
     old towns flattened a box 360 m on a side, so no hill came near one.) */
  const raw = {}, landmarks = {};
  /* (asked for every corner of the land, 120 thousand times: the streets lie as
     plain numbers, eight pieces and the box round them at a time, and a box no
     nearer than the best so far is passed over) */
  const RUN = 8;
  function strip(pts) {
    const n = pts.length - 1, S = new Float64Array(n * 5), B = new Float64Array(Math.ceil(n / RUN) * 4);
    for (let b = 0; b * 4 < B.length; b++) { B[b * 4] = B[b * 4 + 2] = Infinity; B[b * 4 + 1] = B[b * 4 + 3] = -Infinity; }
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], b = Math.floor(i / RUN) * 4;
      S[i * 5] = p[0]; S[i * 5 + 1] = p[1]; S[i * 5 + 2] = dx; S[i * 5 + 3] = dz; S[i * 5 + 4] = dx * dx + dz * dz || 1;
      for (const e of [p, q]) { B[b] = Math.min(B[b], e[0]); B[b + 1] = Math.max(B[b + 1], e[0]); B[b + 2] = Math.min(B[b + 2], e[1]); B[b + 3] = Math.max(B[b + 3], e[1]); }
    }
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(let b=0;b<B.length;b+=4){
      x0=Math.min(x0,B[b]); x1=Math.max(x1,B[b+1]); z0=Math.min(z0,B[b+2]); z1=Math.max(z1,B[b+3]);
    }
    return { S, B, n, x0, x1, z0, z1 };
  }
  // the square of the way from (x, z) to the strip, or `best` if it is no nearer
  function gap2(l, x, z, best) {
    const u=Math.max(l.x0-x,0,x-l.x1), v=Math.max(l.z0-z,0,z-l.z1);
    if(u*u+v*v>=best)return best;
    const S = l.S, B = l.B;
    for (let b = 0; b < B.length; b += 4) {
      const u = x < B[b] ? B[b] - x : x > B[b + 1] ? x - B[b + 1] : 0, v = z < B[b + 2] ? B[b + 2] - z : z > B[b + 3] ? z - B[b + 3] : 0;
      if (u * u + v * v >= best) continue;
      for (let k = b * 2, e = Math.min(k + RUN, l.n); k < e; k++) {
        const o = k * 5, ax = x - S[o], az = z - S[o + 1], dx = S[o + 2], dz = S[o + 3];
        let t = (ax * dx + az * dz) / S[o + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax - dx * t, pz = az - dz * t, d = px * px + pz * pz; if (d < best) best = d;
      }
    }
    return best;
  }
  // (`most`: one who only asks whether it is less than what he has gets that back if it is not)
  F.townReach = (i, x, z, most) => {
    const T = TOWNS[i], [, cx, cz] = F.places[i], L = raw[i] || (raw[i] = T.streets.map((s) => strip(smooth(s.pts.map((p) => [p[0] + cx, p[1] + cz])))));
    let d = most == null ? Infinity : most + T.level <= 0 ? 0 : (most + T.level) * (most + T.level); for (let k = 0; k < L.length; k++) d = gap2(L[k], x, z, d);
    d = Math.sqrt(d);
    const keys=landmarks[i]||(landmarks[i]=Object.keys(MARKS).filter(k=>T[k]));
    for (const k of keys) d = Math.min(d, Math.hypot(x - cx - T[k].x, z - cz - T[k].z) - (FLAT[k] || 14));
    for (const [a, b, c, e] of T.pads || []) d = Math.min(d, Math.hypot(Math.max(cx + a - x, 0, x - cx - b), Math.max(cz + c - z, 0, z - cz - e)));
    return d - T.level;
  };
  // the pumps nearest the desert highway: where a man goes whose car was taken on it (city/militants.js)
  let gas; Object.defineProperty(F, "desertGas", { configurable: true, get() {
    if (gas !== undefined) return gas; gas = null; let bd = Infinity;
    for (const i in TOWNS) { const L = F.layoutOf(i); for (const l of L.lots) if (l.pick.shopKind === "gas") { const x = l.door.x + l.door.nx * 6, z = l.door.z + l.door.nz * 6, d = Math.hypot(x - 2400, Math.max(-700 - z, 0, z - 1900)); if (d < bd) { bd = d; gas = { x, z, town: +i, name: l.pick.name }; } } }
    return gas;
  } });
  /* The ground a town has made of the ground: slag, dust, trodden snow. A colour
     and how much of it, thinning out to the country (world.js paint). */
  // (a town whose cliffs are not grey: the land's skin multiplies its rock by this)
  F.cliff = null; for (const i in TOWNS) if (TOWNS[i].cliff) { const [, x, z] = F.places[i]; F.cliff = { x, z, reach: TOWNS[i].cliff.reach, tint: TOWNS[i].cliff.tint }; }
  // Follow the streets into the surrounding scrub, including the two
  // capitals whose grids used to sit directly on the same green as pasture.
  for (const i of [0,16]) if (TOWNS[i]) TOWNS[i].earth = {hex:i?0xa39c88:0x857f70,reach:i?92:78,k:.76};
  const EARTHY = Object.keys(TOWNS).filter((i) => TOWNS[i].earth).map(i=>({i,cx:F.places[i][1],cz:F.places[i][2],E:TOWNS[i].earth,R:F.townSpan(i)+TOWNS[i].earth.reach}));
  F.earthAt = (x, z) => {
    for (const {i,cx,cz,E,R} of EARTHY) {
      if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) continue;
      const t = 1 - Math.max(0, F.townReach(i, x, z) + TOWNS[i].level) / E.reach; if (t > 0) return { hex: E.hex, k: E.k * Math.min(1, t * 1.6, (R - Math.max(Math.abs(x - cx), Math.abs(z - cz))) / E.reach) };      // (it ended there in a straight line one saw from a plane)
    }
    return null;
  };
  /* THE SEA AT A TOWN'S DOOR. `bay`: ellipses [x, z, half width, half length] from
     the town's place, one running into the next out to the open coast. Signed
     metres like world.js coast(), which takes the lesser: water, boats, beaches,
     the map and every lot ask that one function. With a 1 behind the four it is a
     dug basin: straight sides, no wobble, the corners rounded off. */
  const BAYS = Object.keys(TOWNS).filter((i) => TOWNS[i].bay);
  F.bayAt = (x, z) => {
    let d = Infinity, dug = Infinity;
    for (const i of BAYS) {
      const [, cx, cz] = F.places[i]; if (Math.abs(x - cx) > 1500 || Math.abs(z - cz) > 1700) continue;
      for (const [a, b, w, h, box] of TOWNS[i].bay) if (box) { const u = Math.abs(x - cx - a) - w + 12, v = Math.abs(z - cz - b) - h + 12; dug = Math.min(dug, Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - 12); } else d = Math.min(d, (Math.hypot((x - cx - a) / w, (z - cz - b) / h) - 1) * Math.min(w, h));
    }
    return Math.min(dug, d === Infinity ? d : d + 3 * Math.sin(z / 31 + x / 47));
  };
  /* Rising ground a town has that the survey did not: `knoll` [x, z, half width, half
     length, height] from the town's place (Crown Hill behind the villas). */
  const KNOLLS = Object.keys(TOWNS).filter((i) => TOWNS[i].knoll);
  F.knollAt = (x, z) => {
    let h = 0;
    for (const i of KNOLLS) { const [, cx, cz] = F.places[i]; for (const [a, b, w, d, y] of TOWNS[i].knoll) { const u = (x - cx - a) / w, v = (z - cz - b) / d, m = 1 - u * u - v * v; if (m > 0) h = Math.max(h, y * m * m * (3 - 2 * m)); } }
    return h;
  };
  /* A SKI RUN CUT INTO THE MOUNTAIN. `ski` {half, run, base, head}: the run's line
     from the top station down (metres from the town), half its groomed width. It
     follows the mountain, smoothed, always falling and never steeper than 31
     degrees; the mountain is left as it is from 46 m to either side. */
  const SKI = (F.skiTowns = Object.keys(TOWNS).filter((i) => TOWNS[i].ski)), runs = {};
  F.skiRun = (i) => {
    if (runs[i]) return runs[i]; const S = TOWNS[i].ski, [, cx, cz] = F.places[i], pts = smooth(S.run.map((p) => [p[0] + cx, p[1] + cz])), cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); const len = cum[cum.length - 1];
    
    let h = pts.map((p) => F.country(p[0], p[1])); for (let q = 0; q < 3; q++) h = h.map((_, k) => { let a = 0, n = 0; for (let j = Math.max(0, k - 7); j <= Math.min(h.length - 1, k + 7); j++) { a += h[j]; n++; } return a / n; });
    const y = h.slice(); y[y.length - 1] = 0; for (let k = y.length - 2; k >= 0; k--) { const d = cum[k + 1] - cum[k]; y[k] = Math.min(y[k + 1] + 0.60 * d, Math.max(y[k + 1] + 0.10 * d, h[k])); }
    return (runs[i] = { pts, len, half: S.half, y, cum });
  };
  F.pisteAt = (x, z) => {
    for (const i of SKI) {
      const [, cx, cz] = F.places[i], S = TOWNS[i].ski; if (x < cx + S.run[0][0] - 90 || x > cx + 40 || z > cz + S.run[0][1] + 90 || z < cz + 90) continue;
      const R = F.skiRun(i); let bd = Infinity, y = 0; for (let k = 0; k + 1 < R.pts.length; k++) { const a = R.pts[k], b = R.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < bd) { bd = d; y = R.y[k] + (R.y[k + 1] - R.y[k]) * t; } }
      const q = Math.max(0, Math.min(1, (R.half + 46 - bd) / 40)); if (q > 0) return { y, k: q * q * (3 - 2 * q), d: bd };
    }
    return null;
  };
  /* How much faster the mountain climbs here than in open country: `valley` at a
     valley town's streets, easing to 1 by 700 m out. */
  const VALLEYS = Object.keys(TOWNS).filter((i) => TOWNS[i].valley);
  F.valleyAt = (x, z) => {
    let k = 1;
    for (const i of VALLEYS) {
      const [, cx, cz] = F.places[i]; if (Math.abs(x - cx) > 1000 || Math.abs(z - cz) > 1000) continue;
      const t = Math.max(0, Math.min(1, (700 - Math.max(0, F.townReach(i, x, z))) / 450)); k = Math.max(k, 1 + (TOWNS[i].valley - 1) * t * t * (3 - 2 * t));
    }
    return k;
  };
})(window.CBZ);
