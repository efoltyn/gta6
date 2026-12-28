/* ============================================================
   city/citytemplates.js — SIX MINI-CITY RECIPES (pure data).

   WHY THIS EXISTS (owner's why-first law + SimCity question "what does
   this place NEED?"): the archipelago has big EMPTY map bands between the
   dense mainland core and the far biomes. Dropping random box-towns there
   would read as filler. Instead, each recipe below is an ECONOMY with a
   felt reason to exist — a port that has to MOVE CARGO, a finance district
   that has to BANK the money, a strip that takes your money for FUN, a
   factory that MAKES things, a farm-market that sells the HARVEST, an
   alpine resort that HOSTS visitors. Palette + name + zoning make each one
   read DIFFERENT at a glance, and every prefab's shopKind is a REAL trade
   the existing Zillow/shops/jobs pipeline already prices & staffs (so the
   T1/T2 wiring turns each shop into a buyable, walk-in, staffed business).

   THIS FILE IS PURE DATA — no THREE, no geometry, cannot break the build.
   minicities.js (T4) drops the 4 standalone recipes into empty map space;
   biome_farmland.js (T7) + biome_snow.js (T8) drop the 2 biome-tied ones.

   A recipe is a CBZ.buildTown(root, cfg) PRESET (cols/rows/blockW/.../
   pattern/density/palette/prefabs) plus a `skyline` block the placer reads
   to grow the central towers. Every prefab field maps 1:1 to the towngen
   prefab shape: { name, storeys, color, shopKind, lotKind, opts }.

   HEIGHT HIERARCHY: each place keeps its low/mid-rise fabric, but every city has
   a coherent cluster of related towers. The varied landmarkStoreys values keep
   the main 52-storey downtown crown dominant without dropping lone needles into
   otherwise tiny settlements.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // ---- shared shop OPTS (retail = clear see-through storefront glass) -------
  const RET = { retail: true };
  // a strip motel's shell: the flats' stair core + the Desert Modern grammar
  const MOTEL = { stairs: true, dress: { style: "desertmod" } };

  // Each template:
  //   id, name, biome, pattern, density, cols, rows, blockW, blockD, roadW,
  //   palette{ ground, verge, sidewalk, road, line, wood, accent, stone, sign,
  //            signBoard, plaza, lamp },
  //   (verge: the land round the town's streets, outside its kerbed grid —
  //   scrub, lawn, dry grass or snow; never a road colour, or the placer's
  //   pad reads as a car park the size of a district)
  //   skyline{ minStoreys, maxStoreys, landmarkStoreys, towerFrac, megaChance, townMax },
  //   squarePrefab, prefabs{ civic, commercial, residential, default }.
  //
  // skyline.townMax is forwarded to towngen's TOWN_MAX_STOREYS (CH6 cap), so
  // even after the placer's tower pass the *town-grown* shells obey the cap;
  // the placer's hand-placed skyline towers are the only taller silhouettes.
  CBZ.CITY_TEMPLATES = {

    // (1) PORT CITY — needs to MOVE CARGO. Dockside warehouses, a customs bank
    //     to clear the money, fuel for the ships/trucks, a seafood diner for the
    //     crews, a chandlery (pawn/ship-supply) to outfit a boat. Mid-rise; the
    //     skyline is cranes + low warehouses, not towers (towerFrac low).
    capeharbor: {
      id: "capeharbor", name: "Cape Harbor", subtitle: "Port City", biome: "capeharbor",
      pattern: "grid", density: 0.66, cols: 4, rows: 3, blockW: 50, blockD: 44, roadW: 13,
      minFrontage: 14, minLotArea: 200, squarePrefab: "flagpole",
      palette: { ground: 0x7d8794, verge: 0x6e7560, sidewalk: 0x9aa3ad, road: 0x42474d, line: 0xc9bf8e,
        wood: 0x5a6b78, accent: 0x37607a, stone: 0x8a929b, sign: "#dfeaff",
        signBoard: 0x1f2730, plaza: 0x8f99a3, lamp: 0xbfe0ff },
      skyline: { minStoreys: 3, maxStoreys: 8, landmarkStoreys: 30, towerFrac: 0.18, megaChance: false, townMax: 4 },
      prefabs: {
        civic: [
          { name: "HARBOR CUSTOMS", storeys: 3, color: 0x46586a, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
          { name: "PORT AUTHORITY", storeys: 3, color: 0x4a5a6a, shopKind: "security", opts: { retail: true, facade: "office" }, lotKind: "shop" },
        ],
        commercial: [
          { name: "DOCKSIDE HARDWARE", storeys: 1, color: 0x6b5a44, shopKind: "hardware", opts: RET, lotKind: "shop", w: 3 },
          { name: "FUEL DEPOT", storeys: 1, color: 0x8a6b3a, shopKind: "gas", opts: { showroom: true }, lotKind: "shop", w: 2 },
          { name: "THE WHARF DINER", storeys: 1, color: 0xa05a3a, shopKind: "food", opts: RET, lotKind: "shop", w: 3 },
          { name: "CHANDLERY & PAWN", storeys: 2, color: 0x5a6b54, shopKind: "pawn", opts: RET, lotKind: "shop", w: 2 },
          { name: "SAILORS' TAVERN", storeys: 2, color: 0x7a5a3a, shopKind: "bar", opts: RET, lotKind: "shop", w: 2 },
        ],
        residential: [
          { name: "Dock Row Flats", storeys: 2, color: 0x6a7480, lotKind: "home", rent: 80, w: 2 },
          { name: "Harbor Cottage", storeys: 1, color: 0x76808c, lotKind: "home", rent: 70, w: 1 },
        ],
        default: [
          { name: "Quay Flats", storeys: 1, color: 0x6a7480, lotKind: "home", rent: 65 },
        ],
      },
    },

    // (2) FINANCE DISTRICT — needs to BANK the money. Bank towers, a jeweler for
    //     the bonus cheques, a security firm to guard the vaults, an electronics
    //     house, a gym for the suits. HIGH storeys (the tallest mini-city) with a
    //     central mega-ish lot — but still under the mainland core.
    goldspire: {
      id: "goldspire", name: "Goldspire", subtitle: "Finance District", biome: "goldspire",
      pattern: "grid", density: 0.82, cols: 3, rows: 3, blockW: 44, blockD: 40, roadW: 14,
      minFrontage: 13, minLotArea: 170, squarePrefab: "flagpole",
      palette: { ground: 0x6f7480, verge: 0x62703f, sidewalk: 0x9498a2, road: 0x3c3f46, line: 0xd8c98a,
        wood: 0x556070, accent: 0xc9a44a, stone: 0xb8bcc6, sign: "#ffe9a8",
        signBoard: 0x232838, plaza: 0xa6aab4, lamp: 0xffe9a8 },
      skyline: { minStoreys: 8, maxStoreys: 16, landmarkStoreys: 44, towerFrac: 0.6, megaChance: true, townMax: 4 },
      prefabs: {
        civic: [
          { name: "FIRST CAPITAL BANK", storeys: 4, color: 0x3c4658, shopKind: "bank", opts: { retail: true, facade: "office", glassKind: "reflective" }, lotKind: "shop" },
          { name: "GOLDSPIRE TRUST", storeys: 4, color: 0x46506a, shopKind: "bank", opts: { retail: true, facade: "office", glassKind: "reflective" }, lotKind: "shop" },
        ],
        commercial: [
          { name: "BULLION JEWELERS", storeys: 2, color: 0x7a6a3a, shopKind: "jewelry", opts: RET, lotKind: "shop", w: 2 },
          { name: "BAYFRONT SECURITY", storeys: 3, color: 0x4a5260, shopKind: "security", opts: { retail: true, facade: "office" }, lotKind: "shop", w: 2 },
          { name: "TICKER ELECTRONICS", storeys: 2, color: 0x40566a, shopKind: "electronics", opts: RET, lotKind: "shop", w: 2 },
          { name: "EXCHANGE FITNESS", storeys: 2, color: 0x4a5a52, shopKind: "gym", opts: RET, lotKind: "shop", w: 1 },
          { name: "MERIDIAN OPTICS", storeys: 1, color: 0x3a4450, shopKind: "eyewear", opts: RET, lotKind: "shop", w: 1 },
          { name: "WELT & LAST SHOES", storeys: 2, color: 0x6a5140, shopKind: "shoes", opts: RET, lotKind: "shop", w: 1 },
          { name: "THE BOARDROOM BAR", storeys: 2, color: 0x5a4636, shopKind: "bar", opts: RET, lotKind: "shop", w: 1 },
        ],
        residential: [
          { name: "Spire Residences", storeys: 4, color: 0x5a6474, lotKind: "home", rent: 140, w: 2 },
          { name: "Penthouse Lofts", storeys: 3, color: 0x646e7e, lotKind: "home", rent: 120, w: 1 },
        ],
        default: [
          { name: "Exchange Flats", storeys: 2, color: 0x5a6474, lotKind: "home", rent: 110 },
        ],
      },
    },

    // (3) CASINO STRIP — needs to TAKE your money for fun. Casino + nightclub
    //     (both 'bar'-trade so the existing nightlife/careers hook in), a pawn
    //     (cash out fast), a jeweler (for the high rollers), a flophouse to crash.
    //     Mid-high glittering towers, a single bright MAIN STREET spine.
    neonreef: {
      id: "neonreef", name: "Neon Reef", subtitle: "Casino Strip", biome: "neonreef",
      pattern: "mainstreet", density: 0.78, cols: 4, rows: 2, blockW: 52, blockD: 42, roadW: 14,
      minFrontage: 14, minLotArea: 190, squarePrefab: "flagpole",
      palette: { ground: 0x2a2440, verge: 0x4f4a3c, sidewalk: 0x3a3358, road: 0x201a30, line: 0xff5ab0,
        wood: 0x6a3a78, accent: 0xff36c0, stone: 0x4a4068, sign: "#ff8ae0",
        signBoard: 0x140f22, plaza: 0x3a3358, lamp: 0xff66cc },
      skyline: { minStoreys: 5, maxStoreys: 12, landmarkStoreys: 38, towerFrac: 0.5, megaChance: true, townMax: 4 },
      // THE BUILDINGS OF A REAL STRIP are cream stucco, white stone, bronze
      // glass and one dark club, and the NEON is the signs and the lamps, not
      // the walls: every shell here used to be painted a flat mid purple, so
      // the whole town read as one plastic colour from any distance. The two
      // casinos wear the Deco Tower grammar (a strip's casino is a landmark:
      // piers, a stepped portal, setbacks and a lit mast), everything else
      // takes its street's facade family and a real material colour. The
      // rooms people rent on a strip are mid-century motels, so the homes
      // wear Desert Modern (flat roofs, deep eaves, breeze block) rather
      // than whatever house family the 360 m cell happens to roll.
      prefabs: {
        civic: [
          { name: "ROYAL FLUSH CASINO", storeys: 5, color: 0xd8c9a6, shopKind: "casino", opts: { retail: true, facade: "office", dress: { style: "artdeco" } }, lotKind: "shop" },
          { name: "JACKPOT TOWER", storeys: 5, color: 0xd9dcdc, shopKind: "casino", opts: { retail: true, facade: "office", dress: { style: "artdeco" } }, lotKind: "shop" },
        ],
        commercial: [
          { name: "AFTERGLOW NIGHTCLUB", storeys: 2, color: 0x3b3d44, shopKind: "bar", opts: RET, lotKind: "shop", w: 2 },
          { name: "QUICK CASH PAWN", storeys: 1, color: 0xc6b594, shopKind: "pawn", opts: RET, lotKind: "shop", w: 2 },
          { name: "DIAMOND LOUNGE", storeys: 2, color: 0xe2d8c3, shopKind: "jewelry", opts: RET, lotKind: "shop", w: 1 },
          { name: "AFTER DARK SHADES", storeys: 1, color: 0xb7bbbe, shopKind: "eyewear", opts: RET, lotKind: "shop", w: 1 },
          { name: "THE LUCKY BAR", storeys: 1, color: 0x8c5b40, shopKind: "bar", opts: RET, lotKind: "shop", w: 2 },
        ],
        residential: [
          { name: "Neon Flophouse", storeys: 3, color: 0xcbbda3, lotKind: "home", rent: 60, w: 2, opts: MOTEL },
          { name: "Strip Motel", storeys: 2, color: 0xe4dac4, lotKind: "home", rent: 55, w: 1, opts: MOTEL },
        ],
        default: [
          { name: "Strip Rooms", storeys: 1, color: 0xd2c5ab, lotKind: "home", rent: 50, opts: MOTEL },
        ],
      },
    },

    // (4) FACTORY TOWN — needs to MAKE things. Hardware/parts, a chop shop, a car
    //     lot to sell what rolls off the line, a gun works, a workers' bar. LOW
    //     squat storeys, WIDE blocks, organic (unplanned industrial) pattern.
    foundry: {
      id: "foundry", name: "Foundry Flats", subtitle: "Factory Town", biome: "foundry",
      pattern: "organic", density: 0.62, cols: 3, rows: 3, blockW: 58, blockD: 52, roadW: 13,
      minFrontage: 16, minLotArea: 260, squarePrefab: "flagpole",
      palette: { ground: 0x55514a, verge: 0x5a5244, sidewalk: 0x6a655c, road: 0x3a3833, line: 0xd0a850,
        wood: 0x6a5a44, accent: 0xb5662a, stone: 0x736d63, sign: "#f0c060",
        signBoard: 0x201d18, plaza: 0x6a655c, lamp: 0xffb060 },
      skyline: { minStoreys: 2, maxStoreys: 5, landmarkStoreys: 0, towerFrac: 0, megaChance: false, townMax: 4 },
      prefabs: {
        civic: [
          { name: "FOUNDRY HARDWARE", storeys: 1, color: 0x6b5a44, shopKind: "hardware", opts: RET, lotKind: "shop", w: 3 },
          { name: "IRONWORKS SUPPLY", storeys: 2, color: 0x5a5248, shopKind: "hardware", opts: RET, lotKind: "shop", w: 2 },
        ],
        commercial: [
          { name: "CHOP SHOP", storeys: 1, color: 0x4a4842, shopKind: "chop", opts: { showroom: true }, lotKind: "shop", w: 2 },
          { name: "FLATS MOTORS", storeys: 1, color: 0x5a544a, shopKind: "carlot", opts: { showroom: true }, lotKind: "shop", w: 2 },
          { name: "GUN WORKS", storeys: 1, color: 0x504a40, shopKind: "guns", opts: RET, lotKind: "shop", w: 2 },
          { name: "THE FORGE BAR", storeys: 1, color: 0x6a4a32, shopKind: "bar", opts: RET, lotKind: "shop", w: 2 },
        ],
        residential: [
          { name: "Worker Rowhouse", storeys: 2, color: 0x5a544a, lotKind: "home", rent: 55, w: 2 },
          { name: "Foundry Cottage", storeys: 1, color: 0x645c50, lotKind: "home", rent: 48, w: 1 },
        ],
        default: [
          { name: "Mill Flats", storeys: 1, color: 0x5a544a, lotKind: "home", rent: 45 },
        ],
      },
    },

    // (5) FARM-MARKET TOWN — needs to SELL the harvest. A grocer (food), a feed &
    //     seed (hardware), a co-op bank, a country diner, a dry-goods/clothing.
    //     SHORT 1-3 storeys, BIG lots. Biome-tied → placed by biome_farmland (T7).
    harvestmarket: {
      id: "harvestmarket", name: "Harvest Market", subtitle: "Farm County", biome: "farmland",
      pattern: "mainstreet", density: 0.55, cols: 3, rows: 2, blockW: 60, blockD: 46, roadW: 12,
      minFrontage: 16, minLotArea: 260, squarePrefab: "well",
      palette: { ground: 0xb59a66, verge: 0xa89060, sidewalk: 0xc2ad7e, road: 0x6a5a40, line: 0xcdb98a,
        wood: 0x8a6b3a, accent: 0x7a5a30, stone: 0x9a8d72, sign: "#f4e7c2",
        signBoard: 0x2a2418, plaza: 0xc6b079, lamp: 0xf3d68a },
      skyline: { minStoreys: 1, maxStoreys: 3, landmarkStoreys: 0, towerFrac: 0, megaChance: false, townMax: 3 },
      prefabs: {
        civic: [
          { name: "FARMERS CO-OP BANK", storeys: 2, color: 0xb7a279, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
          { name: "GRANGE HALL", storeys: 2, color: 0xa9895c, shopKind: "bar", opts: RET, lotKind: "shop" },
        ],
        commercial: [
          { name: "VALLEY GROCER", storeys: 1, color: 0xae8a55, shopKind: "store", opts: RET, lotKind: "shop", w: 3 },
          { name: "FEED & SEED", storeys: 1, color: 0x9c7b4e, shopKind: "hardware", opts: RET, lotKind: "shop", w: 3 },
          { name: "COUNTRY DINER", storeys: 1, color: 0xc06a3a, shopKind: "food", opts: RET, lotKind: "shop", w: 2 },
          { name: "DRY GOODS & WEAR", storeys: 1, color: 0x8a7a4a, shopKind: "clothing", opts: RET, lotKind: "shop", w: 2 },
        ],
        residential: [
          { name: "Market Cottage", storeys: 1, color: 0xb09464, lotKind: "home", rent: 55, w: 2 },
          { name: "Farmhand Quarters", storeys: 1, color: 0xa3895a, lotKind: "home", rent: 45, w: 1 },
        ],
        default: [
          { name: "Market Rooms", storeys: 1, color: 0xb09464, lotKind: "home", rent: 45 },
        ],
      },
    },

    // (6) ALPINE RESORT — needs to HOST visitors. A lodge (bar), an outfitter
    //     (clothing/gear), a clinic (hospital) for the slope spills, a gear pawn,
    //     a spa (gym). Chalet-scale 2-5 storeys. Biome-tied → placed by biome_snow (T8).
    pinecrest: {
      id: "pinecrest", name: "Pinecrest", subtitle: "Alpine Resort", biome: "snow",
      pattern: "mainstreet", density: 0.6, cols: 3, rows: 2, blockW: 52, blockD: 44, roadW: 12,
      minFrontage: 14, minLotArea: 210, squarePrefab: "flagpole",
      palette: { ground: 0xdde6ef, verge: 0xdde6ef, sidewalk: 0xc7d2dc, road: 0x3b3f45, line: 0xeaf2ff,
        wood: 0x7a5638, accent: 0x5e4129, stone: 0x9aa6b2, sign: "#eaf2ff",
        signBoard: 0x2a2018, plaza: 0xcdd8e2, lamp: 0xfff0d0 },
      skyline: { minStoreys: 2, maxStoreys: 5, landmarkStoreys: 0, towerFrac: 0, megaChance: false, townMax: 4 },
      prefabs: {
        civic: [
          { name: "GRAND LODGE", storeys: 3, color: 0x7a5638, shopKind: "bar", opts: RET, lotKind: "shop" },
          { name: "SUMMIT CLINIC", storeys: 2, color: 0xc7d2dc, shopKind: "hospital", opts: { retail: true, facade: "office" }, lotKind: "shop" },
        ],
        commercial: [
          { name: "PEAK OUTFITTERS", storeys: 1, color: 0x6e5132, shopKind: "clothing", opts: RET, lotKind: "shop", w: 2 },
          { name: "GEAR EXCHANGE PAWN", storeys: 1, color: 0x5e4129, shopKind: "pawn", opts: RET, lotKind: "shop", w: 2 },
          { name: "ALPINE SPA", storeys: 2, color: 0x8aa0b2, shopKind: "gym", opts: RET, lotKind: "shop", w: 1 },
          { name: "THE SKI BAR", storeys: 1, color: 0x6a4a32, shopKind: "bar", opts: RET, lotKind: "shop", w: 1 },
        ],
        residential: [
          { name: "Chalet", storeys: 2, color: 0x8a6b48, lotKind: "home", rent: 95, w: 2, opts: { stairs: true, dress: { style: "chalet" } } },
          { name: "Bunk Lodge", storeys: 2, color: 0x7a6048, lotKind: "home", rent: 70, w: 1 },
        ],
        default: [
          { name: "Resort Rooms", storeys: 1, color: 0x8a6b48, lotKind: "home", rent: 65 },
        ],
      },
    },
  };

  /* (7) FISHING HARBOUR: Lowport, on Veridia's coast (city/countries.js). It
     was drawn from the ski resort's recipe, so a harbour town had a GRAND
     LODGE, an ALPINE SPA and THE SKI BAR on its main street, snow-white verges
     and a timber mountain chapel. What is here is what a fishing town lives
     on: the nets and the engines, the ice, the oilskins, somewhere to eat the
     catch and somewhere to drink after it, a clinic and the harbour
     office (the bank is the settlement's own, city/settlements.js). Main Street runs out of town as Harbour Road, down to the real
     quay (city/lowport_harbour.js). */
  CBZ.CITY_TEMPLATES.lowport = {
    id: "lowport", name: "Lowport", subtitle: "Harbor Town", biome: "fishing",
    pattern: "mainstreet", density: 0.6, cols: 3, rows: 2, blockW: 42, blockD: 38, roadW: 12,
    minFrontage: 14, minLotArea: 200, squarePrefab: "anchor", churchStyle: "harbour",
    palette: { ground: 0x8d9384, verge: 0x6f7a58, sidewalk: 0xa4a39b, road: 0x43474a, line: 0xd9d6c6,
      wood: 0x7f8a8c, accent: 0x2f5a72, stone: 0x8b8f92, sign: "#eef4f2",
      signBoard: 0x1d3a4a, plaza: 0x9a9b94, lamp: 0xffe9bf },
    skyline: { minStoreys: 1, maxStoreys: 3, landmarkStoreys: 0, towerFrac: 0, megaChance: false, townMax: 3 },
    prefabs: {
      civic: [
        { name: "HARBOUR OFFICE", storeys: 2, color: 0xdedbd0, shopKind: "security", opts: { retail: true, facade: "office" }, lotKind: "shop" },
        { name: "SEAMEN'S MISSION CLINIC", storeys: 2, color: 0xe6eaec, shopKind: "hospital", opts: { retail: true }, lotKind: "shop" },
      ],
      commercial: [
        { name: "THE NET LOFT", storeys: 2, color: 0x6f8190, shopKind: "hardware", opts: RET, lotKind: "shop", w: 3 },
        { name: "LOWPORT FISH & CHIPS", storeys: 1, color: 0x3f7a86, shopKind: "food", opts: RET, lotKind: "shop", w: 3 },
        { name: "BOOTS & OILSKINS", storeys: 1, color: 0xc9a13c, shopKind: "clothing", opts: RET, lotKind: "shop", w: 2 },
        { name: "THE DROWNED BELL", storeys: 2, color: 0x7a3b34, shopKind: "bar", opts: RET, lotKind: "shop", w: 2 },
        { name: "SEXTANT & SPYGLASS PAWN", storeys: 1, color: 0x5a6b54, shopKind: "pawn", opts: RET, lotKind: "shop", w: 1 },
      ],
      residential: [
        { name: "Fisherman's Cottage", storeys: 1, color: 0xdcd8ca, lotKind: "home", rent: 78, w: 2 },
        { name: "Skipper's House", storeys: 2, color: 0x9fb2b8, lotKind: "home", rent: 110, w: 1 },
      ],
      default: [
        { name: "Harbour Rooms", storeys: 1, color: 0xc7c9c0, lotKind: "home", rent: 62 },
      ],
    },
  };

  /* (8) A HILL KINGDOM'S CAPITAL: Keshtown (city/countries.js). It was the farm
     county's market town in mud brick, so the king's own street had a FARMERS
     CO-OP BANK, a GRANGE HALL and a COUNTRY DINER. What a royal town lives on:
     the mint, the carpets and the copper the hills send down to be sold, the
     cloth merchants, the tea houses, and a tiled fountain on the square. */
  CBZ.CITY_TEMPLATES.keshtown = {
    id: "keshtown", name: "Keshtown", subtitle: "Royal Capital", biome: "hillkingdom",
    pattern: "mainstreet", density: 0.6, cols: 3, rows: 3, blockW: 42, blockD: 38, roadW: 13,
    minFrontage: 14, minLotArea: 200, squarePrefab: "fountain",
    palette: { ground: 0xa98f66, verge: 0x8d8a55, sidewalk: 0xc4ab80, road: 0x5d5344, line: 0xd8c79a,
      wood: 0x9a7448, accent: 0x1f6f7b, stone: 0xc2a97c, sign: "#ffe2a0",
      signBoard: 0x15383f, plaza: 0xd0b88c, lamp: 0xffd58a },
    skyline: { minStoreys: 1, maxStoreys: 4, landmarkStoreys: 0, towerFrac: 0.05, megaChance: false, townMax: 4 },
    prefabs: {
      civic: [
        { name: "THE ROYAL MINT", storeys: 2, color: 0xd2b27a, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
        { name: "KING'S HOSPITAL", storeys: 2, color: 0xe6eaec, shopKind: "hospital", opts: { retail: true }, lotKind: "shop" },
      ],
      commercial: [
        { name: "THE CARPET HOUSE", storeys: 2, color: 0xa8483a, shopKind: "clothing", opts: RET, lotKind: "shop", w: 3 },
        { name: "COPPERSMITHS' COURT", storeys: 1, color: 0xb06a3c, shopKind: "hardware", opts: RET, lotKind: "shop", w: 2 },
        { name: "CARDAMOM KITCHEN", storeys: 1, color: 0xc98f3e, shopKind: "food", opts: RET, lotKind: "shop", w: 3 },
        { name: "PALACE GATE TEA HOUSE", storeys: 1, color: 0x2f7d80, shopKind: "food", opts: RET, lotKind: "shop", w: 2 },
        { name: "SILVER ANKLET PAWN", storeys: 1, color: 0x8b7a92, shopKind: "pawn", opts: RET, lotKind: "shop", w: 1 },
      ],
      residential: [
        { name: "Courtyard House", storeys: 2, color: 0xc7a877, lotKind: "home", rent: 60, w: 2 },
        { name: "Hill Terrace", storeys: 1, color: 0xb79566, lotKind: "home", rent: 48, w: 1 },
      ],
      default: [
        { name: "Rooms Behind the Bazaar", storeys: 1, color: 0xbb9c6c, lotKind: "home", rent: 44 },
      ],
    },
  };

  /* (9) A HIGHLAND CAPITAL: Mbeya City (city/countries.js), the same farm
     town's recipe until now. The federation's coffee is weighed and sold here,
     its printed cloth is cut here, and its flag flies on the square. Fronts in
     strong paint under tin roofs, a red brick church. */
  CBZ.CITY_TEMPLATES.mbeyacity = {
    id: "mbeyacity", name: "Mbeya City", subtitle: "Federal Capital", biome: "highland",
    pattern: "mainstreet", density: 0.55, cols: 3, rows: 3, blockW: 40, blockD: 36, roadW: 12,
    minFrontage: 14, minLotArea: 200, squarePrefab: "flagpole", churchStyle: "brick",
    palette: { ground: 0x9c6b48, verge: 0x6f8a4a, sidewalk: 0xb79b7c, road: 0x4d443c, line: 0xe2d3a8,
      wood: 0x8a5f3c, accent: 0x1d7a5a, stone: 0xa58a6c, sign: "#fff2c4",
      signBoard: 0x17402f, plaza: 0xb98f68, lamp: 0xffe0a0 },
    skyline: { minStoreys: 1, maxStoreys: 3, landmarkStoreys: 0, towerFrac: 0.05, megaChance: false, townMax: 3 },
    prefabs: {
      civic: [
        { name: "FEDERATION BANK", storeys: 2, color: 0xe0d2ac, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
        { name: "MBEYA GENERAL HOSPITAL", storeys: 2, color: 0xe6eaec, shopKind: "hospital", opts: { retail: true }, lotKind: "shop" },
      ],
      commercial: [
        { name: "HIGHLAND COFFEE EXCHANGE", storeys: 2, color: 0x6e4630, shopKind: "food", opts: RET, lotKind: "shop", w: 3 },
        { name: "KANGA & KITENGE CLOTH", storeys: 1, color: 0xd9694a, shopKind: "clothing", opts: RET, lotKind: "shop", w: 3 },
        { name: "MAMA ROZI'S KITCHEN", storeys: 1, color: 0xe2b33c, shopKind: "food", opts: RET, lotKind: "shop", w: 2 },
        { name: "ESCARPMENT HARDWARE", storeys: 1, color: 0x3f9c97, shopKind: "hardware", opts: RET, lotKind: "shop", w: 2 },
        { name: "THE BAOBAB BAR", storeys: 1, color: 0x7f9a4a, shopKind: "bar", opts: RET, lotKind: "shop", w: 1 },
      ],
      residential: [
        { name: "Tin Roof Bungalow", storeys: 1, color: 0xd8c39a, lotKind: "home", rent: 46, w: 2 },
        { name: "Compound House", storeys: 1, color: 0xb98a62, lotKind: "home", rent: 38, w: 1 },
      ],
      default: [
        { name: "Rooms to Let", storeys: 1, color: 0xc29a70, lotKind: "home", rent: 34 },
      ],
    },
  };

  /* WHAT A FISHING HARBOUR'S TRADES ARE CALLED: a small harbour that lives on
     its boats, not a port that moves cargo. (And the two capitals', below it.) It joins city/settlements.js's
     kinds from here because that file's version is part of what the shipped
     ground bakes are known by (core/bakecache.js): touching it would make every
     phone build its terrain again for the sake of a few shop names. */
  if (CBZ.SETTLEMENT_FLAVORS && CBZ.SETTLEMENT_FLAVOR_ALIAS) {
    CBZ.SETTLEMENT_FLAVORS.fishing = {
      palette: { wood: 0x7f8a8c, accent: 0x2f5a72, sign: "#eef4f2" }, tint: 0x6fb7c9,
      towns: ["Lowport", "Herring Haven", "Skerry", "Cobble Quay", "Whelk Bay", "Sandwater", "Lobster Point"],
      biz: {
        food: ["The Galley", "Mackerel Sky Cafe", "The Smokehouse", "Kipper & Crab"],
        store: ["Lowport Ship's Stores", "Tar & Twine", "Ice, Bait & Salt", "Marine Engines"],
        bar: ["The Ebb Tide", "The Three Trawlers", "The Lamp Room"],
        gas: ["Quayside Diesel", "Slipway Fuel", "Harbour Road Garage"],
        clinic: ["Harbour Surgery", "Quayside Clinic"],
        gunsmith: ["Flares, Rods & Guns", "Marsh & Mudflat Guns", "The Wildfowler"],
        pawn: ["The Slop Chest", "Compass Rose Pawn", "Wrecker's Loans"],
        clothing: ["Ganseys & Wool", "Sou'wester & Son", "The Sailmaker's Daughter"],
        bank: ["Seamen's Savings Bank", "Lowport Mutual", "The Catch Exchange"],
        casino: ["The Lucky Net", "The Silver Darling", "High Tide Cards"],
      },
    };
    CBZ.SETTLEMENT_FLAVORS.hillkingdom = {
      palette: { wood: 0x9a7448, accent: 0x1f6f7b, sign: "#ffe2a0" }, tint: 0xe0b15a,
      towns: ["Keshtown", "Amber Gate", "Suri", "Nine Wells", "Tarkhan", "Old Fort", "Pomegranate Hill"],
      biz: {
        food: ["The Samovar", "Saffron & Salt", "Lamplight Tea Rooms", "The Clay Oven"],
        store: ["Brass & Iron Bazaar", "The Lantern Maker's", "Bazaar Gate Provisions", "Rope, Lamp & Kettle"],
        bar: ["The Caravan Rest", "The Peacock Garden", "The Tamarind"],
        gas: ["Hill Road Fuel", "King's Road Pumps", "The Last Pump"],
        clinic: ["Bazaar Gate Clinic", "The Rose Dispensary"],
        gunsmith: ["The Royal Armourer", "Hunters of the Hills", "Fort Road Gunsmiths"],
        pawn: ["Dinar & Daughters", "The Money Lender's Door", "Old Coins & Heirlooms"],
        clothing: ["The Shawl Weavers", "Indigo & Madder", "Silk Road Tailors"],
        bank: ["Kesh Dinar Exchange", "The Treasury House", "Hill Merchants' Bank"],
        casino: ["The Peacock Rooms", "The Ivory Dice", "The Moon Pavilion"],
      },
    };
    CBZ.SETTLEMENT_FLAVORS.highland = {
      palette: { wood: 0x8a5f3c, accent: 0x1d7a5a, sign: "#fff2c4" }, tint: 0x9ccf6a,
      towns: ["Mbeya City", "Tukuyu", "Rungwe", "Ngozi", "Isanga", "Kiwira", "Loleza"],
      biz: {
        food: ["The Tea Estate Canteen", "Charcoal & Maize", "Plantain Corner", "The Lake Fish Grill"],
        store: ["Upcountry Supplies", "Ngozi Traders", "Bicycles, Rope & Tin", "The Paraffin Store"],
        bar: ["The Crater Lake", "Three Drums", "The Verandah"],
        gas: ["Great North Road Fuel", "Highland Petrol", "Escarpment Garage"],
        clinic: ["Market Street Clinic", "Highland Dispensary"],
        gunsmith: ["Game Ranger Outfitters", "Escarpment Guns", "The Warden's Store"],
        pawn: ["Shilling & Sons", "The Second Hand Market", "Radio & Watch Pawn"],
        clothing: ["Loliondo Tailors", "The Sewing Machine", "Sunday Best"],
        bank: ["Growers' Savings Bank", "Highland Shilling Exchange", "Coffee Growers' Union"],
        casino: ["The Leopard Room", "The Lucky Shilling", "The Rift Valley Rooms"],
      },
    };
    CBZ.SETTLEMENT_FLAVOR_ALIAS.fishing = CBZ.SETTLEMENT_FLAVOR_ALIAS.lowport = "fishing";
    CBZ.SETTLEMENT_FLAVOR_ALIAS.hillkingdom = CBZ.SETTLEMENT_FLAVOR_ALIAS.keshtown = "hillkingdom";
    CBZ.SETTLEMENT_FLAVOR_ALIAS.highland = CBZ.SETTLEMENT_FLAVOR_ALIAS.mbeyacity = "highland";
  }

  // tiny convenience: a CLONE of a template (so a placer can override cx/cz/
  // rng/region without mutating the shared recipe). Shallow-clones the prefab
  // arrays one level deep (the per-prefab objects are read-only to towngen).
  CBZ.cityTemplate = function (id, over) {
    const t = CBZ.CITY_TEMPLATES[id];
    if (!t) return null;
    const out = Object.assign({}, t, over || {});
    out.palette = Object.assign({}, t.palette, (over && over.palette) || {});
    out.skyline = Object.assign({}, t.skyline, (over && over.skyline) || {});
    return out;
  };
})();
