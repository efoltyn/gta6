/* ============================================================
   city/world.js — the GTA-style open CITY map.

   A bright low-poly downtown built FAR from the prison and the
   disaster island (z≈-700) so all three worlds coexist with zero
   refactor: an escape/survival match never sees it, a city match
   teleports here. Everything lives in one group (city.root) so the
   other modes just hide it.

   This file lays the FOUNDATION only — the street grid (drawn as ONE
   solved cross-section by city/streetkit.js: asphalt, rounded kerbs,
   footways, ramps, markings; the city floor reads the same surface),
   and the descriptor (lots / roads / intersections / waypoint
   helpers + the DISTRICT personality field: density-weighted spawn
   pickers so downtown is packed and the docks are quiet BY DESIGN —
   crime pacing needs busy and dead streets) that the rest of the city
   is built on. Buildings, the
   connected island district, shops, props and traffic lights are added
   by sibling modules through the hooks at the end of buildCity().

   WHY the coast + ground identity (this pass): the map edge used to be
   raw void — now ONE huge day/night-tinted sea plane sits under city +
   island so every edge reads as coastline, the bridge gap carries real
   moored vehicles rather than prop hulls, and the GROUND tells
   you where the money is without a map: grass yards (the island's own
   checker) in residential/projects, poured plazas downtown, work-yard
   dirt in industrial, raised medians on the two avenues, painted turn
   arrows through the Midtown core, red fire kerbs at hydrants.

   CBZ.buildCity() builds once and returns the city descriptor.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const mat = CBZ.mat;

  let city = null;

  // deterministic RNG so the city is the same each run (learnable streets).
  // The stream derives from the ONE world-seed knob (core/seed.js) — change
  // CBZ.CONFIG.WORLD_SEED and every layer of the world re-rolls coherently.
  let rng = null;
  function armRng() { rng = CBZ.seedStream ? CBZ.seedStream("world") : (function () { let s = 90210; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(); }
  armRng();

  // (a build that can stop, config.js CBZ.steps: between its parts and between the
  // builders of the land; `city` is set long before the end, so whoever asks for the
  // finished one asks CBZ.buildCity, which finishes it; a builder that asks gets it as it is)
  let whole = null;
  CBZ.buildCity = CBZ.steps(function* (startX, startZ) {
    if (whole) return whole;
    if (CBZ.cityPools) CBZ.cityPools.reset();
    // loading-meter checkpoints (systems/bootprogress.js) — AFTER the memo
    // guard: a cached call is free and must not report a build step.
    if (CBZ.bootStep) CBZ.bootStep("city:core");
    if (CBZ.frontier?.layoutSteps) yield* CBZ.frontier.layoutSteps();
    armRng();
    const C = CBZ.CITY;
    const cx = C.center.x, cz = C.center.z;
    const sx = Number.isFinite(startX) ? startX : cx;
    const sz = Number.isFinite(startZ) ? startZ : cz;
    // GANG CITY STREAMS (core/citystream.js): boot the slice around the chosen
    // origin/saved spawn BEFORE landmass builders run so non-downtown origins
    // do not double-build downtown + origin before Frame 1.
    if (CBZ.streamBegin) CBZ.streamBegin(sx, sz);
    // BLK: the one-parcel block (lotHalf below); ROAD: the nominal street a
    // road record without its own `w` is taken to have. The slab's envelope is
    // the plan's (its quay roads' outer kerb, the seawall 26 m beyond it).
    const BLK = C.block, ROAD = C.road;

    const root = new THREE.Group();
    CBZ.scene.add(root);

    /* THE STREETS AND PARCELS COME FROM THE PLAN (city/downtown_plan.js).
       This was a loop: N+1 lines every 52 m both ways, one 30 m parcel in the
       middle of every block. The plan lays an avenue, a main street, three
       ordinary streets, a back lane and four quay roads, each with its own
       width and lanes, and two to six parcels on each block between them.
       (The even grid it replaced is deleted, fallback and all.) */
    if (!CBZ.downtownPlan) throw new Error("[city] city/downtown_plan.js did not load before city/world.js");
    const PLAN = CBZ.frontier ? CBZ.frontier.plan(cx, cz) : CBZ.downtownPlan(cx, cz);
    const xLines = PLAN.xLines.slice(), zLines = PLAN.zLines.slice();
    const xWidths = PLAN.xWidths.slice(), zWidths = PLAN.zWidths.slice();
    const xLanesN = PLAN.xLanes.slice(), zLanesN = PLAN.zLanes.slice();
    // blocks per axis (the plan keeps the two equal: the intersection table
    // is indexed i * (N + 1) + j by everything that walks it)
    const NX = xLines.length - 1, NZ = zLines.length - 1, N = NZ;
    // the mean pitch of the streets: a "one block" distance for the walkers
    // and pickers that ask for one (the streets are no longer evenly spaced)
    const step = (xLines[NX] - xLines[0]) / NX;
    const minX = xLines[0] - xWidths[0] / 2, maxX = xLines[NX] + xWidths[NX] / 2;
    const minZ = zLines[0] - zWidths[0] / 2, maxZ = zLines[NZ] + zWidths[NZ] / 2;
    const spanX = maxX - minX, spanZ = maxZ - minZ;
    // nearest street line to a coordinate (the lines are few and uneven)
    function nearLine(L, v) {
      let b = 0, bd = Infinity;
      for (let k = 0; k < L.length; k++) { const d = Math.abs(L[k] - v); if (d < bd) { bd = d; b = k; } }
      return b;
    }

    // ---- ground: the whole street layer (road, harbour apron, kerbs,
    //      footways, markings, lot pads) is ONE solved cross-section built by
    //      city/streetkit.js further down, once the lots exist. There is no
    //      base plane under the grid any more: nothing lies under the road to
    //      fight it for depth from the air. ----

    // ---- THE SEA: one giant water plane under city + island, so every map
    //      edge reads as COASTLINE instead of void (the perimeter wall becomes
    //      a seawall; the east bridge crosses a real harbor). ONE Lambert
    //      material with fog:true so the horizon melts into the daynight fog;
    //      its colour is lerped per-frame from the daynight cycle — a single
    //      material write, effectively free. It deliberately shares the island
    //      ocean's exact colour/shadow flags (expansion.js) so the batch pass
    //      folds both planes into one mesh still driven by THIS material. ----
    const seaMat = new THREE.MeshLambertMaterial({ color: 0x2f6f9e, fog: true });
    // ---- SEA OVERHAUL (flagged): the flat single-color plane becomes a
    //      segmented, vertex-tinted, gently animated sea (built at the END of
    //      buildCity, once every landmass has registered, so the depth tint
    //      can be baked from real distance-to-land). seaMat stays alive as
    //      the day/night colour master — expansion.js's island ocean plane
    //      still shares it, and the new sea copies its colour every frame.
    //      Revert: CBZ.CONFIG.SEA_OVERHAUL = false (old plane returns). ----
    const CFGW = (CBZ.CONFIG = CBZ.CONFIG || {});
    if (CFGW.SEA_OVERHAUL == null) CFGW.SEA_OVERHAUL = true;
    const SEA_Y = -0.48;                 // mean surface (three swells ride ±0.355)
    CBZ.SEA_Y = SEA_Y;                   // single source of truth for tooling
    // Publish the actual rendered sea footprint before cityWorldGeo runs.
    // Wildlife is built inside that pass, before the sea mesh itself is added,
    // and must never fall back to a pre-expansion hard-coded ocean coordinate.
    // Keep the sole ocean mesh beyond the longest city camera frustum. The old
    // 7km square ended inside aircraft sight range, so its hard edge exposed
    // the fog-coloured background and read as a second, flat kind of water.
    // The span is the world plan's (world/worldplan.js CBZ.WORLD_SEA_SPAN):
    // a plate that outgrew this record would have land the water system does
    // not know is coastline. The 16000 literal is only the fallback for a
    // build without the plan. Costs nothing: the rendered
    // ocean is a camera-centred disc (world/water_spec.js), so this sizes the
    // published BOUNDS record and the geometry's bounding box, not a mesh.
    const SEA_WORLD_SPAN = CFGW.SEA_OVERHAUL !== false
      ? (CBZ.WORLD_SEA_SPAN || 16000) : 12000;
    const SEA_WORLD_CX = CFGW.SEA_OVERHAUL !== false ? 310 : cx + 150;
    const SEA_WORLD_CZ = CFGW.SEA_OVERHAUL !== false ? -750 : cz - 200;
    CBZ.SEA_WORLD_BOUNDS = {
      minX: SEA_WORLD_CX - SEA_WORLD_SPAN / 2,
      maxX: SEA_WORLD_CX + SEA_WORLD_SPAN / 2,
      minZ: SEA_WORLD_CZ - SEA_WORLD_SPAN / 2,
      maxZ: SEA_WORLD_CZ + SEA_WORLD_SPAN / 2,
    };
    let seaMat2 = null;                  // the animated sea material (below)
    let seaUniforms = null;              // its LIVE uniform block (by reference)
    if (CFGW.SEA_OVERHAUL === false) {
      // legacy path: one giant flat plane, widened to 6200 so the whole
      // archipelago sits ON open water, not past the plane's edge.
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(6200, 6200), seaMat);
      sea.rotation.x = -Math.PI / 2; sea.position.set(cx + 150, -0.5, cz - 200);
      sea.receiveShadow = false; root.add(sea);
    }
    // THE BODY COLOUR OF THE OPEN SEA (owner's coastal reference, 2026-08-03).
    // 0x0d3b58 was a NAVY: blue channel nearly half again the green, which is
    // the colour of a swimming pool photographed through a grey sky, not of
    // cold northern ocean. The reference is a deep, saturated TEAL — green and
    // blue within a few percent of each other, with the green ahead of the blue
    // in sunlight — and it has to stay dark enough that the near field reads
    // opaque. Night keeps the same hue relationship at a tenth the luminance;
    // dusk is a mauve wash and is unchanged. water_spec.js publishes these so
    // the shader sea, the planar mirror and anything else asking "what colour
    // is the sea" read one table (degrade-safe: the literals stay as fallback).
    // (The fallbacks are the ORIGINAL navy: a build where water_spec.js failed
    // to load renders exactly the sea that shipped before this pass.)
    const TONES = CBZ.WATER_TONES || {};
    const seaDay = new THREE.Color(TONES.day != null ? TONES.day : 0x0d3b58),
      seaNight = new THREE.Color(TONES.night != null ? TONES.night : 0x04131d),
      seaDusk = new THREE.Color(TONES.dusk != null ? TONES.dusk : 0x34364d);
    // THE SEA WAS FROZEN. This block used to write the wave clock into a local
    // `seaTimeU` object and scroll `seaNormalTex.offset` — but the material's
    // uniforms had been built with THREE.UniformsUtils.merge(), and r128's
    // cloneUniforms() rebuilds every uniform object and CLONES every texture.
    // Both references were therefore severed at construction: uSeaTime stayed
    // 0.0 for the whole session and the ripple map never moved a pixel, so the
    // "animated" ocean was a still photograph of one instant of wave noise.
    // The uniform block below is now attached BY REFERENCE (see buildSea), and
    // world/water_spec.js's shared driver advances the clock, the sun vector
    // and the weather-driven chop for BOTH sea surfaces from one place.
    CBZ.onAlways(93, function () {
      if (!root.visible) return;                 // city hidden → other modes untouched
      const k = CBZ.dayness != null ? CBZ.dayness : 1;
      seaMat.color.copy(seaNight).lerp(seaDay, k);
      if (CBZ.duskness) seaMat.color.lerp(seaDusk, CBZ.duskness * 0.5);
      // the shader sea lights itself from the scene's key light and sky
      if (coast) {
        const eye = CBZ.camera.position;
        if (CBZ.shoreCurrent() !== coast) CBZ.shoreUse(coast);
        coast.tick(eye.x, eye.z, CBZ.deviceClass === "phone" ? 1.2 : 1.6);
        if (coast.strip) coast.strip.tick(eye.x, eye.z);
      }
      if (seaMat2 && CBZ.waterDriveCommonUniforms) CBZ.waterDriveCommonUniforms(seaUniforms);
    });
    /* THE SHORE (world/water_shore.js): waves, wet sand and the beach itself,
       in a field that follows the eye along two hundred kilometres of coast.
       What the drawn sea and the swimmer ask is the same signed distance. */
    let coast = null;
    function shoreLay(city, shoreAt) {
      const T = city.mapTerrain, B = city.shore && city.shore.beach, wf = CBZ.waterField;
      const band = function (v, a, b, w) { const t = Math.max(0, Math.min(1, Math.min(v - a, b - v) / w)); return t * t * (3 - 2 * t); };
      coast = CBZ.cityShore = CBZ.shoreFollow({
        signed: wf && wf.coastAt ? wf.coastAt : shoreAt, raw: shoreAt, seaY: SEA_Y, inland: T.inlandWaterAt, solid: CBZ.shoreStoneAt,
        // the town beach looks on a channel the open sea does not reach, and has waves because it is a beach
        open: B ? function (x, z, e) { return Math.max(e, 0.55 * band(x, B.x0 - 14, B.x1 + 14, 26) * band(z, city.minZ - 72, city.minZ + 4, 20)); } : null,
        breaker: 1.05, runup: 4.2, slope: 0.07,
      });
      // (a country with a height field of its own has its own sand)
      if (!T.heightAt && CBZ.shoreStrip) CBZ.shoreStrip({
        parent: root, field: coast, sand: CBZ.SEA_SAND,
        ready: function (m) { return CBZ.terrainFogScale ? CBZ.terrainFogScale(m, 0.08) : m; },
      });
    }

    // ---- roads: the drivable centre-line records every system reads ----
    // (traffic, props, roadrules junctions, approach, minimap...). The
    // DRAWN street comes from city/streetkit.js below; these records keep
    // their historical shape. `grid: true` is additive: it tells
    // props.js's junction pass that the kit already drew these corners.
    const roads = [];     // {x,z,vertical,len,w[,avenue,lanesPerDir,laneW],grid}
    const TRAF = (C.traf) || {};
    const lanesPerDir = Math.max(1, (TRAF.lanesPerDir != null ? TRAF.lanesPerDir : 2) | 0);
    const laneW = (TRAF.laneW != null ? TRAF.laneW : 3.6);
    // ---- THE AVENUE ---------------------------------------------------------
    // Two 3.6 m lanes each way, a raised 0.7 m median with a double yellow each
    // side of it, a parking lane at each kerb. Stamped onto its road record
    // (avenue: true, median, medianW). Every street carries its own width and
    // lanes (w, lanesPerDir, laneW): the lane contract (config.js
    // CBZ.roadLanes) reads them, so traffic drives each street as it is drawn.
    // (the plan has ONE avenue, the widest street in town, with the median;
    // the fallback grid keeps the old two)
    const AVENUE_LINES = [];
    PLAN.xStreets.forEach(function (st, i) { if (st.median) AVENUE_LINES.push(i); });
    function isAvenueLine(i) { return AVENUE_LINES.indexOf(i) >= 0; }
    const AVE_MEDIAN = 0.7;
    // a street's lane width: the contract's 3.6 m, or what its half holds
    function laneWidthOf(w, n) { return Math.min(laneW, (w / 2) / Math.max(1, n)); }
    xLines.forEach((x, i) => {              // streets that run along z
      const n = xLanesN[i] || lanesPerDir, st = PLAN.xStreets[i];
      const seg = { x, z: (minZ + maxZ) / 2, vertical: true, len: spanZ, w: xWidths[i], grid: true,
        lanesPerDir: n, laneW: laneWidthOf(xWidths[i], n) };
      seg.name = st.name; seg.cls = st.cls;
      // (median/medianW: the lane contract's own fields, config.js CBZ.roadLanes)
      if (isAvenueLine(i)) { seg.avenue = true; seg.median = true; seg.medianW = AVE_MEDIAN; }
      roads.push(seg);
    });
    zLines.forEach((z, j) => {              // streets that run along x
      const n = zLanesN[j] || lanesPerDir, st = PLAN.zStreets[j];
      const seg = { x: (minX + maxX) / 2, z, vertical: false, len: spanX, w: zWidths[j], grid: true,
        lanesPerDir: n, laneW: laneWidthOf(zWidths[j], n) };
      seg.name = st.name; seg.cls = st.cls;
      roads.push(seg);
    });

    // ---- intersections (signal phase records; the paint is the kit's) ----
    /* WHO GIVES WAY. Not every crossing is a set of lights:
         bend    the four corners of the quay roads: one road turning, two
                 legs, nothing to give way to. No masts, no stop bar, the
                 lines curve round (city/streetkit.js).
         stop    where the back lane meets a street: the lane is the minor
                 road. A STOP sign and a stop bar on the lane's approaches
                 (world/street_furniture.js, city/streetkit.js), the street
                 runs through; a car on the lane stops, looks and goes
                 (vehicles.js), a walker looks and crosses (streetlife.js).
                 it.stop: "x" = traffic along x stops (the lane runs along x).
         signal  everything else: lights on the one phase clock (traffic.js).
       noSignal stays the one flag the readers of lights check (props.js
       stands no masts, traffic.js and vehicles.js read no red). */
    const CONTROL = [];
    const intersections = [];
    xLines.forEach((x, i) => zLines.forEach((z, j) => {
      const bend = (i === 0 || i === NX) && (j === 0 || j === NZ);
      const laneX = PLAN.xStreets[i].cls === "lane", laneZ = PLAN.zStreets[j].cls === "lane";
      const ctl = bend ? { kind: "bend" }
        : (laneX !== laneZ ? { kind: "stop", minor: laneZ ? "x" : "z" } : { kind: "signal" });
      CONTROL[i * (NZ + 1) + j] = ctl;
      // hx / hz: the junction box's half extents (the two streets' own half widths)
      intersections.push({ x, z, i, j, hx: xWidths[i] / 2, hz: zWidths[j] / 2, phase: (i + j) % 2 === 0 ? 0 : 1, t: rng() * 6, ns: true, light: null,
        noSignal: ctl.kind !== "signal", control: ctl.kind, stop: ctl.kind === "stop" ? ctl.minor : null });
    }));

    // ---- blocks: lots + a DISTRICT-flavoured lot pad ----
    // GROUND IDENTITY (why: you should know WHERE you are — and where the
    // money is — without the map): city/cityground.js reads the district off
    // each lot — lawns and planting beds on the residential streets, trampled
    // turf and perimeter walks in the projects, pavers downtown, poured slabs
    // on the shopping streets, cracked yard asphalt in the industrial blocks.
    // (district field hoisted here — the lot pads need it at build time;
    // the spawn-weight pickers further down reuse these same definitions)
    const DISTRICTS = (C.districts && C.districts.length) ? C.districts : [];
    // The footway is 2 m inside the block's kerb line; the block's pad (one
    // mesh per block, below) is everything behind it.
    const FOOTWAY = PLAN.footway;
    const LOT_HALF = (BLK - 4) / 2;
    const lots = [], lotPads = [], blocks = [];
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) lotPads.push({ bi: i, bj: j });
    /* A PARCEL (plan): cx/cz/w/d as ever; `i`/`j` its column and row among
       the parcels (one parcel each, so they still key a parcel); `bi`/`bj`
       the block it stands on; `face` the street front its door is on;
       `fronts` which of its edges are on a street; `plan` what stands on it
       (city/buildings.js reads it). `grid`: its kerb, footway and driveway
       mouth are the street kit's. */
    for (const l of PLAN.lots) lots.push(l);
    for (const b of PLAN.blocks) blocks.push(b);
    for (const b of blocks) { const D = DISTRICTS[b.district]; b.kind = D ? D.kind : null; b.name = D ? D.name : null; }
    function blockOf(bi, bj) { return blocks[bi * NZ + bj] || null; }

    // ---- THE STREET (city/streetkit.js): road + harbour apron, rounded
    //      kerbs, footways, ramps, driveway mouths, markings, ironwork. ----
    // The driveway mouths come from the SAME solve approach.js uses (on the
    // street front the plan gave the parcel) so the dropped kerb and the
    // driveway can never disagree.
    // A block has as many crossings as it has ways in: a parcel whose trade
    // takes cars across the footway (the motel court, the car dealer, the
    // chop shop; every parcel on the fallback grid), and the gate of each
    // car park and yard behind the parcels. The kit takes a list per block.
    const driveways = [];
    function addDrive(bi, bj, d) { const k = bi * NZ + bj; (driveways[k] || (driveways[k] = [])).push(d); }
    for (const lot of lots) {
      if (!lot.plan.drive) continue;
      const ap = CBZ.cityLotApproach ? CBZ.cityLotApproach(lot, { x: cx, z: cz }) : null;
      if (!ap) continue;
      addDrive(lot.bi, lot.bj, ap.nx
        ? { face: ap.nx > 0 ? "x+" : "x-", at: ap.z, half: ap.half, flare: 1.1 }
        : { face: ap.nz > 0 ? "z+" : "z-", at: ap.x, half: ap.half, flare: 1.1 });
    }
    for (const g of PLAN.ground) for (const gt of [g.gate, g.gate2]) {
      if (!gt || g.bi < 0) continue;
      addDrive(g.bi, g.bj, { face: gt.face, at: gt.face[0] === "x" ? gt.z : gt.x, half: 3.0, flare: 1.1 });
    }
    // THE KERB RETURN AT EACH JUNCTION: the radius roadrules.js solves for
    // THAT pair of streets (AASHTO design vehicle less the parking offset,
    // capped by the 2 m footway: ~4.8 m), and the kit caps it at the
    // narrower street's half width. Only the back lane's own corners come
    // down to its 3.5 m; the avenue's and Main Street's keep 4.8. (One
    // radius for the grid used to be capped by the back lane everywhere.)
    const cornerR = CBZ.roadCornerRadius ? CBZ.roadCornerRadius(roads[0], roads[NX + 1], 2.0) : 4.8;
    const cornerRAt = function (i, j) {
      return CBZ.roadCornerRadius ? CBZ.roadCornerRadius(roads[i], roads[NX + 1 + j], 2.0) : cornerR;
    };
    // a new world: the previous build's streets (downtown + every town the
    // same kit laid) leave the floor registry before this one's are laid
    yield;
    if (CBZ.streetKit && CBZ.streetKit.reset) CBZ.streetKit.reset();
    const street = CBZ.streetKit ? CBZ.streetKit.build({
      root, xLines, zLines, ROAD, BLK, apron: CBZ.frontier ? 2 : undefined, lotHalf: LOT_HALF, footway: FOOTWAY, cornerR, cornerRAt,
      junctionControl: function (i, j) { return CONTROL[i * (NZ + 1) + j]; },
      // the bays wait for the bus stops (finishRed, below the props pass)
      deferBays: true,
      xWidths, zWidths, xLanes: xLanesN, zLanes: zLanesN,
      laneW, lanesPerDir, aveMedian: AVE_MEDIAN,
      isAvenue: isAvenueLine,
      // painted turn arrows where the two-lane streets meet (the avenue and Main Street)
      isMidtown: function (i, j) { return xLanesN[i] > 1 && zLanesN[j] > 1; },
      driveways,
    }) : null;
    // each junction knows its own kerb return (props.js stands the signal
    // poles behind it, the STOP signs and the kerb furniture start past it)
    if (street) for (const it of intersections) it.cornerR = street.solve.Rat(it.i, it.j);
    if (!street) console.error("[city] city/streetkit.js did not load: the grid has no streets");
    const SP = street ? street.profile : { yRoad: 0, yWalk: 0, yLot: 0 };
    // lot pads: ONE mesh for every parcel, a fan to the footway's own back
    // edge, wearing THE CITY GROUND (city/cityground.js): what each parcel is
    // made of (lawn, beds, driveway, pavers, poured slabs, yard asphalt,
    // gravel, park paths) is a splat baked from the real lot, not a tile.
    // Was: a two-tone checker lawn under a photo, a flat-colour yard and a
    // 6 m slab canvas, one per district, three draw calls.
    yield;
    if (street) {
      const gmat = CBZ.cityGround
        ? CBZ.cityGround.material({ lots, districts: DISTRICTS, xLines, zLines, ground: PLAN.ground })
        : new THREE.MeshLambertMaterial({ color: 0x77766f });
      street.lotMesh("lot-ground", lotPads, gmat, 1 / 8);
    }
    // the raised concrete MEDIAN on the two avenues, stopping short of the
    // stop bars so the crosswalk and the junction stay open (one merged mesh)
    // It was a flat-grey BoxGeometry (unit UVs, no texture): a placeholder slab
    // down the middle of the avenue. It is cut from the SAME granite kerb stone
    // the footway kerbs use (streetkit's kerb atlas: top band v 0.53-0.98, sawn
    // face v < 0.5, 1 m stones along u), so the island reads as kerbed concrete
    // with road grime up its faces, and its noses are rounded like a real one.
    if (street) {
      const kTex = street.kerbTexture || null;
      const medMat = kTex ? new THREE.MeshLambertMaterial({ map: kTex }) : mat(0x6f737a);
      if (kTex && CBZ.terrainFogScale) CBZ.terrainFogScale(medMat, 0.10);
      const P = [], Nn = [], U = [];
      const yB = SP.yRoad - 0.02, yT = SP.yRoad + 0.17, H = yT - yB;
      const vFace0 = Math.max(0, 0.5 - (H / 0.32) * 0.5);
      // one triangle, wound so its face normal agrees with n (never trust the
      // hand-ordered ring to be CCW in three's left-handed top view)
      function tri(a, b, c, n, ua, ub, uc) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
        const L = d < 0 ? [[a, ua], [c, uc], [b, ub]] : [[a, ua], [b, ub], [c, uc]];
        for (const [p, uv] of L) { P.push(p[0], p[1], p[2]); Nn.push(n[0], n[1], n[2]); U.push(uv[0], uv[1]); }
      }
      function quad(a, b, c, d, n, ua, ub, uc, ud) { tri(a, b, c, n, ua, ub, uc); tri(a, c, d, n, ua, uc, ud); }
      const medPlats = [];
      function medianRun(x, z0, z1) {
        const hw = AVE_MEDIAN / 2, R = hw, SEG = 6;
        // its top is a step up off the road (no collider: a car mounts it)
        medPlats.push({ minX: x - hw, maxX: x + hw, minZ: z0, maxZ: z1, top: yT });
        // outline: straight sides + a semicircular nose at each end (CCW from above)
        const ring = [];
        for (let k = 0; k <= SEG; k++) { const a = Math.PI + (k / SEG) * Math.PI; ring.push([x + Math.cos(a) * R, z0 + R + Math.sin(a) * R]); }
        for (let k = 0; k <= SEG; k++) { const a = (k / SEG) * Math.PI; ring.push([x + Math.cos(a) * R, z1 - R + Math.sin(a) * R]); }
        // top: fan from the centre line (granite top band)
        const cz = (z0 + z1) / 2;
        let s = 0;
        const along = [0];
        for (let k = 1; k <= ring.length; k++) { const a = ring[k - 1], b = ring[k % ring.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); along.push(s); }
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          const vA = 0.53 + 0.45 * (a[0] - (x - hw)) / (2 * hw), vB = 0.53 + 0.45 * (b[0] - (x - hw)) / (2 * hw);
          // top triangle (centre, b, a) faces +y
          tri([x, yT, cz], [b[0], yT, b[1]], [a[0], yT, a[1]], [0, 1, 0], [cz / 4, 0.755], [b[1] / 4, vB], [a[1] / 4, vA]);
          // side face, outward normal
          const mx = (a[0] + b[0]) / 2 - x, mz = (a[1] + b[1]) / 2 - Math.min(Math.max((a[1] + b[1]) / 2, z0 + R), z1 - R);
          const nl = Math.hypot(mx, mz) || 1, n = [mx / nl, 0, mz / nl];
          const u0 = along[k] / 4, u1 = along[k + 1] / 4;
          quad([a[0], yB, a[1]], [a[0], yT, a[1]], [b[0], yT, b[1]], [b[0], yB, b[1]], n, [u0, vFace0], [u0, 0.5], [u1, 0.5], [u1, vFace0]);
        }
      }
      AVENUE_LINES.forEach((i) => {
        const x = xLines[i];
        for (let j = 0; j < NZ; j++) {
          // (the nose clears each crossing street's own stop bar)
          const z0 = zLines[j] + street.solve.stopFar(zWidths[j] / 2) + 0.8, z1 = zLines[j + 1] - street.solve.stopFar(zWidths[j + 1] / 2) - 0.8;
          if (z1 - z0 < 1.5) continue;
          medianRun(x, z0, z1);
        }
      });
      if (medPlats.length) {
        if (CBZ.platformAddMany) CBZ.platformAddMany(medPlats);
        else { CBZ.platforms = CBZ.platforms || []; for (const p of medPlats) CBZ.platforms.push(p); }
      }
      if (P.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
        g.computeBoundingSphere();
        const med = new THREE.Mesh(g, medMat);
        med.name = "avenue-medians";
        med.userData.terrain = true;
        med.castShadow = false; med.receiveShadow = true; med.matrixAutoUpdate = false; med.updateMatrix(); root.add(med);
      }
    }

    // ---- perimeter: the quay parapet. city/quayside.js draws it; this lays
    //      its collider (the drawn parapet's box, jumpable into the water). ----
    function wall(x, z, w, d) {
      // visible cap: full length along the seawall, 1.4m thick, knee-high.
      // The collider uses those same visible dimensions and height. Walking
      // into it stops you like any wall, but a jump clears it into the harbor.
      const vw = w >= d ? w : 1.4, vd = d > w ? d : 1.4;
      // city/quayside.js draws this run as a stone quay (parapet, coping,
      // wall face, bollards, ladders); the collider below is the parapet
      (CBZ._seawallRuns = CBZ._seawallRuns || []).push(w >= d
        ? { x0: x - vw / 2, z0: z, x1: x + vw / 2, z1: z }
        : { x0: x, z0: z - vd / 2, x1: x, z1: z + vd / 2 });
      const col = { minX: x - vw / 2, maxX: x + vw / 2, minZ: z - vd / 2, maxZ: z + vd / 2, y0: 0, y1: 0.55 };
      CBZ.colliders.push(col);
    }
    /* EVERY SEAWALL RUN GOES THROUGH THE SHARED ROAD-GAP LAW.
       (city/roadrules.js, CBZ.roadGapDefer.) The three authored gates below are
       KEPT — they are the degrade path, and they are what this file draws with
       no roadrules.js at all or with ROAD_GAP_RUNS off — but they are no longer
       the only way a road gets through this wall. Each of them exists because
       somebody drove into an invisible knee-wall at ONE causeway mouth and
       typed the hole in by hand, in this file, against a constant owned by a
       different one; a fourth approach reaching this coast used to get nothing.
       Now the law that already knows where every road is opens its own hole.

       DEFERRED, and that is the whole reason roadGapDefer exists: this runs
       inside buildCity's main body, hundreds of lines BEFORE cityWorldGeo()
       hands `city` to the landmass builders that push the causeway records. A
       run split here and now would be split against an empty road list. The
       closure is called back at order 98.6, once every road in the world
       exists, and draws exactly the pieces this file would have drawn. */
    const EW = minX - 26, EE = maxX + 26, ES = minZ - 26, EN = maxZ + 26, T = 1.4;
    function gapWall(x, z, w, d) {
      if (CBZ.frontier) return;
      if (!CBZ.roadGapDefer) return wall(x, z, w, d);
      const horiz = w >= d;
      const x0 = horiz ? x - w / 2 : x, x1 = horiz ? x + w / 2 : x;
      const z0 = horiz ? z : z - d / 2, z1 = horiz ? z : z + d / 2;
      // `min`: a piece shorter than the wall is THICK is not a wall, it is a
      // stub — and wall() picks its own long axis from w >= d, so a 2 m stub of
      // a 4 m-thick seawall would be drawn rotated. Drop it instead.
      return CBZ.roadGapDefer(x0, z0, x1, z1,
        { id: "world:seawall", thick: horiz ? d : w, min: (horiz ? d : w) + 0.5 },
        function (s) {
          wall((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2,
            horiz ? Math.abs(s.x1 - s.x0) : w,
            horiz ? d : Math.abs(s.z1 - s.z0));
        });
    }
    // THE BEACH GAP: the south seawall opens over one stretch — city/beach.js
    // lays sand there and the shore must run straight into the water (no
    // knee-wall, no cap). The wall resumes either side of the span.
    // BEACH_V2 (2026-08-16): the span grows 100 → 160 m. A city beach one
    // block long read as an amenity strip, not a coastline. Every consumer —
    // the sand, the swash apron, the minimap band, the stash spots — reads
    // this pair off the descriptor, so the wider opening propagates without
    // another file changing. ?cfg_BEACH_V2=0 → the old 100 m gap.
    if (CBZ.CONFIG.BEACH_V2 == null) CBZ.CONFIG.BEACH_V2 = true;
    const BEACH2 = CBZ.CONFIG.BEACH_V2 !== false;
    const BX0 = cx - (BEACH2 ? 150 : 110), BX1 = cx + (BEACH2 ? 10 : -10);
    gapWall((EW + BX0) / 2, ES, BX0 - EW, T); gapWall((BX1 + EE) / 2, ES, EE - BX1, T);
    // THE NORTH CAUSEWAY GATE: city/island_airport.js runs a 24m-wide highway
    // causeway straight across the harbor from the mainland's NORTH edge (centred
    // on cx) up to the airport island. The north seawall MUST open for it, or the
    // player hits an invisible knee-wall at the causeway mouth while NPC cars
    // (which navigate by region-clamp, not colliders) drive right through. The
    // gap matches the deck width; the causeway's own side curbs carry the
    // fall-guard line across the opening, so no car can slip off into the sea.
    const NGATE = 26;                                   // ≥ 24m deck width
    gapWall((EW + (cx - NGATE / 2)) / 2, EN, (cx - NGATE / 2) - EW, T);
    gapWall(((cx + NGATE / 2) + EE) / 2, EN, EE - (cx + NGATE / 2), T);
    // THE WEST CAUSEWAY GATE: city/island_military.js runs the 24m-wide highway
    // causeway from the mainland's WEST edge (authored centred on cz, z=-700)
    // out to the military base. Same fix as the north gate — open the seawall
    // or the player hits an invisible knee-wall at the mouth while NPC cars
    // (region-clamp, not colliders) drive through. The deck's z-band rides the
    // military world-layout dial (island_military.js CW_* = CEN_Z ∓ 12), so
    // the GATE rides the same dial — a gate fixed at cz would leave the wall
    // solid across the moved mouth with a useless gap 150u away. The airport
    // (north) gate stays on cx: that causeway's mainland lane never moves.
    const WGATE = 26;                                   // ≥ 24m deck width
    const _MILW = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const wgz = cz + _MILW.dz;                          // deck centreline == CEN_Z
    // ...WHEN THE DECK LANDS ON THIS WALL AT ALL. The world plan stands Fort
    // Brandt out in the woods, so its deck passes kilometres north of the
    // downtown and the west seawall is whole. (Unguarded, a gate "at" a z
    // outside the wall's own span made the second piece run on past the
    // corner to the gate: a seawall standing in open country.)
    if (wgz - WGATE / 2 > ES + T && wgz + WGATE / 2 < EN - T) {
      gapWall(EW, (ES + (wgz - WGATE / 2)) / 2, T, (wgz - WGATE / 2) - ES);
      gapWall(EW, ((wgz + WGATE / 2) + EN) / 2, T, EN - (wgz + WGATE / 2));
    } else gapWall(EW, (ES + EN) / 2, T, EN - ES);
    // The east wall has a real road gate. city/expansion.js continues this
    // centre cross-street across a bridge into the island district.
    const GATE = 22;
    gapWall(EE, (ES + (cz - GATE / 2)) / 2, T, cz - GATE / 2 - ES);
    gapWall(EE, ((cz + GATE / 2) + EN) / 2, T, EN - (cz + GATE / 2));
    // the gates above, for what is laid between the grid and this wall (the
    // quay walk, city/downtown_blocks.js): a road comes through each one.
    // side: which wall ("x-" west, "x+" east, "z-" the beach side, "z+" the
    // causeway side); a0..a1 along it.
    const SHORE_GATES = [
      { side: "z+", a0: cx - NGATE / 2, a1: cx + NGATE / 2 },
      { side: "x+", a0: cz - GATE / 2, a1: cz + GATE / 2 },
    ];
    if (wgz - WGATE / 2 > ES + T && wgz + WGATE / 2 < EN - T) SHORE_GATES.push({ side: "x-", a0: wgz - WGATE / 2, a1: wgz + WGATE / 2 });

    // ---- waypoint helpers ----
    // the parcel in column i, row j (the plan's parcel lattice)
    function lotAt(i, j) { return lots.find((l) => l.i === i && l.j === j); }
    // the parcels on block (bi, bj)
    function lotsOnBlock(bi, bj) { const b = blockOf(bi, bj); return b ? b.lots : []; }
    /* A POINT ON THE FOOTWAY IN FRONT OF A PARCEL. A parcel used to be alone
       on its block, so all four of its edges were footway. Now its side and
       back edges are a neighbour, a yard or a passage: only the edges the
       plan says are on a street (`fronts`) are picked. 1.0 m out: the middle
       of the 2 m footway. (A parcel with no street edge, the park in the
       square, is walked all round: it stands in paving.) */
    const EDGE_OUT = 1.0;
    function sidewalkOf(l, r) {
      const F = l.fronts && l.fronts.length ? l.fronts : [0, 1, 2, 3];
      const edge = F[(r() * F.length) | 0];
      const t = (r() - 0.5) * (edge < 2 ? l.w : (l.d || l.w)) * 0.92;
      if (edge === 0) return { x: l.cx + t, z: l.cz - (l.d || l.w) / 2 - EDGE_OUT };
      if (edge === 1) return { x: l.cx + t, z: l.cz + (l.d || l.w) / 2 + EDGE_OUT };
      if (edge === 2) return { x: l.cx - l.w / 2 - EDGE_OUT, z: l.cz + t };
      return { x: l.cx + l.w / 2 + EDGE_OUT, z: l.cz + t };
    }
    function randomSidewalkPoint() { return sidewalkOf(lots[(rng() * lots.length) | 0], rng); }
    // the centre of a travel lane of road r, either direction (its own lanes)
    function laneOffsetOf(r, sign) {
      const L = CBZ.roadLanes ? CBZ.roadLanes(r) : null;
      return sign * (L ? L.medianHalf + 0.5 * L.laneW : (r.w || ROAD) * 0.22);
    }
    function randomRoadPoint() {
      const r = roads[(rng() * roads.length) | 0];
      const along = (rng() - 0.5) * r.len * 0.9;
      const lane = laneOffsetOf(r, rng() < 0.5 ? -1 : 1);
      return r.vertical ? { x: r.x + lane, z: r.z + along, vertical: true }
                        : { x: r.x + along, z: r.z + lane, vertical: false };
    }
    function nearestIntersection(x, z) {
      // Intersections are every x line against every z line, so the nearest
      // one is the independently nearest line on each axis (the lines are
      // unevenly spaced: found by scan, five a side).
      return intersections[nearLine(xLines, x) * (NZ + 1) + nearLine(zLines, z)];
    }
    // ---- DISTRICT FIELD: busy and quiet by DESIGN -----------------------
    // WHY: pacing. config.js CITY.districts gives every 2×2-lot quadrant a
    // personality (downtown packed, docks sparse) so foot traffic, casting
    // and cop beats differ by neighbourhood and "where do I do this crime"
    // is a real decision. Same 3×3 carve + names as turf.js zones, so the
    // takeover map and the population field agree. All weights live in
    // config; the pickers below are deterministic from the caller's rng,
    // so the harness world stays stable.
    // the plan knows which district every parcel, street and yard is in
    function districtAt(x, z) { return DISTRICTS[PLAN.districtIndexAt(x, z)] || null; }
    // OFFICE-TOWER POLICY (consumed by city/buildings.js): which towers are
    // workplaces. A parcel is what the plan says it is (none is an office
    // block yet: the towers on the plan are homes and flats).
    function officeLot(lot) { return !!(lot && lot.plan && lot.plan.use === "office"); }
    // cumulative lot weights, built once per key (no rng draws → world build
    // is byte-identical to before; only the CALLERS' picks redistribute).
    function lotCum(key) {
      const cum = new Float64Array(lots.length);
      let t = 0;
      for (let k = 0; k < lots.length; k++) {
        const d = DISTRICTS[lots[k].district];
        t += d && d[key] != null ? d[key] : 1;
        cum[k] = t;
      }
      return { cum, total: t };
    }
    const popW = lotCum("pop"), copW = lotCum("cops");
    function pickWeightedLot(w, r) {
      if (!(w.total > 0)) return lots[(r() * lots.length) | 0];
      const x = r() * w.total;
      for (let k = 0; k < w.cum.length; k++) if (x <= w.cum[k]) return lots[k];
      return lots[lots.length - 1];
    }
    // density-weighted sidewalk point: downtown draws ~4× the docks. Pass your
    // own rng for a deterministic stream; defaults to the city rng.
    function weightedSidewalkPoint(r) { r = r || rng; return sidewalkOf(pickWeightedLot(popW, r), r); }
    // cop-beat point: a road lane point bordering a cops-weighted lot, so
    // police presence follows the money (heavy downtown, thin at the docks).
    // police.js can swap its randomRoadPoint() calls for this — same shape.
    function copBeatPoint(r) {
      r = r || rng;
      const l = pickWeightedLot(copW, r);
      const sg = r() < 0.5 ? -1 : 1;
      // the streets round the parcel's BLOCK (bi/bj index the street lines)
      if (r() < 0.5) {                    // a bordering street that runs along z
        const k = l.bi + (r() < 0.5 ? 0 : 1);
        return { x: xLines[k] + laneOffsetOf(roads[k], sg), z: l.cz + (r() - 0.5) * l.d, vertical: true };
      }
      const k = l.bj + (r() < 0.5 ? 0 : 1);          // a bordering cross-street
      return { x: l.cx + (r() - 0.5) * l.w, z: zLines[k] + laneOffsetOf(roads[NX + 1 + k], sg), vertical: false };
    }

    function clampRect(p, x0, x1, z0, z1) {
      return { x: Math.max(x0, Math.min(x1, p.x)), z: Math.max(z0, Math.min(z1, p.z)) };
    }
    function clampCircle(p, x, z, radius) {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1;
      const s = radius / d;
      return { x: x + dx * s, z: z + dz * s };
    }
    const _lastReg = new WeakMap();
    // (the nearest so far; a function of its own for every actor and step was half a
    // kilobyte each for the collector)
    let _cpx = 0, _cpz = 0, _cbx = 0, _cbz = 0, _cbd = 0;
    function tryPt(qx, qz) { const d = (qx - _cpx) * (qx - _cpx) + (qz - _cpz) * (qz - _cpz); if (d < _cbd) { _cbd = d; _cbx = qx; _cbz = qz; } }
    function clampToCity(p, r) {
      // This helper is containment for autonomous actors, not a player/world
      // boundary. The player and their current vehicle must be allowed to leave
      // every registered region; visible geometry, terrain and water own that.
      const P = CBZ.player;
      if (P && (p === P.pos || (P._vehicle && p === P._vehicle.pos))) return;
      r = r || 0.6;
      const x0 = minX - 22 + r, x1 = maxX + 22 - r;
      const z0 = minZ - 22 + r, z1 = maxZ + 22 - r;
      if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) return;

      // city/expansion.js installs these after the base descriptor exists.
      // Treat the mainland, bridge and island as one connected walkable union.
      const A = city && city.annex, B = city && city.bridge;
      if (B && p.x >= B.minX + r && p.x <= B.maxX - r && p.z >= B.minZ + r && p.z <= B.maxZ - r) return;
      // (the annex's ground is its outline: the promenade and its corners
      // stand outside the disc its radius describes)
      if (A && (A.inside ? A.inside(p.x, p.z, r) : Math.hypot(p.x - A.cx, p.z - A.cz) <= A.radius - r)) return;

      // worldmap.js islands & biomes (+ their bridges) register here as a
      // connected walkable union — same treatment as the mainland/annex.
      const regs = city && city.regions;
      if (regs && CBZ.cityRegionHit) {
        // the region this actor stood in last time first: 84 calls a frame,
        // each walking all ~220 regions, was ~11 MB/s of boxed numbers
        const last = _lastReg.get(p);
        if (last && CBZ.cityRegionHit(last, p.x, p.z, r)) return;
        for (let i = 0; i < regs.length; i++) if (CBZ.cityRegionHit(regs[i], p.x, p.z, r)) { _lastReg.set(p, regs[i]); return; }
      }

      // the nearest point of the union, WITHOUT an object per candidate: this
      // runs for every autonomous actor outside every region, every frame
      // (one {x,z} per registered region each call: ~11 MB/s of garbage in
      // the phone drive)
      const px = p.x, pz = p.z;
      const bx = Math.max(x0, Math.min(x1, px)), bz = Math.max(z0, Math.min(z1, pz));
      const bd = (bx - px) * (bx - px) + (bz - pz) * (bz - pz);
      _cpx = px; _cpz = pz; _cbx = bx; _cbz = bz; _cbd = bd;
      if (B) tryPt(Math.max(B.minX + r, Math.min(B.maxX - r, px)), Math.max(B.minZ + r, Math.min(B.maxZ - r, pz)));
      if (A && A.nearest) { const q = A.nearest(px, pz, r); tryPt(q.x, q.z); }
      else if (A) {
        const dx = px - A.cx, dz = pz - A.cz, d = Math.hypot(dx, dz) || 1, s = (A.radius - r) / d;
        tryPt(A.cx + dx * s, A.cz + dz * s);
      }
      if (regs) {
        for (let i = 0; i < regs.length; i++) {
          const reg = regs[i]; if (!reg) continue;
          if (reg.kind === "circle") {
            const dx = px - reg.cx, dz = pz - reg.cz, d = Math.hypot(dx, dz) || 1;
            const rad = Math.max(0, reg.r + (reg.pad || 0) - r);
            if (d <= rad) tryPt(px, pz); else tryPt(reg.cx + dx / d * rad, reg.cz + dz / d * rad);
          } else if (reg.minX != null) {
            const pad = reg.pad || 0;
            tryPt(Math.max(reg.minX - pad + r, Math.min(reg.maxX + pad - r, px)), Math.max(reg.minZ - pad + r, Math.min(reg.maxZ + pad - r, pz)));
          }
        }
      }
      p.x = _cbx; p.z = _cbz;
    }

    // ---- THE CITY FLOOR IS THE DRAWN STREET ----
    // The street kit samples every road, kerb, footway, ramp and apron vertex
    // from ONE analytic surface (street.heightAt), so physics reads that same
    // function: the player and peds step up the 13 cm kerb, walk down the
    // corner ramps, and cars roll over the driveway aprons, exactly on what
    // is drawn. Off the grid it returns null and the registered terrain
    // oracle (Mount Mercy etc.) owns the answer; where real terrain is higher
    // it always wins.
    // Every street the kit lays registers itself, the downtown first and then
    // each town towngen grows during cityWorldGeo, so one query answers for
    // all of them: a town kerb is stepped up exactly like a downtown one.
    function streetY(x, z) {
      if (CBZ.streetKit && CBZ.streetKit.heightAt) return CBZ.streetKit.heightAt(x, z);
      return street ? street.heightAt(x, z) : null;
    }
    function realGround(x, z) {
      return CBZ.cityGroundHeightAt ? (+CBZ.cityGroundHeightAt(x, z) || 0) : 0;
    }
    function groundHeightAt(x, z) {
      const real = realGround(x, z);
      const s = streetY(x, z);
      const y = Math.max(0, real, s == null ? 0 : s);
      if (y > 0 || s != null || !CBZ.shoreFloorAt) return y;
      const b = CBZ.shoreFloorAt(x, z);      // the beach goes on down into the water (world/water_shore.js)
      return b === null ? 0 : b;
    }
    // top of the DRAWN ground — what a decal (blood, scorch, tyre smear)
    // seats on. With the street and the floor now the same surface this is
    // the floor itself; kept as its own export for the consumers that ask.
    function groundDecalYAt(x, z) { return groundHeightAt(x, z); }
    // the rendered support under a tyre (vehicles.js suspension probes)
    function vehicleSurfaceYAt(x, z) { return groundHeightAt(x, z); }

    city = {
      root, center: { x: cx, z: cz },
      // N blocks a side; `step` the MEAN street pitch (they are uneven now:
      // ask xLines/zLines, or a road's own `w`, for anything exact); BLK the
      // one-parcel block (parcel + footways); ROAD the nominal street width a
      // road record without its own `w` is taken to have.
      N, step, BLK, ROAD, xLines, zLines, minX, maxX, minZ, maxZ,
      // per street line: its width and lanes each way (same order as the lines)
      NX, NZ, xWidths, zWidths, xLanes: xLanesN, zLanes: zLanesN,
      // the blocks between the streets ({bi, bj, minX..maxZ, lots, district,
      // kind}) and the plan they came from (null on the fallback grid)
      blocks, blockOf, lotsOnBlock, plan: PLAN,
      lots, roads, intersections, rng,
      // street census (ba preset city-roads-traffic reads the first two):
      // road-surface vertices, lane/crosswalk paint quads (every one worn in
      // the shader), and the full street-kit breakdown
      roadLook: street ? Object.assign({ fieldVertices: street.stats.roadVerts, wornDashes: street.stats.paintQuads }, street.stats)
                       : { fieldVertices: 0, wornDashes: 0 },
      // the solved cross-section (heights, corner radius, crosswalk and stop
      // bar setbacks) for anything that dresses the street: furniture seats
      // on `heightAt`, a pole goes behind `cornerR`, etc.
      street: street ? {
        yRoad: SP.yRoad, yWalk: SP.yWalk, yLot: SP.yLot, kerbTop: SP.kerbTop, gutter: SP.gutter,
        footway: street.solve.FW, cornerR: street.solve.R,
        crosswalk: { near: street.solve.cw0, far: street.solve.cw1 },
        stopBar: { near: street.solve.stop0, far: street.solve.stop1 },
        heightAt: street.heightAt, regionAt: street.regionAt,
        // the kerb furniture pass (city/props.js kerbFurniture) walks the
        // solved grid and reads the profile; without these two it returned
        // on its first line and every pavement in the city stood empty
        solve: street.solve, profile: SP,
      } : null,
      // the day/night-tinted water material — expansion.js's island ocean can
      // share it so the whole sea shifts tone together
      seaMat,
      // the waterfront lines + the south seawall's beach gap (city/beach.js
      // builds sand/boardwalk/pier inside this span; the wall above skips it)
      shore: { EW, EE, ES, EN, beach: { x0: BX0, x1: BX1 }, gates: SHORE_GATES },
      // Universal ground-height oracle (mode.js routes CBZ.floorAt here in
      // city mode): the street surface on the grid (see streetY above), the
      // registered reachable landmasses everywhere else, whichever is higher.
      groundHeightAt,
      // top of the DRAWN ground — what a ground decal seats on
      groundDecalY: groundDecalYAt,
      // rendered support for wheel/suspension probes (vehicles.js)
      vehicleSurfaceY: vehicleSurfaceYAt,
      lotAt, randomSidewalkPoint, randomRoadPoint, nearestIntersection, clampToCity,
      // district personality field (peds/crowd density, casting, cop beats)
      districts: DISTRICTS, districtAt, weightedSidewalkPoint, copBeatPoint,
      // which tall towers are OFFICES (workplaces) vs homes — buildings.js reads it
      officeLot,
      // a clear spawn: the central intersection sidewalk corner
      // (the south-east corner of the avenue and Main Street: on the footway,
      // inside the kerb's return)
      spawn: { x: cx + xWidths[nearLine(xLines, cx)] / 2 + 1.7, z: cz + zWidths[nearLine(zLines, cz)] / 2 + 1.7 },
      transients: [],
      reset() {
        // remove any per-run transient meshes (crashed cars, drops, fx) so a
        // replay starts clean; permanent geometry (roads/buildings) stays.
        for (let i = root.children.length - 1; i >= 0; i--) {
          const ch = root.children[i];
          if (ch.userData && ch.userData.transient) {
            root.remove(ch);
            if (ch.geometry && ch.geometry.dispose) ch.geometry.dispose();
            if (ch.material && ch.material.dispose) ch.material.dispose();
          }
        }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      },
    };

    // ---- RED KERB painter (hydrant fire lanes) ----
    // props.js places hydrants AFTER this, so the pass at the bottom of
    // buildCity decides WHICH hydrants get a fire lane and WHICH lot (so which
    // kerb) each fronts; the kit paints the kerb face + granite top there, all
    // fire lanes merged into one mesh.
    let redCurbsPainted = 0;   // census for CBZ.solidityAudit()
    function paintRedCurb(lot, px, pz) {
      if (!street || !lot) return;
      if (street.paintRedKerb(lot.bi != null ? lot.bi : lot.i, lot.bj != null ? lot.bj : lot.j, px, pz)) redCurbsPainted++;
    }

    // ---- let sibling modules furnish the city (buildings, props, lights) ----
    // the far night lights (core/lodlights.js) start empty with this world;
    // every builder below registers its own real lights into it
    if (CBZ.lodLights) CBZ.lodLights.reset(city);
    yield;
    if (CBZ.bootStep) CBZ.bootStep("city:buildings");
    if (CBZ.cityBuildings && (!CBZ.frontier || CBZ.frontier.level>=2)) try { yield* CBZ.stepped(CBZ.cityBuildings, CBZ, [city]); } catch (e) { console.error("[city buildings]", e); }
    yield;
    if (CBZ.bootStep) CBZ.bootStep("city:expansion");
    if (!CBZ.frontier && CBZ.cityExpansion) try { CBZ.cityExpansion(city); } catch (e) { console.error("[city expansion]", e); }
    // worldmap.js: 3 new islands (speedway/airport/military) + 4 biome
    // landmasses (desert/forest/farmland/snow). Runs AFTER the original island
    // so it can read city.maxX/annex and register its own walkable regions.
    if (CBZ.frontier) CBZ.frontier.prepare(city);
    yield;
    if (CBZ.cityWorldGeo) try { yield* CBZ.stepped(CBZ.cityWorldGeo, CBZ, [city]); } catch (e) { console.error("[city worldgeo]", e); }
    // No procedural horizon/backdrop terrain is built. Elevation must be owned
    // by a reachable registered landmass and its shared ground-height oracle.
    if (!CBZ.frontier && CBZ.cityOutskirts) yield* CBZ.stepped(CBZ.cityOutskirts, CBZ, [city]);
    yield;
    if (CBZ.bootStep) CBZ.bootStep("city:props");
    if (CBZ.cityProps && (!CBZ.frontier || CBZ.frontier.level>=2)) try { yield* CBZ.stepped(CBZ.cityProps, CBZ, [city]); } catch (e) { console.error("[city props]", e); }

    // ---- RED CURBS at hydrants (props.js just placed them): paint the curb
    //      beside every other hydrant — the fire lane explains itself and
    //      blocks stop reading copy-paste identical. Runs AFTER the hooks
    //      because hydrants don't exist until cityProps; draws no rng. ----
    if (paintRedCurb && city.streetProps) {
      // The kerb line is NOT computed here any more — see paintRedCurb's note.
      // This pass only decides WHICH hydrants get a fire lane and WHICH lot
      // (i.e. which kerb) each one fronts; the painter owns the geometry.
      let painted = 0, idx = 0;
      for (const p of city.streetProps) {
        if (p.type !== "hydrant") continue;
        if ((idx++ & 1) || painted >= 8) continue;     // every other one, max 8
        let lot = null, bd = 1e9;
        for (const l of lots) {
          const d = Math.abs(p.x - l.cx) + Math.abs(p.z - l.cz);
          if (d < bd) { bd = d; lot = l; }
        }
        if (!lot) break;
        paintRedCurb(lot, p.x, p.z);
        painted++;
      }
    }
    // the late paint: the bus zones' red kerbs (city/props.js stood the
    // stops and published their zones), the parking bays outside them, and
    // the hydrants' fire lanes
    if (street) street.finishRed({ busZones: city.busZones || [] });
    city._redCurbs = redCurbsPainted;

    // ---- SEAT THE STREET FURNITURE ON THE STREET ----
    // The props pass authored its furniture on the OLD datums: y = 0 (the
    // flat floor) or ~0.08-0.09 (the old 8 cm sidewalk slab / 10 cm lot pad).
    // On the real cross-section those sink into the 18 cm footway or under
    // the 12.5 cm lot pad. Re-seat exactly those: direct children of the city
    // root, by where their foot is. A lot object at y = 0 is never touched
    // (buildings own their own foundation), and nothing on the road moves.
    // Their y-banded colliders move with them.
    if (street) {
      const byRef = new Map();
      for (const c of (CBZ.colliders || [])) if (c && c.ref && c.y1 != null) { let a = byRef.get(c.ref); if (!a) byRef.set(c.ref, a = []); a.push(c); }
      let seated = 0;
      for (const o of root.children) {
        if (!o || o.isInstancedMesh) continue;
        if (o.userData && (o.userData.terrain || o.userData.roadPaint || o.userData.dynamic)) continue;
        const px = o.position.x, pz = o.position.z, oy = o.position.y;
        const onOldSlab = oy >= 0.07 && oy <= 0.105;
        const region = street.regionAt(px, pz);
        let dy = 0;
        if (region === 1) {
          const y = street.heightAt(px, pz);
          if (Math.abs(oy) < 0.005) dy = y - oy;
          else if (onOldSlab) dy = y - 0.08;
        } else if (region === 2 && onOldSlab) dy = SP.yLot - 0.10;
        if (!(Math.abs(dy) > 0.004)) continue;
        o.position.y = oy + dy;
        if (!o.matrixAutoUpdate) o.updateMatrix();
        const cs = byRef.get(o);
        if (cs) for (const c of cs) { if (c.y0 != null) c.y0 += dy; c.y1 += dy; }
        seated++;
      }
      city.roadLook.seatedProps = seated;
    }

    // ---- NO-DECOY FIX: the harbor's moored hulls used to be dead THREE.Mesh
    //      boxes — no collider, no cityCars entry, no [E] prompt: a boat you
    //      could see but never reach, the classic "decoy" prop. The 3 EAST
    //      HARBOR hulls (the ones you actually pass close to, crossing the
    //      bridge) are now REAL vehicles.js cars: recorded here as spawn
    //      spots, then handed to cityMakeCar with economy.js's "Speedboat"
    //      model once vehicles.js exists — same pipeline expansion.js uses for
    //      the island's parked cars (spawnCityTraffic clears cityCars on every
    //      run, so re-fire this hook right after it, or the harbor goes empty
    //      after the first respawn). They get playercars.js's real makeBoat()
    //      visual (via cityInferCarStyle reading detailStyle:"boat") and are
    //      enterable through the exact same cityEnterVehicle every car uses.
    //      The other coast hulls (west/south/north) stay pure decor — the
    //      task only asks for 2-3 real ones, and this keeps the draw-call/
    //      cityCars-array cost of the change minimal. ----
    const _harborBoatSpots = [];
    let _harborHookWrapped = false;
    function wrapHarborBoatSpawn() {
      if (_harborHookWrapped || !CBZ.spawnCityTraffic) return;
      _harborHookWrapped = true;
      const orig = CBZ.spawnCityTraffic;
      CBZ.spawnCityTraffic = function (n) {
        const r = orig(n);
        spawnHarborBoats();
        return r;
      };
    }
    function spawnHarborBoats() {
      // cityMakeCar reaches into CBZ.city.arena — which mode.js only assigns
      // AFTER this whole buildCity() call returns, so this must NEVER run
      // synchronously from inside buildCity() itself (only from the
      // spawnCityTraffic hook below, which always fires later, post-build).
      if (!CBZ.cityMakeCar || !CBZ.cityEcon || !CBZ.cityEcon.carByName || !CBZ.city || !CBZ.city.arena) return;
      const model = CBZ.cityEcon.carByName("Speedboat");
      if (!model) return;
      for (const s of _harborBoatSpots) {
        const c = CBZ.cityMakeCar(s.x, s.z, s.yaw, false, model, 0);
        if (!c) continue;
        c.ai = false; c.v = 0; c.baseV = 0; c.road = null;   // moored — sits still until jacked
      }
    }
    // ---- EAST HARBOR: only real, boardable vehicles live here. The old sand
    //      patch, cube rip-rap, bollards and box-built decoy boats are gone. ----
    const EEx = maxX + 26;
    _harborBoatSpots.push({ x: EEx + 34, z: cz - 26, yaw: 0.35 });
    _harborBoatSpots.push({ x: EEx + 46, z: cz + 24, yaw: -0.5 });
    _harborBoatSpots.push({ x: EEx + 38, z: cz + 44, yaw: 0.15 });
    // Install the respawn hook (buildCity() runs once at city-mode entry, well
    // after every script — incl. vehicles.js, which loads AFTER world.js in
    // index.html — has loaded, so CBZ.spawnCityTraffic is live by now despite
    // the script tag order). Do NOT spawn here directly: mode.js's build()
    // only sets CBZ.city.arena AFTER this buildCity() call returns, and
    // cityMakeCar needs it — the first real spawn happens when mode.js calls
    // CBZ.spawnCityTraffic() right after, same as expansion.js's annex cars.
    if (!CBZ.frontier) wrapHarborBoatSpawn();

    // ---- THE WATERFRONT WITH A PURPOSE (city/beach.js): sand beach +
    //      boardwalk + pier in the south seawall gap and a painted parking
    //      apron. Runs last, after the seawall and landmass builders. ----
    yield;
    if (CBZ.bootStep) CBZ.bootStep("city:beach");
    if (!CBZ.frontier && CBZ.cityBuildBeach) try { CBZ.cityBuildBeach(city); } catch (e) { console.error("[city beach]", e); }
    yield;
    if (CBZ.bootStep) CBZ.bootStep("city:finish");

    // =====================================================================
    //  THE SEA, REBUILT AGAIN (CBZ.CONFIG.SEA_OVERHAUL + WATER_V2, both on
    //  by default). Runs LAST so every landmass/region/lake exists and the
    //  shore field can be baked from the real coastline. ONE draw call.
    //
    //  WHAT CHANGED vs. the previous pass, and why:
    //
    //  1. THE WAVES ACTUALLY MOVE NOW. The old uniform block was built with
    //     THREE.UniformsUtils.merge(), whose r128 implementation rebuilds
    //     every uniform object and clones every texture — so the `uSeaTime`
    //     object this file kept writing to each frame was NOT the one the
    //     shader read. uSeaTime sat at 0.0 for the entire session: every
    //     swell, every ripple flow, every foam band was frozen mid-stride.
    //     The block below is assembled by hand (only the fog chunk is
    //     cloned, and nothing holds a reference into that) so the clock,
    //     the sun vector and the weather chop reach the GPU.
    //
    //  2. TESSELLATION WHERE THE PLAYER IS. The old mesh was a uniform 16km
    //     grid at 144 segments — 111 metres per quad, while the SHORTEST
    //     swell is 105 metres long. Every wave sat exactly at the Nyquist
    //     limit and aliased into noise; up close the sea was geometrically
    //     a flat sheet. world/water_spec.js now builds a camera-centred
    //     RADIAL disc with geometrically growing rings (~0.15m at your feet,
    //     ~9m a hundred metres out, ~100m at a kilometre) for FEWER total
    //     vertices than before. The disc is re-centred in the vertex program
    //     from `cameraPosition.xz`, so the mesh transform never moves: the
    //     batch/farcull contract and matrixAutoUpdate=false both behave exactly
    //     as they did — and it stays correct inside the
    //     planar-mirror pass, because mirroring a camera through a horizontal
    //     plane leaves its XZ untouched.
    //
    //  3. A REAL SHORELINE. The baked field texture gained a smooth land
    //     RAMP instead of a binary stencil (bilinear filtering now puts the
    //     discard boundary on a sub-texel iso-line rather than a texel
    //     staircase — that staircase WAS the hard shoreline seam), a
    //     depth-graded colour ramp from turquoise shallows to deep blue, an
    //     advancing surf band that travels up the beach instead of a static
    //     painted ring that only pulsed, whitecaps that break on real crests,
    //     and an inland-water channel so a registered lake renders calmer,
    //     greener and far less specular than the open ocean.
    //
    //  4. DOUBLE SIDED. You can now be UNDER it and see a surface overhead.
    //
    //  Determinism: no rng anywhere — the field bake reads the shoreline
    //  oracle, the geometry is closed-form trigonometry, and the wave clock
    //  is runtime-only FX (explicitly allowed). userData.terrain spares the
    //  mesh from the batch pass and farcull.
    // =====================================================================
    if (CFGW.SEA_OVERHAUL !== false) (function buildSea() {
      // LOAD-ORDER INSURANCE: world/water_spec.js owns the swell table, the
      // shared GLSL and the surface geometry, and its <script> tag MUST come
      // before this file's. If it somehow did not, fall back to a plain flat
      // ocean plane rather than throwing — a world with dull water is
      // recoverable, a world that fails to build is not.
      if (!CBZ.waterCommonUniforms || !CBZ.waterBuildSeaGeometry) {
        console.error("[sea] world/water_spec.js did not load before city/world.js, falling back to the flat ocean plane");
        // drop the expansion island's own ocean plane first — it shares seaMat
        // and would z-fight this one (same sweep the real path does below)
        const stale = [];
        root.traverse(function (o) { if (o.isMesh && o.material === seaMat) stale.push(o); });
        for (const o of stale) if (o.parent) o.parent.remove(o);
        const fb = new THREE.Mesh(new THREE.PlaneGeometry(SEA_WORLD_SPAN, SEA_WORLD_SPAN), seaMat);
        fb.rotation.x = -Math.PI / 2;
        fb.position.set(SEA_WORLD_CX, SEA_Y, SEA_WORLD_CZ);
        fb.name = "world-sea";
        fb.receiveShadow = false; fb.castShadow = false;
        fb.frustumCulled = false;
        fb.userData.terrain = true;
        fb.userData.waterSurface = true;
        fb.userData.surfaceOwner = "world-water";
        fb.userData.unifiedSurface = true;
        root.add(fb);
        CBZ.citySea = fb;
        return;
      }
      // Registered inland lakes must be known before the first frame (they
      // calm the waves over a pond).
      if (CBZ.waterSyncInlandBodies) CBZ.waterSyncInlandBodies(city);

      const shoreAt = city.mapTerrain && typeof city.mapTerrain.shoreAt === "function"
        ? city.mapTerrain.shoreAt : null;

      // ---- the baked shore field (world/water_spec.js reads it, GPU and CPU)
      // R: land ramp centred 1.5 m inland, wider than two of its squares: the
      //    sea and the country cut on R = 0.5, and the line between two
      //    squares lies where the coast does and not halfway.
      // G: 1 - depth/2.4 m and B: depth/30 m, the water column from
      //    city/waterfield.js's bathymetry law (min(1.1 d, 1.1 + 0.075 d) at
      //    d metres offshore). Waves shoal on it, the body colour reads it.
      // A: how enclosed (0 .. 1/4) and how open to the surf (1/4 .. 1): breaking surf needs open water in front of it.
      // 640² over the map bounds.
      let seaLandMaskTex = null, seaPick = null, seaWet = null;
      const seaLandBounds = new THREE.Vector4(0, 0, 1, 1);
      if (shoreAt && city.mapTerrain && city.mapTerrain.bounds) {
        /* THE PICTURE OF THE DEPTHS ENDS IN DEEP WATER. Past its edge the sea is taken for thirty metres deep; Frontier's map
           ends 300 m off its coast, where this law says 23, so from a plane a straight line ran through the sea with teal on
           one side and blue on the other. Each side goes out until the coast is 400 m behind it. */
        const mb = Object.assign({}, city.mapTerrain.bounds);
        for (const side of ["minX", "maxX", "minZ", "maxZ"]) for (let k = 0; k < 10; k++) {
          const alongX = side.charAt(3) === "Z", a = alongX ? mb.minX : mb.minZ, b = alongX ? mb.maxX : mb.maxZ; let near = -1e9;
          for (let i = 0; i <= 90; i++) { const t = a + (b - a) * i / 90, s = +(alongX ? shoreAt(t, mb[side]) : shoreAt(mb[side], t)); if (s > near) near = s; }
          if (!(near > -400)) break;
          mb[side] += side.slice(0, 3) === "min" ? -160 : 160;
        }
        seaLandBounds.set(mb.minX, mb.minZ, mb.maxX, mb.maxZ);
        const MS = CBZ.deviceClass === "phone" ? 384 : 640;
        const mask = new Uint8Array(MS * MS * 4);
        const sgn = new Float32Array(MS * MS);
        const RAMP = CBZ.citySeaRamp = 2.2 * Math.max((mb.maxX - mb.minX) / MS, (mb.maxZ - mb.minZ) / MS);
        for (let mz = 0; mz < MS; mz++) {
          const wz = mb.minZ + (mb.maxZ - mb.minZ) * (mz + 0.5) / MS;
          for (let mx = 0; mx < MS; mx++) {
            const wx = mb.minX + (mb.maxX - mb.minX) * (mx + 0.5) / MS;
            const signed = +shoreAt(wx, wz);
            sgn[mz * MS + mx] = signed;
            const land = Math.max(0, Math.min(1, 0.5 + (signed - 1.5) / RAMP));
            const d = signed < 0 ? -signed : 0;
            const depth = d > 0 ? Math.min(1.1 * d, 1.1 + 0.075 * d, 62) : 0;
            const q = (mz * MS + mx) * 4;
            mask[q] = Math.round(land * 255);
            mask[q + 1] = Math.round(Math.max(0, Math.min(1, 1 - depth / 2.4)) * 255);
            mask[q + 2] = Math.round(Math.max(0, Math.min(1, depth / 30)) * 255);
            mask[q + 3] = 255;
          }
        }
        /* SURF NEEDS OPEN WATER. A quay in a 60 m channel has no breaking
           surf; a coast or a lake shore with hundreds of metres of water in
           front of it does. Exposure = the deepest this field gets within
           200 m straight out from the shore. Read off the samples just taken. */
        (function surfExposure() {
          const tx = (mb.maxX - mb.minX) / MS, tz = (mb.maxZ - mb.minZ) / MS;
          const at = function (ix, iz) {
            ix = ix < 0 ? 0 : ix >= MS ? MS - 1 : ix; iz = iz < 0 ? 0 : iz >= MS ? MS - 1 : iz;
            return sgn[iz * MS + ix];
          };
          const expo = new Float32Array(MS * MS).fill(1), enc = CBZ.waterEnclosed ? CBZ.waterEnclosed(sgn, MS, tx, tz) : null;
          for (let mz = 0; mz < MS; mz++) for (let mx = 0; mx < MS; mx++) {
            const s0 = sgn[mz * MS + mx];
            if (!(s0 < 0 && s0 > -40)) continue;
            let gx = (at(mx + 1, mz) - at(mx - 1, mz)) / tx, gz = (at(mx, mz + 1) - at(mx, mz - 1)) / tz;
            const L = Math.hypot(gx, gz);
            if (!(L > 1e-6)) continue;
            gx /= L; gz /= L;
            let reach = -s0;
            for (let d = 20; d <= 200; d += 20) {
              const v = at(Math.round(mx - gx * d / tx), Math.round(mz - gz * d / tz));
              if (v >= 0) break;
              if (-v > reach) reach = -v;
            }
            const t = Math.max(0, Math.min(1, (reach - 35) / 85));
            expo[mz * MS + mx] = t * t * (3 - 2 * t);
          }
          for (let mz = 0; mz < MS; mz++) for (let mx = 0; mx < MS; mx++) {
            const i = mz * MS + mx;
            let e = expo[i];
            // a land texel takes its water neighbours' exposure (bilinear bleed)
            if (sgn[i] >= 0) {
              let m = -1;
              for (let k = 0; k < 4; k++) {
                const jx = mx + (k === 0 ? 1 : k === 1 ? -1 : 0), jz = mz + (k === 2 ? 1 : k === 3 ? -1 : 0);
                if (jx < 0 || jz < 0 || jx >= MS || jz >= MS) continue;
                const j = jz * MS + jx;
                if (sgn[j] < 0 && expo[j] > m) m = expo[j];
              }
              if (m >= 0) e = m;
            }
            mask[i * 4 + 3] = Math.round((CBZ.waterShoreA ? CBZ.waterShoreA(e, enc ? enc[i] : 0) : e) * 255);
          }
        })();
        seaLandMaskTex = new THREE.DataTexture(mask, MS, MS, THREE.RGBAFormat);
        seaLandMaskTex.wrapS = seaLandMaskTex.wrapT = THREE.ClampToEdgeWrapping;
        seaLandMaskTex.magFilter = seaLandMaskTex.minFilter = THREE.LinearFilter;
        seaLandMaskTex.generateMipmaps = false;
        seaLandMaskTex.needsUpdate = true;
        if (CBZ.deviceClass === "phone" && CBZ.freeDataAfterUpload) CBZ.freeDataAfterUpload(seaLandMaskTex);
        CBZ.citySeaFieldTexture = seaLandMaskTex;
        CBZ.citySeaFieldBounds = seaLandBounds;
        // where water meets land, for what of the sea is drawn (world/water_spec.js waterSeaPick): squares of two texels,
        // wet if any texel in reach of the shader's own blend is
        const _gl2Sea = CBZ.deviceClass === "phone" || (!(CBZ.renderer && CBZ.renderer.isWebGPURenderer) && (CBZ.renderer && CBZ.renderer.capabilities ? !!CBZ.renderer.capabilities.isWebGL2 : typeof WebGL2RenderingContext !== "undefined"));
        if (_gl2Sea && CBZ.waterSeaPick) {
          const N = MS >> 1, cw = (mb.maxX - mb.minX) / N, cd = (mb.maxZ - mb.minZ) / N, W = new Uint8Array(N * N), L = [];
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let w = 0; for (let b = Math.max(0, j * 2 - 1); !w && b <= Math.min(MS - 1, j * 2 + 2); b++) for (let a = Math.max(0, i * 2 - 1); a <= Math.min(MS - 1, i * 2 + 2); a++) if (sgn[b * MS + a] < 15) { w = 1; break; } W[j * N + i] = w; }
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            let edge = !i || !j || i === N - 1 || j === N - 1;
            if (!edge && W[j * N + i]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (!W[(j + b) * N + i + a]) edge = true;
            if (edge) L.push(mb.minX + (i + 0.5) * cw, mb.minZ + (j + 0.5) * cd);
          }
          seaWet = (x, z) => { const i = Math.floor((x - mb.minX) / cw), j = Math.floor((z - mb.minZ) / cd); return !(i >= 0 && j >= 0 && i < N && j < N) || W[j * N + i] === 1; };
          seaPick = CBZ.waterSeaPick(Float32Array.from(L), Math.hypot(cw, cd) / 2, seaWet);
        }
      }

      // ---- uniforms: BY REFERENCE, never through UniformsUtils.merge ------
      const U = CBZ.waterCommonUniforms();
      U.uSeaLandMask.value = seaLandMaskTex;
      U.uSeaLandBounds.value.copy(seaLandBounds);
      U.uSeaHasLandMask.value = seaLandMaskTex ? 1 : 0;
      U.uSeaY.value = SEA_Y;
      seaUniforms = U;
      CBZ.citySeaUniforms = U;

      /* THE ONE SEA MATERIAL (world/water_spec.js, CBZ.waterSeaMaterial). The
         shading that used to be written out here — and again, diverged, in
         world/waterfx.js's planar-mirror graft and in the disaster sea — now
         lives once in water_spec.js; this file only hands it the baked shore
         field. "city" mode: camera-centred disc, coast/lake/depth swell. */
      seaMat2 = CBZ.waterSeaMaterial({
        kind: "city", uniforms: U, name: "CBZ Ocean Water",
      });
      // THE SEA WEARS THE LAND'S AIR. From a plane the coast across the bay
      // is blue-grey with distance (world/terrain_overhaul.js aerialHaze);
      // the water it stands in must be the same blue-grey at the same
      // distance, or the land reads as lifted off its own sea.
      if (CBZ.aerialHaze) CBZ.aerialHaze(seaMat2);

      const sea = new THREE.Mesh(CBZ.waterBuildSeaGeometry(), seaMat2);
      sea.name = "world-sea";
      /* THE SEA IS THE FIRST TRANSPARENT THING, ALWAYS. Once it blends, three
         sorts it into the transparent list by the distance to its ORIGIN — and
         because this disc is re-centred on the camera in the vertex shader,
         that distance is meaningless: near the city centre the sea would sort
         LAST and wash over every spray sprite and foam layer already drawn.
         renderOrder -1 pins it ahead of all of them, which is also exactly
         where it sat when it was opaque. */
      sea.renderOrder = -1;
      sea.receiveShadow = false; sea.castShadow = false;
      sea.frustumCulled = false;                   // the horizon is everywhere
      sea.position.set(0, SEA_Y, 0);               // mean level; XZ comes from the shader
      sea.updateMatrix();
      sea.matrixAutoUpdate = false;                // static transform, always
      sea.userData.terrain = true;                 // batch + farcull exempt
      sea.userData.waterSurface = true;
      sea.userData.surfaceOwner = "world-water";
      sea.userData.unifiedSurface = true;
      if (seaPick) sea.userData.packSelf = seaPick;
      if (shoreAt && CBZ.shoreFollow) shoreLay(city, shoreAt);
      /* THE BED OF THE SEA, WHERE ONE CAN SEE IT. With the offshore range gone the backdrop tiles (world/terrain_overhaul.js)
         are nothing but the bed, 1.8 m under the water and deeper. Over land their own shader throws them away; through the
         water one sees sixty metres from the eye and no farther (world/water_spec.js CLARITY_FAR: past it the sheet is opaque).
         They were sent to the horizon all the same, 84,500 triangles in every picture of a street. From above, a ray that goes
         in within those sixty metres meets the bed within three hundred more; an eye in the water, or in reach of a wave, has
         all of it (in the water: an eye in a street is two metres above the sea too). */
      if (seaWet && !(CBZ.CONFIG && CBZ.CONFIG.TERRAIN_DARK_RANGE === true)) root.traverse(function (o) {
        if (!o.isMesh || !o.userData || !o.userData.terrainBackdropTile || o.userData.packReach) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        Object.defineProperty(o.userData, "packReach", { enumerable: true, get: function () { const c = CBZ.camera; return c && (c.position.y > SEA_Y + 1.6 || !seaWet(c.position.x, c.position.z)) ? 360 : 1e9; } });
      });
      if (CBZ.landPick) try { root.traverse(function (o) { if (o.isGroup && /^continent-(underlay|coast)$/.test(o.name) && !o.userData.packOne) { o.userData.packOne = true; CBZ.landPick(o); } }); } catch (e) { console.error("[land pick]", e); }
      root.add(sea);
      CBZ.citySea = sea;
      CBZ.citySeaMaterial = seaMat2;

      // A live quality-tier change re-tessellates the disc (cheap: ~10k verts,
      // no texture work, no material rebuild). Tier 0 drops to 56 rings.
      let seaTier = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
      if (CBZ.onQualityChange) CBZ.onQualityChange(function (tier) {
        if (tier == null || tier === seaTier) return;
        const a = CBZ.waterTierParams(seaTier), b = CBZ.waterTierParams(tier);
        seaTier = tier;
        if (a.rings === b.rings && a.sectors === b.sectors) return;
        try {
          const old = sea.geometry;
          sea.geometry = CBZ.waterBuildSeaGeometry(tier);
          if (old && old.dispose) old.dispose();
        } catch (e) { console.error("[sea retessellate]", e); }
      });

      // the island annex's own flat ocean plane (expansion.js, y=-0.44) sat
      // ABOVE parts of the wave band — with the real sea in place it could
      // only ever show through as a dead calm disk. REMOVE it (not just
      // visible=false): the static batch pass runs after buildCity and
      // would otherwise fold the plane into a merged bucket where the
      // original's visibility no longer matters. Same material instance =
      // safe identity test; nothing else shares seaMat.
      const oldSeas = [];
      root.traverse(function (o) {
        if (o !== sea && o.isMesh && o.material === seaMat) oldSeas.push(o);
      });
      for (const o of oldSeas) if (o.parent) o.parent.remove(o);
    })();

    root.visible = false;     // hidden until city mode activates
    return (whole = city);
  }, function () { return city; });
})();
