/* ============================================================
   city/biome_snow.js — THE SNOWY MOUNTAIN RANGE biome.

   An archipelago landmass module (see worldmap.js CONTRACT). Builds a
   snowy valley rising into one REAL northern massif. The mountain mesh and
   city floor oracle share the same analytic height function, so the slopes
   can be walked, landed on and used by physics — no decorative skyline ring.
   A
   frozen LAKE (icy plane), instanced snowy PINES, rocky outcrops and
   snowdrifts fill it; the WHY-justified landmarks are a cozy enterable SKI
   LODGE (fireplace), a moving CHAIRLIFT up a slope, a slalom SKI RUN, a
   low mountain cabin. A winding causeway connects the
   south edge down toward the speedway island.

   REAL GEOLOGY (world/mountain_detail.js): Mount Mercy is a crest of four
   summits with aretes, cols and couloirs built into its silhouette (see
   mercyMacroA); the Greater Mercy Range is crest capsules, spurs and saddles.
   Both are weathered by the shared erosion kit (drainage, damped fbm,
   cirques, talus) and painted from one bedding field for their rock bands.
   Snow is a real coverage model (slope + sun aspect + noise), not an altitude
   contour. Meshes are denser and ADAPTIVE: a CDF over each mountain's own
   height profile spends the grid lines on summits and cliffs instead of the
   flat lake/resort valley. Both mountains keep ONE function feeding the mesh
   AND CBZ.registerCityGroundHeight, via a shared bilinear memo — mesh and
   collision cannot fork.

   DRAW-CALL DISCIPLINE: pines / rocks / drifts / lift-chairs / guardrail
   posts are InstancedMesh (one draw call each); the massif is one mesh.
   Bright point-sprite snowfall is disabled: from aircraft it read as dots
   stuck to the HUD. Everything is deterministic from a local seeded rng.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CFGS = (CBZ.CONFIG = CBZ.CONFIG || {});
  // SOLID rim ranges: the old buildRidgedRange sheets hang their back edge
  // ~25% peak height in MID-AIR (hollow shells from the air). The solid
  // path builds closed "massif pads" whose height envelope reaches the
  // ground on every border. Revert: CBZ.CONFIG.SNOW_SOLID_RANGE = false.
  if (CFGS.SNOW_SOLID_RANGE == null) CFGS.SNOW_SOLID_RANGE = true;
  if (CFGS.SNOWFALL_POINTS == null) CFGS.SNOWFALL_POINTS = false;
  // V2 replaces the separate flat snow plane + mountain "pad" with one
  // continuous heightfield.  The same function feeds vertices, props,
  // player collision and snowboard physics.  Keep the old massif behind a
  // flag so a low-end/debug build can still compare the previous path.
  if (CFGS.SNOW_TERRAIN_V2 == null) CFGS.SNOW_TERRAIN_V2 = true;

  // ---- footprint (per spec): authored rect center (350,-1450), half (420,330)
  // Anchored where the world plan stands it (world/worldplan.js,
  // CBZ.worldOff). The biome's interior is authored in the STAGE-1 frame (every
  // peak/piste/lake/lodge/lift/town literal below), builders add (DX,DZ) to
  // each authored anchor, and the exported oracles map world → authored at
  // entry — so the interior math is byte-identical at zero offset and the
  // snow island translates RIGIDLY wherever the dial sends it (owner:
  // mountains on the snow island, very far from everything else).
  const _WOFF = (CBZ.worldOff && CBZ.worldOff("snow")) || { dx: 0, dz: 0 };
  const DX = _WOFF.dx, DZ = _WOFF.dz;
  // The half-extents come from the world plan (CBZ.worldFoot), which states
  // the ground's anchor and size together. This biome is
  // the one that had a hand-copy living somewhere else: terrain_overhaul.js
  // re-typed `SNOW_CX = 350 + dx, SNOW_HX = 420, SNOW_NZ = -1780 + dz` to aim
  // the whole backdrop range, and that copy would have gone stale the moment
  // the snow country scaled — the mountains would stand behind a country that
  // had grown out from under them. It reads the same published rect now.
  //
  // SNOW TAKES THE SMALLEST SCALE IN THE WORLD (1.30) on purpose: every peak,
  // piste knuckle, lift line and lodge pad in Mount Mercy is an authored
  // literal in the stage-1 frame, so growing this rect grows the WHITE COUNTRY
  // around a fixed massif — which is what we want (more snowfield, same
  // mountain) but is not something to be greedy with. It also drags the
  // Greater Mercy envelope, whose south edge IS this rect's north edge.
  const _SFOOT = (CBZ.worldFoot && CBZ.worldFoot("snow")) ||
    { cx: 350 + DX, cz: -1450 + DZ, hx: 420, hz: 330 };
  const CX = _SFOOT.cx, CZ = _SFOOT.cz, HX = _SFOOT.hx, HZ = _SFOOT.hz;
  const FSC = (CBZ.worldFootScale && CBZ.worldFootScale("snow")) || 1;   // linear footprint scale
  const MINX = CX - HX, MAXX = CX + HX;     // world (authored -70 .. 770)
  const MINZ = CZ - HZ, MAXZ = CZ + HZ;     // world (authored -1780 .. -1120)
  const A_MINX = MINX - DX, A_MAXX = MAXX - DX;   // authored-frame bounds
  const A_MINZ = MINZ - DZ, A_MAXZ = MAXZ - DZ;
  // Mercy Causeway south terminus. The lane (x 458..482) runs from the snow
  // shore toward the speedway; when the speedway's own annex causeway
  // (island_speedway.js: horizontal leg at ACCESS_Z, x 336..ACCESS_X+12)
  // has slid east across the lane (stage-2 dial), the lane ends BUTTED on
  // that leg's north edge and hands traffic to it — two decks at one level
  // must join, not overlap. Compact world (leg west of the lane): authored
  // -530, byte-identical.
  const _SPOFF = (CBZ.worldOff && CBZ.worldOff("speedway")) || { dx: 0, dz: 0 };
  const _SP_ACCESS_X = (490 + _SPOFF.dx) - 98, _SP_ACCESS_Z = (-350 + _SPOFF.dz) - 190;
  const CAUSEWAY_HANDOFF_Z = (_SP_ACCESS_X + 12 > 458 + _WOFF.dx) ? (_SP_ACCESS_Z - 12) : -530;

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
  // north end up to the main street's west end and turns into it. Its bed is
  // GRADED into the mountain (the same flatRectFactor pads every structure
  // here gets), so the deck lies on the snow, not through it. Authored frame.
  const PINE_ROAD = { x: 470, mainZ: -1230, half: 5.5, grade: 9, feather: 30 };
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
  // Pinecrest's far copy (city/metro.js BUILT) is its builder's: a world that
  // does not run buildSnow has no Pinecrest on its horizon
  (CBZ.farPlans = CBZ.farPlans || []).push({ builder: buildSnow, plan: function () {
    const cfg = CBZ.planTown ? townConfig() : null;
    return cfg ? CBZ.planTown(cfg) : [];
  } });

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
     the ghost-city overlap above cannot come back. The snow berms still stop
     at the waterline — the beach is not a snowfield.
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
  let BERM_MAXZ = CAUSEWAY_HANDOFF_Z;     // the snow berms stop at the annex waterline
  // Buildings are laid out before landmass builders run.  Keep a per-build
  // list of their occupied footprints so the terrain oracle can grade a real
  // shelf beneath them instead of letting a later mountain grow through a
  // tower.  This is terrain shaping, not a second collision/floor system.
  const SNOW_BUILDING_CLEARINGS = [];
  const GREAT_BUILDING_CLEARINGS = [];

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth01(v) { v = clamp01(v); return v * v * (3 - 2 * v); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function noiseAt(x, z) {
    const N = window.noise;
    if (N && N.rangeVnoise) return N.rangeVnoise(x, z);
    const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function ridgedAt(x, z) {
    const N = window.noise;
    if (N && N.rangeRidgedFbm) return N.rangeRidgedFbm(x, z);
    return 1 - Math.abs(noiseAt(x, z) * 2 - 1);
  }
  function flatCircleFactor(x, z, cx, cz, inner, outer) {
    return smooth01((Math.hypot(x - cx, z - cz) - inner) / Math.max(1, outer - inner));
  }
  function flatRectFactor(x, z, cx, cz, hx, hz, feather) {
    const dx = Math.abs(x - cx) - hx, dz = Math.abs(z - cz) - hz;
    // a whole feather clear of the rect on either axis: fully outside (the
    // hypot below is >= that axis, so smooth01 would clamp to exactly 1)
    const F = Math.max(1, feather);
    if (dx >= F || dz >= F) return 1;
    const outside = Math.hypot(Math.max(0, dx), Math.max(0, dz));
    const inside = Math.max(dx, dz);
    return inside <= 0 ? 0 : smooth01(outside / Math.max(1, feather));
  }

  // The authored snowboard trail meanders very slightly instead of reading
  // as a ruler-straight decal.  Both terrain carving and trail geometry call
  // this exact function, so there can be no floating/cutting strip.
  // (…AtA = authored frame; the exported snowRunXAt is world frame.)
  function snowRunXAtA(z) {
    const t = clamp01((-z - 1290) / 400);
    return 470 + Math.sin(t * Math.PI * 1.35) * 9 + Math.sin(t * Math.PI * 3.2) * 3;
  }
  function snowRunXAt(z) { return snowRunXAtA(z - DZ) + DX; }

  // =====================================================================
  //  MOUNT MERCY: a crest of arêtes, not a dome (2026-09-28).
  // =====================================================================
  //  WHY IT STILL READ AS A DOME. The macro was five round Gaussian lobes
  //  (sigma 92-165 u) on a 330 x 205 u Gaussian shoulder, unioned by an
  //  8th-power soft-max. A Gaussian is CONVEX over its whole top sigma, so each
  //  summit was a bell, and five bells on a sixth is one bigger bell. The
  //  erosion stack was then applied as a single multiplier clamped to
  //  [0.36, 0.95] (the old math-gate "LAW 1": terms may only scale down). A
  //  multiplier can scuff a bell's skin but cannot change its outline, so the
  //  silhouette stayed a smooth dome however much erosion was stacked on it.
  //
  //  WHAT IT IS NOW. The silhouette itself is built mountain-shaped:
  //    - a CREST LINE of four summits tied by real saddles (cols); the piste
  //      drops out of the col between the two highest summits;
  //    - each summit throws 2-4 ARÊTE ARMS, straight ridges whose crest falls
  //      from the summit on a concave (1-t)^1.5 law (steep first, then a
  //      shoulder);
  //    - every crest/arm carries an |x|-type cross-profile: a sharp crest
  //      (softened over ~4 m) falling off as a DOUBLE EXPONENTIAL, i.e. steep
  //      under the crest and CONCAVE all the way down, so the massif stands on
  //      a long shallow apron instead of a convex bell;
  //    - crests are unioned by a polynomial smooth-max (k 9 u): each arm keeps
  //      its crest, and where two faces meet the union leaves a V crease, so
  //      the big gullies between the arêtes fall out of the geometry;
  //    - COULOIRS: every face is corrugated by noise indexed by distance ALONG
  //      its own crest, so the cuts run down the fall line; nil on the crest
  //      and at the foot, deepest mid-face; narrow deep gullies between broad
  //      ribs, spacing widening downhill (tributaries merge);
  //    - the shared erosion kit (world/mountain_detail.js: drainage, damped
  //      fbm hollows, chipped faces, cirques, talus) weathers
  //      that shape as TEXTURE, no longer as the only source of relief.
  //  The multiplier-only rule is dropped (no ritual gates). Gameplay is carved
  //  in after the geology, explicitly: the lift gets a cleared corridor under
  //  its cable, the piste keeps its authored graded trail, and its flanks are
  //  slope-limited so no wall can rise beside it.
  const S_RIDGE = 0x4d31, S_ERODE = 0x4d32, S_RIVER = 0x4d33;
  const S_STRATA = 0x4d34, S_TALUS = 0x4d35, S_FINE = 0x4d36, S_SNOW = 0x4d37;
  const S_GRIDGE = 0x6e41, S_GERODE = 0x6e42, S_GRIVER = 0x6e43;
  const S_GSTRATA = 0x6e44, S_GTALUS = 0x6e45, S_GFINE = 0x6e46, S_GSNOW = 0x6e47;
  /* ---- TERRAIN_PEAKS_V2 ------------------------------------------------
     OWNER: "all the mountains have these curved yet sharp multi-peaks that
     don't look like realistic mountain shape."

     That is a precise description of what the Greater Mercy Range's field
     actually computes, and all three words are separate arithmetic faults:

       CURVED  — 50 Gaussian lobes, unioned by sqrt(sum of squares). A
                 Gaussian is a perfectly round bell, and a soft-max union
                 keeps every one of them visible as its own dome.
       SHARP   — each lobe carries a radial rib term
                 `0.5 + 0.5*cos(angle*k + radius*7.0 + phase)`. `radius` is
                 in SIGMA units and a lobe is evaluated out to 4 sigma, so
                 that cosine completes ~4.5 FULL CYCLES between the summit
                 and the base. A ridgeline is therefore creased into four or
                 five concentric rings on the way down. Real ridgelines
                 DESCEND MONOTONICALLY from a summit; they do not oscillate
                 along their own crest.
       MULTI   — the ten summits run a scale ladder 1.0 -> 10.0, but it is
                 compressed by pow(s, 0.62), so the tallest is only 4.17x the
                 shortest; then each summit is given four shoulders at up to
                 0.555x its own amplitude. Worked through, the summit
                 amplitudes are 92 / 114 / 132 / 164 / 183 / 210 / 241 / 279 /
                 341 / 384, and the BIGGEST summit's shoulders reach
                 0.555 x 384 = 213 — which out-tops SIX OF THE TEN SUMMITS.
                 There is no hierarchy left to read: it is a field of similar
                 bumps, which is exactly what "multi-peaks" describes.

     The fix is three terms and no new noise call:
       1. MONOTONE RIBS — drop `radius*7.0`. A rib becomes what a rib is:
          an azimuthal crease whose depth DECAYS outward from the summit, so
          every ridgeline falls all the way to the base without a single
          reversal. (Cheaper too: one multiply instead of an add + a term.)
       2. HIERARCHY — steepen the summit ladder (pow 0.62 -> 0.76, so the
          tallest is 5.75x the shortest) and cap the shoulder share at 0.168
          (was 0.555). The tallest shoulder in the whole range drops from 213
          to 65, which is UNDER the shortest summit (67) — stated as an
          inequality, not as taste. A few dominant summits, a lot of
          subordinate shoulders.
       3. A BROAD BASE — add `base*(1-base)` mass, which is ZERO at the
          summit and ZERO in the far field and peaks at mid-slope: an apron.
          It is zero at the crest BY CONSTRUCTION, so no summit gets taller
          and the math gate's 25 u mountain threshold cannot be crossed by
          a cell that was not already over it.
     Every term only reshapes the existing lobe sum — no octave is added, so
     the field costs the same. Determinism is untouched (no rng, no hash
     stream: the lobe table is built from the same greaterHash it always was).
     `?cfg_TERRAIN_PEAKS_V2=0` restores the exact prior silhouette.
  ---------------------------------------------------------------------- */
  if (CFGS.TERRAIN_PEAKS_V2 == null) CFGS.TERRAIN_PEAKS_V2 = true;
  const PEAKS_V2 = function () { return CFGS.TERRAIN_PEAKS_V2 !== false; };

  /* The mountain kit (world/mountain_detail.js, parsed before this file),
     bound ONCE. CBZ holds hundreds of properties and is a dictionary-mode
     object, so every `CBZ.mtnX(...)` in the field code was a hash-table
     lookup per call, tens of millions of calls per build. Same functions. */
  const mtnNoise = CBZ.noise2 || CBZ.mtnNoise;       // core/seed.js's value noise IS mtnNoise
  const mtnCirque = CBZ.mtnCirque;
  const mtnConcavity = CBZ.mtnConcavity;
  const mtnDrainage = CBZ.mtnDrainage;
  const mtnErode = CBZ.mtnErode;
  const mtnHiGate = CBZ.mtnHiGate;
  const mtnRidgeMF = CBZ.mtnRidgeMF;
  const mtnSlopeAt = CBZ.mtnSlopeAt;
  const mtnSnowCover = CBZ.mtnSnowCover;
  const mtnStrataTint = CBZ.mtnStrataTint;
  /* THE SAME SAMPLE, ONCE. A mountain vertex asks its height, then the
     concavity stencil asks the centre again plus four points at +-e, then
     the slope stencil asks those same four points again: 14 field reads where
     9 are distinct. This remembers the last 8 exact (x, z) it answered for
     one vertex, so a repeat is a lookup. Same function, same doubles in, same
     double out: the mesh is bit-identical, it just stops paying twice. */
  function vertexMemo(fn) {
    const X = new Float64Array(8).fill(NaN), Z = new Float64Array(8).fill(NaN), V = new Float64Array(8);
    let w = 0;
    return function (x, z) {
      if (x !== 0 && z !== 0) for (let i = 0; i < 8; i++) if (X[i] === x && Z[i] === z) return V[i];
      const v = fn(x, z);
      X[w] = x; Z[w] = z; V[w] = v; w = (w + 1) & 7;
      return v;
    };
  }
  const mtnTalus = CBZ.mtnTalus;
  const mtnTerrace = CBZ.mtnTerrace;
  const HAS_KIT = !!(mtnErode && mtnRidgeMF && mtnDrainage &&
                     mtnTerrace && mtnCirque && mtnTalus && mtnHiGate);
  const EROSION_V4 = function () { return HAS_KIT && CFGS.MOUNT_EROSION_V4 !== false; };
  // ---- THE MASSIF, AS RIDGES (authored frame) ---------------------------
  // [ax, az, ha,  bx, bz, hb]: a straight crest whose height falls from the
  // high end a to the low end b. Summits are the shared `a` ends.
  //   S1 (118,-1688) 182   west summit
  //   S0 (315,-1722) 250   Mount Mercy
  //   S2 (548,-1708) 218   east summit, above the piste
  //   S3 (705,-1648) 158   far east
  const MERCY_RIDGES = [
    // the main crest, west to east, summit -> col on both sides of each col
    [118, -1688, 182,  212, -1712, 132],
    [315, -1722, 250,  212, -1712, 132],
    [315, -1722, 250,  458, -1720, 118],   // the piste-head col
    [548, -1708, 218,  458, -1720, 118],
    [548, -1708, 218,  630, -1690, 116],
    [705, -1648, 158,  630, -1690, 116],
    // arête arms
    [118, -1688, 182,  -45, -1712, 36],    // S1 west
    [118, -1688, 182,   52, -1560, 28],    // S1 south-west
    [118, -1688, 182,  128, -1836, 66],    // S1 north
    [315, -1722, 250,  262, -1548, 40],    // S0 south (between lake and lift)
    [315, -1722, 250,  385, -1640, 96],    // S0 south-east (the lift corridor clips its tail)
    [315, -1722, 250,  330, -1848, 88],    // S0 north
    [548, -1708, 218,  575, -1560, 40],    // S2 south
    [548, -1708, 218,  562, -1850, 84],    // S2 north
    [705, -1648, 158,  826, -1632, 24],    // S3 east (its tip kept 70 m off the rect's east edge, or the edge cut it)
    [705, -1648, 158,  680, -1540, 30],    // S3 south-west
    [705, -1648, 158,  800, -1522, 20],    // S3 south-east
    [705, -1648, 158,  736, -1838, 62],    // S3 north
  ].map(function (r) {
    const dx = r[3] - r[0], dz = r[4] - r[1], len = Math.hypot(dx, dz);
    return { ax: r[0], az: r[1], ha: r[2], hb: r[5], len: len, ux: dx / len, uz: dz / len };
  });
  // summits for the cirques, the strike and the summit guard, read off the
  // ridge table so the two can never disagree
  const MERCY_PEAKS = (function () {
    const seen = {}, out = [];
    for (let i = 0; i < MERCY_RIDGES.length; i++) {
      const r = MERCY_RIDGES[i], k = r.ax + ":" + r.az;
      if (seen[k]) continue;
      seen[k] = 1;
      out.push({ x: r.ax, z: r.az, r0: 18 + r.ha * 0.04, r1: 60 + r.ha * 0.45, w: 0.6 + 0.4 * r.ha / 250 });
    }
    return out;
  })();
  /* THE GRAIN OF THE RANGE: the erosion fbm is squashed across the strike
     read off these summits' own principal axis (CBZ.mtnStrikeOf), so its
     hollows run with the crest instead of as isotropic lumps. */
  const MERCY_STRIKE = CBZ.mtnStrikeOf ? CBZ.mtnStrikeOf(MERCY_PEAKS) : 0;
  const MERCY_ANISO = 1.75;
  const _erO = { v: 0, slope: 0, gx: 0, gz: 0 };
  const _drO = { carve: 0, bed: 0, terrace: 0, bank: 0, t: 1 };
  const _tlO = { smooth: 0, fill: 0 };
  function mNoise(x, z, cell, salt) {
    return mtnNoise ? mtnNoise(x, z, cell, salt) : noiseAt(x / cell + salt * 0.013, z / cell - salt * 0.007);
  }
  // polynomial smooth-max: max(a,b) plus at most k/4 where they are within k
  function smax(a, b, k) {
    const d = a - b, h = k - (d < 0 ? -d : d);
    return (a > b ? a : b) + (h > 0 ? h * h * 0.25 / k : 0);
  }
  // one crest's UNCARVED height at (x,z): crest law x cross-profile. With `o`
  // it also writes the face coordinates the couloir pass needs (only asked
  // for the two crests that own the point, so the union loop stays cheap).
  function mercyRidgeH(r, x, z, o) {
    const px = x - r.ax, pz = z - r.az;
    const u = px * r.ux + pz * r.uz;              // along the crest, from the high end
    const v = -px * r.uz + pz * r.ux;             // across it (signed)
    const t = u <= 0 ? 0 : (u >= r.len ? 1 : u / r.len);
    const du = u - t * r.len;
    const d2 = du * du + v * v;
    const q = 1 - t, q02 = q > 0 ? Math.pow(q, 0.2) : 0;
    const hc = r.hb + (r.ha - r.hb) * q * q02;    // (1-t)^1.2
    const w1 = 12 + 0.32 * hc, w2 = 2.4 * w1;
    const ds = Math.sqrt(d2 + 16) - 4;            // a ~4 m rounded crest, not a knife
    if (o) {
      // THE FALL LINE. On the flank of a DESCENDING arm the water runs down
      // and outward, not square off the crest: the gradient is (crest descent,
      // face slope) in (along, across). The coordinate u - |v|*descent/face is
      // constant along that gradient, so indexing the couloirs by it lays
      // every cut on the true fall line (a level crest gets square cuts; a
      // steep arête's flank fans them diagonally, the pyramid-face look).
      // Indexing by plain `u` cut every arm's flank square across and drew
      // concentric rings round each summit.
      const descent = (r.ha - r.hb) * 1.2 * q02 / r.len;
      const face = hc * (0.72 / w1 + 0.28 / w2);
      const fall = Math.min(1.5, descent / Math.max(0.2, face));
      o.along = u - (v < 0 ? -v : v) * fall;
      o.side = v < 0 ? 0 : 101;                   // each side of the crest its own pattern
      o.ds = ds; o.rn = ds / (2.3 * w1); o.hc = hc;
    }
    return hc * (0.72 * Math.exp(-ds / w1) + 0.28 * Math.exp(-ds / w2));
  }
  // COULOIRS: a multiplier for the face of crest i, indexed by the fall-line
  // coordinate so each cut runs straight down the face; nil on the crest and
  // at the foot, deepest mid-face; narrow deep gullies between broad rounded
  // ribs. Low on the face a coarser pattern takes over: the small gullies up
  // top merge into fewer, bigger ones (tributaries). The noise lattice is
  // FIXED per face (constant spacing, no rescaling by distance): scaling the
  // coordinate by distance from the crest turned any offset into rings.
  const COUL_SP = 28;
  function mercyCouloir(i, o) {
    if (!(o.rn < 1) || !(o.hc > 30)) return 1;
    const env = Math.sin(Math.PI * Math.pow(o.rn, 0.6));
    const salt = S_RIDGE + 31 + i * 7 + o.side;
    const aw = o.along + (mNoise(o.along, o.ds, COUL_SP * 3, salt + 3) - 0.5) * COUL_SP * 1.3;
    const c1 = 2 * mNoise(aw, o.ds * 0.1, COUL_SP, salt) - 1;
    const c2 = 2 * mNoise(aw, o.ds * 0.1, COUL_SP * 2.3, salt + 5) - 1;
    let c = (c1 + (c2 - c1) * smooth01(o.rn * 1.5)) * 2.0;
    c = c < 0 ? -Math.pow(Math.min(1, -c), 1.4) : 0.4 * Math.pow(Math.min(1, c), 0.8);
    return 1 + 0.5 * env * c;
  }
  const _rA = { along: 0, side: 0, ds: 0, rn: 0, hc: 0 }, _rB = { along: 0, side: 0, ds: 0, rn: 0, hc: 0 };

  // The EXPENSIVE part: everything that does not depend on build-time state
  // (no piste, no lift, no building pads, no edge feather). Memoised below:
  // the mesh vertex loop and the registered physics provider both read the
  // memo through ONE function, so they cannot fork.
  // the kit's option records for the Mount Mercy field, built once (they were
  // object literals allocated per sample: ~1M objects of garbage per build)
  const MERCY_ERODE_O = {
    oct: 5, cell: 210, lac: 2.03, gain: 0.5, damp: 1.35,
    warp: 90, warpCell: 620, salt: S_ERODE,
    strike: MERCY_STRIKE, aniso: 1 + (MERCY_ANISO - 1) * 0.55,
  };
  const MERCY_DRAIN_O = { oct: 4, cell: 760, width: 0.34, warp: 190, salt: S_RIVER };
  const MERCY_TALUS_O = { alt: 0, steep: 0, cell: 124, salt: S_TALUS };
  const MERCY_CIRQUE_O = { depth: 0.12, shadeDir: -2.15 };
  function mercyMacroA(x, z) {
    // the resort valley stays a valley; the north foot runs down into the
    // trough between this massif and the Greater Mercy Range (and a third of
    // the rect costs nothing)
    // (the north foot comes down 6-80 m inside the rect, on a line that
    // wanders with a 300 m noise: it used to reach the ground exactly on the
    // rect's north edge, so from the air the massif ended on a ruled line)
    // ...and the south foot, where the massif gives way to the resort valley,
    // wanders 110 m either side of its line for the same reason
    const footN = 6 + 74 * noiseAt(x * 0.0033 + 5, z * 0.0011 - 9);
    const footS = 1330 + 110 * (2 * noiseAt(x * 0.0029 - 11, z * 0.0013 + 4) - 1);
    const fade = smooth01((-z - footS) / 240) * smooth01((z - A_MINZ - footN) / 120);
    if (fade <= 0) return 0;
    // a domain warp so no arm is ruler-straight: arêtes wander and kink
    const wx = x + (noiseAt(x * 0.0042 + 17, z * 0.0042 - 31) - 0.5) * 46 + (mNoise(x, z, 90, S_RIDGE + 7) - 0.5) * 16;
    const wz = z + (noiseAt(x * 0.0037 - 43, z * 0.0037 + 19) - 0.5) * 38 + (mNoise(x, z, 90, S_RIDGE + 9) - 0.5) * 14;
    // union of the crests, remembering the two that own this point: the
    // couloirs are cut AFTER the union, into the face that is actually on
    // top (cutting each crest before the union let a neighbour's uncut face
    // fill every gully back in)
    let m = 0, hA = -1, hB = -1, iA = 0, iB = 0;
    for (let i = 0; i < MERCY_RIDGES.length; i++) {
      const h = mercyRidgeH(MERCY_RIDGES[i], wx, wz, null);
      m = i ? smax(m, h, 9) : h;
      if (h > hA) { hB = hA; iB = iA; hA = h; iA = i; }
      else if (h > hB) { hB = h; iB = i; }
    }
    // blend the two owners' cuts across the crease so it stays continuous
    mercyRidgeH(MERCY_RIDGES[iA], wx, wz, _rA);
    const cA = mercyCouloir(iA, _rA);
    const wB = hB > 0 ? 0.5 * (1 - smooth01((hA - hB) / 14)) : 0;
    let cut = cA;
    if (wB > 0) { mercyRidgeH(MERCY_RIDGES[iB], wx, wz, _rB); cut += (mercyCouloir(iB, _rB) - cA) * wB; }
    m *= cut * fade;
    if (!HAS_KIT || m <= 0.01) return Math.max(0, m);

    const highFace = smooth01((m - 20) / 105);
    const er = mtnErode(x, z, MERCY_ERODE_O, _erO);
    const dr = mtnDrainage(x, z, MERCY_DRAIN_O, _drO);
    // fine rock-face relief, ~11-27u, on steep high ground only
    const chipA = mtnNoise(x, z, 27, S_FINE);
    const chipB = mtnNoise(x, z, 11, S_FINE + 3);
    const chip = (1 - Math.abs(2 * chipA - 1)) * 0.6 + (1 - Math.abs(2 * chipB - 1)) * 0.4;
    const faceRough = highFace * smooth01((er.slope - 0.08) / 0.32);
    let f = 1
      - 0.16 * highFace * dr.carve * (1 - 0.42 * dr.bed)       // drainage valleys
      - 0.07 * highFace * clamp01(-er.v * 2.2)                 // eroded hollows
      - 0.12 * faceRough * (1 - chip)                          // chipped rock faces
      - 0.04 * (1 - highFace) * dr.carve * dr.carve;           // the foot drains too
    // SUMMIT GUARD: the peak is the resistant remnant; erosion eats the flanks
    let guard = 0;
    for (let gi = 0; gi < MERCY_PEAKS.length; gi++) {
      const pk = MERCY_PEAKS[gi];
      const gd = 1 - smooth01((Math.hypot(wx - pk.x, wz - pk.z) - 14) / 46);
      if (gd > guard) guard = gd;
    }
    if (guard > 0) f += (1 - f) * guard;
    // TALUS: rockfall refills the carve at the foot of every cliff
    MERCY_TALUS_O.alt = clamp01(m / 240); MERCY_TALUS_O.steep = er.slope;
    const tl = mtnTalus(x, z, MERCY_TALUS_O, _tlO);
    f += (1 - f) * clamp01(0.60 * tl.fill + 0.28 * tl.smooth) * mtnHiGate(m);
    // cirque headwalls on the shaded flank of every summit
    f *= mtnCirque(x, z, MERCY_PEAKS, MERCY_CIRQUE_O);
    // No geometric strata benches any more: bedding cut into a pyramid's
    // faces quantises its CONTOURS, and on these steep faces that read as
    // concentric rings round every summit (a ziggurat). The skin still paints
    // the bedding colour bands off the same field (mtnStrataTint).
    return Math.max(0, m * f);
  }

  // Fine rock-face relief, ~9-24u wavelength — the scale a 2.2 u/vertex mesh
  // can actually resolve and the scale the old field had NOTHING at (its
  // ridging bottomed out around 60u). Kept OUTSIDE the memo so the cache cell
  // size can never wash it out; a pure multiplier <= 1 (LAW 1).
  // Sub-memo-cell grit, ~4-6u: below the mesh's own resolution, so it exists
  // purely for FOOT-LEVEL feel (the player's collision capsule and the
  // snowboard read it) and for normals sampled at e=3.0. Kept outside the memo
  // because a 2.5u grid cannot carry it. Multiplier <= 1 (LAW 1).
  function mercyFineA(x, z, h) {
    if (!(h > 8) || !HAS_KIT || !EROSION_V4()) return 1;
    const alt = smooth01((h - 22) / 95);
    const a = mtnNoise(x, z, 6.5, S_FINE + 7);
    return 1 - 0.012 * alt * (1 - Math.abs(2 * a - 1));
  }

  // The memo. Cell 2.5 over the biome rect: the macro field's finest feature
  // is ~40u, so bilinear interpolation at 2.5u is exact to well under a
  // centimetre, while cutting the erosion stack's evaluation count by ~4x
  // across the (much denser) mesh. MESH AND PHYSICS BOTH GO THROUGH HERE.
  let _mercyMacro = null;
  function mercyMacro(x, z) {
    if (!_mercyMacro) {
      _mercyMacro = (CBZ.mtnGridCache && HAS_KIT)
        ? CBZ.mtnGridCache({
            fn: mercyMacroA, cell: 2.5,
            minX: A_MINX - 8, maxX: A_MAXX + 8, minZ: A_MINZ - 8, maxZ: A_MAXZ + 8,
          })
        : mercyMacroA;
    }
    return _mercyMacro(x, z);
  }
  CBZ.mtnMercyBounds = { minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ };

  // ---- THE PISTE AND THE LIFT, ONE DEFINITION EACH (authored frame) -------
  // The graded trail: continuous, with broad takeoff/landing knuckles.
  // Gaussian fronts with a quicker lee-side fall make a lip without a
  // discontinuity; the snowboard's ground-snap releases at the curvature.
  const PISTE_Z0 = -1705, PISTE_Z1 = -1275;
  const PISTE_JUMPS = [
    { z: -1392, a: 2.8, w: 11 },
    { z: -1472, a: 4.2, w: 14 },
    { z: -1553, a: 5.5, w: 16 },
    { z: -1622, a: 3.7, w: 12 },
  ];
  function pisteTrailA(z) {
    const t = clamp01((-z - 1290) / 400);
    let trail = 1.4 + 113 * Math.pow(t, 1.28);
    for (let i = 0; i < PISTE_JUMPS.length; i++) {
      const j = PISTE_JUMPS[i], dz = (z - j.z) / j.w;
      trail += j.a * Math.exp(-0.5 * dz * dz) * (dz > 0 ? 0.72 : 1);
    }
    return trail;
  }
  // The chairlift: base station on the graded lift-base pad, top station on
  // the piste. baseY/topY are the cable heights over the ground at each
  // station; `clear` is how far under the cable the lift corridor is cut.
  // The chairlift builder and the terrain's corridor cut both read this.
  const LIFT_A = { bx: 300, bz: -1275, tx: 470, tz: -1655, baseY: 12.6, topY: 18.6, clear: 10 };
  // The hunter's cabin stands on ground level (its building sits at y 0), so
  // its pad lives at the massif's south-east foot. It used to be (600,-1600),
  // halfway up the east face, where the pad dug a 100 m deep square shaft.
  const CABIN_A = { x: 700, z: -1385 };

  // AUTHORED-frame field — every constant in the body is stage-1
  // coordinates; the world-facing snowTerrainHeightAt below maps through
  // the dial, so the whole massif translates rigidly with the biome.
  const MERCY_FOOT = 3;
  function snowTerrainHeightAtA(x, z) {
    if (x < A_MINX || x > A_MAXX || z < A_MINZ || z > A_MAXZ) return 0;

    let h = mercyMacro(x, z);
    h *= mercyFineA(x, z, h);
    // the massif's east and west flanks are broad and ran out to the rect's
    // sides, where the edge cut them along two ruled lines: they now come
    // down over 160 m to a line wandering 0-140 m inside each side
    const eX = Math.min(x - A_MINX, A_MAXX - x) - 140 * noiseAt(x * 0.0017 + 3, z * 0.0031 - 8);
    h *= smooth01(eX / 160);
    // THE FOOT: under MERCY_FOOT metres the massif's ridge tails (they run on
    // for hundreds of metres at a few metres) are no part of it. The relief
    // comes off the valley floor smoothly and the mesh, which is drawn only
    // where the mountain is (buildMercyGround), ends on the mountain's own
    // foot instead of at the rect's edges.
    if (h <= MERCY_FOOT) h = 0;
    else { const e = h - MERCY_FOOT; h = e * e / (e + MERCY_FOOT); }

    // Low hummocks on the massif's own skirt keep its foot from being a
    // perfect plane. Not out in the valley: there the ground is the country's
    // own (the plate, see the mesh's strip in buildMercyGround), and a valley
    // floor raised a metre off it was the edge of a rectangle.
    const polar = Math.pow(noiseAt(x * 0.018 - 8, z * 0.018 + 12), 2) * 1.15 * smooth01((-z - 1180) / 130) * smooth01((h - 0.3) / 5);
    h += polar;

    // THE LIFT CORRIDOR. The cable is a straight span from the base station
    // (graded flat, ground 0) to the top station on the piste, so any ridge
    // under that line would swallow it. Within ~40 m of the line the ground
    // is cut down to LIFT_A.clear below the cable, with the corridor walls
    // rising away from it: a cleared lift line, the way a real one is cut.
    {
      const lx = LIFT_A.tx - LIFT_A.bx, lz = LIFT_A.tz - LIFT_A.bz;
      const ll = Math.sqrt(lx * lx + lz * lz);
      const rx = x - LIFT_A.bx, rz = z - LIFT_A.bz;
      const t = (rx * lx + rz * lz) / (ll * ll);
      if (t > 0 && t < 1) {
        const perp = Math.abs(rx * lz - rz * lx) / ll;
        const w = 1 - smooth01((perp - 12) / 30);
        if (w > 0) {
          const cable = LIFT_A.baseY + (pisteTrailA(LIFT_A.tz) + LIFT_A.topY - LIFT_A.baseY) * t;
          const cap = cable - LIFT_A.clear + perp * 0.35;
          if (h > cap) h -= (h - cap) * w;
        }
      }
    }

    // THE PISTE. Its authored graded trail (pisteTrailA) is laid into the
    // mountain through the col between the two highest summits. Beside it the
    // ground may neither rise nor fall faster than a fixed slope from the
    // trail's edge for ~80 m, so no wall can stand beside the run whatever the
    // massif around it does, then the 11 m trail + 25 m feather blend lays the
    // groomed surface itself. Both ends fade over 20 m, so the run meets the
    // col above and the valley below without a step.
    if (z >= PISTE_Z0 - 20 && z <= PISTE_Z1 + 20) {
      const trail = pisteTrailA(z);
      const ends = smooth01((z - (PISTE_Z0 - 20)) / 20) * smooth01((PISTE_Z1 + 20 - z) / 20);
      const dd = Math.max(0, Math.abs(x - snowRunXAtA(z)) - 11);
      const hi = trail + 3 + 0.62 * dd;
      if (h > hi) h -= (h - hi) * (1 - smooth01((dd - 40) / 40)) * ends;
      // Below the massif's foot the trail runs higher than the valley, and a
      // steep fill would stand it on a dike. The low side is a BROAD shoulder
      // instead (0.3 fall, fading out 60-150 m off the edge): the run comes
      // down the crest of a wide snow spur off the col, the way a real piste
      // follows a groomed ridge.
      const lo = trail - 2 - 0.3 * dd;
      if (h < lo) h += (lo - h) * (1 - smooth01((dd - 60) / 90)) * ends;
      const trailBlend = (1 - smooth01((dd) / 25)) * ends;
      h = mix(h, trail, trailBlend);
    }

    // Real resorts grade pads for structures and freeze lakes in basins.  The
    // feathers prevent the old vertical "prop meets floor" seams.
    h *= flatCircleFactor(x, z, 180, -1380, 91, 126);                 // frozen lake
    h *= flatRectFactor(x, z, 360, -1250, 31, 25, 34);               // lodge
    h *= flatRectFactor(x, z, 640, -1230, 122, 92, 46);              // Pinecrest
    {                                                                // Pinecrest Road bed
      const zS = MAXZ - DZ, zN = PINE_ROAD.mainZ;                    // shore -> main street
      h *= flatRectFactor(x, z, PINE_ROAD.x, (zS + zN) / 2, PINE_ROAD.grade, Math.abs(zS - zN) / 2 + PINE_ROAD.grade, PINE_ROAD.feather);
      h *= flatRectFactor(x, z, (PINE_ROAD.x + 530) / 2, zN, (530 - PINE_ROAD.x) / 2 + PINE_ROAD.grade, PINE_ROAD.grade, PINE_ROAD.feather);
      h *= flatRectFactor(x, z, (360 + PINE_ROAD.x) / 2, zN, (PINE_ROAD.x - 360) / 2 + 8, 10, 24); // lodge spur bed
    }
    h *= flatRectFactor(x, z, CABIN_A.x, CABIN_A.z, 18, 15, 24);     // hunter's cabin pad
    h *= flatRectFactor(x, z, 300, -1275, 26, 22, 28);               // lift base
    for (let i = 0; i < SNOW_BUILDING_CLEARINGS.length; i++) {
      const c = SNOW_BUILDING_CLEARINGS[i];
      h *= flatRectFactor(x, z, c.cx, c.cz, c.hx, c.hz, c.feather);
    }

    // The terrain itself dies into the surrounding continent on every edge.
    const edge = Math.min(x - A_MINX, A_MAXX - x, z - A_MINZ, A_MAXZ - z);
    h *= smooth01(edge / 30);
    return Math.max(0, h);
  }
  // world-facing oracle (physics/audit/consumers) — dial-mapped.
  function snowTerrainHeightAt(x, z) { return snowTerrainHeightAtA(x - DX, z - DZ); }

  function snowTerrainNormalAt(x, z, out) {
    out = out || new THREE.Vector3();
    // 3.0, not 2.2: the macro field is read through a 2.5u memo grid, and a
    // central difference narrower than the memo cell would amplify the memo's
    // bilinear creases into visible faceting. One cell + a margin samples the
    // real surface slope instead of the interpolant's seams.
    const e = 3.0;
    const dx = snowTerrainHeightAt(x + e, z) - snowTerrainHeightAt(x - e, z);
    const dz = snowTerrainHeightAt(x, z + e) - snowTerrainHeightAt(x, z - e);
    return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }

  /* A MOUNTAIN SEEN FROM KILOMETRES AWAY STANDS FROM THE START. On a phone each massif is built when the player comes within
     a kilometre, and the haze over it is thin enough to see it at five: driving north it stood up in one frame, "a small group
     of snowy peaks comes at once" (seen at (410,-2248), 2026-12-23). Its far copy (world/far_stand.js) is the same field on a
     coarse even grid, each height read once, painted by the same lines as the near one; slopes and hollows are read off the
     grid. A few milliseconds a frame after the start, then the near one takes over through the dither. */
  function farField(xs, zs, ox, oz, fn) {        // xs, zs: mesh-local lines; -> { h(x, z), n(x, z, out) } in the world's frame
    const nx = xs.length, nz = zs.length, H = new Float32Array(nx * nz), sx = xs[1] - xs[0], sz = zs[1] - zs[0];
    const h = function (x, z) {
      const u = Math.max(0, Math.min(nx - 1.001, (x - ox - xs[0]) / sx)), v = Math.max(0, Math.min(nz - 1.001, (z - oz - zs[0]) / sz));
      const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i;
      return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + nx] * (1 - a) + H[k + nx + 1] * a) * b;
    };
    return { h: h,
      n: function (x, z, out) { return out.set((h(x - sx, z) - h(x + sx, z)) / (2 * sx), 1, (h(x, z - sz) - h(x, z + sz)) / (2 * sz)).normalize(); },
      read: function* () { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { H[j * nx + i] = fn(xs[i] + ox, zs[j] + oz); if ((i & 7) === 7) yield; } } };
  }
  /* THE GRID'S LINES IN PIECES. mtnAdaptiveAxis asks the field some thousands of times before it lays a line, 270 ms in one
     go for the range: it is asked where it will look, the answers are found a few at a time, then it is asked again. */
  function* axisLines(seg, a, b, fn, o) {
    const at = new Map();
    CBZ.mtnAdaptiveAxis(seg, a, b, function (q) { at.set(q, 0); return 0.5; }, o);
    for (const q of at.keys()) { at.set(q, fn(q)); yield; }
    return CBZ.mtnAdaptiveAxis(seg, a, b, function (q) { const v = at.get(q); return v === undefined ? fn(q) : v; }, o);
  }
  // geometry.computeVertexNormals() of an indexed grid, some thousand triangles at a time
  function* smoothNormals(geo) {
    const P = geo.attributes.position.array, I = geo.index.array, N = new Float32Array(P.length);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[c] - P[b], uy = P[c + 1] - P[b + 1], uz = P[c + 2] - P[b + 2], vx = P[a] - P[b], vy = P[a + 1] - P[b + 1], vz = P[a + 2] - P[b + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
      if (i % 24576 === 24573) yield;
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; if (i % 49152 === 49149) yield; }
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  }
  function evenLines(n, half) { const a = new Float64Array(n + 1); for (let i = 0; i <= n; i++) a[i] = -half + 2 * half * i / n; return a; }

  // -----------------------------------------------------------------------
  // GREATER MERCY RANGE — ten deliberately different mountain families,
  // expanded into fifty rounded alpine lobes. These are not cloned cone props: one
  // continuous, collision-backed heightfield connects the whole northern
  // skyline. Family scale still runs from 1x through 10x, but geological height
  // and footprint grow sub-linearly; multiplying every dimension literally by
  // ten produced kilometre-high featureless Gaussian balloons. A sharpened
  // crown plus multi-scale erosion keeps broad rounded bases without the blank
  // snowball silhouette. The original Mount Mercy above stays untouched
  // as the foreground hero/run and joins this range at its zero-height north
  // edge.
  // -----------------------------------------------------------------------
  // authored-frame envelope; the world-frame GREAT_* below ride the dial so
  // the whole ten-family range translates rigidly with the snow island.
  const GREAT_A_MINX = -1450, GREAT_A_MAXX = 1750;
  const GREAT_A_MINZ = -4100, GREAT_A_MAXZ = A_MINZ;
  const GREAT_MINX = GREAT_A_MINX + DX, GREAT_MAXX = GREAT_A_MAXX + DX;
  const GREAT_MINZ = GREAT_A_MINZ + DZ, GREAT_MAXZ = GREAT_A_MAXZ + DZ;
  const GREAT_MAJOR = [
    { x: -1120, z: -2200, s: 1.0 },
    { x: -790,  z: -2580, s: 1.4 },
    { x: -390,  z: -2150, s: 1.8 },
    { x: 40,    z: -2700, s: 2.4 },
    { x: 430,   z: -2220, s: 3.0 },
    { x: 880,   z: -2780, s: 3.8 },
    { x: 1370,  z: -2180, s: 4.7 },
    { x: -820,  z: -3440, s: 6.0 },
    { x: 250,   z: -3500, s: 10.0 },
    { x: 1260,  z: -3420, s: 8.0 },
  ];
  const GREAT_LOBES = [];
  function greaterHash(i, j) {
    const h = Math.sin((i + 1) * 91.713 + (j + 3) * 37.119) * 43758.5453;
    return h - Math.floor(h);
  }
  // TERRAIN_PEAKS_V2 term 2 — HIERARCHY. A steeper summit ladder (0.76) and
  // a shoulder share capped at 0.34 of the parent. Before: the biggest
  // summit's shoulders reached 232 u and out-topped six of the ten summits.
  // After: no shoulder can reach the smallest summit. Amplitude is renormalised
  // (92 -> 74) so the RANGE's own top stays where it was — this redistributes
  // mass into a hierarchy, it does not grow the massif.
  // GP_AMP is solved, not chosen: 92*10^0.62 = 384 was the old top summit, so
  // 384/10^0.76 = 67 keeps the RANGE EXACTLY AS TALL while the ladder under it
  // gets steeper. A shape change that also grows the massif is a different
  // change, and it would move the math gate's mountain-cell sets.
  // The shoulder share is solved too: the tallest parent is 10^0.76 = 5.754x
  // the smallest SUMMIT, so 1/5.754 = 0.1738 is the exact share at which the
  // biggest summit's biggest shoulder EQUALS the smallest summit. The share
  // below tops out at 0.168, strictly under it — so no shoulder anywhere in the
  // range can out-top any summit. That is the hierarchy, stated as an
  // inequality instead of as taste.
  const GP_EXP = PEAKS_V2() ? 0.76 : 0.62;
  const GP_AMP = PEAKS_V2() ? 67 : 92;
  const GP_SH0 = PEAKS_V2() ? 0.072 : 0.30;     // shoulder share, innermost
  const GP_SHJ = PEAKS_V2() ? 0.021 : 0.055;    // …per ring outward
  const GP_SHV = PEAKS_V2() ? 0.033 : 0.09;     // …hash jitter (max share 0.168)
  /* ---- RIDGES, NOT DOMES (2026-09-27) -----------------------------------
     A hillshade of this field (no browser: sample the oracle, shade it)
     showed exactly what the coast sees: ten ISOLATED round domes on a
     plateau, each wearing a star of radial pleats, the "row of cones" every
     earlier wave tuned the skin of. A range is a network of CRESTS: long
     summit ridges along the strike, spur ridges falling off them, saddles
     tying neighbours together, and V-shaped gullies down every flank
     between the spurs. So each mass is now a CAPSULE (a crest SEGMENT with
     a Gaussian cross-profile) instead of a point:
       - summits: a crest along the range strike (+-20 deg per summit),
         falling off toward its ends (a multi-top summit ridge, not a pin);
       - the forty shoulders become SPURS: the same masses, now segments
         aimed out from their parent, descending as they go;
       - SADDLES: every summit is tied to its nearest neighbour by a low
         crest (<= 0.42 of the lower one), so the range reads connected;
       - the star pleats are gone; the island volcano's barranco law takes
         their place, generalised to a crest: asymmetric corrugation (deep
         narrow valleys, broad rounded interfluves) indexed by distance ALONG
         the crest, so gullies run straight down the fall line of each flank
         and fan radially round the crest's ends, nil at the crest and the
         foot, deepest a third of the way down.
     Hierarchy is unchanged: same summit amplitudes, same shoulder shares. */
  const GREAT_STRIKE0 = CBZ.mtnStrikeOf ? CBZ.mtnStrikeOf(GREAT_MAJOR) : 0;
  // A crest is LONG and NARROW: the cross-section is `narrow` of the old
  // round lobe's sigma and the crest segment carries the rest of the mass.
  function capsule(l, ang, halfLen, kind, narrow) {
    l.ax = Math.cos(ang); l.az = Math.sin(ang);
    l.L = halfLen; l.sig = (l.sx + l.sz) * 0.5 * (narrow || 1); l.kind = kind;
    l.gsp = Math.max(38, l.sig * 0.42);          // gully spacing along the crest
    const reach = l.L + 4 * l.sig;
    l.bx = reach; l.bz = reach;                  // reject box half-extent
    return l;
  }
  for (let gi = 0; gi < GREAT_MAJOR.length; gi++) {
    const m = GREAT_MAJOR[gi];
    const scaled = Math.pow(m.s, GP_EXP);
    const mainAmp = GP_AMP * scaled;
    const main = {
      x: m.x, z: m.z,
      sx: 48 + 67 * scaled, sz: 44 + 61 * scaled,
      a: mainAmp, major: true,
    };
    capsule(main, GREAT_STRIKE0 + (greaterHash(gi, 41) - 0.5) * 1.3, (46 + 64 * scaled) * 1.3, "summit", 0.64);
    GREAT_LOBES.push(main);
    // Four offset shoulders per summit = 10 mains + 40 spurs = 50
    // independently sized masses. They are deterministic and allocate once.
    for (let j = 0; j < 4; j++) {
      const u = greaterHash(gi, j), v = greaterHash(gi + 17, j + 9);
      const angle = (j / 4) * Math.PI * 2 + (u - 0.5) * 0.9;
      const ring = (70 + j * 23) * Math.pow(m.s, 0.38) * (0.82 + v * 0.36);
      const ss = scaled * (0.33 + j * 0.075 + u * 0.10);
      const sp = {
        x: m.x + Math.cos(angle) * ring,
        z: m.z + Math.sin(angle) * ring,
        sx: 30 + 58 * ss,
        sz: 28 + 52 * ss,
        a: mainAmp * (GP_SH0 + j * GP_SHJ + v * GP_SHV), major: false,
      };
      // the spur's crest runs out from the summit, from half-way in
      capsule(sp, angle, ring * 0.75, "spur", 0.72);
      GREAT_LOBES.push(sp);
    }
  }
  // saddles: each summit to its nearest neighbour (unique pairs, < 1.3 km)
  (function saddles() {
    const seen = {};
    for (let i = 0; i < GREAT_MAJOR.length; i++) {
      let best = -1, bd = 1300;
      for (let j = 0; j < GREAT_MAJOR.length; j++) {
        if (j === i) continue;
        const d = Math.hypot(GREAT_MAJOR[j].x - GREAT_MAJOR[i].x, GREAT_MAJOR[j].z - GREAT_MAJOR[i].z);
        if (d < bd) { bd = d; best = j; }
      }
      if (best < 0) continue;
      const key = Math.min(i, best) + ":" + Math.max(i, best);
      if (seen[key]) continue;
      seen[key] = 1;
      const A = GREAT_LOBES[i * 5], B = GREAT_LOBES[best * 5];
      const sig = Math.min(A.sig, B.sig) * 0.62;
      const sd = {
        x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, sx: sig, sz: sig,
        a: 0.42 * Math.min(A.a, B.a), major: false, saddle: true,
      };
      capsule(sd, Math.atan2(B.z - A.z, B.x - A.x), bd * 0.5, "saddle");
      GREAT_LOBES.push(sd);
    }
  })();
  // ARMS OFF THE MAIN CREST. The saddles tie each summit to its nearest
  // neighbour, so the seven front summits tied only to each other and stood
  // in a row on the plain before the main crest (families 7-9): from the
  // valley a line of separate hills, and the tallest of them, standing
  // alone at the east end, a cone. A range is a crest with arms: every
  // front summit now sits at the end of a spur that runs down to it from
  // the nearest summit of the main crest, falling as it goes (the spur law
  // in greatLobeH), so each is the last high point of an arm of the range.
  (function arms() {
    const MAIN = [7, 8, 9];
    for (let i = 0; i < 7; i++) {
      const F = GREAT_LOBES[i * 5];
      let best = -1, bd = Infinity;
      for (const j of MAIN) {
        const M = GREAT_LOBES[j * 5], d = Math.hypot(M.x - F.x, M.z - F.z);
        if (d < bd) { bd = d; best = j; }
      }
      const M = GREAT_LOBES[best * 5];
      const ux = (F.x - M.x) / bd, uz = (F.z - M.z) / bd;
      // from just off the main summit to just short of the front one
      const x0 = M.x + ux * M.sig * 0.8, z0 = M.z + uz * M.sig * 0.8;
      const x1 = F.x - ux * F.sig * 0.5, z1 = F.z - uz * F.sig * 0.5;
      const half = Math.hypot(x1 - x0, z1 - z0) * 0.5;
      const sig = Math.max(60, F.sig * 0.9);
      const arm = {
        x: (x0 + x1) * 0.5, z: (z0 + z1) * 0.5, sx: sig, sz: sig,
        // high where it leaves the crest, about two fifths of the front
        // summit's height where it reaches it (spur law: 1 at the crest end,
        // 0.62 at the far end)
        a: Math.min(0.55 * M.a, 0.64 * F.a + 0.10 * M.a), major: false, arm: true,
      };
      capsule(arm, Math.atan2(z1 - z0, x1 - x0), half, "spur");
      GREAT_LOBES.push(arm);
    }
  })();
  /* ---- ARÊTE RIDGES FOR GREATER MERCY (same alpine grammar as Mount Mercy) --
     The Gaussian-capsule + sqrt(sum2) union + 1.9x vertical stretch + wide
     summit guard produced smooth rounded bread-loaf / sugarlump domes, while
     Mount Mercy right beside it (mercyRidgeH double-exponential arêtes + smax
     V-creases + post-union fall-line couloirs) read as real fractured alpine
     rock from every distance. Build Greater Mercy from the same branching
     arête-ridge network (multi-horn summit crests, sharp descending arête
     arms, V-pass saddles, domain-warped kinks, post-union fall-line couloirs),
     keeping GREAT_LOBES populated for peakShapeAudit / hierarchy compatibility. */
  const GREAT_RIDGES = [];
  const GREAT_HORNS = [];
  function greatWidth1(hc) {
    // Match Mount Mercy's solid alpine massif bulk even after the 1.9x MASSIF_AMP
    // stretch above 45-70 m, so giant 580 m peaks have broad monumental glacial
    // flanks sweeping up to crisp arête crests (never narrow shark-tooth needles
    // and never rounded Gaussian domes).
    return 22 + 0.44 * hc * (1 + 0.85 * smooth01((hc - 35) / 55));
  }
  function addGreatRidge(ax, az, ha, bx, bz, hb) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 4) return;
    const wMax = greatWidth1(Math.max(ha, hb)) * 2.35;
    const pad = wMax * 3.8;
    GREAT_RIDGES.push({
      ax: ax, az: az, ha: ha, hb: hb, len: len,
      ux: dx / len, uz: dz / len,
      minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad,
      minZ: Math.min(az, bz) - pad, maxZ: Math.max(az, bz) + pad,
    });
  }
  (function buildGreatRidges() {
    const tops = [];
    for (let gi = 0; gi < GREAT_MAJOR.length; gi++) {
      const m = GREAT_MAJOR[gi];
      const scaled = Math.pow(m.s, GP_EXP);
      // Base erosion factor is 1.0 (matching Mount Mercy; legacy was 0.80), so
      // 0.85 keeps the exact same grand ~575-590 m summit elevations after MASSIF_AMP.
      const ha = GP_AMP * scaled * 0.85;
      const ang = GREAT_STRIKE0 + (greaterHash(gi, 41) - 0.5) * 1.10;
      const span = 76 + 48 * scaled;
      tops.push({ x: m.x, z: m.z, ha: ha, s: m.s, scaled: scaled });
      GREAT_HORNS.push({ x: m.x, z: m.z, r0: 18 + ha * 0.045, r1: 80 + ha * 0.55, w: 0.65 + 0.35 * Math.min(1, ha / 315) });

      // Multi-horn summit crest along strike: Main -> Col <- SubHorn -> Nose
      const sides = gi >= 3 ? [-1, 1] : [greaterHash(gi, 47) < 0.5 ? -1 : 1];
      const subPts = [];
      for (let si = 0; si < sides.length; si++) {
        const sgn = sides[si];
        const aSide = ang + (sgn < 0 ? Math.PI : 0) + (greaterHash(gi, 51 + si * 7) - 0.5) * 0.42;
        const cs = Math.cos(aSide), sn = Math.sin(aSide);
        const colD = span * (0.46 + 0.10 * greaterHash(gi, 53 + si * 7));
        const subD = span * (0.88 + 0.16 * greaterHash(gi, 59 + si * 7));
        const hCol = ha * (0.64 + 0.10 * greaterHash(gi, 61 + si * 7));
        const hSub = ha * (0.76 + 0.10 * greaterHash(gi, 67 + si * 7));
        const colX = m.x + cs * colD, colZ = m.z + sn * colD;
        const subX = m.x + cs * subD, subZ = m.z + sn * subD;
        addGreatRidge(m.x, m.z, ha, colX, colZ, hCol);
        addGreatRidge(subX, subZ, hSub, colX, colZ, hCol);
        GREAT_HORNS.push({ x: subX, z: subZ, r0: 14 + hSub * 0.04, r1: 65 + hSub * 0.48, w: 0.55 + 0.30 * Math.min(1, hSub / 315) });
        subPts.push({ x: subX, z: subZ, h: hSub, ang: aSide });
        // Outer descending arête nose off the sub-horn (kinked naturally)
        const aNose = aSide + (greaterHash(gi, 71 + si * 7) - 0.5) * 0.55;
        const noseL = span * (0.90 + 0.35 * greaterHash(gi, 73 + si * 7));
        addGreatRidge(subX, subZ, hSub, subX + Math.cos(aNose) * noseL, subZ + Math.sin(aNose) * noseL, ha * 0.14);
      }
      // Single-side small front massifs still get a descending opposite tail
      if (sides.length === 1) {
        const aTail = ang + (sides[0] < 0 ? 0 : Math.PI) + (greaterHash(gi, 79) - 0.5) * 0.45;
        const tailL = span * (1.15 + 0.30 * greaterHash(gi, 83));
        addGreatRidge(m.x, m.z, ha, m.x + Math.cos(aTail) * tailL, m.z + Math.sin(aTail) * tailL, ha * 0.14);
      }

      // Radiating descending arête arms (cross-strike pyramidal faces & spurs)
      const armN = gi >= 7 ? 5 : 4;
      for (let j = 0; j < armN; j++) {
        const u = greaterHash(gi, j + 101), v = greaterHash(gi + 17, j + 113);
        const sideSign = (j % 2 === 0) ? 1 : -1;
        const fan = (j >= 2 ? 0.42 : -0.18) * (j === 4 ? -0.9 : 1);
        const aArm = ang + sideSign * (1.42 + fan) + (u - 0.5) * 0.62;
        const src = (j >= 2 && subPts.length) ? subPts[(j - 2) % subPts.length] : { x: m.x, z: m.z, h: ha };
        const armL = (165 + 80 * scaled) * (0.78 + 0.42 * v);
        const hEnd = src.h * (0.12 + 0.08 * greaterHash(gi + 29, j + 3));
        if (m.s >= 3.0 && j < 2) {
          // Branching/dogleg major arête: upper steep horn -> mid shoulder -> lower spur
          const midX = src.x + Math.cos(aArm) * armL * 0.52;
          const midZ = src.z + Math.sin(aArm) * armL * 0.52;
          const hMid = src.h * (0.48 + 0.10 * u);
          addGreatRidge(src.x, src.z, src.h, midX, midZ, hMid);
          const aBend = aArm + (greaterHash(gi + 37, j + 19) - 0.5) * 0.80;
          addGreatRidge(midX, midZ, hMid, midX + Math.cos(aBend) * armL * 0.62, midZ + Math.sin(aBend) * armL * 0.62, hEnd);
        } else {
          addGreatRidge(src.x, src.z, src.h, src.x + Math.cos(aArm) * armL, src.z + Math.sin(aArm) * armL, hEnd);
        }
      }
    }
    // Connecting V-pass saddle ridges between nearest neighbouring massifs
    const seen = {};
    for (let i = 0; i < tops.length; i++) {
      let best = -1, bd = 1350;
      for (let j = 0; j < tops.length; j++) {
        if (j === i) continue;
        const d = Math.hypot(tops[j].x - tops[i].x, tops[j].z - tops[i].z);
        if (d < bd) { bd = d; best = j; }
      }
      if (best < 0) continue;
      const key = Math.min(i, best) + ":" + Math.max(i, best);
      if (seen[key]) continue;
      seen[key] = 1;
      const A = tops[i], B = tops[best];
      const mx = (A.x + B.x) * 0.5, mz = (A.z + B.z) * 0.5;
      const hCol = 0.38 * Math.min(A.ha, B.ha);
      addGreatRidge(A.x, A.z, A.ha * 0.88, mx, mz, hCol);
      addGreatRidge(B.x, B.z, B.ha * 0.88, mx, mz, hCol);
    }
    // Connecting ridge arms tying each of the 7 front peaks into the 3 rear giants
    const MAIN = [7, 8, 9];
    for (let i = 0; i < 7; i++) {
      const F = tops[i];
      let best = -1, bd = Infinity;
      for (let k = 0; k < MAIN.length; k++) {
        const M = tops[MAIN[k]], d = Math.hypot(M.x - F.x, M.z - F.z);
        if (d < bd) { bd = d; best = MAIN[k]; }
      }
      const M = tops[best];
      const px = M.x * 0.46 + F.x * 0.54, pz = M.z * 0.46 + F.z * 0.54;
      const hPass = Math.min(0.44 * M.ha, 0.58 * F.ha);
      addGreatRidge(M.x, M.z, M.ha * 0.86, px, pz, hPass);
      addGreatRidge(F.x, F.z, F.ha * 0.92, px, pz, hPass);
    }
  })();
  // One Greater Mercy arête's UNCARVED height at (x,z) — identical double-
  // exponential concave cross-profile and fall-line coordinates as mercyRidgeH.
  function greatRidgeH(r, x, z, o) {
    if (!o && (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ)) return 0;
    const px = x - r.ax, pz = z - r.az;
    const u = px * r.ux + pz * r.uz;
    const v = -px * r.uz + pz * r.ux;
    const t = u <= 0 ? 0 : (u >= r.len ? 1 : u / r.len);
    const du = u - t * r.len;
    const d2 = du * du + v * v;
    const q = 1 - t, q02 = q > 0 ? Math.pow(q, 0.2) : 0;
    const hc = r.hb + (r.ha - r.hb) * q * q02;
    const w1 = greatWidth1(hc), w2 = 2.35 * w1;
    // Crisp 5 m pyramidal alpine crest (avoids any finger/thumb-tip rounding
    // after the 1.9x vertical MASSIF_AMP stretch on the tallest 560 m horns).
    const ds = Math.sqrt(d2 + 25) - 5;
    if (!o && ds > 4.2 * w2) return 0;
    if (o) {
      const descent = (r.ha - r.hb) * 1.2 * q02 / r.len;
      const face = hc * (0.72 / w1 + 0.28 / w2);
      const fall = Math.min(1.5, descent / Math.max(0.2, face));
      o.along = u - (v < 0 ? -v : v) * fall;
      o.side = v < 0 ? 0 : 101;
      o.ds = ds; o.rn = ds / (2.3 * w1); o.hc = hc;
    }
    return hc * (0.72 * Math.exp(-ds / w1) + 0.28 * Math.exp(-ds / w2));
  }
  const GCOUL_SP = 48;
  function greatCouloir(i, o) {
    if (!(o.rn < 1) || !(o.hc > 26)) return 1;
    const env = Math.sin(Math.PI * Math.pow(o.rn, 0.6));
    const salt = S_GRIDGE + 31 + i * 7 + o.side;
    const aw = o.along + (mNoise(o.along, o.ds, GCOUL_SP * 3, salt + 3) - 0.5) * GCOUL_SP * 1.3;
    const c1 = 2 * mNoise(aw, o.ds * 0.1, GCOUL_SP, salt) - 1;
    const c2 = 2 * mNoise(aw, o.ds * 0.1, GCOUL_SP * 2.3, salt + 5) - 1;
    let c = (c1 + (c2 - c1) * smooth01(o.rn * 1.5)) * 2.0;
    c = c < 0 ? -Math.pow(Math.min(1, -c), 1.4) : 0.4 * Math.pow(Math.min(1, c), 0.8);
    return 1 + 0.37 * env * c;
  }
  const _grA = { along: 0, side: 0, ds: 0, rn: 0, hc: 0 }, _grB = { along: 0, side: 0, ds: 0, rn: 0, hc: 0 };

  // one lobe's height at (x,z): capsule cross-profile x crest law x gullies (kept for legacy PEAKS_V2=false reference)
  function greatLobeH(l, i, x, z) {
    const px = x - l.x, pz = z - l.z;
    if (px < -l.bx || px > l.bx || pz < -l.bz || pz > l.bz) return 0;
    const u = px * l.ax + pz * l.az, v = -px * l.az + pz * l.ax;
    const uc = u < -l.L ? -l.L : (u > l.L ? l.L : u);
    const du = u - uc;
    const r = Math.sqrt(du * du + v * v) / l.sig;
    if (r > 4) return 0;
    const base = Math.exp(-0.5 * r * r);
    let profile = l.major
      ? base * (0.22 + 0.78 * Math.pow(base, 1.35))
      : base * (0.76 + 0.24 * base);
    profile += (l.major ? 0.42 : 0.18) * base * (1 - base);      // the broad concave apron
    const t = uc / (l.L || 1);                                     // -1..1 along the crest
    const crest = l.kind === "summit" ? 1 - 0.30 * t * t
      : l.kind === "spur" ? 1 - 0.38 * (t + 1) * 0.5              // falls away from its parent
      : 0.78 + 0.22 * t * t;                                       // a saddle dips mid-way
    // arc length ALONG the crest; round the ends it keeps counting round
    // the cap at one sigma, so gullies fan radially there
    let along = uc;
    if (du !== 0) {
      const phi = Math.atan2(Math.abs(v), Math.abs(du));         // 0 at the tip .. pi/2 at the side
      // arc length at the point's own distance: constant gully spacing
      // round the end, no star converging on the crest tip
      along = (du > 0 ? 1 : -1) * (l.L + (1.5707963 - phi) * Math.sqrt(du * du + v * v));
    }
    // gully envelope: nil on the crest and the foot, deepest ~1 sigma down
    const rn = r / 2.7;
    const env = rn >= 1 ? 0 : Math.sin(3.14159265 * Math.pow(rn, 0.62));
    let c = 0;
    if (env > 0) {
      // TRIBUTARIES MERGE DOWNHILL: the pattern's spacing grows with the
      // distance from the crest, so near the top there are many small
      // gullies and lower down fewer, bigger valleys; a slow warp of the
      // along-coordinate by depth lets each one meander instead of ruling
      // a straight stripe down the flank
      const dist = r * l.sig;
      const warp = (mtnNoise(along * 0.5, dist, l.gsp * 3, S_GRIDGE + 53 + i) - 0.5) * l.gsp * 1.4;
      const aw = (along + warp) / (0.55 + 0.9 * rn);
      c = 2 * mtnNoise(aw, dist * 0.12, l.gsp, S_GRIDGE + 31 + i) - 1;
      c = c * 1.7 + 0.55 * (2 * mtnNoise(aw, 0, l.gsp * 0.43, S_GRIDGE + 97 + i) - 1) * (1 - rn);
      c = c < 0 ? -Math.pow(Math.min(1, -c), 1.6) : 0.45 * Math.pow(Math.min(1, c), 0.75);
    }
    // tiny masses stay smooth; a big flank is cut a quarter deep
    const depth = (l.major ? 0.30 : (l.saddle ? 0.16 : 0.22)) * smooth01((l.a - 18) / 60);
    return l.a * profile * crest * (1 + depth * env * c);
  }

  // AUTHORED-frame field (lobes/erosion constants are stage-1 coordinates);
  // the world-facing greaterMercyHeightAt below maps through the dial.
  //
  // Same V4 treatment as Mount Mercy, tuned one scale coarser (these summits
  // are 2-8x larger and are read at kilometre distances, so the erosion works
  // at ~600u crest wavelength instead of ~260u and the strata beds are 34u
  // thick instead of 16u). The Gaussian lobe union, the 4σ reject, the family
  // ribs and the whole footprint are UNCHANGED — this only replaces the two
  // flat ridged multipliers with the shared erosion stack.
  const GREAT_MACRO_PEAKS = GREAT_MAJOR.map(function (m) {
    const s = Math.pow(m.s, 0.62);
    return { x: m.x, z: m.z, r0: 40 + 30 * s, r1: 150 + 230 * s, w: 0.85 };
  });
  // The far panorama's grain, read off its own summit scatter exactly like
  // Mount Mercy's. A range seen at kilometre distances is nothing BUT its
  // crest line, so this is where the anisotropy earns the most.
  const GREAT_STRIKE = CBZ.mtnStrikeOf ? CBZ.mtnStrikeOf(GREAT_MACRO_PEAKS) : 0;
  const GREAT_ANISO = 1.85;
  // the kit's option records for this field, built once (see Mount Mercy's)
  const GREAT_RIDGE_O = {
    oct: 5, cell: 600, lac: 2.07, gain: 0.55, sharp: 1.7,
    warp: 300, warpCell: 1700, salt: S_GRIDGE,
    strike: GREAT_STRIKE, aniso: GREAT_ANISO,
  };
  const GREAT_ERODE_O = {
    oct: 5, cell: 470, lac: 2.03, gain: 0.5, damp: 1.25,
    warp: 210, warpCell: 1400, salt: S_GERODE,
    strike: GREAT_STRIKE, aniso: 1 + (GREAT_ANISO - 1) * 0.55,
  };
  const GREAT_DRAIN_O = { oct: 4, cell: 1750, width: 0.32, warp: 430, salt: S_GRIVER };
  const GREAT_TALUS_O = { alt: 0, steep: 0, cell: 280, salt: S_GTALUS };
  const GREAT_CIRQUE_O = { depth: 0.15, shadeDir: -2.15 };
  const GREAT_TERRACE_O = { amount: 0, step: 34, dip: 52, dipCell: 1250, dipCell2: 340, salt: S_GSTRATA };
  function greaterMercyMacroA(x, z) {
    let h = 0;
    if (PEAKS_V2()) {
      // Domain warp so every arête kinks and doglegs naturally (same grammar as Mount Mercy)
      const wx = x + (noiseAt(x * 0.0024 + 17, z * 0.0024 - 31) - 0.5) * 90 + (mNoise(x, z, 150, S_GRIDGE + 7) - 0.5) * 28;
      const wz = z + (noiseAt(x * 0.0021 - 43, z * 0.0021 + 19) - 0.5) * 80 + (mNoise(x, z, 150, S_GRIDGE + 9) - 0.5) * 24;
      // Smooth-max union of sharp arête ridges (sharp V-creases, zero pillowy L2 bloat),
      // tracking top-2 owners for post-union fall-line couloirs.
      let m = 0, hA = -1, hB = -1, iA = 0, iB = 0;
      for (let i = 0; i < GREAT_RIDGES.length; i++) {
        const rh = greatRidgeH(GREAT_RIDGES[i], wx, wz, null);
        if (rh <= 0) continue;
        m = m > 0 ? smax(m, rh, 22) : rh;
        if (rh > hA) { hB = hA; iB = iA; hA = rh; iA = i; }
        else if (rh > hB) { hB = rh; iB = i; }
      }
      if (m <= 0.01) return 0;
      greatRidgeH(GREAT_RIDGES[iA], wx, wz, _grA);
      const cA = greatCouloir(iA, _grA);
      const wB = hB > 0 ? 0.5 * (1 - smooth01((hA - hB) / 22)) : 0;
      let cut = cA;
      if (wB > 0) { greatRidgeH(GREAT_RIDGES[iB], wx, wz, _grB); cut += (greatCouloir(iB, _grB) - cA) * wB; }
      h = m * cut;
    } else {
      let sum2 = 0;
      for (let i = 0; i < GREAT_LOBES.length; i++) {
        const l = GREAT_LOBES[i];
        const dx = (x - l.x) / l.sx, dz = (z - l.z) / l.sz;
        if (dx < -4 || dx > 4 || dz < -4 || dz > 4) continue;
        const base = Math.exp(-0.5 * (dx * dx + dz * dz));
        const profile = l.major
          ? base * (0.22 + 0.78 * Math.pow(base, 1.35))
          : base * (0.76 + 0.24 * base);
        const angle = Math.atan2(dz, dx);
        const radius = Math.sqrt(dx * dx + dz * dz);
        const ribs = 0.5 + 0.5 * Math.cos(angle * (6 + (i % 4)) + radius * 7.0 + i * 1.37);
        const face = l.major ? (1 - (1 - ribs) * 0.11) : (1 - (1 - ribs) * 0.06);
        const lh = l.a * profile * face;
        sum2 += lh * lh;
      }
      if (sum2 <= 0.0001) return 0;
      h = Math.sqrt(sum2);
    }
    const soft = 0.95 + 0.08 * noiseAt(x * 0.0017 + 61, z * 0.0017 - 27);
    const southJoin = smooth01((GREAT_A_MAXZ - z) / 155);
    const edge = Math.min(x - GREAT_A_MINX, GREAT_A_MAXX - x, z - GREAT_A_MINZ);
    const skirt = soft * southJoin * smooth01(edge / 125);
    if (skirt <= 0) return 0;

    if (!EROSION_V4()) {
      // ---- LEGACY erosion path, byte-identical (one-line revert) ---------
      const macro = ridgedAt(x * 0.0044 + 61, z * 0.0044 - 27);
      const detail = ridgedAt(x * 0.0105 - 18, z * 0.0105 + 43);
      const erosion = 0.64 + Math.min(1, macro * 0.68 + detail * 0.32) * 0.36;
      return Math.max(0, h * erosion * skirt);
    }

    const highFace = smooth01((h - 30) / 165);
    const er = mtnErode(x, z, GREAT_ERODE_O, _erO);
    const dr = mtnDrainage(x, z, GREAT_DRAIN_O, _drO);
    const gchipA = mtnNoise(x, z, 56, S_GFINE);
    const gchipB = mtnNoise(x, z, 24, S_GFINE + 3);
    const gchip = (1 - Math.abs(2 * gchipA - 1)) * 0.6 + (1 - Math.abs(2 * gchipB - 1)) * 0.4;
    const gFace = highFace * smooth01((er.slope - 0.08) / 0.32);
    // Same erosion grammar as Mount Mercy (baseline 1.0, tight summit guard,
    // no geometric terrace benches that turn steep pyramids into rings).
    let f = 1
      - 0.18 * highFace * dr.carve * (1 - 0.42 * dr.bed)
      - 0.08 * highFace * clamp01(-er.v * 2.2)
      - 0.14 * gFace * (1 - gchip)
      - 0.05 * (1 - highFace) * dr.carve * dr.carve;
    if (f > 1) f = 1; else if (f < 0.42) f = 0.42;
    // Gentle summit guard: prevents erosion from wiping the apex while fading
    // broadly enough (8..93 m, capped at 0.65) to avoid a pinched "neck" below
    // the tallest horns and let rock crags sculpt right up to the peak tip.
    let gguard = 0;
    for (let gi = 0; gi < GREAT_HORNS.length; gi++) {
      const pk = GREAT_HORNS[gi];
      const gd = 0.65 * (1 - smooth01((Math.hypot(x - pk.x, z - pk.z) - 8) / 85));
      if (gd > gguard) gguard = gd;
    }
    if (gguard > 0) f = f + (1 - f) * gguard;
    // talus aprons — fill-the-carve-back-in formulation, matching Mount Mercy
    GREAT_TALUS_O.alt = clamp01(h / 340); GREAT_TALUS_O.steep = er.slope;
    const tl = mtnTalus(x, z, GREAT_TALUS_O, _tlO);
    f = f + (1 - f) * clamp01(0.60 * tl.fill + 0.28 * tl.smooth) * mtnHiGate(h);
    f *= mtnCirque(x, z, GREAT_HORNS, GREAT_CIRQUE_O);
    return Math.max(0, h * f * skirt);
  }
  // Fine face relief for the range — 22-52u, kept outside the memo (LAW 1: <= 1).
  function greaterFineA(x, z, h) {
    if (!(h > 14) || !HAS_KIT || !EROSION_V4()) return 1;
    const alt = smooth01((h - 26) / 190);
    const a = mtnNoise(x, z, 13, S_GFINE + 7);
    let f = 1 - 0.016 * alt * (1 - Math.abs(2 * a - 1));
    // Ridged rock crags & skyline teeth on upper walls (matching Mount Mercy's jagged silhouettes)
    const crag = smooth01((h - 85) / 210);
    if (crag > 0) {
      const r1 = 1 - Math.abs(2 * mtnNoise(x, z, 52, S_GFINE + 11) - 1);
      const r2 = 1 - Math.abs(2 * mtnNoise(x, z, 22, S_GFINE + 13) - 1);
      f *= 1 - crag * (0.055 * (1 - r1) + 0.032 * (1 - r2));
    }
    return f;
  }
  // memo: cell 6 over a 3.2 x 2.3 km envelope (~207k floats). The clearings
  // list is applied OUTSIDE it, because it is build-time state.
  let _greatMacro = null;
  function greatMacro(x, z) {
    if (!_greatMacro) {
      _greatMacro = (CBZ.mtnGridCache && HAS_KIT)
        ? CBZ.mtnGridCache({
            fn: greaterMercyMacroA, cell: 6,
            minX: GREAT_A_MINX - 12, maxX: GREAT_A_MAXX + 12,
            minZ: GREAT_A_MINZ - 12, maxZ: GREAT_A_MAXZ + 12,
          })
        : greaterMercyMacroA;
    }
    return _greatMacro(x, z);
  }
  // ---- SNOW_MASSIF_AMP: the "absolutely massive" dial (owner order) -------
  // Scales ONLY the Greater Mercy massif — never Mount Mercy, whose field
  // carries the authored ski piste/jump knuckles/lift line, gameplay that a
  // blanket multiplier would silently re-grade. Applied through mtnHiGate
  // (identically 0 below 45u, 1 above 70u), the same provably-gate-safe
  // construction TERRAIN_RING_AMP uses: a sample under 45u is untouched, a
  // sample over the math gate's 25u mountain threshold stays over it, so the
  // gate's city-on-mountain / mountains-outside-snow cell sets are unchanged
  // by construction. Feet, pads, clearings, the causeway skirt — all live in
  // the untouched sub-45u band. `?cfg_SNOW_MASSIF_AMP=1` is the revert.
  function massifAmp() {
    const C = CBZ.CONFIG || {};
    if (C.SNOW_MASSIF_AMP == null) C.SNOW_MASSIF_AMP = 1.9;
    const v = +C.SNOW_MASSIF_AMP;
    return Number.isFinite(v) && v > 0 ? v : 1;
  }
  const GREAT_FOOT = 12;            // metres of relief under which the range is no part of the mountain (see THE FOOT)
  function greaterMercyHeightAtA(x, z) {
    if (x < GREAT_A_MINX || x > GREAT_A_MAXX || z < GREAT_A_MINZ || z > GREAT_A_MAXZ) return 0;
    let h = greatMacro(x, z);
    if (h <= 0) return 0;
    h *= greaterFineA(x, z, h);
    for (let i = 0; i < GREAT_BUILDING_CLEARINGS.length; i++) {
      const c = GREAT_BUILDING_CLEARINGS[i];
      h *= flatRectFactor(x, z, c.cx, c.cz, c.hx, c.hz, c.feather);
    }
    const K = massifAmp();
    if (K !== 1 && h > 0 && mtnHiGate) h *= 1 + (K - 1) * mtnHiGate(h);
    // THE RANGE HAS NO WALLS (owner, of the flyover: "cone mountains standing
    // on a flat square plate"). The field used to run at full height to the
    // envelope's edge and stop, so the families on its rim ended in a cliff
    // down to the plain. It now eases to nothing over the last 520 m, and
    // city/continent.js's foothills (up to ~58 m within 2.8 km of this rect)
    // rise to meet it: the range stands on its own apron.
    // (the ease runs 520 m in from a line that wanders 0-260 m inside the
    // envelope, so where the range dies out it does not do so parallel to
    // the envelope's four sides)
    const dIn = Math.min(x - GREAT_A_MINX, GREAT_A_MAXX - x, z - GREAT_A_MINZ, GREAT_A_MAXZ - z)
      - 260 * noiseAt(x * 0.0021 - 3, z * 0.0021 + 7);
    if (dIn < 520) { const t = dIn < 0 ? 0 : dIn / 520; h *= t * t * (3 - 2 * t); }
    // THE FOOT. The range stands on the plate (rangeBaseAt), and a family's
    // gaussian tail runs on for a kilometre at a few metres: the mesh would
    // then be drawn (in its own skin) right out to the eased edge, and its
    // outline would be the envelope's. Under GREAT_FOOT metres it is no part
    // of the mountain: the relief comes off the plate smoothly (no kink at
    // the foot) and the mesh ends on the mountain's own foot line.
    if (h <= GREAT_FOOT) return 0;
    const e = h - GREAT_FOOT;
    return e * e / (e + GREAT_FOOT);
  }
  CBZ.mtnGreatBounds = { minX: GREAT_MINX, maxX: GREAT_MAXX, minZ: GREAT_MINZ, maxZ: GREAT_MAXZ };

  /* ==================================================================
     CBZ.peakShapeAudit() — THE SILHOUETTE AS NUMBERS (TERRAIN_PEAKS_V2).

     "Multi-peaks that don't look like a real mountain" is a shape claim,
     and shape claims are measurable. Four numbers over the Greater Mercy
     envelope, sampled on the AUTHORED frame so the dial cannot move them:

       summits    — 8-neighbour local maxima above SUM_H. A range has a few
                    dominant summits; a field of similar bumps has dozens.
       maxH       — the top of the massif (must not grow: a shape change
                    that also raises the range is a different change).
       meanSlope  — mean |gradient| over the massif. Sharper spikes on a
                    narrow base read as a HIGHER mean slope; an apron
                    lowers it.
       baseWidth  — (cells above 5 u) / (cells above half the summit). The
                    ratio a real massif has is large — a long shallow foot
                    under a small crest. Spikes rising straight out of flat
                    ground score near 1.
  ================================================================== */
  CBZ.peakShapeAudit = function (opts) {
    opts = opts || {};
    const N = Number.isFinite(+opts.step) && +opts.step > 16 ? +opts.step : 220;
    const SUM_H = Number.isFinite(+opts.summit) ? +opts.summit : 60;
    const x0 = GREAT_A_MINX, x1 = GREAT_A_MAXX, z0 = GREAT_A_MINZ, z1 = GREAT_A_MAXZ;
    const dx = (x1 - x0) / N, dz = (z1 - z0) / N;
    const H = new Float32Array(N * N);
    let maxH = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = greaterMercyHeightAtA(x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz);
      H[j * N + i] = h; if (h > maxH) maxH = h;
    }
    let summits = 0, slopeSum = 0, slopeN = 0, wide = 0, crest = 0;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, h = H[k];
      if (h > 5) wide++;
      if (h > maxH * 0.5) crest++;
      if (h > 1) {
        const gx = (H[k + 1] - H[k - 1]) / (2 * dx), gz = (H[k + N] - H[k - N]) / (2 * dz);
        slopeSum += Math.sqrt(gx * gx + gz * gz); slopeN++;
      }
      if (h < SUM_H) continue;
      let top = true;
      for (let a = -1; a <= 1 && top; a++) for (let b = -1; b <= 1; b++) {
        if ((a || b) && H[(j + a) * N + (i + b)] > h) { top = false; break; }
      }
      if (top) summits++;
    }
    return {
      summits: summits,
      maxH: Math.round(maxH),
      meanSlope: +(slopeSum / Math.max(1, slopeN)).toFixed(3),
      baseWidth: +(wide / Math.max(1, crest)).toFixed(2),
      lobes: GREAT_LOBES.length,
      shoulderTop: Math.round(GREAT_LOBES.reduce(function (m, l) { return l.major ? m : Math.max(m, l.a); }, 0)),
      smallestSummit: Math.round(GREAT_LOBES.reduce(function (m, l) { return l.major ? Math.min(m, l.a) : m; }, 1e9)),
      v2: PEAKS_V2(),
    };
  };
  // AUTHORED-frame fields exposed for numeric probes/tooling (the world-facing
  // dial-mapped oracles are still published by the landmass builder, and they
  // remain the ONE function that feeds both the mesh and the physics floor —
  // these are the same closures, not a second implementation).
  CBZ.mtnMercyFieldA = snowTerrainHeightAtA;
  CBZ.mtnGreatFieldA = greaterMercyHeightAtA;
  /* THE RANGE STANDS ON THE COUNTRY. The ground plate (city/continent.js)
     lifts the land along the plan's Mercy Range and its foothills, inside
     this envelope too: 100-140 m of smooth swell across its middle. The
     range's field was laid on y = 0, so the plate buried the lower 100 m of
     every family and the small ones showed only their tops: smooth green
     domes on a plain, and the forest belt on their flanks under the plate.
     The field is now RELIEF ON THE PLATE: the drawn plate's own height
     (CBZ.countryReliefAt, published once the plate exists) plus the range's
     relief. Where the relief dies the range's mesh is not drawn and meets the
     plate exactly. Before the plate exists the base is 0, which is why the
     range's mesh and its forest are built after the continent (rangeLate). */
  function rangeBaseAt(x, z) {
    const f = CBZ.countryReliefAt;
    if (typeof f !== "function") return 0;
    const b = f(x, z);
    return b > 0 ? b : 0;
  }
  // the range's own relief above the plate (world frame)
  function greaterMercyReliefAt(x, z) { return greaterMercyHeightAtA(x - DX, z - DZ); }
  // world-facing oracle — dial-mapped; the ground: plate + relief
  function greaterMercyHeightAt(x, z) {
    const r = greaterMercyHeightAtA(x - DX, z - DZ);
    return x < GREAT_MINX || x > GREAT_MAXX || z < GREAT_MINZ || z > GREAT_MAXZ ? r : rangeBaseAt(x, z) + r;
  }

  function greaterMercyNormalAt(x, z, out) {
    out = out || new THREE.Vector3();
    // >= the 6u memo cell, for the same reason Mount Mercy's is >= its 2.5u.
    const e = 7.5;
    const dx = greaterMercyHeightAt(x + e, z) - greaterMercyHeightAt(x - e, z);
    const dz = greaterMercyHeightAt(x, z + e) - greaterMercyHeightAt(x, z - e);
    return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }

  // local seeded rng — never touch Math.random (determinism contract)
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // shared palette — snow, ice, rock, pine, lodge timber
  const COL = {
    // Fresh snow is a very high-albedo, nearly neutral surface. Keep the blue
    // in its shadow palette (and the much denser lake ice), not across every
    // lit face. Rock is deliberately warmer/neutral so exposed geology cannot
    // be mistaken for another blue snow band at aircraft distance.
    snow: 0xf6f8f9, snowShade: 0xd9e2e6, ice: 0xbfd9e6, iceDeep: 0x9cc2d6,
    rock: 0x74736f, rockDark: 0x454a4d, pine: 0x2f5d44, pineDk: 0x244a36,
    trunk: 0x5a4632, timber: 0x7a5638, timberDk: 0x5e4129, roofSnow: 0xf0f3f5,
    steel: 0x8a8f97, cable: 0x3a3d42, chair: 0xc23a3a, ember: 0xff7a2a, flag: 0xd23b3b,
  };

  // ============================================================
  /* ======================================================================
     THE SNOW PINE. It was three hexagonal cones and a white hexagonal cone
     on top: a stack of party hats. A snow-loaded spruce reads by its TIERS
     OF DROOPING BOUGHS — each whorl a skirt whose rim is serrated by branch
     tips that hang lower than the gaps between them, dark and open
     underneath — and by SNOW LYING ON EVERY TIER, not one cap on the tip.
       canopy — base at y = 0, height 4.2, widest r 1.55 (the old stack's
                box, so the placement, audit and LOD bake are unchanged);
                five serrated skirts, upper faces green, undersides dark.
       snow   — a shelf of snow on each skirt's upper surface and a crown
                on the leader, authored in the CANOPY's frame and shifted
                down 2.7 m, because the placer seats the cap 2.7·sc·vst
                above the canopy base with the canopy's own scale.
     The canopy wears a vertex-colour copy of the pine colour (never a
     mutated shared cmat); the snow keeps the shared snow material.
  ====================================================================== */
  const pineCache = {};
  const PINE_TIERS = [
    // [base y, apex y, radius]
    [0.00, 1.60, 1.55], [0.72, 2.20, 1.30], [1.40, 2.78, 1.06], [2.04, 3.36, 0.82], [2.66, 4.20, 0.58],
  ];
  function pineTier(pos, col, T, k, shelf) {
    const yb = T[0], ya = T[1], R = T[2], N = 14;
    const rim = [];
    for (let i = 0; i <= N; i++) {
      const a = (i % N) / N * Math.PI * 2 + k * 0.7;
      const tip = (i % 2) === 0;
      const j = 0.9 + 0.2 * Math.abs(Math.sin(i * 12.9898 + k * 78.233));
      const r = R * (tip ? 1 : 0.70) * j * (shelf ? 0.86 : 1);
      const y = yb + (tip ? -0.16 : 0.10) * R + (shelf ? 0.07 + (ya - yb) * 0.10 : 0);
      rim.push([Math.cos(a) * r, y, Math.sin(a) * r, tip]);
    }
    const apex = [0, ya + (shelf ? 0.04 : 0), 0];
    const under = [0, yb + (ya - yb) * 0.30, 0];
    for (let i = 0; i < N; i++) {
      const a = rim[i], b = rim[i + 1];
      // upper surface (CCW seen from outside/above): apex, b, a
      pos.push(apex[0], apex[1], apex[2], b[0], b[1], b[2], a[0], a[1], a[2]);
      const ka = a[3] ? 1.08 : 0.86, kb = b[3] ? 1.08 : 0.86;
      if (shelf) col.push(1, 1, 1, 1, 1, 1, 1, 1, 1);
      else col.push(0.92, 0.95, 0.92, kb, kb, kb * 0.96, ka, ka, ka * 0.96);
      if (!shelf) {
        // the dark, open underside of the whorl
        pos.push(under[0], under[1], under[2], a[0], a[1], a[2], b[0], b[1], b[2]);
        col.push(0.32, 0.34, 0.34, 0.58, 0.6, 0.6, 0.58, 0.6, 0.6);
      }
    }
  }
  function snowPineCanopy() {
    if (pineCache.canopy) return pineCache.canopy;
    const pos = [], col = [];
    for (let k = 0; k < PINE_TIERS.length; k++) pineTier(pos, col, PINE_TIERS[k], k, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = "snow-pine-canopy";
    return (pineCache.canopy = g);
  }
  function snowPineSnow() {
    if (pineCache.snow) return pineCache.snow;
    const pos = [], col = [];
    for (let k = 0; k < PINE_TIERS.length; k++) pineTier(pos, col, PINE_TIERS[k], k, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.translate(0, -2.7, 0);                      // the placer seats the cap 2.7 up the canopy
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = "snow-pine-snow";
    return (pineCache.snow = g);
  }
  function pineMaterial(hex) {
    const key = "m" + hex;
    if (pineCache[key]) return pineCache[key];
    const m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true, flatShading: true });
    m._shared = true;
    return (pineCache[key] = m);
  }
  CBZ.snowPineKit = { canopy: snowPineCanopy, snow: snowPineSnow, material: pineMaterial };

  // the Greater Range's mesh and forest, raised once the plate exists
  // (see THE RANGE STANDS ON THE COUNTRY): set by the builder, run by the
  // late builder registered after it
  let _rangeLate = null;
  function buildSnow(city) {
    const root = city.root;
    if (!root) return;
    // WHERE THE CAUSEWAY STOPS, decided against the world that actually exists
    // (see causewayCut's block comment). Must run before the layout reserve,
    // the deck, the region record and the road record — all four read it.
    CAUSEWAY_MAXZ = causewayCut(city);
    { const shore = annexShoreZ(city); BERM_MAXZ = shore == null ? CAUSEWAY_MAXZ : Math.min(CAUSEWAY_MAXZ, shore); }
    const mat = CBZ.mat, cmat = CBZ.cmat || CBZ.mat;
    // AUTHORED-FRAME SEEDING (WORLD_LAYOUT_V2). Everything in this file is
    // already authored in the stage-1 frame and mapped world<->authored at the
    // oracle boundary — except this stream, which was keyed on the WORLD
    // centre. That made the world-layout dial a re-roll button: sliding the
    // alpine island re-dealt Pinecrest's entire street plan, which is exactly
    // the recalibration the math gate's golden table still carries a comment
    // about ("snow move re-rolled Pinecrest"). Keying on the authored anchor
    // (CX-DX, CZ-DZ — i.e. the literal 350,-1450) finishes the rigid-translate
    // contract the rest of the file already keeps. At zero offset authored ==
    // world, so the flag-off build is byte-identical.
    const _SEEDX = CX - DX, _SEEDZ = CZ - DZ;
    const rng = mulberry((CBZ.WORLD_SEED != null ? CBZ.WORLD_SEED : 0x53170) ^ ((_SEEDX * 73856093) ^ (_SEEDZ * 19349663)));

    // shared materials (one instance each — draw-call friendly)
    const mSnow = cmat(COL.snow), mSnowShade = cmat(COL.snowShade);
    const mRock = cmat(COL.rock), mPine = cmat(COL.pine), mPineDk = cmat(COL.pineDk);
    const mTrunk = cmat(COL.trunk), mSteel = cmat(COL.steel);
    const mTimber = cmat(COL.timber), mTimberDk = cmat(COL.timberDk);

    // Mainland/town buildings already exist at this point in buildCity.  Find
    // only occupied lots that actually intersect raised alpine terrain and
    // grade a generous, feathered pad beneath them.  Empty lots remain natural
    // ground and future builders are kept out by the massif reservations below.
    SNOW_BUILDING_CLEARINGS.length = 0;
    GREAT_BUILDING_CLEARINGS.length = 0;
    const builtLots = (city.lots || []).concat(city.annex && city.annex.lots || []);
    for (let i = 0; i < builtLots.length; i++) {
      const lot = builtLots[i];
      if (!lot || !lot.building || !Number.isFinite(+lot.cx) || !Number.isFinite(+lot.cz)) continue;
      const b = lot.building;
      const w = Math.max(8, +lot.w || +b.w || +b.width || 12);
      const d = Math.max(8, +lot.d || +b.d || +b.depth || 12);
      const pad = { cx: +lot.cx, cz: +lot.cz, hx: w * 0.5 + 10, hz: d * 0.5 + 10, feather: 52 };
      // the clearing lists live in the AUTHORED frame (the oracle bodies map
      // world → authored at entry) — translate each world lot before storing.
      const padA = { cx: pad.cx - DX, cz: pad.cz - DZ, hx: pad.hx, hz: pad.hz, feather: pad.feather };
      if (pad.cx >= MINX && pad.cx <= MAXX && pad.cz >= MINZ && pad.cz <= MAXZ &&
          snowTerrainHeightAt(pad.cx, pad.cz) > 0.8) {
        SNOW_BUILDING_CLEARINGS.push(padA);
      }
      if (pad.cx >= GREAT_MINX && pad.cx <= GREAT_MAXX && pad.cz >= GREAT_MINZ && pad.cz <= GREAT_MAXZ &&
          greaterMercyReliefAt(pad.cx, pad.cz) > 0.8) {
        GREAT_BUILDING_CLEARINGS.push(padA);
      }
    }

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

    // ---- PINECREST resort town (T8) ---------------------------------------
    // A real alpine RESORT VILLAGE grown from the reusable generator using the
    // snow-tied recipe (citytemplates.js: lodge/outfitter/clinic/gear-pawn/spa).
    // Placed on FLAT base ground SE of the existing lodge + ski run (the snow
    // valley is dead-flat per terrain.js, so it sits level), clear of the lodge,
    // ski run, lake, cabin + lift. The pine/rock scatter SKIPS this rect
    // via inTown so trees don't grow in the village — gated on HAS_TOWN so the
    // biome is byte-identical if towngen is absent (zero regression).
    const HAS_TOWN = typeof CBZ.buildTown === "function" && !!(CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.pinecrest);
    function inTown(x, z) {
      // (the village runs on past its last street: houses, lanes, the chapel,
      // up to 37 m out, city/townplan.js. Its own grid is 8 m inside TOWN in x
      // and 18 m inside in z.)
      return HAS_TOWN && x > TOWN.minX - 32 && x < TOWN.maxX + 32 && z > TOWN.minZ - 22 && z < TOWN.maxZ + 22;
    }
    // OWNER: "a mountain still overlaps with the town." Per-lot pads flattened
    // each BUILDING, but the town's streets/space BETWEEN lots still rode the
    // raw massif slope — the mountain visibly ran through the village. One
    // whole-town feathered clearing fixes the overlap for the entire rect;
    // oracle + mesh share the field, so physics stays consistent. Sits HERE
    // (after the TOWN consts — a copy above the declarations threw a TDZ
    // ReferenceError and aborted the whole landmass build). The clearing
    // arrays were reset just above; pad order within them is irrelevant.
    // Flip SNOW_TOWN_CLEARING=false to restore the slope-through-town look.
    if (CBZ.CONFIG.SNOW_TOWN_CLEARING == null) CBZ.CONFIG.SNOW_TOWN_CLEARING = true;
    if (HAS_TOWN && CBZ.CONFIG.SNOW_TOWN_CLEARING !== false) {
      // authored frame (see the clearing-list contract above)
      // (cleared as far as the village's edge reaches, not only its streets)
      const townPad = { cx: TOWN_CX - DX, cz: TOWN_CZ - DZ, hx: TOWN_HX + 36, hz: TOWN_HZ + 26, feather: 90 };
      SNOW_BUILDING_CLEARINGS.push(townPad);
      GREAT_BUILDING_CLEARINGS.push(townPad);
    }
    const layout = CBZ.worldLayout;
    // Declare the resort's future landmarks before vegetation is scattered.
    // This prevents pines, rocks, and drifts from being generated through the
    // lodge, lake, lift, ski run, village, and causeway.
    if (layout) {
      if (HAS_TOWN) layout.reserve("snow:pinecrest", TOWN, { pad: 34 });
      layout.reserveCircle("snow:lake", 180 + DX, -1380 + DZ, 104, { pad: 2 });
      layout.reserve("snow:lodge", { minX: 344 + DX, maxX: 376 + DX, minZ: -1264 + DZ, maxZ: -1236 + DZ }, { pad: 8 });
      layout.reserve("snow:cabin", { minX: CABIN_A.x - 10 + DX, maxX: CABIN_A.x + 10 + DX, minZ: CABIN_A.z - 10 + DZ, maxZ: CABIN_A.z + 10 + DZ }, { pad: 8 });
      layout.reserve("snow:ski-run", { minX: 448 + DX, maxX: 492 + DX, minZ: -1735 + DZ, maxZ: -1285 + DZ }, { pad: 5 });
      layout.reserve("snow:lift", { minX: 226 + DX, maxX: 484 + DX, minZ: -1734 + DZ, maxZ: -1166 + DZ }, { pad: 5 });
      // north end = the snow shore (rides the dial); south end stays butted
      // on the speedway leg — the deck STRETCHES as the island moves away.
      layout.reserve("snow:causeway", { minX: CW_CX - CW_HW, maxX: CW_CX + CW_HW, minZ: MAXZ, maxZ: CAUSEWAY_MAXZ }, { pad: 3 });
      layout.reserve("snow:pinecrest-road", { minX: PINE_ROAD.x + DX - PINE_ROAD.half, maxX: PINE_ROAD.x + DX + PINE_ROAD.half, minZ: PINE_ROAD.mainZ + DZ - PINE_ROAD.half, maxZ: MAXZ }, { pad: 4 });
      layout.reserve("snow:pinecrest-road-2", { minX: PINE_ROAD.x + DX, maxX: 530 + DX, minZ: PINE_ROAD.mainZ + DZ - PINE_ROAD.half, maxZ: PINE_ROAD.mainZ + DZ + PINE_ROAD.half }, { pad: 4 });
      layout.reserve("snow:lodge-road", { minX: 354 + DX, maxX: PINE_ROAD.x + DX, minZ: -1244 + DZ, maxZ: -1224 + DZ }, { pad: 4 });
      layout.reserve("snow:cabin-track", { minX: CABIN_A.x + DX - 5, maxX: CABIN_A.x + DX + 5, minZ: CABIN_A.z + DZ + 2, maxZ: TOWN.minZ }, { pad: 3 });
      for (let i = 0; i < GREAT_MAJOR.length; i++) {
        const m = GREAT_MAJOR[i], scaled = Math.pow(m.s, 0.62);
        layout.reserveCircle("snow:massif-family:" + i, m.x + DX, m.z + DZ,
          120 + 115 * scaled, { pad: 24, kind: "massif", source: "snow-terrain" });
      }
    }
    function claimNature(x, z, r) { return !layout || layout.claimNature(x, z, r, { pad: 0.35 }); }
    function openNature(x, z, r) { return !layout || layout.canPlaceNature(x, z, r, { pad: 0.2 }); }
    let mountainHeightAt = CFGS.SNOW_TERRAIN_V2 !== false ? snowTerrainHeightAt : function () { return 0; };
    CBZ.snowTerrainHeightAt = mountainHeightAt;
    CBZ.snowTerrainNormalAt = snowTerrainNormalAt;
    CBZ.snowRunXAt = snowRunXAt;
    CBZ.greaterSnowTerrainHeightAt = greaterMercyHeightAt;
    CBZ.greaterSnowTerrainNormalAt = greaterMercyNormalAt;
    CBZ.greaterSnowMountainCount = GREAT_MAJOR.length;
    CBZ.greaterSnowLobeCount = GREAT_LOBES.length;

    // On mobile, register pure-math height oracles + biome blends eagerly at
    // boot so physics/continent/map are immediately exact, while heavy 3D
    // mountain meshes, ski lift, ski run, Pinecrest town, causeway and peds
    // stream smoothly via CBZ.sliceAt() as the player approaches north.
    const _snowStream = !!(CBZ.isMobileDevice && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt);
    let _mDrawnFn = null, _gDrawnFn = null;
    if (_snowStream) {
      if (CBZ.registerCityGroundHeight && CFGS.SNOW_TERRAIN_V2 !== false) {
        CBZ.registerCityGroundHeight(function (x, z) {
          const y = _mDrawnFn ? _mDrawnFn(x, z) : null;
          return y == null ? mountainHeightAt(x, z) : y;
        }, { name: "Mount Mercy terrain", biome: "snow" });
        CBZ.registerCityGroundHeight(function (x, z) {
          const y = _gDrawnFn ? _gDrawnFn(x, z) : null;
          return y == null ? greaterMercyHeightAt(x, z) : y;
        }, { name: "Greater Mercy Range terrain", biome: "snow" });
      }
      CBZ.cityDistantLandmarkFar = Math.max(CBZ.cityDistantLandmarkFar || 0, 5600);
      if (CBZ.makeBiomeEdgeRing && CFGS.SNOW_TERRAIN_V2 !== false) {
        CBZ.makeBiomeEdgeRing(root, {
          cx: CX, cz: CZ, hx: HX + 20, hz: HZ + 20, feather: 20, segments: 20,
          spread: { west: 220 * FSC, east: 230 * FSC, north: 430 * FSC, south: 220 * FSC },
          inner: 0x646d55, outer: 0x5a6849, featherNorm: 0.30,
          y: 0.006, seed: 0x53170, owner: "snow",
        });
      }
      if (CFGS.SNOW_TERRAIN_V2 !== false && CBZ.registerBiomeBlend) {
        if (CBZ.worldPlan && CBZ.worldPlan.lobes && CBZ.worldPlan.lobes.snow) {
          CBZ.registerBiomeBlend({
            owner: "snow", name: "Mercy Range snowline", sources: CBZ.worldPlan.lobes.snow,
            inner: 0xd9dfe0, outer: 0x77786c, roundness: 2.75, featherNorm: 0.26, seed: 0x51a3c7,
          });
        }
        CBZ.registerBiomeBlend({
          owner: "snow", name: "Greater Mercy alpine catchments",
          sources: GREAT_MAJOR.map(function (m) {
            const scaled = Math.pow(m.s, 0.62);
            return { x: m.x + DX, z: m.z + DZ, rx: 350 + 180 * scaled, rz: 310 + 165 * scaled };
          }),
          inner: 0x676e58, outer: 0x5c684b,
          roundness: 2.75, featherNorm: 0.30, seed: 0x6a4e91,
        });
      }
    }

    // ---- one continuous SNOW / ROCK heightfield --------------------------
    // (each a generator: a phone builds them a piece a frame. far: the coarse copy that stands from the start, see farField)
    const all = function (it) { while (!it.next().done) {} };
    // (the streamer weighs the whole world's lists before and after a step: a step is 4 ms of work, not one line of it)
    const paced = function* (it) { for (;;) { const t0 = performance.now(); do { if (it.next().done) return; } while (performance.now() - t0 < 4); yield; } };
    const farOK = _snowStream && CFGS.SNOW_TERRAIN_V2 !== false && !!CBZ.farStand && !!CBZ.mtnGridGeometry && typeof CBZ.alpineSkin === "function";
    const mercyStand = farOK ? CBZ.farStand.open("mount-mercy") : null, greatStand = farOK ? CBZ.farStand.open("greater-range") : null;
    const runStand = farOK ? CBZ.farStand.open("mercy-run") : null;       // (its own: the village brings the near one, not the mountain)
    /* THE GROOMED RUN, the mountain's own white stripe: a strip on its ground from the summit to the valley, no flat plane cut
       through the hill. It is seen from as far as the mountain is, so it wears the mountain's haze (under the street's it was
       pure haze from five hundred metres, a glaring band on a dark face) and lies on the far copy too: it came with the resort,
       in one picture (seen at (600,-3195), 2026-12-23). `ground`: the far copy's coarse field, which the strip must clear. */
    function skiStrip(far, ground) {
      const sz0 = -1680 + DZ, sz1 = -1295 + DZ, segZ = 48, halfW = 13, look = CBZ.snowLook;
      // THE ONE UNDER HIS FEET: a row every three metres, and two at the edge of each jump, which falls away in one step;
      // groomed (world/snow_look.js), and stood on by its own triangles
      const rows = []; if (!far && look) { for (let k = 0; k <= 128; k++) { const z = sz0 + (sz1 - sz0) * k / 128; if (!PISTE_JUMPS.some(function (j) { return Math.abs(z - j.z - DZ) < 0.8; })) rows.push(z); } for (const j of PISTE_JUMPS) rows.push(j.z + DZ - 0.004, j.z + DZ + 0.016); rows.sort(function (a, b) { return a - b; }); }
      const run = !far && look ? look.runGeometry({ name: "mercy", half: halfW, cols: look.columns(halfW, 6), land: function (x, z) { const y = _mDrawnFn ? _mDrawnFn(x, z) : null; return y == null ? mountainHeightAt(x, z) : Math.max(y, mountainHeightAt(x, z)); }, lift: 0.14, trust: true, side: [-1, 0],
        pts: rows.map(function (z) { return [snowRunXAt(z), z]; }) }) : null;
      const geo = run ? run.geo : new THREE.PlaneGeometry(halfW * 2, sz1 - sz0, 2, segZ);
      if (!run) geo.rotateX(-Math.PI / 2);
      const pa = geo.attributes.position;
      if (!run) for (let i = 0; i < pa.count; i++) {
        const wz = (sz0 + sz1) / 2 + pa.getZ(i), wx = snowRunXAt(wz) + pa.getX(i), y = mountainHeightAt(wx, wz) + 0.14;
        pa.setXYZ(i, wx, ground ? Math.max(y, ground(wx, wz) + 0.6) : y, wz);
      }
      if (!run) { pa.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
      // Coplanar snow flickered into disconnected white scraps at airfield distance: the strip is biased toward the camera in
      // depth, its walkable geometry stays on the real mountain
      const mat = run ? look.strip({ half: halfW, material: { polygonOffsetUnits: -2 } }) : new THREE.MeshLambertMaterial({ color: 0xdfe4e9, polygonOffset: true, polygonOffsetFactor: far ? -6 : -2, polygonOffsetUnits: far ? -12 : -2 });      // (the white of snow_look.js)
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.12);
      if (CBZ.terrainAerial) CBZ.terrainAerial(mat, { start: 1500, full: 6000, minY: 6, maxY: 40, amount: 0.62 });
      if (runStand) runStand.wear(mat, far ? "far" : "near");
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = !far; m.name = far ? "mount-mercy-run-far" : "mount-mercy-run"; m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.distantLandmark = true; if (run) m.userData.groundAt = run.at;
      if (runStand) { if (far) root.add(runStand.add(m)); else runStand.real(m); }
      return m;
    }
    /* WHERE THE SNOW IS DRAWN, for whoever stands on it (city/groundgrip.js): the painter's own cover, 0..1, at the vertices of
       the massif and of the range; nought on the green country round them. Null until a mountain stands. */
    const COVERS = [];
    function keepCover(xs, zs, cx, cz, mats, lies) {
      if (!xs || !mats) return;
      const v = new Uint8Array(xs.length * zs.length); for (let i = 0; i < v.length; i++) v[i] = lies(i) ? Math.round(clamp01(mats[i * 4]) * 255) : 0;
      COVERS.push({ x: Float64Array.from(xs, (q) => q + cx), z: Float64Array.from(zs, (q) => q + cz), v: v });
    }
    function cellOf(a, q) { let lo = 0, hi = a.length - 1; if (!(q >= a[0] && q <= a[hi])) return -1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= q) lo = m; else hi = m; } return lo; }
    CBZ.snowCoverAt = function (x, z) {
      if (!COVERS.length) return null; let most = 0;
      for (const G of COVERS) {
        const i = cellOf(G.x, x), j = cellOf(G.z, z); if (i < 0 || j < 0) continue;
        const n = G.x.length, a = j * n + i, s = (x - G.x[i]) / (G.x[i + 1] - G.x[i]), t = (z - G.z[j]) / (G.z[j + 1] - G.z[j]);
        most = Math.max(most, ((G.v[a] * (1 - s) + G.v[a + 1] * s) * (1 - t) + (G.v[a + n] * (1 - s) + G.v[a + n + 1] * s) * t) / 255);
      }
      return most;
    };
    function* buildMercyGround(far) {
      if (CFGS.SNOW_TERRAIN_V2 === false) {
        const legacy = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 + 40, HZ * 2 + 40),
          new THREE.MeshLambertMaterial({ color: COL.snow }));
        legacy.rotation.x = -Math.PI / 2;
        legacy.position.set(CX, 0.02, CZ);
        legacy.receiveShadow = true;
        legacy.userData.terrain = true;
        legacy.userData.worldSurface = true;
        legacy.name = "snow-valley-surface";
        root.add(legacy);
        return;
      }

      // ---- MESH RESOLUTION -------------------------------------------
      // 260x200 over 840x660 was ~3.2 u/vertex, which physically cannot
      // resolve a cliff band, a bedding riser or a talus lobe — the old colour
      // code painted "cliff"/"scour"/"brokenFace" onto geometry that was
      // smooth. MOUNT_MESH_DENSITY raises the count (1.45 → ~2.2 u/vertex) and
      // MOUNT_ADAPTIVE_GRID then REDISTRIBUTES those grid lines: a CDF over the
      // mountain's own height profile puts them on the summits and cliffs and
      // takes them off the dead-flat lake/resort valley, so the effective
      // resolution on the peaks is ~1.5 u/vertex at no extra triangle cost.
      const DENS = Math.max(0.5, Math.min(2.4, +CFGS.MOUNT_MESH_DENSITY || 1));
      const segX = Math.round(260 * DENS), segZ = Math.round(200 * DENS);
      // density profiles: the tallest ground along each axis, plus an explicit
      // floor under the ski-run corridor so the piste never loses resolution.
      let xs = null, zs = null;
      if (far) { xs = evenLines(72, HX); zs = evenLines(56, HZ); }
      else if (CBZ.mtnAdaptiveAxis && CBZ.mtnGridGeometry) {
        const PN = 40;
        function colMax(fixedX) {
          let m = 0;
          for (let k = 0; k <= PN; k++) {
            const z = A_MINZ + (A_MAXZ - A_MINZ) * (k / PN);
            const v = mercyMacro(fixedX, z);
            if (v > m) m = v;
          }
          return m;
        }
        function rowMax(fixedZ) {
          let m = 0;
          for (let k = 0; k <= PN; k++) {
            const x = A_MINX + (A_MAXX - A_MINX) * (k / PN);
            const v = mercyMacro(x, fixedZ);
            if (v > m) m = v;
          }
          return m;
        }
        const PEAK = 260;
        // the axes are ~100k macro samples: baked with the mesh (core/bakecache.js)
        const AXSIG = CBZ.bakeSig ? CBZ.bakeSig("mercy-axes|" + CBZ.bakeHash({ segX: segX, segZ: segZ, A: [A_MINX, A_MAXX, A_MINZ, A_MAXZ], cfg: CFGS })) : null;
        const AXB = AXSIG && CBZ.bakeGet ? CBZ.bakeGet("mercy-axes", AXSIG) : null;
        if (AXB && AXB.x && AXB.z) { xs = new Float64Array(AXB.x); zs = new Float64Array(AXB.z); }
        else {
          xs = yield* axisLines(segX, A_MINX, A_MAXX, function (x) {
            const run = (x > 444 && x < 500) ? 0.9 : 0;      // ski-run corridor
            return Math.max(run, Math.pow(Math.min(1, colMax(x) / PEAK), 0.75));
          }, { floor: 0.36 });
          zs = yield* axisLines(segZ, A_MINZ, A_MAXZ, function (z) {
            const run = (z > -1715 && z < -1265) ? 0.55 : 0;
            return Math.max(run, Math.pow(Math.min(1, rowMax(z) / PEAK), 0.75));
          }, { floor: 0.36 });
          if (AXSIG && CBZ.bakePut) CBZ.bakePut("mercy-axes", AXSIG, { x: Float64Array.from(xs), z: Float64Array.from(zs) });
        }
        // authored frame → mesh-local (the mesh sits at CX,CZ)
        for (let i = 0; i < xs.length; i++) xs[i] = xs[i] + DX - CX;
        for (let i = 0; i < zs.length; i++) zs[i] = zs[i] + DZ - CZ;
      }
      const geo = xs ? CBZ.mtnGridGeometry(xs, zs)
                     : (function () { const g = new THREE.PlaneGeometry(HX * 2, HZ * 2, segX, segZ); g.rotateX(-Math.PI / 2); return g; })();
      const pa = geo.attributes.position;
      const colors = new Float32Array(pa.count * 3);
      // THE SKIN IS LIT NOW (world/alpine_skin.js). The vertex loop below
      // writes an UNLIT base albedo plus a material description (aMat: snow
      // cover, bare rock, vegetation, hollow occlusion) and the fragment
      // shader resolves snow edges, rock relief and forest texture per pixel
      // under the real sun. No sun direction is baked here any more; the
      // `light`/`faceLight` below only feed the snow-cover ASPECT term
      // (a sunlit slope holds a higher snowline), which is a climate fact,
      // not a shading one.
      const SKIN = typeof CBZ.alpineSkin === "function";
      const mats = SKIN ? new Float32Array(pa.count * 4) : null;
      const c = new THREE.Color(), rc = new THREE.Color(), snowLit = new THREE.Color(0xf9fafb);
      const snowShadow = new THREE.Color(0xd4dfe4), iceBlue = new THREE.Color(0xaec7d4);
      const lakeIce = new THREE.Color(COL.ice), lakeIceDeep = new THREE.Color(COL.iceDeep);
      const granite = new THREE.Color(0x4d4b48), graniteDark = new THREE.Color(0x202527);
      // Alpine soil/tundra/turf — what shows on SHALLOW ground below the snow.
      // The old field had no soil at all: every non-snow pixel was granite, so
      // gentle benches read as bare rock slabs.
      // Saturated, not grey-green — see the note on the Greater Range's
      // alpineFoot: a desaturated base cannot survive a snow lerp.
      const alpSoil = new THREE.Color(0x4f5c3e), alpTurf = new THREE.Color(0x5d6f47);
      const alpBare = new THREE.Color(0x5b5449);
      const screeCol = new THREE.Color(0x736d61);
      const STRATA = HAS_KIT && CFGS.MOUNT_STRATA_V1 !== false;
      const _mixOut = { v: 0 };
      const n = new THREE.Vector3(), light = new THREE.Vector3(-0.35, 0.82, 0.45).normalize();
      const FF = far ? farField(xs, zs, CX, CZ, mountainHeightAt) : null;
      if (FF) yield* FF.read();
      const mH = FF ? FF.h : vertexMemo(mountainHeightAt);
      // BAKED ONCE PER VERSION (core/bakecache.js), like the Greater Range
      let MSIG = null, MBAKE = null;
      if (!far && CBZ.bakeSig && CBZ.bakeGet) {
        try {
          const ax = new Float64Array(pa.count * 2);
          for (let i = 0; i < pa.count; i++) { ax[i * 2] = pa.getX(i); ax[i * 2 + 1] = pa.getZ(i); }
          MSIG = CBZ.bakeSig("mount-mercy|" + CBZ.bakeHashArr(ax) + "|" + CBZ.bakeHash({ CX: CX, CZ: CZ, DX: DX, DZ: DZ, SKIN: SKIN, STRATA: STRATA, cfg: CFGS }));
          MBAKE = CBZ.bakeGet("mount-mercy", MSIG);
          if (MBAKE && !(MBAKE.y && MBAKE.y.length === pa.count && MBAKE.c && MBAKE.c.length === colors.length && (!mats || (MBAKE.m && MBAKE.m.length === mats.length)))) MBAKE = null;
        } catch (e) { MSIG = null; MBAKE = null; }
      }
      if (MBAKE) {
        for (let i = 0; i < pa.count; i++) pa.setY(i, MBAKE.y[i]);
        colors.set(MBAKE.c); if (mats) mats.set(MBAKE.m);
      }
      yield;
      for (let i = MBAKE ? pa.count : 0; i < pa.count; i++) {
        if ((i & 31) === 31) yield;
        const wx = CX + pa.getX(i), wz = CZ + pa.getZ(i);
        const y = mH(wx, wz);
        pa.setY(i, y);
        if (FF) FF.n(wx, wz, n); else snowTerrainNormalAt(wx, wz, n);
        const slope = 1 - n.y;
        const grain = noiseAt(wx * 0.027 + 9, wz * 0.027 - 4);
        const bedrock = noiseAt(wx * 0.0081 - 37, wz * 0.0081 + 22);
        const cold = smooth01((3.5 - y) / 3.5) * (0.18 + 0.16 * grain);
        const faceLight = Math.max(0, n.dot(light));
        if (STRATA) {
          // --- GROUND MATERIAL: soil on shallow ground, banded rock on steep.
          // mtnStrataTint returns the "how bare is the bedrock here" weight and
          // writes a WARPED, non-parallel, per-bed-hued rock colour — the same
          // bedding field mtnTerrace used to cut the actual benches, so the
          // colour bands land ON the geometric risers instead of floating
          // across them like the old sin(y*0.19) ripple did.
          const bare = mtnStrataTint(rc, wx - DX, wz - DZ, y, slope, faceLight, {
            rock: granite, rockDark: graniteDark,
            // bedding bands as colour only (mercyMacroA cuts no benches now)
            step: 16, dip: 24, dipCell: 560, dipCell2: 155,
            // aspect 0 under the lit skin: sun-facing bleach is the sun's job now
            slope0: 0.05, slope1: 0.30, salt: S_STRATA, aspect: SKIN ? 0 : 1, mixOut: _mixOut,
            // the lower flank is vegetated, and vegetation holds ground far too
            // steep for a pure-slope window: the green climbs the massif's foot
            // instead of surrendering to granite at the first 6° of tilt.
            vegHold: 1 - smooth01((y - 26) / 62), vegSlope: 0.18,
          });
          // soil/turf base, drier and greyer as it climbs toward the treeline —
          // and MINERAL above it (see the Greater Range's alpineBare note: the
          // old ramp stopped at "greyer soil" and left a green summit).
          c.copy(alpTurf).lerp(alpSoil, smooth01((y - 8) / 70));
          c.lerp(alpBare, smooth01((y - 96) / 105));
          // scree/talus band: below the cliffs the ground is loose broken rock
          const scree = smooth01((bedrock - 0.42) / 0.30) * smooth01((slope - 0.07) / 0.13) *
                        (1 - smooth01((y - 150) / 90));
          c.lerp(screeCol, scree * 0.55);
          const rockW = Math.min(0.94, bare * (0.55 + 0.45 * smooth01((bedrock - 0.34) / 0.34)));
          c.lerp(rc, rockW);
          // --- SNOW COVERAGE: altitude sets the line, slope sheds it, sun
          // aspect raises it on lit faces and drops it on shaded ones, two
          // noise octaves feather the edge. faceLight was already being
          // computed here and thrown away on brightness alone.
          // CONCAVITY: the couloirs hold snow far below the open-slope line and
          // the ribs between them stay bare — the streak-and-spine pattern the
          // reference photographs show, instead of a contour cap. mountainHeightAt
          // is the SAME memoised field the mesh is displaced by (mtnGridCache), so
          // the four extra samples are array reads and the white lands in the
          // gullies that are actually cut here.
          const conc = mtnConcavity ? mtnConcavity(mH, wx, wz, 14, 0.055) : 0;
          // Same correction as the Greater Range, one scale down: 24 m put the
          // snowline barely above the valley floor of a 260 m massif.
          // THE SHED TEST READS THE LANDFORM, NOT THE CRAGS. `slope` above
          // comes off the rendered normal, which carries this massif's 9-27u
          // chipped rock relief — steep almost everywhere on a mountain face,
          // so the shed term was stripping cover off benches whose LANDFORM is
          // a 25 degree shelf. Same 14 m stencil the concavity above already
          // walks, so it is four more reads on the same memo.
          const sHold = mtnSlopeAt ? mtnSlopeAt(mH, wx, wz, 14) : null;
          let cover = mtnSnowCover(wx - DX, wz - DZ, y, slope, faceLight, {
            // Retuned for the arete massif (2026-09-28): its faces are far
            // steeper than the old dome's, and the old line 58 / shed 0.13-0.50
            // left it 9% white. Lower line, deeper gully drop, a shed window
            // that lets a 45-55 degree landform hold some cover: measured on
            // the field (h > 40) mean cover 0.35 (old dome 0.24), couloirs
            // 0.73, convex ribs 0.06: white streaks down the gullies, dark rock
            // on the aretes.
            line: 34, band: 64, aspect: 40, wob: 22, shed0: 0.24, shed1: 0.70, salt: S_SNOW,
            concave: conc, gully: 70, spine: 0.5, patch: 0.8, patchCell: 95,
            slopeHold: sHold,
            // no LEDGE snow: mercyMacroA no longer cuts bedding benches, so a
            // ledge line would be a white contour ring with no tread under it.
          });
          // THE SKI HILL. Round the groomed run the whole slope is snow, from the summit to the valley, thinning out over sixty
          // metres and more in a wandering edge: a white strip down a green hill is a carpet, and off it one rode on grass.
          {
            const az = wz - DZ, off = Math.abs(wx - snowRunXAt(wz)), past = Math.max(0, -1700 - az, az + 1270), way = Math.hypot(off, past * 1.4) + (grain - 0.5) * 46;
            if (way < 175) cover = Math.max(cover, (1 - smooth01((way - 85) / 85)) * (1 - 0.75 * smooth01((slope - 0.34) / 0.22)));
          }
          if (SKIN) {
            // the skin paints the snow itself; the vertex just carries the
            // coverage and a base that meets the snow colour at cover = 1
            c.lerp(iceBlue, cold * 0.35);
            mats[i * 4] = cover;
            mats[i * 4 + 1] = rockW;
            mats[i * 4 + 2] = (1 - smooth01((y - 96) / 105)) * (1 - scree * 0.55);
            mats[i * 4 + 3] = clamp01(conc * 1.6);
          } else {
            rc.copy(snowShadow).lerp(snowLit, 0.70 + 0.27 * faceLight);
            rc.lerp(iceBlue, cold);
            c.lerp(rc, cover);
            // wind-scoured crowns keep a hint of blue-white even where rock wins
            c.lerp(iceBlue, cold * (1 - cover) * 0.5);
          }
        } else {
          // ---- LEGACY colour path (MOUNT_STRATA_V1 = false) ----------------
          const cliff = smooth01((slope - 0.04) / 0.16);
          const brokenFace = smooth01((bedrock - 0.50) / 0.20);
          const highSnowLoad = smooth01((y - 14) / 86);
          const scour = cliff * smooth01((grain - 0.64) / 0.25);
          const rockMix = Math.min(0.88,
            cliff * (0.16 + brokenFace * 0.78) * (1 - highSnowLoad * 0.14) + scour * 0.05);
          c.copy(snowShadow).lerp(snowLit, 0.70 + 0.27 * faceLight);
          c.lerp(iceBlue, cold);
          if (rockMix > 0) {
            rc.copy(granite).lerp(graniteDark,
              smooth01((slope - 0.27) / 0.39) * (0.68 + (1 - faceLight) * 0.32));
            rc.multiplyScalar(0.94 + 0.06 * Math.sin(y * 0.19 + grain * 4));
            c.lerp(rc, rockMix);
          }
        }
        // The frozen lake is the terrain skin itself. The old ice disc and
        // three nearly-coplanar crack rings stacked above this flat basin and
        // shimmered from aircraft altitude.
        const iceD = Math.hypot(wx - (180 + DX), wz - (-1380 + DZ));
        if (iceD < 92) {
          const ring = 0.5 + 0.5 * Math.sin(iceD * 0.19 + Math.atan2(wz - (-1380 + DZ), wx - (180 + DX)) * 5.0);
          c.copy(lakeIce).lerp(lakeIceDeep, 0.12 + ring * 0.10);
          // ice is neither snow nor rock nor forest: the skin leaves it alone
          if (mats) { mats[i * 4] = 0; mats[i * 4 + 1] = 0; mats[i * 4 + 2] = 0; mats[i * 4 + 3] = 0; }
        }
        // Unlit path only: a shallow value multiplier stands in for the sun.
        // Under the skin the sun is the sun.
        const shade = SKIN ? 1 : 0.76 + faceLight * 0.28;
        colors[i * 3] = c.r * shade;
        colors[i * 3 + 1] = c.g * shade;
        colors[i * 3 + 2] = c.b * shade;
      }
      if (!MBAKE && MSIG && CBZ.bakePut) {
        const Y = new Float32Array(pa.count);
        for (let i = 0; i < pa.count; i++) Y[i] = pa.getY(i);
        CBZ.bakePut("mount-mercy", MSIG, { y: Y, c: colors, m: mats || new Float32Array(0) });
      }
      pa.needsUpdate = true;
      yield;
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      if (mats) geo.setAttribute("aMat", new THREE.BufferAttribute(mats, 4));
      yield* smoothNormals(geo);
      /* THE MOUNTAIN STANDS ON THE COUNTRY, NOT ON A TILE. This mesh is the
         biome's whole rectangle, and its flat valley floor (meadow, the
         resort's pads, the road bed) was drawn by it in its own green, under
         its own shader, out to four ruled edges: from the air a bright green
         rectangle with a mountain on it. The country's ground (the continent
         plate, never carved under a sparse mesh, and held flat over this
         rect: continent.js) is the valley now; this mesh keeps the massif
         down to its foot, the piste and the frozen lake, so its edge is the
         mountain's own foot and the lake's shore. */
      const MKEEP = new Uint8Array(pa.count);                       // 1: this vertex is the mountain's (the far LOD reads it too)
      if (geo.index) {
        const src = geo.index.array, kept = [];
        const lx = 180 + DX - CX, lz = -1380 + DZ - CZ;            // the lake, mesh-local
        for (let v = 0; v < pa.count; v++) {
          const dx = pa.getX(v) - lx, dz = pa.getZ(v) - lz;
          MKEEP[v] = pa.getY(v) >= 0.05 || dx * dx + dz * dz < 100 * 100 ? 1 : 0;
        }
        for (let i = 0; i < src.length; i += 3) {
          const a = src[i], b = src[i + 1], d = src[i + 2];
          if (!MKEEP[a] && !MKEEP[b] && !MKEEP[d]) continue;
          kept.push(a, b, d);
          if (kept.length % 24576 === 0) yield;
        }
        yield;
        if (!far) keepCover(xs, zs, CX, CZ, mats, (v) => MKEEP[v]);
        geo.setIndex(pa.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(kept), 1) : new THREE.BufferAttribute(new Uint16Array(kept), 1));
      }
      yield; geo.computeBoundingSphere(); yield;
      // Lit, per-pixel skin (world/alpine_skin.js). The unlit Basic material
      // is the fallback for a build without the skin module.
      const groundMat = SKIN
        ? CBZ.alpineSkin({ step: 16, scale: 1, snow: 0xdde3ea, fineFar: 700, midFar: 3200 })
        : new THREE.MeshBasicMaterial({
            color: 0xffffff, vertexColors: true, flatShading: false, fog: true,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
          });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(groundMat, 0.12);
      // Mount Mercy is the MID-ground headland, so it recedes on a much longer
      // leash than the Greater Range behind it (start 2.4 km vs 1.4 km, less
      // amount). That difference IS the layering: two ranges paling at
      // different rates is what separates them in depth.
      if (CBZ.terrainAerial) {
        CBZ.terrainAerial(groundMat, { start: 1500, full: 6000, minY: 6, maxY: 40, amount: 0.62 });
      }
      // the unlit fallback must darken with the day like the Lambert plate it
      // stands on; the lit skin darkens because the sun does
      if (!SKIN && CBZ.terrainDayTint) CBZ.terrainDayTint(groundMat);
      if (mercyStand) mercyStand.wear(groundMat, far ? "far" : "near");
      const g = new THREE.Mesh(geo, groundMat);
      g.position.set(CX, 0, CZ);
      g.matrixAutoUpdate = false; g.updateMatrix();
      g.receiveShadow = true;
      g.castShadow = true;
      g.userData.terrain = true;
      g.userData.worldSurface = true;
      g.userData.realGround = true;
      g.userData.sparseTerrain = true;
      g.userData.distantLandmark = true;
      g.name = "mount-mercy-earth-terrain";
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      g.frustumCulled = true;
      if (far) { g.name += "-far"; g.userData.realGround = g.userData.worldSurface = g.userData.sparseTerrain = false; root.add(mercyStand.add(g)); yield; skiStrip(true, FF.h); return; }
      root.add(g);
      if (mercyStand) mercyStand.real(g);
      // far LOD: every 2nd grid line past 1.5 km (the grid is ~2 m on the
      // summits, 4 m at 1.5 km is well under a pixel); same vertex buffers
      yield;
      if (CBZ.mtnIndexLod) CBZ.mtnIndexLod(g, { stride: 2, near: 1500, keepY: 0.5, levelOf: MKEEP });
      if (CBZ.registerCityGroundHeight) {
        // the DRAWN triangles where the grid is, the field off it (see
        // CBZ.mtnGridSampler: the field runs under every concave triangle)
        const mDrawn = CBZ.mtnGridSampler ? CBZ.mtnGridSampler(geo, CX, CZ) : null;
        _mDrawnFn = mDrawn;      // (the ski run lies on this too)
        if (!_snowStream) CBZ.registerCityGroundHeight(mDrawn
          ? function (x, z) { const y = mDrawn(x, z); return y == null ? mountainHeightAt(x, z) : y; }
          : mountainHeightAt, { name: "Mount Mercy terrain", biome: "snow" });
      }
      CBZ.cityDistantLandmarkFar = Math.max(CBZ.cityDistantLandmarkFar || 0, 5600);
      // Feather only beyond the snow plateau; a larger full plane underneath
      // made the biome visibly overlap the sea/terrain as a square tile.
      if (!_snowStream && CBZ.makeBiomeEdgeRing) {
        CBZ.makeBiomeEdgeRing(root, {
          cx: CX, cz: CZ, hx: HX + 20, hz: HZ + 20, feather: 20, segments: 20,
          // Rides the footprint scale: with BIOME_ORGANIC_EDGES on this field
          // is what says "snow" outside the rect, and it is what the backdrop
          // ranges (world/terrain_overhaul.js snowSector) stand behind.
          spread: { west: 220 * FSC, east: 230 * FSC, north: 430 * FSC, south: 220 * FSC },
          // ALPINE TURF, NOT SNOW. The plate out here is lowland at y ~ 0,
          // where a noon world with green trees holds no snow; painted
          // 0xe1e8e8 (decoded, 77% reflectance) it read as a pale mint-white
          // apron round the massif. It now continues the massif's own
          // tundra edge (tundraEdge 0x5e6f52): snow lies where the relief
          // is high enough to hold it (the massif's own cover), not here.
          inner: 0x646d55, outer: 0x5a6849, featherNorm: 0.30,
          y: 0.006, seed: 0x53170, owner: "snow",
        });
      }
    }
    if (_snowStream) {
      const mj = CBZ.sliceAt({ minX: MINX - 800, maxX: MAXX + 800, minZ: MINZ - 800, maxZ: MAXZ + 800 }, function () { all(buildMercyGround()); }, { name: "snow mount-mercy", gen: function () { return paced(buildMercyGround()); } });
      if (mj) mj.noFree = true;
      if (mercyStand) CBZ.farStand.later(buildMercyGround(true));
    } else all(buildMercyGround());

    // ---- the GREATER RANGE: 10 scaled families / 50 rounded summits -------
    function* buildGreaterRangeGround(far) {
      if (CFGS.SNOW_TERRAIN_V2 === false) return;
      const gcx = (GREAT_MINX + GREAT_MAXX) * 0.5;
      const gcz = (GREAT_MINZ + GREAT_MAXZ) * 0.5;
      const gw = GREAT_MAXX - GREAT_MINX, gd = GREAT_MAXZ - GREAT_MINZ;
      // Same adaptive treatment as Mount Mercy: raise the count, then spend it
      // on the summits. This range's rectangle is mostly EMPTY (zero-height
      // cells are index-stripped below), so a uniform grid wasted most of its
      // vertices on triangles that get thrown away — the CDF puts them on the
      // ten families instead.
      // 0.9 left this range at ~12 m/vertex, and from its own foot the facets
      // showed through the skin; 1.35 is ~8 m and ~105k vertices for one mesh
      const DENSG = Math.max(0.5, Math.min(2.4, +CFGS.MOUNT_MESH_DENSITY || 1)) * 1.35;
      const segX = Math.round(300 * DENSG), segZ = Math.round(216 * DENSG);
      let gxs = null, gzs = null;
      if (far) { gxs = evenLines(104, gw / 2); gzs = evenLines(76, gd / 2); }
      else if (CBZ.mtnAdaptiveAxis && CBZ.mtnGridGeometry) {
        const PN = 44, GPEAK = 360;
        const GAXSIG = CBZ.bakeSig ? CBZ.bakeSig("greater-axes-v4|" + CBZ.bakeHash({ segX: segX, segZ: segZ, A: [GREAT_A_MINX, GREAT_A_MAXX, GREAT_A_MINZ, GREAT_A_MAXZ], cfg: CFGS })) : null;
        const GAXB = GAXSIG && CBZ.bakeGet ? CBZ.bakeGet("greater-axes", GAXSIG) : null;
        if (GAXB && GAXB.x && GAXB.z) { gxs = new Float64Array(GAXB.x); gzs = new Float64Array(GAXB.z); }
        else {
        gxs = yield* axisLines(segX, GREAT_A_MINX, GREAT_A_MAXX, function (x) {
          let m = 0;
          for (let k = 0; k <= PN; k++) {
            const z = GREAT_A_MINZ + (GREAT_A_MAXZ - GREAT_A_MINZ) * (k / PN);
            const v = greatMacro(x, z); if (v > m) m = v;
          }
          return Math.pow(Math.min(1, m / GPEAK), 0.7);
        }, { floor: 0.22 });
        gzs = yield* axisLines(segZ, GREAT_A_MINZ, GREAT_A_MAXZ, function (z) {
          let m = 0;
          for (let k = 0; k <= PN; k++) {
            const x = GREAT_A_MINX + (GREAT_A_MAXX - GREAT_A_MINX) * (k / PN);
            const v = greatMacro(x, z); if (v > m) m = v;
          }
          return Math.pow(Math.min(1, m / GPEAK), 0.7);
        }, { floor: 0.22 });
        if (GAXSIG && CBZ.bakePut) CBZ.bakePut("greater-axes", GAXSIG, { x: Float64Array.from(gxs), z: Float64Array.from(gzs) });
        }
        for (let i = 0; i < gxs.length; i++) gxs[i] = gxs[i] + DX - gcx;
        for (let i = 0; i < gzs.length; i++) gzs[i] = gzs[i] + DZ - gcz;
      }
      const geo = gxs ? CBZ.mtnGridGeometry(gxs, gzs)
                      : (function () { const g = new THREE.PlaneGeometry(gw, gd, segX, segZ); g.rotateX(-Math.PI / 2); return g; })();
      const pa = geo.attributes.position;
      const colors = new Float32Array(pa.count * 3);
      // same contract as Mount Mercy: unlit base albedo + aMat material
      // description, shaded per pixel by world/alpine_skin.js
      const SKIN = typeof CBZ.alpineSkin === "function";
      const mats = SKIN ? new Float32Array(pa.count * 4) : null;
      const c = new THREE.Color(), rc = new THREE.Color();
      // Distant families still need tonal range through fog, but their lit snow
      // is neutral and the blue component is limited to sky-facing shadows.
      // Neutral granite then reads as geology rather than a third blue layer.
      const snow = new THREE.Color(0xf8fafb), coldSnow = new THREE.Color(0xd2dde2);
      const shadeSnow = new THREE.Color(0xbac9d0);
      // MEASURED AGAINST THE REFERENCE (2026-08-03). The range came back as a
      // single khaki-white mush: 0x566452 is a grey-green that, lerped under
      // any snow at all, lands on the same mid-olive as the granite beside it,
      // so rock, plant and snow all collapsed into one value. A real range is
      // THREE separated materials — dark grey-brown rock, saturated green
      // flank, near-white snow — and the separation is the whole picture.
      const granite = new THREE.Color(0x4a4946), graniteDark = new THREE.Color(0x1e2326);
      const alpineFoot = new THREE.Color(0x3f5a34);
      // A single flat green over two kilometres of flank reads as paint. The
      // reference's lower slopes are mottled — darker where the forest closes
      // in the hollows, lighter where meadow and scrub take the open ground —
      // so the base is a two-stop mix driven by the bedrock noise the loop was
      // already computing and throwing away on the rock blend alone.
      const alpineMeadow = new THREE.Color(0x58743f);
      // ABOVE THE TREELINE NOTHING GROWS. The base colour had no altitude term
      // at all, so a 560 m summit was painted the same green as its foot and
      // only the slope-driven rock blend could argue otherwise — which is why
      // the highest ground came back GREEN under the snow patches. This is the
      // other half of vegHold: the green climbs high, and then it stops.
      const alpineBare = new THREE.Color(0x5a5349);
      const screeCol = new THREE.Color(0x6d6659);
      const STRATA_G = HAS_KIT && CFGS.MOUNT_STRATA_V1 !== false;
      const _mixG = { v: 0 };
      const n = new THREE.Vector3(), light = new THREE.Vector3(-0.36, 0.83, 0.43).normalize();
      // the paint reads the range's own relief (its snowline, treeline and
      // strata are the mountain's, not the plate's under it); the vertex
      // stands on the plate (rangeBaseAt): plate + relief
      const FF = far ? farField(gxs, gzs, gcx, gcz, greaterMercyReliefAt) : null;
      if (FF) yield* FF.read();
      const gH = FF ? FF.h : vertexMemo(greaterMercyReliefAt);
      const REL = new Float32Array(pa.count);
      // BAKED ONCE PER VERSION (core/bakecache.js): the range's heights and
      // paint are a pure function of its grid, its placement, the config and
      // the plate under it (itself a pure function of the version)
      let GSIG = null, GBAKE = null;
      if (!far && CBZ.bakeSig && CBZ.bakeGet) {
        try {
          const ax = new Float64Array(pa.count * 2);
          for (let i = 0; i < pa.count; i++) { ax[i * 2] = pa.getX(i); ax[i * 2 + 1] = pa.getZ(i); }
          GSIG = CBZ.bakeSig("greater-range-v4|" + CBZ.bakeHashArr(ax) + "|" + CBZ.bakeHash({ gcx: gcx, gcz: gcz, DX: DX, DZ: DZ, SKIN: SKIN, STRATA_G: STRATA_G, cfg: CFGS }));
          GBAKE = CBZ.bakeGet("greater-range", GSIG);
          if (GBAKE && !(GBAKE.y && GBAKE.y.length === pa.count && GBAKE.r && GBAKE.r.length === pa.count && GBAKE.c && GBAKE.c.length === colors.length && (!mats || (GBAKE.m && GBAKE.m.length === mats.length)))) GBAKE = null;
        } catch (e) { GSIG = null; GBAKE = null; }
      }
      if (GBAKE) {
        for (let i = 0; i < pa.count; i++) pa.setY(i, GBAKE.y[i]);
        REL.set(GBAKE.r); colors.set(GBAKE.c); if (mats) mats.set(GBAKE.m);
      }
      yield;
      for (let i = GBAKE ? pa.count : 0; i < pa.count; i++) {
        if ((i & 31) === 31) yield;
        const wx = gcx + pa.getX(i), wz = gcz + pa.getZ(i);
        const y = gH(wx, wz);
        REL[i] = y;
        pa.setY(i, rangeBaseAt(wx, wz) + y);
        if (FF) FF.n(wx, wz, n); else greaterMercyNormalAt(wx, wz, n);
        const slope = 1 - n.y;
        const grain = noiseAt(wx * 0.011 + 39, wz * 0.011 - 71);
        const bedrock = noiseAt(wx * 0.0048 - 23, wz * 0.0048 + 54);
        const faceLight = Math.max(0, n.dot(light));
        if (STRATA_G) {
          // rock first (banded, warped, aspect-shaded), snow laid over it by a
          // real coverage model — same grammar as Mount Mercy, one scale up.
          const bare = mtnStrataTint(rc, wx - DX, wz - DZ, y, slope, faceLight, {
            rock: granite, rockDark: graniteDark,
            // bedding colour bands (no geometric benches on sharp arête faces)
            step: 22, dip: 36, dipCell: 920, dipCell2: 240,
            slope0: 0.05, slope1: 0.28, salt: S_GSTRATA, aspect: SKIN ? 0 : 1, mixOut: _mixG,
            // vegetated foothills down low, transitioning to dark alpine rock
            // on steep flanks well below the summit (matching Mount Mercy)
            vegHold: 1 - smooth01((y - 32) / 85), vegSlope: 0.16,
          });
          c.copy(alpineFoot).lerp(alpineMeadow, smooth01((grain - 0.34) / 0.46));
          c.lerp(alpineBare, smooth01((y - 95) / 115));
          const scree = smooth01((bedrock - 0.42) / 0.30) * smooth01((slope - 0.07) / 0.14) *
                        (1 - smooth01((y - 210) / 130));
          c.lerp(screeCol, scree * 0.52);
          const rockW = Math.min(0.95, bare * (0.62 + 0.38 * smooth01((bedrock - 0.32) / 0.34)));
          c.lerp(rc, rockW);
          // Match Mount Mercy's dramatic dark-granite-arête + bright-snowfield
          // grammar: rich snowfields & bright white couloir veins on upper faces
          // and bowls, cut through by dark charcoal granite ribs right to the top.
          const gconc = mtnConcavity ? mtnConcavity(gH, wx, wz, 20, 0.055) : 0;
          const gHold = mtnSlopeAt ? mtnSlopeAt(gH, wx, wz, 20) : null;
          const cover = mtnSnowCover(wx - DX, wz - DZ, y, slope, faceLight, {
            line: 76, band: 115, aspect: 56, wob: 30, shed0: 0.26, shed1: 0.74, salt: S_GSNOW,
            concave: gconc, gully: 115, spine: 0.48, patch: 0.78, patchCell: 115,
            slopeHold: gHold,
          });
          if (SKIN) {
            const foot = smooth01((y - 4) / 30);
            mats[i * 4] = cover * foot;
            mats[i * 4 + 1] = rockW * foot;
            mats[i * 4 + 2] = Math.max(1 - foot, (1 - smooth01((y - 95) / 115)) * (1 - scree * 0.52));
            mats[i * 4 + 3] = clamp01(gconc * 1.6);
          } else {
            rc.copy(coldSnow).lerp(snow, 0.68 + faceLight * 0.29);
            rc.lerp(shadeSnow, (1 - faceLight) * 0.22);
            c.lerp(rc, cover);
          }
          // the geological root at the very feet stays, so no summit floats
          rc.copy(c); c.copy(alpineFoot).lerp(rc, smooth01((y - 4) / 30));
        } else {
          // ---- LEGACY colour path (MOUNT_STRATA_V1 = false) ----------------
          c.copy(coldSnow).lerp(snow, 0.68 + faceLight * 0.29);
          const cliff = smooth01((slope - 0.04) / 0.18);
          c.lerp(shadeSnow, cliff * (1 - faceLight) * 0.16);
          const highSnowLoad = smooth01((y - 18) / 150);
          const rockMix = Math.min(0.84,
            cliff * (0.13 + smooth01((bedrock - 0.50) / 0.20) * 0.79) *
            (1 - highSnowLoad * 0.12));
          if (rockMix > 0) {
            rc.copy(granite).lerp(graniteDark,
              smooth01((slope - 0.28) / 0.38) * (0.62 + (1 - faceLight) * 0.38));
            rc.multiplyScalar(0.94 + grain * 0.08);
            c.lerp(rc, rockMix);
          }
          rc.copy(c); c.copy(alpineFoot).lerp(rc, smooth01((y - 4) / 30));
        }
        // Unlit path only: a value swing stands in for the sun. The skin is
        // lit by the real one.
        const shade = SKIN ? 1 : 0.72 + faceLight * 0.32;
        colors[i * 3] = c.r * shade;
        colors[i * 3 + 1] = c.g * shade;
        colors[i * 3 + 2] = c.b * shade;
      }
      if (!GBAKE && GSIG && CBZ.bakePut) {
        const Y = new Float32Array(pa.count);
        for (let i = 0; i < pa.count; i++) Y[i] = pa.getY(i);
        CBZ.bakePut("greater-range", GSIG, { y: Y, r: REL, c: colors, m: mats || new Float32Array(0) });
      }
      yield;
      pa.needsUpdate = true;
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      if (mats) geo.setAttribute("aMat", new THREE.BufferAttribute(mats, 4));
      // Keep only the actual mountain skin: a cell with no relief over the
      // plate is not part of the range, and the plate under it (never carved:
      // sparseTerrain) is the ground there, at the very height the mesh's
      // edge stands on (rangeBaseAt), so the range has no skirt and no seam.
      if (geo.index) {
        const src = geo.index.array, kept = [];
        for (let i = 0; i < src.length; i += 3) {
          const a = src[i], b = src[i + 1], d = src[i + 2];
          if (Math.max(REL[a], REL[b], REL[d]) < 0.8) continue;
          kept.push(a, b, d);
          if (kept.length % 24576 === 0) yield;
        }
        yield;
        if (!far) keepCover(gxs, gzs, gcx, gcz, mats, (v) => REL[v] >= 0.8);
        geo.setIndex(kept);
      }
      yield* smoothNormals(geo);
      yield; geo.computeBoundingSphere(); yield;
      // Crisp alpine skin matching Mount Mercy's rock/snow language and staying
      // alive out to flight viewing distances (2-6 km) instead of blurring at 2.1x scale.
      const rangeMat = SKIN
        ? CBZ.alpineSkin({ step: 22, scale: 1.25, snow: 0xdde3ea, fineFar: 1600, midFar: 8500 })
        : new THREE.MeshBasicMaterial({
            color: 0xffffff, vertexColors: true, flatShading: false, fog: true,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
          });
      // Retain the distant landmark through normal city fog, but let it gain
      // atmospheric depth instead of remaining a full-white cardboard cutout.
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(rangeMat, 0.12);
      // AERIAL PERSPECTIVE: match Mount Mercy's natural atmospheric curve instead
      // of washing Greater Mercy 72-85% flat pale-gray at 2.5-4.2 km (where Mount
      // Mercy right beside it at the exact same distance only gets ~24% haze).
      if (CBZ.terrainAerial) {
        CBZ.terrainAerial(rangeMat, { start: 2200, full: 9000, minY: 6, maxY: 40, amount: 0.48 });
      }
      // unlit fallback only — darken with the day in step with the lit ground
      // (see terrainDayTint: the luminance seam at the massif's foot was the tell)
      if (!SKIN && CBZ.terrainDayTint) CBZ.terrainDayTint(rangeMat);
      if (greatStand) greatStand.wear(rangeMat, far ? "far" : "near");
      const mesh = new THREE.Mesh(geo, rangeMat);
      mesh.position.set(gcx, 0, gcz);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      mesh.frustumCulled = true;
      mesh.name = "greater-mercy-rounded-alpine-range";
      mesh.userData.terrain = true;
      mesh.userData.worldSurface = true;
      mesh.userData.realGround = true;
      mesh.userData.sparseTerrain = true;
      mesh.userData.distantLandmark = true;
      mesh.userData.mountainFamilies = GREAT_MAJOR.length;
      mesh.userData.gaussianLobes = GREAT_LOBES.length;
      if (far) { mesh.name += "-far"; mesh.userData.realGround = mesh.userData.worldSurface = mesh.userData.sparseTerrain = false; root.add(greatStand.add(mesh)); return; }
      root.add(mesh);
      if (greatStand) greatStand.real(mesh);
      // far LOD: keep full crisp arête geometry out to 4.8 km so aircraft views
      // at 2-4.5 km never collapse into 16 m stair-step triangles; downtown at
      // 5-6 km still switches to stride-2 where every dropped line is sub-pixel.
      yield;
      if (CBZ.mtnIndexLod) CBZ.mtnIndexLod(mesh, { stride: 2, near: 4800, keepY: 0.8, levelOf: REL });
      if (CBZ.registerCityGroundHeight) {
        const gDrawn = CBZ.mtnGridSampler ? CBZ.mtnGridSampler(geo, gcx, gcz) : null;
        if (_snowStream) _gDrawnFn = gDrawn;
        else CBZ.registerCityGroundHeight(gDrawn
          ? function (x, z) { const y = gDrawn(x, z); return y == null ? greaterMercyHeightAt(x, z) : y; }
          : greaterMercyHeightAt, {
          name: "Greater Mercy Range terrain", biome: "snow",
        });
      }
      if (!_snowStream && CBZ.registerBiomeBlend && CBZ.worldPlan && CBZ.worldPlan.lobes && CBZ.worldPlan.lobes.snow) {
        CBZ.registerBiomeBlend({
          owner: "snow", name: "Mercy Range snowline", sources: CBZ.worldPlan.lobes.snow,
          inner: 0xd9dfe0, outer: 0x77786c, roundness: 2.75, featherNorm: 0.26, seed: 0x51a3c7,
        });
      }
      if (!_snowStream && CBZ.registerBiomeBlend) {
        CBZ.registerBiomeBlend({
          owner: "snow", name: "Greater Mercy alpine catchments",
          sources: GREAT_MAJOR.map(function (m) {
            const scaled = Math.pow(m.s, 0.62);
            return { x: m.x + DX, z: m.z + DZ, rx: 350 + 180 * scaled, rz: 310 + 165 * scaled };
          }),
          // alpine turf round the feet, as Mount Mercy's apron above (the
          // snow is on the summits, the range's own cover)
          inner: 0x676e58, outer: 0x5c684b,
          roundness: 2.75, featherNorm: 0.30, seed: 0x6a4e91,
        });
      }
    }
    // THE RANGE IS RAISED AFTER THE PLATE: it stands on it (rangeBaseAt), so
    // its mesh and its forest are made by the late builder below, once the
    // continent has published its drawn height (streamed: queued then).
    _rangeLate = function () {
      const steps = function* () { yield* buildGreaterRangeGround(); yield* greaterBelt(); };
      if (_snowStream) {
        const gj = CBZ.sliceAt({ minX: GREAT_MINX - 800, maxX: GREAT_MAXX + 800, minZ: GREAT_MINZ - 800, maxZ: GREAT_MAXZ + 800 }, function () { all(steps()); }, { name: "snow greater-range", gen: function () { return paced(steps()); } });
        if (gj) gj.noFree = true;
        if (greatStand) CBZ.farStand.later(buildGreaterRangeGround(true));
      } else all(steps());
    };
    // the range's forest belt waits for both the range (its ground) and the
    // resort's pine kit (its trees), whichever comes second plants it
    let _beltKit = null, _beltWanted = false;
    function* greaterBelt() {
      if (!_beltKit) { _beltWanted = true; return; }
      const k = _beltKit; _beltKit = null; _beltWanted = false;
      yield* k();
    }

    const lift = { chairIM: null, baseX: LIFT_A.bx + DX, baseZ: LIFT_A.bz + DZ, topX: LIFT_A.tx + DX, topZ: LIFT_A.tz + DZ, towerTopY: 16, chairY: 10, n: 8, t: 0 };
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

    // ---- instanced SNOWY PINES (one draw call: trunk + canopy each) ------
    // TREES_V2 (config.js): the old pine was PHYSICALLY IMPOSSIBLE at the
    // margins — trunk geo centred and placed so its base sat at EXACTLY the
    // centre terrain sample (on alpine slopes up to ~46° the downhill edge
    // hovered in the air), and the canopy cone's base touched the trunk top
    // with ZERO overlap. V2: (a) the trunk is SEATED — its base drops below
    // the LOWEST sample under its footprint; (b) a 3-tier fir canopy (one
    // merged geo — still one IM) whose base sinks 0.5·sc INTO the trunk top;
    // (c) the snow cap rides the top tier and still crowns the tip; (d) a
    // per-tree hash01 vertical stretch (NO new rng draws) so the stand stops
    // reading as 130 clones. Every planted pine registers with
    // world/treeaudit.js. Draw calls unchanged: 3 InstancedMeshes.
    const pineIt = (function* pines() {
      const COUNT = 130;
      // SOLID TRUNKS. Every pine on this mountain was pure silhouette — you
      // rode a snowboard and drove a truck through the whole stand. Only the
      // TRUNK collides (the canopy is a 1.5-3 m cone of foliage you brush
      // past), sized from the geometry's OWN base radius times the instance's
      // OWN scale, and height-gated to the trunk's real top so nothing above
      // the treeline is walled off. Same flag as the forest: one revert covers
      // every biome that grew a trunk collider in this pass.
      const SOLID_TRUNKS = !(CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false);
      function pineSolid(x, z, sc, topY) {
        if (!SOLID_TRUNKS) return;
        const r = 0.32 * sc + 0.05;             // trunkG base radius 0.32
        // y0 = 0 / y1 = the trunk's real top: on a mountain the ground is tens
        // of metres up, so this reads as full-height from the snow but still
        // lets anything ABOVE the treeline (a helicopter) pass cleanly.
        pushCol(x - r, x + r, z - r, z + r, 0, topY, null);
      }
      const TREES2 = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeRegisterTree);
      if (TREES2 && CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("snow");
      // ROOTS (world/treeaudit.js §2). OWNER: "each tree needs to have more
      // roots. It needs to be more connected to the ground." The canopy here
      // was ALREADY the good tree (a three-whorl cone stack), so the pines
      // needed nothing from the crown half of the grammar — only the bole,
      // which met the snow at a bare circle. TRUNK_BASED flips the geo from
      // CENTRED-1.6 to BASE-AT-0/unit-height, and the two compose() sites
      // below carry the matching origin; the trunk TOP lands at the same
      // trunkTop either way, which is what the canopy, the snow cap and the
      // audit chain are keyed to.
      const ROOTED = !!(CFGS.TREES_ROOTS !== false && CBZ.treeTrunkGeo);
      const trunkG = ROOTED
        ? CBZ.treeTrunkGeo({ rTop: 0.22, rBase: 0.32, h: 1, seg: 5, roots: 4, spread: 2.35, flare: 1.5, site: "snow" })
        : new THREE.CylinderGeometry(0.22, 0.32, 1.6, 5);
      const canopyG = (function () {
        if (!TREES2) return new THREE.ConeGeometry(1.5, 4.2, 6);
        if (CFGS.SNOW_PINE_V2 !== false) return snowPineCanopy();
        // 3 stacked cones, base at y=0, total height 4.2 — each tier's base
        // sinks into the tier below (support-connected by construction).
        if (CFGS.TREES_ONE_GRAMMAR !== false && CBZ.treeCrownGeo) {
          // taper 0.745 reproduces the authored ladder (1.55/1.18/0.80 over
          // 2.0/1.7/1.45) to within a few centimetres — same tree, one fewer
          // hand-typed layer table in the codebase.
          return CBZ.treeCrownGeo({ tiers: 3, r: 1.55, h: 4.2, seg: 6, taper: 0.745, site: "snow" });
        }
        const merge = THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries;
        const layers = [
          { r: 1.55, h: 2.0, y: 0 },
          { r: 1.18, h: 1.7, y: 1.5 },
          { r: 0.80, h: 1.45, y: 2.75 },
        ];
        if (merge) {
          const parts = [];
          for (const L of layers) {
            const c = new THREE.ConeGeometry(L.r, L.h, 6);
            c.translate(0, L.y + L.h / 2, 0);
            parts.push(c);
          }
          const g = merge(parts, false);
          if (g) return g;
        }
        const f = new THREE.ConeGeometry(1.5, 4.2, 6); f.translate(0, 2.1, 0); return f;
      })();
      // snow cap: V2 authors it base-at-y=0 so it can hug the TOP TIER of the
      // stacked canopy (overlapping it — chain-connected) and crown the tip.
      const PINE2 = TREES2 && CFGS.SNOW_PINE_V2 !== false;
      const capG = PINE2 ? snowPineSnow() : TREES2 ? new THREE.ConeGeometry(0.88, 1.6, 6)
        : new THREE.ConeGeometry(0.75, 1.9, 6);      // legacy: snow capping the upper canopy (conformal)
      if (TREES2 && !PINE2) capG.translate(0, 0.8, 0);
      const trunkIM = new THREE.InstancedMesh(trunkG, mTrunk, COUNT);
      const canopyIM = new THREE.InstancedMesh(canopyG, PINE2 ? pineMaterial(COL.pine) : mPine, COUNT);
      const capIM = new THREE.InstancedMesh(capG, mSnow, COUNT);
      trunkIM.castShadow = canopyIM.castShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
      const region = { kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ };
      const pts = CBZ.cityScatterInRegion(region, COUNT, rng, 60);
      let n = 0;
      const terrainN = new THREE.Vector3();
      const tbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(trunkG) : null;
      const cbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(canopyG) : null;
      const kbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(capG) : null;
      const pineFeet = CBZ.treeFoot ? [] : null;
      for (let i = 0; i < COUNT; i++) {
        if (i & 1) yield;
        const p = pts[i];
        // keep pines off the lake + the causeway mouth
        if (Math.hypot(p.x - (180 + DX), p.z - (-1380 + DZ)) < 100) continue;
        if (Math.abs(p.x - (470 + DX)) < 26 && p.z > MAXZ - 120) continue;
        if (inTown(p.x, p.z)) continue;          // T8 — no pines in the resort village
        if (CFGS.SNOW_TERRAIN_V2 !== false && snowTerrainNormalAt(p.x, p.z, terrainN).y < 0.69) continue;
        if (!claimNature(p.x, p.z, 2.2)) continue;
        const sc = 0.8 + rng() * 1.3;
        const gy = mountainHeightAt(p.x, p.z);
        const ry = rng() * Math.PI * 2;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        if (TREES2) {
          // per-tree vertical stretch (hash01 — zero extra rng draws)
          const vst = 0.85 + (CBZ.hash01 ? CBZ.hash01(p.x, p.z, 9101) : 0.5) * 0.4;
          const trunkTop = gy + 1.6 * sc;
          const gu = CBZ.treeGroundUnder(mountainHeightAt, p.x, p.z, Math.max(0.32 * sc, 0.6));
          const seatRef = Math.min(gy, gu.min);
          const seatY = seatRef - 0.3;                 // SEATED below the downhill surface
          const span = trunkTop - seatY;
          if (pineFeet) pineFeet.push(p.x, gy, p.z, 1.6 * sc, 0);
          // trunk: scale y so it spans [seatY, trunkTop]. ROOTED geo is
          // base-at-0/unit-height (origin at the seat); the legacy geo is
          // centred and 1.6 tall (origin at the midpoint).
          if (ROOTED) { s.set(sc, span, sc); v.set(p.x, seatY, p.z); }
          else { s.set(sc, span / 1.6, sc); v.set(p.x, (seatY + trunkTop) / 2, p.z); }
          m4.compose(v, q, s); trunkIM.setMatrixAt(n, m4);
          const parts = [];
          if (tbb) CBZ.treeAabbPush(parts, m4, tbb.min.x, tbb.min.y, tbb.min.z, tbb.max.x, tbb.max.y, tbb.max.z);
          // canopy (base-at-0 geo): base sinks 0.5·sc INTO the trunk top
          const canopyBase = trunkTop - 0.5 * sc;
          s.set(sc, sc * vst, sc); v.set(p.x, canopyBase, p.z);
          m4.compose(v, q, s); canopyIM.setMatrixAt(n, m4);
          if (cbb) CBZ.treeAabbPush(parts, m4, cbb.min.x, cbb.min.y, cbb.min.z, cbb.max.x, cbb.max.y, cbb.max.z);
          // snow cap rides the top tier (local base 2.75): overlaps it and
          // pokes ~0.1 past the tip — a crown of snow, chain-connected.
          v.set(p.x, canopyBase + 2.7 * sc * vst, p.z);
          m4.compose(v, q, s); capIM.setMatrixAt(n, m4);
          if (kbb) CBZ.treeAabbPush(parts, m4, kbb.min.x, kbb.min.y, kbb.min.z, kbb.max.x, kbb.max.y, kbb.max.z);
          if (tbb && cbb && kbb) CBZ.treeRegisterTree("snow", seatRef, parts);
          pineSolid(p.x, p.z, sc, trunkTop);
          n++;
          continue;
        }
        // trunk (ROOTED geo is base-at-0/unit-height, legacy is centred-1.6 —
        // both span [gy, gy + 1.6*sc]; `s` is restored for the canopy after)
        if (ROOTED) { s.set(sc, 1.6 * sc, sc); v.set(p.x, gy, p.z); }
        else { s.set(sc, sc, sc); v.set(p.x, gy + 0.8 * sc, p.z); }
        m4.compose(v, q, s); trunkIM.setMatrixAt(n, m4);
        // canopy
        s.set(sc, sc, sc);
        v.set(p.x, gy + (1.6 + 2.1) * sc, p.z); m4.compose(v, q, s); canopyIM.setMatrixAt(n, m4);
        // snow cap — hugs the top ~44% of the canopy, flush with its slope (same q so facets align)
        v.set(p.x, gy + 4.9 * sc, p.z); m4.compose(v, q, s); capIM.setMatrixAt(n, m4);
        pineSolid(p.x, p.z, sc, gy + 1.6 * sc);
        n++;
      }
      trunkIM.count = canopyIM.count = capIM.count = n;
      trunkIM.instanceMatrix.needsUpdate = canopyIM.instanceMatrix.needsUpdate = capIM.instanceMatrix.needsUpdate = true;
      // Let core/farcull.js + core/instcull.js bound instances from the real
      // prototype vertex sphere (overriding g.boundingSphere with a region-wide
      // world sphere caused instcull.js to double-transform bounds to 6 km!).
      trunkIM.frustumCulled = canopyIM.frustumCulled = capIM.frustumCulled = false;
      // scenery: never parked by the streamer, dealt into culled cells (core/sight.js)
      trunkIM.userData.sceneryScale = canopyIM.userData.sceneryScale = capIM.userData.sceneryScale = true;
      root.add(trunkIM); root.add(canopyIM); root.add(capIM);
      if (pineFeet && pineFeet.length) CBZ.treeFoot.add(root, pineFeet, { name: "resort-pines", heightAt: mountainHeightAt, fogScale: 0.12 });
      // ONE TREE AT EVERY DISTANCE (world/treelod.js): the pine itself to
      // the impostor range, then this pine baked into an octahedral impostor
      if (CBZ.treeLod) CBZ.treeLod.adopt({ parts: [{ im: trunkIM, slot: -1 }, { im: canopyIM, slot: -1 }, { im: capIM, slot: -1 }],
        name: "resort-pines", key: "snow-resort-pines", root: root, size: 256 });

      /* ---- THE FOREST BELT: the flanks are wooded up to the treeline ------
         130 pines in a 55 ha valley is a car park, not a forest. The owner's
         reference photographs (coastal Alaska) show the lower slopes DENSE
         with conifers, the green climbing the flank and thinning out into
         open ground just under the rock. The skin (world/alpine_skin.js)
         paints that canopy texture at a distance; this stands the actual
         trees there. Same trunk/crown/cap geometry as the resort pines, three
         InstancedMeshes per belt, sited on a jittered lattice through
         CBZ.hash01 — no rng draws, so every scatter after this is byte-
         identical to what it was. Density follows the same treeline ramp
         the colour loop uses for vegHold (Mercy 26+62, the range 40+120), and
         cliffs (normal.y < 0.6), the lake, the village, the piste, the lift
         line and the causeway stay clear. No colliders: a belt of thousands
         is scenery you drive through the edge of, not a wall. */
      yield* (function* forestBelt() {
        if (typeof CBZ.hash01 !== "function") return;
        const tN = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const FLK = CBZ.CONFIG && CBZ.CONFIG.FOREST_LOOK !== false ? CBZ.forestLook : null;
        function* belt(o) {
          const tG = trunkG.clone(), cG = canopyG.clone(), kG = capG.clone();
          const tIM = new THREE.InstancedMesh(tG, mTrunk, o.count);
          const cIM = new THREE.InstancedMesh(cG, mPine, o.count);
          const kIM = new THREE.InstancedMesh(kG, mSnow, o.count);
          cIM.castShadow = !!o.shadows;
          tIM.castShadow = false; kIM.castShadow = false;
          const nx = Math.ceil((o.maxX - o.minX) / o.cell), nz = Math.ceil((o.maxZ - o.minZ) / o.cell);
          // PASS 1 counts the cells that can hold a tree, so PASS 2 can thin
          // them to the budget UNIFORMLY. Taking the first `count` cells in
          // lattice order wooded the north rows and left the south faces bare.
          // PASS 1 is a pure function of the belt, the terrain and the
          // config: baked once per version (core/bakecache.js)
          let sites = [];
          const BKEY = "snow-belt-" + o.salt;
          let BSIG = null;
          // (keyed on what PASS 1 reads: the belt, and the forest look's
          // groves. It was keyed on the whole of CBZ.CONFIG, which modules
          // fill in at their own pace, so the key never repeated: a miss on
          // every boot, ~1 s of a phone's load)
          try { BSIG = CBZ.bakeSig ? CBZ.bakeSig(BKEY + "|" + CBZ.bakeHash({ b: [o.minX, o.maxX, o.minZ, o.maxZ, o.cell, o.floorY, o.treeline, o.fade, o.density, o.salt, o.count], look: FLK ? 1 : 0, tdm: FLK && FLK.density ? FLK.density("mountain") : null, td: CBZ.CONFIG.TREE_DENSITY || null })) : null; } catch (e) { BSIG = null; }
          const BB = BSIG && CBZ.bakeGet ? CBZ.bakeGet(BKEY, BSIG) : null;
          if (BB && BB.s) sites = Array.from(BB.s);
          else for (let j = 0; j < nz; j++) {
            for (let i = 0; i < nx; i++) {
              if (i & 1) yield;
              const x = o.minX + (i + CBZ.hash01(i, j, o.salt)) * o.cell;
              const z = o.minZ + (j + CBZ.hash01(i, j, o.salt + 1)) * o.cell;
              const gy = o.heightAt(x, z);
              // floor and treeline on the mountain's own height (levelAt: the
              // range's relief over the plate it stands on)
              const lv = o.levelAt ? o.levelAt(x, z) : gy;
              if (!(lv > o.floorY)) continue;
              const hold = 1 - smooth01((lv - o.treeline) / o.fade);
              if (hold <= 0.02 || CBZ.hash01(i, j, o.salt + 2) > hold * o.density) continue;
              o.normalAt(x, z, tN);
              if (tN.y < 0.60) continue;                       // cliff: bare rock
              if (o.reject && o.reject(x, z)) continue;
              // GROVES, NOT A PELT (owner 2026-09-29, "too many trees"): a
              // belt is stands of spruce with open avalanche paths and
              // meadows between them, not one tree every 7.5 m to the
              // treeline. Knob: TREE_DENSITY.mountain (world/forestlook.js).
              if (FLK && FLK.grove && !FLK.grove("mountain", x, z, 0.5, { cell: 80, salt: o.salt + 9 })) continue;
              sites.push(i, j, x, z, gy);
            }
          }
          if (!BB && BSIG && CBZ.bakePut) CBZ.bakePut(BKEY, BSIG, { s: Float64Array.from(sites) });
          // the budget thins with the groves, or a belt that used to be
          // capped would simply refill its quota from the kept groves
          const budget = FLK && FLK.density ? Math.min(o.count, Math.round(o.count * 0.5 * FLK.density("mountain"))) : o.count;
          const keep = Math.min(1, budget / Math.max(1, sites.length / 5));
          let k = 0;
          const feet = CBZ.treeFoot ? [] : null;
          for (let si = 0; si < sites.length && k < budget; si += 5) {
            if (si % 20 === 15) yield;
            const i = sites[si], j = sites[si + 1], x = sites[si + 2], z = sites[si + 3], gy = sites[si + 4];
            {
              if (keep < 1 && CBZ.hash01(i, j, o.salt + 6) > keep) continue;
              if (!openNature(x, z, 1.4)) continue;
              // a treeline STUNTS before it stops: the last trees up a real
              // slope are half-height krummholz, not full spruce cut off at a
              // contour. Full size below treeline-fade, ~half at the line.
              const stunt = 1 - 0.5 * smooth01(((o.levelAt ? o.levelAt(x, z) : gy) - (o.treeline - o.fade)) / (o.fade * 1.6));
              const sc = (o.scale0 + CBZ.hash01(i, j, o.salt + 3) * o.scale1) * stunt;
              q.setFromAxisAngle(up, CBZ.hash01(i, j, o.salt + 4) * Math.PI * 2);
              const trunkTop = gy + 1.6 * sc;
              // SEATED below the LOWEST ground under the root spread, not the
              // centre sample: on the 45-53 deg flanks a belt may stand on, the
              // downhill side of a trunk seated 0.35·sc under its centre hung
              // up to 0.65·sc in the air (the resort pines already obey this)
              const gu = CBZ.treeGroundUnder ? CBZ.treeGroundUnder(o.heightAt, x, z, Math.max(0.32 * sc, 0.6)) : null;
              const seatY = Math.min(gy, gu ? gu.min : gy) - 0.3 - 0.05 * sc;
              if (feet) feet.push(x, gy, z, 1.6 * sc, 0);
              const span = trunkTop - seatY;
              if (ROOTED) { s.set(sc, span, sc); v.set(x, seatY, z); }
              else { s.set(sc, span / 1.6, sc); v.set(x, (seatY + trunkTop) / 2, z); }
              m4.compose(v, q, s); tIM.setMatrixAt(k, m4);
              if (TREES2) {
                const vst = 0.85 + CBZ.hash01(i, j, o.salt + 5) * 0.4;
                const canopyBase = trunkTop - 0.5 * sc;
                s.set(sc, sc * vst, sc); v.set(x, canopyBase, z);
                m4.compose(v, q, s); cIM.setMatrixAt(k, m4);
                v.set(x, canopyBase + 2.7 * sc * vst, z);
                m4.compose(v, q, s); kIM.setMatrixAt(k, m4);
              } else {
                s.set(sc, sc, sc);
                v.set(x, gy + (1.6 + 2.1) * sc, z); m4.compose(v, q, s); cIM.setMatrixAt(k, m4);
                v.set(x, gy + 4.9 * sc, z); m4.compose(v, q, s); kIM.setMatrixAt(k, m4);
              }
              k++;
            }
          }
          tIM.count = cIM.count = kIM.count = k;
          tIM.instanceMatrix.needsUpdate = cIM.instanceMatrix.needsUpdate = kIM.instanceMatrix.needsUpdate = true;
          // Keep true prototype vertex bounding spheres so core/farcull.js +
          // core/instcull.js produce tight cells and cull Mount Mercy out of
          // downtown's 140 m sun shadow box (3.8 km away!).
          tIM.frustumCulled = cIM.frustumCulled = kIM.frustumCulled = false;
          tIM.name = o.name + "-trunks"; cIM.name = o.name + "-crowns"; kIM.name = o.name + "-caps";
          tIM.userData.forestBelt = cIM.userData.forestBelt = kIM.userData.forestBelt = o.name;
          root.add(tIM); root.add(cIM); root.add(kIM);
          if (CBZ.treeLod && k) CBZ.treeLod.adopt({ parts: [{ im: tIM, slot: -1 }, { im: cIM, slot: -1 }, { im: kIM, slot: -1 }],
            name: o.name, key: "snow-belt-pines", root: root, size: 256 });
          // tree wells: the snow under a spruce is shaded and shallow
          if (feet && feet.length) CBZ.treeFoot.add(root, feet, { name: o.name, heightAt: o.heightAt, fogScale: 0.12 });
          return k;
        }
        const lakeX = 180 + DX, lakeZ = -1380 + DZ;
        const mercyReject = function (x, z) {
          if (Math.hypot(x - lakeX, z - lakeZ) < 104) return true;
          if (Math.abs(x - (470 + DX)) < 26 && z > MAXZ - 120) return true;
          if (inTown(x, z)) return true;
          if (z > -1735 + DZ && z < -1285 + DZ && Math.abs(x - snowRunXAt(z)) < 30) return true;   // piste
          return false;
        };
        CBZ.snowForestBelt = CBZ.snowForestBelt || {};
        CBZ.snowForestBelt.mercy = yield* belt({
            name: "mount-mercy-forest", heightAt: mountainHeightAt, normalAt: snowTerrainNormalAt,
            minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ, cell: 7.5, count: 3200,
            floorY: 4, treeline: 62, fade: 36, density: 0.92, scale0: 0.8, scale1: 1.2,
            salt: 0x5f01, shadows: true, reject: mercyReject,
          });
        // the range's belt stands on the range (plate + relief: heightAt) and
        // its floor and treeline are the mountain's own (levelAt: the relief)
        _beltKit = function* () {
          CBZ.snowForestBelt.greater = yield* belt({
            name: "greater-mercy-forest", heightAt: greaterMercyHeightAt, levelAt: greaterMercyReliefAt, normalAt: greaterMercyNormalAt,
            minX: GREAT_MINX, maxX: GREAT_MAXX, minZ: GREAT_MINZ, maxZ: GREAT_MAXZ, cell: 15, count: 5000,
            floorY: 6, treeline: 118, fade: 62, density: 0.95, scale0: 1.1, scale1: 1.3,
            salt: 0x5f11, shadows: false, reject: function (x, z) { return inTown(x, z); },
          });
        };
        if (_beltWanted) yield* greaterBelt();
      })();
    })();

    function buildSnowResort() {
    // ---- THE RANGE: tall snow-capped PEAKS ringing the valley edges ------
    // Each peak = a rock cone + a snow-cap cone on top; base gets a collider
    // square so the player walks AROUND them. They sit on the rim, leaving a
    // traversable valley/plateau in the middle.
    (function peaks() {
      if (CFGS.SNOW_TERRAIN_V2 !== false) return;
      // ----------------------------------------------------------------
      //  REAL low-poly snow-mountain RANGE (replaces the flat cones).
      //  Each ridge = a displaced grid strip (cols along the ridge x rows
      //  deep) emitted as NON-INDEXED triangles so flat-shaded facets read
      //  crisp. Heights come from a seeded RIDGED-fbm noise → connected
      //  craggy ridgelines. Per-vertex COLOR by altitude+slope: rock base,
      //  ragged snowline, dark cliff faces, lit/shaded snow facets. A
      //  valleyGuard term forces the valley-facing edge to y=0 so the flat
      //  walkable floor is never lifted. All ridges merge to 2 meshes.
      //
      //  CONSOLIDATED (was its own hand-rolled copy of this math with a
      //  silently-drifted 0.42 snowline vs world/terrain.js's 0.48): both now
      //  call the ONE shared window.noise.buildRidgedRange helper in
      //  src/vendor/noise.js, so the noise + altitude/slope shading are
      //  byte-identical between the two ranges. Only the LAYOUT (rect edges,
      //  valley-side footGuard threshold, peak amplitudes) stays local — that
      //  is genuinely this biome's own geometry, not duplicated math.
      // ----------------------------------------------------------------
      const BGU = THREE.BufferGeometryUtils;
      const buildRidge = window.noise && window.noise.buildRidgedRange;
      if (!buildRidge) return;     // headless / noise.js missing: skip the range, biome still stands
      const NZ = window.noise;
      const SOLID = CFGS.SNOW_SOLID_RANGE !== false &&
        !!(NZ.rangeRidgedFbm && NZ.rangeVnoise && NZ.rangeShadeVert);

      // ----------------------------------------------------------------
      //  CLOSED MASSIF PAD (the SOLID path): same noise/shading family as
      //  buildRidgedRange, but three broad 2-D peak lobes and their saddles
      //  are multiplied by a sin border falloff (zero on all four edges), so
      //  this reads as a mountain group rather than one long triangular wall.
      //  The pad still closes on flat ground from every angle — no hanging
      //  back edge, no hollow shell. Faces are emitted with a
      //  consistent up-winding so the default FrontSide material works
      //  (half the fragment cost of the old DoubleSide sheets).
      //  Same call/return shape as buildRidgedRange: {geo, spine}.
      // ----------------------------------------------------------------
      function buildPad(T, p0, p1, depthDir, cfg) {
        const cols = cfg.cols, rows = cfg.rows + 2;   // +2 depth rows: the closed back wants resolution
        const peakAmp = cfg.peakAmp, depthLen = cfg.depthLen;
        const seedOff = cfg.seedOff, ns = cfg.noiseScale;
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        function sampleHeight(u, v, bx, bz) {
          if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
          // Smoothstep the closed border. The old sub-linear power climbed
          // almost vertically at the footprint edge, which made the whole
          // massif read as one giant triangular mound from the airfield.
          const edge = Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
          const border = edge * edge * (3 - 2 * edge);
          function lobe(cu, cv, su, sv, amp) {
            const du = (u - cu) / su, dv = (v - cv) / sv;
            return amp * Math.exp(-0.5 * (du * du + dv * dv));
          }
          // Five asymmetric peaks create a recognisable range silhouette. Max
          // (rather than sum) preserves real saddles between the summits; one
          // low broad lobe underneath joins them into walkable foothills.
          const base = lobe(0.51, 0.53, 0.50, 0.46, 0.11);
          const peaks = Math.max(
            lobe(0.15, 0.56, 0.13, 0.23, 0.65),
            lobe(0.35, 0.44, 0.15, 0.22, 0.82),
            lobe(0.56, 0.57, 0.15, 0.23, 1.00),
            lobe(0.76, 0.45, 0.14, 0.21, 0.78),
            lobe(0.89, 0.62, 0.10, 0.17, 0.52)
          );
          const crag = 0.74 + 0.26 * NZ.rangeRidgedFbm(
            (bx + seedOff) * ns, (bz - seedOff) * ns);
          const shoulder = 0.04 + base + peaks;
          return peakAmp * border * shoulder * crag;
        }
        const gx = [], gz = [], gy = [];
        for (let r = 0; r <= rows; r++) {
          gx[r] = []; gz[r] = []; gy[r] = [];
          for (let c = 0; c <= cols; c++) {
            const u = c / cols, v = r / rows;
            const bx = p0.x + dx * u + depthDir.x * (v * depthLen);
            const bz = p0.z + dz * u + depthDir.z * (v * depthLen);
            gx[r][c] = bx; gz[r][c] = bz;
            gy[r][c] = sampleHeight(u, v, bx, bz);
          }
        }
        const spine = [];
        for (let c = 0; c <= cols; c++) {
          let mh = 0, mr = 1;
          for (let r = 1; r <= rows; r++) if (gy[r][c] > mh) { mh = gy[r][c]; mr = r; }
          spine.push({ x: gx[mr][c], z: gz[mr][c], h: mh });
        }
        const tris = cols * rows * 2;
        const posA = new Float32Array(tris * 9), colA = new Float32Array(tris * 9);
        let pi = 0, ci = 0;
        const up = new T.Vector3(), e1 = new T.Vector3(), e2 = new T.Vector3();
        // A fixed high southern light is baked into the vertex colours. This
        // keeps the one-draw Basic material stable at every time of day while
        // still giving each low-poly face a readable light/dark direction.
        const lightDir = new T.Vector3(0.38, 0.82, 0.42).normalize();
        const A = new T.Vector3(), B = new T.Vector3(), Cc = new T.Vector3(), Dd = new T.Vector3();
        const _cu = new T.Color();
        const palette = cfg.palette;
        function emitTri(a, b, c2) {
          e1.subVectors(b, a); e2.subVectors(c2, a);
          up.crossVectors(e1, e2);
          if (up.y < 0) { const t = b; b = c2; c2 = t; up.multiplyScalar(-1); } // consistent up-winding
          up.normalize();
          const upDot = up.y;
          const faceLight = Math.max(0.72, Math.min(1.03, 0.79 + 0.27 * up.dot(lightDir)));
          const verts = [a, b, c2];
          for (let k = 0; k < 3; k++) {
            const vv = verts[k];
            posA[pi++] = vv.x; posA[pi++] = vv.y; posA[pi++] = vv.z;
            const wob = NZ.rangeVnoise(vv.x * 0.02 + seedOff, vv.z * 0.02 - seedOff);
            // This local range is lower than the distant world giants. Feed a
            // taller shading reference so snow stays on the actual crowns;
            // using raw peakAmp painted almost every gentle slope pale blue,
            // visually merging the entire mountain into the snowfield.
            // Colour snowline only: the collision/rideable heightfield is
            // unchanged. A lower visual reference keeps roughly the upper
            // two-thirds snow-loaded instead of painting the whole foreground
            // range as a dark prop beside the white continuous terrain.
            NZ.rangeShadeVert(palette, vv.y, peakAmp * 0.72, upDot, wob, 0, _cu);
            _cu.multiplyScalar(faceLight);
            colA[ci++] = _cu.r; colA[ci++] = _cu.g; colA[ci++] = _cu.b;
          }
        }
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          A.set(gx[r][c], gy[r][c], gz[r][c]);
          B.set(gx[r][c + 1], gy[r][c + 1], gz[r][c + 1]);
          Cc.set(gx[r + 1][c], gy[r + 1][c], gz[r + 1][c]);
          Dd.set(gx[r + 1][c + 1], gy[r + 1][c + 1], gz[r + 1][c + 1]);
          emitTri(A, Cc, B); emitTri(B, Cc, Dd);
        }
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.BufferAttribute(posA, 3));
        g.setAttribute("color", new T.BufferAttribute(colA, 3));
        g.computeVertexNormals();
        const len2 = dx * dx + dz * dz || 1;
        const dir2 = depthDir.x * depthDir.x + depthDir.z * depthDir.z || 1;
        /* THE DRAWN PAD, NOT THE FIELD. The pad is drawn as flat triangles
           between its (cols x rows) grid points, (A,C,B)/(B,C,D) per cell with
           A=(c,r) B=(c+1,r) C=(c,r+1): the diagonal B-C is tu + tv = 1. The
           analytic field between grid points lies under every concave
           triangle (a body in a gully stood in the slope), so physics reads
           the grid heights the triangles were built from. */
        function heightAt(x, z) {
          const rx = x - p0.x, rz = z - p0.z;
          const u = (rx * dx + rz * dz) / len2;
          if (u < 0 || u > 1) return 0;
          const bx = p0.x + dx * u, bz = p0.z + dz * u;
          const v = ((x - bx) * depthDir.x + (z - bz) * depthDir.z) / (depthLen * dir2);
          if (v < 0 || v > 1) return 0;
          const fu = u * cols, fv = v * rows;
          const c0 = Math.min(cols - 1, Math.floor(fu)), r0 = Math.min(rows - 1, Math.floor(fv));
          const tu = fu - c0, tv = fv - r0;
          const yB = gy[r0][c0 + 1], yC = gy[r0 + 1][c0];
          if (tu + tv <= 1) { const yA = gy[r0][c0]; return yA + (yB - yA) * tu + (yC - yA) * tv; }
          return gy[r0 + 1][c0 + 1] * (tu + tv - 1) + yC * (1 - tu) + yB * (1 - tv);
        }
        return { geo: g, spine, heightAt };
      }
      const build = SOLID ? buildPad : buildRidge;

      // -- palette: rock / ragged snow / cliff -----------------------------
      // Snow dominates the reachable massif; light granite remains visible in
      // erosion cuts to preserve its authored form without reading as a dark
      // polygon prop beside the continuous white terrain.
      const rangePalette = {
        rock: new THREE.Color(0x5d5952), rockDark: new THREE.Color(0x262b2e),
        snow: new THREE.Color(0xf9fafb), snowShade: new THREE.Color(0xd4dfe4),
      };

      // -- REAL MASSIF LAYOUT ------------------------------------------------
      // One broad mountain occupies the northern half of Mount Mercy itself.
      // Its full footprint lies inside the registered landmass and its southern
      // edge returns to y=0 before the lake/resort valley. No edge walls, no
      // distant sheets, no fake horizon geometry.
      const RESV = !!(CBZ.CONFIG && CBZ.CONFIG.MAP_RESERVE_V1);
      const fgEdges = [
        // Leave the low cabin on a usable shoulder while the ski
        // run occupies the broad centre of the massif.
        { p0: { x: MINX + 180, z: MINZ + 25 }, p1: { x: MAXX - 180, z: MINZ + 25 }, dir: { x: 0, z: 1 }, name: "Mount Mercy", depthLen: 315 },
      ];
      const fgGeoms = [], spines = [], groundFns = [];
      for (let ei = 0; ei < fgEdges.length; ei++) {
        const e = fgEdges[ei];
        const cfg = {
          cols: 72, rows: 24, depthLen: e.depthLen,
          peakAmp: 156 + rng() * 18,             // grounded multi-summit range, not a giant wall
          seedOff: 1000 + ei * 137 + rng() * 50,
          noiseScale: 0.012,
          footGuard: 0.28,                       // valleyGuard: y->0 by row ~28% (flat floor)
          palette: rangePalette,
        };
        const built = build(THREE, e.p0, e.p1, e.dir, cfg);
        fgGeoms.push(built.geo);
        spines.push({ edge: e, spine: built.spine, peakAmp: cfg.peakAmp });
        if (built.heightAt) groundFns.push(built.heightAt);
      }

      mountainHeightAt = function (x, z) {
        let h = 0;
        for (let i = 0; i < groundFns.length; i++) h = Math.max(h, groundFns[i](x, z));
        return h;
      };
      if (CBZ.registerCityGroundHeight) {
        CBZ.registerCityGroundHeight(mountainHeightAt, { name: "Mount Mercy", biome: "snow" });
      }
      const massifBounds = {
        minX: fgEdges[0].p0.x, maxX: fgEdges[0].p1.x,
        minZ: fgEdges[0].p0.z, maxZ: fgEdges[0].p0.z + fgEdges[0].depthLen,
      };
      if (layout && layout.reserve) layout.reserve("snow:real-massif", massifBounds, { pad: 2 });

      // MAP_RESERVE_V1: record the massif's TRUE footprint so the post-build
      // audit sees the mountain range, not just the flat feather skirt. Reserve
      // each ridge as its OWN rect (base segment extruded by its depth) rather
      // than one union box — a single AABB would falsely claim the empty SE
      // corner where the S ridge's x-span crosses the E ridge's z-span. All
      // share owner "snow", so they only ever flag against a DIFFERENT landmass.
      if (RESV && CBZ.worldLayout && CBZ.worldLayout.mapReserve) {
        const edgeRect = (e) => {
          const ax = e.p0.x, az = e.p0.z, bx = e.p1.x, bz = e.p1.z;
          const ex = e.dir.x * e.depthLen, ez = e.dir.z * e.depthLen;
          return {
            minX: Math.min(ax, bx, ax + ex, bx + ex), maxX: Math.max(ax, bx, ax + ex, bx + ex),
            minZ: Math.min(az, bz, az + ez, bz + ez), maxZ: Math.max(az, bz, az + ez, bz + ez),
          };
        };
        const all = fgEdges;
        for (let mi = 0; mi < all.length; mi++) {
          CBZ.worldLayout.mapReserve("massif:snow:" + mi, edgeRect(all[mi]), { owner: "snow", kind: "massif" });
        }
      }

      // -- MERGE: the one real ground mass -> one draw call -----------------
      // Vertex colour is the authored geology palette; Lambert supplies matte
      // directional form. MeshBasic made the snow self-lit and plasticky/glossy
      // beside the rest of the terrain because it ignored every scene light.
      // Vertex colours bake both geology bands and per-face slope shading.
      // Use them directly: the city's stacked Lambert lights flattened the
      // whole broad slope into one dark fog-coloured sheet at dusk. The baked
      // palette is held below white so the final sRGB pass cannot clip it.
      // This remains opaque/depth-writing. The reachable local massif opts out
      // of city-block fog: even a scaled fog pass was turning its full surface
      // into the horizon colour and recreating the see-through-sheet read.
      const rangeMat = SOLID
        ? (CBZ.terrainFogScale || function (m) { return m; })(new THREE.MeshLambertMaterial({
            // Vertex colours carry the complete granite/snow palette and the
            // directional face light. A white base avoids muddying it brown.
            color: 0xffffff, vertexColors: true, flatShading: true, fog: false,
            // The pad is generated as independently wound non-indexed facets.
            // Render both faces so no camera quadrant can lose half the mass;
            // it is still fully opaque and depth-writing below.
            side: THREE.DoubleSide,
            transparent: false, opacity: 1, depthTest: true, depthWrite: true,
          }))
        : new THREE.MeshLambertMaterial({
            color: 0xffffff, vertexColors: true, flatShading: true,
            side: THREE.DoubleSide, fog: true,
          });
      function mergeAddRange(geoms, cast) {
        if (!geoms.length) return null;
        let mesh;
        if (BGU && BGU.mergeBufferGeometries) {
          mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geoms), rangeMat);
        } else {
          // manual Float32 concat fallback (position + color)
          let np = 0, nc = 0;
          for (const g of geoms) { np += g.attributes.position.array.length; nc += g.attributes.color.array.length; }
          const P = new Float32Array(np), Cc = new Float32Array(nc);
          let po = 0, co = 0;
          for (const g of geoms) {
            P.set(g.attributes.position.array, po); po += g.attributes.position.array.length;
            Cc.set(g.attributes.color.array, co); co += g.attributes.color.array.length;
          }
          const merged = new THREE.BufferGeometry();
          merged.setAttribute("position", new THREE.BufferAttribute(P, 3));
          merged.setAttribute("color", new THREE.BufferAttribute(Cc, 3));
          merged.computeVertexNormals();
          mesh = new THREE.Mesh(merged, rangeMat);
        }
        mesh.castShadow = !!cast; mesh.receiveShadow = true;
        mesh.name = "mount-mercy-ground";
        // This one mesh spans the whole reachable massif. Treat it like every
        // other world surface so far-culling cannot hide the mountain while
        // leaving its ski-run/lift dressing floating in the distance.
        mesh.userData.terrain = true;
        mesh.userData.worldSurface = true;
        mesh.userData.realGround = true;
        mesh.userData.distantLandmark = true;
        // verts are baked in WORLD space, so a computed bounding sphere is
        // correct for auditing/raycasting. This is one draw and a permanent
        // city landmark, so skip object-sphere frustum toggles; the projection
        // plane remains the sole distance authority and cannot flicker around
        // oblique camera edges.
        if (mesh.geometry && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        root.add(mesh);
        // Projection-only request: fog and city far-culling keep their normal
        // budgets. This merely lets the explicitly registered one-draw landmark
        // survive the airport/city distance instead of hard-clipping at 1400m.
        CBZ.cityDistantLandmarkFar = Math.max(CBZ.cityDistantLandmarkFar || 0, 2200);
        return mesh;
      }
      mergeAddRange(fgGeoms, true);
    })();

    // Frozen-lake colour/crack bands are baked into the single snow terrain.

    // (the pines and the forest belts: planted already, or now: the resort's draws come after theirs)
    all(pineIt);

    // ---- instanced ROCKY OUTCROPS + SNOWDRIFTS ---------------------------
    (function rocksAndDrifts() {
      const RC = 40;
      // the ONE rock factory (world/rockscliffs.js): cleaved, bedded, weathered
      // boulders, radius 1.1 like the dodecahedron they replace
      const rockG = CBZ.makeRock ? CBZ.makeRock(1.1, 0x5a0c41, 1) : new THREE.DodecahedronGeometry(1.1, 0);
      const rockIM = new THREE.InstancedMesh(rockG, rockG.attributes.color && CBZ.rockMaterial ? CBZ.rockMaterial(COL.rock) : mRock, RC);
      rockIM.castShadow = true; rockIM.receiveShadow = true;
      const driftG = new THREE.SphereGeometry(1, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      const driftIM = new THREE.InstancedMesh(driftG, mSnowShade, RC);
      driftIM.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
      const region = { kind: "rect", minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ };
      const pr = CBZ.cityScatterInRegion(region, RC, rng, 70);
      const pd = CBZ.cityScatterInRegion(region, RC, rng, 50);
      let rn = 0, dn = 0;
      for (let i = 0; i < RC; i++) {
        const a = pr[i], sc = 0.7 + rng() * 1.8;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
        // T8 — skip rocks/drifts that fall in the resort village (keep the rng
        // draws above so determinism + the drift below are unchanged).
        if (!inTown(a.x, a.z) && claimNature(a.x, a.z, Math.max(0.9, sc * 0.9))) {
          const ry = 0.7 + rng() * 0.5;
          s.set(sc, sc * ry, sc); v.set(a.x, mountainHeightAt(a.x, a.z) + sc * 0.35, a.z);
          m4.compose(v, q, s); rockIM.setMatrixAt(rn++, m4);
          // SOLID: a dodecahedron up to 5.5 m across standing on open snow.
          // (A DRIFT below is not solid: it is wind-packed snow you walk up
          // and over, its drawn faces your ground — see the end.)
          if (!(CBZ.CONFIG && CBZ.CONFIG.BIOME_SOLID_TRUNKS === false)) {
            const rr = 1.1 * sc * 0.92;          // rockG radius 1.1, inset for the facets
            const gy2 = mountainHeightAt(a.x, a.z);
            pushCol(a.x - rr, a.x + rr, a.z - rr, a.z + rr, 0, gy2 + sc * 0.35 + 1.1 * sc * ry, null);
          }
        } else { rng(); }                        // consume the height-jitter draw
        const b = pd[i], dc = 1.4 + rng() * 3.2;
        s.set(dc, dc * (0.32 + rng() * 0.2), dc * (0.7 + rng() * 0.6));
        if (!inTown(b.x, b.z) && openNature(b.x, b.z, dc * 0.8)) {
          v.set(b.x, mountainHeightAt(b.x, b.z) + 0.02, b.z); m4.compose(v, q, s); driftIM.setMatrixAt(dn++, m4);
        }
      }
      rockIM.count = rn; driftIM.count = dn;
      rockIM.instanceMatrix.needsUpdate = driftIM.instanceMatrix.needsUpdate = true;
      rockIM.userData.sceneryScale = driftIM.userData.sceneryScale = true;
      root.add(rockIM); root.add(driftIM);
      // you walked THROUGH every drift (up to 2.4 m of snow, waist to head
      // deep): its own faces are the ground over it now
      if (CBZ.meshCollider && CBZ.meshCollider.surface) CBZ.meshCollider.surface(driftIM, { tag: "snow-drift" });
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
          heightAt: snowTerrainHeightAt,
        });
      }
      if (city.roads) {
        const lBase = { district: "highway", w: 9, lanesPerDir: 1, laneW: 3.6, rural: true, owner: "snow" };
        city.roads.push(Object.assign({ x: (CW_CX + lx) / 2, z: -1230 + DZ, vertical: false, len: Math.abs(CW_CX - lx) }, lBase));
        city.roads.push(Object.assign({ x: lx, z: -1235 + DZ, vertical: true, len: 10 }, lBase));
      }
      // (its name used to hang in the air 4 m over the roof on a board)
    })();

    // ---- mountain CABIN ---------------------------------------------------
    // One low hunter's cabin at the foot of the east shoulder (CABIN_A). The former
    // frozen outpost and its 12m radio mast were an isolated vertical building
    // carved directly into the hero mountain; remove both the structure and
    // its artificial flat shelf so this face is uninterrupted geology again.
    (function mountainCabin() {
      // ---- a small log cabin tucked near the trees — enterable, one room ----
      const cx = CABIN_A.x + DX, cz = CABIN_A.z + DZ, cw = 9, cd = 7;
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
          pa.setXYZ(i, wx, snowTerrainHeightAt(wx, wz) + 0.08, wz);
        }
        pa.needsUpdate = true; trkGeo.computeVertexNormals(); trkGeo.computeBoundingSphere();
        const trkMat = new THREE.MeshLambertMaterial({
          color: 0x73634c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        const trkMesh = new THREE.Mesh(trkGeo, trkMat);
        trkMesh.name = "snow-cabin-track";
        if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(function (x, z) { return snowTerrainHeightAt(x, z) + 0.08; }, { name: "cabin track", minX: cx - 2.75, maxX: cx + 2.75, minZ: tz0, maxZ: tz1 });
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
      const cableY0 = mountainHeightAt(lift.baseX, lift.baseZ) + LIFT_A.baseY;
      const cableY1 = mountainHeightAt(lift.topX, lift.topZ) + LIFT_A.topY;
      lift.cableY0 = cableY0; lift.cableY1 = cableY1;
      // Towers start on the same sampled mountain surface used by player
      // physics and reach the cable above it.
      const towers = 5;
      for (let i = 0; i <= towers; i++) {
        const t = i / towers;
        const x = lift.baseX + dx * t, z = lift.baseZ + dz * t;
        const groundY = mountainHeightAt(x, z);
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

    // ---- SKI RUN with slalom gates (red/blue poles down the slope) -------
    (function skiRun() {
      const sz0 = -1680 + DZ, sz1 = -1295 + DZ;     // summit to resort valley
      const run = skiStrip(false);
      run.userData.mountMercySkiRun = true;
      const at = run.userData.groundAt;
      if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(at ? function (x, z) { return Math.max(0, at(x, z)); } : function (x, z) { return Math.abs(x - snowRunXAt(z)) < 13 ? mountainHeightAt(x, z) + 0.14 : 0; }, { name: "Mount Mercy run", minX: 470 + DX - 26, maxX: 470 + DX + 26, minZ: sz0 - 1, maxZ: sz1 + 1 });
      root.add(run);
      // slalom gate poles (instanced — alternating sides)
      const gates = 9;
      const poleG = new THREE.CylinderGeometry(0.14, 0.14, 2.4, 5);
      const poleIM = new THREE.InstancedMesh(poleG, new THREE.MeshLambertMaterial({ color: COL.flag }), gates);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < gates; i++) {
        const t = (i + 0.5) / gates;
        const z = sz0 + (sz1 - sz0) * t;
        const x = snowRunXAt(z) + (i % 2 === 0 ? -7 : 7);
        v.set(x, mountainHeightAt(x, z) + 1.2, z); m4.compose(v, q, s); poleIM.setMatrixAt(i, m4);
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
            heightAt: snowTerrainHeightAt,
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
      if (CBZ.farStand) CBZ.farStand.when({ minX: MINX, maxX: MAXX, minZ: MINZ, maxZ: MAXZ }, pineIt);
      if (rj) rj.noFree = true;
    } else buildSnowResort();

    // ============================================================
    //  CAUSEWAY: winding snowy road deck south toward the speedway,
    //  with instanced guardrail posts. North end = the snow shore (MAXZ,
    //  rides the dial); south end = CAUSEWAY_MAXZ, which is the speedway
    //  hand-off OR the Commerce Annex's north shore, whichever comes first —
    //  see causewayCut at the top of this file. The deck stretches to cover
    //  however far the island moves and stops where a city begins.
    // ============================================================
    function buildCauseway() {
      // CW_CX / CW_OUTER_HW are module constants precisely so the clearance
      // test above and the geometry here can never disagree about where this
      // road is. The 463..477 rect is the FALLBACK deck's own narrower body.
      const rMinX = 463 + DX, rMaxX = 477 + DX, rMinZ = MAXZ, rMaxZ = CAUSEWAY_MAXZ;
      const cxMid = CW_CX;
      const splitZ = valleyHighwayZ();
      if (CBZ.buildHighway) {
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
        return;
      }
      // ---- fallback: bespoke narrow deck (only if buildHighway absent) ----
      // dark plowed road deck (a touch above the snow plane)
      const deck = new THREE.Mesh(new THREE.PlaneGeometry(rMaxX - rMinX, rMaxZ - rMinZ),
        new THREE.MeshLambertMaterial({ color: 0x3b3f45 }));
      deck.rotation.x = -Math.PI / 2;
      deck.position.set(cxMid, 0.06, (rMinZ + rMaxZ) / 2);
      deck.receiveShadow = true;
      root.add(deck);
      // snow berms either side (visual edge + read)
      for (const ex of [rMinX - 1.2, rMaxX + 1.2]) {
        const berm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, rMaxZ - rMinZ), mSnowShade);
        berm.position.set(ex, 0.3, (rMinZ + rMaxZ) / 2);
        berm.receiveShadow = true; root.add(berm);
      }
      // GUARDRAIL posts (instanced, both sides) — short, non-blocking visuals
      const POSTS = 2 * 24;
      const postG = new THREE.CylinderGeometry(0.1, 0.1, 1.0, 5);
      const postIM = new THREE.InstancedMesh(postG, mSteel, POSTS);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      let k = 0;
      for (let i = 0; i < 24; i++) {
        const t = i / 23;
        const z = rMinZ + (rMaxZ - rMinZ) * t;
        for (const ex of [rMinX - 0.5, rMaxX + 0.5]) {
          v.set(ex, 0.5, z); m4.compose(v, q, s); postIM.setMatrixAt(k++, m4);
        }
      }
      postIM.count = k; postIM.instanceMatrix.needsUpdate = true;
      root.add(postIM);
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
        { x: CABIN_A.x - 10 + DX, z: CABIN_A.z + 15 + DZ, job: "skier" },       // down by the cabin
        { x: 190 + DX, z: -1430 + DZ, job: "hiker" },                        // by the lake — the one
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
      // NO FISHING STATION HERE, deliberately. The obvious place for one is the
      // lake at (180, -1380) — but it is a FROZEN lake, drawn as the terrain
      // skin itself (see the flatCircleFactor above and the ice colour bands),
      // not as water. Registering a spot on it would put an angler on solid ice
      // pulling live mackerel out of ground, which is the class of lie this
      // wave exists to remove. Ice fishing needs a hole in the ice; when
      // somebody draws one, this is where the station goes.
    })();

    // ============================================================
    //  SNOWFALL: ONE THREE.Points cloud (a few hundred recycled flakes),
    //  VISIBLE only while the player stands in the snow biome — so it is
    //  free everywhere else (no per-frame work when hidden).
    // ============================================================
    (function snowfall() {
      if (CFGS.SNOWFALL_POINTS !== true) return;
      const N = 420, SPAN = 120, TOP = 70;
      const pos = new Float32Array(N * 3);
      const vel = new Float32Array(N);       // fall speed per flake
      const sway = new Float32Array(N);      // sway phase
      // seed deterministically (local rng — no Math.random)
      const fr = mulberry(0xF1A4E5);
      for (let i = 0; i < N; i++) {
        pos[i * 3] = (fr() - 0.5) * SPAN;
        pos[i * 3 + 1] = fr() * TOP;
        pos[i * 3 + 2] = (fr() - 0.5) * SPAN;
        vel[i] = 6 + fr() * 8;
        sway[i] = fr() * Math.PI * 2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const pmat = new THREE.PointsMaterial({
        color: 0xffffff, size: 0.55, sizeAttenuation: true,
        transparent: true, opacity: 0.9, depthWrite: false,
      });
      const points = new THREE.Points(geo, pmat);
      points.frustumCulled = false;
      points.visible = false;
      // parented to scene root; we recentre it on the player each frame
      root.add(points);

      CBZ.onUpdate(37.7, function (dt) {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        const P = CBZ.player;
        if (!P || !P.pos) { if (points.visible) points.visible = false; return; }
        const inSnow = CBZ.cityBiomeAt && CBZ.cityBiomeAt(P.pos.x, P.pos.z) === "snow";
        if (!inSnow) { if (points.visible) points.visible = false; return; }
        points.visible = true;
        // keep the flake box centred on the player so a small cloud feels global
        const cx = P.pos.x, cz = P.pos.z, cy = P.pos.y || 0;
        const arr = geo.attributes.position.array;
        for (let i = 0; i < N; i++) {
          const j = i * 3;
          let ly = arr[j + 1] - vel[i] * dt;           // fall (local y, recycled)
          if (ly < 0) ly += TOP;                       // recycle to the top
          arr[j + 1] = ly;
          sway[i] += dt * 1.4;
          arr[j] += Math.sin(sway[i]) * dt * 1.1;      // drift
          // wrap horizontally within the span around the player
          let lx = arr[j], lz = arr[j + 2];
          if (lx > SPAN / 2) lx -= SPAN; else if (lx < -SPAN / 2) lx += SPAN;
          if (lz > SPAN / 2) lz -= SPAN; else if (lz < -SPAN / 2) lz += SPAN;
          arr[j] = lx; arr[j + 2] = lz;
        }
        geo.attributes.position.needsUpdate = true;
        points.position.set(cx, cy, cz);
      });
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
      minX: GREAT_MINX, maxX: GREAT_MAXX, minZ: GREAT_MINZ, maxZ: GREAT_MAXZ, pad: 8,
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
  CBZ.addLandmass(buildSnow, 30);
  // after the continent (97), before the highways' late pass, the backdrop
  // (98) and the mountain rocks (98.4), which stand on what is raised here
  CBZ.addLandmass(function () {
    const f = _rangeLate; _rangeLate = null;
    if (f) f();
  }, 97.2);
})();
