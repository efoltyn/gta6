/* ============================================================
   city/countries.js — Stage X, step X3: COUNTRY REGISTRY V2.

   MASTER-PLAN V.1a (verbatim): "The launch world is not one republic: it
   is 5+ countries of deliberately unequal size, wealth, and character...
   Different shapes: state and city counts are per-country data, never a
   fixed template. Different wealth: each country has a wealthLevel that
   seeds everything... Different architecture: settlement tiers per
   region — metropolis, town, village... Relations: (X6, later)."

   BUILD-PLAN X3 (verbatim): "Country registry v2: 5+ countries as data
   records {wealthLevel, demographics config, settlement mix, currencyId
   placeholder} with varied state/city counts; polity tree + worldmap
   landmasses for the new territories (new islands/landmasses across the
   archipelago)."

   M1 (sim/currency.js) FILLS the currencyId placeholder below: veridia ->
   VDM, kesh -> KSD, solara -> SOL, mbeya -> MBS (the republic's LBD is
   hardcoded on city/polity.js's own "republic" record — see that file).
   city/polity.js's registerCountry() plumbs cd.currencyId straight onto the
   country record it builds (same flow wealthLevel/govType already use), and
   sim/currency.js's registry is the single source of truth for what those
   ids mean (name/symbol) — see that file's header for the naming
   rationale. Pure data, no behaviour change: nothing reads a country
   record's currencyId this wave.

   THIS WAVE ships 4 NEW countries (+ the existing "republic" = 5+ total):
     veridia — Republic of Veridia, wealthLevel .85, 2 states (each ONE
       settlement): a big 4x4 capital (skyline maxStoreys 14) + a smaller
       harbor town.
     kesh    — Kingdom of Kesh, wealthLevel .35, govType "monarchy" (the
       succession MACHINERY — heirOf, legitimacy — is P6b/later; this wave
       just seeds the field, per the task brief). 1 state: a low-rise 3x3
       capital + 2 villages (2x2, the "village look" until X5's hut/shack
       prefab kit lands — SEE NOTE below).
     solara  — Solara, wealthLevel .6, a single-settlement, single-state
       ISLAND CITY-STATE (4x4, mid-rise).
     mbeya   — Mbeya Federation, wealthLevel .25 (the poorest), 2 states:
       a low-rise capital + 3 villages (largest village COUNT). Uses the
       DEFAULT population pools this wave — X4 gives it (and everyone) a
       real demographics config; no edit needed here when that lands.

   NOTE (villages, X5 — LANDED): every "village"-tier settlement below now
   clones CBZ.CITY_TEMPLATES.village (city/villagekit.js's hut/mud-brick/
   thatch/corrugated-shack kit — huts, a well, a market stall, one food
   shopfront), not harvestmarket's low-rise glass shells. Capitals
   (keshtown/mbeyacity) deliberately stay on "harvestmarket" — the task's
   "a poor capital = few towers over shacks" reads as low-rise, not a
   hut village; see each capital's own baseTemplate comment.

   DATA vs GEOMETRY SPLIT (deliberate — see file body): CBZ.COUNTRIES (the
   pure data table: id/name/wealthLevel/govType/settlements/states) is
   published UNCONDITIONALLY, before any THREE check — city/polity.js reads
   it at buildRecords()-call time (every polityReset()) regardless of
   whether THREE/rendering is even available (a headless harness has no
   THREE — citytemplates.js already sets this precedent: pure data, zero
   THREE guard). Only the GEOMETRY builder below (addLandmass) is gated on
   THREE, same as every other city/*.js landmass module.

   SITES: 4 new landmasses far out in open ocean, verified clear of EVERY
   pre-existing registered region/placement rect (mainland, annex, speedway,
   airport, Fort Brandt, desert/forest/snow/farmland biomes, and all 4
   minicities.js PLACEMENTS) — see the header comment on the PLACEMENTS-like
   array below for the actual numbers and the clearance math. NO causeways
   to the mainland: these are separate countries, reachable by air/boat
   (comment: ferry/flight scheduling is later work — Halloran Field already
   physically exists as the airport).

   ECONSTATE: each country's CAPITAL gets a sim/econstate.js jurisdiction
   this wave (governors/villages do not — same "one city this wave" scoping
   econstate.js's own P1-era header already used for libertyville), seeded
   with activity scaled off wealthLevel (task's own worked example: wealth
   .25 -> activity .70 start). npcecon.js cohorts stay mainland-only this
   wave (comment, per the task brief: X4 extends demographics + cohorts to
   the new countries).

   OFFICIALS/ELECTIONS: no code here — city/officials.js was generalized to
   mint a holder (title by kind/govType/tier — Mayor/Chief/Governor/
   President or King/Queen for a monarchy) for EVERY city/state/country
   record, and city/elections.js was generalized the same way (+ a govType
   guard: a monarchy office never calls an election). Both pick up every
   settlement/state/country below with ZERO edits once registerCity/
   registerState/registerCountry seed them (see city/polity.js).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // ============================================================
  //  WEALTH SCALING — one shared formula so "wealthLevel scales density/
  //  storeys/skyline" is a real function, not per-country hand-tuning.
  //  wealthFactor(w) ranges [0.55 (w=0), 1.20 (w=1)] — a poor country's
  //  authored "base" numbers land noticeably shorter/sparser than a rich
  //  one's SAME base, without every settlement needing its own formula.
  // ============================================================
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function wealthFactor(w) { return 0.55 + 0.65 * clamp01(w); }
  function scaleSkyline(base, wealth) {
    const f = wealthFactor(wealth);
    base = base || {};
    return {
      minStoreys: Math.max(1, Math.round((base.minStoreys != null ? base.minStoreys : 1) * f)),
      maxStoreys: Math.max(2, Math.round((base.maxStoreys != null ? base.maxStoreys : 3) * f)),
      towerFrac: Math.max(0.02, Math.min(0.7, (base.towerFrac != null ? base.towerFrac : 0.1) * (0.5 + 0.7 * clamp01(wealth)))),
      megaChance: wealth >= 0.55 ? !!base.megaChance : false,
      townMax: base.townMax || 4,
    };
  }
  function scaleDensity(base, wealth) {
    return Math.round(Math.max(0.25, Math.min(0.95, base * (0.6 + 0.55 * clamp01(wealth)))) * 100) / 100;
  }
  function scaleColor(hex, factor) {
    if (typeof hex !== "number") return hex;
    const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * factor)));
    const b = Math.max(0, Math.min(255, Math.round((hex & 255) * factor)));
    return (r << 16) | (g << 8) | b;
  }
  function scalePalette(pal, wealth) {
    // poorer countries read duller/dirtier (a cheap, defensible stand-in for
    // real per-region art direction — X5's village kit is the real answer).
    const f = 0.62 + 0.45 * clamp01(wealth);
    const out = {};
    for (const k in pal || {}) out[k] = scaleColor(pal[k], f);
    return out;
  }
  // clone an existing citytemplates.js recipe, wealth-scaling density/
  // skyline/palette, then applying the settlement's OWN explicit overrides
  // (cols/rows/block sizes, name, subtitle, district) on top — explicit
  // numbers always win over the formula (the task's own worked examples:
  // veridia's capital maxStoreys 14, kesh's capital 4 / villages 2, kesh's
  // villages density .5 — the bases below are chosen so the FORMULA lands
  // on/very near those exact numbers; see each settlement's skylineBase).
  function countrySettlementTemplate(s, wealth) {
    const base = CBZ.cityTemplate && CBZ.cityTemplate(s.baseTemplate);
    if (!base) return null;
    const density = scaleDensity(s.densityBase != null ? s.densityBase : (base.density || 0.6), wealth);
    const skyline = scaleSkyline(s.skylineBase, wealth);
    const palette = scalePalette(base.palette, wealth);
    return Object.assign({}, base, {
      cols: s.cols, rows: s.rows, blockW: s.blockW, blockD: s.blockD, roadW: s.roadW,
      density: density, skyline: skyline, palette: palette,
      name: s.name, subtitle: s.subtitle, district: s.id,
    });
  }

  // ============================================================
  //  COUNTRY DATA — read by city/polity.js (registerCountry/registerState/
  //  registerCity) at buildRecords()-call time, and by THIS file's own
  //  landmass builder below for geometry. Published UNCONDITIONALLY (no
  //  THREE guard) — see file header.
  //
  //  SITES (verified clear of every pre-existing region — see the overlap
  //  ledger this header keeps): existing world envelope tops out around
  //  X∈[-1215,1580] / Z∈[-1780,280] (mainland/annex/speedway/airport/
  //  military/desert/forest/snow/farmland/goldspire/capeharbor/neonreef/
  //  foundry — every one of those rects copied verbatim in city/polity.js).
  //  Every settlement rect below sits AT LEAST ~200 units past that
  //  envelope's nearest edge in X (kesh/veridia/solara: east, minX >=1800;
  //  mbeya: west, maxX <=-1874) — since region overlap requires BOTH axes
  //  to intersect, clearing the X envelope alone is sufficient regardless
  //  of Z; the X3 harness re-derives and asserts this pairwise at runtime
  //  (grep "x3harness" / see the reported output).
  //
  //  STAGE-2 MAP ENLARGEMENT: each nation now rides the world-layout dial
  //  (world/worldplan.js) like the biomes do — the per-country offsets below
  //  are added to every settlement's authored cx/cz, so the whole nation
  //  (settlements, pads, regions, work anchors, econ records) translates
  //  as one unit and moves OUTWARD at least as far as the biomes nearest
  //  it. Zero offsets (flag off) reproduce the authored numbers above.
  // ============================================================
  const _NOFF = function (id) { return (CBZ.worldOff && CBZ.worldOff(id)) || { dx: 0, dz: 0 }; };
  const _OV = _NOFF("veridia"), _OK = _NOFF("kesh"), _OS = _NOFF("solara"), _OM = _NOFF("mbeya");
  const COUNTRIES = [
    {
      id: "veridia", name: "Republic of Veridia", wealthLevel: 0.85,
      // M1: currencyId placeholder filled (sim/currency.js's registry) —
      // Veridian Mark (VDM), a rich harbor-finance note.
      currencyId: "VDM",
      settlements: [
        {
          // NOTE: the settlement id is DISTINCT from the country id ("veridia")
          // — polity.js's registerCountry/registerState/registerCity are all
          // idempotent-by-id, so a capital sharing its country's id would
          // silently resolve to the COUNTRY record instead of creating a
          // city record (caught by the X3 harness — see its report).
          id: "veridiacity", name: "Veridia City", subtitle: "Capital", capital: true, tier: "capital",
          cx: 2000 + _OV.dx, cz: -400 + _OV.dz, hx: 145, hz: 140,
          cols: 4, rows: 4, blockW: 50, blockD: 44, roadW: 14,
          baseTemplate: "goldspire", densityBase: 0.78,
          // base 13 * wealthFactor(.85)=1.1025 -> round(14.3)=14 (task's own "maxS 14")
          skylineBase: { minStoreys: 5, maxStoreys: 13, towerFrac: 0.5, megaChance: true, townMax: 4 },
          // THE SEAT OF GOVERNMENT round the square (towngen.js civicCentre),
          // in rank order: the square-facing parcels go first
          civic: [
            { name: "Parliament of Veridia", shopKind: "cityannex", storeys: 4, dress: "greekrev", color: 0xd9d3c6 },
            { name: "Supreme Court", shopKind: "courthouse", storeys: 5, dress: "stone", color: 0xcfc6b4 },
            { name: "Ministry of Finance", shopKind: "federal", storeys: 8, dress: "artdeco", color: 0xc9bfac },
            { name: "Bank of Veridia", shopKind: "bank", storeys: 6, dress: "stone", color: 0xd6cdb8 },
            { name: "National Library", shopKind: "library", storeys: 4, dress: "greekrev", color: 0xe0d8c8 },
            { name: "Ministry of State", shopKind: "federal", storeys: 7, dress: "brutalist", color: 0xb8b4aa },
          ],
        },
        {
          id: "lowport", name: "Veridia Lowport", subtitle: "Harbor Town", capital: false, tier: "town",
          cx: 2000 + _OV.dx, cz: -680 + _OV.dz, hx: 95, hz: 75,
          cols: 3, rows: 2, blockW: 42, blockD: 38, roadW: 12,
          baseTemplate: "lowport", densityBase: 0.6,       // the fishing harbour's own recipe (it was the ski resort's)
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0, megaChance: false, townMax: 3 },
          // Harbour Road (city/lowport_harbour.js) leaves the east end of the
          // main street for the quay: the town plans nothing across it
          gates: [{ x: 2000 + _OV.dx + 95, z: -680 + _OV.dz, horiz: true, half: 6 }],
        },
      ],
      states: [
        { id: "veridia_prime", name: "Veridia Prime", settlementIds: ["veridiacity"] },
        { id: "veridia_south", name: "Veridia Southlands", settlementIds: ["lowport"] },
      ],
    },
    {
      id: "kesh", name: "Kingdom of Kesh", wealthLevel: 0.35, govType: "monarchy",
      // the hill kingdom builds its shops in mud brick (facades/adobe.js);
      // its houses are city/house_plan.js's (DISTRICT_STYLES keshtown)
      shopDress: "adobe",
      // M1: currencyId placeholder filled — Kesh Dinar (KSD), the royal-
      // treasury coinage a monarchy's culture reads as.
      currencyId: "KSD",
      settlements: [
        {
          // (distinct from the country id "kesh" — see veridiacity's note above)
          id: "keshtown", name: "Keshtown", subtitle: "Royal Capital", capital: true, tier: "capital",
          cx: 1900 + _OK.dx, cz: -1600 + _OK.dz, hx: 100, hz: 95,
          cols: 3, rows: 3, blockW: 42, blockD: 38, roadW: 13,
          baseTemplate: "keshtown", densityBase: 0.6,   // its own recipe (city/citytemplates.js); it was the farm market town's
          // base 5 * wealthFactor(.35)=.7775 -> round(3.9)=4 (task's own "low-rise maxS 4")
          skylineBase: { minStoreys: 1, maxStoreys: 5, towerFrac: 0.08, megaChance: false, townMax: 4 },
        },
        {
          id: "kesh_north", name: "Nur Hollow", subtitle: "Village", capital: false, tier: "village",
          cx: 1900 + _OK.dx, cz: -1380 + _OK.dz, hx: 70, hz: 62,
          cols: 2, rows: 2, blockW: 36, blockD: 32, roadW: 11,
          baseTemplate: "village", densityBase: 0.63,  // X5: the real hut/mud-brick village kit (villagekit.js)
          // density .63*(.6+.55*.35)=.63*.7925=.499 ≈ task's own "density 0.5"
          // base 3 * wealthFactor(.35)=.7775 -> round(2.3)=2 (task's own "maxS 2")
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0.02, megaChance: false, townMax: 2 },
        },
        {
          id: "kesh_east", name: "Adar's Well", subtitle: "Village", capital: false, tier: "village",
          cx: 2160 + _OK.dx, cz: -1600 + _OK.dz, hx: 70, hz: 62,
          cols: 2, rows: 2, blockW: 36, blockD: 32, roadW: 11,
          baseTemplate: "village", densityBase: 0.63,  // X5: the real hut/mud-brick village kit (villagekit.js)
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0.02, megaChance: false, townMax: 2 },
        },
      ],
      states: [
        { id: "kesh_heartland", name: "Kesh Heartland", settlementIds: ["keshtown", "kesh_north", "kesh_east"] },
      ],
    },
    {
      id: "solara", name: "Solara", wealthLevel: 0.6,
      // M1: currencyId placeholder filled — Solara Sol (SOL), the sunny
      // island city-state's note (Sol doubles as sun/currency).
      currencyId: "SOL",
      settlements: [
        {
          // (distinct from the country id "solara" — see veridiacity's note above)
          id: "solaracity", name: "Solara", subtitle: "City-State", capital: true, tier: "capital",
          cx: 2200 + _OS.dx, cz: 600 + _OS.dz, hx: 130, hz: 125,
          cols: 4, rows: 4, blockW: 44, blockD: 40, roadW: 13,
          baseTemplate: "capeharbor", densityBase: 0.68,
          skylineBase: { minStoreys: 4, maxStoreys: 9, towerFrac: 0.3, megaChance: true, townMax: 4 },
          civic: [
            { name: "Solara Assembly", shopKind: "cityannex", storeys: 4, dress: "greekrev", color: 0xe6dccb },
            { name: "High Court of Solara", shopKind: "courthouse", storeys: 4, dress: "stone", color: 0xd8cbb2 },
            { name: "Customs House", shopKind: "federal", storeys: 5, dress: "civichall", color: 0xd2c4a6 },
            { name: "Bank of Solara", shopKind: "bank", storeys: 6, dress: "artdeco", color: 0xd9cfbd },
            { name: "Harbour Board", shopKind: "federal", storeys: 6, dress: "artdeco", color: 0xcfc8b8 },
            { name: "State Library", shopKind: "library", storeys: 3, dress: "greekrev", color: 0xe3d9c6 },
          ],
        },
      ],
      states: [
        { id: "solara_isle", name: "Solara Isle", settlementIds: ["solaracity"] },
      ],
    },
    {
      id: "mbeya", name: "Mbeya Federation", wealthLevel: 0.25,
      // M1: currencyId placeholder filled — Mbeya Shilling (MBS), the
      // real-world East-African-federation coinage this culture reads as.
      currencyId: "MBS",
      // X4 gives Mbeya (and everyone) a real demographics config (skin-tone
      // distribution, name pools, dress palette) — this wave it draws from
      // the SAME default population pools every other settlement does.
      settlements: [
        {
          // (distinct from the country id "mbeya" — see veridiacity's note above)
          id: "mbeyacity", name: "Mbeya City", subtitle: "Federal Capital", capital: true, tier: "capital",
          cx: -2200 + _OM.dx, cz: -1200 + _OM.dz, hx: 95, hz: 88,
          cols: 3, rows: 3, blockW: 40, blockD: 36, roadW: 12,
          baseTemplate: "mbeyacity", densityBase: 0.55,  // its own recipe (city/citytemplates.js); it was the farm market town's
          skylineBase: { minStoreys: 1, maxStoreys: 4, towerFrac: 0.06, megaChance: false, townMax: 3 },
        },
        {
          id: "mbeya_west", name: "Kolo Village", subtitle: "Village", capital: false, tier: "village",
          cx: -2460 + _OM.dx, cz: -1200 + _OM.dz, hx: 66, hz: 58,
          cols: 2, rows: 2, blockW: 34, blockD: 30, roadW: 11,
          baseTemplate: "village", densityBase: 0.58,  // X5: the real hut/mud-brick village kit (villagekit.js)
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0.02, megaChance: false, townMax: 2 },
        },
        {
          id: "mbeya_south", name: "Tende Village", subtitle: "Village", capital: false, tier: "village",
          cx: -2200 + _OM.dx, cz: -1420 + _OM.dz, hx: 66, hz: 58,
          cols: 2, rows: 2, blockW: 34, blockD: 30, roadW: 11,
          baseTemplate: "village", densityBase: 0.58,  // X5: the real hut/mud-brick village kit (villagekit.js)
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0.02, megaChance: false, townMax: 2 },
        },
        {
          id: "mbeya_east", name: "Ruvu Village", subtitle: "Village", capital: false, tier: "village",
          cx: -1940 + _OM.dx, cz: -1200 + _OM.dz, hx: 66, hz: 58,
          cols: 2, rows: 2, blockW: 34, blockD: 30, roadW: 11,
          baseTemplate: "village", densityBase: 0.58,  // X5: the real hut/mud-brick village kit (villagekit.js)
          skylineBase: { minStoreys: 1, maxStoreys: 3, towerFrac: 0.02, megaChance: false, townMax: 2 },
        },
      ],
      states: [
        { id: "mbeya_central", name: "Mbeya Central", settlementIds: ["mbeyacity"] },
        { id: "mbeya_outlands", name: "Mbeya Outlands", settlementIds: ["mbeya_west", "mbeya_south", "mbeya_east"] },
      ],
    },
  ];
  CBZ.COUNTRIES = COUNTRIES;   // city/polity.js reads this — see that file's buildRecords()

  // ============================================================
  //  ECONSTATE SEEDING — each country CAPITAL gets a sim/econstate.js
  //  jurisdiction (governors/villages don't, this wave — same "one city"
  //  scoping econstate.js's own header already used before X3). Runs once
  //  per life (mirrors officials.js's own g.officials.inited one-shot
  //  pattern exactly — see that file's mint tick at 46.08), AFTER
  //  econState.reset() has run (city/peds.js's spawnCityPeds), so it must
  //  be gated on g.cityEconState actually existing yet, not just on mode.
  //  NO THREE dependency — registered here, ABOVE the THREE guard below, so
  //  it still runs in a headless/no-render context exactly like polity's
  //  own reads of CBZ.COUNTRIES (a landmass never gets BUILT without THREE,
  //  but the political/economic records behind it still must exist).
  // ============================================================
  CBZ.onUpdate(46.2, function () {
    const gm = CBZ.game; if (!gm || gm.mode !== "city") return;
    if (gm.countriesEconSeeded) return;
    if (!CBZ.econState || !gm.cityEconState || !gm.cityEconState.reg) return;   // econState.reset() hasn't run yet this life
    try {
      const reg = gm.cityEconState.reg;
      for (const cd of COUNTRIES) {
        const cap = (cd.settlements || []).find(function (s) { return s.capital; });
        if (!cap || reg[cap.id]) continue;   // idempotent — a restored save may already carry this id
        const wealth = clamp01(cd.wealthLevel);
        // task's own worked example: wealth .25 -> activity .70 start.
        const activity = Math.round((0.55 + 0.6 * wealth) * 1000) / 1000;
        reg[cap.id] = {
          activity: activity, employment: 0.85, priceIndex: 1.0, piYest: 1.0,
          taxRate: 0.10, treasury: Math.round(wealth * 25000),
        };
      }
    } catch (e) {}
    gm.countriesEconSeeded = true;
  });

  // ============================================================
  //  GEOMETRY — needs THREE; everything above (the data table + econstate
  //  seeding) does not.
  // ============================================================
  if (!window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  // same tiny deterministic LCG shape as minicities.js ("no Math.random in
  // layout — owner rule #5"), one independent stream per settlement seeded
  // off its own coordinates.
  function lcg(seed) {
    let s = seed >>> 0 || 1;
    return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }
  function rngFor(cx, cz) {
    return lcg((Math.abs(cx | 0) * 73856093) ^ (Math.abs(cz | 0) * 19349663) ^ 0x9e17a5);
  }

  function addPad(root, cx, cz, w, d, color, y) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, y == null ? 0.02 : y, cz);
    const mt = cmat(color).clone();
    mt.polygonOffset = true; mt.polygonOffsetFactor = 0.25; mt.polygonOffsetUnits = 1;
    const m = new THREE.Mesh(g, mt);
    m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    m.userData.terrain = true;
    m.userData.worldSurface = true;
    m.name = "country-settlement-surface";
    root.add(m);
    return m;
  }

  const SHOULDER = 0x5f5c56;          // the gravel at a road's edge

  function unionOfSettlements(settlements) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      minX = Math.min(minX, s.cx - s.hx); maxX = Math.max(maxX, s.cx + s.hx);
      minZ = Math.min(minZ, s.cz - s.hz); maxZ = Math.max(maxZ, s.cz + s.hz);
    }
    return { minX, maxX, minZ, maxZ };
  }

  // build ONE settlement: (a) ground pad, (b)+(c) grow the town via the
  // reusable generator (T1's arena wiring makes every shop/home/road
  // register itself into Zillow/shops/jobs automatically), (e) register its
  // walkable region, (f) a work-anchor at the 1-2 most-central shops IF this
  // is the capital (task: "registerWorkAnchor per capital"). NO causeway —
  // separate countries, reached by air/boat (comment: ferries/flights are
  // later work; Halloran Field already physically exists).
  /* THE SETTLEMENT'S RECIPE AS buildTown TAKES IT: one answer for the build
     below and for its far copy (CBZ.planTown, city/metro.js BUILT: a streamed
     boot skips every town the player cannot see). A fresh rng each call. */
  function settlementCfg(cd, s) {
    const tpl = countrySettlementTemplate(s, cd.wealthLevel);
    if (!tpl) return null;
    const cx = s.cx, cz = s.cz, hx = s.hx, hz = s.hz;
    const rect = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
    // shopDress: a nation that builds in its own material (towngen.js)
    return { tpl: tpl, rect: rect, cfg: Object.assign({}, tpl, { cx: cx, cz: cz, rng: rngFor(cx, cz), region: rect, shopDress: cd.shopDress || undefined,
      civicCentre: s.civic || undefined, gates: s.gates || undefined }) };
  }
  function buildSettlement(city, cd, s) {
    const root = city.root; if (!root) return;
    const T = settlementCfg(cd, s);
    if (!T || typeof CBZ.buildTown !== "function") return;
    const tpl = T.tpl;
    const cx = s.cx, cz = s.cz, hx = s.hx, hz = s.hz;
    const rect = T.rect;

    if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }

    const town = CBZ.buildTown(root, T.cfg);
    if (!town) return;
    // the pad under the town's own grid, tucked 10 cm past its outer street
    // edges in the colour of a road shoulder (laid to the settlement's
    // extents it framed every town in a 20-30 m band of flat white or sand,
    // and a metre past the grid in verge colour it was still a frame). A
    // village has none: it stands on the land (towngen.js ruralGround), the
    // country graded flat under it (VILLAGE GROUND, below).
    if (tpl.streetStyle !== "rural") { const R0 = town.rect; addPad(root, (R0.minX + R0.maxX) / 2, (R0.minZ + R0.maxZ) / 2, R0.maxX - R0.minX + 0.2, R0.maxZ - R0.minZ + 0.2, SHOULDER, 0.018); }
    // VILLAGE GROUND: with no pad to carve the country out and grade it, a
    // village says it is built ground, and the country is graded flat under
    // it and drawn there: grass between its lanes and yards (the continent is
    // laid at landmass order 97, after this)
    else if (CBZ.terrainFlattenUnder) { const R0 = town.rect; CBZ.terrainFlattenUnder({ minX: R0.minX, maxX: R0.maxX, minZ: R0.minZ, maxZ: R0.maxZ, pad: 4, name: s.name + " ground" }); }

    CBZ.registerCityRegion(city, {
      name: s.name, subtitle: s.subtitle || (s.capital ? "Capital" : "Settlement"), biome: s.id, kind: "rect",
      minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ, pad: 8,
      settlement: true,             // a town: the country's crop fields start past it (city/continent.js)
    });

    if (s.capital && CBZ.registerWorkAnchor && town.lots && town.lots.length) {
      const shops = town.lots
        .filter(function (l) { return l.building && l.building.shop && l.building.vendorSpot; })
        .sort(function (a, b) { return Math.hypot(a.cx - cx, a.cz - cz) - Math.hypot(b.cx - cx, b.cz - cz); })
        .slice(0, 2);
      for (const sh of shops) {
        try {
          CBZ.registerWorkAnchor({
            biome: s.id, kind: "shop", role: "shopkeeper", x: sh.cx, z: sh.cz, cap: 1,
            spots: [{ x: sh.building.vendorSpot.x, z: sh.building.vendorSpot.z }],
            home: { x: sh.cx, z: sh.cz },
          });
        } catch (e) {}
      }
    }
    // what this place has that no other has (city/village_works.js): the last part of its own build
    const extra = CBZ.townExtras && CBZ.townExtras[s.id];
    if (typeof extra === "function") { try { extra(city, s, town); } catch (e) { console.error("[town extra] " + s.id, e); } }
  }

  function countryEnvelope(city, cd) {
    const settlements = cd.settlements || [];
    // whole-country landmass region (registered LAST, after every settlement's
    // own precise region, so cityAnyRegion's linear scan still returns the
    // SPECIFIC settlement biome for a point that's inside one — this region
    // only ever matches the open countryside BETWEEN settlements).
    // underlay: it CONTAINS its settlement regions by construction, exactly
    // like the Greater Mercy envelope / speedway ownership circle — an
    // ownership envelope, not a peer landmass, so region-overlap audits must
    // not read settlement-inside-country as a clash.
    const u = unionOfSettlements(settlements);
    if (isFinite(u.minX)) {
      CBZ.registerCityRegion(city, {
        name: cd.name, subtitle: "Country", biome: cd.id, kind: "rect",
        minX: u.minX - 20, maxX: u.maxX + 20, minZ: u.minZ - 20, maxZ: u.maxZ + 20, pad: 8,
        underlay: true,
      });
    }
  }

  // order 35 (after minicities.js's own 34); each builder independently
  // try/caught so one bad town can never sink the world (worldmap contract).
  // ONE BUILDER PER SETTLEMENT, then the country's envelope region, in the
  // same sequence as before: a slice / the streamed city (core/slice.js)
  // skips a builder it cannot see, and one builder for four nations made the
  // phone build every town (~34k meshes) to see one.
  // Each settlement's far plan (city/metro.js BUILT) is its builder's: a
  // world that does not run the builder has no copy of the town.
  const farPlans = (CBZ.farPlans = CBZ.farPlans || []);
  for (const cd of COUNTRIES) {
    for (const st of (cd.settlements || [])) {
      const build = function (city) {
        try { buildSettlement(city, cd, st); }
        catch (e) { try { console.error("[countries]", cd.id, st.id, e); } catch (e2) {} }
      };
      CBZ.addLandmass(build, 35);
      farPlans.push({ builder: build, plan: function () {
        const T = CBZ.planTown ? settlementCfg(cd, st) : null;
        return T ? CBZ.planTown(T.cfg) : [];
      } });
    }
    CBZ.addLandmass(function (city) {
      try { countryEnvelope(city, cd); } catch (e) { try { console.error("[countries]", cd.id, e); } catch (e2) {} }
    }, 35);
  }
})();
