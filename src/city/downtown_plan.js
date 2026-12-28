/* ============================================================
   city/downtown_plan.js — THE PLAN OF DOWNTOWN.

   Downtown was a table: 6 x 6 blocks of 34 m, an 18 m road between every
   one, one building in the middle of each block, and which building stood
   where came off a shuffled queue. City Hall, the courthouse and the federal
   building shared the grid with a drug house and five gang hideouts; every
   street was the same street; more road than building.

   This file is the plan a city would have drawn instead. It is DATA and
   plain geometry (no THREE, no rng, runs in node): the streets with their
   widths, the blocks between them, every parcel with what stands on it and
   which street it fronts, the yards and car parks behind them.

   THE STREETS (a hierarchy, not one road thirteen times)
     Central Avenue   20 m, two lanes each way, a median, parking lanes.
                      It runs from the beach to the causeway.
     Main Street      16 m, two lanes each way. It runs to the east bridge.
     Court / Exchange / Market Street   12 m, a lane each way and parking.
     Back Lane        7 m, behind the beachfront row.
     the four quays   11 m, a lane each way, parking on the town side.
   The outer kerb of the four quay roads is where the old grid's was, so the
   slab's edge, the causeway mouth (south, on the avenue) and the bridge head
   (east, on Main Street) have not moved.

   THE BLOCKS (16, of four sizes) hold two to six parcels each. A parcel is
   30 m, as it always was (the interiors are fitted to those shells), and
   neighbours stand 2 m apart on one block, their fronts on the street and a
   yard, a car park or a passage behind.

   THE DISTRICTS (the nine names, now nine places)
     Northpoint   the beachfront row: motel, gym, diner, the beach car park
     Eastgate     the entertainment corner: casino, arena, speedway office,
                  and on Exchange Street the Velvet Club
     Midtown      the civic square (City Hall, courthouse, federal building,
                  post office, records) and across the avenue the bank and
                  the towers
     Westend      flats on the west quay and the west end of Main Street
     Harborside   the shopping end of Main Street, toward the bridge
     Crownhill    the hospital, on the avenue
     Southside    the projects: a block of flats, the trap house, two hideouts
     Ironworks    the south gate: transit hub (and its car park) and car
                  dealer either side of the causeway mouth, the loft, the
                  gun shop
     Dockyard     the south-east corner: pawn shop, chop shop, two hideouts

   THE ADDRESSES. Every parcel whose door is on a street has an address on
   it (lot.address: a hundred a block, even one side, odd the other); a door
   on a square is number one on the square. The brass number by the door and
   the property listing read it.

   THE WATER'S EDGE. Between the quay roads and the seawall is the quay walk
   (city/downtown_blocks.js), not parking.

   CBZ.downtownPlan(cx, cz) -> the plan in world metres (see the return at
   the bottom). city/world.js lays the streets and parcels from it,
   city/buildings.js builds what each parcel says, city/cityground.js paints
   the ground between them, city/downtown_blocks.js stands the car parks and
   yards.
============================================================ */
(function (G) {
  "use strict";
  const CBZ = (G.CBZ = G.CBZ || {});

  // ---- the streets: metres from the centre, west to east / north to south
  const XL = [
    { at: -159.5, w: 11, lanes: 1, cls: "quay",   name: "West Quay" },
    { at: -82,    w: 12, lanes: 1, cls: "street", name: "Court Street" },
    { at: 0,      w: 20, lanes: 2, cls: "avenue", name: "Central Avenue", median: 0.7 },
    { at: 82,     w: 12, lanes: 1, cls: "street", name: "Exchange Street" },
    { at: 159.5,  w: 11, lanes: 1, cls: "quay",   name: "East Quay" },
  ];
  const ZL = [
    { at: -159.5, w: 11, lanes: 1, cls: "quay",   name: "Beach Drive" },
    { at: -116.5, w: 7,  lanes: 1, cls: "lane",   name: "Back Lane" },
    { at: 0,      w: 16, lanes: 2, cls: "main",   name: "Main Street" },
    { at: 48,     w: 12, lanes: 1, cls: "street", name: "Market Street" },
    { at: 159.5,  w: 11, lanes: 1, cls: "quay",   name: "South Quay" },
  ];
  const FW = 2;          // footway depth, kerb to the parcels
  const LOT = 30;        // a parcel
  // parcel columns and rows (centres). Two columns to a block, 2 m apart.
  const COL = [-137, -105, -59, -27, 27, 59, 105, 137];
  const ROW = [-137, -96, -60.5, -25, 25, 71, 137];

  // district indices (config.js CITY.districts order)
  const NP = 0, CH = 1, EG = 2, WE = 3, MT = 4, HS = 5, SS = 6, IW = 7, DY = 8;

  /* THE PARCELS. [column, row, use, front, district, options]
     use     a trade (the shop kind), "lux" (the Apex tower), "home:<tier id>"
             (a listed home), "apts" (a block of flats), "office" (an office
             block: glass, desks, people at work), "hideout", "park", "motel"
     front   the street face the door is on: N (-z) S (+z) W (-x) E (+x)
     options st: storeys (the first sweep fitted its interiors to these)
             at: [u, v] where the parcel is not on its column / row
             size: parcel size where it is not 30 m
             drive: true = cars cross the footway here (a forecourt trade)
             safe: true = it keeps a floor safe behind the counter (the
                   optician, the trap house and the transit hub did on the
                   old grid, where a coin on the lot's position decided)
             driveHalf: the crossing's half width where it is wider than a
                   car's (the fire station's two engine doors) */
  const PARCELS = [
    // the beachfront row (Beach Drive), west of the avenue
    [0, 0, "motel",      "N", NP, { drive: true }],
    [1, 0, "gym",        "N", NP],
    [2, 0, "food",       "N", NP],
    // ...and east of it, the entertainment corner
    [4, 0, "casino",     "W", EG, { st: 6 }],
    [6, 0, "arena",      "W", EG, { st: 6 }],
    [7, 0, "raceway",    "E", EG, { st: 2 }],
    // behind the Back Lane: the west quay flats, the civic square, the towers
    [0, 1, "home:studio", "W", WE, { st: 7 }],
    [1, 1, "federal",    "E", MT, { st: 4 }],
    [2, 1, "cityhall",   "S", MT, { st: 4, at: [-43, -96] }],
    [4, 1, "home:spire", "W", MT, { st: 11 }],
    [5, 1, "office",     "E", MT, { st: 8 }],          // the financial district's office block
    [6, 1, "apts",       "W", EG, { st: 4 }],
    [7, 1, "apts",       "E", EG, { st: 4 }],
    [2, 2, "park",       "S", MT, { at: [-43, -44], size: 46 }],
    [4, 2, "lux",        "W", MT],
    [5, 2, "home:sky",   "E", MT, { st: 9 }],
    // the north side of Main Street
    [0, 3, "home:flat",  "S", WE, { st: 6 }],
    [1, 3, "courthouse", "E", MT, { st: 4 }],
    [4, 3, "bank",       "W", MT, { st: 3 }],
    [5, 3, "jewelry",    "S", MT, { st: 5 }],
    [6, 3, "clothing",   "S", HS, { st: 6 }],
    [7, 3, "eyewear",    "S", HS, { st: 6, safe: true }],
    // the south side of Main Street
    [0, 4, "apts",       "N", WE, { st: 4 }],
    [1, 4, "hotel",      "N", WE, { st: 7 }],          // the Halcyon (city/venue_hotel.js)
    [2, 4, "postoffice", "N", MT, { st: 3 }],
    [3, 4, "dmv",        "N", MT, { st: 3 }],
    [4, 4, "realtor",    "N", HS, { st: 3 }],
    [5, 4, "office",     "N", HS, { st: 5 }],          // offices over Main Street
    [6, 4, "shoes",      "N", HS, { st: 4, safe: true }],     // Sole Street, flats over it
    // Market Street: the projects, the hospital, the south gate, the docks
    [0, 5, "hideout",    "N", SS],
    [1, 5, "drugs",      "N", SS, { st: 2, safe: true }],
    [2, 5, "college",    "N", IW, { st: 3 }],          // Market Street College (city/venue_college.js)
    [3, 5, "hospital",   "E", CH, { st: 2 }],
    [4, 5, "home:loft",  "W", IW, { st: 3 }],
    [5, 5, "guns",       "N", IW, { st: 2 }],
    [6, 5, "pawn",       "N", DY, { st: 2 }],
    [7, 5, "hideout",    "N", DY],
    // the South Quay
    [0, 6, "hideout",    "S", SS],
    [1, 6, "apts",       "E", SS, { st: 5 }],
    [3, 6, "transit",    "E", IW, { st: 2, safe: true }],
    [4, 6, "carlot",     "W", IW, { st: 1, drive: true }],
    [5, 6, "hideout",    "S", IW],
    [6, 6, "hideout",    "S", DY],
    [7, 6, "chop",       "S", DY, { st: 1, drive: true }],
    // THE VELVET CLUB (city/club.js), the city's one nightclub: on Exchange
    // Street, the entertainment corner's side street, its rope and its line
    // on the pavement. It stands on what was the front half of the public car
    // park behind the Main Street shops. (Last in the list, so every parcel
    // above it rolls what it always rolled.)
    [6, 2, "bar",        "W", EG, { st: 2 }],
    /* WHAT THE CITY HAD NO PARCEL FOR. The fire station, the library, the
       City Hall Annex, the hardware store, the electronics shop, the barber
       and the chemist were trades with their own rooms and their own desks,
       and no parcel stood one: the house watch, the archives and the filing
       window were in no building a player could walk to. They are on the
       end of the list, so every parcel above keeps what it drew.
       (j 7: the backlands between Market Street's row and the South Quay's,
       where the yards were wider than the yards need) */
    [1, 2, "cityannex",   "E", MT, { st: 3 }],                        // Court Street, between the federal building and the courthouse, across from the park
    [7, 4, "firestation", "N", HS, { st: 2, drive: true, driveHalf: 6.2 }],   // the bridge head: the engines straight out onto Main Street
    [1, 7, "barber",      "E", SS, { st: 2, at: [-102, 104], size: 24 }],   // Court Street, the projects' side (24 m: its shelves need the depth)
    [2, 7, "pharmacy",    "W", CH, { st: 2, at: [-62, 104], size: 24 }],    // Court Street, behind the hospital
    [4, 7, "electronics", "W", IW, { st: 2, at: [27, 104] }],               // Central Avenue, south of Market Street
    [6, 7, "hardware",    "W", DY, { st: 2, at: [105, 104] }],              // Exchange Street, by the docks
    // HARNESS TRAP: the library first stood on [6, 2], the plot the Velvet Club took in the
    // same wave (merge 2026-12-06). Every other street-facing plot in the backlands was
    // a yard or a forecourt already trimmed for the trades above, so the library took
    // the dock yard's plot (a fenced gravel yard with four cars) facing the East Quay.
    // Not yet seen in the game.
    [7, 7, "library",     "E", DY, { st: 2, at: [137, 104] }],              // the East Quay, beside the hardware store
  ];

  /* THE GROUND BETWEEN THE PARCELS. [u0, u1, v0, v1, surface, role, options]
     surface  asphalt | pavers | lawn | gravel | worn (trampled grass)
     role     what it is, for city/downtown_blocks.js:
              carpark (bays + parked cars)  yard (a fenced working yard)
              decks (a multi-storey, gate to the east: city/venue_carpark.js)
              court (the projects' yard)    plaza  green  alley
     options  gate: [u, v, face] where vehicles cross the footway into it
              rows: "x" | "z" which way the car park's aisles run
              cars: how many stand in it, fence: true, name */
  const GROUND = [
    // the civic square: paved from City Hall's steps to Main Street, the park in the middle of it
    [-74, -12, -81, -10, "pavers", "plaza", { name: "Civic Square", trees: true }],
    [-74, -58, -111, -81, "lawn", "green", { name: "City Hall garden", trees: true }],
    [-28, -12, -111, -81, "lawn", "green", { name: "City Hall garden", trees: true }],
    // behind the federal building, the annex and the courthouse: their car park, off the West Quay
    [-152, -122, -80, -41, "asphalt", "carpark", { name: "Court Street car park", gate: [-154, -60.5, "x-"], rows: "x", cars: 7 }],
    // behind the Main Street shops: the public car park, off the East Quay
    // (the Velvet Club stands on its Exchange Street half)
    [122, 152, -80, -41, "asphalt", "decks", { name: "East Quay Parking", gate: [154, -60.5, "x+"] }],
    // the beach car park, at the end of the avenue, off the Back Lane
    [-42, -12, -152, -122, "asphalt", "carpark", { name: "Beach car park", gate: [-27, -120, "z+"], rows: "x", cars: 6 }],
    // between the casino and the arena, off the Back Lane
    [44, 74, -152, -122, "asphalt", "carpark", { name: "Casino car park", gate: [59, -120, "z+"], rows: "x", cars: 7 }],
    // (the bridge head's little square is the fire station's parcel now)
    // the projects' yard, behind the barber's
    [-152, -116, 87, 121, "worn", "court", { name: "Southside yard" }],
    [-148, -120, 96.5, 111.5, "asphalt", "ballcourt", { name: "Southside ball court" }],
    // the hospital's yard: ambulances in off the avenue (the chemist's stands where the staff gate was)
    [-48, -12, 87, 121, "asphalt", "carpark", { name: "Hospital yard", gate: [-10, 104, "x+"], rows: "x", cars: 6, ambulance: true }],
    // the transit hub's car park (leave the car, take the bus), off the South Quay
    [-74, -44, 122, 152, "asphalt", "carpark", { name: "Transit car park", gate: [-59, 154, "z+"], rows: "x", cars: 6 }],
    // the dealer's forecourt: the cars he sells, off Exchange Street
    [44, 74, 87, 121, "asphalt", "carpark", { name: "Premium Autos forecourt", gate: [76, 104, "x+"], rows: "x", cars: 9, sale: true }],
    // the dock yard behind the pawn shop, the hardware store and the chop shop, off the East Quay
  ];

  const SIDE = { N: 0, S: 1, W: 2, E: 3 };
  const NORMAL = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };

  function build(cx, cz) {
    const xLines = XL.map(function (l) { return cx + l.at; });
    const zLines = ZL.map(function (l) { return cz + l.at; });
    const xWidths = XL.map(function (l) { return l.w; }), zWidths = ZL.map(function (l) { return l.w; });
    const NX = XL.length - 1, NZ = ZL.length - 1;
    // the blocks: between the road edges
    const blocks = [];
    for (let bi = 0; bi < NX; bi++) for (let bj = 0; bj < NZ; bj++) {
      blocks.push({
        bi: bi, bj: bj,
        minX: xLines[bi] + xWidths[bi] / 2, maxX: xLines[bi + 1] - xWidths[bi + 1] / 2,
        minZ: zLines[bj] + zWidths[bj] / 2, maxZ: zLines[bj + 1] - zWidths[bj + 1] / 2,
        lots: [], district: -1, kind: null,
      });
    }
    function blockAt(x, z) {
      for (const b of blocks) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return b;
      return null;
    }
    const lots = [];
    for (const p of PARCELS) {
      const o = p[5] || {};
      const u = o.at ? o.at[0] : COL[p[0]], v = o.at ? o.at[1] : ROW[p[1]];
      const size = o.size || LOT;
      const n = NORMAL[p[3]];
      const lot = {
        cx: cx + u, cz: cz + v, w: size, d: size,
        i: p[0], j: p[1],                      // the parcel's column and row: one parcel each
        district: p[4], kind: null, building: null, grid: true,
        face: { nx: n[0], nz: n[1], side: SIDE[p[3]] },
        plan: { use: p[2], storeys: o.st || 0, drive: !!o.drive, safe: o.safe != null ? !!o.safe : null, driveHalf: o.driveHalf || 0 },
      };
      const b = blockAt(lot.cx, lot.cz);
      if (!b) throw new Error("[downtown plan] parcel " + p[0] + "," + p[1] + " is not on a block");
      lot.bi = b.bi; lot.bj = b.bj;
      b.lots.push(lot);
      // which of its edges are on a street (the footway is FW inside the block)
      lot.fronts = [];
      if (Math.abs((lot.cz - size / 2) - (b.minZ + FW)) < 0.6) lot.fronts.push(0);
      if (Math.abs((lot.cz + size / 2) - (b.maxZ - FW)) < 0.6) lot.fronts.push(1);
      if (Math.abs((lot.cx - size / 2) - (b.minX + FW)) < 0.6) lot.fronts.push(2);
      if (Math.abs((lot.cx + size / 2) - (b.maxX - FW)) < 0.6) lot.fronts.push(3);
      /* ITS ADDRESS: the street its door is on, and a number the way a
         surveyor numbers one: a hundred a block along the street, even on
         one side, odd on the other, rising every 6 m. A door that opens on a
         square (City Hall) is number one on that square. */
      const f = lot.face.side;
      if (lot.fronts.indexOf(f) >= 0) {
        const alongX = f < 2;                                 // a N or S face is on a street running along x
        const st = alongX ? ZL[f === 0 ? b.bj : b.bj + 1] : XL[f === 2 ? b.bi : b.bi + 1];
        const blockIdx = alongX ? b.bi : b.bj;
        const off = alongX ? (lot.cx - size / 2) - b.minX : (lot.cz - size / 2) - b.minZ;
        const odd = (f === 0 || f === 2) ? 1 : 0;
        lot.address = { num: (blockIdx + 1) * 100 + 2 * Math.round(off / 6) + odd, street: st.name };
      }
      lots.push(lot);
    }
    for (const b of blocks) {
      // a block is the district most of its parcels are in
      const n = {};
      let best = -1, bn = 0;
      for (const l of b.lots) { n[l.district] = (n[l.district] || 0) + 1; if (n[l.district] > bn) { bn = n[l.district]; best = l.district; } }
      b.district = best;
    }
    const ground = GROUND.map(function (g) {
      const o = g[6] || {};
      const gate = function (q) { return q ? { x: cx + q[0], z: cz + q[1], face: q[2] } : null; };
      return Object.assign({}, o, {
        minX: cx + g[0], maxX: cx + g[1], minZ: cz + g[2], maxZ: cz + g[3], surface: g[4], role: g[5],
        gate: gate(o.gate), gate2: gate(o.gate2),
      });
    });
    for (const g of ground) { const b = blockAt((g.minX + g.maxX) / 2, (g.minZ + g.maxZ) / 2); g.bi = b ? b.bi : -1; g.bj = b ? b.bj : -1; }
    // a door that opens on a square, not a street: number one on the square
    for (const l of lots) {
      if (l.address || l.plan.use === "park") continue;
      const px = l.cx + l.face.nx * (l.w / 2 + 3), pz = l.cz + l.face.nz * (l.d / 2 + 3);
      for (const g of ground) if (g.role === "plaza" && px >= g.minX && px <= g.maxX && pz >= g.minZ && pz <= g.maxZ) { l.address = { num: 1, street: g.name }; break; }
    }

    /* WHICH DISTRICT IS (x, z) IN. The parcel it is on, else the nearest
       parcel's: a street belongs to the district it runs through. Baked to a
       4 m grid once (the pickers and the kerb pass ask thousands of times). */
    const half = 165, CELL = 4, GN = Math.ceil(2 * half / CELL);
    const dgrid = new Uint8Array(GN * GN);
    for (let gz = 0; gz < GN; gz++) for (let gx = 0; gx < GN; gx++) {
      const x = cx - half + (gx + 0.5) * CELL, z = cz - half + (gz + 0.5) * CELL;
      let bd = 1e18, d = 0;
      for (const l of lots) {
        const dx = Math.max(0, Math.abs(x - l.cx) - l.w / 2), dz = Math.max(0, Math.abs(z - l.cz) - l.d / 2);
        const q = dx * dx + dz * dz;
        if (q < bd) { bd = q; d = l.district; }
      }
      dgrid[gz * GN + gx] = d;
    }
    function districtIndexAt(x, z) {
      const gx = Math.max(0, Math.min(GN - 1, Math.floor((x - (cx - half)) / CELL)));
      const gz = Math.max(0, Math.min(GN - 1, Math.floor((z - (cz - half)) / CELL)));
      return dgrid[gz * GN + gx];
    }
    return {
      cx: cx, cz: cz, footway: FW,
      xLines: xLines, zLines: zLines, xWidths: xWidths, zWidths: zWidths,
      xLanes: XL.map(function (l) { return l.lanes; }), zLanes: ZL.map(function (l) { return l.lanes; }),
      xStreets: XL, zStreets: ZL,
      NX: NX, NZ: NZ, blocks: blocks, lots: lots, ground: ground,
      blockAt: blockAt, districtIndexAt: districtIndexAt,
    };
  }

  CBZ.downtownPlan = build;
  if (typeof module !== "undefined" && module.exports) module.exports = { build: build, XL: XL, ZL: ZL, PARCELS: PARCELS, GROUND: GROUND };
})(typeof window !== "undefined" ? window : globalThis);
