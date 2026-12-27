/* ============================================================
   city/biome_snow.js: PINECREST AND THE SLOPES OF MOUNT MERCY.

   A landmass module (see worldmap.js CONTRACT). The mountains themselves,
   their shape, ground, snow and woods, are city/snow_range.js (CBZ.mercy).
   Here is what people have put there: the village, the ski lodge, the
   chairlift, the run's gates, a hunter's cabin, the road up from the valley,
   and the people who work there.

   The order: the range is carved first (everything stands on it), then the
   village and the rest; the range is laid and its woods are planted after
   the country's plate (city/continent.js, order 97), because it stands on
   that.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.mercy) return;
  const MERCY = CBZ.mercy, heightAt = MERCY.height;

  // The interior is authored in the STAGE-1 frame (every lodge, lift and town
  // literal below); (DX, DZ) carries it to where the world plan stands it.
  const DX = MERCY.dx, DZ = MERCY.dz;
  const { minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ } = CBZ.mtnMercyBounds, GREAT = CBZ.mtnGreatBounds;
  const CX = (MINX + MAXX) / 2, CZ = (MINZ + MAXZ) / 2, HX = (MAXX - MINX) / 2, HZ = (MAXZ - MINZ) / 2;
  const FSC = (CBZ.worldFootScale && CBZ.worldFootScale("snow")) || 1;   // linear footprint scale
  // Mercy Causeway south terminus. The lane (x 458..482) runs from the snow
  // shore toward the speedway; when the speedway's own annex causeway
  // (island_speedway.js: horizontal leg at ACCESS_Z, x 336..ACCESS_X+12)
  // has slid east across the lane (stage-2 dial), the lane ends BUTTED on
  // that leg's north edge and hands traffic to it — two decks at one level
  // must join, not overlap. Compact world (leg west of the lane): authored
  // -530, byte-identical.
  const _SPOFF = (CBZ.worldOff && CBZ.worldOff("speedway")) || { dx: 0, dz: 0 };
  const _SP_ACCESS_X = (490 + _SPOFF.dx) - 98, _SP_ACCESS_Z = (-350 + _SPOFF.dz) - 190;
  const CAUSEWAY_HANDOFF_Z = (_SP_ACCESS_X + 12 > 458 + DX) ? (_SP_ACCESS_Z - 12) : -530;

  // THE LANE, IN ONE PLACE. The deck, the berms, the reserve rect, the region
  // record, the road record and the island-clearance test below all need the
  // same x-span, and four of them used to retype it. `HW` is the DECK half
  // width (buildHighway width 24); `OUTER_HW` includes the snow berms, whose
  // outer faces sit at ±13.2 ± 1.1 — that is the widest thing the corridor
  // actually puts on the ground and therefore the thing that has to clear.
  const CW_CX = 470 + DX, CW_HW = 12, CW_OUTER_HW = 14.3;
  // PINECREST ROAD (layout wave 2): the Mercy causeway stopped at the shore and
  // Pinecrest stood 210 m inside the island with no road to it (the audit's
  // "road island"). A two-lane resort road carries on from the causeway's
  // north end up to the main street's west end and turns into it, on ground
  // the range keeps level (snow_range.js LEVEL). Authored frame.
  const PINE_ROAD = { x: 470, mainZ: -1230, half: 5.5 };
  const TOWN_CX = 640 + DX, TOWN_CZ = -1230 + DZ, TOWN_HX = 110, TOWN_HZ = 80;
  const TOWN = { minX: TOWN_CX - TOWN_HX, maxX: TOWN_CX + TOWN_HX, minZ: TOWN_CZ - TOWN_HZ, maxZ: TOWN_CZ + TOWN_HZ };
  function townLcg(seed) {
    let s = seed >>> 0 || 1;
    return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }
  function townConfig() {
    if (!(CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.pinecrest)) return null;
    const seedX = TOWN_CX - DX, seedZ = TOWN_CZ - DZ;
    const trng = townLcg((Math.abs(seedX) * 73856093) ^ (Math.abs(seedZ) * 19349663) ^ (CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170));
    return Object.assign({}, CBZ.CITY_TEMPLATES.pinecrest, {
      cx: TOWN_CX, cz: TOWN_CZ, region: TOWN, rng: trng,
      name: "Pinecrest", district: "snow", integratedSkyline: true,
      // Pinecrest Road (below) comes in at the west end of the main street
      gates: [{ x: TOWN.minX, z: TOWN_CZ, horiz: true, half: 5.5 }],
    });
  }

  /* ==========================================================================
     THE CAUSEWAY DRIVES THROUGH A CITY, AND IT ALWAYS HAS.

     MEASURED, not assumed. With the shipped dials (snow dx 0, speedway dx 400)
     the hand-off above resolves to z = -552, so the deck runs from the snow
     shore (MAXZ = -2620) south to -552 at x 458..482, berms 455.7..484.3.

     The Commerce Annex — city/expansion.js — is a 120 m disc at
     (city.maxX + 215, city.center.z) = (380, -700) with a 14 m sand ring, so
     it occupies x 246..514, z -834..-566. At the deck's WEST edge (455.7) the
     island's half-chord in z is sqrt(134^2 - 75.7^2) = 110.4, i.e. the island
     spans z -810.4..-589.6 right where the lane is. The lane's z-span covers
     that whole interval, so ~200 m of 24 m concrete deck and white snow berms
     at y 0..0.6 lie across the island's east side, over its street grid, with
     island ground at y 0 and island asphalt at y 0.05. That z-fight is the
     owner's "ghost city next to the real city".

     It is NOT a regression from the world re-lay — it has been true since this
     lane was first derived from the speedway — and it escaped every clearance
     rule in the game twice over: the deck is raw GEOMETRY (roadrules.js only
     clamps `city.roads` records) and the name "Mercy Causeway" matches its
     CONNECTOR exemption. The annex was also missing from `city.regions`
     entirely until expansion.js registered it, so nothing could even SEE it.

     THE ISLAND CANNOT DODGE. West of the lane is the mainland's harbour bay
     ring; east is the Ironjaw Arena, whose region is a 120 m disc at
     (640, -950) with pad 6 — its west edge is x 514 and the annex's sand ring
     ends at x 514. There is literally a zero-metre gap. So the CORRIDOR moves,
     and the only move available is to stop short.

     WHAT THIS DOES. The deck now TERMINATES at the island's north shore, which
     is roadrules.js's own DESTINATION RULE: a road is allowed to reach where it
     is going. The alpine causeway lands ON the Commerce Annex instead of
     driving over it, and the Ironjaw Arena's approach causeway (x 482..527 at
     z -950) is 130 m NORTH of the new terminus, so the arena keeps its link to
     the mountain. WHAT IS LOST, stated plainly: the butt-joint onto the
     speedway's annex leg at z -540. That leg runs east-west 26 m off the
     island's south beach across its whole width, so the through-route is the
     annex's own street grid — and building that link belongs in expansion.js,
     not here.

     DERIVED, NEVER TYPED. The cut is computed from `city.annex`'s published
     cx/cz/radius at BUILD time (expansion.js runs inside buildCity, before
     cityWorldGeo runs any landmass builder, so the record exists). A
     hard-coded z is exactly what produced this bug. No rng, no Math.random,
     idempotent — a rebuild recomputes the same number.

     AND THEN IT LANDS. Stopping at the shore left the deck ending square over
     the bay, 36 m off the island's northernmost street — the owner's "roads
     end abruptly", on the one causeway that brings the mountain down to the
     city. The lane is published below (CBZ.annexPorts) so expansion.js runs
     the island's north street east until the lane's whole deck width sits on
     it, and the deck carries on across the beach to T FLUSH onto that
     street's north edge (`annex.streets.north`). The island's avenue under
     the lane stops at that same street, so nothing lies beneath the deck:
     the ghost-city overlap above cannot come back.
     ========================================================================== */
  const ANNEX_SAND = 14;      // expansion.js's beach ring (terrainFlattenUnder R+14)
  const ANNEX_MARGIN = 8;     // shoulder between the deck's end and the sand
  const CW_DECK_HALF = CW_HW + 2.4;   // highways.js: 0.6 median + 3 x 3.6 lanes + 3 m shoulder
  CBZ.annexPorts = (CBZ.annexPorts || []).filter(function (p) { return p && p.name !== "Mercy Causeway"; });
  CBZ.annexPorts.push({ name: "Mercy Causeway", side: "north", x: CW_CX, half: CW_DECK_HALF });
  // where the lane meets the island's sand (the old terminus), or null
  function annexShoreZ(city) {
    const A = city && city.annex;
    if (!A || A.radius == null || A.cx == null || A.cz == null) return null;
    // The first part of the corridor that would touch the island is whichever
    // berm edge is nearest its centre — not the centreline.
    const x0 = CW_CX - CW_OUTER_HW, x1 = CW_CX + CW_OUTER_HW;
    const dx = A.cx < x0 ? (x0 - A.cx) : (A.cx > x1 ? (A.cx - x1) : 0);
    const RR = A.radius + ANNEX_SAND + ANNEX_MARGIN;
    if (dx >= RR) return null;                        // the lane misses it entirely
    // south is +z here (the snow shore is the most negative), so "north of
    // the island" is the SMALLER z of the two.
    return A.cz - Math.sqrt(RR * RR - dx * dx);
  }
  function causewayCut(city) {
    const shore = annexShoreZ(city);
    if (shore == null) return CAUSEWAY_HANDOFF_Z;
    // land on the island's north street when it reaches the whole lane
    const S = city.annex.streets && city.annex.streets.north;
    if (S && S.x0 <= CW_CX - CW_DECK_HALF + 0.5 && S.x1 >= CW_CX + CW_DECK_HALF - 0.5 && S.z - S.hw > shore) {
      return Math.min(CAUSEWAY_HANDOFF_Z, S.z - S.hw);
    }
    return Math.min(CAUSEWAY_HANDOFF_Z, shore);
  }
  // WHERE THE VALLEY HIGHWAY MEETS THIS ROAD (the world plan's route R3 tees
  // into it from the east): north of that junction the road is the two-lane
  // resort road, south of it the valley's six-lane trunk. null = no plan.
  const NET_HALF = 15.3;      // a network freeway's deck half width (city/highwaynet.js)
  function valleyHighwayZ() {
    const R = CBZ.worldPlan && CBZ.worldPlan.routes;
    if (!R) return null;
    for (const r of R) {
      if (r.id !== "R3" || !r.pts || !r.pts.length) continue;
      const p = r.pts[0];
      if (Math.abs(p[0] - CW_CX) < 1 && p[1] > MAXZ + 40 && p[1] < CAUSEWAY_HANDOFF_Z - 200) return p[1];
    }
    return null;
  }
  // Re-derived at the top of the landmass builder; the parse-time value is the
  // degrade-safe fallback for a build with no annex at all.
  let CAUSEWAY_MAXZ = CAUSEWAY_HANDOFF_Z;

  // local seeded rng — never touch Math.random (determinism contract)
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const COL = {
    rock: 0x74736f, timber: 0x7a5638, timberDk: 0x5e4129, roofSnow: 0xf0f3f5,
    steel: 0x8a8f97, cable: 0x3a3d42, chair: 0xc23a3a, ember: 0xff7a2a, flag: 0xd23b3b,
  };

  // Buildings are laid out before the landmass builders run: the ground under
  // each stays level, however the range comes to lie.
  function builtLots(city) {
    const out = [];
    for (const lot of (city.lots || []).concat(city.annex && city.annex.lots || [])) {
      const b = lot && lot.building;
      if (!b || !Number.isFinite(+lot.cx) || !Number.isFinite(+lot.cz)) continue;
      out.push({ cx: +lot.cx, cz: +lot.cz, hx: Math.max(8, +lot.w || +b.w || +b.width || 12) / 2 + 10, hz: Math.max(8, +lot.d || +b.d || +b.depth || 12) / 2 + 10 });
    }
    return out;
  }

  // the range's picture and its woods, once the country's plate stands
  let layRange = null;
  const all = function (it) { while (!it.next().done) {} };
  function buildSnow(city) {
    const root = city.root;
    // where the causeway stops, decided against the world that actually exists
    // (causewayCut): the layout reserve, the deck, the region and the road
    // record all read it
    CAUSEWAY_MAXZ = causewayCut(city);
    const cmat = CBZ.cmat || CBZ.mat;
    // seeded in the authored frame: the village keeps its street plan wherever
    // the world plan stands the mountain
    const rng = mulberry((CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170) ^ (((CX - DX) * 73856093) ^ ((CZ - DZ) * 19349663)));
    const mRock = cmat(COL.rock), mSteel = cmat(COL.steel);
    const mTimber = cmat(COL.timber), mTimberDk = cmat(COL.timberDk);
    function pushCol(minX, maxX, minZ, maxZ, y0, y1, ref) {
      const c = { minX, maxX, minZ, maxZ, ref: ref || null };
      if (y0 != null) c.y0 = y0;
      if (y1 != null) c.y1 = y1;
      CBZ.colliders.push(c);
      return c;
    }
    function box(x, y, z, w, h, d, m, solid) {
      const me = new THREE.Mesh(CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d), m);
      me.position.set(x, y, z);
      me.castShadow = true; me.receiveShadow = true;
      root.add(me);
      if (solid) pushCol(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2, me);
      return me;
    }

    // ---- PINECREST, the resort village (recipe in citytemplates.js), on the
    // level ground under the slopes. No tree, no rock in it.
    const HAS_TOWN = typeof CBZ.buildTown === "function" && !!(CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.pinecrest);
    function inTown(x, z) {
      // (the village runs on past its last street: houses, lanes, the chapel,
      // up to 37 m out, city/townplan.js. Its own grid is 8 m inside TOWN in x
      // and 18 m inside in z.)
      return HAS_TOWN && x > TOWN.minX - 32 && x < TOWN.maxX + 32 && z > TOWN.minZ - 22 && z < TOWN.maxZ + 22;
    }
    const layout = CBZ.worldLayout;
    // Declare the resort's future landmarks before anything is scattered.
    if (layout) {
      if (HAS_TOWN) layout.reserve("snow:pinecrest", TOWN, { pad: 34 });
      layout.reserveCircle("snow:lake", 180 + DX, -1380 + DZ, 104, { pad: 2 });
      layout.reserve("snow:lodge", { minX: 344 + DX, maxX: 376 + DX, minZ: -1264 + DZ, maxZ: -1236 + DZ }, { pad: 8 });
      layout.reserve("snow:cabin", { minX: MERCY.cabin.x - 10 + DX, maxX: MERCY.cabin.x + 10 + DX, minZ: MERCY.cabin.z - 10 + DZ, maxZ: MERCY.cabin.z + 10 + DZ }, { pad: 8 });
      layout.reserve("snow:ski-run", { minX: 448 + DX, maxX: 492 + DX, minZ: -1735 + DZ, maxZ: -1285 + DZ }, { pad: 5 });
      layout.reserve("snow:lift", { minX: 226 + DX, maxX: 484 + DX, minZ: -1734 + DZ, maxZ: -1166 + DZ }, { pad: 5 });
      // north end = the snow shore (rides the dial); south end stays butted
      // on the speedway leg — the deck STRETCHES as the island moves away.
      layout.reserve("snow:causeway", { minX: CW_CX - CW_HW, maxX: CW_CX + CW_HW, minZ: MAXZ, maxZ: CAUSEWAY_MAXZ }, { pad: 3 });
      layout.reserve("snow:pinecrest-road", { minX: PINE_ROAD.x + DX - PINE_ROAD.half, maxX: PINE_ROAD.x + DX + PINE_ROAD.half, minZ: PINE_ROAD.mainZ + DZ - PINE_ROAD.half, maxZ: MAXZ }, { pad: 4 });
      layout.reserve("snow:pinecrest-road-2", { minX: PINE_ROAD.x + DX, maxX: 530 + DX, minZ: PINE_ROAD.mainZ + DZ - PINE_ROAD.half, maxZ: PINE_ROAD.mainZ + DZ + PINE_ROAD.half }, { pad: 4 });
      layout.reserve("snow:lodge-road", { minX: 354 + DX, maxX: PINE_ROAD.x + DX, minZ: -1244 + DZ, maxZ: -1224 + DZ }, { pad: 4 });
      layout.reserve("snow:cabin-track", { minX: MERCY.cabin.x + DX - 5, maxX: MERCY.cabin.x + DX + 5, minZ: MERCY.cabin.z + DZ + 2, maxZ: TOWN.minZ }, { pad: 3 });
      MERCY.summits.forEach(function (m, i) {
        layout.reserveCircle("snow:massif-family:" + i, m.x, m.z, m.z > MINZ ? 200 : 320, { pad: 24, kind: "massif", source: "snow-terrain" });
      });
    }
    function claimNature(x, z, r) { return !layout || layout.claimNature(x, z, r, { pad: 0.35 }); }
    function openNature(x, z, r) { return !layout || layout.canPlaceNature(x, z, r, { pad: 0.2 }); }

    // the ground, for everybody who asks the city for a height (world/city floor, physics, traffic, wildlife)
    const within = function (b, x, z) { return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ; };
    CBZ.snowTerrainHeightAt = function (x, z) { return within(CBZ.mtnMercyBounds, x, z) ? MERCY.relief(x, z) : 0; };
    CBZ.snowTerrainNormalAt = MERCY.normal;
    CBZ.snowRunXAt = MERCY.run.x;
    CBZ.greaterSnowTerrainHeightAt = function (x, z) { return within(GREAT, x, z) ? heightAt(x, z) : 0; };
    CBZ.greaterSnowTerrainNormalAt = MERCY.normal;
    const F = MERCY.field;
    if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(function (x, z) { return MERCY.relief(x, z) > 0 ? heightAt(x, z) : 0; },
      { name: "Mercy Range terrain", biome: "snow", bounds: { minX: F.x0, maxX: F.x0 + F.w, minZ: F.z0, maxZ: F.z0 + F.d } });
    CBZ.cityDistantLandmarkFar = Math.max(CBZ.cityDistantLandmarkFar || 0, 5600);
    if (CBZ.makeBiomeEdgeRing) CBZ.makeBiomeEdgeRing(root, {
      cx: CX, cz: CZ, hx: HX + 20, hz: HZ + 20, feather: 20, segments: 20,
      spread: { west: 220 * FSC, east: 230 * FSC, north: 430 * FSC, south: 220 * FSC },
      inner: 0x646d55, outer: 0x5a6849, featherNorm: 0.30,       // alpine turf: snow lies where the range holds it
      y: 0.006, seed: 0x53170, owner: "snow",
    });
    if (CBZ.registerBiomeBlend) {
      if (CBZ.worldPlan && CBZ.worldPlan.lobes && CBZ.worldPlan.lobes.snow) CBZ.registerBiomeBlend({
        owner: "snow", name: "Mercy Range snowline", sources: CBZ.worldPlan.lobes.snow,
        inner: 0xd9dfe0, outer: 0x77786c, roundness: 2.75, featherNorm: 0.26, seed: 0x51a3c7,
      });
      CBZ.registerBiomeBlend({
        owner: "snow", name: "Greater Mercy alpine catchments",
        sources: MERCY.summits.filter(function (m) { return m.z < MINZ; }).map(function (m) { return { x: m.x, z: m.z, rx: 700, rz: 640 }; }),
        inner: 0x676e58, outer: 0x5c684b, roundness: 2.75, featherNorm: 0.30, seed: 0x6a4e91,
      });
    }

    // On a phone the village, the lift and the road are built as the player
    // comes near (core/citystream.js). The range is there from the start: seen
    // from afar it is a few squares.
    const _snowStream = !!(CBZ.isMobileDevice && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt);
    const noTrees = function (x, z) {
      if (Math.hypot(x - MERCY.lake.x, z - MERCY.lake.z) < 104 || inTown(x, z)) return true;
      if (Math.abs(x - CW_CX) < 26 && z > MAXZ - 120) return true;
      return !openNature(x, z, 1.4);
    };
    layRange = function* () { yield* MERCY.lay(root); yield* MERCY.wood(root, noTrees); };
    MERCY.ice(root);
    const lift = { chairIM: null, baseX: MERCY.lift.bx + DX, baseZ: MERCY.lift.bz + DZ, topX: MERCY.lift.tx + DX, topZ: MERCY.lift.tz + DZ, towerTopY: 16, chairY: 10, n: 8, t: 0 };
    function placeChairs(t) {
      if (!lift.chairIM) return;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(lift.ux, lift.uz));
      for (let i = 0; i < lift.n; i++) {
        // loop fraction 0..1 along the up strand (down strand offset by half)
        let f = ((i / lift.n) + t) % 1;
        const off = (i % 2 === 0) ? 1.4 : -1.4;        // alternate strands
        const x = lift.baseX + (lift.topX - lift.baseX) * f + lift.uz * off;
        const y = lift.cableY0 + (lift.cableY1 - lift.cableY0) * f - 1.2;
        const z = lift.baseZ + (lift.topZ - lift.baseZ) * f - lift.ux * off;
        v.set(x, y, z); m4.compose(v, q, s); lift.chairIM.setMatrixAt(i, m4);
      }
      lift.chairIM.instanceMatrix.needsUpdate = true;
    }

    // ---- the valley's own firs: a scatter round the lake, the lodge and the
    // road, on ground a tree can stand on
    const firs = (function* () {
      const list = [], up = new THREE.Vector3();
      for (const p of CBZ.cityScatterInRegion({ kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ }, 130, rng, 60)) {
        if (Math.hypot(p.x - MERCY.lake.x, p.z - MERCY.lake.z) < 104 || Math.abs(p.x - CW_CX) < 26 && p.z > MAXZ - 120 || inTown(p.x, p.z)) continue;
        if (MERCY.normal(p.x, p.z, up).y < 0.69 || !claimNature(p.x, p.z, 2.2)) continue;
        list.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), h: 7 + rng() * 11 });
      }
      yield;
      yield* MERCY.plant(root, "resort-pines", list, { solid: true, site: "snow" });
    })();

    function buildSnowResort() {
    // (the resort's own draws come after the firs')
    all(firs);

    // ---- boulders out of the slopes ---------------------------------------
    (function rocks() {
      const RC = 40;
      // the ONE rock factory (world/rockscliffs.js): cleaved, bedded, weathered
      // boulders, radius 1.1 like the dodecahedron they replace
      const rockG = CBZ.makeRock ? CBZ.makeRock(1.1, 0x5a0c41, 1) : new THREE.DodecahedronGeometry(1.1, 0);
      const rockIM = new THREE.InstancedMesh(rockG, rockG.attributes.color && CBZ.rockMaterial ? CBZ.rockMaterial(COL.rock) : mRock, RC);
      rockIM.castShadow = true; rockIM.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
      const region = { kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ };
      const pr = CBZ.cityScatterInRegion(region, RC, rng, 70);
      let rn = 0;
      for (let i = 0; i < RC; i++) {
        const a = pr[i], sc = 0.7 + rng() * 1.8;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
        if (!inTown(a.x, a.z) && claimNature(a.x, a.z, Math.max(0.9, sc * 0.9))) {
          const ry = 0.7 + rng() * 0.5;
          s.set(sc, sc * ry, sc); v.set(a.x, heightAt(a.x, a.z) + sc * 0.35, a.z);
          m4.compose(v, q, s); rockIM.setMatrixAt(rn++, m4);
          if (!(CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false)) {
            const rr = 1.1 * sc * 0.92;          // rockG radius 1.1, inset for the facets
            const gy2 = heightAt(a.x, a.z);
            pushCol(a.x - rr, a.x + rr, a.z - rr, a.z + rr, 0, gy2 + sc * 0.35 + 1.1 * sc * ry, null);
          }
        }
      }
      rockIM.count = rn;
      rockIM.instanceMatrix.needsUpdate = true;
      rockIM.userData.sceneryScale = true;
      root.add(rockIM);
    })();

    // ---- SKI LODGE (enterable; fireplace + warm interior) ----------------
    (function lodge() {
      const lx = 360 + DX, lz = -1250 + DZ, w = 22, d = 16, storeys = 2;
      let b = null;
      if (CBZ.cityMakeBuilding) {
        b = CBZ.cityMakeBuilding(root, lx, lz, w, d, storeys, COL.timber, 0, { stairs: true });
        // Upstairs are the guest rooms; the ground floor is the lodge itself
        // (below). It used to be stamped with the same flats as upstairs:
        // bedrooms and kitchenettes off a corridor, no lobby, no hearth.
        if (b && CBZ.cityFurnishApartment) {
          // its upper floor is the lodge's guest rooms, each with its bathroom
          // (interior_programs.js reads this: no kitchen in a room to let)
          b.hotelRooms = true;
          const fh = b.FH || 4;
          const own = !!(CBZ.outskirts && CBZ.outskirts.lodgeGround && CBZ.airfieldParts && b.clearFloorPoint);
          for (let k = own ? 1 : 0; k < storeys; k++) CBZ.cityFurnishApartment(b, k * fh, ((lx | 0) + (lz | 0) + k) >> 1);
        }
      } else {
        b = box(lx, 4, lz, w, 8, d, mTimber, true);
      }
      // THE GREAT ROOM: the front desk, a stone fireplace with sofas round
      // it, dining tables, a ski rack (city/outskirts_kit.js). Before, a white
      // slab floated over the building's own roof, a box chimney hung in the
      // air over it, and the "fireplace" was a glowing box on the front wall.
      let lg = null;
      if (b && b.clearFloorPoint && CBZ.outskirts && CBZ.outskirts.lodgeGround && CBZ.airfieldParts) {
        try { lg = CBZ.outskirts.lodgeGround({ root: root, b: b, fireplace: CBZ.outskirts.fireplace }); }
        catch (e) { console.error("[snow lodge]", e); lg = null; }
      }
      if (lg && lg.hearth) {
        const fl = new THREE.PointLight(COL.ember, 0.9, 16, 2);
        fl.position.set(lg.hearth.x, (lg.hearth.y || 0) + 1.0, lg.hearth.z);
        root.add(fl);
      }
      // register a lot so it reads as a real building on the map, if supported
      if (b && city.lots) {
        city.lots.push({ cx: lx, cz: lz, w, d, kind: "lodge", district: "snow",
          building: Object.assign({}, b, { name: "Alpine Ski Lodge",
            door: { x: lx, z: lz - d / 2 + 1.6, nx: 0, nz: 1 } }) });
      }
      // Ski Lodge Access Spur: 9 m concrete road from PINE_ROAD corner (CW_CX, -1230+DZ)
      // west to the lodge and north to (360+DX, -1240+DZ) in front of the lodge.
      if (CBZ.buildHighway) {
        CBZ.buildHighway(root, {
          path: [
            { x: CW_CX, z: -1230 + DZ },
            { x: lx, z: -1230 + DZ },
            { x: lx, z: -1240 + DZ },
          ],
          smooth: true, filletRadius: 8, filletStep: 3,
          width: 9, lanesPerDir: 1, median: false, laneW: 3.6, theme: "concrete",
          guardrail: false, elevated: false, rng: rng, registerRoads: false,
          heightAt: heightAt,
        });
      }
      if (city.roads) {
        const lBase = { district: "highway", w: 9, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "snow" };
        city.roads.push(Object.assign({ x: (CW_CX + lx) / 2, z: -1230 + DZ, vertical: false, len: Math.abs(CW_CX - lx) }, lBase));
        city.roads.push(Object.assign({ x: lx, z: -1235 + DZ, vertical: true, len: 10 }, lBase));
      }
      // (its name used to hang in the air 4 m over the roof on a board)
    })();

    // ---- one low hunter's cabin at the foot of the east shoulder -----------
    (function mountainCabin() {
      // ---- a small log cabin tucked near the trees — enterable, one room ----
      const cx = MERCY.cabin.x + DX, cz = MERCY.cabin.z + DZ, cw = 9, cd = 7;
      // A real log cabin (city/outskirts_kit.js): stacked notched logs, a
      // plank door, a steep snowy roof, a stone chimney with the fireplace
      // inside, a bunk, a table, a porch and woodpile. It was a glass shop
      // front with a FOR SALE board under a floating white slab.
      let cb = null, cabRec = null;
      if (CBZ.outskirts && CBZ.outskirts.logCabin && CBZ.airfieldParts) {
        try { cabRec = CBZ.outskirts.logCabin({ root: root, x: cx, y: 0, z: cz, ry: Math.PI, w: cw, d: cd }); }
        catch (e) { console.error("[snow cabin]", e); cabRec = null; }
      }
      if (cabRec && CBZ.metroBuiltEvict) CBZ.metroBuiltEvict(cx, cz, cw, cd);
      if (!cabRec && CBZ.cityMakeBuilding) {
        try {
          cb = CBZ.cityMakeBuilding(root, cx, cz, cw, cd, 1, COL.timber, 1, { retail: true, glassKind: "clear", facade: "retail" });
          if (cb && CBZ.cityFurnishApartment) CBZ.cityFurnishApartment(cb, 0, (cx | 0) + (cz | 0));
        } catch (e) { cb = null; }   // never let a rejected opt sink the biome
      }
      if (!cb && !cabRec) box(cx, 2, cz, cw, 4, cd, mTimber, true);   // headless fallback: old sealed shell
      if (!cabRec) {
        box(cx, 4.6, cz, cw + 1.4, 1.6, cd + 1.4, new THREE.MeshLambertMaterial({ color: COL.roofSnow }), false);
        box(cx - 3, 5.4, cz + 2, 1, 2, 1, mTimberDk, false);  // chimney
      }
      const cabL = new THREE.PointLight(0xffd9a0, 0.4, 14, 2);
      cabL.position.set(cabRec ? cabRec.hearth.x : cx, 1.4, cabRec ? cabRec.hearth.z : cz + 3.2); root.add(cabL);
      if (city.lots && (cb || cabRec)) {
        city.lots.push({ cx, cz, w: cw, d: cd, kind: "cabin", district: "snow",
          street: { footway: 0, yLot: 0.03, rural: true },
          // (the kit's cabin is not a makeBuilding shell, but everything that
          //  walks the lot list reads where a building stands and how big it is:
          //  a record with no ox/oz put the before/after camera at NaN)
          building: Object.assign({}, cb || { w: cw, d: cd, group: cabRec.group, ox: cx, oz: cz, storeys: 1, FH: 3.2, wt: 0.3,
            floorTops: [0.14], localDoor: { x: 0, z: cd / 2, nx: 0, nz: -1 } }, { name: "Hunter's Cabin",
            door: { x: cx, z: cz + cd / 2 - 1.6, nx: 0, nz: -1 } }) });
      }
      // 5.5 m gravel/dirt track south from the cabin front to Pinecrest's north edge
      {
        const tz0 = cz + 4, tz1 = TOWN_CZ - TOWN_HZ;
        const tLen = Math.max(2, tz1 - tz0);
        const segZ = 24;
        const trkGeo = new THREE.PlaneGeometry(5.5, tLen, 2, segZ);
        trkGeo.rotateX(-Math.PI / 2);
        const pa = trkGeo.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const wx = cx + pa.getX(i);
          const wz = (tz0 + tz1) / 2 + pa.getZ(i);
          pa.setXYZ(i, wx, heightAt(wx, wz) + 0.08, wz);
        }
        pa.needsUpdate = true; trkGeo.computeVertexNormals(); trkGeo.computeBoundingSphere();
        const trkMat = new THREE.MeshLambertMaterial({
          color: 0x73634c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        const trkMesh = new THREE.Mesh(trkGeo, trkMat);
        trkMesh.name = "snow-cabin-track";
        if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(function (x, z) { return heightAt(x, z) + 0.08; }, { name: "cabin track", minX: cx - 2.75, maxX: cx + 2.75, minZ: tz0, maxZ: tz1 });
        trkMesh.receiveShadow = true;
        root.add(trkMesh);
        if (city.roads) {
          const tBase = { district: "snow", w: 5.5, lanesPerDir: 1, laneW: 2.75, rural: true, track: true, lane: true, noTraffic: true, owner: "snow" };
          city.roads.push(Object.assign({ x: cx, z: (tz0 + tz1) / 2, vertical: true, len: tLen }, tBase));
          city.roads.push(Object.assign({ x: cx, z: cz + 9, vertical: false, len: 10 }, tBase));
        }
      }
      // ---- REST/WARM-UP interaction: a small zone at the fireplace corner ----
      // a hunter ducking out of the cold gets a small HP top-up (mirrors the
      // hospital's healFull idiom in shops.js, just free + tiny + on a cooldown
      // so it reads as "resting by a fire", not a full-heal battery).
      if (CBZ.interactions && CBZ.interactions.registerZone) {
        const warmSpot = cabRec ? { x: cabRec.hearth.x, z: cabRec.hearth.z, kind: "cabin-hearth" } : { x: cx + cw / 2 - 1.5, z: cz + cd / 2 - 1.2, kind: "cabin-hearth" };
        let nextWarmT = 0;
        CBZ.interactions.registerZone({
          id: "snow-cabin-hearth", thumb: true, near: 2.6, kind: "cabin-hearth", radius: 3.2,
          find: function (px, pz) {
            const dx = warmSpot.x - px, dz = warmSpot.z - pz;
            return (dx * dx + dz * dz) < 3.2 * 3.2 ? warmSpot : null;
          },
          options: [{
            id: "cabin-warmup", slot: "e",
            label: "Warm up",
            canShow: function () { return (CBZ.now || 0) >= nextWarmT; },
            onSelect: function () {
              nextWarmT = (CBZ.now || 0) + 120000;      // ~2 min cooldown — a rest, not a battery
              const P = CBZ.player;
              if (P && P.hp != null && P.maxHp) P.hp = Math.min(P.maxHp, P.hp + Math.round(P.maxHp * 0.08));
              CBZ.city.note("You warm up by the hearth, the cold eases off.", 2.2);
            },
          }],
        });
      }

    })();

    // ---- CHAIRLIFT line up a slope (towers + cable + moving chairs) ------
    // WHY: it carries skiers up to the ski run; chairs glide on the cable.
    (function chairlift() {
      const dx = lift.topX - lift.baseX, dz = lift.topZ - lift.baseZ;
      const span = Math.hypot(dx, dz);
      const ux = dx / span, uz = dz / span;
      const cableY0 = heightAt(lift.baseX, lift.baseZ) + MERCY.lift.baseY;
      const cableY1 = heightAt(lift.topX, lift.topZ) + MERCY.lift.topY;
      lift.cableY0 = cableY0; lift.cableY1 = cableY1;
      // Towers start on the same sampled mountain surface used by player
      // physics and reach the cable above it.
      const towers = 5;
      for (let i = 0; i <= towers; i++) {
        const t = i / towers;
        const x = lift.baseX + dx * t, z = lift.baseZ + dz * t;
        const groundY = heightAt(x, z);
        const cableY = cableY0 + (cableY1 - cableY0) * t;
        const h = Math.max(7, cableY - groundY);
        box(x, groundY + h / 2, z, 0.8, h, 0.8, mSteel, true);
        box(x, cableY, z, 4, 0.4, 0.4, mSteel, false);
      }
      lift.span = span; lift.ux = ux; lift.uz = uz;
      // CABLE: a thin tube from base-top to top-top (two strands = up/down)
      const cableMat = new THREE.MeshLambertMaterial({ color: COL.cable });
      for (const off of [-1.4, 1.4]) {
        const path = new THREE.LineCurve3(
          new THREE.Vector3(lift.baseX + uz * off, cableY0, lift.baseZ - ux * off),
          new THREE.Vector3(lift.topX + uz * off, cableY1, lift.topZ - ux * off));
        const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 1, 0.08, 4, false), cableMat);
        root.add(tube);
      }
      // instanced CHAIRS (one draw call) — real hanger arm + seat + backrest + armrests
      const chairParts = [
        (function () { const g = new THREE.BoxGeometry(0.10, 1.35, 0.10); g.translate(0, 0.62, -0.18); return g; })(), // hanger arm to cable
        (function () { const g = new THREE.BoxGeometry(1.45, 0.12, 0.56); g.translate(0, -0.05, 0.04); return g; })(), // seat bench
        (function () { const g = new THREE.BoxGeometry(1.45, 0.62, 0.10); g.translate(0, 0.28, -0.22); return g; })(), // backrest
        (function () { const g = new THREE.BoxGeometry(0.08, 0.34, 0.54); g.translate(-0.70, 0.14, 0.02); return g; })(), // left armrest
        (function () { const g = new THREE.BoxGeometry(0.08, 0.34, 0.54); g.translate(0.70, 0.14, 0.02); return g; })(), // right armrest
        (function () { const g = new THREE.BoxGeometry(1.30, 0.06, 0.08); g.translate(0, -0.42, 0.28); return g; })(), // footrest bar
      ];
      const BGU = THREE.BufferGeometryUtils;
      const chairG = (BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries))
        ? (BGU.mergeGeometries || BGU.mergeBufferGeometries)(chairParts)
        : chairParts[1];
      lift.chairIM = new THREE.InstancedMesh(chairG, cmat(COL.chair), lift.n);
      lift.chairIM.castShadow = true;
      root.add(lift.chairIM);
      // place once so it's correct even if onUpdate is throttled
      placeChairs(0);
    })();

    // ---- slalom gates down the run (the run itself is the mountain's snow) --
    (function gates() {
      const z0 = -1680 + DZ, z1 = -1295 + DZ, n = 9;
      const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.14, 2.4, 5), new THREE.MeshLambertMaterial({ color: COL.flag }), n);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        const z = z0 + (z1 - z0) * (i + 0.5) / n, x = MERCY.run.x(z) + (i % 2 === 0 ? -7 : 7);
        poleIM.setMatrixAt(i, m4.makeTranslation(x, heightAt(x, z) + 1.2, z));
      }
      poleIM.instanceMatrix.needsUpdate = true;
      root.add(poleIM);
    })();
    // ============================================================
    //  PINECREST — the alpine resort VILLAGE, grown from the reusable generator
    //  on the flat slope-base SE of the lodge (T8). Now that the keystone (T1)
    //  wired the arena, the lodge/outfitter/clinic/gear-pawn become REAL buyable,
    //  walk-in, staffed businesses for the mountain visitors regionlife streams
    //  (skiers/hikers). FALLBACK: if towngen / the recipe is absent this no-ops
    //  and the slopes above stand alone (the inTown skips were HAS_TOWN-gated →
    //  zero regression).
    // ============================================================
    if (HAS_TOWN) {
      if (CBZ.placement && CBZ.placement.seedFromColliders) { try { CBZ.placement.seedFromColliders(); } catch (e) {} }
      const tCfg = townConfig();
      const town = tCfg ? CBZ.buildTown(root, tCfg) : null;
      // PINECREST ROAD: off the causeway's north end, up to the main street.
      // The main street is read off the grid buildTown returned (never typed):
      // the deck stops flush at its west end and the records run on to the
      // west street's centreline, so traffic and the map see one network.
      if (town && town.roads && CBZ.buildHighway) {
        let main = null;
        for (const r of town.roads) if (!r.vertical && isFinite(r.z) && (!main || Math.abs(r.z - TOWN_CZ) < Math.abs(main.z - TOWN_CZ))) main = r;
        let west = null;
        for (const r of town.roads) if (r.vertical && isFinite(r.x) && (!west || r.x < west.x)) west = r;
        if (main && west) {
          const rx = CW_CX, endX = main.x - main.len / 2, mz = main.z;
          CBZ.buildHighway(root, {
            path: [{ x: rx, z: MAXZ }, { x: rx, z: mz }, { x: endX, z: mz }], smooth: true, filletRadius: 24, filletStep: 6,
            width: 11, lanesPerDir: 1, median: false, laneW: 3.6, theme: "concrete",
            guardrail: false, elevated: false, rng: rng, registerRoads: false,
            heightAt: heightAt,
          });
          if (city.roads) {
            const base = { district: "highway", w: 11, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "snow" };
            city.roads.push(Object.assign({ x: rx, z: (MAXZ + mz) / 2, vertical: true, len: Math.abs(MAXZ - mz) }, base));
            // (to the west street's centreline; a planned town has none at its
            // edge, Main Street itself runs out there: the record meets its end)
            const jx = west.x <= endX + 7 ? west.x : endX;
            city.roads.push(Object.assign({ x: (rx + jx) / 2, z: mz, vertical: false, len: Math.abs(jx - rx) }, base));
          }
          CBZ.registerCityRegion(city, { name: "Pinecrest Road Link", subtitle: "Mount Mercy", kind: "rect", road: true,
            minX: 355 + DX, maxX: 540 + DX, minZ: -1255 + DZ, maxZ: MAXZ, pad: 1 });
        }
      }
      // WORK-ANCHORS at the lodge + outfitter so the resort staffs up (same
      // schedule/goal brain the mainland uses). Feature-detected.
      if (town && CBZ.registerWorkAnchor) {
        const findLot = function (kw) {
          return (town.lots || []).find(function (l) {
            return l.building && l.building.shop && l.building.name &&
              l.building.name.toUpperCase().indexOf(kw) >= 0;
          });
        };
        const lodge = findLot("LODGE") || (town.lots || []).find(function (l) { return l.building && l.building.shop; });
        const outfitter = findLot("OUTFITTER") || findLot("OUTFIT") || findLot("GEAR");
        for (const a of [lodge, outfitter]) {
          if (!a || !a.building || !a.building.vendorSpot) continue;
          try {
            CBZ.registerWorkAnchor({
              biome: "snow", kind: "shop", role: "shopkeeper",
              x: a.cx, z: a.cz, cap: 1,
              spots: [{ x: a.building.vendorSpot.x, z: a.building.vendorSpot.z }],
              home: { x: a.cx, z: a.cz },
            });
          } catch (e) {}
        }
      }
    }
    } // end buildSnowResort
    if (_snowStream) {
      const rj = CBZ.sliceAt({ minX: MINX - 100, maxX: MAXX + 100, minZ: MINZ - 100, maxZ: MAXZ + 100 }, buildSnowResort, { name: "snow resort" });
      // (its woods before it: they are seen from further than the village is built)
      if (CBZ.farStand) CBZ.farStand.when({ minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ }, firs);
      if (rj) rj.noFree = true;
    } else buildSnowResort();
    // ============================================================
    //  CAUSEWAY: the road south toward the speedway. North end = the snow shore (MAXZ,
    //  rides the dial); south end = CAUSEWAY_MAXZ, which is the speedway
    //  hand-off OR the Commerce Annex's north shore, whichever comes first —
    //  see causewayCut at the top of this file. The deck stretches to cover
    //  however far the island moves and stops where a city begins.
    // ============================================================
    function buildCauseway() {
      // CW_CX / CW_OUTER_HW are module constants precisely so the clearance
      // test above and the geometry here can never disagree about where this
      // road is.
      const rMinZ = MAXZ, rMaxZ = CAUSEWAY_MAXZ;
      const cxMid = CW_CX;
      const splitZ = valleyHighwayZ();
      if (!CBZ.buildHighway) return;
        /* THE ROAD DOWN THE VALLEY IS A ROAD, NOT A SNOW CAUSEWAY. This deck
           was laid when the mountain was an island off the city: six lanes of
           white plowed concrete between two snow berms. The mountain now
           stands 2.6 km inland, and that causeway was still drawn the whole
           way: a white road with snow banks dead straight through green
           fields to the Commerce Annex. The snow is the mountain's. So:
             south of the Valley Highway   the valley's trunk road, the same
                                           black asphalt as the freeways that
                                           meet it (the Crosstown, Brandt
                                           Road, the Valley Highway itself);
             north of it                   the two-lane resort road up to the
                                           snow line, where Pinecrest Road
                                           (plowed concrete, above) takes over.
           No berms: there is no snow to bank outside the mountain's ground.
           The centreline, the 24 m record, the region and the annex port are
           unchanged, so everything that docks on this road still does. */
        const top = splitZ == null ? rMinZ : splitZ - NET_HALF;       // the wide deck covers the Valley Highway's junction box
        CBZ.buildHighway(root, {
          path: [{ x: cxMid, z: top }, { x: cxMid, z: rMaxZ }],
          width: 24, lanesPerDir: 3, median: true, medianW: 1.2, laneW: 3.6, theme: "asphalt",
          guardrail: false, elevated: false, rng: rng, registerRoads: false,     // the records are pushed below, once
          heightAt: CBZ.terrainHeight,
        });
        if (splitZ != null && top - rMinZ > 8) {
          CBZ.buildHighway(root, {
            path: [{ x: cxMid, z: rMinZ }, { x: cxMid, z: top }],
            width: 11, lanesPerDir: 1, median: false, laneW: 3.6, theme: "asphalt",
            guardrail: false, elevated: false, rng: rng, registerRoads: false,
            heightAt: CBZ.terrainHeight,
          });
        }
    }
    if (_snowStream) {
      const cj = CBZ.sliceAt({ minX: CW_CX - CW_HW - 40, maxX: CW_CX + CW_HW + 40, minZ: MAXZ - 40, maxZ: CAUSEWAY_MAXZ + 40 }, buildCauseway, { name: "snow causeway" });
      if (cj) cj.noFree = true;
    } else buildCauseway();
    // ---- LIFE: the resort's own people (low live count per spec) ---------
    //
    //  THE MOUNTAIN REGISTERED A "ski instructor" WORK ANCHOR AND THEN CAST
    //  ALL FIVE OF ITS BODIES AS "hiker". A slope with a chairlift, a groomed
    //  run and a lodge, worked by nobody — the anchor below has been advertising
    //  a job since the day it shipped and no body in this world has ever held
    //  it. The spot list is unchanged and so is its ORDER; only the `job` each
    //  spot deals has changed, so no draw on `lr` moves and the snow biome is
    //  byte-identical for a given seed.
    //
    //  Each of these is a real trade in aigoals.js's CITY_JOBS: "ski instructor"
    //  and "skier" were already there (anchor "slope"), and "ski patrol" and
    //  "lift operator" are registered against the same anchor by
    //  city/citystaff.js. So they commute, work a shift and get paid — they are
    //  not four new labels.
    function buildSnowLife() {
    (function life() {
      if (!CBZ.cityMakePed || !CBZ.cityPeds) return;
      const spots = [
        // lift base: the operator who actually runs the chairlift, and the
        // instructor whose class meets at the bottom of it.
        { x: 360 + DX, z: -1232 + DZ, job: "ski instructor" },               // outside the lodge
        { x: 250 + DX, z: -1190 + DZ, job: "lift operator" },                // the chairlift base
        { x: 470 + DX, z: -1320 + DZ, job: "ski patrol" },                   // bottom of the run
        { x: MERCY.cabin.x - 10 + DX, z: MERCY.cabin.z + 15 + DZ, job: "skier" },       // down by the cabin
        { x: 262 + DX, z: -1316 + DZ, job: "hiker" },                        // by the lake — the one
                                                                             // genuinely off-piste body
      ];
      const lr = mulberry(0xA17 ^ (CX | 0));
      const populationEntries = [];
      for (const sp of spots) {
        try {
          const opts = {
            job: sp.job, archetype: "resident", behavior: "wander",
            wealth: 0.4 + lr() * 0.3, armed: false,
          };
          if (CBZ.npcLife && CBZ.npcLife.definePopulation) {
            populationEntries.push({ profile: "cityResident", placement: { x: sp.x, z: sp.z, rng: lr }, overrides: opts });
            continue;
          }
          const ped = CBZ.npcLife
            ? CBZ.npcLife.spawnCity("cityResident", { x: sp.x, z: sp.z, parent: root, rng: lr }, opts)
            : CBZ.cityMakePed(sp.x, sp.z, lr, opts);
          if (ped && !CBZ.npcLife) {
            root.add(ped.group);
            if (CBZ.cityPeds.indexOf(ped) < 0) CBZ.cityPeds.push(ped);
          }
        } catch (e) { /* one bad ped can't sink the biome */ }
      }
      if (populationEntries.length && CBZ.npcLife && CBZ.npcLife.definePopulation) {
        CBZ.npcLife.definePopulation("snow-authored", { root: root, entries: populationEntries });
      }
      // Census only: these five man themselves through npcLife.definePopulation,
      // so citystaff.js must not be told the slope is five people short of
      // itself. Nothing here posts a body.
      if (CBZ.cityStaffVenue) {
        const JOBS = { "ski instructor": 1, "lift operator": 1, "ski patrol": 1, skier: 1, hiker: 1 };
        CBZ.cityStaffVenue("snow", {
          stations: spots.length, note: "lodge, lift base, ski run",
          census: function () {
            const peds = CBZ.cityPeds || [];
            let n = 0;
            for (let i = 0; i < peds.length; i++) { const p = peds[i]; if (p && !p.dead && JOBS[p.job]) n++; }
            return Math.min(spots.length, n);
          },
        });
      }
      // No fishing station here: the lake is ice (MERCY.ice), and there is no hole in it.
    })();
    } // end buildSnowLife
    if (_snowStream) {
      const lj = CBZ.sliceAt({ minX: MINX - 100, maxX: MAXX + 100, minZ: MINZ - 100, maxZ: MAXZ + 100 }, buildSnowLife, { name: "snow life" });
      if (lj) lj.noFree = true;
    } else buildSnowLife();

    // ---- CHAIRLIFT animation (slow glide; cheap; only writes a matrix) ---
    CBZ.onUpdate(37.8, function (dt) {
      if (CBZ.game && CBZ.game.mode !== "city") return;
      if (!lift.chairIM) return;
      lift.t = (lift.t + dt * 0.012) % 1;     // very slow loop
      placeChairs(lift.t);
    });

    // ============================================================
    //  WORK-ANCHOR — the ski instructor's day: the lift base, the slope, the
    //  lodge. The aigoals brain routes ski instructors / skiers here on the
    //  schedule. WHY: the slope is WORKED — instructors run the run, skiers
    //  ride the lift and ski down. The lodge is home/base. Reuses the lift
    //  base / ski-run / lodge coords already built (no new geometry).
    //   ski run: top (470,-1720) .. bottom (470,-1300); lift base (240,-1180);
    //   lodge (360,-1250).
    // ============================================================
    if (CBZ.registerWorkAnchor) {
      CBZ.registerWorkAnchor({
        biome: "snow", kind: "slope", role: "ski instructor",
        x: 240 + DX, z: -1180 + DZ, cap: 4,
        home: { x: 360 + DX, z: -1250 + DZ },              // the ski lodge
        spots: [
          { x: 240 + DX, z: -1180 + DZ },                   // the chairlift base
          { x: 470 + DX, z: -1320 + DZ },                   // bottom of the ski run
          { x: 470 + DX, z: -1700 + DZ },                   // top of the ski run
          { x: 360 + DX, z: -1232 + DZ },                   // back by the lodge
        ],
      });
    }

    // ============================================================
    //  REGISTER the regions (the archipelago contract).
    // ============================================================
    CBZ.registerCityRegion(city, {
      name: "Mount Mercy", subtitle: "Alpine Range", biome: "snow", kind: "rect",
      minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, pad: 8,
    });
    CBZ.registerCityRegion(city, {
      name: "Greater Mercy Range", subtitle: "Ten Summit Alpine System", biome: "snow", kind: "rect",
      minX: GREAT.minX, maxX: GREAT.maxX, minZ: GREAT.minZ, maxZ: GREAT.maxZ, pad: 8,
      // This is a navigation/ground-height envelope, not a rectangular floor.
      // Let the continent render between its sparse connected summits.
      underlay: true,
    });
    // The 24 m highway deck, off the ONE lane definition (CW_CX/CW_HW) rather
    // than a fourth copy of "458..482, centre 470". North end is the live snow
    // shore; south end is causewayCut's answer, so this record can never claim
    // ground the deck no longer covers — which is what let the old span sit on
    // top of the Commerce Annex with the region registry none the wiser.
    CBZ.registerCityRegion(city, {
      name: "Mercy Causeway", subtitle: "Alpine Range", kind: "rect",
      minX: CW_CX - CW_HW, maxX: CW_CX + CW_HW, minZ: MAXZ, maxZ: CAUSEWAY_MAXZ, pad: 1,
    });
    // give traffic a road down the causeway (runs along Z → vertical): the
    // two-lane resort road from the snow line to the Valley Highway's
    // centreline, the six-lane valley road from there to the annex. They
    // meet end to end, so a car drives across the seam.
    if (city.roads) {
      const vz = valleyHighwayZ();
      if (vz != null) {
        city.roads.push({ x: CW_CX, z: (MAXZ + vz) / 2, vertical: true, len: vz - MAXZ, district: "highway", w: 11, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "snow" });
        city.roads.push({ x: CW_CX, z: (vz + CAUSEWAY_MAXZ) / 2, vertical: true, len: CAUSEWAY_MAXZ - vz, district: "highway", w: CW_HW * 2, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2 });
      } else {
        city.roads.push({ x: CW_CX, z: (MAXZ + CAUSEWAY_MAXZ) / 2, vertical: true, len: CAUSEWAY_MAXZ - MAXZ, district: "highway", w: CW_HW * 2, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2 });
      }
    }
  }

  const snowCountry = CBZ.steps(function* (city) {
    if (!city.root) return;
    yield* MERCY.carve(builtLots(city));
    buildSnow(city);
  });
  CBZ.addLandmass(snowCountry, 30);
  // Pinecrest's far copy (city/metro.js BUILT) is its builder's: a world that
  // does not run this file has no Pinecrest on its horizon
  (CBZ.farPlans = CBZ.farPlans || []).push({ builder: snowCountry, plan: function () {
    const cfg = CBZ.planTown ? townConfig() : null;
    return cfg ? CBZ.planTown(cfg) : [];
  } });
  // after the continent (97), before the highways' late pass, the backdrop
  // (98) and the mountain rocks (98.4), which stand on what is raised here
  CBZ.addLandmass(CBZ.steps(function* () {
    const f = layRange; layRange = null;
    if (f) yield* f();
  }), 97.2);
})();
