/* ============================================================
   city/minicities.js — drop the standalone mini-city RECIPES into the
   empty map bands as self-registering landmasses with skylines (T4).

   WHY (owner's why-first law): the archipelago had wide DEAD bands between
   the mainland core and the far biomes. citytemplates.js answers each one
   with an ECONOMY (port / finance / casino / factory). This module is the
   PLACER: for every standalone template it (a) picks a CLEAR footprint in
   open map space (verified against the known island/biome rects), (b) lays
   a ground pad + seeds placement, (c) calls CBZ.buildTown — now that the
   keystone (T1) wired the arena, EVERY shop/home/road registers itself into
   Zillow/shops/jobs automatically, (d) grows a real SKYLINE on the central
   lots (mid-rise towers, height-capped UNDER the mainland core so downtown
   still reads as downtown — CH3/CH6), (e) registers the walkable region +
   a causeway toward the nearest road so you can drive there, and (f) drops
   a work-anchor at the central shops so NPCs commute.

   DRAW-CALL DISCIPLINE: a city is ~30-60 buildings, each an enterable shell
   that batches via cityMakeBuilding's instanced glass + the wall batcher.
   The ground pad / causeway decks are single merged-or-flat planes. Tower
   count is capped by towerFrac. Each builder is fully try/caught (worldmap
   contract) so one bad city can never take down the world.

   The two BIOME-TIED recipes (harvestmarket→farmland, pinecrest→snow) are
   NOT placed here — biome_farmland.js (T7) + biome_snow.js (T8) drop those
   inside their own footprints.

   Loads AFTER citytemplates.js + the biome scripts (index.html order), and
   registers at landmass order 34 (after biomes/placement at 30-33).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  const BGU = THREE.BufferGeometryUtils;

  // ---- the 4 standalone placements (all footprints VERIFIED clear of the
  //      known island/biome rects: mainland(0,-700 ±~184), annex(348,-700 r120),
  //      speedway(470,-330 r200), airport(-40,-120 rect), military(-620,-700),
    //      desert(1115,150 ±445,470 → x[670,1560] z[-320,620], MASSIVE),
  //      forest(-560,-1350), snow(350,-1450), farmland(1180,-880)).
  //      Each city is its OWN biome string so crowd/regionlife populate it. The
  //      `road` point is where its causeway plugs toward the existing network.
  //      WHERE EACH STANDS IS THE WORLD PLAN'S (world/worldplan.js `places`,
  //      read as CBZ.worldOff from the authored anchors below): Goldspire on
  //      the harbour's south bank, Cape Harbor down the gulf's west shore,
  //      Neon Reef and the Foundry west of the airport. Goldspire's and the
  //      Foundry's `road` plug points stay authored; neonreef's fallback plugs the AIRPORT's west edge,
  //      so it re-derives from the airport anchor (butt-exact — the old fixed
  //      -860 overlapped Halloran Field by 40u, a standing audit clash). ----
  const _MOFF = function (id) { return (CBZ.worldOff && CBZ.worldOff(id)) || { dx: 0, dz: 0 }; };
  const _OG = _MOFF("goldspire"), _OC = _MOFF("capeharbor"), _ON = _MOFF("neonreef"), _OF = _MOFF("foundry");
  // Halloran Field west edge (island_airport.js A_MINX): Neon Reef's fallback plug.
  const _NR_PLUG_X = -900 + _MOFF("airport").dx;
  // `ax`/`az` are the STAGE-1 AUTHORED anchors — the same literals cx/cz are
  // built from, before the dial. They exist so a city's INTERIOR can be
  // seeded from where it was DESIGNED rather than from where it currently
  // stands (see buildMiniCity). Keep them in lockstep with cx/cz.
  const PLACEMENTS = [
    // FINANCE — south-central plains, WEST of the (now much larger) desert.
    // Moved off its old SE spot (760,430), which the enlarged desert swallowed.
    { id: "goldspire",  ax: 150,   az: 470,  cx: 150 + _OG.dx,   cz: 470 + _OG.dz,  hx: 118, hz: 120, road: { x: 340, z: 470 + _OG.dz } },
    // PORT — down the gulf's west shore. road "network": it docks on the
    // Gulf Freeway, which the plan runs past its north side.
    { id: "capeharbor", ax: 430,   az: 175,  cx: 430 + _OC.dx,   cz: 175 + _OC.dz,  hx: 120, hz: 120, road: "network", fallbackRoad: { x: 430 + _OC.dx, z: 175 + _OC.dz - 430 } },
    // CASINO — west plains, west of the military base.
    // road "network": dock on the nearest highwaynet lane (the Continental
    // Loop's west leg, 130 m off its west edge). Its old plug was the
    // airport's west fence, where there is no road; kept only as the
    // no-network fallback.
    { id: "neonreef",   ax: -1080, az: -260, cx: -1080 + _ON.dx, cz: -260 + _ON.dz, hx: 130, hz: 128, road: "network", fallbackRoad: { x: _NR_PLUG_X, z: -260 + _ON.dz } },
    // FACTORY — SW plains, south of the casino strip.
    { id: "foundry",    ax: -1080, az: 225,  cx: -1080 + _OF.dx, cz: 225 + _OF.dz,  hx: 135, hz: 130, road: { x: -380, z: 225 + _OF.dz } },
  ];

  // ---- WHERE IS THIS PLACE, AS A FRACTION OF THE MAP? -----------------------
  // 0 = dead centre, 1 = the map rim. Box metric over the published layout
  // rect (the same metric continent.js's rim relief uses, so the "rim" a
  // town is judged against is the SAME rim the mountains rise on).
  // DELIBERATELY reads ONLY CBZ.WORLD_ENLARGE_FLAT — a parse-time constant
  // that nothing mutates. CBZ.TERRAIN_FLAT looks like the same rect but is
  // GROWN in place at build time (terrain.js syncTerrainFlat), so reading it
  // from a landmass builder would make the answer depend on build ORDER,
  // i.e. non-deterministic in the one way this repo cannot tolerate. No
  // rect -> 0 -> no gradient: degrade-safe, never a broken town.
  // It reads the PINNED reference rect the world plan publishes
  // (CBZ.WORLD_RIM_REF). "How rim-side is this town" has to be asked against
  // where the world's PEOPLE are, not against the country's total extent: an
  // empty desert or a wider sea must not vote on how tall the casino is.
  function rimFraction(cx, cz) {
    const F = CBZ.WORLD_RIM_REF || CBZ.WORLD_ENLARGE_FLAT;
    if (!F || !isFinite(F.minX)) return 0;
    const fx = (F.minX + F.maxX) / 2, fz = (F.minZ + F.maxZ) / 2;
    const hx = Math.max(1, (F.maxX - F.minX) / 2), hz = Math.max(1, (F.maxZ - F.minZ) / 2);
    const t = Math.max(Math.abs(cx - fx) / hx, Math.abs(cz - fz) / hz);
    return t < 0 ? 0 : (t > 1 ? 1 : t);
  }
  // OWNER: "mountains … on the edges of the map with just small cities."
  // A town's FABRIC (lots, roads, shops, its economy) is untouched — only its
  // SILHOUETTE bends: the further out a place sits, the lower its skyline and
  // the fewer of its lots grow towers. Downtown stays the one tall place,
  // which is what makes the rim read as frontier instead of as more suburb.
  // Deliberately NOT a footprint scale: shrinking the rect would delete lots,
  // shops and jobs, and "small" is a look, not a missing economy.
  //
  // The curve is tuned so a mid-map economy is UNTOUCHED and only genuinely
  // rim-side places bend. Measured against the stage-3 rect:
  //   Neon Reef  t=0.43 -> k=1.00  (casino strip keeps its 38-storey crown)
  //   Foundry    t=0.65 -> k=0.85  (already low-rise; barely moves)
  //   Cape Harbor t=0.72 -> k=0.76 (port softens)
  //   Goldspire  t=0.84 -> k=0.60  (finance city at the south rim: 44 -> 27)
  // The floor is 0.55, not 0.42, on purpose: a rim city should read SMALLER
  // than downtown, not be demolished into a hamlet.
  const SIZE_IN = 0.45, SIZE_OUT = 0.95, SIZE_FLOOR = 0.55;
  function skylineForPlace(tpl, cx, cz) {
    const sky = tpl && tpl.skyline;
    if (!sky) return sky;
    let t = (rimFraction(cx, cz) - SIZE_IN) / (SIZE_OUT - SIZE_IN);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const k = 1 - (1 - SIZE_FLOOR) * (t * t * (3 - 2 * t));    // 1 central -> 0.55 at the rim
    if (k >= 0.999) return sky;
    const minS = sky.minStoreys || 1;
    const out = Object.assign({}, sky);
    out.maxStoreys = Math.max(minS, Math.round((sky.maxStoreys || 8) * k));
    if (sky.landmarkStoreys) out.landmarkStoreys = Math.max(out.maxStoreys, Math.round(sky.landmarkStoreys * k));
    if (sky.towerFrac) out.towerFrac = sky.towerFrac * k;
    if (k < 0.8) out.megaChance = false;
    return out;
  }

  // tiny local LCG factory so each city is deterministic + independent of any
  // global rng (no Math.random in layout — owner rule #5).
  function lcg(seed) {
    let s = seed >>> 0 || 1;
    return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }

  // merge helper (one mesh per pad; fallback = a single flat plane mesh).
  // `step` > 0: a private clone pulled that many polygonOffset steps forward
  // (never the shared cmat, which every same-coloured wall draws with).
  function addPad(root, cx, cz, w, d, color, y, step) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, y == null ? 0.02 : y, cz);
    const mt = cmat(color).clone();
    mt.polygonOffset = true;
    if (step) { mt.polygonOffsetFactor = -step; mt.polygonOffsetUnits = -2 * step; }
    else { mt.polygonOffsetFactor = 0.25; mt.polygonOffsetUnits = 1; }
    const m = new THREE.Mesh(g, mt);
    m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    m.userData.terrain = true;
    m.userData.worldSurface = true;
    m.name = "mini-city-surface";
    root.add(m);
    return m;
  }

  /* ---- THE LINK: network plug -> the town's own street ---------------------
     OWNER: "glitch where roads end abruptly in the gang city game."

     Every mini-city link used to be a flat dark PLANE (no paint, no
     shoulder) laid from the plug point to `cx +- hx` — the PLACEMENT's half
     extent, a number that has nothing to do with where the generated town's
     streets are. The town's grid is cols x (block + road) wide, so the link
     stopped short of it on every city: 32 m of grass before Goldspire's
     perimeter street, 28 m before Cape Harbor's, 22 m before Foundry Flats',
     9 m before Neon Reef's main street. And Neon Reef's far end "plugged" the
     airport's west fence, where no road has ever been: a causeway that ends
     square against an airfield.

     Now both ends dock on something real:
       · the PLUG is the network lane the link meets (its deck edge, record to
         its centreline) — authored per place, or, for `road: "network"`, the
         nearest highwaynet leg the town's centreline can reach square-on;
       · the TOWN END is the outer edge of the town's own perimeter street
         facing the plug (record to that street's centreline), read from the
         descriptor buildTown returned.
     The deck is the shared highway builder's (lane paint, shoulders, junction
     gaps where it meets the town street), not a bare plane. */
  const LINK_W = 24, LINK_HALF = 14.4;       // highways.js deck half for a 24 m 3+3 record
  const SHOULDER = 0x5f5c56;                 // the gravel at a road's edge (a town pad's only visible strip)
  function resolvePlug(place) {
    if (place.road !== "network") return place.road ? { x: place.road.x, z: place.road.z, rx: place.road.x, rz: place.road.z } : null;
    const table = CBZ.highwayNetTable ? CBZ.highwayNetTable() : [];
    const HALF = CBZ.HIGHWAY_NET_HALF || 15.3;
    let best = null;
    for (const route of table) {
      if (route.rural) continue;                 // a country road is not a freeway to plug a city into
      const pts = route.pts || [], fil = (route.fillet || 60) + HALF;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        const vertical = Math.abs(B.x - A.x) < 0.5;
        const lo = vertical ? Math.min(A.z, B.z) : Math.min(A.x, B.x);
        const hi = vertical ? Math.max(A.z, B.z) : Math.max(A.x, B.x);
        const along = vertical ? place.cz : place.cx;          // where our centreline meets it
        // square-on, clear of the fillet arcs at a leg's corners
        if (along < lo + (i > 0 ? fil : 0) || along > hi - (i < pts.length - 2 ? fil : 0)) continue;
        const line = vertical ? A.x : A.z, c = vertical ? place.cx : place.cz;
        const edge = line + (c > line ? HALF : -HALF);           // deck edge facing the town
        const d = Math.abs(edge - c);
        if (!best || d < best.d) {
          best = vertical ? { d: d, x: edge, z: place.cz, rx: line, rz: place.cz }
                          : { d: d, x: place.cx, z: edge, rx: place.cx, rz: line };
        }
      }
    }
    return best || (place.fallbackRoad ? { x: place.fallbackRoad.x, z: place.fallbackRoad.z, rx: place.fallbackRoad.x, rz: place.fallbackRoad.z } : null);
  }
  /* A PLANNED TOWN HAS NO STREET ROUND ITS OUTSIDE (city/townplan.js): the
     road in runs on as its Main Street, so a link meets that street END ON
     at the town's edge. -> { c (the street's end coordinate along the
     link), r } for the outermost street on the link's line toward sgn. */
  function streetEndOn(town, horiz, lat, sgn) {
    let best = null;
    for (const r of (town.roads || [])) {
      if (!r || !!r.vertical === horiz || !isFinite(r.len)) continue;          // must run along the link
      if (Math.abs((horiz ? r.z : r.x) - lat) > 2.5) continue;
      const c = (horiz ? r.x : r.z) + sgn * r.len / 2;
      if (!best || (c - best.c) * sgn > 0) best = { c: c, r: r };
    }
    return best;
  }
  CBZ.townStreetEndOn = streetEndOn;
  function buildLink(city, root, place, tpl, town, plug) {
    const cx = place.cx, cz = place.cz;
    const horiz = Math.abs(plug.x - cx) >= Math.abs(plug.z - cz);
    const sgn = horiz ? Math.sign(plug.x - cx) : Math.sign(plug.z - cz);   // plug side
    // the town's perimeter street facing the plug, spanning the link's width
    // (a planned town: its street on the link's line, met end on)
    const endOn = streetEndOn(town, horiz, horiz ? cz : cx, sgn);
    let dock = null, dockC = null;
    if (!endOn) for (const r of (town.roads || [])) {
      if (!!r.vertical !== horiz) continue;                   // must cross our axis
      const lat = horiz ? cz : cx;
      const span0 = (horiz ? r.z : r.x) - r.len / 2, span1 = (horiz ? r.z : r.x) + r.len / 2;
      if (lat - LINK_HALF < span0 - 0.5 || lat + LINK_HALF > span1 + 0.5) continue;
      const c = horiz ? r.x : r.z;
      if (dockC == null || (c - dockC) * sgn > 0) { dockC = c; dock = r; }
    }
    const R = town.rect || { minX: cx - place.hx, maxX: cx + place.hx, minZ: cz - place.hz, maxZ: cz + place.hz };
    const townEdge = endOn ? endOn.c : dock ? dockC + sgn * (dock.w || 12) / 2
      : (horiz ? (sgn > 0 ? R.maxX : R.minX) : (sgn > 0 ? R.maxZ : R.minZ));
    const recTown = endOn ? endOn.c : dock ? dockC : townEdge;
    const a = horiz ? plug.x : plug.z;                         // deck: plug edge -> street edge
    if ((a - townEdge) * sgn <= 1) return;                     // already touching
    const path = horiz ? [{ x: a, z: cz }, { x: townEdge, z: cz }] : [{ x: cx, z: a }, { x: cx, z: townEdge }];
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, {
        path: path, width: LINK_W, lanesPerDir: 3, median: true, medianW: 1.2, laneW: 3.6,
        theme: "asphalt", registerRoads: false, owner: place.id,
      });
    } else {
      addPad(root, (path[0].x + path[1].x) / 2, (path[0].z + path[1].z) / 2,
        horiz ? Math.abs(a - townEdge) : LINK_W, horiz ? LINK_W : Math.abs(a - townEdge),
        (tpl.palette && tpl.palette.road != null ? tpl.palette.road : 0x3c3f46), 0.04, 1);
    }
    const lo = Math.min(a, townEdge), hi = Math.max(a, townEdge);
    CBZ.registerCityRegion(city, {
      name: tpl.name + " Causeway", subtitle: tpl.subtitle || "Mini-City", biome: place.id, kind: "rect",
      minX: horiz ? lo : cx - LINK_W / 2, maxX: horiz ? hi : cx + LINK_W / 2,
      minZ: horiz ? cz - LINK_W / 2 : lo, maxZ: horiz ? cz + LINK_W / 2 : hi, pad: 1,
    });
    if (city.roads) {
      // the RECORD runs centreline to centreline (network lane -> town
      // street), so both ends are derived junctions traffic can turn at
      const r0 = horiz ? plug.rx : plug.rz;
      const rl = Math.min(r0, recTown), rh = Math.max(r0, recTown);
      const link = horiz
        ? { x: (rl + rh) / 2, z: cz, vertical: false, len: rh - rl }
        : { x: cx, z: (rl + rh) / 2, vertical: true, len: rh - rl };
      Object.assign(link, { district: "highway", w: LINK_W, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2 });
      // THE CLEARANCE LAW (city/roadrules.js): both ends are legitimate
      // destinations, but nothing says the line between them is empty; the
      // link docks at any place it would otherwise have driven through.
      if (CBZ.roadClamp) CBZ.roadClamp(link, { owner: place.id });
      city.roads.push(link);
    }
  }

  // ---- build ONE mini-city from a placement record + its template -----------
  /* THE TOWN'S RECIPE AS buildTown TAKES IT: one answer for the build below
     and for its far copy (CBZ.planTown, read by city/metro.js BUILT before
     the builder has run: a streamed boot skips every mini-city the player
     cannot see). A fresh rng each call. */
  function townCfg(place) {
    const tpl = CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES[place.id];
    if (!tpl) return null;
    const cx = place.cx, cz = place.cz, hx = place.hx, hz = place.hz;
    const rect = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
    const seedX = place.ax != null ? place.ax : cx;
    const seedZ = place.az != null ? place.az : cz;
    const rng = lcg((Math.abs(seedX) * 73856093) ^ (Math.abs(seedZ) * 19349663) ^ (CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170));
    // where its link arrives: projected onto the town rect edge facing the plug
    const plug = resolvePlug(place);
    const horiz = plug ? Math.abs(plug.x - cx) >= Math.abs(plug.z - cz) : false;
    const sgn = plug ? (horiz ? (plug.x < cx ? -1 : 1) : (plug.z < cz ? -1 : 1)) : 1;
    const gates = !plug ? [] : horiz
      ? [{ x: cx + sgn * hx, z: cz, horiz: true, half: LINK_HALF }]
      : [{ x: cx, z: cz + sgn * hz, horiz: false, half: LINK_HALF }];
    const gridHx = ((tpl.cols || 3) * ((tpl.blockW || 36) + (tpl.roadW || 12)) + (tpl.roadW || 12)) / 2;
    const gridHz = ((tpl.rows || 3) * ((tpl.blockD || 36) + (tpl.roadW || 12)) + (tpl.roadW || 12)) / 2;
    const keepClear = !plug ? [] : horiz
      ? [{
          minX: sgn > 0 ? Math.min(cx + gridHx, cx + hx) - 1 : cx - Math.max(gridHx, hx) - 45,
          maxX: sgn > 0 ? cx + Math.max(gridHx, hx) + 45 : Math.max(cx - gridHx, cx - hx) + 1,
          minZ: cz - (LINK_HALF + 6), maxZ: cz + (LINK_HALF + 6),
        }]
      : [{
          minX: cx - (LINK_HALF + 6), maxX: cx + (LINK_HALF + 6),
          minZ: sgn > 0 ? Math.min(cz + gridHz, cz + hz) - 1 : cz - Math.max(gridHz, hz) - 45,
          maxZ: sgn > 0 ? cz + Math.max(gridHz, hz) + 45 : Math.max(cz - gridHz, cz - hz) + 1,
        }];
    return { tpl: tpl, rect: rect, cfg: Object.assign({}, tpl, {
      cx: cx, cz: cz, rng: rng, region: rect, gates: gates,
      // (the ironworks' own street goes on out of the west end of Main Street, city/foundry_works.js: the church closed it, three metres before the gate and its name)
      keepClear: place.id === "foundry" ? keepClear.concat({ minX: cx - Math.max(gridHx, hx) - 60, maxX: cx - Math.min(gridHx, hx) + 1, minZ: cz - 14, maxZ: cz + 14 }) : keepClear,
      name: tpl.name, district: place.id,
      // SIZE GRADIENT: a fresh skyline block (never a mutation of the shared
      // template — CITY_TEMPLATES is pure data every other consumer reads).
      skyline: skylineForPlace(tpl, cx, cz),
      // towngen chooses central skyline lots before it creates geometry. This
      // replaces the former post-build pass that constructed a second shell at
      // the exact same lot centre and guaranteed interpenetrating buildings.
      integratedSkyline: true,
    }) };
  }

  function buildMiniCity(city, place) {
    const T = townCfg(place);
    if (!T || typeof CBZ.buildTown !== "function") return;   // nothing to do without the recipe + generator
    const tpl = T.tpl;
    const root = city.root; if (!root) return;
    const cx = place.cx, cz = place.cz, hx = place.hx, hz = place.hz;
    const rect = T.rect;
    // AUTHORED-FRAME SEEDING. This stream used to be keyed
    // on the town's WORLD centre, so moving a town on the map doubled as a
    // re-roll button: sliding a city 300m re-dealt its whole street plan and
    // moved the math gate's golden lot/shop counts with it (the gate's own
    // comment — "recal: snow move re-rolled Pinecrest" — is the scar). Keying
    // on the AUTHORED anchor decouples WHERE a place is from WHAT it is:
    // layout work is now free of generator churn, and the flag-off world is
    // byte-identical because at zero offset authored == world. (townCfg
    // seeds from the authored anchor.)

    // (a) seed placement so the generator's prop scatter respects what we
    //     (and others) already laid; the ground pad goes down after the town
    //     (below), sized to the grid it drew
    if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }

    // (b)+(c) GROW THE TOWN — now that T1 wired the arena, all shops/homes/roads
    //     register automatically into Zillow/shops/jobs/vendor-staffing.
    const town = CBZ.buildTown(root, T.cfg);
    if (!town) return;
    // the pad goes under the town's own street grid, 10 cm past its outer
    // street edges, in a road shoulder's gravel: laid to the placement's
    // extents (+9 m) it was a 30 m flat frame of verge colour round the city
    // on the open grass, and a metre past the grid it was still a frame
    { const R0 = town.rect; addPad(root, (R0.minX + R0.maxX) / 2, (R0.minZ + R0.maxZ) / 2, R0.maxX - R0.minX + 0.2, R0.maxZ - R0.minZ + 0.2, SHOULDER, 0.018); }

    // (e) REGISTER the walkable region + a causeway to the network, so the
    //     placement reads as a real landmass and you can drive there. The
    //     biome string = the template id so crowd/regionlife flavour it.
    CBZ.registerCityRegion(city, {
      name: tpl.name, subtitle: tpl.subtitle || "Mini-City", biome: place.id, kind: "rect",
      minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ, pad: 8,
    });
    const plug = resolvePlug(place);
    if (plug) buildLink(city, root, place, tpl, town, plug);
    // (f) WORK-ANCHORS — the central shops are jobs people commute to (the SAME
    //     schedule/goal brain the mainland uses). Anchor the 1-2 most-central
    //     shop lots so the city actually staffs up. (No new geometry.)
    if (CBZ.registerWorkAnchor && town.lots && town.lots.length) {
      const shops = town.lots
        .filter(function (l) { return l.building && l.building.shop && l.building.vendorSpot; })
        .sort(function (a, b) { return Math.hypot(a.cx - cx, a.cz - cz) - Math.hypot(b.cx - cx, b.cz - cz); })
        .slice(0, 2);
      for (const s of shops) {
        try {
          CBZ.registerWorkAnchor({
            biome: place.id, kind: "shop", role: "shopkeeper",
            x: s.cx, z: s.cz, cap: 1,
            spots: [{ x: s.building.vendorSpot.x, z: s.building.vendorSpot.z }],
            home: { x: s.cx, z: s.cz },
          });
        } catch (e) {}
      }
    }
    townExtra(city, place.id, place, town);
  }

  /* ==========================================================================
     THE GRAIN TOWNS (src/world/worldplan.js `towns`). The valleys were
     fields with nobody in them: a farmstead every few hundred metres of
     country road and no town between Gang City and Karvel. Each grain town
     is a small grid of blocks round a main street, grown by the same
     generator as every town (towngen.js: kerbs, shops, real houses from
     house_plan.js), standing on the big road it is there for:
       crossroads  where two roads meet (the countryside's gas station and
                   diner on the corner, the town behind them)
       elevator    the grain elevator (the countryside plans the silos and
                   the headhouse) and its rail siding, laid here
       river       the ford the road crosses at
     A link road runs from the road's edge to the town's own street (on a
     road along z it IS Main Street; on a road along x it meets the middle
     cross street), drivable, on the traffic graph.
     ========================================================================== */
  const GRAIN = (CBZ.worldPlan && CBZ.worldPlan.towns) || [];
  const GRAIN_W = 11, GRAIN_HALF = 5.5;          // a two-lane country link: highwaynet.js RURAL_W
  function grainTemplate(T) {
    const base = CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.harvestmarket;
    if (!base) return null;
    const N = T.name.toUpperCase();
    const R = { retail: true };
    /* OF EACH PAIR ALIKE, ONE LIVES ON SOMETHING ELSE. Brandt Crossing and
       Kesh Junction were one crossroads twice, Harlan and Coyle Siding one
       elevator twice, down to the last shop. Kesh Junction is where the road
       to the hill kingdom leaves the highway: two monies, two kitchens, the
       lorries waiting for their papers. Coyle Siding is where the plain's
       cattle are sold and put on the train. */
    const OWN = {
      keshjunction: { subtitle: "Border Town", accent: 0x1f6f7b, sign: "#ffe2a0",
        civic: [{ name: "DINAR & DOLLAR EXCHANGE", storeys: 2, color: 0xd2b27a, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
                { name: "THE LAST ROUND", storeys: 2, color: 0x8a5a3c, shopKind: "bar", opts: R, lotKind: "shop" }],
        commercial: [{ name: "KESH ROAD LORRY PARTS", storeys: 1, color: 0x7f8a8c, shopKind: "hardware", opts: R, lotKind: "shop", w: 2 },
                     { name: "TWO FLAGS GRILL", storeys: 1, color: 0xc98f3e, shopKind: "food", opts: R, lotKind: "shop", w: 2 },
                     { name: "CARPETS & BLANKETS", storeys: 1, color: 0xa8483a, shopKind: "clothing", opts: R, lotKind: "shop", w: 1 },
                     { name: "PAPERS, STAMPS & PAWN", storeys: 1, color: 0x5a6b54, shopKind: "pawn", opts: R, lotKind: "shop", w: 1 }],
        homes: [{ name: "Rooms by the Night", storeys: 2, color: 0xc7a877, lotKind: "home", rent: 52, w: 1 }, { name: "Lorryman's Cottage", storeys: 1, color: 0xb79566, lotKind: "home", rent: 46, w: 2 }] },
      coylesiding: { subtitle: "Stock Town", accent: 0x7a3b28, sign: "#f6e3b8",
        civic: [{ name: "STOCKMEN'S BANK", storeys: 2, color: 0x9a5a44, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
                { name: "THE CATTLE CAR", storeys: 2, color: 0x7a3b34, shopKind: "bar", opts: R, lotKind: "shop" }],
        commercial: [{ name: "BOOT & SADDLE", storeys: 1, color: 0x8a5f3c, shopKind: "clothing", opts: R, lotKind: "shop", w: 2 },
                     { name: "COYLE STOCKYARD SUPPLY", storeys: 1, color: 0x9c7b4e, shopKind: "hardware", opts: R, lotKind: "shop", w: 2 },
                     { name: "AUCTION DAY STEAKHOUSE", storeys: 1, color: 0xa5342a, shopKind: "food", opts: R, lotKind: "shop", w: 2 },
                     { name: "VARMINT & RANGE GUNS", storeys: 1, color: 0x5a6b4a, shopKind: "guns", opts: R, lotKind: "shop", w: 1 }],
        homes: [{ name: "Drover's House", storeys: 1, color: 0xb09464, lotKind: "home", rent: 48, w: 2 }, { name: "Bunkhouse", storeys: 1, color: 0x9a6b4a, lotKind: "home", rent: 36, w: 1 }] },
    }[T.id] || null;
    const civic = OWN ? OWN.civic : {
      crossroads: [{ name: N + " CO-OP BANK", storeys: 2, color: 0xb7a279, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
                   { name: "GRANGE HALL", storeys: 2, color: 0xa9895c, shopKind: "bar", opts: R, lotKind: "shop" }],
      elevator:   [{ name: N + " GRAIN EXCHANGE", storeys: 2, color: 0xb9ab8a, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" },
                   { name: "DEPOT TAVERN", storeys: 2, color: 0x9a7a52, shopKind: "bar", opts: R, lotKind: "shop" }],
      river:      [{ name: "FORD TAVERN", storeys: 2, color: 0x8f7450, shopKind: "bar", opts: R, lotKind: "shop" },
                   { name: N + " SAVINGS", storeys: 2, color: 0xb0a07c, shopKind: "bank", opts: { retail: true, facade: "office" }, lotKind: "shop" }],
    }[T.reason] || base.prefabs.civic;
    const commercial = OWN ? OWN.commercial : {
      crossroads: [{ name: "VALLEY GROCER", storeys: 1, color: 0xae8a55, shopKind: "store", opts: R, lotKind: "shop", w: 2 },
                   { name: "FEED & SEED", storeys: 1, color: 0x9c7b4e, shopKind: "hardware", opts: R, lotKind: "shop", w: 2 },
                   { name: "DRY GOODS", storeys: 1, color: 0x8a7a4a, shopKind: "clothing", opts: R, lotKind: "shop", w: 1 }],
      elevator:   [{ name: "IMPLEMENT DEALER", storeys: 1, color: 0x9c7b4e, shopKind: "hardware", opts: R, lotKind: "shop", w: 2 },
                   { name: "DEPOT CAFE", storeys: 1, color: 0xc06a3a, shopKind: "food", opts: R, lotKind: "shop", w: 1 },
                   { name: "MERCANTILE", storeys: 1, color: 0x8a7a4a, shopKind: "clothing", opts: R, lotKind: "shop", w: 1 }],
      river:      [{ name: "MILL STORE", storeys: 1, color: 0xae8a55, shopKind: "store", opts: R, lotKind: "shop", w: 2 },
                   { name: "BAIT & TACKLE", storeys: 1, color: 0x7f8a6a, shopKind: "hardware", opts: R, lotKind: "shop", w: 1 },
                   { name: "PAWN & LOAN", storeys: 1, color: 0x8a7a4a, shopKind: "pawn", opts: R, lotKind: "shop", w: 1 }],
    }[T.reason] || base.prefabs.commercial;
    return Object.assign({}, base, {
      id: T.id, name: T.name, subtitle: OWN ? OWN.subtitle : "Grain Town", biome: T.id,
      palette: OWN ? Object.assign({}, base.palette, { accent: OWN.accent, sign: OWN.sign }) : base.palette,
      cols: 2, rows: 2, blockW: 56, blockD: 44, roadW: 12, density: 0.6,
      prefabs: { civic: civic, commercial: commercial, residential: OWN ? OWN.homes : base.prefabs.residential, default: base.prefabs.default },
    });
  }
  function grainCfg(T) {
    const tpl = grainTemplate(T); if (!tpl) return null;
    const hx = 74, hz = 62;
    const rect = { minX: T.cx - hx, maxX: T.cx + hx, minZ: T.cz - hz, maxZ: T.cz + hz };
    const rng = lcg((Math.abs(T.cx) * 73856093) ^ (Math.abs(T.cz) * 19349663) ^ (CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170));
    // where the link from the big road arrives (towngen.js: that street is
    // Main Street): a road along x reaches the town from the north or south
    const vert = T.side === "E" || T.side === "W";
    const sgn = vert ? (T.roadAt < T.cx ? -1 : 1) : (T.roadAt < T.cz ? -1 : 1);
    const gate = vert ? { x: T.cx + sgn * hx, z: T.cz, horiz: true, half: GRAIN_HALF } : { x: T.cx, z: T.cz + sgn * hz, horiz: false, half: GRAIN_HALF };
    const keepClear = vert
      ? [{ minX: sgn > 0 ? T.cx + hx - 1 : T.cx - hx - 45, maxX: sgn > 0 ? T.cx + hx + 45 : T.cx - hx + 1, minZ: T.cz - (GRAIN_HALF + 5), maxZ: T.cz + (GRAIN_HALF + 5) }]
      : [{ minX: T.cx - (GRAIN_HALF + 5), maxX: T.cx + (GRAIN_HALF + 5), minZ: sgn > 0 ? T.cz + hz - 1 : T.cz - hz - 45, maxZ: sgn > 0 ? T.cz + hz + 45 : T.cz - hz + 1 }];
    return { tpl: tpl, rect: rect, cfg: Object.assign({}, tpl, {
      cx: T.cx, cz: T.cz, rng: rng, region: rect, name: tpl.name, district: T.id,
      skyline: tpl.skyline, integratedSkyline: true, gates: [gate], keepClear: keepClear,
    }) };
  }
  // the road frame of a town: u along the road (0 at the link), v from the
  // road's centreline toward the town
  function grainFrame(T) {
    const vert = T.side === "E" || T.side === "W";
    const vs = (T.side === "N" || T.side === "W") ? 1 : -1;
    return { vert: vert, vs: vs, w: function (u, v) { return vert ? { x: T.roadAt + vs * v, z: T.cz + u } : { x: T.cx + u, z: T.roadAt + vs * v }; } };
  }
  function grainLink(city, root, T, tpl, town) {
    const F = grainFrame(T);
    // the town street the link meets: Main Street, on the link's line, end
    // on at the town's edge (city/townplan.js); else the street parallel to
    // the road, nearest it
    const endOn = streetEndOn(town, F.vert, F.vert ? T.cz : T.cx, -F.vs);
    let best = null;
    if (!endOn) for (const r of town.roads || []) {
      if (!!r.vertical !== F.vert) continue;
      const c = F.vert ? r.x : r.z;
      if (!best || Math.abs(c - T.roadAt) < Math.abs((F.vert ? best.x : best.z) - T.roadAt)) best = r;
    }
    if (!best && !endOn) return;
    const sc = endOn ? endOn.c : F.vert ? best.x : best.z;     // that street's centreline (or its end)
    const vStreet = (sc - T.roadAt) * F.vs, vEdge = endOn ? vStreet : vStreet - (best.w || 12) / 2;
    if (vEdge - T.half < 1) return;
    const a = F.w(0, T.half), b = F.w(0, vEdge);
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, { path: [a, b], width: GRAIN_W, lanesPerDir: 1, median: false, laneW: 3.6, theme: "asphalt",
        registerRoads: false, owner: T.id, guardrail: false });
    }
    const lo = F.w(0, T.half - 0.5), hi = F.w(0, vEdge + 0.5);
    CBZ.registerCityRegion(city, { name: T.name + " Link", subtitle: "Country Road", kind: "rect", road: true,
      minX: Math.min(lo.x, hi.x) - GRAIN_HALF, maxX: Math.max(lo.x, hi.x) + GRAIN_HALF,
      minZ: Math.min(lo.z, hi.z) - GRAIN_HALF, maxZ: Math.max(lo.z, hi.z) + GRAIN_HALF, pad: 1 });
    if (city.roads) {
      // the record runs centreline to centreline (the road -> the town street)
      const r0 = T.roadAt, r1 = sc, rl = Math.min(r0, r1), rh = Math.max(r0, r1);
      const link = F.vert ? { x: (rl + rh) / 2, z: T.cz, vertical: false, len: rh - rl } : { x: T.cx, z: (rl + rh) / 2, vertical: true, len: rh - rl };
      Object.assign(link, { district: "highway", w: GRAIN_W, lanesPerDir: 1, laneW: 3.6, rural: true, owner: T.id, name: T.name + " Link" });
      if (CBZ.roadClamp) CBZ.roadClamp(link, { owner: T.id });
      city.roads.push(link);
    }
  }
  /* THE SIDING: a stub of track off the road side of the elevator, ballast,
     ties and two rails, with a string of covered hoppers standing at the
     silos. One merged mesh per material, colliders on the cars. The cars
     are city/railstock.js's covered hoppers. */
  function grainSiding(root, T) {
    const F = grainFrame(T), V = T.half + 19, U0 = 70, U1 = 240;
    const A = F.w(U0, V - 3), B = F.w(U1, V + 3);
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: Math.min(A.x, B.x), maxX: Math.max(A.x, B.x), minZ: Math.min(A.z, B.z), maxZ: Math.max(A.z, B.z), pad: 4, name: T.id + " siding" });
    const geo = { ballast: [], tie: [], rail: [] };
    const box = function (list, u, y, v, lu, h, lv) {
      const c = F.w(u, v), g = new THREE.BoxGeometry(F.vert ? lv : lu, h, F.vert ? lu : lv);
      g.translate(c.x, y, c.z); list.push(g);
    };
    const L = U1 - U0, um = (U0 + U1) / 2;
    box(geo.ballast, um, 0.12, V, L, 0.24, 3.4);
    if (CBZ.platforms) { const a = F.w(U0, V - 1.7), b = F.w(U1, V + 1.7); CBZ.platforms.push({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), top: 0.24 }); }   // (the bed is walked on, not in)
    for (let u = U0 + 0.4; u < U1; u += 0.65) box(geo.tie, u, 0.28, V, 0.24, 0.1, 2.5);
    for (const s of [-0.72, 0.72]) box(geo.rail, um, 0.4, V + s, L, 0.14, 0.08);
    // the hoppers: five three-bay covered hoppers (city/railstock.js: slab
    // sides with posts, sloped ends, an arched roof with its hatch, the bays
    // and gates under the floor, trucks on the rails, ladders, couplers),
    // coupled at the silos, in the grey and the brown of two owners' fleets.
    // ONE merged mesh for the string, rail top at y 0.47.
    const cars = [], hop = [];
    for (let k = 0; k < 5; k++) {
      const u = 100 + k * 16.2;
      if (CBZ.railStock) {
        const brown = ((k * 7 + Math.floor(Math.abs(T.cx))) % 5) < 2;          // two owners' cars in the string
        const g = CBZ.railStock.coveredHopper({ body: brown ? [0.27, 0.15, 0.1] : [0.55, 0.56, 0.55] });
        const c0 = F.w(u, V);
        // railstock's +z is along the track; the track runs along u
        g.rotateY(F.vert ? 0 : Math.PI / 2);
        g.translate(c0.x, 0.47, c0.z);
        hop.push(g);
      }
      const c = F.w(u, V), hu = 8.1, hv = 1.6;
      cars.push(F.vert ? { minX: c.x - hv, maxX: c.x + hv, minZ: c.z - hu, maxZ: c.z + hu } : { minX: c.x - hu, maxX: c.x + hu, minZ: c.z - hv, maxZ: c.z + hv });
    }
    if (hop.length) {
      const hg = BGU && BGU.mergeBufferGeometries ? BGU.mergeBufferGeometries(hop) : hop[0];
      const hm = new THREE.Mesh(hg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      hm.castShadow = true; hm.receiveShadow = true; hm.matrixAutoUpdate = false; hm.updateMatrix();
      hm.name = T.id + "-hoppers"; root.add(hm);
    }
    const add = function (list, col) {
      if (!list.length) return;
      const g = BGU && BGU.mergeBufferGeometries ? BGU.mergeBufferGeometries(list) : list[0];
      const m = new THREE.Mesh(g, cmat(col));
      m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      m.name = T.id + "-siding"; root.add(m);
    };
    add(geo.ballast, 0x6e6a62); add(geo.tie, 0x2c241d); add(geo.rail, 0x8a8c90);
    if (CBZ.colliders) for (const c of cars) CBZ.colliders.push({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, y0: 0, y1: 4.9 });
  }
  /* WHAT A TOWN HAS THAT NO OTHER HAS (city/farm_town_works.js): built as the
     last part of the town's own build, so a streamed world raises it, parks it
     and takes it down with the town, and never without. */
  function townExtra(city, id, place, town) {
    const f = CBZ.townExtras && CBZ.townExtras[id]; if (typeof f !== "function") return;
    try { f(city, place, town); } catch (e) { console.error("[town extra] " + id, e); }
  }
  function buildGrainTown(city, T) {
    const G = grainCfg(T);
    if (!G || typeof CBZ.buildTown !== "function") return;
    const root = city.root; if (!root) return;
    if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }
    const town = CBZ.buildTown(root, G.cfg);
    if (!town) return;
    // the pad under the town's own grid, 10 cm past its outer street edges in
    // a road shoulder's gravel (a metre past them in sand, and at +9 m before
    // that, it was a band of bare sand framing the town on the grass)
    { const R0 = town.rect; addPad(root, (R0.minX + R0.maxX) / 2, (R0.minZ + R0.maxZ) / 2, R0.maxX - R0.minX + 0.2, R0.maxZ - R0.minZ + 0.2, SHOULDER, 0.018); }
    CBZ.registerCityRegion(city, {
      name: T.name, subtitle: G.tpl.subtitle, biome: T.id, kind: "rect",
      minX: G.rect.minX, maxX: G.rect.maxX, minZ: G.rect.minZ, maxZ: G.rect.maxZ, pad: 8,
    });
    grainLink(city, root, T, G.tpl, town);
    if (T.reason === "elevator") grainSiding(root, T);
    townExtra(city, T.id, T, town);
    if (CBZ.registerWorkAnchor && town.lots && town.lots.length) {
      const shops = town.lots
        .filter(function (l) { return l.building && l.building.shop && l.building.vendorSpot; })
        .sort(function (a, b) { return Math.hypot(a.cx - T.cx, a.cz - T.cz) - Math.hypot(b.cx - T.cx, b.cz - T.cz); })
        .slice(0, 2);
      for (const s of shops) {
        try {
          CBZ.registerWorkAnchor({ biome: T.id, kind: "shop", role: "shopkeeper", x: s.cx, z: s.cz, cap: 1,
            spots: [{ x: s.building.vendorSpot.x, z: s.building.vendorSpot.z }], home: { x: s.cx, z: s.cz } });
        } catch (e) {}
      }
    }
  }
  const grainBuilders = [];
  for (const T of GRAIN) {
    const build = function (city) {
      try { buildGrainTown(city, T); } catch (e) { try { console.error("[graintown]", T.id, e); } catch (e2) {} }
    };
    CBZ.addLandmass(build, 34);
    grainBuilders.push(build);
  }

  // ---- register ALL four as ONE landmass builder (order 34: after biomes/
  //      placement). Each city is independently try/caught so one bad city can
  //      never sink the rest of the world (worldmap contract). --------------
  // ONE BUILDER PER CITY (same order, same sequence): a city slice or the
  // streamed live city (core/slice.js, core/citystream.js) skips a builder
  // whose footprint it cannot see, so four cities in one builder meant the
  // phone built all four (~80k meshes) to see a corner of one.
  const cityBuilders = [];
  for (const place of PLACEMENTS) {
    const build = function (city) {
      try { buildMiniCity(city, place); } catch (e) { try { console.error("[minicity]", place.id, e); } catch (e2) {} }
    };
    CBZ.addLandmass(build, 34);
    cityBuilders.push(build);
  }

  // THE FAR PLANS (city/metro.js BUILT): each town's own, from the same
  // recipe its builder takes, and the builder's: a world that does not run a
  // town's builder has no copy of that town on its horizon. In the order
  // they always stood: the four cities, then the grain towns.
  const farPlans = (CBZ.farPlans = CBZ.farPlans || []);
  PLACEMENTS.forEach(function (place, i) {
    farPlans.push({ builder: cityBuilders[i], plan: function () {
      const T = CBZ.planTown ? townCfg(place) : null;
      return T ? CBZ.planTown(T.cfg) : [];
    } });
  });
  GRAIN.forEach(function (T, i) {
    farPlans.push({ builder: grainBuilders[i], plan: function () {
      const G = CBZ.planTown ? grainCfg(T) : null;
      return G ? CBZ.planTown(G.cfg) : [];
    } });
  });
})();
