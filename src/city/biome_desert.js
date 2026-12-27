/* ============================================================
   city/biome_desert.js — THE DESERT (an open archipelago biome).

   WHY THIS PLACE EXISTS (owner's why-first law):
   A city of glass towers needs an EDGE — somewhere the grid runs out
   and the land takes over. The desert is that edge: a vast, empty
   tan basin you cross to GET somewhere (the lone gas station you
   limp to when your car's dry, the motel you hole up in, the mesas
   that hide a body), not a decorated lobby. Every prop here earns
   its place by being a reason to drive out: FUEL + FOOD (gas/diner),
   SHELTER (motel), a relic worth poking at (mining outpost), and the
   HIGHWAY that strings them together back to the speedway island.

   ARCHIPELAGO CONTRACT (worldmap.js):
     CBZ.addLandmass(builder, order)  — builder gets the live `city`.
     CBZ.registerCityRegion(city, reg) — declare the walkable land.
   Footprint: THE WORLD PLAN'S (world/worldplan.js, CBZ.worldFoot("desert")):
   where the basin's ground stands and how big it is. The authored rect was
   centre (1120,150), half-extents (440,470). Do not re-type a half-extent
   from this file; ask. The basin's SHAPE inside that ground is the plan's
   `desert` lobes (basinAt below).
   Causeway: a ~14-wide desert highway deck from the desert's west
   edge (~x670, z-300) to the speedway island's east edge (~x670,
   z-330, the circle center 470,-330 r200). Registered as its own
   thin walkable rect so you can drive/walk the land-bridge.

   The terrain, roads, real buildings and authored saguaro field stay. The
   former filler layer — rocks, scrub, tumbleweeds, poles and bones — is
   opt-in; barren terrain between cacti is not a surface to fill with props.

   Local seeded RNG → the same desert every run.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.DESERT_TERRAIN_V2 == null) CFG.DESERT_TERRAIN_V2 = true;
  // ---- DESERT_ROCK_SCATTER (owner: "the desert region little gray rocks are
  // removed entirely") — DEFAULT FALSE, which is the removal. Two scatters
  // answer to it: the 140-candidate icosahedron boulder field (5) and the 22
  // fractured clusters ringing Dry Gulch (5b). Both were grey (ROCK_GREY
  // 0x8c7d68) basin clutter that read as gravel dropped on sand. THE RED-ROCK
  // MESAS ARE NOT ROCKS IN THIS SENSE and stay: they are the basin's only
  // orientation cues and its only collidered landmarks.
  if (CFG.DESERT_ROCK_SCATTER == null) CFG.DESERT_ROCK_SCATTER = false;
  // Saguaros are landscape identity, not generic prop scatter. Keep the
  // existing authored field by default while the unrelated filler stays off.
  if (CFG.DESERT_CACTI == null) CFG.DESERT_CACTI = true;
  if (CFG.DESERT_PROP_SCATTER == null) CFG.DESERT_PROP_SCATTER = false;
  // ---- DESERT_DUNES_V3 (owner: "the desert region hills are varied in size
  // more, some massive like the dunes im saying") — see desertDuneHeightAt.
  if (CFG.DESERT_DUNES_V3 == null) CFG.DESERT_DUNES_V3 = true;

  // ---- footprint (MASSIVE basin) -------------------------------------------
  // North edge is the causeway tuck to the speedway island and the west edge
  // is open country east of it; the desert sprawls EAST and DEEP to the south.
  // A genuinely vast empty tan basin you drive across, not a lobby.
  //
  // THE RECT IS NOT TYPED HERE. The world plan (world/worldplan.js) states
  // where the basin stands and how big its ground is (CBZ.worldFoot). The
  // authored literals are only the fallback for a build without the plan.
  const _WOFF = (CBZ.worldOff && CBZ.worldOff("desert")) || { dx: 0, dz: 0 };   // the plan's offset from the authored anchor
  const _FOOT = (CBZ.worldFoot && CBZ.worldFoot("desert")) ||
    { cx: 1120 + _WOFF.dx, cz: 150 + _WOFF.dz, hx: 440, hz: 470 };
  const CX = _FOOT.cx, CZ = _FOOT.cz, HX = _FOOT.hx, HZ = _FOOT.hz;
  const FSC = (CBZ.worldFootScale && CBZ.worldFootScale("desert")) || 1;        // linear footprint scale
  const MINX = CX - HX, MAXX = CX + HX;   // authored 680 .. 1560
  const MINZ = CZ - HZ, MAXZ = CZ + HZ;   // authored -320 .. 620

  // ---- THE ROADS IN ARE THE WORLD PLAN'S -----------------------------------
  // This file used to lay its own causeway to the speedway and an "approach
  // leg" down its west shore, each re-derived a different way every time the
  // layout moved (the deck spent two stages ending 280 m short of its own
  // biome). The plan (src/world/worldplan.js `routes`) now runs the Saltlands
  // Highway round the head of the gulf, down the basin's gulf shore and along
  // this file's spine into Dry Gulch, and the Overseas Highway south out of
  // it; city/highwaynet.js builds them. What this file owes them is flat
  // ground: see corridorGate below.
  const CW = 14;                          // the corridor gate's design road width
  const PLAN = CBZ.worldPlan || null;

  // NATURAL SCATTER RIDES THE AREA. The saguaro field, the brush and the
  // tumbleweeds are fixed candidate counts (90 / 110 / 24) written for a
  // 1.6x basin; held at that DENSITY on this one (everything is instanced,
  // so 900 saguaros cost the same draw call as 90).
  const SCAT = Math.max(1, Math.round((FSC / 1.60) * (FSC / 1.60)));

  // ---- palette (warm tan basin; one shared material per color) -------------
  const SAND      = 0xcdb486;             // sun-worn ochre, not yellow plastic
  const SAND_DK   = 0xb49a70;             // dune-shadow / riverbed
  const SAND_PALE = 0xdcc99f;             // sun-bleached dune crest
  const ROCK_GREY = 0x8c7d68;             // boulders
  const CACTUS    = 0x4f7a43;             // saguaro green
  const SCRUB     = 0x8a8a4a;             // dry desert brush
  const TUMBLE    = 0x9c8a55;             // tumbleweed
  const LINE_PALE = 0xc9bf8e;             // sun-faded center line
  const BONE      = 0xe9e2cf;             // bleached bone

  // ---- THE TOWN ("Dry Gulch") sub-rect ------------------------------------
  // An Old-West main-street town strung ALONG the desert highway (HWY_Z =
  // CZ-40), east-central so it clears the mesas (west/north) and the played-
  // out mine (far west). The scatter loops below SKIP anything inside this
  // rect so cacti/boulders/bones don't spawn in the streets. If CBZ.buildTown
  // is absent the rect is harmless (scatter just fills it like before) — the
  // town only appears when the foundation generator exists.
  const TOWN_CX = CX + 30, TOWN_CZ = CZ - 40;       // on the highway spine
  const TOWN_HX = 130, TOWN_HZ = 70;                // half-extents
  const TOWN = { minX: TOWN_CX - TOWN_HX, maxX: TOWN_CX + TOWN_HX, minZ: TOWN_CZ - TOWN_HZ, maxZ: TOWN_CZ + TOWN_HZ };
  // THE EDGE OF TOWN: past its last street the town runs on for up to 37 m
  // (houses facing in, lanes, the mission, the school: city/townplan.js), so
  // the graded bench, the scatter's keep-out and the layout reservation all
  // reach that far. They stopped at the street grid, which is why the town
  // was a slab with dunes against its kerb.
  const TOWN_EDGE = 40;
  const HWY_Z = CZ - 40;
  // PUBLISHED, because somebody else has to hit it. biome_farmland.js's Coyle
  // causeway drops south out of the farm county and is supposed to T onto this
  // spine; it used to reach it by the coincidence that "our north shore + 600"
  // landed near it, which stopped being true the moment this basin's HZ grew
  // (the spine sits HZ-40 south of the shore, not 600). One published number,
  // one junction, and the deck follows any future scale.
  CBZ.DESERT_HWY_Z = HWY_Z;
  // THE SPINE IS A REAL ROAD: one 3.6 m lane each way from the shared highway
  // kit, with drivable records. WEST of Dry Gulch it is the plan's Saltlands
  // Highway (city/highwaynet.js lays it, right up to the town's first
  // street); the town owns its main street; EAST of the town this file lays
  // the run out to the basin's far rim, where the road gives out.
  const SPINE_HALF = 5.5, SPINE_W = 11;
  CBZ.DESERT_SPINE = { z: HWY_Z, west: TOWN_CX - TOWN_HX + 10, east: MAXX - 4, half: SPINE_HALF };
  // The town generator's three 64m blocks + road shoulders occupy this exact
  // stretch. The regional highway stops at its two edges, then Dry Gulch owns
  // the main street itself—no duplicate asphalt/decal planes fighting at y=0.
  const TOWN_SPINE_MIN = TOWN.minX + 10, TOWN_SPINE_MAX = TOWN.maxX - 10;
  // Roadside services belong beside the settlement, not under its lots.
  // Keeping them outside the generated town turns the approach into a clear
  // sequence (gas stop -> town -> motel) rather than a collision of assets.
  const GAS_X = TOWN.minX - 72, GAS_Z = HWY_Z + 22;
  const MOTEL_X = TOWN.maxX + 48, MOTEL_Z = HWY_Z + 26;
  // These are data, not late geometry. Keeping the landmark footprints here
  // lets the placement layer protect their future sites BEFORE cactus/rock
  // scatter runs, instead of hoping the random passes miss them.
  // The offsets ride the footprint scale (their SIZES do not): a mesa is a
  // landmark, so when the basin doubles they have to spread with it or seven
  // buttes cluster in the middle of an empty rectangle. Heights are authored
  // and stay authored — a bigger basin is not a reason for taller rock.
  // (A MESA IS A TABLE OF ROCK, NOT A MOUND: they were 55-100 m across in a
  //  4.4 km basin, from the air seven brown pimples. They are three times
  //  that now, the size a butte is, and desertMesaHeightAt gives them a
  //  caprock and a cliff.)
  // (rw, rd: the footprint the layout reserves, which is the old one. It
  //  gates the cactus scatter, and the cactus scatter draws from the stream
  //  Dry Gulch is built from: a bigger reservation re-deals the town.)
  const MESAS = [
    { x: CX - 220 * FSC, z: CZ - 150 * FSC, w: 225, d: 175, h: 24, rw: 70, rd: 55 },
    { x: CX + 180 * FSC, z: CZ + 120 * FSC, w: 300, d: 225, h: 30, rw: 95, rd: 70 },
    { x: CX + 120 * FSC, z: CZ - 200 * FSC, w: 175, d: 190, h: 20, rw: 55, rd: 60 },
    { x: CX - 140 * FSC, z: CZ + 180 * FSC, w: 190, d: 155, h: 22, rw: 60, rd: 48 },
    { x: CX - 260 * FSC, z: CZ + 340 * FSC, w: 270, d: 210, h: 38, rw: 84, rd: 66 },
    { x: CX + 250 * FSC, z: CZ + 300 * FSC, w: 200, d: 235, h: 28, rw: 62, rd: 74 },
    { x: CX + 40 * FSC, z: CZ + 400 * FSC, w: 320, d: 255, h: 44, rw: 100, rd: 80 },
  ];
  /* THE HOLLOWS OFF THE ROAD (city/militantcamp.js stands the camps in them).
     Three places a few hundred metres from a road with real dunes between: from
     none of nine points along the nearest road can a tent top be seen, no bank
     round them is steeper than 30 degrees, and a pickup can get in without a
     slope over 12 (measured over the finished ground).
     Offsets ride the footprint scale, like the buttes. `road`: the nearest point
     of the road, where the tyre tracks leave it. The ground inside `flat` is
     level and climbs back into the dunes over `rise`. */
  const CAMPS = [
    { id: "west", x: CX - 329.2 * FSC, z: CZ - 240.7 * FSC, road: { x: CX - 368.4 * FSC, z: CZ - 206.1 * FSC } },
    { id: "south", x: CX + 156.9 * FSC, z: CZ + 257.3 * FSC, road: { x: CX + 95.8 * FSC, z: CZ + 233.8 * FSC } },
    { id: "east", x: CX + 206.5 * FSC, z: CZ - 62.8 * FSC, road: { x: CX + 206.5 * FSC, z: HWY_Z } },
  ];
  CAMPS.forEach(function (c) { c.flat = 34; c.rise = 60; });
  CAMPS.ground = desertHeightAt;           // (known before the desert is built)
  CBZ.desertCamps = CAMPS;
  const inHollow = function (x, z) {
    for (let i = 0; i < CAMPS.length; i++) if (Math.hypot(x - CAMPS[i].x, z - CAMPS[i].z) < CAMPS[i].flat + 4) return true;
    return false;
  };
  const HAS_TOWN = typeof CBZ.buildTown === "function";
  function inTown(x, z) {
    return HAS_TOWN && x > TOWN.minX - 6 - TOWN_EDGE && x < TOWN.maxX + 6 + TOWN_EDGE && z > TOWN.minZ - 6 - TOWN_EDGE && z < TOWN.maxZ + 6 + TOWN_EDGE;
  }
  function townLcg(seed) {
    let s = seed >>> 0 || 1;
    return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }
  function townConfig() {
    const seedX = TOWN_CX - _WOFF.dx, seedZ = TOWN_CZ - _WOFF.dz;
    const trng = townLcg((Math.abs(seedX) * 73856093) ^ (Math.abs(seedZ) * 19349663) ^ (CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170));
    return {
      cx: TOWN_CX, cz: TOWN_CZ, cols: 3, rows: 2,
      blockW: 64, blockD: 50, roadW: 12,
      pattern: "mainstreet",
      density: 0.5,                       // LOW density — big frontier gaps
      name: "Dry Gulch", district: "desert",
      rng: trng,
      region: TOWN,
      minFrontage: 16, minLotArea: 240,
      squarePrefab: "well",
      // the highway runs in at one end of Main Street and out at the other
      gates: [{ x: TOWN_SPINE_MIN, z: HWY_Z, horiz: true, half: SPINE_HALF }, { x: TOWN_SPINE_MAX, z: HWY_Z, horiz: true, half: SPINE_HALF }],
      // the motel's and the gas stop's own ground, just up the road each way
      keepClear: [{ minX: MOTEL_X - 42, maxX: MOTEL_X + 42, minZ: MOTEL_Z - 32, maxZ: MOTEL_Z + 30 }, { minX: GAS_X - 36, maxX: GAS_X + 56, minZ: GAS_Z - 34, maxZ: GAS_Z + 34 }],
      // sun-bleached wood / dust palette
      palette: { ground: 0xcdb98a, sidewalk: 0xc2ad7e, wood: 0xa07c4c, accent: 0x6e5436, stone: 0x9a8d72, road: 0x4a4742, line: LINE_PALE, sign: "#f4e7c2", plaza: 0xd2bd8c, lamp: 0xf3d68a },
      // per-zone weighted prefabs — Old-West retail shells. civic ring gets
      // the Sheriff + Bank (the law + the money), commercial ring the Saloon
      // + General Store + boarding house, edges thin out to plain shacks.
      prefabs: {
        civic: [
          { name: "SHERIFF", storeys: 1, color: 0x8a6b44, w: 6, opts: { retail: true }, lotKind: "shop" },
          { name: "BANK", storeys: 2, color: 0xb7a279, opts: { retail: true }, lotKind: "shop" },
        ],
        commercial: [
          { name: "SALOON", storeys: 2, color: 0x9c6b3e, opts: { retail: true }, lotKind: "shop", w: 3 },
          { name: "GENERAL STORE", storeys: 1, color: 0xae8a55, opts: { retail: true }, lotKind: "shop", w: 3 },
          { name: "BOARDING HOUSE", storeys: 2, color: 0xb59a6a, opts: { retail: true }, lotKind: "shop", w: 2 },
          { name: "ASSAY OFFICE", storeys: 1, color: 0x977148, opts: { retail: true }, lotKind: "shop", w: 1 },
        ],
        residential: [
          { name: "HOMESTEAD", storeys: 1, color: 0xa9895c, opts: { retail: true }, lotKind: "home", w: 2 },
          { name: "SHACK", storeys: 1, color: 0x8f7146, opts: { retail: true }, lotKind: "home", w: 1 },
        ],
        default: [
          { name: "SHACK", storeys: 1, color: 0x8f7146, opts: { retail: true }, lotKind: "home" },
        ],
      },
    };
  }
  // Dry Gulch's far copy (city/metro.js BUILT) is its builder's: a world that
  // does not run buildDesert has no Dry Gulch on its horizon
  (CBZ.farPlans = CBZ.farPlans || []).push({ builder: buildDesert, plan: function () {
    return CBZ.planTown ? CBZ.planTown(townConfig()) : [];
  } });

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth01(v) { v = clamp01(v); return v * v * (3 - 2 * v); }
  function terrainNoise(x, z) {
    const N = window.noise;
    if (N && N.rangeVnoise) return N.rangeVnoise(x, z);
    const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function flatRectFactor(x, z, cx, cz, hx, hz, feather) {
    const dx = Math.abs(x - cx) - hx, dz = Math.abs(z - cz) - hz;
    const outside = Math.hypot(Math.max(0, dx), Math.max(0, dz));
    if (Math.max(dx, dz) <= 0) return 0;
    return smooth01(outside / Math.max(1, feather));
  }

  // Weathered buttes. A BUTTE HAS A PROFILE: a flat caprock, a sheer band
  // where the cap breaks off, a ledge, the broken slope under it and a talus
  // apron into the sand; and an outline bitten into bays and spurs.
  //
  // THE PROFILE IS READ IN THE BUTTE'S OWN CONTOUR COORDINATE `d`: 0 in the
  // middle, the cap's edge at c0, the foot of the sheer band at 0.86, the
  // foot of the broken slope at 1, and MESA_RIM where the apron runs out into
  // the sand. Each butte is drawn as its own mesh whose rings lie on lines of
  // equal d (buildButte, inside the builder): it used to be baked into the
  // erg's 7 m grid, and a curved cliff on a square grid can only be drawn as
  // steps (the rows of saw teeth along every scarp, and a zigzag where the
  // red rock met the sand).
  const MESA_RIM = 1.55;
  let _mesaDMin = Infinity;          // the smallest d the last desertMesaHeightAt saw
  function mesaLobe(i, th) {
    return 1 + 0.13 * Math.sin(3 * th + i * 1.7) + 0.08 * Math.sin(5 * th + i * 2.9) + 0.05 * Math.sin(8 * th + i);
  }
  // the outline's 38 m wander, in units of d
  function mesaWander(i, x, z) {
    const n2 = CBZ.noise2 || function () { return 0.5; };
    return (n2(x + i * 211, z - i * 97, 38, 0x3e5a) - 0.5) * 0.12;
  }
  // the sheer band's width in d: never narrower than ~28 m across
  function mesaBand(m) { return Math.max(0.12, 28 / ((m.w + m.d) / 4)); }
  // d of butte i at (x, z), or Infinity past its reach
  function mesaD(i, x, z) {
    const m = MESAS[i];
    const dx = (x - m.x) / (m.w * 0.5), dz = (z - m.z) / (m.d * 0.5);
    const r = Math.hypot(dx, dz);
    if (r > 2.2) return Infinity;
    return r / mesaLobe(i, Math.atan2(dz, dx)) + mesaWander(i, x, z);
  }
  // butte i's height at contour d (the strata term reads the world position)
  function mesaProfile(i, d, x, z) {
    const m = MESAS[i];
    const band = mesaBand(m), c0 = 0.86 - band;
    let t;
    if (d < c0) t = 1 - 0.03 * smooth01(d / c0);
    else if (d < 0.86) t = 0.97 - 0.42 * smooth01((d - c0) / band);
    else if (d < 0.92) t = 0.55 - 0.05 * smooth01((d - 0.86) / 0.06);
    else if (d < 1.0) t = 0.50 - 0.22 * smooth01((d - 0.92) / 0.08);
    else t = 0.28 * (1 - smooth01((d - 1.0) / 0.55));
    const strata = 0.97 + 0.03 * Math.sin((x + z) * 0.09 + i * 2.1);
    return m.h * 1.45 * t * strata;
  }
  function desertMesaHeightAt(x, z) {
    let best = 0, dMin = Infinity;
    for (let i = 0; i < MESAS.length; i++) {
      const d = mesaD(i, x, z);
      if (d === Infinity) continue;
      if (d < dMin) dMin = d;
      const h = mesaProfile(i, d, x, z);
      if (h > best) best = h;
    }
    _mesaDMin = dMin;
    return best;
  }

  function desertDuneHeightAt(x, z) {
    // Two slowly-changing wind fields replace the old single global sine. A
    // single direction made the entire 880x940m erg read as corduroy from the
    // air. These domains cross-fade over hundreds of metres, with independent
    // warps, so ridges fork, turn and knit into broad dune families without
    // adding another mesh, material or draw call.
    const warpA = (terrainNoise(x * 0.0036 + 31, z * 0.0036 - 18) - 0.5) * 94;
    const warpB = (terrainNoise(x * 0.0029 - 47, z * 0.0029 + 26) - 0.5) * 118;
    const uA = x * 0.79 + z * 0.61 + warpA;
    const vA = -x * 0.61 + z * 0.79;
    const uB = x * 0.94 - z * 0.34 + warpB;
    const vB = x * 0.34 + z * 0.94;
    const pA = uA * (Math.PI * 2 / 72);
    const pB = uB * (Math.PI * 2 / 104);
    function slipFace(phase, shoulderPhase) {
      // The second harmonic holds a long windward shoulder and a shorter lee
      // fall instead of a symmetrical wave hill.
      return clamp01(0.5 + Math.sin(phase) * 0.42 + Math.sin(phase * 2 + shoulderPhase) * 0.17);
    }
    const ridgeA = slipFace(pA, 0.72);
    const ridgeB = slipFace(pB, 1.18);
    const turn = smooth01(terrainNoise(x * 0.00165 + 7, z * 0.00165 - 13));
    // Long cross-wind scallops break infinite ridgelines into crescent/barchan
    // groups. A low-frequency field leaves calmer interdune basins between
    // those groups, giving roads and settlements visual breathing room.
    const scallopA = 0.5 + 0.5 * Math.sin(vA * (Math.PI * 2 / 255) + warpB * 0.018);
    const scallopB = 0.5 + 0.5 * Math.sin(vB * (Math.PI * 2 / 310) - warpA * 0.014);

    /* ---- DESERT_DUNES_V3 — THE ERG HAS A CHARACTER, NOT AN AMPLITUDE ------
       OWNER: "the desert region hills are varied in size more, some massive
       like the dunes im saying."

       The ridge MECHANICS above are not the problem and are not touched: the
       two crossing wind families, the slip-face harmonic, the barchan
       scallops and the interdune basins all read correctly. What was wrong is
       the ENVELOPE. Every crest in an 880x940 m erg was drawn from
       `(10 + 16*macro) * duneField`, a ~165 m-wavelength field times a ~425 m
       one — so the whole sea ran 7-30 m with no landform larger than a city
       block. Sand does not work that way: an erg is mostly low sheets with a
       few DRAA, and the draa are big because they are OLD, which is to say
       they are long as well as tall.

       Three changes, all to the envelope:

       (1) ERG CHARACTER — two very long fields (~850 m and ~1410 m) sum into
           one macro field; its top band becomes `core`, so two or three
           isolated megadune complexes exist per basin instead of an even
           corduroy. Over a stage-4 basin (1408 x 1504 m) the primary
           wavelength fits ~1.7 times across, which is what makes them
           complexes rather than a pattern.

       (2) A 50 m DUNE NEEDS A 500 m WAVELENGTH, or it is a spike, not a dune.
           The wavelength is NOT scaled pointwise — `uA * 2pi/(72*k)` makes the
           phase gradient depend on grad(k), which at these amplitudes
           dominates the ridge direction and shreds the field. Instead the SAME
           domain (same warp, same wind bearing) is evaluated at a second,
           long wavelength and cross-faded by `core`. Phase-correct everywhere,
           two extra sines, and the megadune inherits the exact ridge geometry
           of the small dunes it grows out of.

       (3) SOME FLATS GO NEARLY BARE. duneField's floor drops 0.52 -> 0.14, so
           interdune sheets really are sheets and the megadunes have something
           to stand out of.

       RENORMALISED, on purpose: the shape changes, the mean does not.
         before  E[amp] = E[(10+16*macro)] x E[duneField] = 26.5 x 0.76 = 20.1
         after   E[amp] = E[erg](13.0) x (1-E[core]) + E[mega](47.5) x E[core]
                        = 13.0 x 0.87 + 47.5 x 0.13 = 17.5
       i.e. ~13% under the old mean while the CEILING goes 31 -> 55 m. A shape
       change that also raised the average would move every downstream sample
       (drivability, the dune camera, the ground-match audit) for a reason
       that has nothing to do with the owner's ask.
       Revert: CBZ.CONFIG.DESERT_DUNES_V3 = false -> the exact field above.  */
    if (CFG.DESERT_DUNES_V3 === false) {
      const duneField0 = 0.52 + 0.48 * smooth01(terrainNoise(x * 0.00235 - 11, z * 0.00235 + 7));
      const macro0 = 0.72 + terrainNoise(x * 0.0061 + 19, z * 0.0061 - 23) * 0.62;
      const groupA0 = 0.12 + 0.88 * Math.pow(smooth01(scallopA), 1.55);
      const groupB0 = 0.12 + 0.88 * Math.pow(smooth01(scallopB), 1.55);
      const hA0 = Math.pow(clamp01(ridgeA), 1.72) * groupA0;
      const hB0 = Math.pow(clamp01(ridgeB), 1.72) * groupB0;
      return (hA0 * (1 - turn) + hB0 * turn) * (10 + 16 * macro0) * duneField0
        + terrainNoise(x * 0.019 + 2, z * 0.019 - 5) * 1.15;
    }
    // (1) erg character: where the sand has piled up for a long time.
    const ergA = terrainNoise(x * 0.00118 + 61, z * 0.00118 - 44);   // ~850u
    const ergB = terrainNoise(x * 0.00071 - 29, z * 0.00071 + 17);   // ~1410u
    const ergMix = ergA * 0.55 + ergB * 0.45;
    const core = smooth01((ergMix - 0.62) / 0.26);                   // 0 sheet .. 1 draa
    // (2) the same wind, read at draa wavelength. 72 -> 620 and 104 -> 880 is
    //     8.6x for a 3.2x height rise, i.e. DELIBERATELY gentler than a
    //     constant slip angle (which would only want ~230 m): mean flank slope
    //     falls from atan(2*17/72) = 25 deg on the small dunes to
    //     atan(2*55/620) = 10 deg on a draa. That is both what a real draa is
    //     — kilometre-scale swells with small dunes riding on them, which is
    //     exactly what the cross-fade produces at partial `core` — and the
    //     only version of a 55 m dune you can drive over instead of into.
    const ridgeAm = slipFace(uA * (Math.PI * 2 / 620), 0.72);
    const ridgeBm = slipFace(uB * (Math.PI * 2 / 880), 1.18);
    const rA = ridgeA + (ridgeAm - ridgeA) * core;
    const rB = ridgeB + (ridgeBm - ridgeB) * core;
    // the barchan scallops lengthen with them, or a 600 m ridge gets chopped
    // into 255 m horns and stops reading as one landform.
    const scallopAm = 0.5 + 0.5 * Math.sin(vA * (Math.PI * 2 / 900) + warpB * 0.018);
    const scallopBm = 0.5 + 0.5 * Math.sin(vB * (Math.PI * 2 / 1100) - warpA * 0.014);
    const sA = scallopA + (scallopAm - scallopA) * core;
    const sB = scallopB + (scallopBm - scallopB) * core;
    // (3) bare sheets between them.
    const duneField = 0.14 + 0.86 * smooth01(terrainNoise(x * 0.00235 - 11, z * 0.00235 + 7));
    const ergAmp = 5 + 14 * duneField;          //  7.0 .. 19.0 m of ordinary erg
    const megaAmp = 40 + 15 * ergA;             // 40.0 .. 55.0 m at a draa crest
    const amp = ergAmp + (megaAmp - ergAmp) * core;
    const groupA = 0.12 + 0.88 * Math.pow(smooth01(sA), 1.55);
    const groupB = 0.12 + 0.88 * Math.pow(smooth01(sB), 1.55);
    const hA = Math.pow(clamp01(rA), 1.72) * groupA;
    const hB = Math.pow(clamp01(rB), 1.72) * groupB;
    const transverse = (hA * (1 - turn) + hB * turn) * amp;
    const rippledFloor = terrainNoise(x * 0.019 + 2, z * 0.019 - 5) * 1.15;
    return transverse + rippledFloor;
  }

  // A 55 m DUNE MAY NOT STAND ON A ROAD. The basin's own benches (in
  // desertHeightAt below) cover THIS biome's spine and its buildings; a road
  // that arrives from outside crosses raw dune field unless the field gives
  // way under it. So the dunes go flat within half a road + 26 m of every
  // plan route that enters the basin and come back to full relief over the
  // next 150 m (nearly four times the country's 40 m road fade, because the
  // thing being eased down is nearly four times as tall).
  //   The routes are DATA at parse time, which is what lets this biome bake
  // its mesh (order 31) against roads the network only lays at order 91: the
  // bake and every later query read the same smooth centreline the deck is
  // built on (CBZ.highwayNetTable + CBZ.highwaySmoothPath), so the drawn dune
  // and the physics floor cannot disagree about where the road is.
  const CORRIDOR_FLAT = CW / 2 + 26, CORRIDOR_FADE = 150;
  const CORRIDOR_REACH = CORRIDOR_FLAT + CORRIDOR_FADE;   // past this a deck cannot matter
  function bandGate(d) {
    if (d <= CORRIDOR_FLAT) return 0;
    if (d >= CORRIDOR_FLAT + CORRIDOR_FADE) return 1;
    return smooth01((d - CORRIDOR_FLAT) / CORRIDOR_FADE);
  }
  function segDist(x, z, ax, az, bx, bz) {
    const vx = bx - ax, vz = bz - az;
    const L2 = vx * vx + vz * vz;
    let t = L2 > 0 ? ((x - ax) * vx + (z - az) * vz) / L2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const px = ax + vx * t - x, pz = az + vz * t - z;
    return Math.sqrt(px * px + pz * pz);
  }
  // every stretch of a plan route within reach of the basin, as chains of
  // short segments with one bounding box per chain: [minX, maxX, minZ, maxZ, pts]
  let _legs = null;
  function planLegs() {
    if (_legs) return _legs;
    _legs = [];
    const table = CBZ.highwayNetTable ? CBZ.highwayNetTable() : [];
    for (const route of table) {
      let sp = route.pts;
      try { if (CBZ.highwaySmoothPath) sp = CBZ.highwaySmoothPath(route.pts, route.fillet, 9); } catch (e) { sp = route.pts; }
      let run = null;
      for (let i = 0; i + 1 < sp.length; i++) {
        const a = sp[i], b = sp[i + 1];
        const near = Math.max(a.x, b.x) > MINX - CORRIDOR_REACH && Math.min(a.x, b.x) < MAXX + CORRIDOR_REACH &&
                     Math.max(a.z, b.z) > MINZ - CORRIDOR_REACH && Math.min(a.z, b.z) < MAXZ + CORRIDOR_REACH;
        if (!near) { run = null; continue; }
        if (!run || run.pts.length > 40) {
          run = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, pts: [a] };
          _legs.push(run);
        }
        run.pts.push(b);
        for (const q of [a, b]) {
          if (q.x < run.minX) run.minX = q.x; if (q.x > run.maxX) run.maxX = q.x;
          if (q.z < run.minZ) run.minZ = q.z; if (q.z > run.maxZ) run.maxZ = q.z;
        }
      }
    }
    return _legs;
  }
  // the basin's roads as lines (the plan's highways and this file's spine), and
  // the pumps west of Dry Gulch: for whoever travels them (city/militants.js)
  CBZ.desertRoads = function () {
    return planLegs().map(function (r) { return r.pts; }).concat([[{ x: GAS_X - 150, z: HWY_Z }, { x: MAXX - 4, z: HWY_Z }]]);
  };
  CBZ.desertGas = { x: GAS_X, z: GAS_Z };
  function corridorGate(x, z) {
    if (CFG.DESERT_DUNES_V3 === false) return 1;
    const L = planLegs();
    let g = 1;
    for (let k = 0; k < L.length; k++) {
      const run = L[k];
      if (x < run.minX - CORRIDOR_REACH || x > run.maxX + CORRIDOR_REACH || z < run.minZ - CORRIDOR_REACH || z > run.maxZ + CORRIDOR_REACH) continue;
      const p = run.pts;
      for (let i = 0; i + 1 < p.length; i++) {
        const t = bandGate(segDist(x, z, p[i].x, p[i].z, p[i + 1].x, p[i + 1].z));
        if (t <= 0) return 0;
        if (t < g) g = t;
      }
    }
    return g;
  }
  /* THE BASIN HAS AN EDGE WITH A SHAPE (the world plan's `desert` lobes). The
     floor this file lays is a rectangle, because a mesh is; the DESERT is the
     plan's basin inside it. Dunes die away toward that edge and the sand
     gives way to scrub (ergVertexColor), so what stands in the rectangle's
     corners is flat scrub country, and the map and the game both report it
     as that (city/worldmap.js cityBiomeAt reads the same lobes). 1 = erg,
     0 = out of the basin. */
  function basinAt(x, z) {
    if (!PLAN || !PLAN.coverAt) return 1;
    return smooth01((PLAN.coverAt(x, z, "desert") - 0.30) / 0.45);
  }
  CBZ.desertBasinAt = basinAt;
  // 1 where the spine bench lies (the desert's own road: from 150 m west of
  // the gas station on east), easing to 0 over 120 m west of that
  const SPINE_BENCH_X0 = GAS_X - 150;
  function spineBench(x) { return smooth01((x - SPINE_BENCH_X0 + 120) / 120); }
  /* WHERE THE DUNES ARE. The erg is laid on a rectangle (a grid is one), and
     the plan's basin runs past that rectangle on the east and the south, so
     the dune field used to stop dead along two ruled lines, and from the air
     the desert was a rectangle of dunes in a khaki plain. Now the dunes are
     the basin, held inside the sand the ground plate paints (the desert's
     land-cover blend, DESERT_SPEC: no dune runs out onto ground painted
     scrub) and kept off the rectangle's edges by a wandering band 60-420 m
     deep. Wherever the dune field ends it ends in sand, along a line the
     wind drew; past it the plate's own sand runs on to the basin's rim. */
  let DESERT_SPEC = null;
  function duneFieldAt(x, z) {
    let f = basinAt(x, z);
    if (f <= 0) return 0;
    if (DESERT_SPEC && CBZ.biomeBlendWeightAt) {
      f *= smooth01((CBZ.biomeBlendWeightAt(DESERT_SPEC, x, z) - 0.72) / 0.22);
      if (f <= 0) return 0;
    }
    const n2 = CBZ.noise2 || function () { return 0.5; };
    const edge = Math.min(x - MINX, MAXX - x, z - MINZ, MAXZ - z);
    return f * smooth01((edge - 60 - 360 * n2(x, z, 640, 0x5de1)) / 260);
  }
  // the butte term of the last in-basin desertHeightAt call (ergGridHeightAt
  // reads it to know how far to let the grid down)
  let _lastMesa = NaN;
  function desertHeightAt(x, z) {
    _lastMesa = NaN; _mesaDMin = Infinity;
    if (x < MINX || x > MAXX || z < MINZ || z > MAXZ) return 0;
    const mesa = desertMesaHeightAt(x, z);
    _lastMesa = mesa;
    // the dunes are the dune field's (duneFieldAt); a butte is rock and
    // stands wherever it stands
    const field = duneFieldAt(x, z);
    const dune = field > 0 ? desertDuneHeightAt(x, z) : 0;
    let h = Math.max(dune > 0 ? dune * field : 0, mesa);

    // Roads and settlements sit on broad graded benches, not on hovering
    // planes.  The terrain eases into every bench over tens of metres.
    // The highway bench widens with the dunes: 35 m of easing off a 30 m crest
    // is a 40-degree bank, off a 55 m crest it is a wall.
    // (Only where this file's own spine runs: from the gas station east. West
    //  of it the road is the plan's Saltlands Highway, which comes in on a
    //  diagonal now, and corridorGate below lays the dunes down under it; a
    //  bench along the old ruled line was a dead-straight trench to nowhere.)
    h *= 1 - spineBench(x) * (1 - smooth01((Math.abs(z - HWY_Z) - 9) / (CFG.DESERT_DUNES_V3 === false ? 35 : 62)));
    h *= flatRectFactor(x, z, TOWN_CX, TOWN_CZ, TOWN_HX + 8 + TOWN_EDGE, TOWN_HZ + 8 + TOWN_EDGE, CFG.DESERT_DUNES_V3 === false ? 42 : 90);
    h *= flatRectFactor(x, z, GAS_X + 10, GAS_Z, 42, 30, 34);
    h *= flatRectFactor(x, z, MOTEL_X, MOTEL_Z, 36, 26, 38);
    // the played-out mine's bench. NOT scaled by FSC: the mine head, its
    // layout reservation and its MINE label are authored at (CX-230, CZ+60)
    // further down this file, and a pad that moved out from under them is
    // precisely the drift this file's footprint comment warns about.
    h *= flatRectFactor(x, z, CX - 220, CZ + 60, 48, 36, 34);
    for (let i = 0; i < CAMPS.length; i++) {
      const c = CAMPS[i], ex = x - c.x, ez = z - c.z, r = c.flat + c.rise;
      if (ex * ex + ez * ez < r * r) h *= smooth01((Math.sqrt(ex * ex + ez * ez) - c.flat) / c.rise);
    }
    h *= corridorGate(x, z);
    const edge = Math.min(x - MINX, MAXX - x, z - MINZ, MAXZ - z);
    h *= smooth01(edge / 34);
    return Math.max(0, h);
  }
  /* THE ERG'S OWN GRID UNDER A BUTTE. The butte is its own mesh, so the
     7 m grid only has to stay out of its way: inside a butte's apron the grid
     is let down a few metres (more under the tall parts), so a grid chord
     can never poke through the butte's surface, and it rises back to the
     true ground by the apron's outer edge, where the two meet. Triangles
     wholly under a butte are not drawn at all (ergIndexFor). */
  const ERG_DROP_IN = 1.2;
  function ergGridHeightAt(x, z) {
    const h = desertHeightAt(x, z), dm = _mesaDMin;
    if (!(dm < MESA_RIM)) return h;
    const drop = (3 + 0.15 * (_lastMesa > 0 ? _lastMesa : 0)) * (1 - smooth01((dm - ERG_DROP_IN) / (MESA_RIM - ERG_DROP_IN)));
    return Math.max(0, h - drop);
  }
  // the smallest butte contour coordinate at (x, z) (Infinity: no butte near)
  function mesaDMinAt(x, z) {
    let dm = Infinity;
    for (let i = 0; i < MESAS.length; i++) { const d = mesaD(i, x, z); if (d < dm) dm = d; }
    return dm;
  }

  function desertNormalAt(x, z, out) {
    out = out || new THREE.Vector3();
    const e = 2.4;
    const dx = desertHeightAt(x + e, z) - desertHeightAt(x - e, z);
    const dz = desertHeightAt(x, z + e) - desertHeightAt(x, z - e);
    return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }

  // ---- deterministic LCG ---------------------------------------------------
  // seeded from CBZ.WORLD_SEED via the named-stream registry (core/seed.js)
  // — one world-seed knob instead of a per-file magic literal. rng() is
  // re-armed at build entry so a rebuild replays the identical stream.
  let rng = null;
  function armRng() { rng = CBZ.seedStream ? CBZ.seedStream('desert') : (function () { let s = 0x5dec7; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(); }
  armRng();
  function rr(a, b) { return a + rng() * (b - a); }

  const BGU = THREE.BufferGeometryUtils;

  // ===========================================================================
  //  DUNE SURFACE — a low-frequency, mipmapped canvas texture for the basin
  //  ground. It keeps wind-carved grain without the aerial moire of a
  //  high-frequency fragment shader. ONE material + ONE mesh, same draw-call
  //  budget as the former ground path.
  // ===========================================================================
  function makeDuneRippleMaterial(baseHex) {
    const base = new THREE.Color(baseHex == null ? SAND : baseHex);
    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#" + base.getHexString();
    ctx.fillRect(0, 0, cv.width, cv.height);
    // Broken, slowly-turning traces read as wind grain at player height but
    // do not become a repeated barcode from the map camera. Each trace is
    // deterministic and finite; the vertex-lit heightfield owns the large
    // dune silhouette.
    for (let row = -10, band = 0; row < 274; row += 12, band++) {
      for (let seg = 0; seg < 4; seg++) {
        const jitter = Math.sin(band * 7.31 + seg * 11.17);
        const x0 = seg * 70 - 18 + jitter * 17;
        const x1 = x0 + 39 + (0.5 + 0.5 * Math.sin(band * 3.71 + seg)) * 30;
        ctx.beginPath();
        for (let x = x0; x <= x1; x += 5) {
          const bend = Math.sin(x * 0.028 + band * 0.83) * 4.5 + Math.sin(x * 0.009 - band * 1.37) * 6;
          const y = row + bend + (x - 128) * Math.sin(band * 0.47) * 0.035;
          if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = "rgba(112,80,42,0.10)";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.translate(0, 1.8);
        ctx.strokeStyle = "rgba(255,245,205,0.08)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    // One unique grain sheet covers the authored basin. Geometry supplies the
    // detail up close, so tiling this canvas only advertised its repetition.
    tex.repeat.set(1, 1);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipMapLinearFilter;
    tex.generateMipmaps = true;
    return new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex, vertexColors: true });
  }

  /* ======================================================================
     THE SAGUARO. It was a 7-sided cylinder with straight 6-sided sticks for
     arms. A saguaro is read by three things, all built here: its PLEATS
     (12-14 vertical ribs, the column is a star in section — every ridge
     lighter, every groove dark, a pale row of areoles along each crest), a
     ROUNDED crown, and arms that leave the trunk level and turn UP through
     an elbow (the J). Both geometries keep the old pieces' contracts:
       trunk — unit height centred on y = 0 (scaled (1, h, 1)), base radius
               0.40 / top 0.32, so solid() and the audit boxes are unchanged;
       arm   — unit height centred on y = 0 (scaled (1, len, 1)), its root
               at local x = -0.42, i.e. ON the trunk axis given the 0.42 m
               radial offset the placer already applies, rising at +x.
     Vertex colours ~1 around the old CACTUS hue (own vertex-colour material,
     never a mutated shared cmat).
  ====================================================================== */
  const sagCache = {};
  // a pleated tube along pts (Vector3), ribbed radius = r(t) * (1 - groove)
  function pleated(pts, radii, ribs, groove, yScale) {
    const sides = ribs * 2, row = sides + 1, rings = pts.length;
    const pos = [], col = [], idx = [];
    const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), tmp = new THREE.Vector3();
    let prevN = null;
    for (let i = 0; i < rings; i++) {
      t.set(0, 0, 0);
      if (i < rings - 1) t.add(tmp.copy(pts[i + 1]).sub(pts[i]).normalize());
      if (i > 0) t.add(tmp.copy(pts[i]).sub(pts[i - 1]).normalize());
      t.normalize();
      if (!prevN) { n.crossVectors(t, Math.abs(t.y) < 0.9 ? up : tmp.set(1, 0, 0)).normalize(); prevN = n.clone(); }
      else { n.copy(prevN).sub(tmp.copy(t).multiplyScalar(prevN.dot(t))).normalize(); prevN.copy(n); }
      b.crossVectors(t, n);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, ridge = (s & 1) === 0;
        const r = radii[i] * (ridge ? 1 : 1 - groove);
        const dx = n.x * Math.cos(a) + b.x * Math.sin(a), dy = n.y * Math.cos(a) + b.y * Math.sin(a), dz = n.z * Math.cos(a) + b.z * Math.sin(a);
        pos.push(pts[i].x + dx * r, pts[i].y + dy * r * (yScale || 1), pts[i].z + dz * r);
        const k = ridge ? 1.10 : 0.66;
        col.push(k, k, k * 0.96);
        if (i < rings - 1 && s < sides) { const p0 = i * row + s, p1 = p0 + row; idx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function saguaroTrunk() {
    if (sagCache.trunk) return sagCache.trunk;
    // unit height; the top 8% rounds over into the crown (a scaled quarter
    // circle: at h ~ 4 m this is a ~0.3 m dome, which is what the plant has)
    const pts = [], radii = [];
    const prof = [[-0.5, 0.40], [-0.44, 0.37], [-0.3, 0.36], [0, 0.35], [0.3, 0.34], [0.40, 0.33], [0.43, 0.31], [0.455, 0.27], [0.475, 0.20], [0.49, 0.11], [0.5, 0.0]];
    for (const p of prof) { pts.push(new THREE.Vector3(0, p[0], 0)); radii.push(p[1]); }
    const g = pleated(pts, radii, 7, 0.16);
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = "desert-saguaro-trunk";
    return (sagCache.trunk = g);
  }
  function saguaroArm() {
    if (sagCache.arm) return sagCache.arm;
    // the J in unit space: level out of the trunk, an elbow, then up; the
    // vertical scale (len, ~0.8-2.3 m) stretches only the rise, so the level
    // run's section is drawn at 1/1.5 in y to land near round at mid length
    const P = [[-0.42, -0.47], [-0.18, -0.47], [0.02, -0.46], [0.16, -0.42], [0.25, -0.33], [0.30, -0.18], [0.31, 0.05], [0.31, 0.30], [0.31, 0.42], [0.31, 0.47], [0.31, 0.5]];
    const R = [0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.21, 0.205, 0.18, 0.12, 0.0];
    const pts = P.map(function (p) { return new THREE.Vector3(p[0], p[1], 0); });
    const g = pleated(pts, R, 5, 0.18);
    // the level run: squash its section in y so the stretch evens out
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), x = pos.getX(i);
      if (x < 0.2) { const cy = -0.47 + (x > 0.02 ? (x - 0.02) * 0.3 : 0); pos.setY(i, cy + (y - cy) / 1.5); }
    }
    g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = "desert-saguaro-arm";
    return (sagCache.arm = g);
  }
  function saguaroMaterial(hex) {
    const key = "m" + hex;
    if (sagCache[key]) return sagCache[key];
    const m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true });
    m._shared = true;
    return (sagCache[key] = m);
  }
  CBZ.saguaroKit = { trunk: saguaroTrunk, arm: saguaroArm, material: saguaroMaterial };

  function buildDesert(city) {
    const root = (city && city.root) || (CBZ.scene);
    if (!root) return;
    armRng();
    const dummy = new THREE.Object3D();
    const layout = CBZ.worldLayout;

    // Reserve every authored corridor and landmark *before* any natural
    // scatter. Previously the desert's cactus/boulder passes ran first and
    // the road, gas station, motel, mine, and mesas were simply dropped on
    // top of whatever had landed there.
    if (layout) {
      if (HAS_TOWN) layout.reserve("desert:dry-gulch", TOWN, { pad: 12 + TOWN_EDGE });
      // the spine this file lays (east of the gas station), and every plan
      // road that crosses the basin, along its own curves (the Saltlands
      // Highway's diagonal, the Overseas Highway): nothing natural stands
      // on a road, and nothing is kept off a ruled line no road follows
      layout.reserve("desert:highway", { minX: SPINE_BENCH_X0, maxX: MAXX, minZ: HWY_Z - 7, maxZ: HWY_Z + 7 }, { pad: 4 });
      planLegs().forEach(function (run, k) {
        const p = run.pts;
        for (let i = 0; i + 1 < p.length; i++) {
          const a = p[i], b = p[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 24));
          for (let j = 0; j < n; j++) {
            const x0 = a.x + (b.x - a.x) * j / n, z0 = a.z + (b.z - a.z) * j / n, x1 = a.x + (b.x - a.x) * (j + 1) / n, z1 = a.z + (b.z - a.z) * (j + 1) / n;
            if (Math.max(x0, x1) < MINX || Math.min(x0, x1) > MAXX || Math.max(z0, z1) < MINZ || Math.min(z0, z1) > MAXZ) continue;
            layout.reserve("desert:road:" + k + ":" + i + ":" + j, { minX: Math.min(x0, x1) - 7, maxX: Math.max(x0, x1) + 7, minZ: Math.min(z0, z1) - 7, maxZ: Math.max(z0, z1) + 7 }, { pad: 4 });
          }
        }
      });
      MESAS.forEach(function (m, i) {
        layout.reserve("desert:mesa:" + i, { minX: m.x - m.rw / 2, maxX: m.x + m.rw / 2, minZ: m.z - m.rd / 2, maxZ: m.z + m.rd / 2 }, { pad: 10 });
      });
      layout.reserve("desert:gas-and-diner", { minX: GAS_X - 10, maxX: GAS_X + 36, minZ: HWY_Z + 4, maxZ: HWY_Z + 36 }, { pad: 5 });
      layout.reserve("desert:motel", { minX: MOTEL_X - 26, maxX: MOTEL_X + 26, minZ: MOTEL_Z - 16, maxZ: MOTEL_Z + 16 }, { pad: 6 });
      layout.reserve("desert:mine", { minX: CX - 245, maxX: CX - 185, minZ: CZ + 38, maxZ: CZ + 82 }, { pad: 8 });
      layout.reserve("desert:mine-track", { minX: CX - 234, maxX: CX - 226, minZ: HWY_Z + 4, maxZ: CZ + 56 }, { pad: 4 });
    }
    function claimNature(x, z, radius) {
      return !layout || layout.claimNature(x, z, radius, { pad: 0.35 });
    }
    function openNature(x, z, radius) {
      return !layout || layout.canPlaceNature(x, z, radius, { pad: 0.2 });
    }

    // ---- merge helper: many transformed geometries → ONE mesh -------------
    function mergeAdd(geoms, material, opts) {
      opts = opts || {};
      if (!geoms.length) return null;
      if (BGU && BGU.mergeBufferGeometries) {
        const merged = BGU.mergeBufferGeometries(geoms);
        const m = new THREE.Mesh(merged, material);
        m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
        m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
        return m;
      }
      // fallback (no BGU): still ONE mesh per color via individual meshes
      for (const gm of geoms) {
        const m = new THREE.Mesh(gm, material);
        m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
        m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
      }
      return null;
    }
    function plane(x, z, w, d, y) {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(x, y == null ? 0.02 : y, z);
      return g;
    }
    // a solid AABB collider (mesas + buildings you must walk around)
    function solid(x, z, w, d, y1) {
      if (!CBZ.colliders) return;
      const gy = CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(x, z) : 0;
      CBZ.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: gy, y1: gy + (y1 == null ? 30 : y1) });
    }

    CBZ.desertRockScatterCount = 0;
    // =====================================================================
    //  0) REGIONS — declare the walkable land FIRST so peds/swim/clamp see
    //     it the instant we start placing things.
    // =====================================================================
    CBZ.registerCityRegion(city, { name: "The Saltlands", subtitle: "Desert Mesa", biome: "desert", kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 8 });

    // =====================================================================
    //  1) THE BASIN — one big merged sand plane (warm tan) + a scatter of
    //     darker/paler quad patches so it reads weathered, not a flat slab.
    //     World is flat y=0; this sits a hair above so it z-fights nothing.
    // =====================================================================
    // The main sand plane keeps its own UVs for the low-frequency canvas
    // surface above. Built directly rather than through mergeAdd because it
    // is one mesh and needs its repeatable texture coordinates intact.
    // 176 x 188 was measured against an 880 x 940 m basin — i.e. it is really
    // the statement "a dune vertex every 5 m", which is what resolves a 72 m
    // ridge without stairstepping. Left as literals the stage-4 basin would
    // draw 8 m cells and the erg would go faceted, so the CELL is the constant
    // and the segments follow the footprint.
    //   THE CAP IS A VERTEX BUDGET, not a taste: every vertex here costs FIVE
    // evaluations of the height field (one for y, four for the central-
    // difference normal), so 264 -> 265^2 = 70k verts is ~2.1x the authored
    // plane's 33k and is where this bake stops being cheap. At the stage-4
    // footprint the cap binds and the cells come out 5.3 x 5.7 m, which still
    // puts 13 vertices across the shortest (72 m) ridge. At the authored size
    // the floors bind and the expressions return 176/188 exactly.
    //
    //   A 4.4 x 4.7 km BASIN BREAKS BOTH ENDS OF THAT SENTENCE, so it
    // takes a different bake — same field, same colours, three changes:
    //
    //   (1) IT IS TILED. One 4453 x 4756 m plane is a single mesh with a 3.3 km
    //       bounding sphere: it is either fully drawn or not drawn, so standing
    //       at the gas station costs every triangle in the erg. 6x6 tiles of
    //       742 x 793 m frustum-cull to the four or nine you can actually see.
    //       36 draw calls buys back ~85% of the triangles at any ground camera.
    //   (2) ONE height eval per vertex, not five. The four extra bought a
    //       2.4 m central-difference normal used ONLY to shade the baked
    //       vertex COLOUR — the LIT normal came from computeVertexNormals,
    //       i.e. from the grid, so the two never agreed anyway. Each tile now
    //       samples a one-cell HALO and central-differences the grid it
    //       already has, and that single normal serves both: colour and
    //       lighting agree by construction, and because the halo is the
    //       neighbouring tile's REAL ground the normals are continuous across
    //       a seam (computeVertexNormals per tile would have drawn 10 lighting
    //       creases across the erg). 440k vertices now cost less to bake than
    //       today's 70k did — measured at 1.15 us per height eval.
    //   (3) THE CELL GIVES A LITTLE: 7.0 m, not 5.3. That is 10 vertices
    //       across the shortest (72 m) ridge instead of 13, on a basin with
    //       ten times the area — 437k verts / 863k tris total. The draa the
    //       owner asked for are 620-880 m landforms and do not notice.
    //
    // Vertices carry ABSOLUTE world coordinates and every tile sits at the
    // origin: a tile's edge column must be bit-identical to its neighbour's or
    // the erg cracks, and `centre + half` vs `centre + width - half` is not.
    // One global formula, one answer. UVs are global for the same reason —
    // the grain sheet is ONE sheet over the basin, not 36 copies of one.
    // THE DESERT'S LAND COVER, the plate's paint (an organic influence baked
    // into the continent, not a plane). Registered before the erg is baked:
    // the dunes stay inside the sand it paints (duneFieldAt). Its core is
    // SAND as the plate draws it (0xd5b981 through the plate's colour decode
    // is the erg's own sand under its sand sheet), so where the erg is not
    // built (it streams round the player) or not drawn (flat ground) the
    // desert is still sand, and the dunes round the player are no rectangle.
    // The world plan's `desert` lobes are the shape: the land cover, the biome
    // the game reports (cityBiomeAt reads this field; `shaped`: inside this
    // file's rectangle but outside the basin is not desert) and the dune field.
    const DESERT_BLEND = {
      cx: CX, cz: CZ, hx: HX, hz: HZ, feather: 100, segments: 20,
      feathers: { west: 0 }, owner: "desert",
      // (the legacy separated-archipelago mode only: a feather ring mesh)
      spread: { west: 70 * FSC, east: 620 * FSC, north: 170 * FSC, south: 520 * FSC },
      sources: (PLAN && PLAN.lobes && PLAN.lobes.desert) || null, shaped: true,
      inner: 0xd5b981, outer: 0x68744e, featherNorm: 0.23,
      y: 0.005, seed: 0x5dec7,
    };
    if (CFG.CITY_CONTINENT !== false && CBZ.registerBiomeBlend) DESERT_SPEC = CBZ.registerBiomeBlend(DESERT_BLEND);
    else if (CBZ.makeBiomeEdgeRing) CBZ.makeBiomeEdgeRing(root, DESERT_BLEND);
    const TILED = CFG.DESERT_TERRAIN_V2 !== false;
    const ERG_TILES = TILED ? 6 : 1;
    const GSEG_X = TILED
      ? Math.max(8, Math.round(HX * 2 / ERG_TILES / 7))
      : Math.min(264, Math.max(176, Math.round(HX * 2 / 5)));
    const GSEG_Z = TILED
      ? Math.max(8, Math.round(HZ * 2 / ERG_TILES / 7))
      : Math.min(264, Math.max(188, Math.round(HZ * 2 / 5)));
    const GRID_X = GSEG_X * ERG_TILES, GRID_Z = GSEG_Z * ERG_TILES;   // cells across the whole basin
    const STEP_X = (HX * 2) / GRID_X, STEP_Z = (HZ * 2) / GRID_Z;
    const duneMat = makeDuneRippleMaterial(SAND);
    const ergSun = new THREE.Vector3(-0.55, 0.74, 0.39).normalize();
    const ergC = new THREE.Color();
    const ergSand = new THREE.Color(SAND), ergCrest = new THREE.Color(SAND_PALE);
    const ergLee = new THREE.Color(SAND_DK);
    const ergN = new THREE.Vector3();
    // The colour of one erg vertex, given its world position, its height and
    // its surface normal. Identical maths in both bakes — only where `n` comes
    // from differs, and that is the whole point of (2) above.
    function ergVertexColor(wx, wz, y, n, out) {
      // Sand, lit by the dune's own slope. Only sand: the erg is drawn only
      // where the dune field is (ergIndexFor), every butte is its own mesh
      // with its own rock, and where the field ends the ground plate's own
      // sand (DESERT_BLEND) carries on, then fades to scrub at the basin's rim.
      const light = Math.max(0, n.dot(ergSun));
      out.copy(ergLee).lerp(ergSand, 0.42 + light * 0.44);
      out.lerp(ergCrest, smooth01((n.y - 0.72) / 0.25) * 0.24);
      return out;
    }
    /* THE FAR DUNE SEA, on the ground plate (city/continent.js calls this for
       every plate vertex, before its colour decode). The erg streams in round
       the player; past it the plate is the desert. Painted flat sand, the
       dunes round the player stood out as a rectangle of relief in a smooth
       plain, so the plate carries the dunes' big light and shade: the same
       sun on the field's slope read over a 60 m stencil, which keeps the
       draa swells and drops the small dunes the plate's 38 m grid cannot
       draw. A butte far off is its red rock. 1 / untouched off the field. */
    const _ptN = new THREE.Vector3(), _ptRock = new THREE.Color(0xc18854);   // the butte rock under the sand sheet, in the plate's colour space
    function desertPlateTint(c, x, z) {
      if (x < MINX + 20 || x > MAXX - 20 || z < MINZ + 20 || z > MAXZ - 20) return c;
      const e = 30;
      const hx = desertHeightAt(x + e, z) - desertHeightAt(x - e, z);
      const hz = desertHeightAt(x, z + e) - desertHeightAt(x, z - e);
      if (hx === 0 && hz === 0) return c;
      _ptN.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
      const shade = Math.max(0.78, Math.min(1.14, 1 + 0.55 * (_ptN.dot(ergSun) - ergSun.y)));
      c.multiplyScalar(shade);
      const rock = desertMesaHeightAt(x, z);
      if (rock > 3) c.lerp(_ptRock, smooth01((rock - 3) / 8) * 0.85);
      return c;
    }
    // ---- the ONE-PLANE bake (DESERT_TERRAIN_V2 off: a flat floor) -------------
    // (only with DESERT_TERRAIN_V2 off: the old flat floor, no dunes, no buttes)
    function buildErgSinglePlane() {
      return [new THREE.Mesh(plane(CX, CZ, HX * 2, HZ * 2, 0.02), duneMat)];
    }
    // ---- the TILED bake ------------------------------------------------------
    /* THE STREAMED ERG IS BAKED STRAIGHT INTO ITS RECORDS (memfit, 2026-10).
       The streamed (phone/tablet) city keeps every tile as a compact record
       (height per vertex, 8-bit normal and paint: 10 bytes a vertex) and
       builds the mesh only while the tile is in the keep circle. It used to
       get there the long way: a full float PlaneGeometry per tile plus a
       float colour array (437k vertices, ~23 MB), then a 15 MB float
       concatenation for the bake cache, all of it garbage the moment the
       records were cut, and all of it at the build's memory peak. Now the
       field is evaluated once into the records themselves and the cache
       holds the records ("desert-erg-rec", 4.4 MB). Same maths, same
       quantisation (round(v * 127), round(c * 255)), so a tile drawn from a
       record is the tile it always was. The desktop (unstreamed) path below
       is untouched. */
    function buildErgRecords() {
      const T = ERG_TILES, nvT = (GSEG_X + 1) * (GSEG_Z + 1), NV = nvT * T * T;
      const TW = HX * 2 / T, TD = HZ * 2 / T;
      let RSIG = null, RB = null;
      if (CBZ.bakeSig && CBZ.bakeGet) {
        try {
          RSIG = CBZ.bakeSig("ergrec|" + (PLAN ? PLAN.signature() : "") + "|" + CBZ.bakeHash({ MINX: MINX, MINZ: MINZ, HX: HX, HZ: HZ, SX: STEP_X, SZ: STEP_Z, GX: GSEG_X, GZ: GSEG_Z, T: T, GRX: GRID_X, GRZ: GRID_Z, cfg: CFG }));
          RB = CBZ.bakeGet("desert-erg-rec", RSIG);
          if (RB && !(RB.y && RB.y.length === NV && RB.n && RB.n.length === NV * 3 && RB.c && RB.c.length === NV * 3)) RB = null;
        } catch (e) { RSIG = null; RB = null; }
      }
      /* ONE TILE'S RECORD, evaluated when somebody first needs it. On a
         first visit (no bake hit) every tile used to be evaluated at boot,
         wherever the player stood: ~320 ms unthrottled (the phone profile's
         desert builder was 2 s at the downtown spawn, 6 km away) and 4.4 MB
         of records held for tiles nobody was near. Now a tile's job fills
         its own record the first time it runs (the same maths, the same
         quantisation, so the tile is the tile it always was), and the
         records stay with the tiles that were built. A bake hit still serves
         all of them at once, as before. */
      const q8 = function (v) { v = Math.round(v * 127); return v < -127 ? -127 : v > 127 ? 127 : v; };
      const u8 = function (v) { v = Math.round(v * 255); return v < 0 ? 0 : v > 255 ? 255 : v; };
      const hw = GSEG_X + 3, hh = GSEG_Z + 3;
      let H = null;
      function fillTile(ti, tj, Y, Nq, Cq, base) {
        if (!H) H = new Float32Array(hw * hh);
        const g0 = ti * GSEG_X, h0 = tj * GSEG_Z;
        for (let b = 0; b < hh; b++) {
          const wz = MINZ + (h0 + b - 1) * STEP_Z;
          for (let a = 0; a < hw; a++) {
            H[b * hw + a] = ergGridHeightAt(MINX + (g0 + a - 1) * STEP_X, wz);
          }
        }
        for (let row = 0; row <= GSEG_Z; row++) for (let col = 0; col <= GSEG_X; col++) {
          const i = row * (GSEG_X + 1) + col, v = base + i;
          const wx = MINX + (g0 + col) * STEP_X, wz = MINZ + (h0 + row) * STEP_Z;
          const hI = (row + 1) * hw + (col + 1), y = H[hI];
          ergN.set(-(H[hI + 1] - H[hI - 1]) / (2 * STEP_X), 1, -(H[hI + hw] - H[hI - hw]) / (2 * STEP_Z)).normalize();
          ergVertexColor(wx, wz, y, ergN, ergC);
          // (through float32, exactly as the old path read them back off its arrays)
          Y[v] = y;
          Nq[v * 3] = q8(Math.fround(ergN.x)); Nq[v * 3 + 1] = q8(Math.fround(ergN.y)); Nq[v * 3 + 2] = q8(Math.fround(ergN.z));
          Cq[v * 3] = u8(Math.fround(ergC.r)); Cq[v * 3 + 1] = u8(Math.fround(ergC.g)); Cq[v * 3 + 2] = u8(Math.fround(ergC.b));
        }
      }
      // (?cfg_DESERT_ERG_LAZY=0: every tile at boot and into the bake, as before)
      const LAZY = !RB && CFG.DESERT_ERG_LAZY !== false;
      let Y = null, Nq = null, Cq = null;
      if (!LAZY) {
        Y = RB ? RB.y : new Float32Array(NV); Nq = RB ? RB.n : new Int8Array(NV * 3); Cq = RB ? RB.c : new Uint8Array(NV * 3);
        if (!RB) {
          for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) fillTile(ti, tj, Y, Nq, Cq, (tj * T + ti) * nvT);
          H = null;
          if (RSIG && CBZ.bakePut) CBZ.bakePut("desert-erg-rec", RSIG, { y: Y, n: Nq, c: Cq });
        }
      }
      for (let k = 0; k < T * T; k++) {
        const ti = k % T, tj = (k / T) | 0, o = k * nvT;
        const rec = LAZY ? { y: null, n: null, c: null, g0: ti * GSEG_X, h0: tj * GSEG_Z }
          : { y: Y.subarray(o, o + nvT), n: Nq.subarray(o * 3, (o + nvT) * 3), c: Cq.subarray(o * 3, (o + nvT) * 3), g0: ti * GSEG_X, h0: tj * GSEG_Z };
        const x0 = MINX + rec.g0 * STEP_X, z0 = MINZ + rec.h0 * STEP_Z;
        const draw = ergJob(rec, nvT, k, T * T);
        const job = !LAZY ? draw : function () {
          if (!rec.y) { rec.y = new Float32Array(nvT); rec.n = new Int8Array(nvT * 3); rec.c = new Uint8Array(nvT * 3); fillTile(ti, tj, rec.y, rec.n, rec.c, 0); }
          draw();
        };
        CBZ.sliceAt({ minX: x0, maxX: x0 + TW, minZ: z0, maxZ: z0 + TD }, job, { name: "desert erg " + ti + "," + tj });
      }
      return [];
    }
    function buildErgTiles() {
      if (CBZ.slice && CBZ.slice.stream && CBZ.sliceAt && CFG.DESERT_TILE_STREAM !== false) return buildErgRecords();
      const out = [];
      const hw = GSEG_X + 3, hh = GSEG_Z + 3;      // halo grid: one ring outside
      const H = new Float32Array(hw * hh);
      // BAKED ONCE PER VERSION (core/bakecache.js): every tile's positions,
      // normals and paint, a pure function of the grid and the config
      let ESIG = null, EB = null, eo = 0;
      const EP = [], EN = [], EC = [];
      if (CBZ.bakeSig && CBZ.bakeGet) {
        try {
          ESIG = CBZ.bakeSig("erg|" + (PLAN ? PLAN.signature() : "") + "|" + CBZ.bakeHash({ MINX: MINX, MINZ: MINZ, HX: HX, HZ: HZ, SX: STEP_X, SZ: STEP_Z, GX: GSEG_X, GZ: GSEG_Z, T: ERG_TILES, GRX: GRID_X, GRZ: GRID_Z, cfg: CFG }));
          EB = CBZ.bakeGet("desert-erg", ESIG);
          const nv = (GSEG_X + 1) * (GSEG_Z + 1) * 3 * ERG_TILES * ERG_TILES;
          if (EB && !(EB.p && EB.p.length === nv && EB.n && EB.n.length === nv && EB.c && EB.c.length === nv)) EB = null;
        } catch (e) { ESIG = null; EB = null; }
      }
      for (let tj = 0; tj < ERG_TILES; tj++) {
        for (let ti = 0; ti < ERG_TILES; ti++) {
          const g0 = ti * GSEG_X, h0 = tj * GSEG_Z;        // this tile's origin in global cells
          if (EB) {
            const geo = new THREE.PlaneGeometry(HX * 2 / ERG_TILES, HZ * 2 / ERG_TILES, GSEG_X, GSEG_Z);
            geo.rotateX(-Math.PI / 2);
            const pa = geo.attributes.position, ua = geo.attributes.uv, n3 = pa.count * 3;
            pa.array.set(EB.p.subarray(eo, eo + n3)); geo.attributes.normal.array.set(EB.n.subarray(eo, eo + n3));
            const colors = new Float32Array(n3); colors.set(EB.c.subarray(eo, eo + n3)); eo += n3;
            for (let row = 0; row <= GSEG_Z; row++) for (let col = 0; col <= GSEG_X; col++) {
              ua.setXY(row * (GSEG_X + 1) + col, (g0 + col) / GRID_X, 1 - (h0 + row) / GRID_Z);
            }
            geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
            geo.setIndex(ergIndexFor(g0, h0, function (v) { return pa.getY(v); }));
            geo.computeBoundingSphere();
            out.push(new THREE.Mesh(geo, duneMat));
            continue;
          }
          // (a) heights over the halo — the ONLY place the field is evaluated
          for (let b = 0; b < hh; b++) {
            const wz = MINZ + (h0 + b - 1) * STEP_Z;
            for (let a = 0; a < hw; a++) {
              H[b * hw + a] = ergGridHeightAt(MINX + (g0 + a - 1) * STEP_X, wz);
            }
          }
          const geo = new THREE.PlaneGeometry(HX * 2 / ERG_TILES, HZ * 2 / ERG_TILES, GSEG_X, GSEG_Z);
          geo.rotateX(-Math.PI / 2);
          const pa = geo.attributes.position, ua = geo.attributes.uv;
          const colors = new Float32Array(pa.count * 3);
          const normals = geo.attributes.normal;
          for (let row = 0; row <= GSEG_Z; row++) {
            for (let col = 0; col <= GSEG_X; col++) {
              const i = row * (GSEG_X + 1) + col;
              const gi = g0 + col, gj = h0 + row;
              const wx = MINX + gi * STEP_X, wz = MINZ + gj * STEP_Z;
              const hI = (row + 1) * hw + (col + 1);
              const y = H[hI];
              pa.setXYZ(i, wx, y, wz);
              // central difference on the grid we already have (the halo is
              // why the tile's own edge is not a special case)
              ergN.set(-(H[hI + 1] - H[hI - 1]) / (2 * STEP_X), 1,
                       -(H[hI + hw] - H[hI - hw]) / (2 * STEP_Z)).normalize();
              normals.setXYZ(i, ergN.x, ergN.y, ergN.z);
              ua.setXY(i, gi / GRID_X, 1 - gj / GRID_Z);
              ergVertexColor(wx, wz, y, ergN, ergC);
              colors[i * 3] = ergC.r; colors[i * 3 + 1] = ergC.g; colors[i * 3 + 2] = ergC.b;
            }
          }
          pa.needsUpdate = true; ua.needsUpdate = true; normals.needsUpdate = true;
          geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
          geo.setIndex(ergIndexFor(g0, h0, function (v) { return pa.getY(v); }));
          geo.computeBoundingSphere();
          out.push(new THREE.Mesh(geo, duneMat));
          if (ESIG) { EP.push(pa.array); EN.push(normals.array); EC.push(colors); }
        }
      }
      if (!EB && ESIG && CBZ.bakePut && EP.length === out.length) {
        const cat = function (L) { let n = 0; for (const a of L) n += a.length; const o = new Float32Array(n); let k = 0; for (const a of L) { o.set(a, k); k += a.length; } return o; };
        CBZ.bakePut("desert-erg", ESIG, { p: cat(EP), n: cat(EN), c: cat(EC) });
      }
      return out;
    }
    function ergJob(rec, nv, k, total) {
      return function () {
        const geo = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), U = new Float32Array(nv * 2);
        let i = 0;
        for (let row = 0; row <= GSEG_Z; row++) for (let col = 0; col <= GSEG_X; col++, i++) {
          P[i * 3] = MINX + (rec.g0 + col) * STEP_X; P[i * 3 + 1] = rec.y[i]; P[i * 3 + 2] = MINZ + (rec.h0 + row) * STEP_Z;
          U[i * 2] = (rec.g0 + col) / GRID_X; U[i * 2 + 1] = 1 - (rec.h0 + row) / GRID_Z;
        }
        for (let a = 0; a < nv * 3; a++) { N[a] = rec.n[a] / 127; C[a] = rec.c[a] / 255; }
        geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
        geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
        geo.setIndex(ergIndexFor(rec.g0, rec.h0, function (v) { return rec.y[v]; }));
        geo.computeBoundingSphere();
        dressErg(new THREE.Mesh(geo, duneMat), k, total);
      };
    }
    /* THE SAND YOU SEE IS THE SAND YOU STAND ON. The erg is drawn as flat
       triangles between lattice points (MINX + i·STEP_X, MINZ + j·STEP_Z),
       5-7 m apart; physics used to read the analytic field between them. On
       a convex crest the triangles lie under the field (feet float a little),
       in every concave trough they lie OVER it — and a body walking a dune
       hollow stood in the sand to the ankles. This reads the drawn surface:
       the field at the three corners of the drawn triangle, split the way
       r128 PlaneGeometry splits a cell (a,b,d)/(b,c,d) — the diagonal is
       tx + tz = 1 — exactly as continent.js's TERRAIN_PHYSICS_MATCH does for
       the plate. Both bakes (one plane, or ERG_TILES² tiles) share this one
       global lattice, so one sampler is exact for either. */
    // the erg's drawn triangles at (x, z)
    function ergLatticeAt(x, z) {
      if (x < MINX || x > MAXX || z < MINZ || z > MAXZ) return 0;
      const fx = (x - MINX) / STEP_X, fz = (z - MINZ) / STEP_Z;
      let i0 = Math.floor(fx), j0 = Math.floor(fz);
      if (i0 >= GRID_X) i0 = GRID_X - 1;
      if (j0 >= GRID_Z) j0 = GRID_Z - 1;
      const tx = fx - i0, tz = fz - j0;
      const x0 = MINX + i0 * STEP_X, x1 = MINX + (i0 + 1) * STEP_X;
      const z0 = MINZ + j0 * STEP_Z, z1 = MINZ + (j0 + 1) * STEP_Z;
      const b = ergGridHeightAt(x0, z1), d = ergGridHeightAt(x1, z0);
      if (tx + tz <= 1) {
        const a = ergGridHeightAt(x0, z0);
        return a + (d - a) * tx + (b - a) * tz;
      }
      return ergGridHeightAt(x1, z1) * (tx + tz - 1) + b * (1 - tx) + d * (1 - tz);
    }
    // ...and on a butte, the butte's own fine surface (its mesh follows the
    // field to a few centimetres), easing onto the erg over the outer apron
    // exactly as the butte's mesh does (buildButte)
    function ergSurfaceAt(x, z) {
      if (x < MINX || x > MAXX || z < MINZ || z > MAXZ) return 0;
      const dm = mesaDMinAt(x, z);
      if (!(dm < MESA_RIM)) return ergLatticeAt(x, z);
      // A DRAWN BUTTE IS STOOD ON AS DRAWN: its mesh is flat triangles
      // between contour rings, and between the rings they stand up to half
      // a metre off the smooth height they sample (the cap's crown, the
      // talus): you walked a butte 0.1-0.5 m inside the rock. Where one is
      // drawn the ground is the triangle under you.
      if (TILED) {
        let best = -Infinity;
        for (let i = 0; i < MESAS.length; i++) {
          if (!(mesaD(i, x, z) < MESA_RIM)) continue;
          const h = butteHeightAt(i, x, z);
          if (h > best) best = h;
        }
        if (best > -Infinity) return best;
      }
      const fine = desertHeightAt(x, z), wE = smooth01((dm - 1.3) / (MESA_RIM - 1.3));
      return wE <= 0 ? fine : fine + (ergLatticeAt(x, z) - fine) * wE;
    }
    // the PlaneGeometry(…, GSEG_X, GSEG_Z) triangle order, shared by every tile
    let _ergIdx = null;
    function ergIndex(sx, sz) {
      if (_ergIdx) return _ergIdx;
      const g = new THREE.PlaneGeometry(1, 1, sx, sz);
      _ergIdx = g.index; g.index = null; g.dispose();
      return _ergIdx;
    }
    function dressErg(groundMesh, mi, total) {
      groundMesh.castShadow = false; groundMesh.receiveShadow = true;
      groundMesh.matrixAutoUpdate = false; groundMesh.updateMatrix();
      groundMesh.userData.terrain = true; groundMesh.userData.worldSurface = true;
      groundMesh.userData.realGround = true;
      // drawn only where it has a shape (ergIndexFor): the plate under it is
      // never carved, it IS the ground wherever the erg is not drawn
      if (TILED) groundMesh.userData.sparseTerrain = true;
      groundMesh.name = total > 1 ? ("saltlands-desert-surface-" + mi) : "saltlands-desert-surface";
      root.add(groundMesh);
    }

    /* ======================================================================
       THE BUTTES, EACH ITS OWN GROUND. A butte's mesh is a polar grid whose
       rings lie on its contours (lines of equal d, solved per bearing, so the
       38 m wander of the outline is in the ring and not across it): a few
       coarse rings on the cap, eight through the sheer band, the ledge, the
       broken slope, six down the talus apron. The cliff is one clean band of
       quads, the brink and the foot are rings, and the rock gives way to the
       sand round a ring instead of across grid cells. The outer ring lies
       exactly on the erg's own triangles and wears the erg's own sand, so the
       two meet with no step and no seam; the erg under the butte is let down
       (ergGridHeightAt) and, where wholly covered, not drawn (ergIndexFor).
    ====================================================================== */
    const BUTTE_REACH = 2.05;      // the normalised radius the rim can reach (rim d + wander, times the widest lobe)
    const BUTTE_BOX = MESAS.map(function (m, i) {
      const ex = BUTTE_REACH * m.w * 0.5, ez = BUTTE_REACH * m.d * 0.5;
      return { i: i, minX: m.x - ex, maxX: m.x + ex, minZ: m.z - ez, maxZ: m.z + ez };
    });
    const ERG_HIDE_D = 1.15;       // a grid triangle with all three corners inside this is under the butte
    const ERG_FLAT_Y = 0.05;       // ...or with all three this low is flat ground the plate draws
    /* THE ERG IS DRAWN ONLY WHERE IT HAS A SHAPE. A grid triangle wholly
       under a butte, or flat (out past the dune field, on a road's or the
       town's bench), is left out: the plate under it (never carved, see
       dressErg) is the same sand there, so the erg's own outline is the dune
       field's and not its tiles'. yAt(v): the height of grid vertex v. */
    function ergIndexFor(g0, h0, yAt) {
      const base = ergIndex(GSEG_X, GSEG_Z);
      const x0 = MINX + g0 * STEP_X, z0 = MINZ + h0 * STEP_Z;
      const x1 = x0 + GSEG_X * STEP_X, z1 = z0 + GSEG_Z * STEP_Z;
      const near = BUTTE_BOX.filter(function (b) { return b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1; });
      const drop = new Uint8Array((GSEG_X + 1) * (GSEG_Z + 1));
      let any = false;
      for (let row = 0, v = 0; row <= GSEG_Z; row++) {
        const z = z0 + row * STEP_Z;
        for (let col = 0; col <= GSEG_X; col++, v++) {
          if (yAt(v) < ERG_FLAT_Y) { drop[v] = 1; any = true; continue; }
          const x = x0 + col * STEP_X;
          for (let k = 0; k < near.length; k++) {
            const b = near[k];
            if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
            if (mesaD(b.i, x, z) < ERG_HIDE_D) { drop[v] = 1; any = true; break; }
          }
        }
      }
      if (!any) return base.clone();   // own copy: a freed tile disposes its index buffer
      const src = base.array, kept = new src.constructor(src.length);
      let n = 0;
      for (let t = 0; t < src.length; t += 3) {
        const a = src[t], b = src[t + 1], c = src[t + 2];
        if (drop[a] && drop[b] && drop[c]) continue;
        kept[n++] = a; kept[n++] = b; kept[n++] = c;
      }
      return new THREE.BufferAttribute(kept.slice(0, Math.max(3, n)), 1);
    }
    // the rings, in d: the centre, the cap, the brink, the sheer band, the
    // ledge, the broken slope and the talus apron out to the rim
    function butteRings(i) {
      const m = MESAS[i], band = mesaBand(m), c0 = 0.86 - band;
      const R = [0, c0 * 0.3, c0 * 0.58, c0 * 0.8, c0 * 0.93, c0];
      for (let k = 1; k <= 8; k++) R.push(c0 + band * k / 8);
      R.push(0.89, 0.92, 0.945, 0.97, 1.0);
      // the apron at about the erg's own 7 m spacing, so where a dune runs
      // over the butte's foot it is drawn as finely as the dune beside it
      const nA = Math.max(6, Math.ceil((MESA_RIM - 1.0) * (m.w + m.d) * 0.25 / 7));
      for (let k = 1; k <= nA; k++) R.push(1.0 + (MESA_RIM - 1.0) * k / nA);
      return R;
    }
    // where ring d meets bearing th: r solved against the outline's wander
    // (d grows along every bearing, so the answer is one point and the
    // rings never cross)
    function butteRingPoint(i, d, th, out) {
      const m = MESAS[i], lobe = mesaLobe(i, th), c = Math.cos(th), s = Math.sin(th);
      let r = d * lobe, x = m.x, z = m.z;
      for (let it = 0; it < 7; it++) {
        x = m.x + r * c * m.w * 0.5; z = m.z + r * s * m.d * 0.5;
        r = Math.max(0, d - mesaWander(i, x, z)) * lobe;
      }
      out.x = m.x + r * c * m.w * 0.5; out.z = m.z + r * s * m.d * 0.5;
      return out;
    }
    const BUTTE_CAP = new THREE.Color(0xa9744f), BUTTE_BRINK = new THREE.Color(0x7a4b36);
    const BUTTE_RED = new THREE.Color(0x9c5d3e), BUTTE_PALE = new THREE.Color(0xbd8a62), BUTTE_DARK = new THREE.Color(0x744634);
    const BUTTE_LEDGE = new THREE.Color(0xa97352), BUTTE_SLOPE = new THREE.Color(0x8c5539), BUTTE_TALUS = new THREE.Color(0x9a6a4c);
    const _bc = new THREE.Color(), _bs = new THREE.Color();
    // rock by zone, in beds ~3.4 m thick (each its own shade of red, pale or
    // dark), varnish streaks down the sheer band, the talus going to sand
    function butteColor(i, d, y, x, z, arc, n, out) {
      const m = MESAS[i], band = mesaBand(m), c0 = 0.86 - band;
      const n2 = CBZ.noise2 || function () { return 0.5; };
      const bedK = Math.floor(y / 3.4 + i * 0.37);
      const bh = CBZ.hash01 ? CBZ.hash01(bedK, i, 0x3e61) : 0.5;
      const bed = bh < 0.22 ? BUTTE_DARK : (bh > 0.62 ? BUTTE_PALE : BUTTE_RED);
      if (d < c0) {
        out.copy(BUTTE_CAP).multiplyScalar(0.94 + 0.12 * n2(x, z, 23, 0x3e62));
        out.lerp(BUTTE_BRINK, smooth01((d - (c0 - 0.06)) / 0.06) * 0.55);
      } else if (d < 0.86) {
        // the sheer band: the beds, and dark varnish run down it in streaks
        out.copy(bed);
        const streak = n2(arc, 0, 7, 0x3e63);
        out.lerp(BUTTE_DARK, smooth01((streak - 0.45) / 0.3) * 0.45 * smooth01((d - c0) / (band * 0.4)));
      } else if (d < 0.92) {
        out.copy(BUTTE_LEDGE).lerp(bed, 0.3);
      } else if (d < 1.0) {
        out.copy(BUTTE_SLOPE).lerp(bed, 0.45);
      } else {
        out.copy(BUTTE_TALUS).lerp(bed, 0.2 * (1 - smooth01((d - 1.0) / 0.2)));
      }
      // the apron runs out into the sand, and where a dune has climbed over
      // the butte's foot it is sand whatever the rock under it
      ergVertexColor(x, z, y, n, _bs);
      const mesaH = mesaProfile(i, d, x, z);
      const sandW = Math.max(Math.pow(smooth01((d - 1.0) / (MESA_RIM - 1.0)), 0.8), smooth01((y - mesaH - 0.3) / 1.5));
      out.lerp(_bs, sandW);
      return out;
    }
    let _butteMat = null;
    // A butte's vertices, once: the mesh draws a copy, the ground reads these
    // (a drawn copy may be compacted or freed by the streamer; these stay).
    const _butteGeo = [];
    function butteGeom(i) {
      if (_butteGeo[i]) return _butteGeo[i];
      const m = MESAS[i], R = butteRings(i), NR = R.length;
      const NA = Math.max(96, Math.min(192, Math.round(2 * Math.PI * 0.86 * (m.w + m.d) * 0.25 / 4.5)));
      const nv = 1 + (NR - 1) * NA;
      const P = new Float32Array(nv * 3), RHO = new Float32Array(nv);
      const pt = { x: 0, z: 0 };
      // the centre, then ring by ring
      P[0] = m.x; P[1] = desertHeightAt(m.x, m.z); P[2] = m.z;
      for (let k = 1; k < NR; k++) {
        for (let j = 0; j < NA; j++) {
          const v = 1 + (k - 1) * NA + j, th = j / NA * Math.PI * 2;
          butteRingPoint(i, R[k], th, pt);
          P[v * 3] = pt.x; P[v * 3 + 2] = pt.z;
          // the outer apron eases onto the erg's own triangles: the rim lies
          // exactly on them, so the two meshes meet with no step
          const fine = desertHeightAt(pt.x, pt.z), wE = smooth01((R[k] - 1.3) / (MESA_RIM - 1.3));
          P[v * 3 + 1] = wE <= 0 ? fine : fine + (ergLatticeAt(pt.x, pt.z) - fine) * wE;
          RHO[v] = Math.hypot((pt.x - m.x) / (m.w * 0.5), (pt.z - m.z) / (m.d * 0.5));
        }
      }
      return (_butteGeo[i] = { R: R, NR: NR, NA: NA, nv: nv, P: P, RHO: RHO });
    }
    // the height of the drawn triangle under (x, z), or -Infinity off the
    // mesh. The rings sit on bearings out of the centre (in the butte's own
    // stretched frame), so the bearing names the wedge and the radius the ring.
    function _butteTri(P, a, b, c, x, z) {
      const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (!(Math.abs(d) > 1e-12)) return -Infinity;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      if (l1 < -1e-6) return -Infinity;
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (l2 < -1e-6 || l1 + l2 > 1 + 1e-6) return -Infinity;
      return l1 * P[a * 3 + 1] + l2 * P[b * 3 + 1] + (1 - l1 - l2) * P[c * 3 + 1];
    }
    function butteHeightAt(i, x, z) {
      const g = butteGeom(i), m = MESAS[i], P = g.P, NA = g.NA, NR = g.NR, RHO = g.RHO;
      const u = (x - m.x) / (m.w * 0.5), w = (z - m.z) / (m.d * 0.5);
      let th = Math.atan2(w, u); if (th < 0) th += Math.PI * 2;
      const j = Math.min(NA - 1, Math.floor(th / (Math.PI * 2) * NA)), j1 = (j + 1) % NA;
      let h = _butteTri(P, 0, 1 + j1, 1 + j, x, z);                 // the centre fan
      if (h > -Infinity) return h;
      // the ring just inside the point on this bearing, then its neighbours
      const rho = Math.hypot(u, w);
      let lo = 1, hi = NR - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (RHO[1 + (mid - 1) * NA + j] <= rho) lo = mid; else hi = mid - 1; }
      for (let q = 0; q < NR - 2; q++) {
        const k = q === 0 ? lo : (q & 1 ? lo - ((q + 1) >> 1) : lo + (q >> 1));
        if (k < 1 || k > NR - 2) continue;
        const a0 = 1 + (k - 1) * NA, b0 = 1 + k * NA;
        const a = a0 + j, b = a0 + j1, c = b0 + j, d = b0 + j1;
        h = _butteTri(P, a, b, d, x, z); if (h > -Infinity) return h;
        h = _butteTri(P, a, d, c, x, z); if (h > -Infinity) return h;
        if (q >= 4) break;                                          // a wedge is never far off
      }
      return -Infinity;
    }
    function buildButte(i) {
      const m = MESAS[i], G = butteGeom(i), R = G.R, NR = G.NR, NA = G.NA, nv = G.nv;
      const P = G.P.slice(), U = new Float32Array(nv * 2), C = new Float32Array(nv * 3);
      const D = new Float32Array(nv), ARC = new Float32Array(nv);
      const perim = 2 * Math.PI * (m.w + m.d) * 0.25;
      D[0] = 0;
      for (let k = 1; k < NR; k++) {
        for (let j = 0; j < NA; j++) {
          const v = 1 + (k - 1) * NA + j, th = j / NA * Math.PI * 2;
          D[v] = R[k]; ARC[v] = th / (Math.PI * 2) * perim;
        }
      }
      for (let v = 0; v < nv; v++) { U[v * 2] = (P[v * 3] - MINX) / (HX * 2); U[v * 2 + 1] = 1 - (P[v * 3 + 2] - MINZ) / (HZ * 2); }
      const idx = [];
      for (let j = 0; j < NA; j++) idx.push(0, 1 + (j + 1) % NA, 1 + j);
      for (let k = 1; k < NR - 1; k++) {
        const a0 = 1 + (k - 1) * NA, b0 = 1 + k * NA;
        for (let j = 0; j < NA; j++) {
          const j1 = (j + 1) % NA;
          const a = a0 + j, b = a0 + j1, c = b0 + j, d = b0 + j1;
          idx.push(a, b, d, a, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
      geo.computeVertexNormals();
      // the rim's normal is the erg's (a central difference on its grid), so
      // the light does not change where the two meshes meet
      const N = geo.attributes.normal;
      for (let j = 0; j < NA; j++) {
        const v = 1 + (NR - 2) * NA + j, x = P[v * 3], z = P[v * 3 + 2];
        ergN.set(-(ergLatticeAt(x + STEP_X, z) - ergLatticeAt(x - STEP_X, z)) / (2 * STEP_X), 1,
                 -(ergLatticeAt(x, z + STEP_Z) - ergLatticeAt(x, z - STEP_Z)) / (2 * STEP_Z)).normalize();
        N.setXYZ(v, ergN.x, ergN.y, ergN.z);
      }
      for (let v = 0; v < nv; v++) {
        ergN.set(N.getX(v), N.getY(v), N.getZ(v));
        butteColor(i, D[v], P[v * 3 + 1], P[v * 3], P[v * 3 + 2], ARC[v], ergN, _bc);
        C[v * 3] = _bc.r; C[v * 3 + 1] = _bc.g; C[v * 3 + 2] = _bc.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
      geo.computeBoundingSphere();
      if (!_butteMat) {
        // the erg's own material (same sand sheet, same light), drawn in front
        // of the erg where the two coincide at the rim
        _butteMat = duneMat.clone();
        _butteMat.polygonOffset = true; _butteMat.polygonOffsetFactor = -1; _butteMat.polygonOffsetUnits = -2;
      }
      const mesh = new THREE.Mesh(geo, _butteMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.userData.terrain = true; mesh.userData.worldSurface = true; mesh.userData.realGround = true;
      mesh.name = "saltlands-butte-" + i;
      root.add(mesh);
      return mesh;
    }
    // Streamed, a butte is its own job over every erg tile it touches: it is
    // there whenever any of the ground round it is.
    function scheduleButtes(streamed) {
      const T = ERG_TILES, TW = HX * 2 / T, TD = HZ * 2 / T;
      for (let i = 0; i < MESAS.length; i++) {
        if (!streamed) { buildButte(i); continue; }
        const b = BUTTE_BOX[i];
        const ti0 = Math.max(0, Math.floor((b.minX - MINX) / TW)), ti1 = Math.min(T - 1, Math.floor((b.maxX - MINX) / TW));
        const tj0 = Math.max(0, Math.floor((b.minZ - MINZ) / TD)), tj1 = Math.min(T - 1, Math.floor((b.maxZ - MINZ) / TD));
        const rect = { minX: MINX + ti0 * TW, maxX: MINX + (ti1 + 1) * TW, minZ: MINZ + tj0 * TD, maxZ: MINZ + (tj1 + 1) * TD };
        CBZ.sliceAt(rect, (function (k) { return function () { buildButte(k); }; })(i), { name: "desert butte " + i });
      }
    }
    const ERG_STREAM = !!(TILED && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt && CFG.DESERT_TILE_STREAM !== false);
    const ergMeshes = TILED ? buildErgTiles() : buildErgSinglePlane();
    for (let mi = 0; mi < ergMeshes.length; mi++) dressErg(ergMeshes[mi], mi, ergMeshes.length);
    if (TILED) scheduleButtes(ERG_STREAM);
    if (CFG.DESERT_TERRAIN_V2 !== false && CBZ.registerCityGroundHeight) {
      CBZ.registerCityGroundHeight(ergSurfaceAt, { name: "Saltlands dunes and mesas", biome: "desert" });
      CBZ.desertTerrainHeightAt = desertHeightAt;
      CBZ.desertTerrainNormalAt = desertNormalAt;
      // Read-only component probes keep screenshot/physics QA honest: a dune
      // camera can deliberately inspect the erg instead of accidentally
      // selecting a mesa talus and declaring the whole biome good.
      CBZ.desertDuneHeightAt = desertDuneHeightAt;
      CBZ.desertMesaHeightAt = desertMesaHeightAt;
      CBZ.desertPlateTint = desertPlateTint;
    }
    // wind-streak patches (two tones, two merged meshes — 2 draw calls)
    const patchDk = [], patchPale = [];
    for (let i = 0; i < (CFG.DESERT_TERRAIN_V2 !== false ? 0 : 90); i++) {
      const x = rr(MINX + 20, MAXX - 20), z = rr(MINZ + 20, MAXZ - 20);
      const w = rr(10, 34), d = rr(8, 26);
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2); g.rotateY(rng() * Math.PI);
      g.translate(x, 0.03, z);
      (rng() < 0.5 ? patchDk : patchPale).push(g);
    }
    mergeAdd(patchDk, cmat(SAND_DK), { receive: true });
    mergeAdd(patchPale, cmat(SAND_PALE), { receive: true });


    // =====================================================================
    //  2) DUNES — low rolling mounds you walk OVER visually (no colliders).
    //     One merged mesh of squashed low-poly spheres (icosa, flat-tan).
    //     A pale crest cap mesh on top for the sun-hit ridge read.
    // =====================================================================
    const duneGeoms = [], crestGeoms = [];
    for (let i = 0; i < (CFG.DESERT_TERRAIN_V2 !== false ? 0 : 180); i++) {   // legacy prop dunes only
      const x = rr(MINX + 14, MAXX - 14), z = rr(MINZ + 14, MAXZ - 14);
      const r = rr(7, 22), h = rr(1.0, 3.0);
      const stretch = rr(0.7, 1.3), turn = rng() * Math.PI;
      // Dunes are terrain, but they are still real geometry with a 1-3m
      // height. Letting one spawn under a road or building made the world
      // look like a pile of independent props. Reserve each accepted dome so
      // neither later dunes nor later props can stack through it.
      const footprint = r * Math.max(1, stretch) + 4;
      if (!openNature(x, z, footprint)) continue;
      const g = new THREE.SphereGeometry(r, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
      g.scale(1, h / r, stretch);
      g.rotateY(turn);
      g.translate(x, 0.0, z);
      duneGeoms.push(g);
      // a thin pale skullcap riding the crest
      const c = new THREE.SphereGeometry(r * 0.6, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.5);
      c.scale(1, (h * 0.9) / (r * 0.6), 0.9);
      c.translate(x, h * 0.18, z);
      crestGeoms.push(c);
      // Claim the accepted terrain footprint after geometry generation so
      // later cactus/rock passes cannot be planted halfway inside a mound.
      if (layout) layout.reserveCircle("desert:dune:" + i, x, z, footprint);
    }
    mergeAdd(duneGeoms, cmat(SAND), { receive: true });
    mergeAdd(crestGeoms, cmat(SAND_PALE), { receive: true });

    // =====================================================================
    //  3) DRY RIVERBED — a meandering darker channel of overlapping flat
    //     lobes (cracked-mud read), ONE merged mesh. Cuts NW→SE so the
    //     highway can later cross it for a "bridge over a dead river" beat.
    // =====================================================================
    const riverGeoms = [];
    let rxz = { x: MINX + 60, z: MINZ + 40 };
    for (let i = 0; i < (CFG.DESERT_TERRAIN_V2 !== false ? 0 : 30); i++) {
      const g = new THREE.CircleGeometry(rr(5, 9), 8);
      g.rotateX(-Math.PI / 2);
      g.translate(rxz.x, 0.035, rxz.z);
      riverGeoms.push(g);
      rxz.x += rr(14, 22); rxz.z += rr(2, 16);
      if (rxz.x > MAXX - 40) break;
    }
    mergeAdd(riverGeoms, cmat(SAND_DK), { receive: true });

    // Register the lightweight desert highway road record eagerly for the map
    // and traffic graph even when 3D desert details stream in lazily on mobile.
    let mainStreet = null;
    const _desertRoadMin = TOWN_SPINE_MIN, _desertRoadMax = MAXX - 4;
    const _desertSpineRuns = HAS_TOWN ? [[TOWN_SPINE_MAX, _desertRoadMax]] : [[_desertRoadMin, _desertRoadMax]];
    if (CBZ.buildHighway && city.roads) {
      for (const run of _desertSpineRuns) {
        if (run[1] - run[0] < 1) continue;
        const a = run[0] === _desertRoadMin ? _desertRoadMin : run[0];
        city.roads.push({ x: (a + run[1]) / 2, z: HWY_Z, vertical: false, len: run[1] - a,
          district: "highway", w: SPINE_W, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "desert" });
      }
      /* MAIN STREET BEFORE THE TOWN IS BUILT. Dry Gulch writes its own street into the
         network when it is built, and a phone builds it when somebody comes near: until
         then the one road through the basin had a hole of 240 m in it, for traffic, for
         the map's route and for an army. This stands in for it and goes when it comes. */
      if (HAS_TOWN) city.roads.push(mainStreet = { x: (TOWN_SPINE_MIN + TOWN_SPINE_MAX) / 2, z: HWY_Z, vertical: false, len: TOWN_SPINE_MAX - TOWN_SPINE_MIN,
        district: "highway", w: SPINE_W, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "desert", standIn: true });
    }

    const buildDesertDetails = function () {
    if (CFG.DESERT_CACTI !== false) {
    // =====================================================================
    //  4) SAGUARO CACTI — instanced. Trunks (tall thin cylinders) in ONE
    //     InstancedMesh; arms (short cylinders, elbowed) in another. Shared
    //     cmat green. Trunks get a thin collider (you can't walk through a
    //     saguaro). Kept away from the highway corridor + buildings later.
    // =====================================================================
    const cactusSpots = [];
    for (let i = 0; i < 90 * SCAT; i++) {
      const x = rr(MINX + 18, MAXX - 18), z = rr(MINZ + 18, MAXZ - 18);
      const h = rr(2.6, 5.2), arms = (rng() < 0.7 ? 1 : 0) + (rng() < 0.4 ? 1 : 0);   // draw rng FIRST (determinism)
      if (inTown(x, z) || !claimNature(x, z, 1.15)) continue;                           // no saguaros in streets, roads, or future landmarks
      cactusSpots.push({ x, z, h, arms });
    }
    const trunkGeo = saguaroTrunk();
    const trunkIM = new THREE.InstancedMesh(trunkGeo, saguaroMaterial(CACTUS), cactusSpots.length);
    trunkIM.castShadow = true; trunkIM.receiveShadow = true;
    let armCount = 0; cactusSpots.forEach(c => armCount += c.arms);
    const armGeo = saguaroArm();
    const armIM = new THREE.InstancedMesh(armGeo, saguaroMaterial(CACTUS), Math.max(1, armCount));
    armIM.castShadow = true;
    // TREES_V2 (config.js): the saguaro base sat at EXACTLY the centre dune
    // sample (the downhill edge floated on dune slopes) and both arms hung on
    // the world ±x axis with a ~0.1 overlap that tilt nearly consumed. V2
    // seats the trunk below the LOWEST footprint sample, hangs each arm on a
    // hash01 radial angle (deterministic variety, ZERO new rng draws — the
    // rr()/rng() sequence below is byte-identical) at a 0.42 offset so the
    // arm root is buried in the trunk, and registers every cactus with
    // world/treeaudit.js. Same 2 InstancedMeshes.
    const TREES2 = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeRegisterTree);
    if (TREES2 && CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("desert");
    const ctbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(trunkGeo) : null;
    const cabb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(armGeo) : null;
    let ti = 0, ai = 0;
    cactusSpots.forEach(c => {
      const gy = CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(c.x, c.z) : 0;
      const yaw = rng() * Math.PI;                    // drawn HERE like before (stream order)
      // a saguaro does not grow on the buttes' cliffs and caprock: its draws
      // are taken (the stream is the town's too) and it is simply not drawn
      const onRock = desertMesaHeightAt(c.x, c.z) > 2.5 || inHollow(c.x, c.z);   // (nor in somebody's camp)
      let seatRef = gy, parts = null;
      if (TREES2) {
        const oracle = CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt : function () { return 0; };
        const gu = CBZ.treeGroundUnder(oracle, c.x, c.z, 0.6);
        seatRef = Math.min(gy, gu.min);
        const seatY = seatRef - 0.25, top = gy + c.h;
        dummy.position.set(c.x, (seatY + top) / 2, c.z);
        dummy.scale.set(1, top - seatY, 1); dummy.rotation.set(0, yaw, 0);
      } else {
        dummy.position.set(c.x, gy + c.h / 2, c.z);
        dummy.scale.set(1, c.h, 1); dummy.rotation.set(0, yaw, 0);
      }
      if (onRock) dummy.scale.set(0, 0, 0);
      dummy.updateMatrix(); trunkIM.setMatrixAt(ti++, dummy.matrix);
      if (TREES2 && ctbb && !onRock) {
        parts = [];
        CBZ.treeAabbPush(parts, dummy.matrix, ctbb.min.x, ctbb.min.y, ctbb.min.z, ctbb.max.x, ctbb.max.y, ctbb.max.z);
      }
      for (let a = 0; a < c.arms; a++) {
        const side = a === 0 ? 1 : -1;
        const ay = c.h * rr(0.45, 0.62);
        const len = c.h * rr(0.3, 0.45);
        if (TREES2) {
          // arm hangs at a deterministic radial angle, root buried in the trunk
          const ang = (CBZ.hash01 ? CBZ.hash01(c.x, c.z, 9102 + a) : (side + 1) * 0.25) * Math.PI * 2;
          dummy.position.set(c.x + Math.cos(ang) * 0.42, gy + ay + len / 2, c.z + Math.sin(ang) * 0.42);
          dummy.scale.set(1, len, 1); dummy.rotation.set(0, -ang, 0.15);
        } else {
          // vertical arm offset to the side (low-poly elbow read)
          dummy.position.set(c.x + side * 0.5, gy + ay + len / 2, c.z);
          dummy.scale.set(1, len, 1); dummy.rotation.set(0, 0, side * 0.15);
        }
        if (onRock) dummy.scale.set(0, 0, 0);
        dummy.updateMatrix(); armIM.setMatrixAt(ai++, dummy.matrix);
        if (parts && cabb) CBZ.treeAabbPush(parts, dummy.matrix, cabb.min.x, cabb.min.y, cabb.min.z, cabb.max.x, cabb.max.y, cabb.max.z);
      }
      if (onRock) return;
      if (parts) CBZ.treeRegisterTree("desert", seatRef, parts);
      solid(c.x, c.z, 0.7, 0.7, c.h);
    });
    trunkIM.instanceMatrix.needsUpdate = true; armIM.instanceMatrix.needsUpdate = true;
    trunkIM.matrixAutoUpdate = false; armIM.matrixAutoUpdate = false;
    // scenery: never parked by the streamer, dealt into culled cells (core/sight.js)
    trunkIM.userData.sceneryScale = armIM.userData.sceneryScale = true;
    root.add(trunkIM); if (armCount) root.add(armIM);
    } // DESERT_CACTI

    if (CFG.DESERT_PROP_SCATTER === true) {
    // =====================================================================
    //  5) BOULDER FIELDS — REMOVED BY OWNER ORDER ("the desert region little
    //     gray rocks are removed entirely"), behind DESERT_ROCK_SCATTER.
    //
    //     THE RNG DRAWS STAY. Every candidate is still drawn and every
    //     accepted one still consumes its five transform draws, because this
    //     is a SHARED seeded stream: deleting the loop would re-deal every
    //     scrub, tumbleweed and bone in the basin for no reason connected to
    //     the owner's ask. The claims stay too, so the rest of the scatter
    //     keeps the spacing it was laid out with. What goes is the geometry
    //     and the colliders — which is what "removed entirely" means to a
    //     player. Flip the flag true and the field returns byte for byte.
    // =====================================================================
    const ROCKS = CFG.DESERT_ROCK_SCATTER === true;
    const boulders = [];
    for (let i = 0; i < 140 * SCAT; i++) {
      const x = rr(MINX + 12, MAXX - 12), z = rr(MINZ + 12, MAXZ - 12);
      const s = rr(0.5, 3.4);                       // draw rng FIRST (determinism)
      if (inTown(x, z) || !claimNature(x, z, Math.max(0.8, s * 0.8))) continue; // no boulders on authored space or each other
      boulders.push({ x, z, s });
    }
    const rockGeo = ROCKS ? new THREE.IcosahedronGeometry(1, 0) : null;
    const rockIM = ROCKS ? new THREE.InstancedMesh(rockGeo, cmat(ROCK_GREY), boulders.length) : null;
    if (rockIM) { rockIM.castShadow = true; rockIM.receiveShadow = true; }
    boulders.forEach((b, i) => {
      dummy.position.set(b.x, (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(b.x, b.z) : 0) + b.s * 0.4, b.z);
      dummy.scale.set(b.s, b.s * rr(0.6, 0.9), b.s * rr(0.8, 1.2));
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      if (!rockIM) return;                          // rng consumed, geometry skipped
      dummy.updateMatrix(); rockIM.setMatrixAt(i, dummy.matrix);
      if (b.s > 2.2) solid(b.x, b.z, b.s * 1.4, b.s * 1.4, b.s);
    });
    if (rockIM) {
      rockIM.instanceMatrix.needsUpdate = true; rockIM.matrixAutoUpdate = false; rockIM.userData.sceneryScale = true;
      root.add(rockIM);
    }
    // published as CBZ.desertRockScatterCount: 0 is the owner's answer.
    CBZ.desertRockScatterCount = ROCKS ? boulders.length : 0;

    // =====================================================================
    //  5b) FRACTURED ROCK CLUSTERS (world/rockscliffs.js) — a handful of
    //      chipped-boulder clusters ringing Dry Gulch's outskirts. WHY a
    //      second rock system's OUTPUT here instead of the icosa boulders
    //      above: the plain-icosa field (5) is deliberately smooth basin
    //      clutter (cheap, thousands of candidates); these few clusters use
    //      the SAME shared scrape geometry the mountain backdrop uses (one
    //      system, not two), just re-skinned smaller/paler for desert rock
    //      vs mountain granite (a palette+scale call, per the task — no new
    //      rock system). Candidates are drawn in a ring just outside the
    //      TOWN rect so they read as "the rock the town got built next to,"
    //      not scattered randomly across the whole basin. Ground here is
    //      flat (y=0 basin, no terrain relief in this biome) so the slope
    //      test always passes — the exclusion still runs (defensive, keeps
    //      the same code path terrain.js uses) but never rejects on this
    //      flat basin; it exists so a future sloped desert edge inherits the
    //      same angle-of-repose safety for free.
    // =====================================================================
    //      REMOVED WITH (5) under DESERT_ROCK_SCATTER — same owner order, and
    //      these are the same grey stone. Skipping the whole block costs this
    //      biome's stream nothing: scatterRocks runs on its OWN seed
    //      (0x5dec7 ^ 0x2222), so the only side effect dropped is the handful
    //      of layout claims it made around Dry Gulch.
    if (CBZ.scatterRocks && ROCKS) {
      function pickTownOutskirt(r) {
        // Ring around the town rect, biased just outside its edge. Unlike the
        // old helper, it also obeys the shared layout so these final rocks
        // cannot cut through the highway, a cactus/boulder claim, or a future
        // landmark that happens to sit on the town's outskirts.
        for (let attempt = 0; attempt < 10; attempt++) {
          const ang = r() * Math.PI * 2;
          const ringR = Math.max(TOWN_HX, TOWN_HZ) + 30 + r() * 60;
          const x = TOWN_CX + Math.cos(ang) * ringR;
          const z = TOWN_CZ + Math.sin(ang) * ringR;
          if (claimNature(x, z, 2.2)) return { x, z };
        }
        return null;
      }
      CBZ.scatterRocks(root, {
        count: 22,
        pick: pickTownOutskirt,
        heightAt: CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt : function () { return 0; },
        normalAt: CFG.DESERT_TERRAIN_V2 !== false ? desertNormalAt : function (x, z, out) { return out.set(0, 1, 0); },
        repeatAngleDeg: 38,
        minSize: 0.6, maxSize: 1.8,                  // desert-scale clusters — smaller than mountain boulders
        baseRadius: 1, detail: 0,                    // cheaper/lower-poly than the mountain rock (desert reads small anyway)
        variants: 2,
        colorHex: ROCK_GREY,                          // desert rock palette, not mountain granite
        seed: 0x5dec7 ^ 0x2222,
        solidMin: 1.1,                                // the cluster-scale ones only; pebbles stay free
      });
    }

    // =====================================================================
    //  6) DEAD SCRUB + TUMBLEWEEDS — instanced. Scrub = a small dome of
    //     thin crossed quads (one icosa, flat-shaded olive). Tumbleweeds =
    //     pale wireframe-ish spheres. Both ONE InstancedMesh each. No
    //     colliders (you brush right through dry brush).
    // =====================================================================
    const scrubGeo = new THREE.IcosahedronGeometry(0.6, 0);
    const scrubIM = new THREE.InstancedMesh(scrubGeo, cmat(SCRUB), 110 * SCAT);
    for (let i = 0; i < 110 * SCAT; i++) {
      const sx = rr(MINX + 8, MAXX - 8), sz = rr(MINZ + 8, MAXZ - 8);
      const s = rr(0.5, 1.3); const rot = rng() * Math.PI;       // draw rng FIRST
      // Keep the instance count/rng stream stable, but hide any candidate that
      // lands on a shared protected footprint or one of the solid natural
      // claims above. This clears roads and landmark yards as well as town lots.
      dummy.position.set(sx, (inTown(sx, sz) || inHollow(sx, sz) || !openNature(sx, sz, s * 0.7)) ? -50 : (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(sx, sz) : 0) + 0.3, sz);
      dummy.scale.set(s, s * 0.7, s); dummy.rotation.set(0, rot, 0);
      dummy.updateMatrix(); scrubIM.setMatrixAt(i, dummy.matrix);
    }
    scrubIM.instanceMatrix.needsUpdate = true; scrubIM.matrixAutoUpdate = false; scrubIM.userData.sceneryScale = true;
    scrubIM.castShadow = false; root.add(scrubIM);

    const tumbleGeo = new THREE.IcosahedronGeometry(0.7, 1);
    const tumbleIM = new THREE.InstancedMesh(tumbleGeo, cmat(TUMBLE), 24 * SCAT);
    for (let i = 0; i < 24 * SCAT; i++) {
      const tx = rr(MINX + 10, MAXX - 10), tz = rr(MINZ + 10, MAXZ - 10);
      const s = rr(0.6, 1.1); const rx = rng() * Math.PI, ry = rng() * Math.PI, rz = rng() * Math.PI;   // draw rng FIRST
      dummy.position.set(tx, (inTown(tx, tz) || !openNature(tx, tz, s * 0.8)) ? -50 : (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(tx, tz) : 0) + 0.6, tz);
      dummy.scale.set(s, s, s); dummy.rotation.set(rx, ry, rz);
      dummy.updateMatrix(); tumbleIM.setMatrixAt(i, dummy.matrix);
    }
    tumbleIM.instanceMatrix.needsUpdate = true; tumbleIM.matrixAutoUpdate = false; tumbleIM.userData.sceneryScale = true;
    root.add(tumbleIM);

    // =====================================================================
    //  7) BLEACHED BONES — instanced thin ribs/skull bits, ONE InstancedMesh.
    //     WHY: the desert KILLS. A sun-bleached ribcage half-buried in sand
    //     is the cheapest honest signal that "things die out here" — sets
    //     the stakes before you've even run dry. Clustered into a couple of
    //     "carcass" sites, not sprinkled evenly.
    // =====================================================================
    const boneGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5);
    const boneIM = new THREE.InstancedMesh(boneGeo, cmat(BONE), 30);
    let bi = 0;
    const carcasses = [{ x: rr(MINX + 60, CX), z: rr(MINZ + 40, CZ) }, { x: rr(CX, MAXX - 60), z: rr(CZ, MAXZ - 40) }];
    carcasses.forEach(c => {
      for (let r = 0; r < 7 && bi < 30; r++) {           // a curved row of ribs
        const bx = c.x + r * 0.4 - 1.4, bz = c.z + Math.sin(r) * 0.2;
        dummy.position.set(bx, (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(bx, bz) : 0) + 0.1, bz);
        dummy.scale.set(1, rr(0.8, 1.4), 1);
        dummy.rotation.set(0, 0, 1.1 + Math.sin(r) * 0.15);
        dummy.updateMatrix(); boneIM.setMatrixAt(bi++, dummy.matrix);
      }
      if (bi < 30) {                                       // a long spine bone
        dummy.position.set(c.x - 2.2, (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(c.x - 2.2, c.z) : 0) + 0.1, c.z); dummy.scale.set(1.2, 2.4, 1.2);
        dummy.rotation.set(0, 0, Math.PI / 2); dummy.updateMatrix();
        boneIM.setMatrixAt(bi++, dummy.matrix);
      }
    });
    for (; bi < 30; bi++) {                                // a few lone scattered bones
      const bx = rr(MINX + 20, MAXX - 20), bz = rr(MINZ + 20, MAXZ - 20);
      dummy.position.set(bx, (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(bx, bz) : 0) + 0.08, bz);
      dummy.scale.set(1, rr(0.5, 1.0), 1); dummy.rotation.set(0, rng() * Math.PI, Math.PI / 2);
      dummy.updateMatrix(); boneIM.setMatrixAt(bi, dummy.matrix);
    }
    boneIM.instanceMatrix.needsUpdate = true; boneIM.matrixAutoUpdate = false; boneIM.userData.sceneryScale = true;
    boneIM.castShadow = false; root.add(boneIM);
    } // DESERT_PROP_SCATTER

    // (8: the buttes are ground, built with the erg: see THE BUTTES, EACH ITS OWN GROUND)

    // =====================================================================
    //  9) THE DESERT HIGHWAY EAST OF TOWN — the SPINE the motel and the
    //     Overseas Highway hang off, from Dry Gulch's last street out to the
    //     basin's far rim, laid by the shared highway kit. West of the town
    //     the road is the plan's Saltlands Highway (city/highwaynet.js), which
    //     comes in on a diagonal now. (The plane-and-dashes road this file
    //     drew when the kit was absent, and the telephone poles it strung
    //     along the old ruled line across the whole basin, are gone: the kit
    //     is always there, and no road follows that line any more.)
    // =====================================================================
    const spineRuns = HAS_TOWN ? [[TOWN_SPINE_MAX, MAXX - 4]] : [[TOWN_SPINE_MIN, MAXX - 4]];
    if (CBZ.buildHighway) {
      for (const run of spineRuns) {
        if (run[1] - run[0] < 1) continue;
        CBZ.buildHighway(root, {
          path: [{ x: run[0], z: HWY_Z }, { x: run[1], z: HWY_Z }],
          width: SPINE_W, lanesPerDir: 1, median: false, laneW: 3.6, theme: "asphalt",
          guardrail: false, elevated: false, rng: rng, registerRoads: false,
          heightAt: CBZ.terrainHeight,
        });
      }
    }

    // =====================================================================
    // 11) LANDMARKS — the WHY anchors. Built with cityMakeBuilding so the
    //     ones that should be enterable are. Each hangs off the highway.
    // =====================================================================
    const mk = CBZ.cityMakeBuilding;
    if (mk) {
      // -- GAS STATION + DINER (the reason to drive out here: FUEL + FOOD) --
      const gx = GAS_X, gz = GAS_Z;
      if (CBZ.buildFuelStation) {
        try {
          const fs = CBZ.buildFuelStation({ parent: root, x: gx, z: gz, y: 0, rotY: 0, deck: 0.06, walkRise: 0, apron: 1.2, brand: "Saltlands Fuel", realGoods: !!CBZ.storeGoodsStation });
          if (fs) {
            const shopDef = { kind: "gas", name: "Saltlands Fuel", gas: true, retail: true };
            const sd = fs.door ? { x: fs.door.x - fs.door.nx * 3.2, z: fs.door.z - fs.door.nz * 3.2, nx: -fs.door.nx, nz: -fs.door.nz } : { x: gx, z: gz, nx: 0, nz: 1 };
            const fcLot = {
              cx: gx, cz: gz, w: 24, d: 26, kind: "gas", district: "desert",
              building: { shop: shopDef, name: "Saltlands Fuel", gas: true, fuelStation: true, door: sd, vendorSpot: fs.vendor || null, station: fs.group, stationRec: fs.stationRec },
            };
            if (fs.stationRec) fs.stationRec.lot = fcLot;
            if (CBZ.cityStationShopFloor) CBZ.cityStationShopFloor(fcLot, fs);
            if (city && city.shopLots) city.shopLots.push(fcLot);
            (CBZ.fuelForecourts = CBZ.fuelForecourts || []).push(fcLot);
          }
        } catch (e) {
          mk(root, gx, gz, 14, 11, 1, 0xded6c4, "north", { retail: true });
        }
      } else {
        mk(root, gx, gz, 14, 11, 1, 0xded6c4, "north", { retail: true });
      }
      // -- THE DINER: booths, a counter with stools, the kitchen behind its
      //    hatch, a restroom, a back door (city/outskirts_kit.js). It was an
      //    empty glass shop box. It trades as a food counter like any diner.
      let dinerRec = null;
      if (CBZ.outskirts && CBZ.outskirts.diner && CBZ.airfieldParts) {
        try { dinerRec = CBZ.outskirts.diner({ root: root, x: gx + 26, y: 0, z: gz + 2, ry: 0 }); }
        catch (e) { console.error("[desert diner]", e); dinerRec = null; }
      }
      if (dinerRec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(gx + 26, gz + 2, 16, 12);
      if (!dinerRec) mk(root, gx + 26, gz + 2, 16, 12, 1, 0xc94f3a, "north", { retail: true });
      else {
        if (CBZ.makeLabelSprite) {
          const ds = CBZ.makeLabelSprite("SALTLANDS DINER", { color: "#ffe2a8" });
          if (ds) { ds.position.set(gx + 26, 3.5 + 2.4, gz + 2 - 6 + 1.06); ds.rotation.y = Math.PI; ds.scale.set(5.3, 1.1, 1); root.add(ds); }
        }
        const dLot = {
          cx: gx + 26, cz: gz + 2, w: 16, d: 12, kind: "food", district: "desert",
          building: {
            room: { a: { x: gx + 18, z: gz - 4 }, b: { x: gx + 34, z: gz + 8 } },      // (its inside, for the night's light: systems/nightsight.js)
            name: "Saltlands Diner", sign: 0xb8272b, shop: { kind: "food", name: "Saltlands Diner", sign: 0xb8272b },
            door: { x: dinerRec.door.x, z: dinerRec.door.z, nx: 0, nz: -1 },
            vendorSpot: { x: dinerRec.vendor.x, z: dinerRec.vendor.z, face: Math.PI },
            owner: { type: "business", id: null, name: "Saltlands Diner", buyable: true, _acct: { cash: 900 } },
          },
        };
        if (city && city.shopLots) city.shopLots.push(dLot);
      }

      // -- ROADSIDE MOTEL (SHELTER: a place to hole up / lay low) ----------
      // A real motel (city/outskirts_kit.js): the office at the road-sign end,
      // nine rooms behind a covered walk, each with its door, window, wall AC,
      // bed, TV and bathroom, a stall in front of every door, the pylon sign.
      // It used to be one 40 x 12 m glass shop box with nothing inside.
      const mxr = MOTEL_X, mzr = MOTEL_Z;
      // Paved asphalt entry aprons connecting highway edge (HWY_Z + 5.5) into
      // Saltlands Fuel, Saltlands Diner, and both Roadside Motel driveway mouths
      {
        const edgeZ = HWY_Z + 5.5;
        const apronMat = cmat(0x3d3c3a).clone();
        apronMat.polygonOffset = true; apronMat.polygonOffsetFactor = -1; apronMat.polygonOffsetUnits = -2;
        const apronGeoms = [
          plane(gx, (edgeZ + (edgeZ + 2.7)) / 2, 16, 2.7, 0.045),
          plane(gx + 26, (edgeZ + (edgeZ + 5.8)) / 2, 12, 5.8, 0.045),
          plane(mxr - 12, (edgeZ + (edgeZ + 10.5)) / 2, 9, 10.5, 0.045),
          plane(mxr + 12, (edgeZ + (edgeZ + 10.5)) / 2, 9, 10.5, 0.045),
        ];
        mergeAdd(apronGeoms, apronMat, { cast: false, receive: true });
      }
      const OK = CBZ.outskirts && CBZ.outskirts.motel && CBZ.airfieldParts;
      let motelRec = null;
      if (OK) {
        try { motelRec = CBZ.outskirts.motel({ root: root, x: mxr, y: 0, z: mzr, ry: 0, sign: { x: -22, z: -10 } }); }
        catch (e) { console.error("[desert motel]", e); motelRec = null; }
      }
      if (motelRec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(mxr, mzr, 48, 26);
      if (!motelRec) {
        const shell = mk(root, mxr, mzr, 40, 12, 1, 0xd8b48a, "north", { retail: true });
        if (shell && CBZ.cityShopFront) CBZ.cityShopFront(shell, "north", 40, 12, 0x2c5f63, "Saltlands Motel", "motel");
      }
      CBZ.desertMotel = motelRec;
      if (city && city.lots) {
        city.lots.push({
          cx: mxr, cz: mzr, w: 48, d: 26, kind: "motel", district: "desert",
          building: {
            name: "Saltlands Motel",
            door: motelRec && motelRec.office && motelRec.office.door ? motelRec.office.door : { x: mxr - 20, z: mzr + 3.2, nx: 0, nz: 1 },
          },
        });
      }
      if (motelRec && CBZ.makeLabelSprite) {
        const sH = 7.2;
        const s1 = CBZ.makeLabelSprite("MOTEL", { color: "#ffd87a" });
        if (s1) { s1.position.set(mxr - 22, sH + 1.0, mzr - 10.30); s1.rotation.y = Math.PI; s1.scale.set(4.2, 1.5, 1); root.add(s1); }
        const s2 = CBZ.makeLabelSprite("MOTEL", { color: "#ffd87a" });
        if (s2) { s2.position.set(mxr - 22, sH + 1.0, mzr - 9.70); s2.scale.set(4.2, 1.5, 1); root.add(s2); }
        const s3 = CBZ.makeLabelSprite("VACANCY", { color: "#ff6b6b" });
        if (s3) { s3.position.set(mxr - 22, sH - 0.9, mzr - 10.2); s3.rotation.y = Math.PI; s3.scale.set(3.0, 0.8, 1); root.add(s3); }
        const s4 = CBZ.makeLabelSprite("OFFICE", { color: "#f4e7c2" });
        if (s4) { const p = motelRec.office.door; s4.position.set(p.x, 2.86, mzr + 0.52); s4.rotation.y = Math.PI; s4.scale.set(2.2, 0.55, 1); root.add(s4); }
      }

      // -- ABANDONED MINING OUTPOST (a relic worth poking at) --------------
      // a weathered headframe (merged A-frame timbers) + an ore shed
      // (enterable) + a derelict water tower. WHY: a played-out mine is why
      // ANYONE first cut a road into this basin — the dead source.
      const ox = CX - 230, oz = CZ + 60;
      // The mine head itself (city/outskirts_kit.js): the timber headframe over
      // the shaft, sheaves and cable to the hoist house's winding drum, the
      // ore bin, a track and ore car, the tailings. Before, the "mine" was a
      // shop shell with a parapet and nothing else (the headframe below is
      // behind the off-by-default scatter flag, and was three sticks).
      let mineRec = null;
      if (CBZ.outskirts && CBZ.outskirts.mineHead && CBZ.airfieldParts) {
        try { mineRec = CBZ.outskirts.mineHead({ root: root, x: ox, y: CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(ox, oz) : 0, z: oz, ry: 0 }); }
        catch (e) { console.error("[desert mine]", e); mineRec = null; }
      }
      if (mineRec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(ox + 6, oz, 32, 14);
      if (!mineRec) mk(root, ox + 14, oz, 10, 9, 1, 0x8a7252, "south", { retail: true });        // ore shed (enterable)
      else if (CBZ.makeLabelSprite) {
        const s = CBZ.makeLabelSprite("SALTLANDS No. 3 MINE", { color: "#f4e7c2" });
        if (s) { s.position.copy(mineRec.sign); s.rotation.y = Math.PI; s.scale.set(4.6, 1.1, 1); root.add(s); }
      }
      // 5.5 m desert dirt track from HWY_Z + 5.5 south to the Abandoned Mining Outpost
      {
        const tz0 = HWY_Z + 5.5, tz1 = CZ + 54;
        const tLen = Math.max(2, tz1 - tz0);
        const trkGeo = new THREE.PlaneGeometry(5.5, tLen, 2, 24);
        trkGeo.rotateX(-Math.PI / 2);
        const pa = trkGeo.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const wx = ox + pa.getX(i);
          const wz = (tz0 + tz1) / 2 + pa.getZ(i);
          const gy = CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(wx, wz) : 0;
          pa.setXYZ(i, wx, gy + 0.08, wz);
        }
        pa.needsUpdate = true; trkGeo.computeVertexNormals(); trkGeo.computeBoundingSphere();
        const trkMat = cmat(0x9b8258).clone();
        trkMat.polygonOffset = true; trkMat.polygonOffsetFactor = -2; trkMat.polygonOffsetUnits = -2;
        const trkMesh = new THREE.Mesh(trkGeo, trkMat);
        trkMesh.name = "desert-mine-track";
        if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(function (x, z) { return (CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(x, z) : 0) + 0.08; }, { name: "mine track", minX: ox - 2.75, maxX: ox + 2.75, minZ: tz0, maxZ: tz1 });
        trkMesh.receiveShadow = true;
        root.add(trkMesh);
        if (city && city.roads) {
          city.roads.push({
            x: ox, z: (tz0 + tz1) / 2, vertical: true, len: tLen,
            district: "desert", w: 5.5, lanesPerDir: 1, laneW: 2.75,
            rural: true, track: true, lane: true, noTraffic: true, owner: "desert",
          });
        }
      }
      if (CFG.DESERT_PROP_SCATTER === true && !mineRec) {
      const hf = 9;                                                                 // headframe height
      mergeAdd([
        (function () { const g = new THREE.BoxGeometry(0.5, hf, 0.5); g.rotateZ(0.18); g.translate(ox - 2.0, hf / 2, oz); return g; })(),
        (function () { const g = new THREE.BoxGeometry(0.5, hf, 0.5); g.rotateZ(-0.18); g.translate(ox + 2.0, hf / 2, oz); return g; })(),
        (function () { const g = new THREE.BoxGeometry(5.0, 0.4, 0.4); g.translate(ox, hf, oz); return g; })(),
      ], cmat(0x6e5436), { cast: true });
      solid(ox, oz, 5, 1.2, hf);
      if (CBZ.makeLabelSprite) { const s = CBZ.makeLabelSprite("MINE"); if (s) { s.position.set(ox, hf, oz - 0.25); s.scale.set(6, 1.6, 1); root.add(s); } }
      // derelict water tower: tank on legs (merged), seated on the grade, a
      // railed catwalk at the tank's foot and a caged ladder up to it
      // (world/ladderkit.js; systems/climb.js climbs it). It was a solid 4 m
      // block from the ground to the roof with no way up.
      const tx = ox + 26, tz = oz - 12;
      const tgy = CFG.DESERT_TERRAIN_V2 !== false ? desertHeightAt(tx, tz) : 0;
      mergeAdd([
        (function () { const g = new THREE.CylinderGeometry(2.6, 2.6, 3.2, 10); g.translate(tx, tgy + 8.6, tz); return g; })(),
        (function () { const g = new THREE.ConeGeometry(2.8, 1.4, 10); g.translate(tx, tgy + 10.9, tz); return g; })(),
      ], cmat(0x8c7d68), { cast: true });
      const legIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 7, 0.3), cmat(0x6e5436), 4);
      [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]].forEach((c, i) => { dummy.position.set(tx + c[0], tgy + 3.5, tz + c[1]); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); legIM.setMatrixAt(i, dummy.matrix); });
      legIM.instanceMatrix.needsUpdate = true; legIM.matrixAutoUpdate = false; legIM.castShadow = true; root.add(legIM);
      for (const c of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) solid(tx + c[0], tz + c[1], 0.35, 0.35, 7);
      CBZ.colliders.push({ minX: tx - 2.6, maxX: tx + 2.6, minZ: tz - 2.6, maxZ: tz + 2.6, y0: tgy + 7, y1: tgy + 11.6 });
      if (CBZ.ladderKit) {
        const rust = cmat(0x6e5436);
        CBZ.ladderKit.deck({
          minX: tx - 3.3, maxX: tx + 3.3, minZ: tz - 3.3, maxZ: tz + 3.3, top: tgy + 7,
          gaps: [{ x: tx, z: tz + 3.3, w: 0.42 }],
          floor: true, hole: { minX: tx - 2.6, maxX: tx + 2.6, minZ: tz - 2.6, maxZ: tz + 2.6 },
          root: root, mat: rust,
        });
        CBZ.ladderKit.build(root, {
          x: tx, z: tz + 3.35, nx: 0, nz: 1, y0: tgy, y1: tgy + 7,
          name: "water tower", tag: "desert:watertower", mode: "city",
        }, rust);
      }
      } // DESERT_PROP_SCATTER
    }

    // =====================================================================
    // 11b) DRY GULCH — a real OLD-WEST main-street TOWN grown from the
    //      reusable CBZ.buildTown generator, strung ALONG the highway spine.
    //      FALLBACK: if the town generator (towngen.js / placement) is absent
    //      this whole block no-ops and the enterable landmarks above stand as
    //      the desert. The cactus field, plus any explicitly enabled filler,
    //      skips the TOWN rect so none of it grows in the streets
    //      (HAS_TOWN gates inTown).
    // =====================================================================
    if (HAS_TOWN) {
      // reserve the existing landmark/road colliders so the generator's
      // placement (when present) never drops a lot on the gas station etc.
      if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }
      if (mainStreet) { const i = city.roads.indexOf(mainStreet); if (i >= 0) city.roads.splice(i, 1); mainStreet = null; }
      const town = CBZ.buildTown(root, townConfig());

      // WORK ANCHORS — give town NPCs a reason to be here. A separate jobs
      // agent reads these; feature-detected so the town builds without it.
      if (town && CBZ.registerWorkAnchor) {
        const gen = (town.lots || []).find((l) => l.building && l.building.name === "GENERAL STORE")
                 || (town.lots || []).find((l) => l.kind === "shop");
        if (gen) {
          try {
            CBZ.registerWorkAnchor({
              biome: "desert", kind: "shop", x: gen.cx, z: gen.cz, role: "shopkeeper",
              spots: [{ x: gen.building.door.x, z: gen.building.door.z }],   // behind the counter at the door
              home: { x: gen.cx, z: gen.cz }, cap: 1, occupants: [],
            });
          } catch (e) {}
        }
        const saloon = (town.lots || []).find((l) => l.building && l.building.name === "SALOON");
        if (saloon) {
          try {
            CBZ.registerWorkAnchor({
              biome: "desert", kind: "saloon", x: saloon.cx, z: saloon.cz, role: "barkeep",
              spots: [{ x: saloon.building.door.x, z: saloon.building.door.z }],
              home: { x: saloon.cx, z: saloon.cz }, cap: 1, occupants: [],
            });
          } catch (e) {}
        }
      }
    }

    // =====================================================================
    // 12) POPULATE — SPARSE. A handful of live peds (drifter/biker/
    //     prospector) clustered at the human anchors (gas/diner/motel/mine)
    //     so the empty basin still has a heartbeat where it makes sense.
    //     Lean on the instanced scenery for the SENSE of scale, not bodies.
    // =====================================================================
    if (CBZ.cityMakePed && CBZ.cityPeds) {
      const populationEntries = [];
      const ped = function (x, z, opts) {
        try {
          if (CBZ.npcLife && CBZ.npcLife.definePopulation) {
            populationEntries.push({ profile: "cityResident", placement: { x: x, z: z, rng: rng }, overrides: opts || {} });
            return null;
          }
          const p = CBZ.npcLife
            ? CBZ.npcLife.spawnCity("cityResident", { x: x, z: z, parent: root, rng: rng }, opts || {})
            : CBZ.cityMakePed(x, z, rng, opts || {});
          if (p && !CBZ.npcLife) {
            root.add(p.group);
            if (CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
          }
          return p;
        } catch (e) { /* one bad ped never kills the biome */ }
        return null;
      };
      // gas station / diner: a drifter + a mechanic
      ped(GAS_X - 4, HWY_Z + 12, { name: "Drifter", wealth: 0.15 });
      ped(GAS_X + 26, HWY_Z + 16, { name: "Mechanic", job: "construction", wealth: 0.3 });
      // motel: a biker hanging by the sign + a loner
      ped(MOTEL_X - 28, HWY_Z + 16, { name: "Biker", archetype: "mobster", wealth: 0.4, aggr: 0.6 });
      ped(MOTEL_X + 24, HWY_Z + 16, { name: "Loner", wealth: 0.2 });
      // mine: an old prospector poking the relic
      ped(CX - 216, CZ + 58, { name: "Prospector", wealth: 0.25 });
      // one wanderer out in the dunes
      ped(CX + 40, CZ + 100, { name: "Wanderer", wealth: 0.1 });
      if (populationEntries.length && CBZ.npcLife && CBZ.npcLife.definePopulation) {
        CBZ.npcLife.definePopulation("desert-authored", { root: root, entries: populationEntries });
      }
    }

    // a couple of cars out on the highway (one parked at gas, one cruising)
    if (CBZ.cityMakeCar) {
      try { CBZ.cityMakeCar(GAS_X - 4, HWY_Z + 12, 0, false); } catch (e) {}   // the forecourt, off the lanes
      try { CBZ.cityMakeCar(CX + 40, HWY_Z, Math.PI, false); } catch (e) {}
    }
    };

    // On mobile, stream sections 4-12 (cacti, highway, fuel/diner/motel/mine,
    // Dry Gulch town, peds, cars) only when approaching the Saltlands basin.
    if (CBZ.isMobileDevice && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt) {
      const dJob = CBZ.sliceAt({ minX: MINX - 60, maxX: MAXX + 60, minZ: MINZ - 60, maxZ: MAXZ + 60 }, buildDesertDetails, { name: "biome_desert details" });
      if (dJob) dJob.noFree = true;
    } else {
      buildDesertDetails();
    }

  }
  CBZ.addLandmass(buildDesert, 31);
})();
