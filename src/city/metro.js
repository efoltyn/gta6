/* ============================================================
   city/metro.js — REAL CITIES AT REAL SCALE: where they go, what they
   register, and how they stream.

   OWNER (2026-09-29): "making the Gang Life cities realistically large.
   Some absolutely massive cities could be made. Realistically sized cities,
   not just one mass of tall buildings. You know what I mean?"

   BEFORE (measured in the live world, seed 90210): the Gang City downtown is
   a 330 m square of 36 lots; every other settlement is a 3x4..4x4 towngen
   grid of ~240 m with a clump of towers; 328 buildings in the whole world,
   232 of them one storey. Nothing anywhere had the structure of a city.

   THIS FILE places cities planned by city/metroplan.js (the pure planner:
   land value -> zoning -> arterials -> blocks -> parcels) and wires them into
   the world the same way every landmass is wired (city/worldmap.js
   addLandmass contract):

     KINGSPORT — the metro, and the country's port. ~4.4 x 3.2 km on the
       south coast: a CBD of 20-70 storey towers on a 100 m grid, a midtown,
       walk-up and rowhouse districts, a central park, a university, a
       stadium on the freeway, three regional malls, suburbs of curving
       streets and cul-de-sacs, an industrial belt on the rail line and the
       river, exurbs and farms at the edge. The Kings River runs through it
       from Kings Pond out to Kings Harbour; the Coast Freeway and the Gulf
       Freeway cross it on grade-separated overpasses with diamond
       interchanges.
     THE CITY RINGS — Goldspire, Cape Harbor and Neon Reef keep their
       walk-in towngen downtowns (the enterable shops, jobs and homes) and
       GROW: midrise, rowhouses and suburbs laid round them by the same
       planner, clipped to the land they actually have.
     GANG CITY WEST — the downtown gets a borough across the harbour, so the
       main city stops being an island blob with countryside on its doorstep.

   WHAT IT REGISTERS AT LOAD (landmass order 43 — after govcomplex (42) has
   claimed its compounds, before highwaynet (91) and the continent (97)):
     • regions (biome = the city id, owner = the city id, terrainGrade:true)
       cut into rects that never cover a freeway, a road deck or somebody
       else's compound — so the continent flattens the ground under the city
       and nobody's road is clamped by it;
     • arterials as road records (district/owner = city id, litByTown: the
       metro draws its own lamps) split at every overpass, the span over the
       freeway `elevated` — traffic drives the city's through streets;
     • the river as ONE path water body + two lakes, and a bridge region
       over every crossing (water carved under, deck reads as land);
     • the physics floor (metro_ground.js solve), overpass platforms and the
       wall/parapet colliders.

   WHAT STREAMS (the load-time rule — the metro is 3-5 km from the spawn, so
   none of its geometry may cost the load): every city is cut into 800 m
   tiles, and every tile has TWO builds of the same buildings:
     NEAR — every detail + colliders (metro_fabric.js) and the streets and
       ground (metro_ground.js); built when the camera comes within range,
       dropped when it is far;
     FAR  — the HLOD: the same buildings at their true footprint, height,
       setbacks, roofs and facades, merged into one draw call per tile.
       Built once, after the near work, and KEPT (it is video memory only).
   Owner, 2026-09-29: "if there's no difference when you do the fake
   skyline, then why are we doing a fake skyline? I want real skyline. I
   want the actual shit in the distance." So there is no stand-in: past the
   near radius the tile you see IS the tile's buildings, and the city
   stays on screen to the distance where its haze completes (it rides the
   ground's fog scale, see metro_fabric.js), with the camera's far plane
   pushed out to reach it (CBZ.metroViewFar, read by city/mode.js). All
   building work runs as sliced jobs under a per-frame millisecond budget,
   so no single frame pays for a whole tile. Trees are instanced at load (a
   few thousand matrices) and dealt into cells by core/farcull.js.

   THE NEAR/FAR SWAP IS A CROSSFADE (core/sight.js sightFade): across 30 m
   round the swap distance each pixel is the near tile's or the far tile's
   by a 4x4 ordered dither, and a near tile that has just been built
   dissolves in over half a second (its tile's `ready`); never a hard cut.

   THE BUILT WORLD'S FAR FORM (BUILT, below). Every building that is not a
   metro plan building (the Gang City downtown and its estates, the
   streamed apartment lots, every town and mini-city, the compounds, the
   island buildings) gets the SAME kind of far form: a fabric copy of its
   own shell (its footprint, height, parapet and headhouse, its wall
   colour, its window rhythm), merged per 800 m tile, one draw a tile. It
   is drawn wherever the shell is not: past the swap, and up close while
   the shell is still loading (then the shell's arrival dissolves the copy
   away), so a building is never a box and never missing. The copies come
   from data, never from running a builder: the shells that exist, the lot
   records of shells not built yet, the town plans (CBZ.planTown) of towns
   a streamed boot skipped, and the measured records the slice manifest
   replays for any other skipped builder. Every one of them belongs to the
   world being built: a town's plan is its builder's (builtPlans), so a
   world that does not run that builder has no copy of that town.

   STREAMING AHEAD: near tiles are wanted round where the camera will be
   (core/sight.js sightAhead: speed x 6 s along the heading, aircraft
   included), and a tile's far form is queued before its near work, so
   the copy is there first.

   DETERMINISM: plans are pure functions of (world seed, city id, the live
   region layout). Nothing here draws from an rng stream.

   Exposes: CBZ.metroCities (the map, crowd and tools read it),
   CBZ.metroAudit() (sizes, heights, tiles, streaming state).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  // THREE is only touched when a world is actually built: the placement,
  // constraint, region and road-record logic below is pure and runs in node
  // (tools/metro-plan-check.mjs) against a snapshot of the live layout.
  const THREE = window.THREE;

  const TILE = 800;
  const _MOB_METRO = !!CBZ.isMobileDevice;
  const _PHONE_METRO = CBZ.deviceClass === "phone";
  // streaming radii (metres from the camera to a tile's rect)
  const BUILD_R = _PHONE_METRO ? 320 : (_MOB_METRO ? 1500 : 2200), DROP_R = _PHONE_METRO ? 460 : (_MOB_METRO ? 2600 : 3400);          // on the ground
  const BUILD_R_AIR = _PHONE_METRO ? 650 : 2800, DROP_R_AIR = _PHONE_METRO ? 850 : 4200;  // above ~120 m
  // the city's haze completes where the ground's does: fog.far / its scale
  // (metro_fabric.js FOG_SCALE == metro_ground.js's 0.10). Capped so the far
  // plane never runs past what depth precision can order.
  const HAZE_SCALE = 0.10, VIEW_MAX = 14000;
  // per-frame budget for all metro building work (sliced jobs)
  const BUDGET_MS = _MOB_METRO ? 2.0 : 2.5;
  // THE FACADE CELLS (metro_fabric.js FACADE CELLS): the real facade kit on
  // the buildings near the camera, one mesh per 100 m cell. Built inside
  // KIT_R (distance from the camera to the cell's rect, height included),
  // dropped past KIT_DROP; the level of detail is the fabric's KIT_LOD_R,
  // with KIT_HYST of hysteresis so a cell on a level edge does not flip.
  // Only cells up to level 1 (~110 m) cast shadows: the sun's shadow
  // frustum is ~70 m round the player anyway. ?cfg_METRO_FACADES=0 = off.
  const KIT_R = _PHONE_METRO ? 140 : (_MOB_METRO ? 250 : 380), KIT_DROP = _PHONE_METRO ? 175 : (_MOB_METRO ? 300 : 460), KIT_HYST = 15, KIT_SHADOW_LOD = 1;

  CBZ.metroCities = [];
  // EVERYTHING THE STREAMER DRIVES: the planned cities, then the countryside
  // (city/countryside.js: farms, roadside houses, diners), which streams
  // through the same fabric tiles but is no city (the map, crowd and HUD
  // read CBZ.metroCities and never see it). Rebuilt with the world.
  const STREAMED = [];
  CBZ.metroCountryside = null;

  // ------------------------------------------------------------------
  //  THE SITES. Where each city stands is the WORLD PLAN's
  //  (src/world/worldplan.js `metros`); a city's own river, lakes, rail and
  //  port are authored here against that position. The planner avoids
  //  whatever is actually there at build time (a compound, a road, the sea),
  //  so nothing is ever built on one.
  // ------------------------------------------------------------------
  /* THE TOWNS WITH SUBURBS ALL ROUND THEM, and the line between the two. The
     ring plans round the town's registered rect grown by CORE_PAD, and leaves
     CORE_GAP clear outside that (metroplan.js collarCore): no street, building
     or yard of it is nearer. A record both read, because either may be built
     first: a boot inside the town (a save there) raises the town and then the
     ring, any other boot lays the ring and the town streams in. The town's edge
     (city/towngen.js fringeFree) used to ask only which roads and places stood
     ALREADY, so a boot in Cape Harbor put five houses where the ring then laid
     its street. metroRingLand: the land the town's edge may use (up to that
     line) and the ring's id, or null for a town with no ring. */
  const RINGS = [
    { id: "goldspire", name: "Goldspire", grow: 820, rx: 780, rz: 820, tier: "city" },
    { id: "capeharbor", name: "Cape Harbor", grow: 640, rx: 620, rz: 600, tier: "town" },
    { id: "neonreef", name: "Neon Reef", grow: 700, rx: 650, rz: 620, tier: "town" },
  ];
  const CORE_PAD = 2, CORE_GAP = 6;
  CBZ.metroRingLand = function (id, rect) {
    if (!rect || !RINGS.some(function (r) { return r.id === id; })) return null;
    return Object.assign(padR(rect, CORE_PAD + CORE_GAP), { ring: id + "-ring" });
  };

  function siteTable(city) {
    const out = [];
    // THE METRO. The Coast Freeway (x -2380) runs through its east side
    // mid-superblock (the arterial grid is phased so no arterial hugs it),
    // the Gulf Freeway (z 2650) crosses that east side toward Cape Harbor,
    // Southgate Road (x -280) is its east edge, the Bureau's compound
    // (x -5120..-4812) its north-west corner.
    //
    // KINGSPORT IS DETROIT (owner, 2026-09-29: "a real one that has
    // diversity and real facades and buildings, almost like a New York or
    // Detroit. I like Detroit."). style "detroit" in metroplan.js. The
    // downtown moved onto the river's WEST bank (cx -2780 -> -3705): the
    // Loop's west leg (x -2380) and the rail (z 3720) hem the east bank in,
    // and radial avenues need open country to fan into, which the west bank
    // has (1.5 km to the west edge, 2 km to the north). The first arterial
    // west of the water (x -3505) is the riverfront avenue and the downtown
    // superblock hugs it; the river is pinned straight along the downtown
    // (off +60 from x -3450: the water's west edge at x -3452 from z ~1500
    // to ~3900) and splits round Kings Island north of the downtown (the
    // west arm keeps the riverfront, the island and the east arm push into
    // the east bank). Five radial avenues fan out west, north-west and
    // north; the east bank across the bridges is the city's other side.
    // rx grew 2150 -> 2500 so the land east of the Loop is still city (the
    // centre moved 925 m west). A freight yard lies north of the main line
    // east of the Loop, and the elevated Downtown Loop rings the downtown.
    // THE PORT (the plan): the Kings River no longer ends in a lake inland.
    // The south coast comes up to the city as Kings Harbour and the river
    // runs out into it past the docks (`port`, at the mouth).
    const PM = (CBZ.worldPlan && CBZ.worldPlan.metros) || {};
    const KP = PM.kingsport || { cx: -3705, cz: 3000, rx: 2500, rz: 1650, bounds: { minX: -5080, maxX: -330, minZ: 950, maxZ: 4660 } };
    out.push({
      id: "kingsport", name: "Kingsport", tier: "metro", biome: "kingsport", style: "detroit",
      cx: KP.cx, cz: KP.cz, rx: KP.rx, rz: KP.rz,
      bounds: { minX: KP.bounds.minX, maxX: KP.bounds.maxX, minZ: KP.bounds.minZ, maxZ: KP.bounds.maxZ },
      // pinned along the downtown waterfront only (the riverfront avenue
      // keeps its bank); everywhere else it meanders and the grid gives way
      river: { axis: "z", at: -3450, from: 1010, to: 5000, amp: 250, wave: 1750, name: "Kings River",
        pins: [{ a: 2700, off: 60, r: 260 }, { a: 3050, off: 60, r: 280 }, { a: 3400, off: 60, r: 240 }],
        island: { a0: 1650, a1: 2250, half: 70, arm: 40, keep: "west", name: "Kings Island" } },
      lakes: [
        { name: "Kings Pond", x: -3450, z: 1010, r: 125 },
      ],
      rail: { axis: "x", at: 3720, tracks: 2, yard: { from: -2150, to: -900, tracks: 6, side: -1 } },
      port: { x: -3450, z: 4450, r: 900 },
      spokes: [100, 128, 155, 180, -150], mover: { west: 1.5, east: 0.5, north: 1.5, south: 1.5 },
    });
    // KARVEL — KINGSPORT AS IT WAS, KEPT. Owner, 2026-09-29, on the uniform
    // Kingsport: "cool for a dystopian thing, like a communist dictatorship
    // ... literally just copy-paste or duplicate it to keep it as a
    // communist place". So this is that Kingsport, planned by the planner
    // as it stood (style "legacy": none of the Detroit code runs) from
    // Kingsport's own seed IN KINGSPORT'S FRAME (metro.js planSite: frame)
    // and moved to where the world plan stands the capital (its `frame`):
    // inland on the Coyle Plain, between the farm county and the Saltlands.
    // `uniform` tells the facade pass to vary nothing: every block the same
    // block. What the new land changed: the Valley Highway runs along its
    // north edge (z -3250, where Kingsport had its west leg), so it has the
    // overpasses and interchanges that tie it to the network; the bounds are clipped to
    // the free land (Kingsport's x -4530..-1030, z 950..4130); the river
    // rises south of that freeway (its head cut at Kingsport's z 1310,
    // meanders kept) and ends in a pond-sized lake short of the Saltlands
    // (the river dies in the basin, which is where the salt comes from); the rail
    // runs 240 m further north so the lake does not sit on it. The centre
    // superblock is a paved square with one abstract monument.
    {
      const KF = (PM.karvel && PM.karvel.frame) || { dx: 7780, dz: -4400 };
      const KX = KF.dx, KZ = KF.dz;
      out.push({
        id: "karvel", name: "Karvel", tier: "metro", biome: "karvel", style: "legacy", uniform: true,
        seedKey: "kingsport", frame: { dx: KX, dz: KZ },
        cx: -2780 + KX, cz: 3050 + KZ, rx: 2150, rz: 1650,
        bounds: (function () { const c = (PM.karvel && PM.karvel.clip) || { minX: -4530, maxX: -1030, minZ: 950, maxZ: 4130 }; return { minX: c.minX + KX, maxX: c.maxX + KX, minZ: c.minZ + KZ, maxZ: c.maxZ + KZ }; })(),
        river: { axis: "z", at: -3450 + KX, from: 1310 + KZ, phaseFrom: 1010 + KZ, to: 3890 + KZ, amp: 250, wave: 1500, name: "Karvel River",
          // (the third pin holds the last reach west of the x -3380 arterial:
          //  unpinned, the meander slid along under that road for 200 m with
          //  no bridge, since a bridge is a crossing, not a river in a road)
          pins: [{ a: 1310 + KZ, off: 0, r: 150 }, { a: 3560 + KZ, off: -70, r: 190 }, { a: 3890 + KZ, off: -45, r: 250 }] },
        lakes: [
          { name: "Karvel Pond", x: -3450 + KX, z: 1340 + KZ, r: 100 },
          { name: "Karvel Lake", x: -3450 + KX, z: 3950 + KZ, r: 250 },
        ],
        rail: { axis: "x", at: 3480 + KZ, tracks: 2 },
        port: { x: -3450 + KX, z: 4450 + KZ, r: 900 },
        square: { monument: true },
      });
    }
    // GANG CITY WEST: the land across the west harbour, between the Brandt
    // bridge and the West Shore Highway. The downtown is its core, so land
    // value falls away from the harbour: walk-ups on the water, rowhouses,
    // then the suburbs toward the Loop.
    if (isFinite(city.minX)) {
      const d = { minX: city.minX, maxX: city.maxX, minZ: city.minZ, maxZ: city.maxZ, name: "downtown" };
      out.push({
        id: "cityborough", name: "Gang City West", tier: "city", biome: "cityborough",
        cx: (d.minX + d.maxX) / 2, cz: (d.minZ + d.maxZ) / 2, rx: 1400, rz: 1000,
        bounds: { minX: d.minX - 1330, maxX: d.minX - 90, minZ: d.minZ - 470, maxZ: d.maxZ + 120 },
        cores: [padR(d, 110)], coreIsDowntown: true, coreKey: "downtown",
      });
      // GANG CITY NORTH (layout wave, 2026-10-08): the land across the NORTH
      // harbour, from the quay to the Mercy hills, between the Continental
      // Loop's west leg and the Mercy causeway (it meets the west borough
      // north of the Brandt bridge, so no field is left between the two). It was open grass right across the water from
      // the spawn: the downtown's gradient stopped at the harbour on this side
      // and nowhere else (tools/layout-audit.mjs: ring 750-1000 m round the
      // downtown 72% empty). Same planner, same core, same biome as the west
      // borough (it IS the borough, on its other side): walk-ups on the water,
      // rowhouses, the suburbs across the Crosstown Freeway, farms at the edge.
      // The county jail and the two highways through it are planned round
      // (obstacle, corridors), never built on.
      out.push({
        id: "citynorth", name: "Gang City North", tier: "city", biome: "cityborough",
        cx: (d.minX + d.maxX) / 2, cz: (d.minZ + d.maxZ) / 2, rx: 1300, rz: 1000,
        bounds: { minX: d.minX - 380, maxX: d.maxX + 275, minZ: d.minZ - 900, maxZ: d.minZ - 90 },
        cores: [padR(d, 110)], coreIsDowntown: true, coreKey: "downtown",
      });
    }
    // THE RINGS round the walk-in towngen downtowns (read live: the layout
    // dial moves them)
    for (const r of RINGS) {
      const reg = (city.regions || []).find(function (g) { return g.biome === r.id && g.name === r.name && g.kind !== "circle" && !g.metro; });
      if (!reg) continue;
      const core = { minX: reg.minX, maxX: reg.maxX, minZ: reg.minZ, maxZ: reg.maxZ, name: r.name };
      out.push({
        id: r.id + "-ring", name: r.name, tier: r.tier, biome: r.id,
        cx: (core.minX + core.maxX) / 2, cz: (core.minZ + core.maxZ) / 2, rx: r.rx, rz: r.rz,
        bounds: { minX: core.minX - r.grow, maxX: core.maxX + r.grow, minZ: core.minZ - r.grow, maxZ: core.maxZ + r.grow },
        cores: [padR(core, CORE_PAD)], coreKey: r.id,
      });
    }
    return out;
  }
  function padR(r, p) { return { minX: r.minX - p, maxX: r.maxX + p, minZ: r.minZ - p, maxZ: r.maxZ + p, name: r.name }; }
  function hit(a, b) { return !(a.maxX <= b.minX || a.minX >= b.maxX || a.maxZ <= b.minZ || a.minZ >= b.maxZ); }

  // ------------------------------------------------------------------
  //  WHAT IS ALREADY THERE: obstacles (places) and corridors (roads)
  // ------------------------------------------------------------------
  const ROADLIKE = /bridge|causeway|link|approach|spur|connector|corridor|ramp|highway|road/i;
  function worldConstraints(city, site, planned) {
    const box = padR(site.bounds, 60);
    const obstacles = [], corridors = [];
    // PROTECTED LAND (city/zoning.js): bases, airfields, bunkers and the
    // fixed Fort Brandt hardware, each planned round at its OWN clear buffer
    // (60-80 m) rather than the 16 m a compound gets. No building, no
    // street, no arterial stub inside it.
    const Z = CBZ.zoningFor ? CBZ.zoningFor(city) : null;
    const guarded = new Set();
    for (const p of (Z && Z.airfields ? Z.airfields() : [])) {
      guarded.add(p.minX + "," + p.maxX + "," + p.minZ + "," + p.maxZ);
      if (!hit(padR(p, p.buffer), box)) continue;
      obstacles.push({ minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ, name: p.name, pad: Math.max(16, p.buffer) });
    }
    // regions: road-like ones are corridors (crossed at grade), the rest
    // are places nobody builds on
    for (const r of city.regions || []) {
      if (!r || r.underlay || r.biome === "wilds" || r.metro) continue;   // metro cities: `planned` below
      if (guarded.has(r.minX + "," + r.maxX + "," + r.minZ + "," + r.maxZ)) continue;   // protected land: above
      const R = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ };
      if (!hit(R, box)) continue;
      if (site.cores && site.cores.some(function (c) { return inside(R, padR(c, 30)); })) continue;   // the core's own region
      const w = R.maxX - R.minX, d = R.maxZ - R.minZ;
      if (ROADLIKE.test(r.name || "") && Math.min(w, d) <= 40 && Math.max(w, d) > 3 * Math.min(w, d)) {
        const vert = d > w;
        corridors.push({ axis: vert ? "z" : "x", at: vert ? (R.minX + R.maxX) / 2 : (R.minZ + R.maxZ) / 2,
          a0: vert ? R.minZ : R.minX, a1: vert ? R.maxZ : R.maxX, half: Math.min(w, d) / 2 + 2, name: r.name, grade: true });
      } else {
        obstacles.push({ minX: R.minX, maxX: R.maxX, minZ: R.minZ, maxZ: R.maxZ, name: r.name || r.biome, pad: 16 });
      }
    }
    // road records laid before us (causeways, connectors, town streets
    // outside a core): crossed at grade, never built on
    for (const r of city.roads || []) {
      if (!r || !isFinite(r.x) || !isFinite(r.len) || r.metro) continue;
      const hw = (r.w || r.width || 12) / 2;
      const R = r.vertical ? { minX: r.x - hw, maxX: r.x + hw, minZ: r.z - r.len / 2, maxZ: r.z + r.len / 2 }
                           : { minX: r.x - r.len / 2, maxX: r.x + r.len / 2, minZ: r.z - hw, maxZ: r.z + hw };
      if (!hit(R, box)) continue;
      if (site.cores && site.cores.some(function (c) { return inside(R, padR(c, 2)); })) continue;
      corridors.push({ axis: r.vertical ? "z" : "x", at: r.vertical ? r.x : r.z, a0: r.vertical ? R.minZ : R.minX, a1: r.vertical ? R.maxZ : R.maxX,
        half: hw + 2, road: hw, name: r.name || r.district || "road", grade: true });   // (road: its carriageway's own half width)
    }
    // the freeway network (highwaynet.js builds it at 91; its table is data
    // now): grade-separated
    const H = CBZ.HIGHWAY_NET_HALF || 15.3;
    const table = CBZ.highwayNetTable ? CBZ.highwayNetTable() : [];
    for (const route of table) {
      if (route.rural) continue;                 // country roads (the town links) are no freeway
      const pts = route.pts || [];
      const fillet = route.fillet || 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        // a sweeping corner (or an S-bend's kink) cuts across the inside of
        // the corner: the land between its two tangent points is the deck's
        if (i > 0 && pts[i].r) {
          const p = pts[i - 1], q = pts[i + 1], v = pts[i];
          const t = Math.min(pts[i].r, Math.hypot(v.x - p.x, v.z - p.z) * 0.45, Math.hypot(q.x - v.x, q.z - v.z) * 0.45);
          const la = Math.hypot(v.x - p.x, v.z - p.z) || 1, lb = Math.hypot(q.x - v.x, q.z - v.z) || 1;
          const S = { x: v.x - (v.x - p.x) / la * t, z: v.z - (v.z - p.z) / la * t }, E = { x: v.x + (q.x - v.x) / lb * t, z: v.z + (q.z - v.z) / lb * t };
          const R = { minX: Math.min(S.x, E.x, v.x) - H - 10, maxX: Math.max(S.x, E.x, v.x) + H + 10, minZ: Math.min(S.z, E.z, v.z) - H - 10, maxZ: Math.max(S.z, E.z, v.z) + H + 10 };
          if (hit(R, box)) obstacles.push(Object.assign(R, { name: route.name, pad: 10 }));
        }
        if (Math.abs(a.x - b.x) > 1e-3 && Math.abs(a.z - b.z) > 1e-3) {
          // an S-bend's drift leg (never planned near a metro; kept clear if it is)
          const R = { minX: Math.min(a.x, b.x) - H, maxX: Math.max(a.x, b.x) + H, minZ: Math.min(a.z, b.z) - H, maxZ: Math.max(a.z, b.z) + H };
          if (hit(R, box)) obstacles.push(Object.assign(R, { name: route.name, pad: 30 }));
          continue;
        }
        const vert = Math.abs(a.x - b.x) < 1e-3;
        // how far past each end of the leg the road's curve can reach: that
        // corner's own tangent (highwaynet.js shapeRoutes `t`), never more
        // than the route's widest (`fillet`). (The route-wide 592 m of the
        // Valley Highway's big corner used to pull its leg west of Karvel,
        // which ends 400 m short of the city, into Karvel's plan, and that
        // leg's line cost Karvel its north arterial.)
        const ea = Math.min(fillet, i > 0 && a.t > 0 ? a.t : 0), eb = Math.min(fillet, i + 2 < pts.length && b.t > 0 ? b.t : 0);
        const lo = vert ? (a.z < b.z ? ea : eb) : (a.x < b.x ? ea : eb), hi = vert ? (a.z < b.z ? eb : ea) : (a.x < b.x ? eb : ea);
        const R = vert ? { minX: a.x - H, maxX: a.x + H, minZ: Math.min(a.z, b.z) - lo, maxZ: Math.max(a.z, b.z) + hi }
                       : { minX: Math.min(a.x, b.x) - lo, maxX: Math.max(a.x, b.x) + hi, minZ: a.z - H, maxZ: a.z + H };
        if (!hit(R, box)) continue;
        const cor = { axis: vert ? "z" : "x", at: vert ? a.x : a.z, a0: vert ? Math.min(a.z, b.z) : Math.min(a.x, b.x),
          a1: vert ? Math.max(a.z, b.z) : Math.max(a.x, b.x), half: H + 2, name: route.name, fillet: fillet };
        // a deck end that tees into one of our streets at grade (the plan's
        // `dock`: the Coast Freeway on Kingsport's port avenue): `docks` holds
        // where along the corridor that end is, so the street there is met,
        // not bridged (metroplan.js overpasses) or cut (metro_ground.js)
        if (route.dock) {
          const docks = [];
          if (i === 0 && /A/.test(route.dock)) docks.push(vert ? a.z : a.x);
          if (i + 2 === pts.length && /B/.test(route.dock)) docks.push(vert ? b.z : b.x);
          if (docks.length) cor.docks = docks;
        }
        corridors.push(cor);
      }
    }
    // the Gang City downtown + its harbour ring, for every site that does
    // not grow from it; the annex island too
    if (isFinite(city.minX) && !site.coreIsDowntown) obstacles.push({ minX: city.minX - 110, maxX: city.maxX + 110, minZ: city.minZ - 110, maxZ: city.maxZ + 110, name: "downtown", pad: 0 });
    if (city.annex && isFinite(city.annex.cx)) {
      const r = (city.annex.radius || 120) + 30;
      obstacles.push({ minX: city.annex.cx - r, maxX: city.annex.cx + r, minZ: city.annex.cz - r, maxZ: city.annex.cz + r, name: "annex", pad: 0 });
    }
    // cities already planned this build are places too
    for (const p of planned) for (const r of p.regions) obstacles.push({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, name: p.id, pad: 30 });
    // THE SEA (the world plan's coast): no block, street or building stands
    // in it. This builder runs long before the continent cuts the coastline,
    // so it asks the plan, which is where the continent will get it from.
    for (const o of seaObstacles(box)) obstacles.push(o);
    return { obstacles: obstacles, corridors: corridors };
  }
  function inside(a, b) { return a.minX >= b.minX && a.maxX <= b.maxX && a.minZ >= b.minZ && a.maxZ <= b.maxZ; }
  // the water inside a box, as rects: 100 m cells within SEA_SHORE of the
  // shore or beyond it, merged along rows and then down columns
  const SEA_CELL = 100, SEA_SHORE = 45;
  function seaObstacles(box) {
    const P = CBZ.worldPlan; if (!P || !P.landAt) return [];
    const x0 = Math.floor(box.minX / SEA_CELL) * SEA_CELL, z0 = Math.floor(box.minZ / SEA_CELL) * SEA_CELL;
    const rows = [];
    for (let z = z0; z < box.maxZ; z += SEA_CELL) {
      let run = null;
      for (let x = x0; x <= box.maxX + SEA_CELL; x += SEA_CELL) {
        let wet = false;
        if (x < box.maxX) for (let k = 0; k < 9 && !wet; k++) {
          if (P.landAt(x + (k % 3) * SEA_CELL / 2, z + ((k / 3) | 0) * SEA_CELL / 2) < SEA_SHORE) wet = true;
        }
        if (wet) { if (!run) run = { minX: x, maxX: x + SEA_CELL, minZ: z, maxZ: z + SEA_CELL }; else run.maxX = x + SEA_CELL; }
        else if (run) { rows.push(run); run = null; }
      }
    }
    rows.sort(function (a, b) { return a.minX - b.minX || a.maxX - b.maxX || a.minZ - b.minZ; });
    const out = [];
    for (const r of rows) {
      const m = out.length && out[out.length - 1];
      if (m && m.minX === r.minX && m.maxX === r.maxX && m.maxZ === r.minZ) m.maxZ = r.maxZ;
      else out.push({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, name: "the sea", pad: 0 });
    }
    return out;
  }

  // one site -> one plan, from the live layout (shared with the node check)
  // A COPY (site.frame = {dx, dz}: "the source city, moved by dx, dz") is
  // planned WHERE ITS SOURCE STANDS: everything real round the copy's site
  // (compounds, freeways, its own lakes and river) is moved back by
  // (-dx, -dz), the source's seed is used (site.seedKey), the plan is made
  // there — so every position hash is the source's and the copy is the same
  // city wherever the land allows — and then moved out by (dx, dz)
  // (metroplan.js translatePlan). Everything in a site entry is in REAL
  // coordinates; only this function knows about the frame.
  function planSite(city, site, planned) {
    const C = worldConstraints(city, site, planned);
    const F = site.frame || null, dx = F ? F.dx : 0, dz = F ? F.dz : 0;
    const mv = function (r) { return F ? Object.assign({}, r, { minX: r.minX - dx, maxX: r.maxX - dx, minZ: r.minZ - dz, maxZ: r.maxZ - dz }) : r; };
    const lakeObs = (site.lakes || []).map(function (l) { return { minX: l.x - l.r, maxX: l.x + l.r, minZ: l.z - l.r, maxZ: l.z + l.r, name: l.name, pad: 18 }; });
    let corridors = C.corridors, river = site.river, rail = site.rail, port = site.port;
    if (F) {
      // (a corridor's `axis` is the one it RUNS along; a rail's too)
      corridors = corridors.map(function (c) {
        const alongZ = c.axis === "z";
        const o = Object.assign({}, c, { at: c.at - (alongZ ? dx : dz), a0: c.a0 - (alongZ ? dz : dx), a1: c.a1 - (alongZ ? dz : dx) });
        if (c.docks) o.docks = c.docks.map(function (d) { return d - (alongZ ? dz : dx); });
        return o;
      });
      if (river) {
        const alongZ = river.axis !== "x", da = alongZ ? dz : dx, dp = alongZ ? dx : dz;
        const sh = function (v) { return v == null ? v : v - da; };
        river = Object.assign({}, river, { at: river.at - dp, from: sh(river.from), to: sh(river.to), phaseFrom: sh(river.phaseFrom),
          pins: river.pins && river.pins.map(function (p) { return Object.assign({}, p, { a: p.a - da }); }),
          island: river.island && Object.assign({}, river.island, { a0: river.island.a0 - da, a1: river.island.a1 - da }) });
      }
      if (rail) {
        const alongX = rail.axis === "x", da = alongX ? dx : dz;
        rail = Object.assign({}, rail, { at: rail.at - (alongX ? dz : dx),
          yard: rail.yard && Object.assign({}, rail.yard, { from: rail.yard.from - da, to: rail.yard.to - da }) });
      }
      if (port) port = Object.assign({}, port, { x: port.x - dx, z: port.z - dz });
    }
    // THE ZONING FIELD (city/zoning.js): the ceiling for a district grown
    // round an existing core, and the freeway frontage buffer — both asked
    // in REAL coordinates (a copy plans in its source's frame)
    const Z = CBZ.zoningFor ? CBZ.zoningFor(city) : null;
    const zoning = Z ? {
      ceiling: site.coreKey ? function (x, z) { return Z.ceilingAt(x + dx, z + dz, site.coreKey); } : null,
      // the distance to the nearest freeway deck edge (the smooth paths the
      // decks are drawn on): metroplan.js keeps homes FREEWAY_BUF off it
      edge: function (x, z) { return Z.freewayEdge(x + dx, z + dz); },
    } : null;
    const P = CBZ.metroPlan({
      id: site.id, name: site.name, tier: site.tier, seed: CBZ.WORLD_SEED | 0, seedKey: site.seedKey, style: site.style, uniform: site.uniform, zoning: zoning,
      cx: site.cx - dx, cz: site.cz - dz, rx: site.rx, rz: site.rz, bounds: mv(site.bounds),
      obstacles: C.obstacles.concat(lakeObs).map(mv),
      corridors: corridors, cores: (site.cores || []).map(mv), river: river, rail: rail, port: port,
      spokes: site.spokes, mover: site.mover,
      // a ring round a walk-in town builds up to it (metroplan.js collarCore)
      collar: !!(site.cores && site.cores.length && !site.coreIsDowntown),
    });
    if (site.square && CBZ.metroPlanLib.ceremonialSquare) CBZ.metroPlanLib.ceremonialSquare(P, site.square);
    if (F) CBZ.metroPlanLib.translatePlan(P, dx, dz);
    P.cores = site.cores || [];
    // Gang City West's market (city/market_square.js): one more block, on the land its plan left bare beside City Hall
    if (site.id === "cityborough" && CBZ.marketSquare && !CBZ.marketSquare.plan(P)) console.warn("[market] no room for it beside City Hall in this plan");
    return P;
  }

  // ------------------------------------------------------------------
  //  REGIONS: the cells the plan builds on, as rects with every corridor,
  //  obstacle and core cut out (rect difference; tiny pieces dropped)
  // ------------------------------------------------------------------
  function rectMinus(r, c) {
    if (!hit(r, c)) return [r];
    const out = [];
    if (c.minX > r.minX) out.push({ minX: r.minX, maxX: c.minX, minZ: r.minZ, maxZ: r.maxZ });
    if (c.maxX < r.maxX) out.push({ minX: c.maxX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ });
    const x0 = Math.max(r.minX, c.minX), x1 = Math.min(r.maxX, c.maxX);
    if (c.minZ > r.minZ) out.push({ minX: x0, maxX: x1, minZ: r.minZ, maxZ: c.minZ });
    if (c.maxZ < r.maxZ) out.push({ minX: x0, maxX: x1, minZ: c.maxZ, maxZ: r.maxZ });
    return out;
  }
  function planRegions(P) {
    // rows of consecutive used cells
    let rects = [];
    for (let j = 0; j < P.NZ; j++) {
      let run = null;
      for (let i = 0; i <= P.NX; i++) {
        const c = i < P.NX ? P.cellAt(i, j) : null;
        const used = c && c.use !== "void";
        if (used) {
          if (!run) run = { minX: c.x0, maxX: c.x1, minZ: c.z0, maxZ: c.z1 };
          else run.maxX = c.x1;
        } else if (run) { rects.push(run); run = null; }
      }
    }
    // merge vertically identical runs
    rects.sort(function (a, b) { return a.minX - b.minX || a.maxX - b.maxX || a.minZ - b.minZ; });
    const merged = [];
    for (const r of rects) {
      const m = merged.find(function (q) { return q.minX === r.minX && q.maxX === r.maxX && Math.abs(q.maxZ - r.minZ) < 1e-6; });
      if (m) m.maxZ = r.maxZ; else merged.push(Object.assign({}, r));
    }
    rects = merged;
    // cut: corridors (+4 m), obstacles (their own pad), cores, bounds
    const cuts = [];
    for (const c of P.corridors) {
      const h = c.half + 4;
      cuts.push(c.ax === "x" ? { minX: c.at - h, maxX: c.at + h, minZ: c.a0 - h - (c.fillet || 0), maxZ: c.a1 + h + (c.fillet || 0) }
                             : { minX: c.a0 - h - (c.fillet || 0), maxX: c.a1 + h + (c.fillet || 0), minZ: c.at - h, maxZ: c.at + h });
    }
    for (const o of P.obstacles) cuts.push({ minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ });
    for (const c of (P.cores || [])) cuts.push(c);
    for (const c of cuts) {
      const next = [];
      for (const r of rects) for (const q of rectMinus(r, c)) next.push(q);
      rects = next;
    }
    const B = P.bounds;
    rects = rects.map(function (r) { return { minX: Math.max(r.minX, B.minX), maxX: Math.min(r.maxX, B.maxX), minZ: Math.max(r.minZ, B.minZ), maxZ: Math.min(r.maxZ, B.maxZ) }; })
      .filter(function (r) { return r.maxX - r.minX >= 40 && r.maxZ - r.minZ >= 40; });
    return rects;
  }

  // ------------------------------------------------------------------
  //  ARTERIAL ROAD RECORDS (traffic): one per straight arterial piece,
  //  split at the overpasses so the span over a freeway never pairs with it
  // ------------------------------------------------------------------
  function roadRecords(P, id) {
    const out = [];
    const ov = {}, br = {};
    for (const o of P.overpasses || []) (ov[o.street] = ov[o.street] || []).push(o);
    for (const b of P.bridges || []) (br[b.street] = br[b.street] || []).push(b);
    for (const s of P.streets) {
      if (s.k !== "art" && s.k !== "rural") continue;
      const lanes = s.k === "art" ? 2 : 1;
      const ovSpans = (ov[s.id] || []).map(function (o) { const l = o.ramp || 90; return [Math.max(s.a0, o.a0 - l), Math.min(s.a1, o.a1 + l), l, !!o.interchange]; }).filter(function (sp) { return sp[1] > sp[0] + 1; });
      const brSpans = (br[s.id] || []).map(function (b) { return [Math.max(s.a0, b.a0), Math.min(s.a1, b.a1)]; }).filter(function (sp) { return sp[1] > sp[0] + 1; });
      const pts = [s.a0, s.a1];
      for (const sp of ovSpans) pts.push(sp[0], sp[1]);
      for (const sp of brSpans) pts.push(sp[0], sp[1]);
      pts.sort(function (a, b) { return a - b; });
      const uniq = [];
      for (const v of pts) if (!uniq.length || v - uniq[uniq.length - 1] > 1e-3) uniq.push(v);
      const pieces = [];
      for (let i = 0; i + 1 < uniq.length; i++) {
        const a0 = uniq[i], a1 = uniq[i + 1], mid = (a0 + a1) / 2;
        const over = ovSpans.find(function (sp) { return mid >= sp[0] && mid <= sp[1]; }), elevated = !!over;
        const bridge = brSpans.some(function (sp) { return mid >= sp[0] && mid <= sp[1]; });
        if (!elevated && !bridge && a1 - a0 <= 8) continue;
        const prev = pieces[pieces.length - 1];
        if (prev && prev.elevated === elevated && prev.bridge === bridge && Math.abs(prev.a1 - a0) < 1e-2) prev.a1 = a1;
        else pieces.push({ a0: a0, a1: a1, elevated: elevated, bridge: bridge, ramp: over ? over[2] : 0, slips: !!(over && over[3]) });
      }
      for (const p of pieces) {
        const len = p.a1 - p.a0, mid = (p.a0 + p.a1) / 2;
        const rec = {
          x: s.axis === "x" ? s.at : mid, z: s.axis === "x" ? mid : s.at, vertical: s.axis === "x", len: len,
          w: s.w, width: s.w, lanesPerDir: lanes, laneW: s.k === "art" ? 3.6 : 3.25,
          district: id, owner: id, litByTown: true, metro: id,
          // the boot fleet stays where the player starts; the recycler in
          // traffic.js brings cars to these streets when he is on them
          // (a uniform city, Karvel, is the planned capital: wide empty streets)
          trafficWeight: P.uniform ? 0.08 : 0.25, speedLimit: s.k === "art" ? 40 : 45,
        };
        // the piece over a freeway carries its approach ramps (90 m, or what the plan gave it)
        // (CBZ.roadDeckY reads y/ramp: flat at y, straight ramps at the ends)
        if (p.elevated) { rec.elevated = true; rec.y = 7.6; rec.ramp = p.ramp || 90; if (p.slips) rec.slips = true; }       // (slips: a diamond, four ramps down to the freeway: metro_ground.js. The other bridges only cross it)
        if (p.bridge) rec.bridge = true;
        out.push(rec);
      }
    }
    return out;
  }

  // ------------------------------------------------------------------
  //  RIVER BODY + BRIDGE REGIONS
  // ------------------------------------------------------------------
  function riverBody(P) {
    if (!P.river) return null;
    // AN ISLAND RIVER (metroplan.js riverIsland) is its channels: the main
    // river above and below and the two arms round the island, each its own
    // path body (the shore field takes the nearest, so they join where they
    // overlap and the island between the arms stays land). The taper is the
    // whole river's, read off each point's place along it.
    if (P.river.channels) {
      const al = P.river.along === "x" ? "x" : "z", src0 = P.river.pts;
      const A0 = src0[0][al], A1 = src0[src0.length - 1][al];
      const taper = function (a) {
        const t = (a - A0) / ((A1 - A0) || 1);
        return (t < 0.08 ? 0.75 + 0.25 * (t / 0.08) : 1) * (t > 0.92 ? 1 + 0.4 * ((t - 0.92) / 0.08) : 1);
      };
      return P.river.channels.map(function (ch, ci) {
        const pts = [], halves = [];
        for (let i = 0; i < ch.pts.length; i += 2) { pts.push({ x: ch.pts[i].x, z: ch.pts[i].z }); halves.push(ch.half[i] * taper(ch.pts[i][al])); }
        const last = ch.pts.length - 1;
        if (last % 2) { pts.push({ x: ch.pts[last].x, z: ch.pts[last].z }); halves.push(ch.half[last] * taper(ch.pts[last][al])); }
        const bbox = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
        for (let i = 0; i < pts.length; i++) {
          const h = halves[i] + 4;
          bbox.minX = Math.min(bbox.minX, pts[i].x - h); bbox.maxX = Math.max(bbox.maxX, pts[i].x + h);
          bbox.minZ = Math.min(bbox.minZ, pts[i].z - h); bbox.maxZ = Math.max(bbox.maxZ, pts[i].z + h);
        }
        return { kind: "path", pts: pts, half: halves, axis: al, bbox: bbox, name: P.river.name, metro: P.id, channel: ci };
      });
    }
    const pts = [], halves = [];
    const src = P.river.pts;
    // decimate to ~120 m (the field is evaluated per plate vertex and per
    // physics water query: fewer segments inside the bbox is the cost)
    for (let i = 0; i < src.length; i += 2) pts.push({ x: src[i].x, z: src[i].z });
    if (pts[pts.length - 1] !== src[src.length - 1]) pts.push({ x: src[src.length - 1].x, z: src[src.length - 1].z });
    for (let i = 0; i < pts.length; i++) {
      // taper at the head (the pond) and flare into the lake
      const t = i / (pts.length - 1);
      halves.push(P.river.half * (t < 0.08 ? 0.75 + 0.25 * (t / 0.08) : 1) * (t > 0.92 ? 1 + 0.4 * ((t - 0.92) / 0.08) : 1));
    }
    const bbox = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
    for (let i = 0; i < pts.length; i++) {
      const h = halves[i] + 4;
      bbox.minX = Math.min(bbox.minX, pts[i].x - h); bbox.maxX = Math.max(bbox.maxX, pts[i].x + h);
      bbox.minZ = Math.min(bbox.minZ, pts[i].z - h); bbox.maxZ = Math.max(bbox.maxZ, pts[i].z + h);
    }
    return { kind: "path", pts: pts, half: halves, axis: P.river.along, bbox: bbox, name: P.river.name, metro: P.id };
  }

  // ------------------------------------------------------------------
  //  TREES: the street-tree kit the downtown plants (props.js), instanced.
  //  Two crowns: the street/yard tree and the big park/avenue tree.
  // ------------------------------------------------------------------
  let treeKit = null;
  function drain(it) { let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* trees(root, P, floorAt) {
    const VK = CBZ.vegetationKit;
    if (!P.trees.length || !VK || !VK.planted) return [];
    if (!treeKit) {
      const S = VK.planted("street"); yield; const L = VK.planted("big"); yield;
      treeKit = {
        S: S, L: L, trunk: S.wood, crownS: S.crown, crownL: L.crown,
        trunkM: VK.material("wood", S.bark), crownM: S.hex.map(function (c) { return VK.material("foliage", c); }),
      };
    }
    yield;
    // A LEAF CARD ONCE, AND FAR OFF THE CROWN OF FEWER LEAVES (world/vegetation.js thin, midOf; core/drawpack.js plainForms: a phone
    // sees the suburb's trees from half a kilometre, 192 triangles each at a dozen pixels)
    const allowFar = CBZ.deviceClass === "phone" || (!(CBZ.renderer && CBZ.renderer.isWebGPURenderer) && (CBZ.renderer && CBZ.renderer.capabilities ? !!CBZ.renderer.capabilities.isWebGL2 : typeof WebGL2RenderingContext !== "undefined"));
    if (!treeKit.far && VK && VK.thin && CBZ.plainForms && allowFar) {
      const farKit = {}, one2 = {};           // (all of it, then it is there: another city's trees may be under way)
      for (const k of ["crownS", "crownL"]) {
        yield;
        const one = VK.thin(treeKit[k]), half = one && VK.midOf(treeKit[k]), far = half && VK.thin(half); if (!one || !far) continue;
        one2[k] = one; const K = k === "crownL" ? treeKit.L : treeKit.S, h = K.h, r = K.r;
        farKit[k] = K.hex.map(function (c) { return { err: r * 0.09, reach: 1e6, r: r + 1.2, y: h / 2, parts: [{ geo: far, mat: VK.thinMaterial(), key: "metro-" + k, hex: c, srgb: true }] }; });
      }
      Object.assign(treeKit, one2); treeKit.far = farKit;
      treeKit.thinM = treeKit.S.hex.map(function (c) { return VK.thinMaterial(c); });
    }
    const big = function (k) { return k === "park" || k === "avenue" || k === "hedge"; };
    const lists = { trunk: [], s0: [], s1: [], l0: [], l1: [] };
    const hsh = CBZ.hash01 || function () { return 0.5; };
    // THE GROUND UNDER EVERY TREE. The metro floor answers null off its own
    // items (the hedgerows stand on the continent plate past the last pad):
    // those used to be planted at a flat 0, wherever the country actually was.
    const groundAt = function (x, z) {
      const y = floorAt ? floorAt(x, z) : null;
      if (y != null && isFinite(y)) return y;
      return typeof CBZ.floorAt === "function" ? (CBZ.floorAt(x, z) || 0) : 0.16;
    };
    const feet = [];
    let done = 0;
    for (const t of P.trees) {
      if ((++done & 127) === 0) yield;
      const L = big(t.k);
      const sc = t.s * (L ? 1.05 : 1);
      const ci = hsh(t.x, t.z, 0x7e2) < 0.5 ? 0 : 1;
      const ry = hsh(t.x, t.z, 0x7e1) * 6.283;
      const y = groundAt(t.x, t.z);
      // seated 4 cm under the surface: the root flare meets the ground
      lists.trunk.push([t.x, y - 0.04, t.z, ry, sc * (L ? treeKit.L.grown : 1)]);
      lists[(L ? "l" : "s") + ci].push([t.x, y - 0.04 + (L ? treeKit.L : treeKit.S).seat * sc, t.z, ry, sc]);
      // contact: the crown's footprint in shade, and a mulch ring round every
      // planted tree (a hedgerow stands in rough grass, no ring)
      // (a street tree stands ~1 m off the kerb: its disc is kept on the footway)
      const fr = t.k === "street" ? 1.2 : (L ? 2.9 : 1.9);
      feet.push(t.x, y, t.z, fr * sc, t.k === "hedge" ? 0 : (L ? 1.05 : 0.75) * sc);
    }
    const out = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    function* pool(name, geo, mat, items, shadow, far) {
      if (!items.length || !geo) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        e.set(0, it[3], 0); q.setFromEuler(e); v.set(it[0], it[1], it[2]); s.set(it[4], it[4], it[4]);
        m4.compose(v, q, s); im.setMatrixAt(i, m4);
        if ((i & 511) === 511) yield;
      }
      im.instanceMatrix.needsUpdate = true;
      im.name = "metro-" + P.id + "-" + name;
      im.frustumCulled = false;                 // core/instcull.js bounds it; core/farcull.js deals it into cells
      im.castShadow = !!shadow; im.receiveShadow = true;
      im.userData = { vegetationLayer: "metro", metro: P.id };
      root.add(im);
      out.push(im);
      if (far) CBZ.plainForms.add(im, far);
    }
    // (the same bark as the kerb's trees, city/props.js: two lengths of it)
    yield* pool("trunks", treeKit.trunk, treeKit.trunkM, lists.trunk, true, treeKit.far && { err: 0.05, reach: 0.4, r: 1.8, y: 1.6, parts: [{ tube: [0.105, 1.6], at: [0, 0.8, 0], rgb: [0.096, 0.078, 0.059] }, { tube: [0.082, 1.5], at: [0, 2.3, 0], rgb: [0.092, 0.075, 0.056] }] });
    const crown = function (name, k, i, items) { const F = treeKit.far && treeKit.far[k]; return pool(name, treeKit[k], F ? treeKit.thinM[i] : treeKit.crownM[i], items, true, F && F[i]); };
    yield* crown("crowns-s0", "crownS", 0, lists.s0);
    yield* crown("crowns-s1", "crownS", 1, lists.s1);
    yield* crown("crowns-l0", "crownL", 0, lists.l0);
    yield* crown("crowns-l1", "crownL", 1, lists.l1);
    yield;
    if (CBZ.treeFoot) for (const m of CBZ.treeFoot.add(root, feet, { name: "metro-" + P.id, fogScale: 0.10 })) { m.userData.metro = P.id; out.push(m); }
    return out;
  }

  // ------------------------------------------------------------------
  //  THE BUILDER
  // ------------------------------------------------------------------
  let solidRef = null;
  function* build(city) {                          // (a city at a time: config.js CBZ.steps)
    // a rebuilt world: let go of the last one's cities
    for (const m of CBZ.metroCities.concat(STREAMED)) { try { if (m.group && m.group.parent) m.group.parent.remove(m.group); } catch (e) {} }
    CBZ.metroCities.length = 0;
    builtReset();
    if (!CBZ.metroPlan || !city || !city.root) return;
    const T0 = performance.now();
    const planned = [];
    for (const site of siteTable(city)) {
      try {
        yield;
        const P = planSite(city, site, planned);
        yield;
        const regions = planRegions(P);
        const rec = { id: site.id, name: site.name, tier: site.tier, biome: site.biome, plan: P, regions: regions, group: null, tiles: [], site: site, lakes: site.lakes || [] };
        planned.push(rec);
        register(city, rec);
      } catch (e) { console.error("[metro] " + site.id, e); }
    }
    CBZ.metroCities.push.apply(CBZ.metroCities, planned);
    STREAMED.length = 0;
    STREAMED.push.apply(STREAMED, planned);
    // THE COUNTRYSIDE, planned from the same zoning field once every city has
    // claimed its land (their regions are registered above)
    CBZ.metroCountryside = null;
    yield;
    if (CBZ.countrysidePlan && CBZ.zoningFor) {
      try {
        const CP = CBZ.countrysidePlan(city, CBZ.zoningFor(city));
        if (CP && CP.bldgs.length) {
          const rec = { id: CP.id, name: CP.name, tier: "country", biome: "wilds", plan: CP, regions: [], group: null, tiles: [], site: null, lakes: [], country: true };
          registerCountry(city, rec);
          STREAMED.push(rec);
          CBZ.metroCountryside = rec;
        }
      } catch (e) { console.error("[metro] countryside", e); }
    }
    _audit.buildMs = Math.round(performance.now() - T0);
  }

  function register(city, M) {
    const P = M.plan, id = M.id;
    // ---- the group every mesh of this city hangs from. `terrain` keeps
    //      core/farcull.js from hiding the whole city as one far group;
    //      streaming below owns its distance behaviour.
    const g = new THREE.Group();
    g.name = "metro-" + id;
    g.userData.terrain = true; g.userData.metro = id;
    city.root.add(g);
    M.group = g;
    // ---- regions. A city's NAME must never match /bridge|causeway|link/:
    //      waterfield.js reads every such region as a road deck (dry land
    //      over water), so a metro once called "Kingsbridge" had no river.
    if (/bridge|causeway|link/i.test(M.name)) console.warn("[metro] a city named '" + M.name + "' reads as a deck to waterfield.js");
    M.regionRecs = [];
    M.regions.forEach(function (r, k) {
      const reg = CBZ.registerCityRegion(city, {
        name: M.name, subtitle: M.tier === "metro" ? "Metro" : "City", biome: M.biome, owner: id, metro: id,
        kind: "rect", minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, pad: 1, terrainGrade: true, mapLabel: false,
      });
      M.regionRecs.push(reg);
    });
    // the railway runs on past the city's own ground, and the country lies flat under it (a hill stood over the
    // last 500 m of the line: its rails, its yard and the wagons on them were in the earth)
    if (CBZ.terrainFlattenUnder) for (const r of P.rail || []) {
      const x = r.axis === "x", lo = r.at - r.half, hi = r.at + r.half;
      CBZ.terrainFlattenUnder({ name: M.name + " railway", pad: 4, minX: x ? r.a0 : lo, maxX: x ? r.a1 : hi, minZ: x ? lo : r.a0, maxZ: x ? hi : r.a1 });
    }
    // ---- water: the river (one path body) + its lakes, then a bridge
    //      region over every crossing
    city.waterBodies = city.waterBodies || [];
    const body = riverBody(P);
    // the river is embanked through the city (city/riverwalls.js): its water
    // runs on under the riverside walk, which is a deck people stand on
    if (body && CBZ.riverWalls) { try { CBZ.riverWalls.embank(P, body, city, M.lakes); } catch (e) { console.error("[river walls] " + id, e); } }
    if (body) for (const b of [].concat(body)) city.waterBodies.push(b);
    for (const l of M.lakes) {
      if (CBZ.registerCityWaterBody) CBZ.registerCityWaterBody(city, { id: id + "-" + l.name.toLowerCase().replace(/\s+/g, "-"), name: l.name, kind: "circle", cx: l.x, cz: l.z, r: l.r, inland: true, metro: id });
    }
    for (const b of P.bridges) {
      const hw = b.w / 2 + 3;
      const R = b.axis === "x" ? { minX: b.at - hw, maxX: b.at + hw, minZ: b.a0, maxZ: b.a1 } : { minX: b.a0, maxX: b.a1, minZ: b.at - hw, maxZ: b.at + hw };
      CBZ.registerCityRegion(city, Object.assign({ name: M.name + " Bridge", biome: M.biome, kind: "rect", owner: id, metro: id, pad: 0.5 }, R));
    }
    // ---- arterials into the traffic network
    const recs = roadRecords(P, id);
    city.roads = city.roads || [];
    for (const r of recs) city.roads.push(r);
    M.roadCount = recs.length;
    // ---- the floor, the platforms, the ground colliders (data only)
    if (CBZ.metroGround && CBZ.metroGround.solve) {
      try {
        const S = CBZ.metroGround.solve(P);
        M.solve = S;
        if (S.heightAt && CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(function (x, z) { const y = S.heightAt(x, z); return y == null ? 0 : y; }, { name: "metro:" + id, bounds: S.bounds || null });
        if (S.platforms) for (const p of S.platforms) CBZ.platforms.push(p);
        if (S.colliders && S.colliders.length) {
          if (!solidRef) solidRef = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: 0x8a8680 }));
          for (const c of S.colliders) { if (!c.ref) c.ref = solidRef; CBZ.colliders.push(c); }
        }
      } catch (e) { console.error("[metro ground solve] " + id, e); }
    }
    lodLights(M);
    // ---- tiles (no geometry yet: a near and a far mesh each) + trees
    M.fabric = null; M.ground = null; M.tiles = []; M.trees = [];
    /* A CITY IS SEEN FROM KILOMETRES, AND STANDS THERE. On a phone nothing of it was made before its player stood 290 m from its
       first house, tiles, trees and streets in one job: Kingsport's towers, which the thin haze over a city shows from far off,
       were not in the world at all, and then came one tile after the other in front of him. Its buildings are readied
       (records, no geometry) as soon as they could be seen and their far tiles written, a few milliseconds a frame; its trees
       are planted before the air lets them be seen; only its streets wait for him (the job). All the far tiles of all seven
       cities are 15.1 MB on the card, Kingsport 4.8, Karvel 5.6; what is out of sight again is let go (the sweep below). */
    // (each one run, whoever takes it further: the frames, or the job that needs it whole now; an empty one stands for it
    // when it is over: a generator keeps all the code it ran for as long as somebody has it)
    const over = function* () {};
    let skinIt = null, plantIt = null;
    M.skin = function () { return skinIt || (skinIt = skin()); };
    M.plant = function () { return plantIt || (plantIt = plant()); };
    const skin = function* () {
      if (!CBZ.metroFabric || !CBZ.metroFabric.prepareSteps) return;
      try { const f = yield* CBZ.metroFabric.prepareSteps(P, { root: g, tile: TILE, name: id }); M.fabric = f; M.tiles = mergeTiles(M); }
      catch (e) { console.error("[metro fabric prepare] " + id, e); }
      skinIt = over();
    };
    const plant = function* () {
      // trees hang from the ARENA root (core/farcull.js deals root-level
      // scenery pools into cells)
      try { M.trees = yield* trees(city.root, P, M.solve && M.solve.heightAt); } catch (e) { console.error("[metro trees] " + id, e); M.trees = []; }
      plantIt = over();
    };
    const heavy = function () {
      if (M.ground) return;                         // once per world
      drain(M.skin());
      if (CBZ.metroGround && CBZ.metroGround.prepare) {
        try { M.ground = CBZ.metroGround.prepare(P, { root: g, tile: TILE, name: id }); } catch (e) { console.error("[metro ground prepare] " + id, e); }
      }
      if (CBZ.riverWalls && P._riverWalls) {
        try { CBZ.riverWalls.build(P, g, id); } catch (e) { console.error("[river walls build] " + id, e); }
      }
      M.tiles = mergeTiles(M);
      drain(M.plant());
    };
    /* A CITY PAST THE HORIZON IS PLANNED, NOT DRESSED. Its plan, regions,
       roads, water and ground (the height oracle the continent reads) are
       registered now; its tile set, its facade kit and its street trees are
       prepared when the player comes within its view distance (the haze
       horizon: fog / HAZE_SCALE, where its far tiles would first be drawn).
       Streamed city only; otherwise now, as before. On the phone at the
       downtown spawn that is Kingsport and Karvel, ~4-5 km off. */
    const S = CBZ.slice;
    if (S && S.stream && CBZ.sliceAt) {
      const F = P.stats && P.stats.footprint;
      // On mobile clamp horizon to ~2.2x fog (<=1200 m) instead of fog/0.10
      // (which inflated to 3,800 m and forced distant metros to build eagerly
      // at downtown boot). Metros centered >1600 m from the spawn eye defer
      // their heavy() prep with zero boot-padding so only map/road records
      // exist until the player approaches.
      const horizon = CBZ.isMobileDevice
        ? Math.min(1200, (CBZ.cityFogFar || 380) * 2.2)
        : Math.min(VIEW_MAX, ((CBZ.cityFogFar || 760)) / HAZE_SCALE);
      let pad = CBZ.deviceClass === "phone" ? 0 : Math.max(0, horizon - S.keepR());
      if (CBZ.isMobileDevice && F && pad > 0) {
        const mcx = (F.minX + F.maxX) * 0.5, mcz = (F.minZ + F.maxZ) * 0.5;
        if (Math.hypot(mcx - S.x, mcz - S.z) > 1600) pad = 0;
      }
      const job = F ? CBZ.sliceAt({ minX: F.minX - pad, maxX: F.maxX + pad, minZ: F.minZ - pad, maxZ: F.maxZ + pad }, heavy, { name: "metro " + id }) : null;
      if (job) { job.noFree = true; M.early = CBZ.deviceClass === "phone" && !!CBZ.farStand; }                    // its meshes live under the city's own group, which stays
      else if (!F) heavy();
    } else heavy();
  }

  /* THE CITY'S LIGHTS AT DISTANCE (core/lodlights.js), from the plan, at
     registration: every street lamp head the ground solve placed (the near
     tile's instanced lamp: an 8.2 m pole, the head 2.25 m out along the
     lamp's local +x, both scaled by its H) and a red aviation beacon on the
     roof of every tower over 70 m (the spire's tip on a spired one). The
     lit windows come from the far tiles as they are built (metro_fabric.js). */
  function lodLights(M) {
    const LL = CBZ.lodLights;
    if (!LL) return;
    const lamps = [];
    for (const l of (M.solve && M.solve.lamps) || []) {
      const c = Math.cos(l.yaw), s = Math.sin(l.yaw), k = l.H || 1;
      lamps.push({ x: l.x + c * 2.25 * k, y: l.y + 8.2 * k, z: l.z - s * 2.25 * k, c: 0xffd29a, s: 1.5, g: 10, f: 70 });
    }
    LL.lights("metro-lamps:" + M.id, lamps);
    const tops = [];
    const hsh = CBZ.hash01 || function () { return 0.5; };
    for (const b of M.plan.bldgs || []) {
      if (!(b.h >= 70)) continue;
      const tip = b.roof === "spire" && b.type === "tower" ? b.h + Math.max(28, 0.2 * b.h) + 11 : b.h + 1.6;
      tops.push({ x: b.x, y: 0.16 + tip, z: b.z, c: 0xff2412, s: 1.3, g: 12, b: 0.6, p: hsh(b.x, b.z, 902), f: 45 });
    }
    LL.lights("metro-beacons:" + M.id, tops);
  }

  // THE COUNTRYSIDE: no regions (it owns no place), no roads of its own, no
  // ground solve (the continent is its ground: every yard is declared built,
  // so the plate lies flat under it). Fabric tiles + trees + forecourts.
  function registerCountry(city, M) {
    const P = M.plan;
    const g = new THREE.Group();
    g.name = "metro-" + M.id; g.userData.terrain = true; g.userData.metro = M.id;
    city.root.add(g);
    M.group = g;
    if (CBZ.terrainFlattenUnder) for (const r of P.pads) CBZ.terrainFlattenUnder({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, pad: 4, name: "countryside" });
    // the gas stops: the real forecourt (world/fuel_station.js), built when
    // the player comes near (a streamed slice) and pumping fuel
    // (city/fuel.js reads CBZ.fuelForecourts)
    CBZ.fuelForecourts = [];
    for (const f of P.forecourts) {
      const shopDef = { kind: "gas", name: "Highway Fuel & Mart", gas: true, retail: true };
      const fcRec = {
        cx: f.x, cz: f.z, w: 24, d: 26, kind: "gas", district: "rural",
        building: { shop: shopDef, gas: true, fuelStation: true, door: { x: f.x, z: f.z }, name: "Highway Fuel & Mart", vendorSpot: null },
        road: f.road,
      };
      CBZ.fuelForecourts.push(fcRec);
      if (city && city.shopLots) city.shopLots.push(fcRec);
      const build1 = function () {
        if (CBZ.buildFuelStation) {
          try {
            const st = CBZ.buildFuelStation({ parent: g, x: f.x, z: f.z, y: 0, rotY: f.rotY, deck: 0.06, walkRise: 0, apron: 1.2, brand: "Highway Fuel & Mart", realGoods: !!CBZ.storeGoodsStation });
            if (st) {
              fcRec.building.door = st.door ? { x: st.door.x - st.door.nx * 3.2, z: st.door.z - st.door.nz * 3.2, nx: -st.door.nx, nz: -st.door.nz } : fcRec.building.door;
              fcRec.building.vendorSpot = st.vendor || null;
              fcRec.building.station = st.group || null;
              fcRec.building.stationRec = st.stationRec || null;
              if (st.stationRec) st.stationRec.lot = fcRec;
              // real goods on its shelves, a real safe behind its counter
              if (CBZ.cityStationShopFloor) CBZ.cityStationShopFloor(fcRec, st);
              if (CBZ.storeGoodsPlan) CBZ.storeGoodsPlan(fcRec);
            }
          } catch (e) { console.error("[metro] forecourt", e); }
        }
      };
      if (CBZ.sliceAt) CBZ.sliceAt({ minX: f.x - 20, maxX: f.x + 20, minZ: f.z - 20, maxZ: f.z + 20 }, build1, { name: "forecourt " + f.road, pure: true });
      else build1();
    }
    M.fabric = null; M.ground = null; M.tiles = []; M.trees = [];
    if (CBZ.metroFabric && CBZ.metroFabric.prepare) {
      try { M.fabric = CBZ.metroFabric.prepare(P, { root: g, tile: TILE, name: M.id }); } catch (e) { console.error("[metro fabric prepare] countryside", e); }
    }
    M.tiles = mergeTiles(M);
    try { M.trees = drain(trees(city.root, P, null)); } catch (e) { console.error("[metro trees] countryside", e); M.trees = []; }
  }

  // one streaming record per tile key, holding both halves
  // (called again when a city's streets come after its buildings: a tile that is there keeps what it has)
  function mergeTiles(M) {
    const map = new Map();
    for (const t of M.tiles || []) if (!t.bw) map.set(t.key, t);
    function add(list, kind) {
      if (!list || !list.tiles) return;
      for (const t of list.tiles) {
        let r = map.get(t.key);
        if (!r) { r = { key: t.key, x0: t.x0, z0: t.z0, x1: t.x1, z1: t.z1, fab: null, gnd: null, built: false, cols: null }; map.set(t.key, r); }
        r.x0 = Math.min(r.x0, t.x0); r.z0 = Math.min(r.z0, t.z0); r.x1 = Math.max(r.x1, t.x1); r.z1 = Math.max(r.z1, t.z1);
        if (kind === "gnd" && r.gnd !== t) { r.gndBuilt = false; r.built = false; }
        r[kind] = t;
      }
    }
    add(M.fabric, "fab"); add(M.ground, "gnd");
    return Array.from(map.values());
  }

  // ------------------------------------------------------------------
  //  STREAMING: near tiles in range, far tiles everywhere in view, every
  //  build a sliced job under BUDGET_MS a frame
  // ------------------------------------------------------------------
  // the ground half (metro_ground.js) is one atomic build; the buildings
  // (near or far) run through metro_fabric's job slicer
  function buildPart(M, t, part) {
    const T0 = performance.now();
    if (part === "gnd") {
      if (t.gnd && CBZ.metroGround.buildTile && !t.gndBuilt) { try { CBZ.metroGround.buildTile(M.plan, t.gnd); } catch (e) { console.error("[metro ground tile]", e); } }
      t.gndBuilt = true;
    } else if (part === "far") {
      if (t.fab && !t.fab.farBuilt) { try { fabDone(M, t, "far", CBZ.metroFabric.buildFarTile(M.plan, t.fab)); } catch (e) { console.error("[metro far tile]", e); } }
      t.fab && (t.fab.farBuilt = true);
    } else {
      if (t.fab && CBZ.metroFabric.buildTile && !t.fabBuilt) {
        try { fabDone(M, t, "fab", CBZ.metroFabric.buildTile(M.plan, t.fab)); } catch (e) { console.error("[metro fabric tile]", e); }
      }
      t.fabBuilt = true;
    }
    t.built = !!(t.gndBuilt && t.fabBuilt);
    note(performance.now() - T0);
  }
  function note(ms) { _audit.tileBuilds++; _audit.tileMsMax = Math.max(_audit.tileMsMax, ms); _audit.tileMsSum += ms; }
  // a finished building job: colliders in (near), then show the right one
  function fabDone(M, t, part, r) {
    if (part === "fab") {
      t.cols = (r && r.colliders) || [];
      for (const c of t.cols) { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c); }
      if (!CBZ.colliderAdd && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      // a promoted building's walls are its own now (city/metro_promote.js)
      if (CBZ.metroFabric.afterCols && t.fab) CBZ.metroFabric.afterCols(M.plan, t.fab);
      t.fabBuilt = true;
      t.nearEmpty = !!(r && r.empty);
      t.built = !!(t.gndBuilt && t.fabBuilt);
    } else {
      t.farEmpty = !!(r && r.empty);
      _audit.farBuilds++; _audit.farBytes += (r && r.stats && r.stats.bytes) || 0;
      arrive(t);
    }
    showTile(t, _cx, _cz);
  }
  function dropTile(M, t) {
    if (_cur && _cur.t === t && _cur.part === "fab") _cur = null;
    if (t.fab && CBZ.metroFabric.disposeTile) {
      try { CBZ.metroFabric.disposeTile(M.plan, t.fab); } catch (e) {}
    }
    if (t.gnd && CBZ.metroGround.disposeTile) { try { CBZ.metroGround.disposeTile(M.plan, t.gnd); } catch (e) {} }
    if (t.cols && t.cols.length) {
      CBZ.colliderRemoveMany(t.cols);
    }
    t.cols = null; t.built = false; t.gndBuilt = false; t.fabBuilt = false;
    _audit.tileDrops++;
    if (_PHONE_METRO && CBZ.metroFabric && CBZ.metroFabric.trim) CBZ.metroFabric.trim();
    showTile(t, _cx, _cz);
  }
  function rectDist(t, x, z) {
    const dx = Math.max(t.x0 - x, 0, x - t.x1), dz = Math.max(t.z0 - z, 0, z - t.z1);
    return Math.hypot(dx, dz);
  }
  function rectFar(t, x, z) {
    const dx = Math.max(Math.abs(t.x0 - x), Math.abs(t.x1 - x)), dz = Math.max(Math.abs(t.z0 - z), Math.abs(t.z1 - z));
    return Math.hypot(dx, dz);
  }
  // WHICH OF THE PAIR IS DRAWN, AND HOW THEY HAND OVER. The swap is at
  // _showR (the build radius plus a margin) from the camera, and it is a
  // CROSSFADE (core/sight.js sightFade): across the 30 m band round it the
  // near tile and the far tile each draw the pixels the 4x4 dither gives
  // them (complementary: never a hole, never both), so a tile whose rect
  // straddles the band draws both meshes and each discards the other's
  // share. TIME is the other half: a near tile just built has `ready` 0 and
  // dissolves in over READY_S while its far tile dissolves out; a tile with
  // no near build draws its far tile everywhere (its own copy, up to the
  // camera); a tile with no far build draws its near tile everywhere.
  let _cx = 0, _cz = 0, _showR = BUILD_R + 150, _viewR = 1e9;
  const SWAP_U = { value: BUILD_R + 150 };         // the metro's swap distance, for its fade materials
  const READY_S = 0.5;
  const _ramp = new Set();
  function fadeMats(t, on) {
    const f = t.fab, MF = CBZ.metroFabric;
    if (!f || !f.mesh || !f.far || !MF || !MF.fadeMaterial) return;
    if (on) {
      if (!t.readyU) t.readyU = { value: 0 };
      if (!t.fadeNear) { t.fadeNear = MF.fadeMaterial("near", { ready: t.readyU, swap: SWAP_U }); t.fadeFar = MF.fadeMaterial("far", { ready: t.readyU, swap: SWAP_U }); }
      // (setMaterial: a tile with a building cut out draws through groups,
      // which needs its material as a one-entry array — city/metro_promote.js)
      MF.setMaterial(f.mesh, t.fadeNear); MF.setMaterial(f.far, t.fadeFar);
    } else {
      const m = MF.material();
      MF.setMaterial(f.mesh, m); MF.setMaterial(f.far, t.arrU ? t.arrMat : m);
    }
  }
  function showTile(t, x, z) {
    if (t.bw) { builtShow(t); return; }              // the built world's far copies (BUILT)
    const f = t.fab;
    const d = rectDist(t, x, z);
    const nearOK = !!(f && t.fabBuilt && !t.nearEmpty);
    const farOK = !!(f && f.farBuilt && !t.farEmpty);
    const inView = d < _viewR;
    const both = nearOK && farOK;
    if (both && t.arrU) t.arrU = null;
    fadeMats(t, both);
    // the near tile's time fade: 0 until it is built (at once), then up
    if (!nearOK && t.readyU && t.readyU.value !== 0) { t.readyU.value = 0; _ramp.delete(t); }
    if (both && t.readyU && t.readyU.value < 1) _ramp.add(t);
    const ready = both ? t.readyU.value : (nearOK ? 1 : 0);
    const B2 = (CBZ.SIGHT_FADE_BAND || 30) / 2;
    const nearOn = nearOK && inView && (!farOK || (ready > 0 && d < _showR + B2));
    const farOn = farOK && inView && (!nearOK || ready < 1 || rectFar(t, x, z) > _showR - B2);
    if (f && f.mesh && f.mesh.visible !== nearOn) f.mesh.visible = nearOn;
    if (f && f.far && f.far.visible !== farOn) f.far.visible = farOn;
    // the streets go with the near buildings: past the swap the far tile's
    // city stands on the continent plate (flattened under it at load)
    const gOn = inView && !!t.gndBuilt && d < _showR;
    if (t.gnd && t.gnd.meshes) for (const m of t.gnd.meshes) if (m.visible !== gOn) m.visible = gOn;
  }
  /* A CITY COMES OUT OF THE HAZE, A TILE AT A TIME, NEVER IN ONE PICTURE: a far tile written while he plays, with nothing of
     it there before, dissolves in over 1.5 s. */
  const _arr = new Set(), ARR_SWAP = { value: 1e9 };
  function arrive(t) {
    if (t.bw || t.fabBuilt || t.farEmpty || CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing") return;
    t.arrU = { value: 1 }; t.arrMat = CBZ.metroFabric.fadeMaterial("far", { ready: t.arrU, swap: ARR_SWAP });
    _arr.add(t);
  }
  function arriveTick(dt) {
    _arr.forEach(function (t) {
      if (t.arrU) t.arrU.value = Math.max(0, t.arrU.value - Math.min(0.1, +dt || 0.016) / (CBZ.openingShot ? 0.001 : 1.5));
      if (t.arrU && t.arrU.value > 0) return;
      t.arrU = null; _arr.delete(t); showTile(t, _cx, _cz);
      if (t.arrMat) { t.arrMat.dispose(); t.arrMat = null; }
    });
  }
  // every frame: the tiles whose near build is dissolving in
  function rampTiles(dt) {
    if (_arr.size) arriveTick(dt);
    if (!_ramp.size) return;
    const k = Math.min(0.25, Math.max(0, +dt || 0.016)) / (CBZ.openingShot ? 0.001 : READY_S);
    _ramp.forEach(function (t) {
      if (!t.readyU) { _ramp.delete(t); return; }
      t.readyU.value = Math.min(1, t.readyU.value + k);
      if (t.readyU.value >= 1) _ramp.delete(t);
      showTile(t, _cx, _cz);
    });
  }

  let _lastSweep = 0;
  const _pending = [];
  let _cur = null;                 // the building job in flight: { M, t, part, J }
  // a facade cell: level wanted at distance d, with hysteresis round the one it has
  function kitLevel(c, d) {
    const R = CBZ.metroFabric.KIT_LOD_R || [0];
    let L = 0; while (L + 1 < R.length && d >= R[L + 1]) L++;
    const b = c.built ? c.lodBuilt : -1;
    if (b >= 0 && b !== L && d >= R[b] - KIT_HYST && (b + 1 >= R.length || d < R[b + 1] + KIT_HYST)) return b;
    return L;
  }
  /* A CELL'S RELIEF IS DRAWN OUT OF ITS WALL BY DISTANCE (metro_fabric.js kitVertex): none of it at KIT_R, where the cell is built,
     or beyond, so a cell comes and goes with nothing to be seen. One that was late comes out in a second and a half. */
  const kitLate = new Set();
  let _kitR = KIT_R, _kitWant = KIT_R;
  function kitTick(dt) {
    dt = Math.min(0.25, Math.max(0, +dt || 0.016));
    const cam = CBZ.camera;
    _kitR += (_kitWant - _kitR) * Math.min(1, dt * 2);
    if (cam && CBZ.metroFabric && CBZ.metroFabric.kitRange) CBZ.metroFabric.kitRange(_kitR, Math.max(0, cam.position.y - 40));
    kitLate.forEach(function (c) {
      const u = c.readyU; if (u) u.value = Math.min(1, u.value + dt / (CBZ.openingShot ? 0.001 : 1.5));
      if (!u || u.value >= 1) kitLate.delete(c);
    });
  }
  function kitDrop(c) {
    if (_cur && _cur.t === c) _cur = null;
    kitLate.delete(c); if (c.readyU) c.readyU.value = 0;
    if (c.built || c.meshes) { try { CBZ.metroFabric.disposeKit(null, c); } catch (e) {} _audit.kitDrops++; }
  }
  function kitDone(c, r) {
    _audit.kitBuilds++;
    _audit.kitMsMax = Math.max(_audit.kitMsMax, r.stats.ms);
    c.tris = r.stats.triangles;
    CBZ.metroFabric.showKit(c, !r.empty, c.lodBuilt <= KIT_SHADOW_LOD);
    if (c.readyU && c.readyU.value < 1) kitLate.add(c);
  }
  /* A DISTRICT'S FAR FORM IS A COUPLE OF MILLISECONDS OF WORK, AND WITHOUT IT THERE IS A HOLE IN THE CITY. It had the ration of
     the street furniture, 0.9 ms of a picture in a plane whatever the picture took, so a slow machine flew over a meadow and the
     suburb came up under its wing (23 of them waited for 45 ms of work in all). Now it has a share of the TIME, behind the start
     card a whole picture's worth, and only what comes after it is rationed. */
  const farNext = () => _cur ? _cur.part === "far" : !!(_pending[0] && _pending[0].part === "far");
  function pump(budget, dt) {
    let left = budget > 0 ? budget : BUDGET_MS;
    if ((CBZ.stepLoad && CBZ.stepLoad() >= 1) || CBZ.frameWorkMs > 20) left = Math.min(left, 1.0);
    const rest = left;
    if (dt > 0 && farNext()) left = CBZ.cardUp ? 150 : Math.max(left, Math.min(_PHONE_METRO ? 6 : 12, dt * 1000 * (_PHONE_METRO ? 0.12 : 0.2)));
    while (left > 0.25) {
      if (left > rest && !farNext()) { left = rest; if (!_cur && !_pending.length) return; }
      if (!_cur) {
        const job = _pending.shift();
        if (!job) return;
        const t = job.t;
        if (job.part === "kit") {
          if (t.built && t.lodBuilt === job.lod && !job.rebuild) continue;
          t.lod = job.lod; t.anchor = job.anchor; t.kitDirty = false;
          _cur = { M: job.M, t: t, part: "kit", J: CBZ.metroFabric.job(job.M.plan, t, "kit"), t0: performance.now() };
          continue;
        }
        if (job.part === "gnd") {
          if (t.gndBuilt) continue;
          const P0 = CBZ.player;
          if (CBZ.aloft(90)) continue;
          buildPart(job.M, t, "gnd");
          showTile(t, _cx, _cz);
          return;                                  // atomic: it had this frame
        }
        if (!t.fab || (job.part === "fab" ? t.fabBuilt : t.fab.farBuilt && !t.fab.stale)) continue;
        if (job.part === "far") t.fab.stale = false;
        _cur = { M: job.M, t: t, part: job.part, J: CBZ.metroFabric.job(job.M.plan, t.fab, job.part === "far"), t0: performance.now() };
      }
      const s0 = performance.now();
      const r = CBZ.metroFabric.runJob(_cur.J, left);
      const ms = performance.now() - s0;
      left -= ms;
      _audit.sliceMsMax = Math.max(_audit.sliceMsMax, ms);
      if (r) {
        const c = _cur; _cur = null;
        if (c.part === "kit") { kitDone(c.t, r); continue; }
        note(r.stats.ms);
        if (c.part === "far") c.t.fab.farBuilt = true; else c.t.fabBuilt = true;
        fabDone(c.M, c.t, c.part, r);
      }
    }
  }
  /* ------------------------------------------------------------------
     THE FAR GROUND. Past the swap the far skyline stands on the continent
     plate, and the plate painted it country: the distant city stood on
     meadow. metro_ground.js rasterises each city's land use (streets,
     blocks, lawns, lots, fields, lamps) into a small map; here they are
     made after load, a slice at a time while no tile work is waiting, and
     packed into ONE mipmapped atlas the plate's ground skin samples
     (textures_surface.js cityMap). No geometry, no draw call.
     ------------------------------------------------------------------ */
  let _maps = null, _mapI = 0, _mapsDone = false, _atlas = null;
  const MAP_BUDGET_MS = 0.75;
  function farMapPump() {
    const FC = CBZ.farCityMap, MG = CBZ.metroGround;
    if (_mapsDone || !FC || !MG || !MG.farMap || !THREE) { _mapsDone = true; return; }
    // no ground material samples the atlas at this tier (or on a phone, where
    // fog clips distant metros and a 2048x1536 atlas is 16.7 MB GPU + 12.6 MB CPU)
    if (!FC.sampled || CBZ.deviceClass === "phone") { _mapsDone = true; return; }
    if (!_maps) {
      _maps = [];
      for (const M of CBZ.metroCities) {
        if (_maps.length >= FC.max) break;
        try { const m = MG.farMap(M.plan, { defer: true }); if (m) { m.id = M.id; _maps.push(m); } } catch (e) { console.error("[metro far map] " + M.id, e); }
      }
      // THE MAPS PAINT INTO THE ATLAS. Each city's map used to paint into its
      // own array (7 of them, 11 MB at the phone boot) and be copied into the
      // atlas at the end, both alive at once. Their sizes are known before a
      // texel is painted, so the atlas is packed now and every map paints its
      // own rect of it: the same texels, one array.
      try { _atlas = packAtlas(_maps); } catch (e) { console.error("[metro far map atlas]", e); _maps = []; }
      return;
    }
    const end = performance.now() + MAP_BUDGET_MS;
    while (_mapI < _maps.length && performance.now() < end) {
      if (_maps[_mapI].step(end - performance.now())) _mapI++;
    }
    if (_mapI < _maps.length) return;
    _mapsDone = true;
    try { if (_atlas) packFarMaps(_atlas, FC.uniforms); } catch (e) { console.error("[metro far map atlas]", e); }
    _maps = null; _atlas = null;
  }
  // guillotine-pack the maps (power-of-two each, largest first) into the
  // smallest power-of-two atlas that holds them; every city gets its world
  // rect and its atlas rect
  function packInto(order, AW, AH) {
    const free = [{ x: 0, y: 0, w: AW, h: AH }];
    for (const m of order) {
      let bi = -1;
      for (let i = 0; i < free.length; i++) {
        const f = free[i];
        if (f.w >= m.w && f.h >= m.h && (bi < 0 || f.w * f.h < free[bi].w * free[bi].h)) bi = i;
      }
      if (bi < 0) return false;
      const f = free.splice(bi, 1)[0];
      m.ax = f.x; m.ay = f.y;
      if (f.w - m.w > 0) free.push({ x: f.x + m.w, y: f.y, w: f.w - m.w, h: m.h });
      if (f.h - m.h > 0) free.push({ x: f.x, y: f.y + m.h, w: f.w, h: f.h - m.h });
    }
    return true;
  }
  // the atlas for maps not painted yet: packed, allocated, every map bound to its rect
  function packAtlas(maps) {
    const order = maps.slice().sort(function (a, b) { return b.w * b.h - a.w * a.h; });
    let AW = 256, AH = 256;
    while (!packInto(order, AW, AH)) { if (AW <= AH) AW *= 2; else AH *= 2; }
    /* WebGL2 mips any height: the atlas is cut down to the 256-row band its
       maps reach (the city's seven: 2.9 M texels went in a 2048x2048 square,
       16 MB here and 21 MB on the GPU; 2048x1536 holds them). Every map is a
       power of two at an offset that is a multiple of its own size, so each
       samples the texels it did at every mip level. WebGL1: the square. */
    const R = CBZ.renderer;
    if (R && R.capabilities && R.capabilities.isWebGL2) {
      let h = AH;
      while (h - 256 >= 256 && packInto(order, AW, h - 256)) h -= 256;
      AH = h;
      packInto(order, AW, AH);        // (a failed trial left some rects moved: lay them out again)
    }
    const data = new Uint8Array(AW * AH * 4);
    for (const m of order) m.bind(data, AW, m.ax, m.ay);
    _audit.farMapRects = order.map(function (m) { return m.w + "x" + m.h; }).join(" ") + " in " + AW + "x" + AH;
    return { order: order, AW: AW, AH: AH, data: data };
  }
  function packFarMaps(A, U) {
    const order = A.order, AW = A.AW, AH = A.AH, data = A.data;
    const tex = new THREE.DataTexture(data, AW, AH, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = CBZ.renderer && CBZ.renderer.capabilities && CBZ.renderer.capabilities.getMaxAnisotropy ? Math.min(8, CBZ.renderer.capabilities.getMaxAnisotropy()) : 1;
    tex.needsUpdate = true;
    // painted once: its pixels live on the GPU, not twice (49 MB of JS
    // retained after a drive, memscope). A lost context reloads the page.
    tex.onUpdate = function () { CBZ.packImage?.(tex); };
    order.forEach(function (m, i) {
      if (!i) U.uGndCityR.value[0].cbzOnce = U.uGndCityA.value[0].cbzOnce = true;      // (sent to each program once a picture: tools/three/build.mjs)
      U.uGndCityR.value[i].set(m.x0, m.z0, 1 / (m.w * m.cell), 1 / (m.h * m.cell));
      U.uGndCityA.value[i].set(m.ax / AW, m.ay / AH, m.w / AW, m.h / AH);
    });
    U.uGndCity.value = tex;
    U.uGndCityN.value = order.length;
    _audit.farMapMB = +(AW * AH * 4 * 4 / 3 / 1048576).toFixed(1);
    _audit.farMapMs = Math.round(order.reduce(function (s, m) { return s + m.ms; }, 0));
  }

  CBZ.onAlways && CBZ.onAlways(58, function (dt) {
    const g = CBZ.game;
    if (!g || g.mode !== "city") return;
    rampTiles(dt);
    builtFrame(dt);
    if (!STREAMED.length && !BUILT.M) { builtSweep(); return; }
    if (_cur || _pending.length) {
      const P0 = CBZ.player;
      const movingFast = !!(P0 && (P0.driving || P0._aircraft || Math.abs(P0.speed || 0) > 4.5));
      pump(P0 && P0._aircraft ? 0.9 : (movingFast ? 0.8 : BUDGET_MS), +dt || 0.016);
    }
    else if (!_mapsDone && !((CBZ.stepLoad && CBZ.stepLoad() >= 1) || CBZ.frameWorkMs > 18)) farMapPump();
    const now = performance.now();
    if (now - _lastSweep < (CBZ.openingShot ? 60 : _MOB_METRO ? 450 : 350)) return;
    _lastSweep = now;
    builtSweep();
    const cam = CBZ.camera, P = CBZ.player;
    const x = cam ? cam.position.x : (P ? P.x : 0), z = cam ? cam.position.z : (P ? P.z : 0);
    const alt = cam ? cam.position.y : 2;
    const air = alt > 120 && (_PHONE_METRO ? CBZ.aloft(24) : CBZ.sight().airborne);
    _cx = x; _cz = z;
    // Camera horizontal forward vector so ahead tiles & facade cells always build first
    let fwdX = 0, fwdZ = 0;
    const cm = cam && cam.matrixWorld && cam.matrixWorld.elements;
    if (cm) {
      const fx = -cm[8], fz = -cm[10], fl = Math.hypot(fx, fz);
      if (fl > 1e-4) { fwdX = fx / fl; fwdZ = fz / fl; }
    }
    const prioOf = function (rect, d) {
      if (!fwdX && !fwdZ) return d;
      const vx = (rect.x0 + rect.x1) * 0.5 - x, vz = (rect.z0 + rect.z1) * 0.5 - z;
      const vl = Math.hypot(vx, vz) || 1;
      const dot = (vx * fwdX + vz * fwdZ) / vl;
      return dot >= 0 ? d * (1 - 0.45 * dot) : d + 300 * (-dot);
    };
    // THE NEAR RADIUS is a detail distance (the street fog still sets it:
    // inside it the near tile's awnings, AC boxes and stoops are over a
    // pixel). THE VIEW RADIUS is where the city's own haze completes.
    const fog = CBZ.scene && CBZ.scene.fog;
    const fogFar = (fog && fog.far) || CBZ.cityFogFar || 1400;
    const SEE = fogFar + 60;
    // Scale near street-level tile build radius with altitude: above 260 m the
    // player sees the real far HLOD skylines out to 14 km with zero need to churn
    // street curbs/sidewalks/colliders below fighter-jet wings.
    const airBR = alt > (_PHONE_METRO ? 160 : 260) ? 0 : (_PHONE_METRO ? 500 : 1200);
    const BR = air ? airBR : Math.min(BUILD_R, _PHONE_METRO ? (SEE + 40) : (_MOB_METRO ? (SEE + 200) : Math.min(BUILD_R, SEE + 450)));
    const DR = _PHONE_METRO ? Math.max(BR + 160, air ? (alt > 240 ? 750 : DROP_R_AIR) : DROP_R) : Math.max(BR + 600, air ? (alt > 450 ? 1400 : 2200) : DROP_R);
    _showR = Math.max(400, BR + 150);
    SWAP_U.value = _showR;
    _viewR = Math.min(VIEW_MAX, fogFar / HAZE_SCALE);
    // high up the aerial melt (core/renderer.js) completes the fog at
    // fog.far on true depth: past it a tile is pure fog colour, not drawn
    if (alt > 900) _viewR = Math.min(_viewR, fogFar + 100);
    const treeSee = Math.min(SEE, _MOB_METRO ? 900 : 1850);
    const treeCast = alt < 220;
    let reach = 0;
    for (const M of STREAMED) {
      if (!M.group || M.built) continue;
      const F = M.plan.stats.footprint;
      const dc = rectDist({ x0: F.minX, z0: F.minZ, x1: F.maxX, z1: F.maxZ }, x, z);
      const on = dc < _viewR;
      if (M.group.visible !== on) M.group.visible = on;
      if (M.early && !CBZ.cardUp) {
        if (!M.skinning && dc < _viewR + 400) { M.skinning = true; CBZ.farStand.later(M.skin()); }
        if (!M.planting && dc < Math.max(SEE, 900) + 250) { M.planting = true; CBZ.farStand.later(M.plant()); }
        // (what the haze has closed over, and what a city out of reach left on the card)
        for (const t of M.tiles) if (t.fab && t.fab.farBuilt && !t.fabBuilt && rectDist(t, x, z) > _viewR * 1.15 + 300 && CBZ.metroFabric.disposeFar(t.fab)) { t.farEmpty = false; t.arrU = null; }
      }
      // Street trees (4 m tall) are sub-pixel past 1.85 km and farCityMap already
      // paints every park/lawn green; test 3D slant distance so flying at 1.75 km
      // doesn't draw 4.5M tris of Karvel/Kingsport/Goldspire street trees.
      const treesOn = Math.hypot(dc, Math.max(0, alt - 40)) < treeSee;
      for (const tp of M.trees || []) {
        if (tp.visible !== treesOn) tp.visible = treesOn;
        if (tp.isInstancedMesh && tp.castShadow !== treeCast && tp.userData && tp.userData.vegetationLayer === "metro") tp.castShadow = treeCast;
      }
      if (!on) continue;
      for (const t of M.tiles) {
        showTile(t, x, z);
        if (rectDist(t, x, z) < _viewR) reach = Math.max(reach, rectFar(t, x, z));
      }
    }
    // the camera's far plane must reach the farthest tile in view
    CBZ.metroViewFar = reach > 0 && !(CBZ.CONFIG && CBZ.CONFIG.METRO_VIEW_FAR === false) ? Math.min(_viewR, reach) + 60 : 0;
    _pending.length = 0;
    // STREAMING AHEAD (core/sight.js): a tile is wanted by its distance from
    // the camera OR from where the body will be in 6 s, so the near tile is
    // built before the camera arrives, at any speed, in a car or a plane
    const AH = CBZ.sightAhead ? CBZ.sightAhead(6) : null;
    const ahead = !!(AH && AH.lead > 20);
    const want = [], wantFar = [], farFirst = [];
    for (const M of STREAMED) {
      if (!M.group || !M.tiles) continue;
      if (M.built) {
        // the built world's far copies: every tile within the eye's reach
        for (const t of M.tiles) {
          const d = rectDist(t, x, z);
          // (all of them in a world that has only these, Frontier: 27 tiles, 0.3 MB and 60 ms of processor in all.
          // They were begun when one was near enough to see them, and at take-off that is eight at once, in view)
          if (t.fab && (!t.fab.farBuilt || t.fab.stale) && (d < BUILT.reach || STREAMED.length === 1)) farFirst.push({ M: M, t: t, d: d - 1e6 });
        }
        continue;
      }
      for (const t of M.tiles) {
        const d0 = rectDist(t, x, z);
        const d = ahead ? Math.min(d0, rectDist(t, AH.x, AH.z)) : d0;
        if (!t.built && d < BR) want.push({ M: M, t: t, d: prioOf(t, d) });
        // a near tile is let go only once its far tile can stand in
        else if ((t.gndBuilt || t.fabBuilt) && d > DR && (!t.fab || t.fab.farBuilt)) dropTile(M, t);
        // (a computer keeps all of them, 15 MB: whoever looks up from the card, or out of a plane, finds every city standing)
        if (t.fab && !t.fab.farBuilt && (!_MOB_METRO || d0 < _viewR || t.fabBuilt || d < BR)) (d < BR ? farFirst : wantFar).push({ M: M, t: t, d: prioOf(t, d) });
      }
    }
    want.sort(function (a, b) { return a.d - b.d; });
    wantFar.sort(function (a, b) { return a.d - b.d; });
    farFirst.sort(function (a, b) { return a.d - b.d; });
    // THE COPY FIRST: a tile about to be wanted near gets its far form before
    // its near work, so while it loads its own simplified copy stands there
    for (const w of farFirst) _pending.push({ M: w.M, t: w.t, part: "far" });
    // Nearby tiles (<900 m) build first, then nearby facade dressing (kitNear)
    // so driving fast never starves street-front facades behind 2 km tiles.
    const wantClose = [], wantMid = [];
    for (const w of want) (w.d < 900 ? wantClose : wantMid).push(w);
    for (const w of wantClose) {
      if (!w.t.gndBuilt && (w.M.ground || !w.M.early)) _pending.push({ M: w.M, t: w.t, part: "gnd" });
      if (!w.t.fabBuilt) _pending.push({ M: w.M, t: w.t, part: "fab" });
    }
    // ---- facade cells: the close levels go before distant tiles & skyline,
    //      the rest after it
    const kitNear = [], kitFar = [];
    const kitOn = !!(CBZ.metroFabric && CBZ.metroFabric.disposeKit) && !(CBZ.CONFIG && CBZ.CONFIG.METRO_FACADES === false);
    // the camera's height over the lots (GY 0.16): a cell under a flying
    // camera is as far as the height, and a cell is rebuilt when the eye
    // climbs or drops more than its slack (the kit's height bound)
    const eyeH = Math.max(0, alt - 0.16);
    const SG = CBZ.sight ? CBZ.sight() : null;
    let effKitR = KIT_R, effKitDrop = KIT_DROP;
    if (((SG && SG.airborne) || air) && eyeH > 120) {
      effKitR = Math.min(effKitR, Math.max(80, _showR - 40));
      effKitDrop = Math.min(effKitDrop, Math.max(effKitR + 20, _showR - 15));
    }
    _kitWant = effKitR;
    for (const M of STREAMED) {
      const cells = M.fabric && M.fabric.kit;
      if (!cells || !cells.length) continue;
      const Fp = M.plan.stats.footprint;
      const far = !kitOn || !M.group || !M.group.visible || rectDist({ x0: Fp.minX, z0: Fp.minZ, x1: Fp.maxX, z1: Fp.maxZ }, x, z) > effKitDrop + 200;
      if (far && !M.kitLive) continue;
      let live = 0;
      for (const c of cells) {
        const dh = rectDist(c, x, z), d = eyeH > 40 ? Math.hypot(dh, eyeH - 40) : dh;
        if (far || d > effKitDrop) {
          if (c.built || (_cur && _cur.t === c)) kitDrop(c);
          continue;
        }
        if (c.built || d < effKitR) live++;
        if (c.signs) CBZ.metroFabric.kitSigns(c, x, z);
        if (d >= effKitR) continue;
        const lod = kitLevel(c, d);
        const a = c.built ? c.anchor : null;
        // (kitDirty: a building in it was promoted or restored, metro_promote.js)
        const moved = !!(a && Math.abs(alt - a.y) > a.slack) || !!c.kitDirty;
        if (c.built && c.lodBuilt === lod && !moved) continue;
        const job = { M: M, t: c, part: "kit", lod: lod, rebuild: moved, d: prioOf(c, d), anchor: { y: alt, slack: Math.max(15, 0.3 * eyeH) } };
        (lod <= 1 ? kitNear : kitFar).push(job);
      }
      M.kitLive = live;
    }
    kitNear.sort(function (a, b) { return a.d - b.d; });
    kitFar.sort(function (a, b) { return a.d - b.d; });
    for (const j of kitNear) _pending.push(j);
    for (const w of wantMid) {
      if (!w.t.gndBuilt && (w.M.ground || !w.M.early)) _pending.push({ M: w.M, t: w.t, part: "gnd" });
      if (!w.t.fabBuilt) _pending.push({ M: w.M, t: w.t, part: "fab" });
    }
    for (const w of wantFar) _pending.push({ M: w.M, t: w.t, part: "far" });
    for (const j of kitFar) _pending.push(j);
  });

  /* THE GPU WAS LOST (systems/glcontext.js, webglcontextrestored). The far
     tiles and facade cells keep no CPU copy (metro_fabric.js FREE_FAR), so
     three cannot re-upload them: every built level is dropped and the sweep
     above rebuilds what is in view, nearest first, like a first visit. */
  CBZ.metroGpuLost = function () {
    for (const M of STREAMED) {
      if (!M.tiles) continue;
      for (const t of M.tiles) {
        if (t.gndBuilt || t.fabBuilt) { try { dropTile(M, t); } catch (e) {} }
        if (t.fab) t.fab.farBuilt = false;
      }
      for (const c of (M.fabric && M.fabric.kit) || []) if (c.built) { try { kitDrop(c); } catch (e) {} }
    }
    _pending.length = 0; _cur = null;
  };

  /* ==================================================================
     BUILT — THE FAR FORM OF EVERY BUILDING THAT IS NOT A METRO PLAN'S.

     Owner + research (2026-10-12): far versions must be "a faithful
     simplified copy of THAT exact object, never a generic stand-in", and
     the painted far boxes (core/farcull.js, removed) were hated. The metro
     tile HLOD is the right model, so every other building joins it: a
     PLAN of fabric buildings (one per shell: its footprint, its height in
     its own storeys, its parapet, a headhouse, its wall colour, its window
     rhythm, standing on its own ground) tiled 800 m and written by
     metro_fabric.js's far writer, one draw a tile, kept on the GPU only.

     WHERE THE BUILDINGS COME FROM (data, never a builder run):
       shells   every cityMakeBuilding there is (root.userData.shells): the
                exact numbers, colour and window pattern;
       plans    the towns and mini-cities a streamed boot skipped, planned
                by their own code without building anything (towngen.js
                CBZ.planTown: same lots, same picks, same storeys, the colour
                buildings.js will paint): the plans of THIS world's builders
                (builtPlans below), and the annex's own (city.annex.farPlan);
       replay   the slice manifest's measured records of any other builder
                the boot skipped (city/worldmap.js, CBZ.farReplay);
       lots     the lot records of shells not built yet (the streamed
                apartment blocks carry their footprint, height and colour).
     One record per building (4 m grid, first source wins). A shell nobody
     planned joins its tile when it appears and the tile is rewritten.

     WHEN THE COPY SHOWS. Each vertex carries its building's index; a small
     texture holds each building's `ready` (core/sight.js readyMap): 1 while
     its shell is in the scene, 0 while it is not (queued, parked, freed).
     The copy is the core/sight.js "far" form with that ready: past the
     swap it is whole, inside it only while the shell is missing, and when
     the shell arrives the copy dissolves off it over half a second (the
     copy wins a tie with the shell's coplanar walls, so the dissolve
     reveals the shell rather than z-fighting it). A demolished lot's copy
     is gone. Fog: the shell's own (not the metro's scaled haze), and the
     shell's colours as its Lambert material sends them (MF_RAW).
  ================================================================== */
  const BUILT = {
    M: null, arena: null, P: null, prep: null, group: null, mat: null, recs: [], grid: new Map(),
    tex: null, data: null, W: 256, H: 0, mapU: { value: null }, sizeU: { value: null }, dirty: false,
    linked: new WeakMap(), lotsN: -1, reach: 1400, ramp: new Set(), covered: new WeakMap(), byKey: new Map(),
    evicted: [],
    src: { shells: 0, plans: 0, replay: 0, lots: 0, late: 0 }, tries: 0,
  };
  const BUILT_READY_S = 1.2;
  /* A PLACE GOES THE WAY IT CAME. What the streamer is about to put away gives its houses back to their far copies first, over
     the same 1.2 s, and is taken out when the copies stand (core/citystream.js takeOut asks ten times a second; a question
     that is not asked again for LEAVE_MS was taken back). -> the records under these objects; still(recs): any not yet given up */
  const LEAVE_MS = 700;
  CBZ.metroBuiltUnder = function (objs) {
    const out = [];
    if (BUILT.M) for (const it of objs || []) if (it && it.o) it.o.traverse(function (c) {
      const ud = c.userData, tops = ud && ud._batchTops;
      for (const q of tops && tops.length ? tops : [(ud && ud._batchTop) || c]) { const rec = BUILT.covered.get(q); if (rec && !rec.gone && rec.ready > 0 && out.indexOf(rec) < 0) out.push(rec); }
    });
    return out;
  };
  CBZ.metroBuiltLeave = function (recs) {
    let still = false; const now = performance.now();
    for (const rec of recs) { if (rec.gone || rec.ready <= 0) continue; rec.leave = now; BUILT.ramp.add(rec); still = true; }
    return still;
  };
  /* THE SHELL HAS COME: ITS COPY DISSOLVES OFF IT. Every hook below set `ready` to 1 in the same picture, so nothing ever
     ran up in BUILT.ramp and a tower changed its face at once (the East Annex from the quay: 2,710 of 82,000 points in one
     step). The copy wins the tie with the wall behind it (`cover`), so it is taken away point by point and nothing fights. At once
     only where nobody sees it: behind the card and off the game. */
  function builtArrive(rec) {
    if (rec.ready >= 1 && !rec.leave) return;
    if (rec.leave) { if (performance.now() - rec.leave < LEAVE_MS) return; rec.leave = 0; if (rec.ready >= 1) return; }      // (he turned back: it stays after all)
    const g = CBZ.game;
    if (CBZ.openingShot || !g || g.state !== "playing") { rec.ready = 1; BUILT.ramp.delete(rec); texel(rec); }
    else BUILT.ramp.add(rec);
  }
  function builtReset(keepEvicted) {
    try { if (BUILT.group && BUILT.group.parent) BUILT.group.parent.remove(BUILT.group); } catch (e) {}
    if (BUILT.tex) { try { BUILT.tex.dispose(); } catch (e) {} }
    const i = STREAMED.indexOf(BUILT.M); if (i >= 0) STREAMED.splice(i, 1);
    BUILT.M = BUILT.arena = BUILT.P = BUILT.prep = BUILT.group = BUILT.tex = BUILT.data = null;
    BUILT.recs = []; BUILT.grid.clear(); BUILT.ramp.clear(); BUILT.covered = new WeakMap(); BUILT.byKey.clear();
    if (!keepEvicted) BUILT.evicted.length = 0;
    BUILT.linked = new WeakMap(); BUILT.lotsN = -1; BUILT.H = 0; BUILT.tries = 0;
    BUILT.src = { shells: 0, plans: 0, replay: 0, lots: 0, late: 0 };
  }
  function bgk(ix, iz) { return ix + "," + iz; }
  function builtFind(x, z) {
    const ix = Math.round(x / 4), iz = Math.round(z / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const r = BUILT.grid.get(bgk(ix + a, iz + b));
      if (r && Math.abs(r.x - x) < 3 && Math.abs(r.z - z) < 3) return r;
    }
    return null;
  }
  function builtOverlap(e, x, z, w, d) {
    if (!e || e.held || e.gone || !(e.w > 0) || !(e.d > 0)) return false;
    return Math.abs(e.x - x) < (e.w + w) * 0.5 - 0.8 && Math.abs(e.z - z) < (e.d + d) * 0.5 - 0.8;
  }
  function sizeMatch35(e, bw, bd) {
    if (!(e.w > 0) || !(e.d > 0) || !(bw > 0) || !(bd > 0)) return false;
    return Math.abs(e.w - bw) <= Math.max(e.w, bw) * 0.35 && Math.abs(e.d - bd) <= Math.max(e.d, bd) * 0.35;
  }
  function builtFindOverlap(x, z, w, d, opts) {
    const bw = opts && opts.matchW, bd = opts && opts.matchD, skip = opts && opts.skip;
    let best = null, bestD = Infinity;
    for (let i = 0; i < BUILT.recs.length; i++) {
      const e = BUILT.recs[i];
      if (e === skip || e.grp || !builtOverlap(e, x, z, w, d)) continue;
      if (bw != null && bd != null && !sizeMatch35(e, bw, bd)) continue;
      const dist = Math.hypot(e.x - x, e.z - z);
      if (dist < bestD) { bestD = dist; best = e; }
    }
    return best;
  }
  function isEvicted(x, z, w, d) {
    for (let i = 0; i < BUILT.evicted.length; i++) {
      const ev = BUILT.evicted[i];
      if (Math.abs(ev.x - x) < (ev.w + w) * 0.5 - 0.8 && Math.abs(ev.z - z) < (ev.d + d) * 0.5 - 0.8) return true;
    }
    return false;
  }
  function hexOf(c, dflt) {
    if (c && c.isColor) return c.getHex();
    if (typeof c === "number" && isFinite(c)) return c & 0xffffff;
    if (typeof c === "string" && THREE) { try { return new THREE.Color(c).getHex(); } catch (e) {} }
    return dflt == null ? 0x8a8a86 : dflt;
  }
  /* A SHELL THAT WEARS A GRAMMAR (city/facade_kit.js) HAS THAT GRAMMAR'S WALLS. More glass than wall used to mean a curtain
     wall, whatever stood there, and the annex's two deco towers (dark piers, windows 0.6 of the width) had far copies that
     were one mirror of the white sky. A curtain wall is what is built as one; the rest is a wall with windows in it, as wide
     and as tall as its own. Glass over width, and metres from window to window, of each kind of window (facade_openings
     STYLES), where the shell itself has not been measured: */
  const RHYTHM = { deco: [0.62, 2.7], loft: [0.5, 4.2], sash: [0.34, 2.8], house: [0.29, 3.0], civic: [0.36, 3.0], industrial: [0.5, 3.4],
    deep: [0.5, 3.0], lancet: [0.25, 3.0], security: [0.2, 3.0] };
  const WALLS = { brick: "brick", masonry: "brick", stone: "stone", adobe: "stucco", timber: "stucco", concrete: "stucco", steel: "stucco" };
  function wallsOf(r) {
    const def = r.style && CBZ.facadeDef ? CBZ.facadeDef(r.style) : null;
    if (!def) return null;
    if (def.structure === "glassbox") return { style: "glass", bay: 0, vbits: 0 };
    const FO = CBZ.facadeOpenings, st = Math.max(1, Math.round(r.storeys || 1));
    const rhythm = FO && FO.styleFor ? FO.styleFor(def, st) : "sash";
    let W = RHYTHM[rhythm] || [0.6, 3.0], tall = 0.55;
    let g = 0, b = 0, c = 0, t = 0;
    for (const q of (r.pattern && r.pattern.faces) || []) if (q && q.n > 0) { g += +q.frac || 0; b += q.n; t += (q.head || 0) - (q.sill || 0); c++; }
    if (c) { W = [g / c, Math.max(1.2, Math.min(8, (r.w + r.d) * c / 2 / b))]; if (t > 0) tall = t / c / (r.fh > 2.4 && r.fh < 8 ? r.fh : 3.2); }
    // (metro_fabric's window: bits 0-1 narrow, wide, bits 2-3 tall, squat)
    return { style: WALLS[def.structure] || "stucco", rhythm: rhythm, bay: W[1], vbits: (W[0] < 0.34 ? 1 : W[0] > 0.47 ? 2 : 0) | (tall > 0.62 ? 4 : tall < 0.48 ? 8 : 0) };
  }
  function wearWalls(f, r) {
    const k = wallsOf(r);
    if (!k) return f;
    f.v.rhythm = k.rhythm;
    if (f.type === "house") { f.houseMode = f.v.houseMode = k.style === "brick" ? "brick" : f.houseMode; return f; }
    f.style = k.style; if (k.bay) f.v.bay = k.bay; f.v.vbits = (f.v.vbits & 32) | k.vbits;
    return f;
  }
  /* A PLAN KNOWS THE PAINT ITS CALLER ASKED FOR, NOT WHAT THE STREET PUTS OVER IT: `r.look()` (city/buildings.js cityShellSkin)
     says so, half a millisecond a building, and is asked when the copy is drawn, not when the world is made. */
  /* WHAT MAKES ONE KNOW IT FROM AFAR: its gable, its false front, its tower, its porch, measured off the real one once
     (tools/far-roofs.mjs, tools/far-downtown.mjs). [wide, deep, high, parapet, solids, panes, paint]; a building that has changed since is not that one. */
  function roofOf(f) {
    const T = CBZ.farRoofs, X = Math.round(f.x), Z = Math.round(f.z);
    if (T) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {       // (half a metre rounds either way)
      const q = T[(X + a) + "," + (Z + b)];
      if (!q || Math.abs(q[0] - f.w) > 0.3 || Math.abs(q[1] - f.d) > 0.3 || Math.abs(q[2] - f.h) > 0.3) continue;
      // (panes, then paint; 0 for what it has none of)
      f.over = q[4]; f.v.par = q[3]; if (q[5] && !f.v.sides) panesOn(f, q[5]); f.paint = q[6] || null; return;
    }
  }
  /* ITS WINDOWS AS THEY ARE (city/facade_openings.js FO.panes says which number is which): how many to a storey on each side, how wide and
     high, where there are none. A copy used to deal itself a row of narrow dark ones on every side. The glass of a copy is its shell's,
     so its colour's three bytes carry the opening instead (city/metro_fabric.js MF_RAW reads them so). */
  function panesOn(f, q) {
    f.v.sides = [q[1], q[3], q[0], q[2]];                      // (the fabric counts its sides +z +x -z -x)
    f.v.tint = q[7] | 0; f.v.rx = +q[8] || 0; f.v.rz = +q[9] || 0;
    f.glass = opening(q[4], q[5], q[6]);
    f.v.door = q[10] >= 0 ? [2, 0, 3, 1][q[10]] : -1; if (q[11] >= 0) { f.shop = true; f.v.awn = q[11]; }
    if (q[12] > 2) f.fh = q[12];
  }
  function opening(share, sill, head) {
    const c = function (v) { return Math.max(0, Math.min(255, Math.round(v * 2.55))); };
    return (c(share) << 16) | (c(sill) << 8) | c(head);
  }
  /* A ROOF OF ITS OWN AND NO LINE FOR IT is said, once a house: City Hall stood a plain block from two hundred metres on, its dome gone, and
     nobody was told (the tool that wrote the lines had raised it without its crown). Asked when the real one arrives. */
  const roofSaid = new Set();
  function roofKnown(b, rec) {
    if (!CBZ.farRoofs || !b || !b.group || !rec || !rec.fab || rec.fab.over && !b.roofCrowned) return;
    const roof = b.roofKind || b.roof || "flat", body = b.h + (b.parapetH || 0);
    let top = body; for (const q of b.crownBoxes || []) top = Math.max(top, q[3]);
    if (b.roofCrowned && THREE) { try { top = Math.max(top, new THREE.Box3().setFromObject(b.group).max.y - (b.group.position.y || 0)); } catch (e) {} }
    let far = rec.fab.over ? body : 0; for (const q of rec.fab.over || []) far = Math.max(far, q[6]);
    if (rec.fab.over ? top - far < 1.5 : top - body < 1.5 && (roof === "flat" || !b.isHouse)) return;
    const key = Math.round(b.ox) + "," + Math.round(b.oz);
    if (roofSaid.has(key) || CBZ.govShells && CBZ.govShells().some(function (q) { return q.b === b || q.b && q.b.group === b.group; })) return;      // (a seat of government: city/far_things.js)
    roofSaid.add(key);
    console.warn("[far roofs] the house at " + key + " (" + [b.w, b.d, b.h].map(function (v) { return Math.round(v * 10) / 10; }).join(" x ") + ", " + top.toFixed(0) + " m to its top) " +
      (rec.fab.over ? "is " + (top - far).toFixed(0) + " m lower from afar" : "has no line") + ": node tools/far-roofs.mjs " + (CBZ.FRONTIER ? "frontier" : "city"));
  }
  function fabricOf(r) {
    const f = wearWalls(fabricPlain(r), r);
    f.real = true;                                             // (a real building's copy: nothing of it is dealt by chance)
    const FO = CBZ.facadeOpenings, q = r.pattern && FO && FO.panes ? FO.panes({ facadePattern: r.pattern, ox: r.x, oz: r.z, roofCx: r.roofX, roofCz: r.roofZ, localDoor: r.into, shopTint: r.grp && r.grp.userData ? r.grp.userData.shopTint : null }) : null;
    if (q) panesOn(f, q); else { const W = RHYTHM[f.v.rhythm] || RHYTHM.sash; f.glass = opening(W[0] * 100, 28, f.style === "glass" ? 96 : 80); }
    roofOf(f);
    if (typeof r.look === "function") f.look = function () {
      f.look = null;
      let k = null; try { k = r.look(); } catch (e) { k = null; }
      if (!k) return;
      f.wall = k.hex; r.style = k.style; wearWalls(f, r);
    };
    return f;
  }
  /* one building as a fabric plan building: the shell's own numbers. The
     window rhythm is the shell's (FO.pattern: openings per storey per face,
     their glazed share), else the street's usual punched bay */
  function fabricPlain(r) {
    const fh = r.fh > 2.4 && r.fh < 8 ? r.fh : 3.2;
    const st = Math.max(1, r.storeys > 0 ? Math.round(r.storeys) : Math.round(r.h / fh));
    const h = r.h > 1 ? r.h : st * fh;
    let bay = 3.4, glaze = 0.45;
    const Pt = r.pattern;
    if (Pt && Pt.faces) {
      let bs = 0, gs = 0, c = 0;
      for (let k = 0; k < 4; k++) {
        const q = Pt.faces[k];
        if (!q || !(q.n > 0)) continue;
        bs += (k < 2 ? r.w : r.d) / q.n; gs += +q.frac || 0; c++;
      }
      if (c) { bay = Math.max(1.2, Math.min(8, bs / c)); glaze = gs / c; }
    }
    const roof = r.roof || r.roofKind || "flat";
    if (r.isHouse || roof === "gable" || roof === "hip") {
      const houseMode = r.masonry ? "brick" : "wood";
      return {
        type: "house",
        x: r.x, z: r.z, y: r.y || 0, w: r.w, d: r.d, h: h, st: st, fh: fh,
        style: r.style || (r.masonry ? "brick" : "house"),
        wall: hexOf(r.color), glass: 0x46505a, roof: r.roof || r.roofKind || "gable", uniform: true,
        houseMode: houseMode, trim: 0xd8d5ce,
        v: { bay: bay, par: r.par > 0.2 && r.par < 3 ? r.par : 0.9, vbits: r.isHouse || r.lived ? 32 : 0, houseMode: houseMode, trim: 0xd8d5ce },      // (32: somebody lives here, city/metro_fabric.js livedIn)
      };
    }
    const style = r.masonry ? (r.facade === "civic" || r.facade === "fortified" ? "stone" : "brick")
      : (glaze >= 0.55 ? "glass" : "concrete");
    return {
      type: (r.facade === "office" || r.facade === "retail") && st >= 4 ? "office" : "apt",
      x: r.x, z: r.z, y: r.y || 0, w: r.w, d: r.d, h: h, st: st, fh: fh,
      style: style, wall: hexOf(r.color), glass: 0x46505a, roof: roof === "mansard" ? "mansard" : "flat", uniform: true, bare: true,
      v: { bay: bay, par: r.par > 0.2 && r.par < 3 ? r.par : 0.9, vbits: r.lived ? 32 : 0 },      // (its type says only that it is no tall office; its lot says whether it is flats)
    };
  }
  // a record into the set, unless the place already has one (first wins)
  function builtPut(r, src) {
    if (!(r.w > 1 && r.d > 1) || !(r.h > 1 || r.storeys > 0) || !isFinite(r.x) || !isFinite(r.z)) return null;
    if (builtFind(r.x, r.z)) return null;
    const rec = { x: r.x, z: r.z, w: r.w, d: r.d, grp: r.grp || null, lot: r.lot || null, ready: 0, gone: false, slot: BUILT.recs.length, fab: fabricOf(r) };
    BUILT.recs.push(rec);
    BUILT.grid.set(bgk(Math.round(r.x / 4), Math.round(r.z / 4)), rec);
    if (rec.grp) BUILT.covered.set(rec.grp, rec);
    BUILT.src[src]++;
    return rec;
  }
  /* A SEAT OF GOVERNMENT BRINGS ITS OWN ROOF (city/far_things.js: the hip, the pediment, the chimneys, the dome). Its shell says "gable" all the
     same, and the White House stood across the road with a barn's roof over its own until you were 280 m off. Its copy is the walls. */
  function seat(b) { try { return !!(CBZ.govShells && CBZ.govShells().some(function (q) { return q.b === b || q.b && q.b.group === b.group; })); } catch (e) { return false; } }
  function shellRec(b, lot) {
    const g = b.group, st = !lot && seat(b);
    return { x: Number.isFinite(b.ox) ? b.ox : (lot ? +lot.cx : NaN), z: Number.isFinite(b.oz) ? b.oz : (lot ? +lot.cz : NaN),
      y: g && g.position ? g.position.y : 0, w: +b.w, d: +b.d, h: +b.h, storeys: b.storeys, fh: b.FH,
      color: b.skin && b.skin.mean != null ? b.skin.mean : b.skin && b.skin.hex != null ? b.skin.hex : b.wallColor, facade: b.facade, masonry: !!b.masonry, pattern: b.facadePattern, roofX: b.roofCx, roofZ: b.roofCz, into: b.localDoor, par: b.parapetH, grp: g, lot: lot || null,
      isHouse: !!b.isHouse && !st, lived: livedIn(b, lot), roof: st ? "flat" : b.roofKind || b.roof || null, style: b.dressStyle || b.style || null };
  }
  // a house or a block of flats: its lot has a home in it. (Not sure: no.)
  function livedIn(b, lot) { return !!(b.home || lot && lot.building && lot.building.home); }
  // Use the same distant shell as the streamed world until the full house loads.
  CBZ.cityParcelPortrait = function(lot) {
    const b=lot && lot.building;
    if (!b || !BUILT.P || !CBZ.metroFabric?.housePortrait) return null;
    const rec=builtFind(b.x ?? lot.cx,b.z ?? lot.cz);
    return rec && rec.lot===lot && !rec.gone ? CBZ.metroFabric.housePortrait(BUILT.P,rec.slot) : null;
  };
  function arenaLots(A) {
    let lots = A.lots || [];
    if (A.annex && Array.isArray(A.annex.lots) && A.annex.lots.length) lots = lots.concat(A.annex.lots);
    return lots;
  }
  // the ready texture: r = ready, g = gone; one texel per building
  function builtTexture(n) {
    const cap = Math.max(256, Math.ceil(n * 1.25));
    const H = Math.ceil(cap / BUILT.W);
    if (BUILT.tex && H <= BUILT.H) return;
    const data = new Uint8Array(BUILT.W * H * 4);
    if (BUILT.data) data.set(BUILT.data.subarray(0, Math.min(BUILT.data.length, data.length)));
    const tex = new THREE.DataTexture(data, BUILT.W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    if (BUILT.tex) BUILT.tex.dispose();
    BUILT.tex = tex; BUILT.data = data; BUILT.H = H;
    BUILT.mapU.value = tex;
    if (!BUILT.sizeU.value) BUILT.sizeU.value = new THREE.Vector2();
    BUILT.sizeU.value.set(BUILT.W, H);
  }
  function texel(rec) {
    const o = rec.slot * 4, D = BUILT.data;
    if (!D || o + 3 >= D.length) return;
    const r = Math.round(rec.ready * 255), g = rec.gone ? 255 : 0;
    if (D[o] !== r || D[o + 1] !== g) { D[o] = r; D[o + 1] = g; BUILT.dirty = true; }
  }
  function builtTileRec(tile) {
    const t = { key: "built:" + tile.key, x0: tile.x0, z0: tile.z0, x1: tile.x1, z1: tile.z1, fab: tile, gnd: null, built: false, cols: null, bw: true };
    BUILT.byKey.set(tile.key, t);
    return t;
  }
  /* THE PLANS OF THIS WORLD. A town's far plan is its builder's: every
     CBZ.farPlans entry is { builder, plan }, `builder` the landmass builder
     (CBZ.addLandmass) that raises those buildings, and a plan stands only
     while its builder is on the world's build list (CBZ._landmassBuilders:
     a streamed boot skips builders and keeps them on it; Frontier,
     src/frontier/world.js, replaces it with its own survey's, and a builder
     it reuses is the record's `wraps`). The annex is no landmass builder:
     its plan is on the annex record, which only the world that built the
     annex has (city/expansion.js). First, as it always was.
     The plans used to be the page's: every world drew every one, so
     Frontier stood Gang City's 565 planned town buildings at Gang City's
     coordinates on its own hills, buildings no builder would ever make
     solid (owner, on his iPhone: "cities with buildings not in map, you can
     legit drive straight thru and they overlap with hills"). */
  function builtPlans(A) {
    const raised = new Set();
    for (const b of CBZ._landmassBuilders || []) {
      if (!b) continue;
      if (typeof b.fn === "function") raised.add(b.fn);
      if (typeof b.wraps === "function") raised.add(b.wraps);
    }
    const out = [];
    if (A.annex && typeof A.annex.farPlan === "function") out.push(A.annex.farPlan);
    for (const e of CBZ.farPlans || []) if (e && typeof e.plan === "function" && raised.has(e.builder)) out.push(e.plan);
    return out;
  }
  CBZ.metroBuiltPlans = builtPlans;   // tools/lod-overlap-audit.mjs check 9
  // gather every building and lay the far plan (once per world)
  // (a mansion brings its own far form, wings and roofs: city/mansions.js)
  function ownFar(b) { return !!b.ownFar || b.dressStyle === "mansion"; }
  function builtBuild(A) {
    const MF = CBZ.metroFabric;
    if (!MF || !MF.prepare || !MF.fadeMaterial || !THREE) return false;
    // shells first: the exact numbers
    const root = A.root;
    const shells = (root.userData && root.userData.shells) || [];
    const lots = arenaLots(A);
    const lotOf = new Map();
    for (const lot of lots) if (lot && lot.building && lot.building.group) lotOf.set(lot.building.group, lot);
    // (newest first: a streamed job that ran twice left its old shell in the
    // registry, and the live one is the later)
    for (let i = shells.length - 1; i >= 0; i--) {
      const b = shells[i];
      if (b && b.group && !b.park && !ownFar(b)) roofKnown(b, builtPut(shellRec(b, lotOf.get(b.group)), "shells"));
    }
    for (const b of shells) if (b && b.group) BUILT.linked.set(b, b.group);
    // the plans of this world's towns whose builder may not have run
    const bare = [];                                 // plots a town's plan leaves empty
    for (const fn of builtPlans(A)) {
      let list = [];
      try { list = fn() || []; } catch (e) { console.error("[metro built plan]", e); }
      // (its trees stand with its houses' copies: a town had its roofs on the horizon and no tree till it was built)
      if (list.trees && CBZ.townKit && CBZ.townKit.farTrees && CBZ.farStand && CBZ.farStand.wanted()) { try { CBZ.townKit.farTrees(root, list.trees); } catch (e) { console.error("[far trees]", e); } }
      for (const r of list) {
        /* A FILLING STATION IS NOT A SHELL, and a plan says where one stands:
           the spot is held empty, or the slice manifest's measured record of
           the shell the lot raised before it was a station (the replay, below)
           filled it with a box no shell ever dissolves: the phantom store in
           front of every town's pumps. */
        if (r.station) { if (!builtFind(r.x, r.z)) BUILT.grid.set(bgk(Math.round(r.x / 4), Math.round(r.z / 4)), { x: r.x, z: r.z, held: true }); continue; }
        if (r.empty) { bare.push(r); continue; }     // (nothing recorded stands there either)
        if (isEvicted(+r.x, +r.z, +r.w || 0, +r.d || 0)) continue;
        builtPut({ x: r.x, z: r.z, y: 0, w: r.w, d: r.d, storeys: r.storeys, fh: r.fh, color: r.color, facade: r.facade, masonry: r.masonry,
          isHouse: !!r.isHouse, roof: r.roofKind || r.roof || null, style: r.style || null, look: r.look }, "plans");
      }
    }
    // the manifest's measured records of skipped builders — skip any stale replay
    // footprint that overlaps an already-placed shell or town plan (prevents
    // orphaned ready=0 ghost boxes sitting on top of houses when layouts shift)
    for (const r of CBZ.farReplay || []) {
      const rx = +r.x, rz = +r.z, rw = +r.w, rd = +r.d;
      if (isEvicted(rx, rz, rw, rd)) continue;
      let clashes = bare.some(function (e) { return Math.abs(e.x - rx) < (e.w + rw) * 0.5 - 3 && Math.abs(e.z - rz) < (e.d + rd) * 0.5 - 3; });
      for (let k = 0; k < BUILT.recs.length; k++) {
        const e = BUILT.recs[k];
        if (Math.abs(e.x - rx) < (e.w + rw) * 0.5 - 1 && Math.abs(e.z - rz) < (e.d + rd) * 0.5 - 1) { clashes = true; break; }
      }
      if (!clashes) builtPut({ x: rx, z: rz, y: +r.y || 0, w: rw, d: rd, h: +r.h, storeys: r.storeys, fh: r.fh, color: r.color, facade: r.facade, masonry: !!r.masonry,
        isHouse: !!r.isHouse, roof: r.roofKind || r.roof || null, style: r.style || null }, "replay");
    }
    // lots: a building some other builder raised (its own numbers), or a
    // shell not built yet (the lot's footprint, height and future colour)
    for (const lot of lots) {
      const b = lot && lot.building;
      // a filling station is not a shell (world/fuel_station.js): a painted
      // shell copy would stand on its forecourt for good, since no shell
      // ever arrives to dissolve it
      if (!b || b.park || b.fuelStation || ownFar(b)) continue;
      let rec;
      if (b.group) rec = builtPut(shellRec(b, lot), "lots");
      else {
        const w = +b.w || +lot.w, d = +b.d || +lot.d;
        // a house stands off its lot's centre (city/house_yard.js): its record says where
        const lx = b.x != null && isFinite(b.x) ? +b.x : +lot.cx;
        const lz = b.z != null && isFinite(b.z) ? +b.z : +lot.cz;
        if (!isEvicted(lx, lz, w, d)) {
          const grade = CBZ.cityGradeHex;
          const col = b.farWall != null
            ? (b.farWallGraded ? b.farWall : (grade ? grade(b.farWall) : b.farWall))
            : (grade && typeof b.sign === "number" ? grade(b.sign) : b.sign);
          const f = b.far;                                // (city/towngen.js: what the shell will be)
          if (f) rec = builtPut({ x: lx, z: lz, y: 0, w: w, d: d, storeys: f.storeys, fh: f.fh, color: f.color, facade: f.facade, masonry: f.masonry,
            isHouse: f.isHouse, lived: livedIn(b, lot), roof: f.roof, style: f.style }, "lots");
          else rec = builtPut({ x: lx, z: lz, y: 0, w: w, d: d, h: +b.h, storeys: b.storeys, color: col, facade: "office",
            isHouse: !!b.isHouse, lived: livedIn(b, lot), roof: b.roofKind || b.roof || null, style: b.dressStyle || b.style || null }, "lots");
        }
      }
      if (rec) rec.lot = lot;
    }
    if (!BUILT.recs.length) return false;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const r of BUILT.recs) { minX = Math.min(minX, r.x - r.w); maxX = Math.max(maxX, r.x + r.w); minZ = Math.min(minZ, r.z - r.d); maxZ = Math.max(maxZ, r.z + r.d); }
    const P = BUILT.P = {
      id: "built", name: "Built world", bldgs: BUILT.recs.map(function (r) { return r.fab; }), stations: [], districts: [], blocks: [],
      uniform: true, farIds: true, trees: [], landmarks: [], stats: { footprint: { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ } },
    };
    const g = BUILT.group = new THREE.Group();
    g.name = "metro-built"; g.userData.terrain = true; g.userData.metro = "built";
    root.add(g);
    builtTexture(BUILT.recs.length);
    // Share terrainFogScale(0.10) + aerialHaze with metro cities & continent ground
    // instead of plain fogScale=1.0 (which turned distant downtown towers chalk-white)
    BUILT.mat = MF.fadeMaterial("far", { raw: true, cover: true, readyMap: { map: BUILT.mapU, size: BUILT.sizeU, attr: "aFarId" } });
    if (CBZ.FRONTIER && CBZ.frontier && CBZ.frontier.valleyHaze) CBZ.frontier.valleyHaze(BUILT.mat);      // (a town's tile comes at 1400 m: its houses are haze there, as the ground under them is)
    BUILT.prep = MF.prepare(P, { root: g, tile: TILE, name: "built", noKit: true });
    const M = BUILT.M = { id: "built", name: "Built world", tier: "built", biome: null, plan: P, regions: [], group: g, tiles: [], site: null, lakes: [],
      fabric: BUILT.prep, ground: null, trees: [], built: true };
    for (const t of BUILT.prep.tiles) { t.far.material = BUILT.mat; M.tiles.push(builtTileRec(t)); }
    STREAMED.push(M);
    for (const r of BUILT.recs) texel(r);
    return true;
  }
  // a shell nobody planned: its record joins its tile and the tile is rewritten
  function builtLate(b) {
    const rec = builtPut(shellRec(b, null), "late");
    roofKnown(b, rec);
    if (!rec || !BUILT.prep) return;
    BUILT.P.bldgs.push(rec.fab);
    builtTexture(BUILT.recs.length);
    const r = BUILT.prep.add(rec.slot);
    if (!r) return;
    if (r.fresh) { r.tile.far.material = BUILT.mat; BUILT.M.tiles.push(builtTileRec(r.tile)); }
    else if (!(_cur && _cur.t && _cur.t.fab === r.tile)) r.tile.farBuilt = false;   // rewritten by the sweep (the old one draws till then)
    texel(rec);
  }
  function inScene(o, root) {
    let p = o, n = 0;
    while (p && n++ < 16) { if (p === root) return true; p = p.parent; }
    return false;
  }
  // A near building can ONLY replace its BUILT far copy when it is BOTH in the
  // scene AND actually visible (not hidden by farcull or a hidden ancestor, and
  // its per-building batch-wall meshes are visible too). Previously this only
  // checked `inScene`, so whenever farcull hid near buildings at altitude or
  // speed while BUILT's 2D shader discarded inside S.detail, entire districts
  // vanished on approach!
  function nearVisible(grp, root) {
    if (!grp) return false;
    let p = grp, n = 0, reached = false;
    while (p && n++ < 16) {
      if (p._cbzFarcullHid || (p.visible === false && !p._cbzScopeHidden)) return false;
      if (p === root) { reached = true; break; }
      p = p.parent;
    }
    if (!reached) return false;
    const bw = grp.userData && grp.userData._batchWalls;
    if (bw && bw.length) {
      for (let i = 0; i < bw.length; i++) {
        const w = bw[i];
        if (!w || !w.parent || w._cbzFarcullHid || (w.visible === false && !w._cbzScopeHidden)) return false;
      }
    }
    return true;
  }
  // Synchronous hook called by core/farcull.js the exact instant it hides or
  // restores a building, batch-wall, or batch-inert tile: snaps ready=0 on
  // hide; on show the copy dissolves off it (builtArrive).
  function syncRec(rec, visible, root) {
    if (!rec || rec.gone) return;
    const want = visible ? 1 : 0;
    if (rec.ready === want) return;
    if (!visible) {
      rec.ready = 0;
      BUILT.ramp.delete(rec);
      texel(rec);
      return;
    }
    if (root && rec.grp && nearVisible(rec.grp, root)) builtArrive(rec);
  }
  function linkNewShells(root) {
    if (!root || !BUILT.M) return;
    const shells = (root.userData && root.userData.shells) || [];
    /* (Each shell is known by itself. They were counted: a town put away and raised again between two looks left the count as
       it was, so nobody saw that its houses were new ones, and their far copies stood before them: the sheriff's door
       at Coyote Wells was bricked up for whoever came back to it.) */
    for (const b of shells) {
      if (!b || !b.group || BUILT.linked.get(b) === b.group) continue;
      BUILT.linked.set(b, b.group);
      if (b.park || ownFar(b) || !Number.isFinite(b.ox) || !Number.isFinite(b.oz)) continue;
      const bw = +b.w || 4, bd = +b.d || 4;
      let rec = builtFind(b.ox, b.oz);
      if (rec && rec.held) continue;                 // a station's spot: no far copy
      if (rec && rec.grp && rec.grp !== b.group && inScene(rec.grp, root) && !sizeMatch35(rec, bw, bd)) rec = null;
      if (!rec) rec = builtFindOverlap(b.ox, b.oz, bw, bd, { matchW: bw, matchD: bd });
      const gx0 = Math.round((b.ox - bw * 0.5 - 36) / 4) - 1, gx1 = Math.round((b.ox + bw * 0.5 + 36) / 4) + 1;
      const gz0 = Math.round((b.oz - bd * 0.5 - 36) / 4) - 1, gz1 = Math.round((b.oz + bd * 0.5 + 36) / 4) + 1;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const e = BUILT.grid.get(bgk(gx, gz));
          if (e && e !== rec && !e.grp && !e.gone && !e.held && builtOverlap(e, b.ox, b.oz, bw, bd)) {
            e.out = e.gone = true;
            texel(e);
          }
        }
      }
      if (rec) {
        rec.grp = b.group; roofKnown(b, rec);
        BUILT.covered.set(b.group, rec);
      } else {
        builtLate(b);
      }
    }
  }
  /* A cut shell (city/collapse.js) draws itself: its copy is away while it does,
     and stands again where the cut has been given back or put away. It was gone
     for good from the first shell on: a house with one hole in it, seen from
     the next street, was an empty lot. */
  CBZ.metroBuiltCut = function (grp) {
    const rec = BUILT.M && BUILT.covered.get(grp);
    if (!rec) return;
    rec.ready = 1;
    BUILT.ramp.delete(rec);
    texel(rec);
  };
  CBZ.metroBuiltSync = function (o, visible) {
    if (!BUILT.M || !o) return;
    const root = BUILT.arena && BUILT.arena.root;
    const ud = o.userData;
    const tops = ud && ud._batchTops;
    if (tops && tops.length) {
      for (let i = 0; i < tops.length; i++) syncRec(BUILT.covered.get(tops[i]), visible, root);
      return;
    }
    const grp = (ud && ud._batchTop) || o;
    syncRec(BUILT.covered.get(grp), visible, root);
  };
  CBZ.metroBuiltOnAttach = function (o) {
    if (!BUILT.M || !o) return;
    const root = BUILT.arena && BUILT.arena.root;
    if (!root) return;
    linkNewShells(root);
    // (a district's merged walls each name every house in them: a house is asked once, not once a wall. 57 ms it was)
    const asked = new Set();
    const snap = function (rec) {
      if (!rec || rec.gone || asked.has(rec)) return; asked.add(rec);
      const want = nearVisible(rec.grp, root) ? 1 : 0;
      if (want) builtArrive(rec);
      else if (rec.ready !== 0) {
        rec.ready = 0;
        BUILT.ramp.delete(rec);
        texel(rec);
      }
    };
    o.traverse(function (c) {
      const ud = c.userData;
      const tops = ud && ud._batchTops;
      if (tops && tops.length) {
        for (let i = 0; i < tops.length; i++) snap(BUILT.covered.get(tops[i]));
        return;
      }
      snap(BUILT.covered.get((ud && ud._batchTop) || c));
    });
    if (BUILT.dirty && BUILT.tex) { BUILT.tex.needsUpdate = true; BUILT.dirty = false; }
  };
  // Synchronous hook called by core/citystream.js when parking a streamed job:
  // immediately flips every detached building in the subtree back to ready=0 so
  // BUILT covers it on the very same frame without waiting for the 2.5 Hz sweep.
  CBZ.metroBuiltOnDetach = function (o) {
    if (!BUILT.M || !o) return;
    o.traverse(function (c) {
      const ud = c.userData;
      const tops = ud && ud._batchTops;
      if (tops && tops.length) {
        for (let i = 0; i < tops.length; i++) {
          const rec = BUILT.covered.get(tops[i]);
          if (rec && !rec.gone && rec.ready !== 0) { rec.ready = 0; BUILT.ramp.delete(rec); texel(rec); }
        }
        return;
      }
      const rec = BUILT.covered.get((ud && ud._batchTop) || c);
      if (rec && !rec.gone && rec.ready !== 0) {
        rec.ready = 0;
        BUILT.ramp.delete(rec);
        texel(rec);
      }
    });
  };
  /* A HOUSE IS ANOTHER HOUSE NOW (it has grown, or shrunk: src/frontier/seats.js): its far copy is drawn anew from `r` (as for
     builtPut), and the old one stands until the new one is there (`stale`: the tile is written again without going out). */
  CBZ.metroBuiltRedo = function (lot, r) {
    const rec = BUILT.P && lot && (BUILT.recs.find(function (q) { return q.lot === lot && !q.gone; }) || builtFind(+r.x, +r.z)); if (!rec) return false;
    const k = bgk(Math.round(rec.x / 4), Math.round(rec.z / 4)); if (BUILT.grid.get(k) === rec) BUILT.grid.delete(k);
    rec.x = r.x; rec.z = r.z; rec.w = r.w; rec.d = r.d; rec.lot = lot; BUILT.P.bldgs[rec.slot] = rec.fab = fabricOf(r); BUILT.grid.set(bgk(Math.round(r.x / 4), Math.round(r.z / 4)), rec);
    const t = CBZ.metroFabric.tileOfBuilding(BUILT.P, rec.slot); if (t) t.stale = true; return true;
  };
  CBZ.metroBuiltEvict = function (x, z, w, d) {
    if (!isFinite(x) || !isFinite(z) || !(w > 0) || !(d > 0)) return;
    BUILT.evicted.push({ x: +x, z: +z, w: +w, d: +d });
    for (let i = 0; i < BUILT.recs.length; i++) {
      const e = BUILT.recs[i];
      if (!e.grp && !e.held && !e.gone && builtOverlap(e, x, z, w, d)) {
        e.out = e.gone = true;
        texel(e);
      }
    }
  };
  // 2.5 Hz with the metro sweep: build once, match new shells, the targets
  function builtSweep() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root || !CBZ.metroFabric) return;
    if (BUILT.arena !== A) { builtReset(!BUILT.arena); BUILT.arena = A; }
    if (!BUILT.M) {
      if (BUILT.tries++ > 3) return;                 // nothing to copy in this world
      if (!builtBuild(A)) return;
    }
    // a far copy is a far form: it stands to the air's end (core/sight.js
    // `horizonReach`, which is `reach` except on a phone in the air)
    const SG = CBZ.sight ? CBZ.sight() : null;
    BUILT.reach = SG ? Math.max((SG.horizonReach || SG.reach) + 60, _MOB_METRO ? 1400 : 3800) : 1400;
    const root = A.root;
    linkNewShells(root);
    // lots come and go with their town's job: link each to its record (demolition reads it)
    const lots = arenaLots(A);
    if (lots.length !== BUILT.lotsN) {
      BUILT.lotsN = lots.length;
      for (const lot of lots) {
        if (!lot || !lot.building || !isFinite(lot.cx)) continue;
        const b = lot.building;
        const lx = Number.isFinite(b.ox) ? b.ox : (Number.isFinite(b.x) ? b.x : +lot.cx);
        const lz = Number.isFinite(b.oz) ? b.oz : (Number.isFinite(b.z) ? b.z : +lot.cz);
        const rec = builtFind(lx, lz) || (b.group && BUILT.covered.get(b.group)) || null;
        if (rec && !rec.held) rec.lot = lot;         // the live record (a re-run job makes a new one)
      }
    }
    for (const rec of BUILT.recs) {
      // gone: demolished, evicted, or the lot turned out to be a filling station (a
      // copy from a source that did not know; the forecourt is never a shell)
      // (`out`: another building stands there; the rest is asked anew, a lot built again has its copy again)
      const cut = !!(rec.grp && rec.grp._cbzCutShell);
      const gone = !!rec.out || !!(rec.lot && (rec.lot.demolished && !(CBZ.cityDemolition && CBZ.cityDemolition.healed && CBZ.cityDemolition.healed(rec.lot)) || (rec.lot.building && rec.lot.building.fuelStation)));
      const target = !gone && rec.grp && (cut ? !!(CBZ.collapse && CBZ.collapse.shown && CBZ.collapse.shown(rec.grp)) : nearVisible(rec.grp, root)) ? 1 : 0;
      const wasGone = rec.gone, wasReady = rec.ready, wasOut = rec.out;
      rec.gone = gone;
      if (target) builtArrive(rec);
      else if (rec.ready !== 0) {
        rec.ready = 0;
        BUILT.ramp.delete(rec);
      }
      if (rec.gone !== wasGone || rec.ready !== wasReady || rec.out !== wasOut) texel(rec);
    }
    for (const t of BUILT.M.tiles) builtShow(t);
  }
  if (CBZ.atStart) CBZ.atStart(builtSweep);                 // (config.js: from the menu, round where he will stand)
  // every frame: arriving shells dissolve their copies away; the texture goes up
  function builtFrame(dt) {
    kitTick(dt);
    if (!BUILT.M) return;
    if (BUILT.ramp.size) {
      const k = Math.min(0.25, Math.max(0, +dt || 0.016)) / (CBZ.openingShot ? 0.001 : BUILT_READY_S);
      BUILT.ramp.forEach(function (rec) {
        if (rec.leave) { rec.ready = Math.max(0, rec.ready - k); if (rec.ready <= 0 || performance.now() - rec.leave > LEAVE_MS) BUILT.ramp.delete(rec); texel(rec); return; }
        rec.ready = Math.min(1, rec.ready + k);
        if (rec.ready >= 1) BUILT.ramp.delete(rec);
        texel(rec);
      });
    }
    if (BUILT.dirty && BUILT.tex) { BUILT.tex.needsUpdate = true; BUILT.dirty = false; }
  }
  function builtShow(t) {
    const f = t.fab;
    if (!f || !f.far) return;
    const on = !!(f.farBuilt && !t.farEmpty) && rectDist(t, _cx, _cz) < BUILT.reach;
    if (f.far.visible !== on) f.far.visible = on;
  }
  // core/farcull.js: a shell whose far copy is drawn (its tile written) may
  // be dropped past the swap
  CBZ.metroBuiltCovers = function (grp) {
    const rec = grp && BUILT.covered.get(grp);
    if (!rec) return false;
    const t = BUILT.byKey.get(Math.floor(rec.fab.x / TILE) + "," + Math.floor(rec.fab.z / TILE));
    return !!(t && t.fab && t.fab.farBuilt && !t.farEmpty);
  };
  CBZ.metroBuiltCoversXY = function (x, z) {
    if (!BUILT.byKey) return false;
    const t = BUILT.byKey.get(Math.floor(x / TILE) + "," + Math.floor(z / TILE));
    return !!(t && t.fab && t.fab.farBuilt && !t.farEmpty);
  };
  // city/airspace.js: every built-world building as data (its far record —
  // footprint, height, lot), so an aircraft can hit a building that exists
  // only as a far draw and a flight can be routed over a skyline it cannot
  // see. Read-only; the array is replaced on a world rebuild.
  CBZ.metroBuiltRecords = function () { return BUILT.recs; };
  function builtAudit() {
    if (!BUILT.M) return null;
    let ready = 0, gone = 0;
    for (const r of BUILT.recs) { if (r.ready >= 1) ready++; if (r.gone) gone++; }
    return { buildings: BUILT.recs.length, sources: Object.assign({}, BUILT.src), tiles: BUILT.M.tiles.length,
      farBuilt: BUILT.M.tiles.filter(function (t) { return t.fab && t.fab.farBuilt; }).length,
      drawn: BUILT.M.tiles.filter(function (t) { return t.fab && t.fab.far && t.fab.far.visible; }).length,
      shellsIn: ready, gone: gone, reach: Math.round(BUILT.reach) };
  }


  // ------------------------------------------------------------------
  //  AUDIT — what the tools (and the report) read
  // ------------------------------------------------------------------
  const _audit = { buildMs: 0, tileBuilds: 0, tileDrops: 0, tileMsMax: 0, tileMsSum: 0, sliceMsMax: 0, farBuilds: 0, farBytes: 0,
    kitBuilds: 0, kitDrops: 0, kitMsMax: 0 };
  CBZ.metroAudit = function () {
    return {
      buildMs: _audit.buildMs, tileBuilds: _audit.tileBuilds, tileDrops: _audit.tileDrops,
      tileMsMax: Math.round(_audit.tileMsMax * 10) / 10, tileMsMean: _audit.tileBuilds ? Math.round(_audit.tileMsSum / _audit.tileBuilds * 10) / 10 : 0,
      sliceMsMax: Math.round(_audit.sliceMsMax * 10) / 10, farBuilds: _audit.farBuilds, farMB: +(_audit.farBytes / 1048576).toFixed(1),
      farMap: _mapsDone ? { MB: _audit.farMapMB || 0, ms: _audit.farMapMs || 0, rects: _audit.farMapRects || "" } : (_audit.farMapRects ? { painting: _mapI, rects: _audit.farMapRects } : null),
      viewFar: CBZ.metroViewFar || 0, viewR: Math.round(_viewR), showR: Math.round(_showR),
      built: builtAudit(),
      // the facade cells: built / drawn now, their triangles, and the work so far
      facades: (function () {
        let built = 0, drawn = 0, tris = 0, shadow = 0;
        const lv = [0, 0, 0, 0];
        for (const M of CBZ.metroCities) for (const c of (M.fabric && M.fabric.kit) || []) {
          if (!c.built) continue;
          built++; lv[c.lodBuilt | 0]++;
          const m0 = c.meshes && c.meshes[0];
          if (m0 && m0.visible) { drawn++; tris += c.tris || 0; if (m0.castShadow) shadow += c.tris || 0; }
        }
        return { built: built, drawn: drawn, perLevel: lv, tris: tris, shadowTris: shadow, builds: _audit.kitBuilds, drops: _audit.kitDrops,
          buildMsMax: Math.round(_audit.kitMsMax * 10) / 10, R: KIT_R, drop: KIT_DROP };
      })(),
      cities: CBZ.metroCities.map(function (M) {
        const S = M.plan.stats;
        return {
          id: M.id, name: M.name, tier: M.tier, footprint: S.footprint, buildings: S.buildings, storeyBands: S.storeyBands,
          tallest: S.tallest, population: S.population, jobs: S.jobs, streetKm: S.streetKm, districts: M.plan.districts.map(function (d) { return d.name + " (" + d.kind + ")"; }),
          landmarks: M.plan.landmarks.map(function (l) { return l.name; }), regions: M.regions.length, roads: M.roadCount,
          tiles: M.tiles.length, built: M.tiles.filter(function (t) { return t.built; }).length,
          farBuilt: M.tiles.filter(function (t) { return t.fab && t.fab.farBuilt; }).length,
          drawnNear: M.tiles.filter(function (t) { return t.fab && t.fab.mesh && t.fab.mesh.visible; }).length,
          drawnFar: M.tiles.filter(function (t) { return t.fab && t.fab.far && t.fab.far.visible; }).length,
          trees: M.plan.trees.length, planMs: M.plan.ms,
        };
      }),
    };
  };

  // tools force a build/drop without walking there (speed/probe scripts)
  // pump(ms): run the queue with a bigger budget (a probe that cannot wait
  // for a slow headless page); queue(): what is waiting, by part
  CBZ.metroStream = { buildPart: buildPart, dropTile: dropTile, pump: function (ms) { pump(ms); return !!(_cur || _pending.length); },
    queue: function () { const q = {}; for (const j of _pending) q[j.part] = (q[j.part] || 0) + 1; if (_cur) q.cur = _cur.part; return q; } };
  CBZ.metroLib = { siteTable: siteTable, planSite: planSite, worldConstraints: worldConstraints, planRegions: planRegions, roadRecords: roadRecords, riverBody: riverBody, TILE: TILE };
  if (THREE && CBZ.addLandmass) CBZ.addLandmass(CBZ.steps(function* (city) {
    try { yield* build(city); } catch (e) { console.error("[metro]", e); }
  }), 43);
})();
