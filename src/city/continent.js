/* ============================================================
   city/continent.js — THE LAND. One country, built to the WORLD PLAN.

   src/world/worldplan.js states the geography (the coast with its gulf,
   harbour, bays, capes and keys; the Mercy Range and its passes; the dry
   basin; the valleys; the wooded north-west). This builder runs AFTER every
   other landmass and makes that geography the ground:

     • ONE vertex-coloured ground plate over the plan's sheet (land and its
       near sea), deterministic per seed, byte-identical across clients.
     • THE COAST is the plan's drawn outline (landAt) plus the small scale a
       drawn line cannot hold (coves, a ragged edge). The land slopes through
       dry and wet sand into the water and the sea floor drops below the
       animated sea surface (world.js); foam is marched along the true zero
       crossing of the shore field, so it hugs the actual coast.
     • THE RELIEF is the plan's: the range lifts the land along its spine
       and falls away through foothills; valley floors and the basin lie
       flat; the land falls to every river and to the sea; and the ground is
       a plain round whatever people built (roads, lots, towns), so a road
       through a pass is a pass.
     • THE LAND USE is the plan's: fields over the valleys and round every
       town, woods over the wet north-west and the uplands, bare ground in
       the basin; the biomes' own blends colour their country.
     • THE RIVERS are the plan's courses, carved by city/river.js into the
       same shore field as the sea.
     • Sparse deterministic dressing (trees + rocks), only OUTSIDE existing
       regions so nothing decorates a runway.
     • Walkable "underlay" region(s) registered LAST so specific places keep
       winning point-in-region queries.

   THE HARBOR PASS (CBZ.CONFIG.CONTINENT_HARBOR, default on) keeps a ~67 m
   water ring round the downtown's rect (starting exactly at swim.js's
   QUAY=28 line, so the wall-jump, swim, climb-out loop works) and registers
   the walkable underlay as rects that EXCLUDE the ring. The ring opens into
   the plan's Inner Harbour at its south-east corner, so the downtown's
   water is the sea. Causeways and bridges keep their own walkable regions
   and read as decks over water.

   It used to derive the land from where things happened to be: the plate
   was the union of every region plus a 2200 m belt, and the coast a rounded
   rectangle round it with noise bitten out. That is why the country was a
   box, and why no bay was anywhere for a reason.

   regionlife spawns nothing in open country (biome "wilds" has no budget).
   Revert: CBZ.CONFIG.CITY_CONTINENT = false (no continent is built).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.CITY_CONTINENT == null) CFG.CITY_CONTINENT = true;
  if (CFG.CONTINENT_COAST == null) CFG.CONTINENT_COAST = true;
  if (CFG.CONTINENT_HARBOR == null) CFG.CONTINENT_HARBOR = true;
  if (CFG.CONTINENT_EXPANSION_V2 == null) CFG.CONTINENT_EXPANSION_V2 = true;
  if (CFG.CONTINENT_RELIEF_V1 == null) CFG.CONTINENT_RELIEF_V1 = true;
  // Adopted terrain/forest techniques from the reference generators (see
  // tools/adoption-terrain-forest.md). Both default ON, one-line revert each.
  //  RELIEF_EROSION — derivative-damped ("Quilez erosion") octaves + domain
  //   warp + per-octave domain rotation replace the plain value-fbm hill core
  //   in countryHeightAt, giving weathered ridgelines and meandering valleys.
  //  FOREST_V2 — the backcountry dressing becomes an ecological instanced
  //   forest: squashed-icosphere blob canopy with baked AO, per-instance
  //   colour, and slope/treeline/clearing rejection sampling.
  if (CFG.CONTINENT_RELIEF_EROSION == null) CFG.CONTINENT_RELIEF_EROSION = true;
  if (CFG.CONTINENT_FOREST_V2 == null) CFG.CONTINENT_FOREST_V2 = true;
  //  (RELIEF_MACRO and the rim law are retired: see THE LANDFORM in the builder.)
  //  LANDCOVER_V2 — smooth multi-scale land-use fields replace the hashed
  //   22/90u colour cells whose hard edges dissolved into orange/green
  //   confetti from any altitude. `?cfg_CONTINENT_LANDCOVER_V2=0` reverts.
  if (CFG.CONTINENT_LANDCOVER_V2 == null) CFG.CONTINENT_LANDCOVER_V2 = true;
  // ---- TERRAIN_PHYSICS_MATCH (owner: "there's no physics, so it's like green
  //   water — driving in it") ------------------------------------------------
  // The relief field is ANALYTIC with a ~17 m finest octave; the plate that
  // RENDERS it is a ~40 m triangle grid. Those are two different surfaces, and
  // the measured gap between them was 0.41 m mean / 9.77 m MAX. ON → the
  // registered ground provider samples the PLATE'S OWN VERTICES across the
  // PLATE'S OWN TRIANGLES, so the surface you SEE is the surface you WALK and
  // DRIVE on by construction, and one query costs a grid fetch instead of ~30
  // hash evaluations (6.03 µs → ~0.35 µs for the whole floorAt stack, which is
  // what makes a per-car-per-frame ground probe affordable at all).
  // OFF → the analytic field is the provider exactly as before.
  if (CFG.TERRAIN_PHYSICS_MATCH == null) CFG.TERRAIN_PHYSICS_MATCH = true;
  // ---- TERRAIN_FLATTEN_UNDER_BUILT (owner: "IT OVERLAPS PARKING LOTS") -----
  // A lot / apron / plaza / town floor is a FLAT slab laid on this plate. The
  // relief gate under them used to be a BOOLEAN with an 8 m margin — but the
  // plate cell is ~40 m, so the triangle that STRADDLES the kerb kept full
  // relief at its outer vertex and its inner half rose straight through the
  // asphalt. That is the green banding across the parking lot, and raising the
  // lot cannot cure it. ON → the gate becomes a DISTANCE (0 inside and for one
  // whole grid cell beyond, then smoothly back to full relief) — the same
  // grammar CBZ.highwayNetReliefGate already uses under a road corridor. It can
  // only ever LOWER h, so the mountains-outside-snow / city-on-mountain
  // doctrines get MORE true. OFF → the old 8 m boolean.
  if (CFG.TERRAIN_FLATTEN_UNDER_BUILT == null) CFG.TERRAIN_FLATTEN_UNDER_BUILT = true;
  // ---- TERRAIN_BUILT_FROM_LOTS -------------------------------------------
  // OWNER: "there is this green ground that is different heights in different
  // places and overlaps with things like the stadium. When I drive on it, or
  // when a building is on it, they overlap instead of things going on top of
  // the ground like real physics."
  //
  // The gate above was already correct ARITHMETIC and still let that happen,
  // because being gated was an OPT-IN: a surface only counted if it tagged a
  // mesh `userData.worldSurface` or set `terrainGrade` on its region record.
  // The Ironjaw Arena does neither (its bowl stands on a bare CylinderGeometry
  // island and its region carries no terrainGrade), so `builtGate` returned 1
  // under a 20-tier stadium and the country climbed straight through the bowl.
  // `groundMatchAudit().ungated` read 0 the whole time BECAUSE IT ONLY SAMPLES
  // WHAT DECLARED — the classic audit-measures-its-own-declaration trap.
  //
  // ON → the gate ALSO derives its built ground from `city.lots`, the registry
  // every building generator in this game already writes to (world.js's
  // mainland grid, towngen.js's towns via `A.lots`), plus CBZ.terrainFlattenUnder
  // below. Nobody declares anything; a building anywhere flattens the ground it
  // stands on. Lots whose ground is ALREADY flat are dropped at build time, so
  // in the shipped world this adds a handful of records, not thousands.
  // OFF → declaration-only, exactly as before.
  if (CFG.TERRAIN_BUILT_FROM_LOTS == null) CFG.TERRAIN_BUILT_FROM_LOTS = true;

  /* ==================================================================
     CBZ.terrainFlattenUnder(rec) — "I AM BUILT GROUND."

     THE LAW (owner): built things sit ON the ground, never inside it —
     so the ground is flattened under anything built on it, and it is the
     TERRAIN that gives way, never the slab that gets raised.

     One line, no schema, no registration order to respect, degrade-safe
     (`CBZ.terrainFlattenUnder && CBZ.terrainFlattenUnder(...)`), and it
     REPLACES nothing the caller writes — which is exactly why the two
     older paths (a `worldSurface` mesh tag, a `terrainGrade` region) are
     kept working untouched. Use it when your footprint is NOT a
     rectangle-shaped rendered floor: a round apron, a bowl, a pad drawn
     as a Cylinder/Circle (continent.js deliberately refuses those as
     carve rects — an AABB around a disc carves four square corners).

       CBZ.terrainFlattenUnder({ cx, cz, r, name })        // circle
       CBZ.terrainFlattenUnder({ minX, maxX, minZ, maxZ }) // rect

     Push any time BEFORE the continent builds (landmass order 97); this
     list is created at parse time so load order cannot lose a record. A
     record pushed later is kept and reported by groundMatchAudit() as
     `lateDeclarations` — it cannot move a plate that already exists, and
     silently doing nothing is how the last one of these rotted.
  ================================================================== */
  const FLATTEN_DECLS = (CBZ._terrainFlattenDecls = CBZ._terrainFlattenDecls || []);
  let flattenSealedAt = -1;                      // set to FLATTEN_DECLS.length at build
  CBZ.terrainFlattenUnder = function (rec) {
    if (!rec) return null;
    const out = { name: rec.name || "(built)", pad: +rec.pad || 0 };
    if (Number.isFinite(rec.r) && Number.isFinite(rec.cx) && Number.isFinite(rec.cz)) {
      out.circle = true; out.cx = +rec.cx; out.cz = +rec.cz; out.rad = +rec.r + out.pad;
      if (!(out.rad > 0)) return null;
    } else if ([rec.minX, rec.maxX, rec.minZ, rec.maxZ].every(Number.isFinite)) {
      out.circle = false;
      out.minX = Math.min(+rec.minX, +rec.maxX) - out.pad;
      out.maxX = Math.max(+rec.minX, +rec.maxX) + out.pad;
      out.minZ = Math.min(+rec.minZ, +rec.maxZ) - out.pad;
      out.maxZ = Math.max(+rec.minZ, +rec.maxZ) + out.pad;
    } else return null;                          // malformed: never poison the gate with NaN
    // Idempotent: this list lives on CBZ and a world rebuild re-runs every
    // builder, so an identical footprint must not stack up.
    const key = out.name + "|" + (out.circle ? out.cx + "," + out.cz + "," + out.rad
      : out.minX + "," + out.maxX + "," + out.minZ + "," + out.maxZ);
    for (let i = 0; i < FLATTEN_DECLS.length; i++) if (FLATTEN_DECLS[i]._key === key) return FLATTEN_DECLS[i];
    out._key = key;
    FLATTEN_DECLS.push(out);
    return out;
  };
  /* ==================================================================
     CBZ.plateCarve — WHAT MAY CUT A HOLE IN THE COUNTRY, AND HOW FAR.

     The plate is an UNDERLAY. Under a big authored floor (the downtown
     slab, a runway apron, a compound's lawn) its triangles are taken out,
     so they can neither win the depth test against the floor from an
     aircraft nor be drawn twice. A triangle taken out is a HOLE, and the
     only thing in the hole is that floor. So:

       THE LAW: the plate is cut only under a floor that is in the scene
       now and stays for as long as the plate does, and only where that
       floor covers the whole triangle.

     Both halves were broken on 2026-12-14 (4b11f5b6), and the owner's
     iPhone showed it from the B-2 as "white geometric chunks":
       • a compound that had not streamed in was cut out of the plate from
         a DECLARED rectangle, so until its pad was built, and again every
         time the streamer parked or freed it, the whole site was a hole
         with the sky's fog colour in it and the plate's triangles for an
         edge. In the air a phone never builds a compound at all (core/
         citystream.js: `gov site` is an air landmark on the desktop only),
         so from a plane all nine were white slabs: the Bureau
         Headquarters, 120 triangles, 336 x 289 m, beside Fort Brandt;
       • the pads were cut to 1.5 m from their edge by a triangle's CENTRE,
         and a 38 m triangle reaches 28 m from its centre: teeth of hole
         stood out past the lawn on two sides of every pad, on every device
         (City Hall, 7 of its 25).
     Read off the phone world's own index buffers before this: 1354
     triangles cut, 724 of them with nothing over them.

     A declared footprint still does everything else a built place needs of
     the land (flat ground, no trees, its shelter belt, its land use):
     `footprints` lists them all and marks `carve` only where the law
     allows. A pad that streams lies ON the plate, which is flat and 8 cm
     under it there (the built-ground gate; read off the phone world: -0.06
     under all ten pads and a cell round them) and pushed back in depth
     (polygonOffset 1/8 against the pad's 1/2), exactly as the outer band
     of every other floor always has.
       node tools/terrain-carve-check.mjs      the law, on the real numbers
  ================================================================== */
  CBZ.plateCarve = {
    /* How far inside a footprint a triangle's CENTRE has to be for the whole
       triangle to be inside it: never less than the centre's distance to its
       farthest corner. (It was min(32, diagonal + 2), which is 32 m against
       a 28.3 m reach on today's 38 m cell, and silently short of the reach
       for any cell over 48 m.) */
    inset: function (cellX, cellZ) {
      const reach = Math.max(Math.hypot(2 * cellX, cellZ), Math.hypot(cellX, 2 * cellZ)) / 3;
      return Math.max(Math.min(32, Math.hypot(cellX, cellZ) + 2), reach);
    },
    /* Every built footprint the plate has to know about:
         { name, geometry, minX, maxX, minZ, maxZ, carve }
       from the rectangular `worldSurface` floors standing under city.root,
       the pads their builders declared ahead of themselves
       (city._authoredSurfaceBounds: a compound that streams in later) and
       the compounds' region records. `carve` is true only for a floor that
       is a mesh in the scene now and that no stream job holds
       (CBZ.streamHeld): the others are land that is built on, not land that
       may be cut. */
    footprints: function (city, regs) {
      const out = [], seen = Object.create(null);
      function push(rec, carve) {
        if (!rec || ![rec.minX, rec.maxX, rec.minZ, rec.maxZ].every(Number.isFinite)) return;
        const key = (rec.name || "") + "|" + Math.round(rec.minX) + "," + Math.round(rec.maxX) + "," + Math.round(rec.minZ) + "," + Math.round(rec.maxZ);
        if (seen[key]) { if (carve) seen[key].carve = true; return; }
        out.push(seen[key] = {
          name: rec.name || "(unnamed)", geometry: rec.geometry || "",
          minX: rec.minX, maxX: rec.maxX, minZ: rec.minZ, maxZ: rec.maxZ,
          carve: !!carve,
        });
      }
      // Most biome builders position a parent group after creating its local
      // floor. Box3.setFromObject updates the mesh itself but does not
      // guarantee a stale ancestor chain is refreshed: translated floors
      // (most visibly Saltlands) were recorded at the local origin. Resolve
      // the complete hierarchy once before collecting world footprints.
      city.root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const held = CBZ.streamHeld ? CBZ.streamHeld() : null;
      city.root.traverse(function (o) {
        if (!o || !o.isMesh || !o.userData || !o.userData.worldSurface) return;
        // Circle/Ring bounds are rectangles, not coverage. Treating those
        // AABBs as filled floors carved four clear-colour corners around
        // every round island. Sparse heightfields likewise own only their
        // indexed mountain faces; their unused rectangular attribute extent
        // is not land cover.
        const gt = o.geometry && o.geometry.type;
        if (o.userData.sparseTerrain || o.userData.nonRectSurface || gt === "CircleGeometry" || gt === "RingGeometry") return;
        try {
          box.setFromObject(o);
          push({ name: o.name || "(unnamed)", geometry: gt || "", minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z },
            !(held && held(o)));
        } catch (e) {}
      });
      if (Array.isArray(city._authoredSurfaceBounds)) for (const b of city._authoredSurfaceBounds) push(b, false);
      for (const r of regs || []) {
        if (!r || !r._govOwner || r.road || r.kind !== "rect") continue;
        push({ name: "gov-" + r._govOwner + "-surface", geometry: "PlaneGeometry", minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ }, false);
      }
      return out;
    },
    /* THE CUT. `index` is the plate's whole triangle list over `pos` (plate
       -local; ox, oz its world origin). A triangle goes when its centre is
       `inset` inside a footprint marked `carve`, or inside the Commerce
       Annex's round island. Returns what stays, as an index array and as one
       bit per triangle (the bake's record of the cut), and how many went.
       (Typed arrays throughout: a plain array of ~1.2 M indices was several
       MB of boxed garbage on the boot peak.) */
    cut: function (pos, index, ox, oz, bounds, annex, inset) {
      const R = [];
      for (const b of bounds) if (b.carve) R.push(b.minX + inset, b.maxX - inset, b.minZ + inset, b.maxZ - inset);
      const round = !!(annex && Number.isFinite(annex.cx) && Number.isFinite(annex.cz) && Number.isFinite(annex.radius));
      const ar = round ? annex.radius + 2 - inset : 0;
      const kept = new Uint32Array(index.length), mask = new Uint8Array(Math.ceil(index.length / 3 / 8));
      let nk = 0, carved = 0;
      for (let i = 0; i < index.length; i += 3) {
        const ia = index[i], ib = index[i + 1], ic = index[i + 2];
        const x = (pos.getX(ia) + pos.getX(ib) + pos.getX(ic)) / 3 + ox;
        const z = (pos.getZ(ia) + pos.getZ(ib) + pos.getZ(ic)) / 3 + oz;
        let gone = round && Math.hypot(x - annex.cx, z - annex.cz) <= ar;
        for (let k = 0; !gone && k < R.length; k += 4) gone = x >= R[k] && x <= R[k + 1] && z >= R[k + 2] && z <= R[k + 3];
        if (gone) { carved++; continue; }
        kept[nk++] = ia; kept[nk++] = ib; kept[nk++] = ic;
        const t = i / 3;
        mask[t >> 3] |= 1 << (t & 7);
      }
      return { index: kept.slice(0, nk), mask: mask, carved: carved };
    },
  };
  /* ==================================================================
     CBZ.worldLayoutAudit() — THE WORLD LAYOUT AS NUMBERS.

     The owner's complaint ("the cities and mountains … are much too
     close together") is a SPACING complaint, and spacing had no
     measurement anywhere in this repo. This is it, and it is the ONE
     place that answers all four of the layout questions:

       • how far apart are the landmasses, really (edge gap, not centre
         distance — centre distance flatters a big region);
       • is the relief a RIM or is it lumps in the middle
         (mountainCellsInnerHalf + the relief means either side of the
         half-extent line);
       • are the two standing doctrines still true
         (mountainCellsOutsideSnow, cityOnMountain — both RATCHETS that
         may only ever go DOWN; they use the math gate's own strict
         predicates so this number is an upper bound on the gate's);
       • how big is the world at all (span/centre/halfExtent).

     Sampling matches tools/terrain-map-audit.mjs: the same three height
     oracles maxed together (backdrop / snow massif / registered ground),
     the same 25u mountain threshold, and a span derived from the live
     FLAT contract so it scales with the world instead of being pinned to
     a literal that silently stops covering the map.

     Pass {step, mtn, span} to override. Pure read — mutates nothing.
  ================================================================== */
  CBZ.worldLayoutAudit = function (opts) {
    opts = opts || {};
    const MTN = Number.isFinite(+opts.mtn) ? +opts.mtn : 25;
    const STEP = Number.isFinite(+opts.step) && +opts.step > 0 ? +opts.step : 60;
    const A = CBZ.city && (CBZ.city.arena || CBZ.city);
    const F = CBZ.TERRAIN_FLAT || { minX: -1600, maxX: 1600, minZ: -1600, maxZ: 1600 };
    const ccx = (F.minX + F.maxX) / 2, ccz = (F.minZ + F.maxZ) / 2;
    const chx = Math.max(1, (F.maxX - F.minX) / 2), chz = Math.max(1, (F.maxZ - F.minZ) / 2);
    const span = Number.isFinite(+opts.span) ? +opts.span : Math.max(chx, chz) + 400;

    // ---- 1. the PEER landmasses -------------------------------------
    // Same filter the math gate's overlap test uses: a biome-bearing,
    // non-underlay, non-link region. Causeways/bridges deliberately touch
    // two shores, and the wilds underlay covers everything, so neither is
    // a landmass and neither may set the spacing floor.
    // UNDERLAYS: the gate's overlap test drops them all, because an
    // ownership disc that contains a venue is not a clash. Spacing is a
    // different question — Diamond Speedway and the Greater Mercy Range
    // are marked underlay and they are unmistakably PLACES, so they stay;
    // only the `wilds` backcountry (which covers the whole map by
    // construction) is dropped.
    const isLink = function (r) { return /causeway|bridge|link/i.test((r && r.name) || ""); };
    const raw = ((A && A.regions) || []).filter(function (r) {
      return r && r.biome && r.biome !== "wilds" && !isLink(r) &&
        (Number.isFinite(r.minX) || (r.kind === "circle" && Number.isFinite(r.cx) && Number.isFinite(r.r)));
    }).map(function (r) {
      const b = (r.kind === "circle")
        ? { minX: r.cx - r.r, maxX: r.cx + r.r, minZ: r.cz - r.r, maxZ: r.cz + r.r }
        : { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ };
      return {
        name: r.name || r.biome, biome: r.biome,
        cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2,
        hx: (b.maxX - b.minX) / 2, hz: (b.maxZ - b.minZ) / 2,
        minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ,
        area: Math.max(0, (b.maxX - b.minX) * (b.maxZ - b.minZ)),
      };
    });
    // THE MAINLAND IS NOT A REGION. It lives on city.minX/maxX and has
    // never been in any region sweep — which meant the single biggest
    // landmass in the world was invisible to every spacing question ever
    // asked about it. Synthesise it here; the commerce annex (a disc on
    // city.annex, same story) rides in with it.
    if (A && Number.isFinite(A.minX)) {
      raw.push({ name: "Mainland (downtown)", biome: "city",
        cx: (A.minX + A.maxX) / 2, cz: (A.minZ + A.maxZ) / 2,
        hx: (A.maxX - A.minX) / 2, hz: (A.maxZ - A.minZ) / 2,
        minX: A.minX, maxX: A.maxX, minZ: A.minZ, maxZ: A.maxZ,
        area: (A.maxX - A.minX) * (A.maxZ - A.minZ) });
    }
    const AN = A && A.annex;
    // …unless it now registers itself. city/expansion.js finally puts the
    // Commerce Annex in city.regions (it never had been, which is why this
    // synthetic push exists at all); pushing it twice would put a zero-gap
    // pair in the table and pin minPairDistance at 0 forever.
    const annexIsRegion = raw.some(function (r) { return r && r.biome === "annex"; });
    if (!annexIsRegion && AN && Number.isFinite(AN.cx) && Number.isFinite(AN.radius)) {
      raw.push({ name: "Commerce Annex", biome: "annex",
        cx: AN.cx, cz: AN.cz, hx: AN.radius, hz: AN.radius,
        minX: AN.cx - AN.radius, maxX: AN.cx + AN.radius,
        minZ: AN.cz - AN.radius, maxZ: AN.cz + AN.radius,
        area: 4 * AN.radius * AN.radius });
    }
    // NESTED VENUES ARE NOT LANDMASSES. The jail compound sits inside the
    // city and the pit lane inside the speedway ON PURPOSE (the gate's own
    // 85% nesting rule). Left in, their zero gap would pin
    // minPairDistance at 0 forever and the metric would be dead.
    const regions = raw.filter(function (r) {
      for (let i = 0; i < raw.length; i++) {
        const o = raw[i];
        if (o === r || o.area <= r.area) continue;
        const w = Math.min(r.maxX, o.maxX) - Math.max(r.minX, o.minX);
        const d = Math.min(r.maxZ, o.maxZ) - Math.max(r.minZ, o.minZ);
        if (w > 0 && d > 0 && w * d >= 0.85 * r.area) return false;
      }
      return true;
    });

    // ---- 2. spacing: EDGE gaps, not centre distances ----------------
    // minPairDistance  = the tightest strait anywhere in the world.
    // meanPairDistance = the mean of each landmass's NEAREST-neighbour
    //   gap ("how much open country is around a place"), which is the
    //   number that tracks the owner's complaint. The mean over ALL
    //   pairs grows for free whenever the map does, so it is reported
    //   separately as evidence and is not the headline.
    // SAME-BIOME PAIRS ARE SKIPPED, for the reason the math gate's own
    // overlap test skips them: "same biome = sibling, fine". An annex
    // butted onto its own city, or three villages of one nation
    // clustered together, is DESIGN — counting those pinned
    // minPairDistance at 2u (measured, back when Goldspire still had its
    // civic campus) and the metric would never have moved again.
    let minPair = Infinity, allSum = 0, allPairs = 0, closest = null;
    const nearest = new Array(regions.length).fill(Infinity);
    const tight = [];
    for (let i = 0; i < regions.length; i++) {
      for (let j = i + 1; j < regions.length; j++) {
        const a = regions[i], b = regions[j];
        if (a.biome === b.biome) continue;
        const dx = Math.max(a.minX - b.maxX, 0, b.minX - a.maxX);
        const dz = Math.max(a.minZ - b.maxZ, 0, b.minZ - a.maxZ);
        const g = Math.sqrt(dx * dx + dz * dz);
        allSum += g; allPairs++;
        if (g < nearest[i]) nearest[i] = g;
        if (g < nearest[j]) nearest[j] = g;
        tight.push({ g: g, n: a.name + " <-> " + b.name });
        if (g < minPair) { minPair = g; closest = a.name + " <-> " + b.name; }
      }
    }
    let nnSum = 0, nnN = 0;
    for (let i = 0; i < nearest.length; i++) if (isFinite(nearest[i])) { nnSum += nearest[i]; nnN++; }
    // the eight tightest straits, named — a bare minimum is not actionable
    tight.sort(function (p, q) { return p.g - q.g; });
    const tightest = tight.slice(0, 8).map(function (t) { return Math.round(t.g) + "u  " + t.n; });

    // ---- 3. the relief grid ------------------------------------------
    const biomeAt = CBZ.cityBiomeAt || function () { return "?"; };
    const th = CBZ.terrainHeight || function () { return 0; };
    const sh = CBZ.snowTerrainHeightAt || function () { return 0; };
    const fl = CBZ.floorAt || function () { return 0; };
    const INNER = 0.5;                       // "the middle half of the map"
    let cells = 0, mtnCells = 0, outSnow = 0, innerMtn = 0, cityMtn = 0;
    let reliefSum = 0, reliefMax = 0, nonFinite = 0;
    let innerCells = 0, innerSum = 0, innerHill = 0, outerCells = 0, outerSum = 0;
    for (let x = ccx - span; x <= ccx + span; x += STEP) {
      for (let z = ccz - span; z <= ccz + span; z += STEP) {
        cells++;
        let b = "?"; try { b = biomeAt(x, z) || "?"; } catch (e) {}
        let h = 0;
        try {
          const h1 = th(x, z), h2 = sh(x, z), h3 = fl(x, z);
          if (!Number.isFinite(h1) || !Number.isFinite(h2) || !Number.isFinite(h3)) nonFinite++;
          h = Math.max(h1 || 0, h2 || 0, h3 || 0);
        } catch (e) { nonFinite++; }
        if (!Number.isFinite(h)) { h = 0; }
        reliefSum += h; if (h > reliefMax) reliefMax = h;
        const tx = Math.abs(x - ccx) / chx, tz = Math.abs(z - ccz) / chz;
        const isInner = (tx > tz ? tx : tz) <= INNER;
        if (isInner) { innerCells++; innerSum += h; if (h > 8) innerHill++; }
        else { outerCells++; outerSum += h; }
        if (h > MTN) {
          mtnCells++;
          // the math gate's OWN predicates, so these are upper bounds on it
          if (b !== "snow" && b !== "?") outSnow++;
          if (/city|urban|downtown|commerce/i.test(b)) cityMtn++;
          if (isInner) innerMtn++;
        }
      }
    }
    const r1 = function (v) { return Math.round(v * 10) / 10; };
    return {
      // --- the seven the layout contract names ---
      regions: regions.map(function (r) {
        return { name: r.name, biome: r.biome, cx: Math.round(r.cx), cz: Math.round(r.cz),
          hx: Math.round(r.hx), hz: Math.round(r.hz) };
      }),
      minPairDistance: isFinite(minPair) ? Math.round(minPair) : null,
      meanPairDistance: nnN ? Math.round(nnSum / nnN) : null,
      mountainCells: mtnCells,
      mountainCellsOutsideSnow: outSnow,      // RATCHET — may only go DOWN
      mountainCellsInnerHalf: innerMtn,       // the owner's "no lumps in the middle"
      cityOnMountain: cityMtn,                // RATCHET — pinned at 0 forever
      // --- evidence (never a ratchet; makes the seven readable) ---
      regionCount: regions.length,
      closestPair: closest,
      tightestStraits: tightest,
      meanAllPairs: allPairs ? Math.round(allSum / allPairs) : null,
      cells: cells, step: STEP, mtn: MTN, span: Math.round(span),
      center: { x: Math.round(ccx), z: Math.round(ccz) },
      halfExtent: { x: Math.round(chx), z: Math.round(chz) },
      reliefMax: Math.round(reliefMax),
      reliefMean: r1(cells ? reliefSum / cells : 0),
      reliefMeanInnerHalf: r1(innerCells ? innerSum / innerCells : 0),
      reliefMeanOuterHalf: r1(outerCells ? outerSum / outerCells : 0),
      hillCellsInnerHalf: innerHill,          // relief > 8u inside the middle half
      nonFinite: nonFinite,
    };
  };

  CBZ.addLandmass(CBZ.steps(function* (city) {                                  // (a build that can stop: config.js)
    if (CFG.CITY_CONTINENT === false) return;
    const T_BUILD0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
    const regs = (city.regions || []).slice();
    const waterBodies = (city.waterBodies || []).slice();
    if (!regs.length) return;
    const COAST = CFG.CONTINENT_COAST !== false;
    const HARBOR = COAST && CFG.CONTINENT_HARBOR !== false;

    // ---- union bounds of everything walkable (mainland + every region) ----
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    function grow(x0, x1, z0, z1) {
      if (x0 < minX) minX = x0; if (x1 > maxX) maxX = x1;
      if (z0 < minZ) minZ = z0; if (z1 > maxZ) maxZ = z1;
    }
    for (const r of regs) grow(r.minX, r.maxX, r.minZ, r.maxZ);
    if (isFinite(city.minX)) grow(city.minX, city.maxX, city.minZ, city.maxZ);
    // THE SHEET IS THE PLAN'S (world/worldplan.js): the land it draws and the
    // sea round it. It used to be the union of every region plus a 2200 m
    // belt, which is why the country was a rectangle: the coast was the box
    // the places happened to fit in. A region that stands outside the plan's
    // sheet still gets land under it (the sheet grows to hold it, with a
    // warning: that place is not where the geography says anything is).
    const PLAN = CBZ.worldPlan || null;
    if (!PLAN) { console.error("[continent] no world plan (src/world/worldplan.js): the country is not built"); return; }
    const authoredBounds = { minX, maxX, minZ, maxZ };
    {
      const PB = PLAN.bounds, G = 260;
      if (minX - G < PB.minX || maxX + G > PB.maxX || minZ - G < PB.minZ || maxZ + G > PB.maxZ)
        console.warn("[continent] a region stands off the plan's sheet (union x " + Math.round(minX) + ".." + Math.round(maxX) + ", z " + Math.round(minZ) + ".." + Math.round(maxZ) + ")");
      minX = Math.min(PB.minX, minX - G); maxX = Math.max(PB.maxX, maxX + G);
      minZ = Math.min(PB.minZ, minZ - G); maxZ = Math.max(PB.maxZ, maxZ + G);
    }
    const W = maxX - minX, D = maxZ - minZ;
    if (!isFinite(W) || W <= 0 || !isFinite(D) || D <= 0) return;

    /* A GRID INDEX OVER RECTS. The plate's field functions each scanned every
       region (223) or every authored surface for all 224k vertices, several
       times a vertex. Each item is filed under the 256 m cells its rect, grown
       by `pad`, touches; a query scans only its own cell's list. Every caller
       is an any/min test, so visiting fewer items in the same relative order
       gives the same answer. A query with a margin wider than `pad` falls back
       to the full list. */
    function gridIndex(n, rectOf, pad) { return CBZ.rectGrid(n, rectOf, pad); }   // core/rectgrid.js
    function regRect(r) {
      if (!r) return null;
      if (r.kind === "circle") { const R = r.r + (r.pad || 0); return [r.cx - R, r.cx + R, r.cz - R, r.cz + R]; }
      return Number.isFinite(r.minX) ? [r.minX, r.maxX, r.minZ, r.maxZ] : null;
    }
    const REG_IX = gridIndex(regs.length, function (i) { return regRect(regs[i]); }, 32);

    function insideAnything(x, z, margin) {
      margin = margin || 0;
      if (isFinite(city.minX) &&
          x > city.minX - margin && x < city.maxX + margin &&
          z > city.minZ - margin && z < city.maxZ + margin) return true;
      if (margin <= REG_IX.pad) {
        const L = REG_IX.list(x, z);
        for (let j = 0; j < L.length; j++) {
          const r = regs[L[j]];
          if (r.kind === "circle") {
            if (Math.hypot(x - r.cx, z - r.cz) < r.r + (r.pad || 0) + margin) return true;
          } else if (x > r.minX - margin && x < r.maxX + margin &&
                     z > r.minZ - margin && z < r.maxZ + margin) return true;
        }
        return false;
      }
      for (const r of regs) {
        if (r.kind === "circle") {
          if (Math.hypot(x - r.cx, z - r.cz) < r.r + (r.pad || 0) + margin) return true;
        } else if (x > r.minX - margin && x < r.maxX + margin &&
                   z > r.minZ - margin && z < r.maxZ + margin) return true;
      }
      return false;
    }

    // The country plate is an UNDERLAY, not another full floor below every
    // authored place. At aircraft distances the 0.06u height gap is smaller
    // than one depth-buffer step (camera far expands to 2200), so the plate's
    // green triangles used to win randomly over runways, roads and biome pads.
    // Collect the built footprints now (CBZ.plateCarve.footprints, at the top
    // of this file: which of them may CUT the plate is decided there); the
    // terrain backdrop is intentionally built after this pass and cannot
    // enter the set.
    const authoredSurfaceBounds = CBZ.plateCarve.footprints(city, regs);
    // IS THIS BUILT GROUND? Every footprint counts, cut or not (the tree and
    // grass passes, the flat band's old boolean form). The mainland plane is
    // in with its real 29u apron, so no synthetic city AABB is needed.
    function insideAuthoredSurface(x, z, margin) {
      margin = margin || 0;
      const annex = city.annex;
      if (annex && Number.isFinite(annex.cx) && Number.isFinite(annex.cz) && Number.isFinite(annex.radius) &&
          Math.hypot(x - annex.cx, z - annex.cz) <= annex.radius + 2 + margin) return true;
      for (const b of authoredSurfaceBounds) {
        if (x >= b.minX - margin && x <= b.maxX + margin &&
            z >= b.minZ - margin && z <= b.maxZ + margin) return true;
      }
      return false;
    }
    function insideTerrainGrade(x, z, margin) {
      margin = margin || 0;
      for (const r of regs) {
        if (!r || !r.terrainGrade) continue;
        const p = (r.pad || 0) + margin;
        if (r.kind === "circle") {
          if (Math.hypot(x - r.cx, z - r.cz) <= r.r + p) return true;
        } else if (x >= r.minX - p && x <= r.maxX + p && z >= r.minZ - p && z <= r.maxZ + p) return true;
      }
      return false;
    }

    // ================= THE SHORE FIELD (deterministic) ====================
    // s(x,z): metres of dry land between the point and the nearest water.
    // Positive on land, negative in water. Two water bodies: the OUTER
    // COAST (the world plan's drawn outline, coastLand below) and, with HARBOR on,
    // the city bay ring. Any NON-bridge region force-holds land so a POI
    // can never be carved. All noise is CBZ.hash01 — byte-identical/seed.
    function sm(t) { return t * t * (3 - 2 * t); }
    const noise2 = CBZ.noise2 || function () { return 0.5; };   // core/seed.js
    /* THE COASTLINE IS THE PLAN'S OUTLINE (world/worldplan.js landAt: metres
       of land to the nearest sea, from one drawn shape: the gulf, the
       harbour, the capes, the fjords, the keys). It was a rounded rectangle
       round the region union with noise bitten out of it, so no bay was ever
       anywhere for a reason. What this file still adds is the small scale a
       drawn outline cannot hold: coves a few hundred metres across and a
       ragged edge, 65 m at the very most, a fraction of the narrowest
       designed water (the Narrows into the Inner Harbour, 480 m). */
    function coastLand(x, z) {
      const e = PLAN.landAt(x, z);
      if (e > 420 || e < -420) return e;
      // beside a highway the drawn outline rules alone: a route the plan ran
      // 50 m back from a shore must not find a cove under it
      const road = CBZ.highwayNetReliefGate ? CBZ.highwayNetReliefGate(x, z) : 1;
      if (road <= 0) return e;
      const rag = (noise2(x + 3100, z - 1700, 900, 8810) - 0.5) * 96 + (noise2(x, z, 160, 8811) - 0.5) * 34;
      return e + rag * (0.35 + 0.65 * noise2(x - 900, z + 2300, 2600, 8812)) * road;
    }
    const BAY0 = 28, BAY1 = 95;          // bay ring: QUAY line → 95u out
    const hasCity = isFinite(city.minX);
    /* THE BEACH OWNS ITS SHORELINE. Along the south seawall's beach gap the
       waterline is not the ruled QUAY line: city/beach.js publishes how many
       metres the sand pushes out past it at each x (a crescent with cusps,
       0 outside the span), and the bay term below moves its near edge by
       exactly that. Everything that reads this field (the sea's land cut,
       swim.js, boats, wildlife, the plate) then agrees with the drawn sand
       by construction instead of the sand painting a waterline 10 m away
       from the one you actually wade in at. */
    const beachBulge = (HARBOR && hasCity && typeof CBZ.cityBeachBulge === "function")
      ? function (x, z) { return +CBZ.cityBeachBulge(city, x, z) || 0; } : null;
    /* THE FAR BANK HAS A SHAPE (layout sweep, downtown-shore). The water round
       downtown was a moat: 67 m wide all the way round, square outside
       corners, drawn with a ruler. The NEAR side stays the straight quay (it
       is a built wall, and swim.js reads it as a rectangle), but the far bank
       is ground, and ground wanders: it comes in by up to 34 m in places,
       so the channel narrows and widens, and its outer corners are rounded
       off like a river bend. It never goes PAST the old 95 m line, so the
       land the metro planner kept clear (worldmap.js "moat:*") stays clear.
       Kept at full width: opposite the beach (it faces open water) and the
       south-east corner, where the channel opens into the Inner Harbour. */
    const BAY_RC = 78, BAY_WOB = 42;
    function bayOuterSigned(x, z) {
      // + on the far bank, - in the channel
      const dx = Math.max(city.minX - x, 0, x - city.maxX);
      const dz = Math.max(city.minZ - z, 0, z - city.maxZ);
      const k = BAY1 - BAY_RC;
      const e = Math.hypot(Math.max(dx - k, 0), Math.max(dz - k, 0)) - BAY_RC;
      let wob = noise2(x + 410, z - 230, 130, 8831);
      wob = BAY_WOB * sm(Math.max(0, Math.min(1, (wob - 0.2) / 0.6)));
      // the beach faces the full width: the bank backs off smoothly round it
      if (z < city.minZ) {
        const bx0 = city.center.x - 150, bx1 = city.center.x + 10;
        const out = Math.max(bx0 - x, 0, x - bx1);
        wob *= sm(Math.min(1, out / 90));
      }
      let o = e + wob;
      // the Commerce Annex has a built quay on this bank (expansion.js): a
      // straight wall ANNEX_QUAY m out from the slab, blended into the
      // natural bank either side of the district
      const az = Math.abs(z - city.center.z);
      if (x > city.maxX && az < 150) {
        const t = sm(Math.min(1, (150 - az) / 34));
        o = o + ((dx - ANNEX_QUAY) - o) * t;
      }
      return o;
    }
    const ANNEX_QUAY = 73;          // expansion.js ANNEX_QUAY: keep the two equal
    /* THE CHANNEL RUNS OUT INTO THE HARBOUR (layout sweep 3, shore-water).
       The water round downtown was a closed ring: its south-east corner
       stopped 38 m short of the Inner Harbour's north-west corner, with a
       strip of sand between them, so a boat in the channel could not reach
       the harbour it was a few lengths from. The channel now runs on from
       that corner, bending east, and opens into the harbour on the north
       side of the marina's breakwater: one waterway from the downtown quays
       to the gulf. Its banks wander a few metres (the moat's far bank is
       ground, and so is this). Routed so the marina's site search and its
       measured basin read exactly what they read before (checked offline
       against city/marina.js's own search: QX 243, BZ -440 either way): the
       spine's head keeps 12 m of land, the bay's north shore east of x 290
       is untouched. Sea water, like the ring it continues. */
    const HCH = hasCity ? [
      [city.maxX + 31, city.maxZ + 39], [city.maxX + 61, city.maxZ + 44],
      [city.maxX + 89, city.maxZ + 55], [city.maxX + 115, city.maxZ + 67]] : null;
    const HCH_HALF = [22, 17, 17, 22];
    function harbourChannel(x, z) {
      if (!HCH) return Infinity;
      // box reject: 60 m round the channel's span
      if (x < HCH[0][0] - 60 || x > HCH[3][0] + 60 || z < HCH[0][1] - 60 || z > HCH[3][1] + 60) return Infinity;
      let best = Infinity;
      for (let i = 0; i + 1 < HCH.length; i++) {
        const ax = HCH[i][0], az = HCH[i][1], vx = HCH[i + 1][0] - ax, vz = HCH[i + 1][1] - az, L2 = vx * vx + vz * vz;
        let t = ((x - ax) * vx + (z - az) * vz) / L2;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
        const h = HCH_HALF[i] + (HCH_HALF[i + 1] - HCH_HALF[i]) * t + (noise2(x * 0.7 + 50, z * 0.7 - 90, 38, 8841) - 0.5) * 6;
        if (d - h < best) best = d - h;
      }
      return best;
    }
    CBZ.cityHarbourChannel = HCH ? { pts: HCH.map(function (p) { return { x: p[0], z: p[1] }; }), half: HCH_HALF.slice(), at: harbourChannel } : null;
    // the far bank as quayside.js lays its rip-rap: the ring's bank, opened
    // where the channel leaves it
    CBZ.cityMoatBank = function (x, z) { return hasCity ? Math.min(bayOuterSigned(x, z), harbourChannel(x, z)) : 1; };
    CBZ.cityAnnexQuayX = hasCity ? city.maxX + ANNEX_QUAY : NaN;
    function baySigned(x, z, bd) {
      const b0 = beachBulge ? BAY0 + beachBulge(x, z) : BAY0;
      if (bd <= b0) return b0 - bd;
      if (bd >= BAY1) return bd - BAY1;
      const o = bayOuterSigned(x, z);
      return o >= 0 ? o : -Math.min(bd - b0, -o);
    }
    function bayDist(x, z) {
      // CHEBYSHEV distance outside the city rect — deliberately square, so
      // the water ring is the EXACT complement of the rectangular underlay
      // regions below AND lines up with swim.js's own rectangular
      // mainland-QUAY test (28u). Euclidean corners would leave slivers
      // where land shows but waterAt() says water (swim-on-land bug).
      if (!hasCity) return 1e9;
      const dx = Math.max(city.minX - x, 0, x - city.maxX);
      const dz = Math.max(city.minZ - z, 0, z - city.maxZ);
      return Math.max(dx, dz);
    }
    function isLinkReg(r) { return !!(r && r.name && /bridge|causeway|link/i.test(r.name)); }
    // The shore field asks this for every plate vertex and every coast-cache
    // corner, so the bridge/causeway test (a regex on the name) is decided
    // ONCE here instead of once per region per sample.
    const solidRegs = regs.filter(function (r) { return !isLinkReg(r); });
    const SOLID_IX = gridIndex(solidRegs.length, function (i) { return regRect(solidRegs[i]); }, 32);
    function inSolidRegion(x, z, m) {    // non-bridge regions hold their land
      const L = m <= SOLID_IX.pad ? SOLID_IX.list(x, z) : null;
      const n = L ? L.length : solidRegs.length;
      for (let j = 0; j < n; j++) {
        const r = solidRegs[L ? L[j] : j];
        if (r.kind === "circle") {
          const R = r.r + (r.pad || 0) + m, dx = x - r.cx, dz = z - r.cz;
          // hypot >= max(|dx|,|dz|): outside the square means outside the circle
          if (dx >= R || dx <= -R || dz >= R || dz <= -R) continue;
          if (Math.hypot(dx, dz) < R) return true;
        } else if (x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m) return true;
      }
      return false;
    }
    /* A RIVER IS A POLYLINE, and it had to become a third kind rather than a
       chain of rects. city/river.js's channel is ~7 km of 116 m water: as
       rects that is ~43 bodies, and inlandWaterField below is called for
       every plate vertex (224k of them), every physics ground query and every
       water test in the game — so 43 bodies is a 43x multiplier on the single
       hottest field in the world build. As ONE `path` body it is a bounding
       box reject for the whole country and, inside the box, a scan of the two
       or three segments the sample's own slice can reach.

       `b.half` may be a NUMBER (constant width) or an ARRAY parallel to
       `b.pts` (a channel that tapers, which a real river does at both ends).
       Returns the signed distance to the channel's edge, so a caller cannot
       tell a river from a lake — which is the point. */
    /* NUMBERS IN A TYPED SCRATCH, NOT ARGUMENTS OR RETURNS. The water
       oracle's inner chain (inlandWaterField -> waterBodyField ->
       pathBodyField) runs per body per query, and each double handed to or
       returned from a call that is not inlined is a fresh heap number: ~30
       MB/s of garbage on the phone road drive (coast-memo misses at speed).
       _WF = [result, x, z]. The public signatures below are unchanged. */
    const _WF = new Float64Array(3);
    function pathBodyField(b, x, z, exact) { _WF[1] = x; _WF[2] = z; pathBodyFieldW(b, exact); return _WF[0]; }
    function pathBodyFieldW(b, exact) {
      const x = _WF[1], z = _WF[2];
      const bb = b.bbox;
      if (bb && !exact) {
        const ox = Math.max(bb.minX - x, 0, x - bb.maxX);
        const oz = Math.max(bb.minZ - z, 0, z - bb.maxZ);
        // Outside the box the box distance is only a LOWER BOUND on the
        // channel distance — and it used to be returned as the answer, which
        // drew a straight 26 m strip of sunken sand along every edge of every
        // river's bounding box (x = -2140 read "13.8 m from water" 2 km from
        // the Mercy River). Far out it is harmless (nothing reads the shore
        // beyond the relief's 1.3 km valley ramp); nearer, measure properly.
        if ((ox > 0 || oz > 0) && (ox > 1300 || oz > 1300)) { _WF[0] = Math.hypot(ox, oz); return; }
      }
      const p = b.pts;
      if (!p || p.length < 2) { _WF[0] = Infinity; return; }
      // per-segment bounds, once per body: a segment whose box is farther than
      // the best edge distance so far (plus its widest half) cannot win, so
      // it is skipped without the projection. Same minimum, a fraction of the
      // work (this field runs for all 224k plate vertices, several times).
      let SB = b._segBox;
      if (!SB || SB.p !== p || SB.n !== p.length || SB.h !== b.half) {
        SB = { p: p, n: p.length, h: b.half, box: new Float64Array((p.length - 1) * 5) };
        // non-enumerable: a cache, never data (the slice manifest clones bodies)
        Object.defineProperty(b, "_segBox", { value: SB, writable: true, configurable: true, enumerable: false });
        for (let i = 0; i + 1 < p.length; i++) {
          const hA = Array.isArray(b.half) ? b.half[i] : (+b.half || 40), hB = Array.isArray(b.half) ? b.half[i + 1] : hA;
          const o = i * 5;
          SB.box[o] = Math.min(p[i].x, p[i + 1].x); SB.box[o + 1] = Math.max(p[i].x, p[i + 1].x);
          SB.box[o + 2] = Math.min(p[i].z, p[i + 1].z); SB.box[o + 3] = Math.max(p[i].z, p[i + 1].z);
          SB.box[o + 4] = Math.max(hA, hB);
        }
      }
      const BX = SB.box;
      let best = Infinity;
      for (let i = 0; i + 1 < p.length; i++) {
        if (best < Infinity) {
          const o = i * 5;
          const ex = BX[o] - x > 0 ? BX[o] - x : (x - BX[o + 1] > 0 ? x - BX[o + 1] : 0);
          const ez = BX[o + 2] - z > 0 ? BX[o + 2] - z : (z - BX[o + 3] > 0 ? z - BX[o + 3] : 0);
          // hypot(ex, ez) - maxHalf is a lower bound on this segment's d
          if (ex - BX[o + 4] >= best || ez - BX[o + 4] >= best || Math.sqrt(ex * ex + ez * ez) - BX[o + 4] >= best) continue;
        }
        const ax = p[i].x, az = p[i].z, bx = p[i + 1].x, bz = p[i + 1].z;
        const vx = bx - ax, vz = bz - az;
        const L2 = vx * vx + vz * vz;
        let t = L2 > 0 ? ((x - ax) * vx + (z - az) * vz) / L2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const dx = x - (ax + vx * t), dz = z - (az + vz * t);
        const half = Array.isArray(b.half)
          ? (b.half[i] + (b.half[i + 1] - b.half[i]) * t)
          : (+b.half || 40);
        const d = Math.hypot(dx, dz) - half;
        if (d < best) best = d;
        if (best < -half) break;                            // deep inside: no closer answer matters
      }
      _WF[0] = best;
    }
    function waterBodyField(b, x, z) { _WF[1] = x; _WF[2] = z; waterBodyFieldW(b); return _WF[0]; }
    function waterBodyFieldW(b) { const x = _WF[1], z = _WF[2]; _WF[0] = waterBodyFieldCore(b, x, z); }
    function waterBodyFieldCore(b, x, z) {
      if (!b) return Infinity;
      if (b.kind === "path") { _WF[1] = x; _WF[2] = z; pathBodyFieldW(b, false); return _WF[0]; }
      if (b.kind === "circle") {
        // A LAKE IS NOT A COMPASS CIRCLE (owner: "Kings Lake is a perfect
        // circle"). The registered radius is the basin's OUTER limit and the
        // shore wanders inside it: two lobe fields (a third and a tenth of the
        // radius) pull bays and points into the ring, never past it, so a
        // lake can only give land back to whatever was planned round it.
        const d = Math.hypot(x - b.cx, z - b.cz);
        // only the big open lakes the plate itself carves: a small pond cut
        // into a biome's own floor mesh (Redhollow) keeps that mesh's circle,
        // or the water oracle and the drawn basin would disagree
        if (d > b.r + 4 || b.r < 300) return d - b.r;
        const k = (b.cx * 0.37 + b.cz * 0.11) | 0;
        const lob = noise2(x + k, z - k, Math.max(50, b.r * 0.45), 8871) * 0.68
                  + noise2(x - k, z + k, Math.max(20, b.r * 0.16), 8872) * 0.32;
        const t = (lob - 0.22) / 0.56;
        return d - b.r * (0.60 + 0.40 * (t < 0 ? 0 : (t > 1 ? 1 : t)));
      }
      const dx = Math.max(b.minX - x, 0, x - b.maxX);
      const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      if (dx > 0 || dz > 0) return Math.hypot(dx, dz);
      return -Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
    }
    // a path body whose box, less its widest half, is already past the nearest
    // answer cannot change the minimum (its field is >= that bound either way)
    function pathMaxHalf(b) {
      if (b._maxHalf != null) return b._maxHalf;
      let m = 0;
      if (Array.isArray(b.half)) { for (let i = 0; i < b.half.length; i++) if (b.half[i] > m) m = b.half[i]; }
      else m = +b.half || 40;
      Object.defineProperty(b, "_maxHalf", { value: m, writable: true, configurable: true, enumerable: false });
      return m;
    }
    /* TWO SHORTCUTS, NEITHER OF WHICH CHANGES A VISIBLE METRE. This field is
       the single hottest function of the world build (every plate vertex asks
       it, the relief asks it again for the same vertex, and every later
       ground and water query in the game lands here).
         · THE SAME POINT TWICE: the plate loop asks the relief (which asks
           here) and then asks here itself, so the last answer is kept.
         · FAR FROM ANY RIVER OR LAKE: a 96 m grid of the field, built once
           the rivers are in. Where a cell stands more than IW_FAR from all
           inland water the cell's own value is the answer: nothing reads this
           distance past the 1.26 km a valley's slope runs (and a bank is
           shaped inside 60 m), so three quarters of the country never walks
           a single river segment. Nearer than that it is measured exactly. */
    const IW_CELL = 96, IW_FAR = 1400;
    let IW_G = null, IW_NX = 0, IW_NZ = 0;
    let _iwX = NaN, _iwZ = NaN, _iwV = 0;
    function inlandFarGrid() {
      IW_G = null; _iwX = NaN;
      IW_NX = Math.ceil(W / IW_CELL) + 1; IW_NZ = Math.ceil(D / IW_CELL) + 1;
      const G = new Float32Array(IW_NX * IW_NZ);
      for (let j = 0; j < IW_NZ; j++) for (let i = 0; i < IW_NX; i++) {
        const v = inlandWaterField(minX + (i + 0.5) * IW_CELL, minZ + (j + 0.5) * IW_CELL);
        G[j * IW_NX + i] = v > 1e6 ? 1e6 : v;
      }
      IW_G = G; _iwX = NaN;
    }
    function inlandWaterField(x, z) {
      if (x === _iwX && z === _iwZ) return _iwV;
      if (IW_G) {
        const i = ((x - minX) / IW_CELL) | 0, j = ((z - minZ) / IW_CELL) | 0;
        if (i >= 0 && j >= 0 && i < IW_NX && j < IW_NZ) {
          const v = IW_G[j * IW_NX + i];
          if (v > IW_FAR) { _iwX = x; _iwZ = z; _iwV = v; return v; }
        }
      }
      let nearest = Infinity;
      for (let i = 0; i < waterBodies.length; i++) {
        const b = waterBodies[i];
        if (b && b.kind === "path" && b.bbox && nearest < Infinity) {
          const bb = b.bbox;
          const ox = Math.max(bb.minX - x, 0, x - bb.maxX), oz = Math.max(bb.minZ - z, 0, z - bb.maxZ);
          if (Math.sqrt(ox * ox + oz * oz) - pathMaxHalf(b) >= nearest) continue;
        }
        let wv;
        if (b && b.kind === "path") { _WF[1] = x; _WF[2] = z; pathBodyFieldW(b, false); wv = _WF[0]; }
        else wv = waterBodyFieldCore(b, x, z);
        if (wv < nearest) nearest = wv;
      }
      _iwX = x; _iwZ = z; _iwV = nearest;
      return nearest;
    }
    function shoreField(x, z) { return shoreFieldWith(x, z, inlandWaterField(x, z)); }
    function shoreFieldWith(x, z, inland) {
      let s = coastLand(x, z);
      if (HARBOR) {
        const sBay = baySigned(x, z, bayDist(x, z));
        if (sBay < s) s = sBay;
        const sCh = harbourChannel(x, z);
        if (sCh < s) s = sCh;
      }
      if (s < 12 && inSolidRegion(x, z, 8)) s = 12;   // POIs are never carved
      // Explicit inland water wins over its enclosing biome region. This same
      // signed result drives the sea cutout, swimmers, boats, wildlife and map.
      if (inland < s) s = inland;
      return s;
    }

    /* ---- THE RIVERS (city/river.js) -----------------------------------
       The courses are the world plan's; river.js shapes each one into a
       `path` body and bridges the roads that cross it. It is called HERE,
       not as a landmass builder of its own: its crossings need every road
       record that exists (the highway network lays its own at order 91) and
       its bodies have to be in the array `inlandWaterField` reads before the
       plate is baked, so one line later the shore field carves them like any
       other water. */
    if (CBZ.cityRiversCarve) {
      try {
        // `waterBodies` is this builder's own slice and is what the field
        // reads; river.js also files each body on city.waterBodies for the
        // shader/highway consumers. Push here or the carve never happens.
        const rbs = CBZ.cityRiversCarve(city) || [];
        for (let i = 0; i < rbs.length; i++) waterBodies.push(rbs[i]);
      } catch (e) { console.error("[river]", e); }
    }
    // every inland body is in now: the far grid can be built
    inlandFarGrid();

    yield;
    // ================= CONTINUOUS COUNTRY RELIEF =========================
    // The old continent only changed Y inside the 20m beach rim.  Everywhere
    // else its 100k vertices were mathematically flat, so even a huge map read
    // as a tabletop.  This height oracle is shared by the plate, floorAt and
    // country dressing.  Authored towns/airports/biomes remain graded pads;
    // broad hills rise only in the land between them.
    function countryFbm(x, z) {
      let sum = 0, amp = 0.58, freq = 1;
      for (let o = 0; o < 4; o++) {
        sum += (noise2(x * freq, z * freq, 310, 8890 + o) - 0.5) * amp;
        freq *= 2.07; amp *= 0.5;
      }
      return sum;
    }
    // Derivative-damped fractal ("Quilez erosion") + domain warp + per-octave
    // domain rotation — adopted from the reference TerrainGenerator (see
    // tools/adoption-terrain-forest.md). Each octave is divided down where the
    // running gradient is already steep, so detail collapses on slopes and
    // concentrates into weathered ridgelines while valley floors flatten; the
    // domain is warped (ridges meander) and rotated ~37deg per octave (no grid
    // lock). Same ~[-0.5,0.5] envelope as countryFbm, so the height composition
    // + coastFade/frontier gating in countryHeightAt are untouched. Analytic,
    // allocation-free, deterministic (noise2 -> CBZ.hash01; no shared rng stream,
    // no Math.random) -> byte-identical per seed across clients.
    const EROS_DAMP = 0.75;   // higher = flatter valleys, sharper ridges
    const EROS_LAC = 2.03;    // lacunarity (off 2 so octaves do not grid-lock)
    const EROS_WARP = 120;    // domain-warp amplitude (world units)
    function countryErodedHills(x, z) {
      const wx = x + (noise2(x + 130, z + 720, 900, 8898) - 0.5) * EROS_WARP;
      const wz = z + (noise2(x + 520, z + 130, 900, 8899) - 0.5) * EROS_WARP;
      let sum = 0, amp = 0.58, dX = 0, dZ = 0, px = wx, pz = wz, freq = 1;
      for (let o = 0; o < 5; o++) {
        const cell = 300 / freq;
        const step = cell * 0.3;
        const salt = 8890 + o;
        const n = noise2(px, pz, cell, salt);
        const nx = noise2(px + step, pz, cell, salt);
        const nz = noise2(px, pz + step, cell, salt);
        // per-cell (dimensionless) running gradient across octaves
        dX += (nx - n) / 0.3;
        dZ += (nz - n) / 0.3;
        sum += amp * (n - 0.5) / (1 + EROS_DAMP * (dX * dX + dZ * dZ));
        const rx = 0.80 * px - 0.60 * pz;   // rotate domain ~37deg per octave
        pz = 0.60 * px + 0.80 * pz; px = rx;
        freq *= EROS_LAC; amp *= 0.5;
      }
      return sum;
    }
    // (THE RIM LAW — interior relief at 0.2x under a 23 m ceiling — is retired:
    //  it is what made the inhabited core a tabletop. See THE LANDFORM below.)
    yield;
    // ---- THE BUILT-GROUND GATE (TERRAIN_FLATTEN_UNDER_BUILT) -------------
    // PLATE_SEG must agree with the SEG used to build the plate below — the
    // whole point of the flat band is that it is at least one PLATE CELL wide,
    // so BOTH vertices of a triangle straddling a kerb read zero relief and the
    // green can no longer climb through the asphalt between them.
    // THE SEGMENT COUNT IS DERIVED FROM THE CELL, NOT TYPED. 320 was measured
    // against a 12156 u plate — i.e. it is really the statement "a plate cell
    // is ~38 m". Left as a literal it would silently COARSEN as the world grew
    // (stage 4's 13896 u plate would run 43 m cells), and everything downstream
    // rides the cell: BUILT_FLAT below is one cell wide by construction, the
    // physics floor samples this grid, and the drawn ground's faceting IS this
    // number. So the cell is the constant and the segments follow it, rounded
    // to a multiple of 8 and capped so a runaway region can never ask for a
    // million-triangle plate.
    //   the plan's sheet: max(18350, 17650)/38 = 483 -> 488, capped at 480
    //   (cells 38.2 x 36.8 m, 481^2 = 231k verts).
    const PLATE_CELL = CBZ.deviceClass === "phone" ? 58 : 38;
    const PLATE_MIN = CBZ.deviceClass === "phone" ? 240 : 320;
    const PLATE_MAX = CBZ.deviceClass === "phone" ? 320 : 480;
    const PLATE_SEG = COAST
      ? Math.max(PLATE_MIN, Math.min(PLATE_MAX, Math.ceil(Math.max(W, D) / PLATE_CELL / 8) * 8))
      : 72;
    const BUILT_FLAT = Math.hypot(W / PLATE_SEG, D / PLATE_SEG) + 6;
    const BUILT_FADE = 110;    // then the country rises back over ~one block
    const BUILT_REACH = BUILT_FLAT + BUILT_FADE;   // past this a surface cannot matter
    // Math.sqrt, never Math.hypot: this runs ~75 times per plate vertex over
    // 103k vertices at build, and V8's hypot (which guards against overflow) is
    // several times slower. The two branches above it mean the sqrt is only
    // reached for a genuine diagonal corner.
    function outsideRectDist(x, z, r0, r1, s0, s1) {
      const dx = Math.max(r0 - x, 0, x - r1), dz = Math.max(s0 - z, 0, z - s1);
      if (dx <= 0) return dz;
      if (dz <= 0) return dx;
      return Math.sqrt(dx * dx + dz * dz);
    }
    function builtBandGate(d) {
      if (d <= BUILT_FLAT) return 0;
      if (d >= BUILT_FLAT + BUILT_FADE) return 1;
      return smooth01((d - BUILT_FLAT) / BUILT_FADE);
    }
    // The graded regions, flattened into a plain array ONCE. The old boolean
    // form re-read `r.terrainGrade` and `r.pad` on every region on every call;
    // there are only ever a handful and they cannot change after the build.
    const gradedRegs = [];
    for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (!r || !r.terrainGrade) continue;
      const p = r.pad || 0;
      // A malformed record must not poison the gate with NaN (which silently
      // reads as "no flattening here" and would be invisible).
      if (r.kind === "circle") {
        if (![r.cx, r.cz, r.r].every(Number.isFinite)) continue;
        gradedRegs.push({ circle: true, cx: r.cx, cz: r.cz, rad: r.r + p });
      } else {
        if (![r.minX, r.maxX, r.minZ, r.maxZ].every(Number.isFinite)) continue;
        gradedRegs.push({ circle: false, minX: r.minX - p, maxX: r.maxX + p, minZ: r.minZ - p, maxZ: r.maxZ + p });
      }
    }
    // …and every footprint that declared itself through CBZ.terrainFlattenUnder
    // (round aprons, bowls, anything whose floor is not a rectangular mesh).
    // Snapshot ONCE: the plate is baked below, so a record arriving after this
    // point cannot move it and is reported instead of silently ignored.
    const declaredFlatten = FLATTEN_DECLS.length;
    for (let i = 0; i < declaredFlatten; i++) gradedRegs.push(FLATTEN_DECLS[i]);
    flattenSealedAt = declaredFlatten;
    // `gradedN` is the live scan length. It stays at the DECLARED count while
    // the lot-derived pass below asks "is this lot's ground already flat?", so
    // that answer can never be contaminated by a lot this same pass just added
    // (which would make the result depend on lot iteration order).
    let gradedN = gradedRegs.length;
    let lotsGated = 0, lotsSeen = 0;
    // 1 = untouched country, 0 = graded flat under (and one cell around) a
    // built surface. Allocation-free; the loops are the same ones the old
    // boolean form already walked, now with a Chebyshev pre-reject in front.
    let BG_IX = null;
    function builtGate(x, z) {
      if (CFG.TERRAIN_FLATTEN_UNDER_BUILT === false) {
        return (insideAuthoredSurface(x, z, 8) || insideTerrainGrade(x, z, 8)) ? 0 : 1;
      }
      let g = 1;
      const annex = city.annex;
      if (annex && Number.isFinite(annex.cx) && Number.isFinite(annex.cz) && Number.isFinite(annex.radius)) {
        const t = builtBandGate(Math.hypot(x - annex.cx, z - annex.cz) - (annex.radius + 2));
        if (t <= 0) return 0;
        if (t < g) g = t;
      }
      // the two rect lists grow while the build runs: re-file when they did
      if (!BG_IX || BG_IX.nA !== authoredSurfaceBounds.length || BG_IX.nG !== gradedN) {
        BG_IX = {
          nA: authoredSurfaceBounds.length, nG: gradedN,
          A: gridIndex(authoredSurfaceBounds.length, function (i) { const b = authoredSurfaceBounds[i]; return [b.minX, b.maxX, b.minZ, b.maxZ]; }, BUILT_REACH + 1),
          G: gridIndex(gradedN, function (i) { const r = gradedRegs[i]; return r.circle ? [r.cx - r.rad, r.cx + r.rad, r.cz - r.rad, r.cz + r.rad] : [r.minX, r.maxX, r.minZ, r.maxZ]; }, BUILT_REACH + 1),
        };
      }
      const LA = BG_IX.A.list(x, z), LG = BG_IX.G.list(x, z);
      for (let ia = 0; ia < LA.length; ia++) {
        const b = authoredSurfaceBounds[LA[ia]];
        // Chebyshev pre-reject first (four compares, no arithmetic) — the same
        // shape highwayNetReliefGate uses, and the reason this gate is
        // affordable inside a 103k-vertex build loop.
        if (x < b.minX - BUILT_REACH || x > b.maxX + BUILT_REACH ||
            z < b.minZ - BUILT_REACH || z > b.maxZ + BUILT_REACH) continue;
        const t = builtBandGate(outsideRectDist(x, z, b.minX, b.maxX, b.minZ, b.maxZ));
        if (t <= 0) return 0;
        if (t < g) g = t;
      }
      for (let ig = 0; ig < LG.length; ig++) {
        const r = gradedRegs[LG[ig]];
        let t;
        if (r.circle) {
          const dx = x - r.cx, dz = z - r.cz, rr = r.rad + BUILT_REACH;
          if (dx * dx + dz * dz > rr * rr) continue;
          t = builtBandGate(Math.sqrt(dx * dx + dz * dz) - r.rad);
        } else {
          if (x < r.minX - BUILT_REACH || x > r.maxX + BUILT_REACH ||
              z < r.minZ - BUILT_REACH || z > r.maxZ + BUILT_REACH) continue;
          t = builtBandGate(outsideRectDist(x, z, r.minX, r.maxX, r.minZ, r.maxZ));
        }
        if (t <= 0) return 0;
        if (t < g) g = t;
      }
      if (dgLive) {
        const t = derivedGate(x, z);
        if (t <= 0) return 0;
        if (t < g) g = t;
      }
      return g;
    }

    /* ---- BUILT GROUND, DERIVED (TERRAIN_BUILT_FROM_LOTS) ------------------
       OWNER, after the first pass shipped: "there's STILL green ground
       overlapping the stadium and many roadways."

       He was right, and the reason is the same one that made `ungated` read 0
       while a stadium stood in a hill: the gate was fed ONLY by things that
       opted in. Three registries the whole game already writes to had never
       been asked where the built world is —

         • city.lots      every building (world.js's mainland grid, and
                          towngen.js's towns, which push into the arena's
                          `A.lots`).
         • city.roads     ~198 axis-aligned segments, each carrying
                          {x, z, vertical, len, w}: a ready-made rect apiece.
                          A ROAD IS THE MOST BUILT SURFACE THERE IS.
         • CBZ.platforms  every authored walkable DECK, with its real top
                          height. This is what covers the stadium without
                          hard-coding a stadium: arena_venue.js pushes one
                          record per deck row, so the bowl publishes its own
                          extent (as do the causeway decks, bunkers, marina).
                          Trees and scatter never push platforms, which is
                          exactly why this is the right registry and
                          CBZ.colliders is not.

       COST CONTROL, because this is inside a 103k-vertex loop. Everything
       derived goes into ONE fixed 128 m grid, and a rect is CLIPPED into every
       cell it spans (never stamped whole into the cell of its centre), so a
       cell's union can never leave that cell. A query therefore only has to
       look at the cells within BUILT_REACH — a (2*DG_RAD+1)^2 = 5x5 = 25-entry
       Uint8 scan, most of it empty, INDEPENDENT of how many roads or platforms
       exist. That is a bounded ~25 byte-reads per vertex on top of the ~20
       rect tests already there; it does not scale with the world.

       Every source is pre-filtered by `alreadyFlat`, so a lot on a town pad, a
       street on the mainland slab and a highway the road-network gate already
       flattens contribute NOTHING. What survives is precisely the built things
       standing on raw country — which is the bug.
    ---------------------------------------------------------------------- */
    const DG_CELL = 128;
    const DG_RAD = Math.max(1, Math.ceil(BUILT_REACH / DG_CELL));
    const dgNX = Math.max(1, Math.ceil(W / DG_CELL) + 1), dgNZ = Math.max(1, Math.ceil(D / DG_CELL) + 1);
    const dgHas = new Uint8Array(dgNX * dgNZ);
    const dgBox = new Float32Array(dgNX * dgNZ * 4);
    let dgLive = false, dgCells = 0;
    let builtFromLots = 0, builtFromRoads = 0, builtFromVenues = 0;
    function dgStamp(x0, x1, z0, z1) {
      if (!(x1 > x0)) { const m = (x0 + x1) * 0.5; x0 = m - 0.5; x1 = m + 0.5; }
      if (!(z1 > z0)) { const m = (z0 + z1) * 0.5; z0 = m - 0.5; z1 = m + 0.5; }
      let i0 = Math.floor((x0 - minX) / DG_CELL), i1 = Math.floor((x1 - minX) / DG_CELL);
      let j0 = Math.floor((z0 - minZ) / DG_CELL), j1 = Math.floor((z1 - minZ) / DG_CELL);
      if (i1 < 0 || j1 < 0 || i0 >= dgNX || j0 >= dgNZ) return;
      if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
      if (i1 >= dgNX) i1 = dgNX - 1; if (j1 >= dgNZ) j1 = dgNZ - 1;
      for (let j = j0; j <= j1; j++) {
        const cz0 = minZ + j * DG_CELL, cz1 = cz0 + DG_CELL;
        const a0 = z0 > cz0 ? z0 : cz0, a1 = z1 < cz1 ? z1 : cz1;
        for (let i = i0; i <= i1; i++) {
          const cx0 = minX + i * DG_CELL, cx1 = cx0 + DG_CELL;
          const b0 = x0 > cx0 ? x0 : cx0, b1 = x1 < cx1 ? x1 : cx1;
          const k = j * dgNX + i, o = k * 4;
          if (!dgHas[k]) { dgHas[k] = 1; dgCells++; dgBox[o] = b0; dgBox[o + 1] = b1; dgBox[o + 2] = a0; dgBox[o + 3] = a1; }
          else {
            if (b0 < dgBox[o]) dgBox[o] = b0;
            if (b1 > dgBox[o + 1]) dgBox[o + 1] = b1;
            if (a0 < dgBox[o + 2]) dgBox[o + 2] = a0;
            if (a1 > dgBox[o + 3]) dgBox[o + 3] = a1;
          }
        }
      }
    }
    function derivedGate(x, z) {
      let ix = Math.floor((x - minX) / DG_CELL), iz = Math.floor((z - minZ) / DG_CELL);
      let i0 = ix - DG_RAD, i1 = ix + DG_RAD, j0 = iz - DG_RAD, j1 = iz + DG_RAD;
      if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
      if (i1 >= dgNX) i1 = dgNX - 1; if (j1 >= dgNZ) j1 = dgNZ - 1;
      let g = 1;
      for (let j = j0; j <= j1; j++) {
        const row = j * dgNX;
        for (let i = i0; i <= i1; i++) {
          const k = row + i;
          if (!dgHas[k]) continue;
          const o = k * 4;
          const t = builtBandGate(outsideRectDist(x, z, dgBox[o], dgBox[o + 1], dgBox[o + 2], dgBox[o + 3]));
          if (t <= 0) return 0;
          if (t < g) g = t;
        }
      }
      return g;
    }
    // "Is this point's ground ALREADY flat?" — the declared gate, plus the two
    // other corridor gates countryHeightAt multiplies in below. Composing them
    // here is what stops the highway network (kilometres of segments that
    // highwayNetReliefGate already zeroes) from filling the grid for nothing.
    function alreadyFlat(x, z) {
      if (builtGate(x, z) <= 0) return true;                       // dgLive is false here
      if (CBZ.highwayNetReliefGate && CBZ.highwayNetReliefGate(x, z) <= 0) return true;
      return false;
    }
    if (CFG.TERRAIN_BUILT_FROM_LOTS !== false && CFG.TERRAIN_FLATTEN_UNDER_BUILT !== false) {
      // --- buildings -----------------------------------------------------
      const lots = Array.isArray(city.lots) ? city.lots : [];
      for (let i = 0; i < lots.length; i++) {
        const L = lots[i];
        if (!L || !Number.isFinite(L.cx) || !Number.isFinite(L.cz)) continue;
        lotsSeen++;
        if (alreadyFlat(L.cx, L.cz)) continue;
        const hw = Math.max(1, (Number.isFinite(L.w) ? L.w : 0) * 0.5);
        const hd = Math.max(1, (Number.isFinite(L.d) ? L.d : 0) * 0.5);
        dgStamp(L.cx - hw, L.cx + hw, L.cz - hd, L.cz + hd);
        builtFromLots++;
      }
      // --- roads ---------------------------------------------------------
      // Walked in ~64 m steps rather than stamped whole: a 900 m rural link is
      // usually flat where it crosses a town pad and NOT flat in between, and
      // stepping is what lets the grid hold only the parts that are actually
      // owed. `w` is the full deck width; +2.5 m of shoulder each side keeps the
      // straddling plate triangle at the kerb reading zero, which is the entire
      // point of the distance gate.
      const roads = Array.isArray(city.roads) ? city.roads : [];
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.z)) continue;
        const len = Math.max(0, +r.len || 0);
        const half = (Math.max(4, +r.w || 8) * 0.5) + 2.5;
        const steps = Math.max(1, Math.ceil(len / 64));
        const seg = len / steps;
        for (let s = 0; s < steps; s++) {
          const off = -len / 2 + (s + 0.5) * seg;
          const px = r.vertical ? r.x : r.x + off;
          const pz = r.vertical ? r.z + off : r.z;
          if (alreadyFlat(px, pz)) continue;
          if (r.vertical) dgStamp(px - half, px + half, pz - seg / 2, pz + seg / 2);
          else dgStamp(px - seg / 2, px + seg / 2, pz - half, pz + half);
          builtFromRoads++;
        }
      }
      // --- venues / decks ------------------------------------------------
      // The stadium is not a lot and never will be. It is ~160 platform records
      // (one per deck row per side) published by arena_venue.js's own build, so
      // its footprint comes from the venue itself and no coordinate is repeated
      // here. Same for causeway decks, bunker roofs and the marina.
      const plats = Array.isArray(CBZ.platforms) ? CBZ.platforms : [];
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (!p || ![p.minX, p.maxX, p.minZ, p.maxZ].every(Number.isFinite)) continue;
        const px = (p.minX + p.maxX) * 0.5, pz = (p.minZ + p.maxZ) * 0.5;
        if (alreadyFlat(px, pz)) continue;
        dgStamp(p.minX - 2, p.maxX + 2, p.minZ - 2, p.maxZ + 2);
        builtFromVenues++;
      }
    }
    lotsGated = builtFromLots;
    gradedN = gradedRegs.length;
    dgLive = dgCells > 0;      // the gate now sees the derived grid too

    /* ==================================================================
       THE LANDFORM (owner, 2026-09-29: "make the terrain realer").

       WHAT WAS WRONG, measured on a 250 m sweep of the shipped world: the
       whole inhabited core (x -5000..6000, z -4500..4700) sat on 0-10 m and
       the only relief was a ring at the plate edge. Two laws did that on
       purpose — a "rim law" that kept the interior at a fifth of the swell,
       and a 23 m ceiling written to stay under the terrain audit's 25 m
       "mountain" line — and between them the country was a tabletop with a
       lip. Real land is organised by what made it: uplands and plains at the
       scale of the country, valleys where water runs, a range that rises out
       of foothills, and people who built on the flat land by the water.

       So the relief is now composed from THREE questions per point, and the
       third is the one that makes the others safe:

         1. WHAT LANDFORM IS HERE. A continent-scale upland field (5.6 km +
            2.3 km, domain-warped) sorts the country into plains (4-14 m of
            rolling ground) and uplands (+16..72 m, ridged), over the same
            eroded hill octaves as before. Near the Greater Mercy Range the
            land rises into FOOTHILLS (up to +58 m within ~2.8 km), so the
            range stands on its own apron instead of a flat floor.
         2. WHERE THE WATER IS. Land falls toward every river and lake over
            ~1.2 km (the Kings River, its outlet, the Mercy River run in real
            valleys), and toward the sea over a coast ramp that varies from a
            140 m bluff to a 520 m lowland.
         3. HOW FAR TO THE NEAREST BUILT THING. Every road, highway, causeway,
            every lot, pad, town, metro and compound is
            rasterised into three distance fields (48 m cells, one chamfer
            pass each). The land is a PLAIN round what people built — full
            relief only ~900 m from a place and ~380 m from a road — so towns
            sit in the flat, roads run along the low ground, and nothing built
            ever meets a slope. The old gates (built/lots, highway corridors,
            frontier) still run last and still zero the ground under all of
            it; this envelope is what stops them from having to dig trenches.

       The same distance fields drive land use below (fields ring the towns,
       hedgerows follow the field grid) — ONE question, asked once.

       Determinism: noise2/hash only; the fields are rasterised from records
       in registration order and the chamfer is order-independent.
       Cost: 3 x ~122k-cell fields (48 m) + two chamfer passes each; the per-
       vertex composition adds ~6 noise2 taps and three bilinear reads.
    ================================================================== */
    const LF = 48;
    const lfNX = Math.max(2, Math.ceil(W / LF) + 1), lfNZ = Math.max(2, Math.ceil(D / LF) + 1);
    const LF_BIG = 1e7;
    const lfT0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
    const fRoad = new Float32Array(lfNX * lfNZ).fill(LF_BIG);    // roads, highways, decks
    const fPlace = new Float32Array(lfNX * lfNZ).fill(LF_BIG);   // anything built or graded
    const fTown = new Float32Array(lfNX * lfNZ).fill(LF_BIG);    // where people live (lots, towns, metros)
    function lfRect(F, x0, x1, z0, z1) {
      if (!(x1 >= x0) || !(z1 >= z0)) return;
      let i0 = Math.floor((x0 - minX) / LF) - 1, i1 = Math.ceil((x1 - minX) / LF) + 1;
      let j0 = Math.floor((z0 - minZ) / LF) - 1, j1 = Math.ceil((z1 - minZ) / LF) + 1;
      if (i1 < 0 || j1 < 0 || i0 >= lfNX || j0 >= lfNZ) return;
      if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
      if (i1 >= lfNX) i1 = lfNX - 1; if (j1 >= lfNZ) j1 = lfNZ - 1;
      for (let j = j0; j <= j1; j++) {
        const pz = minZ + j * LF, row = j * lfNX;
        for (let i = i0; i <= i1; i++) {
          const d = outsideRectDist(minX + i * LF, pz, x0, x1, z0, z1);
          if (d < F[row + i]) F[row + i] = d;
        }
      }
    }
    function lfCircle(F, cx, cz, r) { lfRect(F, cx - r, cx + r, cz - r, cz + r); }  // a disc's box: conservative (flatter), never steeper
    function lfSeg(F, ax, az, bx, bz, half) {
      const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
      if (!(L2 > 0)) { lfRect(F, ax - half, ax + half, az - half, az + half); return; }
      const m = half + LF * 1.5;
      let i0 = Math.floor((Math.min(ax, bx) - m - minX) / LF), i1 = Math.ceil((Math.max(ax, bx) + m - minX) / LF);
      let j0 = Math.floor((Math.min(az, bz) - m - minZ) / LF), j1 = Math.ceil((Math.max(az, bz) + m - minZ) / LF);
      if (i1 < 0 || j1 < 0 || i0 >= lfNX || j0 >= lfNZ) return;
      if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
      if (i1 >= lfNX) i1 = lfNX - 1; if (j1 >= lfNZ) j1 = lfNZ - 1;
      for (let j = j0; j <= j1; j++) {
        const pz = minZ + j * LF, row = j * lfNX;
        for (let i = i0; i <= i1; i++) {
          const px = minX + i * LF;
          let t = ((px - ax) * vx + (pz - az) * vz) / L2;
          t = t < 0 ? 0 : (t > 1 ? 1 : t);
          const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
          const d2 = dx * dx + dz * dz;
          if (d2 > m * m) continue;
          const d = Math.sqrt(d2) - half;
          const v = d > 0 ? d : 0;
          if (v < F[row + i]) F[row + i] = v;
        }
      }
    }
    // 3x3 chamfer (1, sqrt2) in metres: two passes, ~8% worst-case overestimate,
    // which only ever makes the plain round a place slightly wider.
    function lfChamfer(F) {
      const a = LF, b = LF * 1.41421356;
      for (let j = 0; j < lfNZ; j++) {
        const row = j * lfNX;
        for (let i = 0; i < lfNX; i++) {
          const k = row + i; let v = F[k];
          if (i > 0 && F[k - 1] + a < v) v = F[k - 1] + a;
          if (j > 0) {
            const u = k - lfNX;
            if (F[u] + a < v) v = F[u] + a;
            if (i > 0 && F[u - 1] + b < v) v = F[u - 1] + b;
            if (i + 1 < lfNX && F[u + 1] + b < v) v = F[u + 1] + b;
          }
          F[k] = v;
        }
      }
      for (let j = lfNZ - 1; j >= 0; j--) {
        const row = j * lfNX;
        for (let i = lfNX - 1; i >= 0; i--) {
          const k = row + i; let v = F[k];
          if (i + 1 < lfNX && F[k + 1] + a < v) v = F[k + 1] + a;
          if (j + 1 < lfNZ) {
            const u = k + lfNX;
            if (F[u] + a < v) v = F[u] + a;
            if (i + 1 < lfNX && F[u + 1] + b < v) v = F[u + 1] + b;
            if (i > 0 && F[u - 1] + b < v) v = F[u - 1] + b;
          }
          F[k] = v;
        }
      }
    }
    function lfAt(F, x, z) {
      let fx = (x - minX) / LF, fz = (z - minZ) / LF;
      if (fx < 0) fx = 0; if (fz < 0) fz = 0;
      if (fx > lfNX - 1.001) fx = lfNX - 1.001; if (fz > lfNZ - 1.001) fz = lfNZ - 1.001;
      const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * lfNX + i;
      const a = F[k] + (F[k + 1] - F[k]) * tx, c = F[k + lfNX] + (F[k + lfNX + 1] - F[k + lfNX]) * tx;
      return a + (c - a) * tz;
    }
    const TOWN_SURF = /mini-city|country-settlement|town-street|mainland-city/i;
    (function seedLandform() {
      // ---- roads: every record, every deck, every highway corridor
      const rds = Array.isArray(city.roads) ? city.roads : [];
      for (let i = 0; i < rds.length; i++) {
        const r = rds[i];
        if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.z)) continue;
        // (a network route is in by its own centreline below: its leg records
        // run on past a curve's tangent to the corner the deck does not take,
        // and a bend's two graph-only records are not on the ground at all)
        if (r.route && (r.bendLink || r.deckLo != null)) {
          if (r.bendLink) continue;
          const hw2 = Math.max(4, +r.w || 8) / 2 + 3;
          if (r.vertical) lfRect(fRoad, r.x - hw2, r.x + hw2, r.deckLo, r.deckHi);
          else lfRect(fRoad, r.deckLo, r.deckHi, r.z - hw2, r.z + hw2);
          continue;
        }
        const hl = Math.max(0, +r.len || 0) / 2, hw = Math.max(4, +r.w || 8) / 2 + 3;
        if (r.vertical) lfRect(fRoad, r.x - hw, r.x + hw, r.z - hl, r.z + hl);
        else lfRect(fRoad, r.x - hl, r.x + hl, r.z - hw, r.z + hw);
      }
      for (let i = 0; i < regs.length; i++) {
        const r = regs[i];
        if (!r || r.underlay || !isLinkReg(r)) continue;
        if (r.kind === "circle") lfCircle(fRoad, r.cx, r.cz, r.r + (r.pad || 0));
        else if ([r.minX, r.maxX, r.minZ, r.maxZ].every(Number.isFinite)) lfRect(fRoad, r.minX, r.maxX, r.minZ, r.maxZ);
      }
      const cor = CBZ.highwayNetCorridors ? CBZ.highwayNetCorridors() : null;
      if (cor) for (let i = 0; i < cor.length; i++) {
        const c = cor[i];
        if (c && [c.x0, c.z0, c.x1, c.z1].every(Number.isFinite)) lfSeg(fRoad, c.x0, c.z0, c.x1, c.z1, (+c.half || 15) + 8);
      }
      // ---- places: every authored floor, graded pad, declared footprint, region, lot, deck
      // MOUNT MERCY'S RECT. Its massif is a sparse mesh standing on this
      // plate, and the plate is its valley: it lies flat across the rect to
      // meet the massif's zero-height foot, and the land only rises off it
      // the way it rises off a road (a road-width ramp). Read from the
      // published bounds, not from the mesh: on a phone the mesh streams in
      // long after the plate is laid.
      const MB = CBZ.mtnMercyBounds;
      if (MB) lfRect(fRoad, MB.minX, MB.maxX, MB.minZ, MB.maxZ);
      for (let i = 0; i < authoredSurfaceBounds.length; i++) {
        const b = authoredSurfaceBounds[i];
        lfRect(fPlace, b.minX, b.maxX, b.minZ, b.maxZ);
        if (TOWN_SURF.test(b.name || "")) lfRect(fTown, b.minX, b.maxX, b.minZ, b.maxZ);
      }
      for (let i = 0; i < gradedRegs.length; i++) {
        const r = gradedRegs[i];
        if (r.circle) lfCircle(fPlace, r.cx, r.cz, r.rad);
        else lfRect(fPlace, r.minX, r.maxX, r.minZ, r.maxZ);
      }
      for (let i = 0; i < regs.length; i++) {
        const r = regs[i];
        if (!r || r.underlay || isLinkReg(r) || r.biome === "snow" || r.biome === "wilds") continue;
        const F = fPlace;
        if (r.kind === "circle") { if ([r.cx, r.cz, r.r].every(Number.isFinite)) lfCircle(F, r.cx, r.cz, r.r + (r.pad || 0)); continue; }
        if (![r.minX, r.maxX, r.minZ, r.maxZ].every(Number.isFinite)) continue;
        lfRect(F, r.minX, r.maxX, r.minZ, r.maxZ);
        // (a village has no town floor to name it a town: its region says so,
        // or the crop fields ran in under its huts)
        if (r.metro || r.settlement) lfRect(fTown, r.minX, r.maxX, r.minZ, r.maxZ);
      }
      const an = city.annex;
      if (an && [an.cx, an.cz, an.radius].every(Number.isFinite)) { lfCircle(fPlace, an.cx, an.cz, an.radius); lfCircle(fTown, an.cx, an.cz, an.radius); }
      if (isFinite(city.minX)) { lfRect(fPlace, city.minX, city.maxX, city.minZ, city.maxZ); lfRect(fTown, city.minX, city.maxX, city.minZ, city.maxZ); }
      const lots = Array.isArray(city.lots) ? city.lots : [];
      for (let i = 0; i < lots.length; i++) {
        const L = lots[i];
        if (!L || !Number.isFinite(L.cx) || !Number.isFinite(L.cz)) continue;
        const hw = Math.max(1, (+L.w || 0) * 0.5), hd = Math.max(1, (+L.d || 0) * 0.5);
        lfRect(fPlace, L.cx - hw, L.cx + hw, L.cz - hd, L.cz + hd);
        lfRect(fTown, L.cx - hw, L.cx + hw, L.cz - hd, L.cz + hd);
      }
      const plats = Array.isArray(CBZ.platforms) ? CBZ.platforms : [];
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (p && [p.minX, p.maxX, p.minZ, p.maxZ].every(Number.isFinite)) lfRect(fPlace, p.minX, p.maxX, p.minZ, p.maxZ);
      }
      lfChamfer(fRoad); lfChamfer(fPlace); lfChamfer(fTown);
    })();
    const landformMs = (typeof performance !== "undefined" && performance.now) ? performance.now() - lfT0 : 0;
    // ---- the Greater Mercy Range's footprint (biome_snow.js publishes it, dial-mapped)
    const GMB = CBZ.mtnGreatBounds || null;
    const FOOT_REACH = 2800, FOOT_LIFT = 58;
    const RELIEF_CAP = 92;           // soft ceiling: uplands top out in the 80s
    // 0..1 how far from anything built the land is free to rise
    function freedomAt(x, z) {
      const eR = smooth01((lfAt(fRoad, x, z) - 20) / 360);
      if (eR <= 0) return 0;
      const eP = smooth01((lfAt(fPlace, x, z) - 30) / 880);
      return eR < eP ? eR : eP;
    }
    CBZ.countryFreedomAt = freedomAt;
    CBZ.countryTownDistAt = function (x, z) { return lfAt(fTown, x, z); };
    CBZ.countryRoadDistAt = function (x, z) { return lfAt(fRoad, x, z); };
    /* THE COUNTRY'S SHAPE IS THE PLAN'S (world/worldplan.js), read once per
       point and shared by the relief and the land use. It used to be a 5.6 km
       noise field that put an upland wherever the hash fell: hills with no
       range behind them, fields on any flat patch near a town. The plan says
       where the Mercy Range runs and where its passes are, which ground is
       valley floor, which is the dry basin and which is the wet wooded
       north-west; noise only keeps a planned edge from being a ruled curve
       (the query is domain-warped 350 m) and gives the ground its small
       scale. Memoised on the exact point: the plate loop asks the land use
       and then the relief at the same vertex.
         upl   0..1 upland: the foothill apron and the wooded hills
         rng   metres the range itself lifts the land here (0 off it)
         alp   0..1 how far up the mountain proper (rock, then snow)
         farm / des / wood   0..1 valley floor, basin, forest country        */
    const _mac = { x: NaN, z: NaN, wx: 0, wz: 0, upl: 0, rng: 0, alp: 0, farm: 0, des: 0, wood: 0 };
    function macroAt(x, z) {
      if (x === _mac.x && z === _mac.z) return _mac;
      const wx = x + (noise2(x + 211, z - 977, 2400, 8950) - 0.5) * 700;
      const wz = z + (noise2(x - 613, z + 419, 2400, 8951) - 0.5) * 700;
      const R = PLAN.reliefAt(wx, wz);
      const rng = R.h, alp = R.alp, foot = R.foot;
      const farm = PLAN.coverAt(wx, wz, "farmland"), des = PLAN.coverAt(wx, wz, "desert"), wood = PLAN.coverAt(wx, wz, "forest");
      const n = noise2(wx, wz, 2300, 8953);
      let upl = foot > wood * (0.30 + 0.55 * n) ? foot : wood * (0.30 + 0.55 * n);
      upl *= (1 - 0.85 * farm) * (1 - 0.8 * des);
      _mac.x = x; _mac.z = z; _mac.wx = wx; _mac.wz = wz;
      _mac.upl = smooth01(upl); _mac.rng = rng; _mac.alp = alp; _mac.farm = farm; _mac.des = des; _mac.wood = wood;
      return _mac;
    }
    function uplandAt(x, z) { return macroAt(x, z).upl; }
    CBZ.countryMacroAt = macroAt;
    // the raw landform, ungated: {h, rng, upl, hills}
    const _lf = { h: 0, rng: 0, upl: 0, hills: 0 };
    function landformAt(x, z) {
      const n = (CFG.CONTINENT_RELIEF_EROSION === false)
        ? countryFbm(x + 1400, z - 900)
        : countryErodedHills(x + 1400, z - 900);
      let hills = n + 0.5; hills = hills < 0 ? 0 : (hills > 1 ? 1 : hills);
      const M = macroAt(x, z), wx = M.wx, wz = M.wz, upl = M.upl;
      const rg = 1 - Math.abs(2 * noise2(wx + 700, wz - 300, 760, 8954) - 1);
      // valley floors and the basin lie flatter than open country (the dunes
      // are the desert's own floor, city/biome_desert.js, not this field)
      const roll = 1 - 0.6 * M.farm - 0.45 * M.des;
      let h = (2 + 12 * hills) * (roll < 0.3 ? 0.3 : roll) + upl * (16 + 40 * rg * rg + 16 * hills);
      if (GMB) {
        const dOut = outsideRectDist(x, z, GMB.minX, GMB.maxX, GMB.minZ, GMB.maxZ);
        if (dOut < FOOT_REACH) {
          const f = 1 - smooth01(dOut / FOOT_REACH);
          h += FOOT_LIFT * f * (0.7 + 0.3 * hills);
        }
      }
      // the range: the plan's lift, broken into ridges and spurs
      const rg2 = 1 - Math.abs(2 * noise2(wx - 300, wz + 900, 520, 8957) - 1);
      _lf.rng = M.rng > 0 ? M.rng * (0.60 + 0.30 * rg2 * rg2 + 0.18 * hills) : 0;
      _lf.h = h; _lf.upl = upl; _lf.hills = hills;
      return _lf;
    }

    function countryHeightAt(x, z) {
      if (CFG.CONTINENT_RELIEF_V1 === false) return 0;
      if (x < minX || x > maxX || z < minZ || z > maxZ) return 0;
      const built = builtGate(x, z);
      if (built <= 0) return 0;
      const free = freedomAt(x, z);
      if (free <= 0) return 0;
      // ONE inland-water query serves both the shore and the valley term
      const inland = inlandWaterField(x, z);
      const shore = COAST ? shoreFieldWith(x, z, inland) : 100;
      if (shore <= 38) return 0;
      // the coast ramp varies along the shore: a 140 m bluff here, a 520 m
      // lowland there — never the same ruled bank all the way round
      const coastFade = smooth01((shore - 38) / (140 + 380 * noise2(x, z, 1900, 8956)));
      const L = landformAt(x, z);
      // valleys: the land falls toward every river and lake over ~1.2 km
      const valley = 0.28 + 0.72 * smooth01((inland - 60) / 1200);
      let h = L.h * valley * coastFade * free;
      h = RELIEF_CAP * Math.tanh(h / RELIEF_CAP);
      // the range stands above that ceiling (the ceiling is for hill country).
      // A road through a pass still lies flat: `free` is 0 beside it.
      if (L.rng > 0) h += L.rng * (0.45 + 0.55 * valley) * coastFade * free;
      // Same cut for the highway NETWORK (city/highwaynet.js): relief flattens
      // under every route corridor so the flat decks never hover over hills.
      if (CBZ.highwayNetReliefGate) h *= CBZ.highwayNetReliefGate(x, z);
      // …and the same cut under every BUILT surface (lots, aprons, town
      // floors, graded pads). Applied last with the other two gates so all
      // three are the same kind of thing: a multiplier that only removes.
      h *= built;
      return Math.max(0, h);
    }
    function smooth01(v) { v = v < 0 ? 0 : (v > 1 ? 1 : v); return v * v * (3 - 2 * v); }
    CBZ.countryTerrainHeightAt = countryHeightAt;
    // The ONE height every country consumer reads. It starts as the analytic
    // field (nothing has built the plate yet) and is swapped for the plate's
    // own interpolated grid the moment that grid exists — see
    // TERRAIN_PHYSICS_MATCH below. Degrade-safe: if the plate build ever bails,
    // this stays the analytic field and the world is exactly what it was.
    let reliefAt = countryHeightAt;
    let reliefRec = null;
    if (CBZ.registerCityGroundHeight) {
      reliefRec = CBZ.registerCityGroundHeight(function (x, z) { return reliefAt(x, z); },
        { name: "Backcountry relief", biome: "wilds" });
    }

    // Publish the exact coast oracle used by the rendered continent.  The
    // navigation map samples this instead of inventing rounded rectangles or
    // drawing the underlay registry bands as enormous roads.  One coastline
    // now owns world geometry, swimming and cartography.
    city.mapTerrain = {
      bounds: { minX, maxX, minZ, maxZ },
      shoreAt: COAST ? shoreField : function () { return 1; },
      waterBodies: waterBodies,
      inlandWaterAt: function (x, z) { return inlandWaterField(x, z) < 0; },
    };

    yield;
    // ---- the ground plate: one draw call, vertex-coloured country ---------
    // With COAST on the grid is denser (the rim needs resolution) and the
    // outer band slopes through sand into carved seabed under the sea plane.
    // A 160-cell plate left 20-35m shoreline triangles in this world. Those
    // triangles visibly sliced through the animated sea as large green/tan
    // checker patches from aircraft. The denser coast remains one draw call
    // and is tiny beside the city geometry budget.
    // ONE segment count, declared above with the built-ground gate (which sizes
    // its flat band from the plate CELL and so must not be able to disagree
    // with it). PLATE_SEG is that number.
    const SEG = PLATE_SEG;
    const geo = new THREE.PlaneGeometry(W, D, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    // Keep country unmistakably terrestrial through flight-distance fog.
    // The former pale cyan-leaning greens converged on the sea colour and
    // made correctly grounded trees read as if they were floating in water.
    // THESE ARE sRGB DISPLAY COLOURS, decoded to linear albedo once the
    // whole plate is painted (CONTINENT_LINEAR_ALBEDO below). They used to
    // reach the lights undecoded — a meadow
    // reflecting 45% green, sand 86% — and the whole backcountry came out
    // one pale mint (214,230,201) from the air: "the ground from far away
    // just looks like boring green". Picked so the decoded reflectance is a
    // real one (meadow ~0.08/0.12/0.04, straw ~0.22/0.18/0.09, sand ~0.5).
    const cGrass = new THREE.Color(0x56683a), cDry = new THREE.Color(0x857a57);
    const cDirt = new THREE.Color(0x6f5d4a), cScrub = new THREE.Color(0x565d40);
    const cLush = new THREE.Color(0x40613a);                 // moist shore band
    const cSand = new THREE.Color(0xc4b08a), cWet = new THREE.Color(0x9c8a66);
    const cBed = new THREE.Color(0x8a8a6b);                  // submerged seabed
    // LAND USE seen from the air: woodland floor under the forest's own
    // stands (forestlook's stand mask, so the dark ground is where the trees
    // are), and farm country as a mosaic of parcels, each its own crop
    const cWood = new THREE.Color(0x3a4530);
    const CROPS = [0x455d31, 0x59693f, 0x8c7f59, 0x7f765d, 0x54493c, 0x61654b, 0x4d6434, 0x9c9345].map(function (h) { return new THREE.Color(h); });
    const FLOOK_N = CBZ.forestLook && CBZ.forestLook.noise;
    const hsh = CBZ.hash01 || function () { return 0.5; };
    // FARM COUNTRY RINGS THE PLACES PEOPLE LIVE (owner: "farmland is one
    // square far from any town; towns end abruptly at the country"). The
    // field weight used to be a 1.4 km noise blob that could fall anywhere;
    // it is now a ring round every town, metro and lot (the town distance
    // field above): fields start just past the last building and run out
    // 1.2-2.3 km later into rough grazing and wood. Fields keep to the flat:
    // they give way on uplands and steep ground (the landform's upland
    // term) and on the plains beside rivers they run right to the bank.
    /* FIELDS ARE LAID OUT BY FARMS, NOT BY A RULER. The parcels were one
       190 m square grid over the whole country, every edge north-south or
       east-west: from the air a 14 km checkerboard of identical squares.
       Now the country is dealt into FARMS (a jittered 1.5 km lattice, each
       farm the land nearest its steading) and each farm lays its own fields:
       one bearing for the whole farm (a third square to the roads, the rest
       turned up to 34 degrees, half of them running the other way), strips
       of its own width across that bearing, and along each strip fields of
       their own length, staggered from strip to strip. Where two farms meet
       their fields meet at an angle, the way a patchwork does. fieldParcel()
       is the one answer: the crop of the field at (x, z) and how far (x, z)
       is from its nearest field edge; the ground paints the first and the
       hedgerows (below) are planted on the second. */
    const FARM_CELL = 1500;
    // farm (i, j): its steading, its bearing and its strip width
    function farmOf(i, j, o) {
      o.i = i; o.j = j;
      o.x = (i + 0.12 + 0.76 * hsh(i, j, 8870)) * FARM_CELL;
      o.z = (j + 0.12 + 0.76 * hsh(i, j, 8871)) * FARM_CELL;
      const hA = hsh(i, j, 8872);
      const ang = (hA < 0.3 ? 0 : (hA - 0.65) * 1.7) + (hsh(i, j, 8873) < 0.5 ? Math.PI / 2 : 0);
      o.ca = Math.cos(ang); o.sa = Math.sin(ang);
      o.B = 150 + 120 * hsh(i, j, 8874);
      return o;
    }
    // strip `row` of farm F: its key, field length and stagger
    function stripOf(F, row, o) {
      o.rk = row * 7.3 + F.i * 101.1; o.sk = F.j * 53.7;
      o.A = 260 + 320 * hsh(o.rk, o.sk, 8875);
      o.off = hsh(o.rk, o.sk, 8876) * o.A;
      return o;
    }
    // the farm whose land (x, z) is: the nearest steading
    const _farmA = {}, _farmT = {}, _strip = {};
    function farmAt(x, z) {
      const gi = Math.floor(x / FARM_CELL), gj = Math.floor(z / FARM_CELL);
      let b1 = Infinity, b2 = Infinity, bi = 0, bj = 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        farmOf(gi + di, gj + dj, _farmT);
        const d = (x - _farmT.x) * (x - _farmT.x) + (z - _farmT.z) * (z - _farmT.z);
        if (d < b1) { b2 = b1; b1 = d; bi = gi + di; bj = gj + dj; } else if (d < b2) b2 = d;
      }
      farmOf(bi, bj, _farmA);
      _farmA.edge = (Math.sqrt(b2) - Math.sqrt(b1)) * 0.5;      // to the farm's boundary
      return _farmA;
    }
    const _fp = { crop: 0, shade: 1, edge: 0 };
    function fieldParcel(x, z) {
      const F = farmAt(x, z);
      const dx = x - F.x, dz = z - F.z;
      const u = dx * F.ca + dz * F.sa, v = -dx * F.sa + dz * F.ca;
      const row = Math.floor(v / F.B), S = stripOf(F, row, _strip);
      const col = Math.floor((u + S.off) / S.A);
      const fv = v - row * F.B, fu = u + S.off - col * S.A;
      _fp.edge = Math.min(fv, F.B - fv, fu, S.A - fu, F.edge);
      const k = hsh(col * 3.1 + S.rk, row * 1.7 + S.sk, 8841);
      _fp.crop = k < 0.04 ? 7 : Math.min(6, Math.floor((k - 0.04) / 0.96 * 7));
      _fp.shade = 0.94 + 0.12 * hsh(col * 3.1 + S.rk, row * 1.7 + S.sk, 8844);
      return _fp;
    }
    // ...AND THE VALLEYS ARE FARM COUNTRY WHOLE (the plan's `farmland`:
    // Mercy Valley, the Coyle Plain): fields from the range's foot to the
    // coast whether or not a town is near, which is what a highway through
    // farmland runs through. Nothing is farmed in the basin.
    function fieldWeightAt(x, z, upl) {
      const M = macroAt(x, z);
      if (M.des >= 0.98) return 0;
      const dT = lfAt(fTown, x, z);
      let w = 0;
      if (dT <= 3000) {
        const reach = 1200 + 1100 * noise2(x + 1700, z - 900, 1400, 8840);
        w = smooth01((dT - 30) / 80) * (1 - smooth01((dT - reach) / 450));
      }
      const pv = M.farm * smooth01((dT - 30) / 80);
      if (pv > w) w = pv;
      if (w <= 0) return 0;
      w *= 1 - smooth01(((upl == null ? M.upl : upl) - 0.30) / 0.40);
      return w * (1 - M.des);
    }
    // -> farmland weight at (x,z); `out` gets that parcel's crop
    function fieldAt(x, z, out, wIn) {
      const w = wIn == null ? fieldWeightAt(x, z) : wIn;
      if (w <= 0) return 0;
      const p = fieldParcel(x, z);
      out.copy(CROPS[p.crop]).multiplyScalar(p.shade);
      return w;
    }
    // Where woods want to be: the uplands and slopes (+), never the farm
    // ring (-). Shared by the ground tone above and the tree stands below.
    // The plan's forest country is wooded outright, the basin is bare, and
    // open country in between carries only scattered stands.
    function woodBias(x, z, fw, upl) {
      const M = macroAt(x, z);
      if (upl == null) upl = M.upl;
      return 0.16 * upl + 0.36 * M.wood - 0.60 * M.des - 0.07 - 0.30 * (fw == null ? fieldWeightAt(x, z, upl) : fw);
    }
    const cField = new THREE.Color();
    const c = new THREE.Color(), c2 = new THREE.Color();
    const biomeBlends = (city.biomeBlends || CBZ._biomeBlendSpecs || []).slice();
    const biomePalettes = biomeBlends.map(function (spec) {
      return {
        spec: spec,
        inner: new THREE.Color(spec.inner == null ? 0x65724c : spec.inner),
        outer: new THREE.Color(spec.outer == null ? 0x58704c : spec.outer),
      };
    });
    function applyBiomeLandCover(base, x, z) {
      if (!biomePalettes.length || !CBZ.biomeBlendWeightAt) return;
      let sum = 0, rr = 0, gg = 0, bb = 0;
      for (let j = 0; j < biomePalettes.length; j++) {
        const p = biomePalettes[j];
        const w = CBZ.biomeBlendWeightAt(p.spec, x, z);
        if (w <= 0.002) continue;
        const ww = w * w;
        const r = p.outer.r + (p.inner.r - p.outer.r) * w;
        const g = p.outer.g + (p.inner.g - p.outer.g) * w;
        const b = p.outer.b + (p.inner.b - p.outer.b) * w;
        sum += ww; rr += r * ww; gg += g * ww; bb += b * ww;
      }
      if (sum <= 0) return;
      c2.setRGB(rr / sum, gg / sum, bb / sum);
      // Multiple neighboring influences mix by weight instead of one biome
      // painting over another. Their overlap becomes a real ecotone.
      base.lerp(c2, blendSmooth(Math.min(1, sum)) * 0.94);
    }
    function blendSmooth(v) { return v * v * (3 - 2 * v); }
    const DESERT_TINT = typeof CBZ.desertPlateTint === "function" ? CBZ.desertPlateTint : null;
    const cx0 = (minX + maxX) / 2, cz0 = (minZ + maxZ) / 2;
    const GROUND_Y = -0.06;                                   // interior land level
    const SEA_Y = CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48;
    // world.js's current swell reaches ±0.355m. Keep submerged coast vertices
    // below the *real* trough with margin; the stale 0.18m offset let every
    // trough reveal the continent mesh through the water.
    const SUBMERGED_Y = SEA_Y - 0.44;
    // cache the shore field per vertex — the foam pass re-reads it below
    const sGrid = COAST ? new Float32Array(pos.count) : null;
    // cache the relief per vertex too: the strata/aspect pass below derives its
    // slope from the NEIGHBOURING grid samples instead of re-evaluating
    // countryHeightAt four more times per vertex (that would have quintupled
    // this 103k-vertex loop's cost for a shading term).
    const rGrid = new Float32Array(pos.count);
    /* THE PLATE IS BAKED ONCE PER VERSION (core/bakecache.js). This loop is the
       biggest single piece of the city build on a phone (~20 field evaluations
       for each of 224k vertices). Its outputs are a pure function of what the
       signature below names: the code (script versions), the seed, the config,
       every region / water body / blend / authored surface / graded footprint
       it reads and the derived built-ground grid. Same inputs: last visit's
       arrays. Anything different: computed exactly as before. */
    let PLATE_SIG = null, PLATE_BAKE = null;
    // the shore field per vertex is read again only by the legacy foam pass
    const PLATE_KEEP_SHORE = !!(COAST && CFG.SEA_OVERHAUL === false);
    CBZ._plateSig = null;
    if (CBZ.bakeSig && CBZ.bakeGet) {
      try {
        // (plate2: the record holds the FINISHED plate only, see the put below;
        //  plate3: the cut is CBZ.plateCarve's, and each footprint in `asb`
        //  carries whether it may cut, so a pad that streams and the same pad
        //  built at boot are different plates)
        PLATE_SIG = CBZ.bakeSig("plate3|" + PLAN.signature() + "|" + CBZ.bakeHash({ W: W, D: D, SEG: SEG, cx0: cx0, cz0: cz0, COAST: COAST, HARBOR: HARBOR,
          regs: regs, water: waterBodies, blends: CBZ._biomeBlendSpecs || null, asb: authoredSurfaceBounds, gr: gradedRegs.slice(0, gradedN),
          annex: city.annex ? { cx: city.annex.cx, cz: city.annex.cz, r: city.annex.radius } : null, cfg: CFG }) + "|" + CBZ.bakeHashArr(dgHas) + CBZ.bakeHashArr(dgBox));
        CBZ._plateSig = PLATE_SIG;            // the backdrop's inputs start here
        PLATE_BAKE = CBZ.bakeGet("continent-plate", PLATE_SIG);
        if (PLATE_BAKE && !(PLATE_BAKE.y && PLATE_BAKE.y.length === pos.count && PLATE_BAKE.r && PLATE_BAKE.r.length === pos.count &&
          PLATE_BAKE.fc && PLATE_BAKE.fc.length === colors.length && geo.index && PLATE_BAKE.fk && PLATE_BAKE.fk.length === Math.ceil(geo.index.count / 24) && PLATE_BAKE.carved &&
          (!PLATE_KEEP_SHORE || (PLATE_BAKE.s && PLATE_BAKE.s.length === pos.count)))) PLATE_BAKE = null;
      } catch (e) { PLATE_SIG = null; PLATE_BAKE = null; }
    }
    if (PLATE_BAKE) {
      const Y = PLATE_BAKE.y;
      for (let i = 0; i < pos.count; i++) pos.setY(i, Y[i]);
      rGrid.set(PLATE_BAKE.r);
      if (sGrid && PLATE_BAKE.s && PLATE_BAKE.s.length === pos.count) sGrid.set(PLATE_BAKE.s);
    }
    for (let i = PLATE_BAKE ? pos.count : 0; i < pos.count; i++) {
      if (!(i & 4095)) yield;
      const wx = pos.getX(i) + cx0, wz = pos.getZ(i) + cz0;
      // two octaves of position-hash "noise" pick the patch tone —
      // deterministic per seed, no shared rng stream touched.
      let shade;
      if (CFG.CONTINENT_LANDCOVER_V2 !== false) {
        // ---- LANDCOVER V2 (the far-view discoloration fix) ----------------
        // The old pick hashed 90u / 22u CELLS (Math.floor — hard edges, no
        // interpolation) straight into a high-contrast palette, plus a ±5%
        // per-cell brightness jitter. Close up that reads as pleasant patchy
        // ground; from a rooftop or a canopy the cells are at the vertex
        // grid's Nyquist limit and the whole country dissolves into the
        // orange/green confetti the owner screenshotted ("looks good close
        // up, far away it looks weird"). Real land cover is the opposite:
        // broad coherent regions with soft ecotones, fine detail only near.
        // Three SMOOTH fields replace the cell hash — a 760u land-use mosaic
        // (meadow vs scrub), a 170u dryness variation, and a low-contrast
        // 46u dirt break — so distance integrates to calm coherent regions
        // instead of noise. Deterministic (noise2 → hash01, fresh salts).
        // `?cfg_CONTINENT_LANDCOVER_V2=0` restores the exact old confetti.
        const use = noise2(wx + 310, wz - 140, 760, 8830);
        const veg = noise2(wx - 90, wz + 260, 170, 8831);
        const fine = noise2(wx + 40, wz + 40, 46, 8832);
        c.copy(cGrass).lerp(cScrub, smooth01((use - 0.34) / 0.34));
        c.lerp(cDry, smooth01((veg - 0.60) / 0.32) * 0.85);
        c.lerp(cDirt, smooth01((fine - 0.76) / 0.18) * 0.38);
        shade = 0.958 + veg * 0.06;                        // gentle, smooth facet variation
      } else {
        const h1 = CBZ.hash01 ? CBZ.hash01(Math.floor(wx / 90), Math.floor(wz / 90), 8801) : 0.5;
        const h2 = CBZ.hash01 ? CBZ.hash01(Math.floor(wx / 22), Math.floor(wz / 22), 8802) : 0.5;
        c.copy(h1 < 0.55 ? cGrass : (h1 < 0.8 ? cScrub : cDry));
        if (h2 > 0.86) c.copy(cDirt);                      // dirt breaks
        shade = 0.92 + h2 * 0.1;
      }
      // large-scale hue drift (300u) so kilometres of country stop reading
      // as one repeated swatch — dryer here, greener there.
      const drift = noise2(wx, wz, 300, 8812) - 0.5;
      c.lerp(cDry, Math.max(0, drift) * 0.5);
      c.lerp(cLush, Math.max(0, -drift) * 0.4);
      if (CFG.CONTINENT_LANDUSE_V1 !== false) {
        // the wood floor follows the same stand decision the trees do (see
        // woodBias: woods climb the uplands and keep off the farm ring)
        const upl = uplandAt(wx, wz), fw0 = fieldWeightAt(wx, wz, upl);
        const stand = (FLOOK_N ? FLOOK_N(wx, wz, 760, 4441) : 0) - 0.19 + woodBias(wx, wz, fw0, upl);
        const wood = smooth01((stand - 0.34) / 0.2);
        const fw = (fw0 > 0 ? fieldAt(wx, wz, cField, fw0) : 0) * (1 - smooth01((stand - 0.22) / 0.12));
        if (fw > 0) c.lerp(cField, fw * 0.9);
        if (wood > 0) c.lerp(cWood, wood * 0.75);
      }
      applyBiomeLandCover(c, wx, wz);
      // the desert's far dune sea and buttes (city/biome_desert.js): where
      // its erg is not built the plate is the desert you see
      if (DESERT_TINT) DESERT_TINT(c, wx, wz);
      const reliefY = countryHeightAt(wx, wz);
      rGrid[i] = reliefY;
      let y = GROUND_Y + reliefY;
      if (COAST) {
        const inl = inlandWaterField(wx, wz);
        const s = shoreFieldWith(wx, wz, inl);
        sGrid[i] = s;
        // A RIVER OR LAKE HAS A BANK, NOT A BEACH (owner: "Kings Lake ... with
        // a white rim"): sand is for the sea; fresh water meets mud and reeds.
        const fresh = inl <= s + 0.5;
        if (s < 0) {
          // Underwater: begin below the lowest swell, then slope into a real
          // seabed. The former -0.44 start sat above the mean sea and caused
          // the filmed checkerboard as waves crossed it.
          const t = Math.min(1, -s / 9);
          y = SUBMERGED_Y - t * 1.15;
          c.copy(cWet).lerp(cBed, t);
        } else if (s < 26) {
          // Shore rim: the exact zero crossing starts safely under the moving
          // surface, then rises through wet/dry sand onto solid country. Wave
          // wash can cover the first metres without exposing a coplanar slab.
          y = SUBMERGED_Y + sm(Math.min(1, s / 26)) * (GROUND_Y + reliefY - SUBMERGED_Y);
          if (fresh) {
            // a river bank is grass and sedge down to a strip of wet mud at
            // the water, not 26 m of bare tan earth (the banks read as two
            // sand ribbons laid along every river)
            // (the plate's cells are 38 m: whatever the first dry vertex is
            // painted spreads over a whole cell, so mud is kept to it alone)
            c2.copy(c).lerp(cLush, 0.55);
            c.copy(c2).lerp(cDirt, (1 - sm(Math.min(1, s / 7))) * 0.55);
          }
          else if (s < 6) c.copy(cWet).lerp(cSand, sm(s / 6));
          else if (s < 15) c.copy(cSand);
          else c2.copy(c), c.copy(cSand).lerp(c2, sm((s - 15) / 11));
        } else if (s < 52) {
          // moist band just behind the sand — the coast reads vegetated
          c.lerp(cLush, (1 - (s - 26) / 26) * 0.35);
        }
      }
      pos.setY(i, y);
      colors[i * 3] = c.r * shade; colors[i * 3 + 1] = c.g * shade; colors[i * 3 + 2] = c.b * shade;
    }
    // the loop's own heights, kept for the combined bake below (a hit sets
    // them and then runs every pass the finished record does not cover)
    let PLATE_Y = null;
    if (!PLATE_BAKE && PLATE_SIG && CBZ.bakePut) {
      PLATE_Y = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) PLATE_Y[i] = pos.getY(i);
    }

    // ==================================================================
    //  TERRAIN_PHYSICS_MATCH — THE SURFACE YOU SEE IS THE SURFACE YOU DRIVE ON
    // ==================================================================
    // rGrid now holds the relief at every plate VERTEX. Interpolating it across
    // the plate's OWN triangles reproduces the rendered surface exactly, which
    // is a stronger statement than "close": there is no tuning constant here
    // and no way for the two to drift apart again, because there is only one
    // set of numbers.
    //
    // r128 PlaneGeometry emits, per cell, indices (a,b,d) then (b,c,d) with
    // a=(ix,iy) b=(ix,iy+1) c=(ix+1,iy+1) d=(ix+1,iy) — so in local cell
    // coordinates the first triangle covers tx+tz<=1 and the second the rest.
    // Getting that split right is the difference between matching the mesh and
    // matching a bilinear approximation of it (up to ~1 m apart on a ridge).
    //
    // COST: one bounds test, one floor, three array reads, ~6 flops. Measured
    // against the analytic field it replaces: 2.2-2.5 µs -> ~0.05 µs per call,
    // which takes the WHOLE CBZ.floorAt stack from 6.03 µs to ~0.35 µs. That
    // is the only reason city/vehicles.js can afford four ground probes per car
    // per frame. Memory: SEG=320 -> 103,041 floats = 412 KB, already allocated.
    const RSTRIDE = SEG + 1;
    const RMINX = cx0 - W / 2, RMINZ = cz0 - D / 2;
    const RINVDX = SEG / W, RINVDZ = SEG / D;
    function reliefSample(x, z) {
      const fx = (x - RMINX) * RINVDX, fz = (z - RMINZ) * RINVDZ;
      if (!(fx >= 0 && fz >= 0 && fx <= SEG && fz <= SEG)) return 0;
      let i0 = fx | 0, j0 = fz | 0;
      if (i0 >= SEG) i0 = SEG - 1;
      if (j0 >= SEG) j0 = SEG - 1;
      const tx = fx - i0, tz = fz - j0;
      const base = j0 * RSTRIDE + i0;
      const a = rGrid[base], b = rGrid[base + RSTRIDE], d = rGrid[base + 1];
      const h = (tx + tz <= 1)
        ? a + (d - a) * tx + (b - a) * tz
        : rGrid[base + RSTRIDE + 1] * (tx + tz - 1) + b * (1 - tx) + d * (1 - tz);
      return h > 0 ? h : 0;
    }
    if (CFG.TERRAIN_PHYSICS_MATCH !== false) reliefAt = reliefSample;
    // The ONE country-height query for anything that stands on, drives over or
    // is scattered across the backcountry. Never re-derive it from
    // countryTerrainHeightAt again — that is the analytic field, and it is not
    // what is drawn.
    CBZ.countryReliefAt = function (x, z) { return reliefAt(x, z); };
    yield;
    // ---- STRATA + ASPECT on the backcountry relief -----------------------
    // The plate painted its land cover from a position hash alone: two
    // kilometres of hill country and a flat field got the same treatment, so
    // even the eroded ridgelines read as a green tablecloth. This second pass
    // opens ROCK on steep ground (banded by the same warped bedding field the
    // mountains use, so an outcrop in the backcountry is visibly the same
    // geology as Mount Mercy) and shades every face by its sun aspect.
    // Colour only — no vertex is moved, so countryHeightAt, floorAt, the carve
    // pass and every audit are untouched.
    /* THE FINISHED PLATE IS BAKED TOO (core/bakecache.js, same signature as
       the loop above): the strata tint, the linear decode, the carve of the
       triangles under authored floors and the normals are pure functions of
       what the loop made and of the same inputs. A hit sets them and skips
       all four passes (~0.5 M triangle tests, ~0.2 M strata samples).
       The carve is kept as one bit per grid triangle (fk, 58 KB), not as the
       carved index (5.5 MB): the grid's own index is already here, and the
       kept triangles are taken from it in the same order. Normals (fn) are
       optional in a record: tools/ship-bakes.mjs leaves them out of the file
       it ships (recomputing them is cheaper on a phone than downloading
       them), and a record without them recomputes them exactly as below. */
    const FIN_NT = geo.index ? geo.index.count / 3 : 0;
    const FIN = PLATE_BAKE && PLATE_BAKE.fc && PLATE_BAKE.fc.length === colors.length && geo.index &&
      PLATE_BAKE.fk && PLATE_BAKE.fk.length === Math.ceil(FIN_NT / 8) ? PLATE_BAKE : null;
    let carvedTriangles = 0;
    if (FIN) {
      colors.set(FIN.fc);
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const src = geo.index.array, fk = FIN.fk;
      let nk = 0;
      for (let t = 0; t < FIN_NT; t++) if (fk[t >> 3] & (1 << (t & 7))) nk++;
      const kept = pos.count > 65535 ? new Uint32Array(nk * 3) : new Uint16Array(nk * 3);
      for (let t = 0, o = 0; t < FIN_NT; t++) {
        if (!(fk[t >> 3] & (1 << (t & 7)))) continue;
        kept[o++] = src[t * 3]; kept[o++] = src[t * 3 + 1]; kept[o++] = src[t * 3 + 2];
      }
      geo.setIndex(new THREE.BufferAttribute(kept, 1));
      carvedTriangles = FIN.carved ? FIN.carved[0] : 0;
      if (FIN.fn && FIN.fn.length === pos.count * 3) geo.setAttribute("normal", new THREE.BufferAttribute(FIN.fn, 3));
      else if (COAST || CFG.CONTINENT_RELIEF_V1 !== false) geo.computeVertexNormals();
    }
    if (!FIN && CFG.CONTINENT_RELIEF_V1 !== false && CBZ.mtnStrataTint) {
      const stride = SEG + 1;
      const dxw = W / SEG, dzw = D / SEG;
      const rockC = new THREE.Color(), baseC = new THREE.Color();
      const outcrop = new THREE.Color(0x6d6659), outcropD = new THREE.Color(0x3b3f3d);
      const lightV = new THREE.Vector3(-0.36, 0.83, 0.43).normalize();
      const nv = new THREE.Vector3();
      for (let j = 0; j <= SEG; j++) {
        if (!(j & 31)) yield;
        for (let k = 0; k <= SEG; k++) {
          const i = j * stride + k;
          const ry = rGrid[i];
          const w = smooth01((ry - 1.5) / 4.5);
          if (w <= 0.001) continue;                     // flat country keeps its land cover
          const hx0 = rGrid[j * stride + (k > 0 ? k - 1 : k)];
          const hx1 = rGrid[j * stride + (k < SEG ? k + 1 : k)];
          const hz0 = rGrid[(j > 0 ? j - 1 : j) * stride + k];
          const hz1 = rGrid[(j < SEG ? j + 1 : j) * stride + k];
          const gx = (hx1 - hx0) / (2 * dxw), gz = (hz1 - hz0) / (2 * dzw);
          nv.set(-gx, 1, -gz).normalize();
          const slope = 1 - nv.y;
          const faceLight = Math.max(0, nv.dot(lightV));
          const wx = pos.getX(i) + cx0, wz = pos.getZ(i) + cz0;
          const bare = CBZ.mtnStrataTint(rockC, wx, wz, ry, slope, faceLight, {
            rock: outcrop, rockDark: outcropD,
            step: 6, dip: 9, slope0: 0.10, slope1: 0.32, salt: 0x22a7, aspect: 1,
          });
          baseC.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
          baseC.lerp(rockC, Math.min(0.78, bare) * w);
          const shade = 1 + (faceLight - 0.55) * 0.22 * w;
          colors[i * 3] = baseC.r * shade;
          colors[i * 3 + 1] = baseC.g * shade;
          colors[i * 3 + 2] = baseC.b * shade;
        }
      }
    }
    // THE PLATE'S VERTEX COLOUR IS LINEAR ALBEDO. Everything above authors
    // sRGB display colours (the palettes, the biome blends, the strata);
    // they used to reach the lights undecoded and the country rendered pale
    // mint from the air. Decoded here once (the sRGB curve, eased 20% toward
    // grey because the grade re-saturates), so the plate and the ground skin
    // on every tier see the same real reflectance.
    // ONE decoder for all ground: world/textures_surface.js's CBZ.groundLinear.
    if (!FIN && CFG.CONTINENT_LINEAR_ALBEDO !== false && CBZ.groundLinear) {
      const lc = new THREE.Color();
      for (let i = 0; i < colors.length; i += 3) {
        lc.setRGB(colors[i], colors[i + 1], colors[i + 2]);
        CBZ.groundLinear(lc, lc);
        colors[i] = lc.r; colors[i + 1] = lc.g; colors[i + 2] = lc.b;
      }
    }
    if (!FIN) geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    // Physically remove the underlay triangles that lie wholly under a floor
    // that stays (CBZ.plateCarve, at the top of this file: which footprints
    // may cut, and why a declared or streamed one may not). Border triangles
    // stay as a continuous seam and receive a GPU depth bias below; the large
    // interiors no longer overdraw at all. One centre-to-corner reach of
    // underlay is kept beneath every authored edge: a triangle taken by its
    // centre alone reaches 28 m past it, and left a saw-toothed ring with
    // neither country nor ocean in it (the sea discards "land" there, so the
    // fog colour showed through). Its lower Y + polygon offset make the real
    // pad win while guaranteeing continuous earth at the seam.
    yield;
    const CARVE_SEAM_INSET = CBZ.plateCarve.inset(W / SEG, D / SEG);
    let keptMask = null;      // one bit per grid triangle, set = kept (the bake's record of the carve)
    if (!FIN && geo.index) {
      const cut = CBZ.plateCarve.cut(pos, geo.index.array, cx0, cz0, authoredSurfaceBounds, city.annex, CARVE_SEAM_INSET);
      keptMask = cut.mask; carvedTriangles = cut.carved;
      geo.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? cut.index : Uint16Array.from(cut.index), 1));
    }
    yield;
    if (!FIN && (COAST || CFG.CONTINENT_RELIEF_V1 !== false)) geo.computeVertexNormals(); // coast + country slopes want real shading
    if (!FIN && PLATE_SIG && CBZ.bakePut && geo.index && keptMask) {
      // the finished plate, one record: the loop's heights and relief, the
      // final colours, the carve and the normals (and the shore field only
      // where the legacy foam still reads it)
      const Y2 = PLATE_Y ? null : new Float32Array(pos.count);
      if (Y2) for (let i = 0; i < pos.count; i++) Y2[i] = pos.getY(i);
      const nrm = geo.attributes.normal;
      const rec = { y: PLATE_Y || Y2, r: rGrid, fc: colors, fk: keptMask,
        fn: nrm ? nrm.array : new Float32Array(0), carved: new Float64Array([carvedTriangles]) };
      if (PLATE_KEEP_SHORE && sGrid) rec.s = sGrid;
      CBZ.bakePut("continent-plate", PLATE_SIG, rec);
    }
    // Pack continent-underlay normals (Int8 normalized) + colors (Uint8 normalized),
    // drop unused uv (groundSkin samples world XZ), and release CPU normal/color
    // copies after GPU upload -> saves ~14-18 MB across CPU + GPU.
    {
      const nAttr = geo.attributes.normal;
      if (nAttr && nAttr.array && !(nAttr.array instanceof Int8Array)) {
        const srcN = nAttr.array, nI8 = new Int8Array(srcN.length);
        for (let i = 0; i < srcN.length; i++) {
          const v = srcN[i];
          nI8[i] = v >= 1 ? 127 : (v <= -1 ? -127 : Math.round(v * 127));
        }
        geo.setAttribute("normal", new THREE.BufferAttribute(nI8, 3, true));
      }
      const cAttr0 = geo.attributes.color;
      if (cAttr0 && cAttr0.array && !(cAttr0.array instanceof Uint8Array)) {
        const srcC = cAttr0.array, cU8 = new Uint8Array(srcC.length);
        for (let i = 0; i < srcC.length; i++) {
          const v = srcC[i];
          cU8[i] = v >= 1 ? 255 : (v <= 0 ? 0 : Math.round(v * 255));
        }
        geo.setAttribute("color", new THREE.BufferAttribute(cU8, 3, true));
      }
      if (geo.attributes.uv) geo.deleteAttribute("uv");
      // (gpuOnlyAttrs runs right after the 6x6 spatial tile index split below
      //  so the split reads CPU index/position before dropping GPU-only buffers.)
    }
    yield;
    // THE GROUND SKIN (world/textures_surface.js, shared with the disaster
    // island): the land cover above stays the macro albedo; per pixel the
    // shader lays grass / soil / sand / stone detail over it by what the
    // ground is and how steep it is. Was a bare vertex-colour Lambert: a
    // green blanket with Gouraud blotches from the road.
    const plateParams = {
      vertexColors: true,
      // Positive polygon offset pushes this UNDERLAY away in depth space. It
      // protects the few seam triangles even when 0.06 world units quantise to
      // the same aircraft-distance depth value as a runway or road.
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8,
    };
    let plateMat = CBZ.groundSkin
      ? CBZ.groundSkin({ name: "continent-ground", extra: plateParams, far: 520,
          // the plate's relief is gentle backcountry: rock on real banks only
          rockSlope: [0.26, 0.48], sandY: [-0.35, -0.1],
          // (the vertex colours are already linear, decoded below); the
          // distant metros' streets and blocks come from city/metro.js's
          // land-use atlas
          cityMap: true })
      : new THREE.MeshLambertMaterial(plateParams);
    // Keep the dry continent's colour identity through aerial haze. Normal fog
    // made every point beyond the short city fog wall equal the sky's cyan and
    // therefore indistinguishable from flat water. This retains atmospheric
    // depth at distance while keeping grass/dirt legible from aircraft.
    // Aircraft regularly sees several kilometres of this mesh.  At the normal
    // city fog rate (and even the former 0.40 multiplier) its green/brown
    // vertex colours still converged to the horizon grey, creating the exact
    // visual illusion of a second flat water sheet.  Eight percent keeps a
    // light atmospheric veil while preserving an unmistakably dry hue.
    // (terrainFogScale also lays the AIR the scale leaves out: kilometres of
    // country recede blue-grey with their contrast cut — aerialHaze)
    if (CBZ.terrainFogScale) plateMat = CBZ.terrainFogScale(plateMat, 0.08);
    // Drawn a finger under where one stands: at the six centimetres its vertices keep, feet
    // hung over the grass. Whatever lies on it wins by the plate's own push back in depth.
    // (the shore fades back to its old height: at the water a raised bed would come up through the swell)
    const plateY = 0;
    { const p = geo.attributes.position, up = -0.01 - GROUND_Y;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > SUBMERGED_Y) p.setY(i, y + up * Math.min(1, (y - SUBMERGED_Y) / (GROUND_Y - SUBMERGED_Y))); } }
    // TIER-1 CHUNKED TERRAIN: split the single 457k-tri continent-underlay into
    // a 6x6 spatial tile grid of index-only sub-meshes SHARING the exact same
    // vertex buffers (position/normal/color — ZERO extra vertex VRAM, ZERO seams).
    // At street level walking/driving, ~75-85% of behind-camera & out-of-frustum
    // continent triangles cull immediately instead of rasterizing 458k tris/frame.
    const plate = new THREE.Group();
    plate.position.set(cx0, plateY, cz0);
    const tileIndexGeos = [];
    {
      const srcIdx = geo.index ? geo.index.array : null;
      const pAttr = geo.attributes.position;
      const nAttrS = geo.attributes.normal;
      const cAttrS = geo.attributes.color;
      if (srcIdx && pAttr && srcIdx.length >= 3000) {
        const GRID = 6;
        const spanX = Math.max(1, maxX - minX), spanZ = Math.max(1, maxZ - minZ);
        const invCellX = GRID / spanX, invCellZ = GRID / spanZ;
        const NCELL = GRID * GRID;
        const counts = new Int32Array(NCELL);
        const triCell = new Uint8Array(srcIdx.length / 3);
        for (let t = 0, i = 0; i < srcIdx.length; t++, i += 3) {
          const ia = srcIdx[i], ib = srcIdx[i + 1], ic = srcIdx[i + 2];
          const mx = (pAttr.getX(ia) + pAttr.getX(ib) + pAttr.getX(ic)) * (1 / 3) + cx0;
          const mz = (pAttr.getZ(ia) + pAttr.getZ(ib) + pAttr.getZ(ic)) * (1 / 3) + cz0;
          let gx = Math.floor((mx - minX) * invCellX); if (gx < 0) gx = 0; else if (gx >= GRID) gx = GRID - 1;
          let gz = Math.floor((mz - minZ) * invCellZ); if (gz < 0) gz = 0; else if (gz >= GRID) gz = GRID - 1;
          const cid = gz * GRID + gx;
          triCell[t] = cid;
          counts[cid] += 3;
        }
        const IdxCtor = pAttr.count > 65535 ? Uint32Array : Uint16Array;
        const bufs = new Array(NCELL);
        const curs = new Int32Array(NCELL);
        const bMinX = new Float32Array(NCELL).fill(1e9), bMaxX = new Float32Array(NCELL).fill(-1e9);
        const bMinY = new Float32Array(NCELL).fill(1e9), bMaxY = new Float32Array(NCELL).fill(-1e9);
        const bMinZ = new Float32Array(NCELL).fill(1e9), bMaxZ = new Float32Array(NCELL).fill(-1e9);
        for (let c = 0; c < NCELL; c++) if (counts[c] > 0) bufs[c] = new IdxCtor(counts[c]);
        for (let t = 0, i = 0; i < srcIdx.length; t++, i += 3) {
          const cid = triCell[t];
          const b = bufs[cid];
          let w = curs[cid];
          for (let k = 0; k < 3; k++) {
            const vi = srcIdx[i + k];
            b[w++] = vi;
            const vx = pAttr.getX(vi), vy = pAttr.getY(vi), vz = pAttr.getZ(vi);
            if (vx < bMinX[cid]) bMinX[cid] = vx; if (vx > bMaxX[cid]) bMaxX[cid] = vx;
            if (vy < bMinY[cid]) bMinY[cid] = vy; if (vy > bMaxY[cid]) bMaxY[cid] = vy;
            if (vz < bMinZ[cid]) bMinZ[cid] = vz; if (vz > bMaxZ[cid]) bMaxZ[cid] = vz;
          }
          curs[cid] = w;
        }
        for (let c = 0; c < NCELL; c++) {
          if (!bufs[c]) continue;
          const tg = new THREE.BufferGeometry();
          tg.setAttribute("position", pAttr);
          if (nAttrS) tg.setAttribute("normal", nAttrS);
          if (cAttrS) tg.setAttribute("color", cAttrS);
          tg.setIndex(new THREE.BufferAttribute(bufs[c], 1));
          tg.boundingBox = new THREE.Box3(
            new THREE.Vector3(bMinX[c], bMinY[c], bMinZ[c]),
            new THREE.Vector3(bMaxX[c], bMaxY[c], bMaxZ[c])
          );
          tg.boundingSphere = new THREE.Sphere();
          tg.boundingBox.getBoundingSphere(tg.boundingSphere);
          const tm = new THREE.Mesh(tg, plateMat);
          tm.name = "continent-underlay-t" + c;
          tm.receiveShadow = true;
          tm.frustumCulled = true;
          tm.renderOrder = -10;
          tm.userData.terrain = true;
          tm.userData.underlay = true;
          plate.add(tm);
          tileIndexGeos.push(tg);
        }
        geo.setIndex(null);
      } else {
        const single = new THREE.Mesh(geo, plateMat);
        single.name = "continent-underlay";
        single.receiveShadow = true;
        single.renderOrder = -10;
        single.userData.terrain = true;
        single.userData.underlay = true;
        plate.add(single);
      }
    }
    if (CBZ.gpuOnlyAttrs) {
      CBZ.gpuOnlyAttrs(geo, CBZ.isMobileDevice ? ["position", "normal"] : ["normal"]);
      for (let ti = 0; ti < tileIndexGeos.length; ti++) CBZ.gpuOnlyAttrs(tileIndexGeos[ti], ["index"]);
    }
    yield;
    // THE LAST WALKABLE METRE, published. Anything that must stand CLEAR of the
    // playable world (the decorative offshore skyline in world/terrain_overhaul.js)
    // has to measure against THIS rect, not against CBZ.TERRAIN_FLAT: FLAT is the
    // authored-region union and the plate is FLAT plus the country margin plus
    // whatever a late region (the Greater Mercy Range) dragged it out by. Those
    // two numbers disagreed by 2.1 km after the world re-lay, which is precisely
    // how a 1441 m backdrop range ended up standing on driveable backcountry.
    CBZ.CONTINENT_PLATE = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, seg: SEG };
    CBZ.CONTINENT_PLATE_SEG = SEG;
    // THE ROAD FIELD the ground skin reads for shoulders and verges: every
    // road this plate meets (the records outside the metros, whose own
    // ground draws their streets) and the filleted freeway centrelines at
    // their deck half-width (the corridor list carries +2 m of clearance).
    // Roads laid AFTER this (the frontier loop below, late towns) re-run it:
    // the field follows the road list's length, checked once a frame.
    if (CBZ.groundRoadField) {
      const rect = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
      let seen = -1, pendingN = -1, pendingSince = 0, lastBuildAt = 0;
      CBZ.groundRoadField.follow = function (force) {
        const n = (city.roads || []).length;
        if (n === seen) return;
        const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        // Initial boot builds immediately. During live streaming (driving),
        // debounce 2048x2048 road-field raster rebuilds until road additions
        // settle (750 ms quiet, or 2.5 s max wait, or >= 60 new roads) so
        // streaming a new town doesn't stall driving frames for 70+ ms each.
        if (!force && seen >= 0) {
          if (n !== pendingN) { pendingN = n; pendingSince = now; }
          if (n - seen < 60 && (now - pendingSince) < 750 && (now - lastBuildAt) < 2500) return;
        }
        seen = n; pendingN = n; lastBuildAt = now;
        const hw = CBZ.highwayNetCorridors ? CBZ.highwayNetCorridors() : [];
        // (a village's dirt track, towngen.js `track`, has no gravel shoulder
        // and no road bed: the land runs to the edge of its own worn band.
        // A record replayed from the slice manifest says it the old way: a
        // town street, `kit`, that is `rural`.)
        // (a network route's bed is its centreline, `hw`: its leg records
        // run to the square corner a swept curve cuts off, and the ground
        // wore a second, ghost road bed round every corner)
        CBZ.groundRoadField.build(rect, (city.roads || []).filter(function (r) { return r && !r.metro && !r.track && !(r.rural && r.kit) && !r.route; }),
          hw.map(function (s) { return { x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1, half: Math.max(1, s.half - 2) }; }),
          CBZ.deviceClass === "phone" ? 512 : 2048);
      };
      CBZ.groundRoadField.follow(true);
      if (!CBZ.groundRoadField.hooked && CBZ.onAlways) {
        CBZ.groundRoadField.hooked = true;
        CBZ.onAlways(96, function () { if (CBZ.game && CBZ.game.mode !== "city") return; if (CBZ.groundRoadField.follow) CBZ.groundRoadField.follow(false); });
      }
    }
    plate.name = "continent-underlay";
    // IMPORTANT: `plate` is a THREE.Group whose child meshes already carry
    // `renderOrder = -10`. Do NOT set `plate.renderOrder = -10`: Three.js uses
    // a Group's `renderOrder` as `groupOrder` (sorted before `renderOrder`),
    // which caused every terrain tile (groupOrder -10) to draw BEFORE the sky
    // dome (groupOrder 0, renderOrder -10000, depthTest: false) and get painted
    // solid white/grey by the sky dome's lower hemisphere.
    plate.userData.terrain = true;         // farcull: backdrop class, never culled
    plate.userData.underlay = true;
    plate.userData.carvedTriangles = carvedTriangles;
    plate.userData.carveSeamInset = CARVE_SEAM_INSET;
    // Kept as compact build-time evidence for the visual terrain audit. Some
    // official assets replace their loading shell asynchronously; recording
    // the exact carve inputs makes those transient bounds diagnosable later.
    plate.userData.authoredSurfaceBounds = authoredSurfaceBounds.map(function (b) {
      return { name: b.name, geometry: b.geometry, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, carve: b.carve };
    });
    city.root.add(plate);

    /* ==================================================================
       CBZ.groundMatchAudit() — DOES THE GROUND YOU SEE EXIST TO PHYSICS?

       Two numbers, both ratchets, both answering one of the owner's two
       ground complaints as arithmetic instead of opinion:

         • maxErr — the largest gap in metres between the RENDERED country
           plate and the height the walk/drive oracle returns at the same
           point. "Driving on water" IS this number being large. Sampled on
           dry backcountry only (the carved coast rim is deliberately below
           the sea and the walkable floor is deliberately 0 out there —
           swim.js owns that band, and counting it would measure the ocean).
         • ungated — how many BUILT surfaces (authored floors + graded
           regions) still have country relief standing above their own slab,
           i.e. green poking through asphalt. Sampled across each footprint
           AND around its kerb ring, because the kerb is exactly where the
           straddling triangle used to climb through.
         • sunkStructures — THE ONE THAT CANNOT BE GAMED. `ungated` only
           ever measured surfaces that DECLARED themselves to the gate, so
           it read 0 for months while a 20-tier stadium stood in a hill:
           the arena had never declared, so it was never sampled. This
           number is sourced from registries NOBODY OPTS INTO — every lot
           the world built (`city.lots`), every walkable platform record
           (`CBZ.platforms`) and the annex disc — and counts the ones whose
           own top surface sits BELOW the country relief drawn under them.
           A missing declaration therefore SHOWS UP HERE. Structures whose
           ground is owned by another registered landmass oracle (a lodge on
           Mount Mercy, a garage on the speedway banking) are excluded by
           test, not by name: `cityGroundHeightAt` returning MORE than the
           country field means some other surface, not this plate, is what
           they stand on.

       Pure read; mutates nothing. Pass {step} to change the sweep.
    ================================================================== */
    CBZ.groundMatchAudit = function (opts) {
      opts = opts || {};
      const N = Number.isFinite(+opts.step) && +opts.step > 8 ? +opts.step : 120;
      const py0 = plate.position.y;
      function plateYAt(x, z) {
        const fx = (x - RMINX) * RINVDX, fz = (z - RMINZ) * RINVDZ;
        if (!(fx >= 0 && fz >= 0 && fx <= SEG && fz <= SEG)) return null;
        let i0 = fx | 0, j0 = fz | 0;
        if (i0 >= SEG) i0 = SEG - 1;
        if (j0 >= SEG) j0 = SEG - 1;
        const tx = fx - i0, tz = fz - j0, base = j0 * RSTRIDE + i0;
        const a = pos.getY(base), b = pos.getY(base + RSTRIDE), d = pos.getY(base + 1);
        const y = (tx + tz <= 1)
          ? a + (d - a) * tx + (b - a) * tz
          : pos.getY(base + RSTRIDE + 1) * (tx + tz - 1) + b * (1 - tx) + d * (1 - tz);
        return py0 + y;
      }
      let samples = 0, sum = 0, maxErr = 0, worstAt = null;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const wx = RMINX + (i + 0.5) * W / N, wz = RMINZ + (j + 0.5) * D / N;
        if (COAST && shoreField(wx, wz) < 26) continue;   // carved coast: the sea owns it
        const my = plateYAt(wx, wz);
        if (my == null) continue;
        const e = Math.abs(my - reliefAt(wx, wz));
        samples++; sum += e;
        if (e > maxErr) { maxErr = e; worstAt = { x: Math.round(wx), z: Math.round(wz), mesh: +my.toFixed(2), physics: +reliefAt(wx, wz).toFixed(2) }; }
      }
      // --- built ground ---------------------------------------------------
      const built = [];
      for (let i = 0; i < authoredSurfaceBounds.length; i++) {
        const b = authoredSurfaceBounds[i];
        built.push({ name: b.name, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ });
      }
      for (let i = 0; i < regs.length; i++) {
        const r = regs[i];
        if (!r || !r.terrainGrade) continue;
        const p = r.pad || 0;
        // A circle is sampled over its INSCRIBED square: its bounding box
        // corners are ordinary country by definition, and counting them would
        // report the speedway as ungated for relief that is legitimately
        // outside it. (The kerb ring is still covered — the inscribed square's
        // edge midpoints touch the circle.)
        const q = (r.r + p) * Math.SQRT1_2;
        built.push(r.kind === "circle"
          ? { name: r.name || "(graded)", minX: r.cx - q, maxX: r.cx + q, minZ: r.cz - q, maxZ: r.cz + q }
          : { name: r.name || "(graded)", minX: r.minX - p, maxX: r.maxX + p, minZ: r.minZ - p, maxZ: r.maxZ + p });
      }
      let ungated = 0; const offenders = [];
      for (const b of built) {
        let worst = 0, at = null;
        const K = 7;
        for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) {
          // interior grid AND the kerb ring (i or j on the edge is the kerb)
          const x = b.minX + (b.maxX - b.minX) * i / K, z = b.minZ + (b.maxZ - b.minZ) * j / K;
          const h = reliefAt(x, z);
          if (h > worst) { worst = h; at = { x: Math.round(x), z: Math.round(z) }; }
        }
        if (worst > 0.25) { ungated++; offenders.push({ name: b.name, relief: +worst.toFixed(2), at: at }); }
      }
      offenders.sort(function (a, b2) { return b2.relief - a.relief; });

      // --- sunk structures (declaration-free) -----------------------------
      const TOL = 0.25;
      let sunk = 0, structs = 0; const sunkList = [];
      // A point is only "sunk" if the COUNTRY plate is the top surface there.
      // cityGroundHeightAt is the MAX over every registered landmass oracle,
      // so `total > country` means the structure stands on somebody else's
      // ground (snow massif, speedway banking, desert mesa) and this plate is
      // correctly underneath it.
      function countryOnTop(x, z) {
        const country = reliefAt(x, z);
        if (!(country > 0)) return 0;
        const total = CBZ.cityGroundHeightAt ? (+CBZ.cityGroundHeightAt(x, z) || 0) : country;
        return total > country + 0.05 ? 0 : country;
      }
      function checkStruct(name, x, z, top) {
        if (!Number.isFinite(x) || !Number.isFinite(z)) return;
        structs++;
        const h = countryOnTop(x, z);
        if (h > (top || 0) + TOL) {
          sunk++;
          if (sunkList.length < 40) sunkList.push({ name: name, at: { x: Math.round(x), z: Math.round(z) }, ground: +h.toFixed(2), base: +(top || 0).toFixed(2) });
        }
      }
      const lotList = Array.isArray(city.lots) ? city.lots : [];
      for (let i = 0; i < lotList.length; i++) {
        const L = lotList[i];
        if (!L) continue;
        checkStruct((L.district || "lot") + ":building", L.cx, L.cz, 0);
      }
      const AN = city.annex;
      if (AN && Number.isFinite(AN.cx) && Number.isFinite(AN.radius)) {
        // the disc's centre and its four cardinal quarter points
        checkStruct("annex", AN.cx, AN.cz, 0);
        const q = AN.radius * 0.66;
        checkStruct("annex", AN.cx + q, AN.cz, 0); checkStruct("annex", AN.cx - q, AN.cz, 0);
        checkStruct("annex", AN.cx, AN.cz + q, 0); checkStruct("annex", AN.cx, AN.cz - q, 0);
      }
      const plats = Array.isArray(CBZ.platforms) ? CBZ.platforms : [];
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (!p || !Number.isFinite(p.top)) continue;
        if (![p.minX, p.maxX, p.minZ, p.maxZ].every(Number.isFinite)) continue;
        checkStruct("platform", (p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2, p.top);
      }
      for (let i = 0; i < FLATTEN_DECLS.length; i++) {
        const r = FLATTEN_DECLS[i];
        checkStruct("declared:" + r.name, r.circle ? r.cx : (r.minX + r.maxX) / 2,
          r.circle ? r.cz : (r.minZ + r.maxZ) / 2, 0);
      }
      sunkList.sort(function (a, b2) { return (b2.ground - b2.base) - (a.ground - a.base); });

      // --- PLACES the gate still does not cover ----------------------------
      // Reported, never inferred. A venue that is a REGION rather than a lot
      // (the arena is the standing example) is only covered because it publishes
      // platforms; if some future venue publishes neither lots nor decks it
      // shows up HERE instead of quietly standing in a hill. Links and the
      // `wilds` underlay are excluded — a causeway crosses country on purpose
      // and the backcountry IS the country.
      let ungatedRegions = 0; const regionOffenders = [];
      for (let i = 0; i < regs.length; i++) {
        const r = regs[i];
        if (!r || r.underlay || !r.biome || r.biome === "wilds") continue;
        if (/causeway|bridge|link/i.test(r.name || "")) continue;
        const rx = r.kind === "circle" ? r.cx : (r.minX + r.maxX) / 2;
        const rz = r.kind === "circle" ? r.cz : (r.minZ + r.maxZ) / 2;
        const h = countryOnTop(rx, rz);
        if (h > TOL) { ungatedRegions++; regionOffenders.push({ name: r.name || r.biome, relief: +h.toFixed(2) }); }
      }
      regionOffenders.sort(function (a, b2) { return b2.relief - a.relief; });

      return {
        samples: samples,
        meanErr: +(sum / Math.max(1, samples)).toFixed(4),
        maxErr: +maxErr.toFixed(3),
        worstAt: worstAt,
        builtSurfaces: built.length,
        ungated: ungated,
        offenders: offenders.slice(0, 8),
        // the declaration-free ratchet (see the header): may only go DOWN
        structures: structs,
        sunkStructures: sunk,
        sunkWorst: sunkList.slice(0, 8),
        // HOW THE GATE WAS ACTUALLY FED, broken out by CLASS. `ungated: 0` once
        // read as "everything is fine" while buildings, roads and the stadium
        // were simply never in the list — a number lying. These make the
        // coverage of each class visible instead of inferable.
        flattenDeclared: flattenSealedAt < 0 ? 0 : flattenSealedAt,
        lateDeclarations: Math.max(0, FLATTEN_DECLS.length - Math.max(0, flattenSealedAt)),
        lotsSeen: lotsSeen,
        builtFromLots: builtFromLots,      // ungated BUILDINGS picked up (city.lots)
        builtFromRoads: builtFromRoads,    // ungated ROAD sub-spans picked up (city.roads)
        builtFromVenues: builtFromVenues,  // ungated DECKS picked up (CBZ.platforms)
        builtCells: dgCells,               // occupied 128 m grid cells — the per-vertex cost driver
        builtProbePerVertex: (2 * DG_RAD + 1) * (2 * DG_RAD + 1),
        ungatedRegions: ungatedRegions,    // PLACES with country relief still on top
        regionOffenders: regionOffenders.slice(0, 8),
        lotFootprints: lotsGated,
        matched: CFG.TERRAIN_PHYSICS_MATCH !== false,
        flattened: CFG.TERRAIN_FLATTEN_UNDER_BUILT !== false,
        fromLots: CFG.TERRAIN_BUILT_FROM_LOTS !== false,
        registered: !!reliefRec,
      };
    };

    yield;
    // ---- FRONTIER EXPANSION: real travel distance, not a camera trick -------
    /* NO RING ROAD. There used to be a "frontier loop" here: four dead-straight
       rural highways, 60 km of them, laid on a rectangle 760 m inside the plate
       edge, with four lookout pads. It is why the continent was a rectangle: the
       coast was capped so the road stayed dry, so the sea could never come in
       more than 650 m anywhere. A country does not have a square road round its
       rim. The road is gone and the coast is the world plan's (coastLand above). */
    const WALK_IN = COAST ? 44 : -4;
    const frontier = null;

    const legacyW = authoredBounds.maxX - authoredBounds.minX;
    const legacyD = authoredBounds.maxZ - authoredBounds.minZ;
    const playableBounds = {
      minX: Math.min(authoredBounds.minX, minX + WALK_IN),
      maxX: Math.max(authoredBounds.maxX, maxX - WALK_IN),
      minZ: Math.min(authoredBounds.minZ, minZ + WALK_IN),
      maxZ: Math.max(authoredBounds.maxZ, maxZ - WALK_IN),
    };
    const playableW = playableBounds.maxX - playableBounds.minX;
    const playableD = playableBounds.maxZ - playableBounds.minZ;
    const legacyArea = legacyW * legacyD, playableArea = playableW * playableD;
    city.worldScale = {
      version: "continent-expansion-v2", enabled: CFG.CONTINENT_EXPANSION_V2 !== false,
      countryMargin: 0, legacyMargin: 0,
      authoredBounds: Object.assign({}, authoredBounds), terrainBounds: { minX, maxX, minZ, maxZ }, playableBounds,
      authoredWidth: legacyW, authoredDepth: legacyD, playableWidth: playableW, playableDepth: playableD,
      authoredArea: legacyArea, playableArea, addedArea: Math.max(0, playableArea - legacyArea),
      areaGainPct: legacyArea > 0 ? (playableArea / legacyArea - 1) * 100 : 0,
      frontierLoopMeters: frontier ? frontier.loopMeters : 0,
      frontierRoadMinShore: frontier ? frontier.roadMinShore : null,
      frontierLandmarkMinShore: frontier && frontier.landmarks.length ? Math.min.apply(null, frontier.landmarks.map(l => l.shoreMin)) : null,
      frontierLandmarks: frontier ? frontier.landmarks.length : 0,
      biomeBlends: biomeBlends.map(function (b) {
        return { biome: b.biome, name: b.name || b.owner, minX: b.minX, maxX: b.maxX,
          minZ: b.minZ, maxZ: b.maxZ, areaScale: b.areaScale || null,
          sources: b.sources ? b.sources.length : 0 };
      }),
      terrainVertices: pos.count,
      // build cost up to here (shore field, landform, plate, frontier), and
      // the landform distance fields' share of it
      plateMs: Math.round(((typeof performance !== "undefined" && performance.now) ? performance.now() : 0) - T_BUILD0),
      landformMs: Math.round(landformMs),
    };

    yield;
    // ---- FOAM BREAKERS: marched along the true coast ----------------------
    // Scan the plate grid for zero crossings of the cached shore field and
    // drop a small white dash at each, oriented along the coast (perpendicular
    // to the field gradient). One merged mesh, one Basic material whose
    // opacity pulses in onAlways — the shoreline visibly breathes.
    let foamMat = null;
    // The overhauled ocean shader already owns shore wash/whitecaps using the
    // same signed field. A second transparent foam mesh was literally another
    // water-looking surface at a fixed height and crossed the moving waves.
    // Retain it only for the explicitly selected legacy sea.
    if (COAST && CBZ.hash01 && CFG.SEA_OVERHAUL === false) (function foam() {
      const wCells = SEG + 1;
      const quads = [];
      function vAt(ix, iz) { return iz * wCells + ix; }
      function crossing(iA, iB) {
        const sA = sGrid[iA], sB = sGrid[iB];
        if (!((sA < 0) !== (sB < 0))) return null;
        const t = sA / (sA - sB);
        return {
          x: pos.getX(iA) + (pos.getX(iB) - pos.getX(iA)) * t + cx0,
          z: pos.getZ(iA) + (pos.getZ(iB) - pos.getZ(iA)) * t + cz0,
        };
      }
      for (let iz = 0; iz < wCells - 1 && quads.length < 2600; iz++) {
        for (let ix = 0; ix < wCells - 1; ix++) {
          const i00 = vAt(ix, iz);
          const pH = crossing(i00, vAt(ix + 1, iz));
          const pV = crossing(i00, vAt(ix, iz + 1));
          for (const p of [pH, pV]) {
            if (!p) continue;
            // coast tangent = perpendicular of the shore-field gradient
            const eps = 6;
            const gx = shoreField(p.x + eps, p.z) - shoreField(p.x - eps, p.z);
            const gz = shoreField(p.x, p.z + eps) - shoreField(p.x, p.z - eps);
            const gl = Math.hypot(gx, gz) || 1;
            const tx = -gz / gl, tz = gx / gl;
            // jitter length/offset a touch so the dashes read as surf
            const j = CBZ.hash01(p.x, p.z, 8813);
            quads.push({ x: p.x, z: p.z, tx, tz, L: 2.2 + j * 2.4, Wd: 0.9 + j * 0.8 });
            if (quads.length >= 2600) break;
          }
        }
      }
      if (!quads.length) return;
      const fpos = new Float32Array(quads.length * 18);
      let fp = 0;
      const FY = -0.40;                    // just above the sea's wave crests
      for (const q of quads) {
        const hx = q.tx * q.L / 2, hz = q.tz * q.L / 2;      // along the coast
        const wx = -q.tz * q.Wd / 2, wz = q.tx * q.Wd / 2;   // across it
        const ax = q.x - hx - wx, az = q.z - hz - wz;
        const bx = q.x + hx - wx, bz = q.z + hz - wz;
        const cxq = q.x + hx + wx, czq = q.z + hz + wz;
        const dx = q.x - hx + wx, dz = q.z - hz + wz;
        fpos[fp++] = ax; fpos[fp++] = FY; fpos[fp++] = az;
        fpos[fp++] = bx; fpos[fp++] = FY; fpos[fp++] = bz;
        fpos[fp++] = cxq; fpos[fp++] = FY; fpos[fp++] = czq;
        fpos[fp++] = ax; fpos[fp++] = FY; fpos[fp++] = az;
        fpos[fp++] = cxq; fpos[fp++] = FY; fpos[fp++] = czq;
        fpos[fp++] = dx; fpos[fp++] = FY; fpos[fp++] = dz;
      }
      const fgeo = new THREE.BufferGeometry();
      fgeo.setAttribute("position", new THREE.BufferAttribute(fpos, 3));
      foamMat = new THREE.MeshBasicMaterial({
        color: 0xeef6f2, transparent: true, opacity: 0.4,
        depthWrite: false, fog: true,
      });
      const foamMesh = new THREE.Mesh(fgeo, foamMat);
      foamMesh.name = "legacy-continent-foam";
      foamMesh.renderOrder = 2;
      foamMesh.frustumCulled = false;
      foamMesh.matrixAutoUpdate = false;
      foamMesh.userData.terrain = true;
      city.root.add(foamMesh);
      const cityRoot = city.root;
      CBZ.onAlways(93.7, function () {     // runtime-only FX — Math-free pulse
        if (!cityRoot.visible || !foamMat) return;
        const tNow = (typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.001;
        foamMat.opacity = 0.3 + 0.14 * Math.sin(tNow * 1.25);
      });
    })();

    yield;
    // ---- dressing: trees + rocks, instanced -------------------------------
    // SUPERSEDED 2026-09-29 (owner: "too many trees", "much much thinner but
    // more intentional"): the carpet below became a PLACEMENT PLAN — see
    // "THE PLACEMENT PLAN" further down. The cell grid and the closure field
    // survive (closure still drives the krummholz band); the per-cell cluster
    // of 1-5 stems is gone.
    // THE CANOPY CARPET (world/forestlook.js). OWNER REFERENCE, coastal
    // Alaska: a wood is a continuous roof on the valley floors and lower
    // slopes — the terrain reads as bumps in the canopy, never as gaps
    // between lollipops — and it ENDS gradually, through broken clumps and
    // fingers up the gullies into scrub and then meadow. What stood here was
    // one tree per 46 m cell at a flat 34% chance: 10,083 stems over 190 km²,
    // i.e. 53 trees per square kilometre. That is not a thin forest, it is
    // parkland, and no amount of crown detail fixes a stem count that low.
    //
    // The cell grid is KEPT (it is what makes the expensive per-cell gates —
    // insideAnything over ~98 regions, the shore field, the authored-surface
    // carve — affordable at country scale); what changes is that a cell now
    // carries a CLUSTER whose size is the block's canopy closure, so density
    // varies continuously with stand mask, altitude, slope and gully instead
    // of being one constant. Everything remains hash01-driven: no sequential
    // stream exists here, so adding or removing a stem re-deals nothing.
    const FLOOK = CBZ.forestLook;
    // CARPET implies the whole scenery-scale stack (the kit's metre-authored
    // archetypes, TREES_V2's seating law and FOREST_V2's ecology), because it
    // reads VKIT.nominal for its heights and registers every stem with
    // world/treeaudit.js. Any one of those flags off = the previous world,
    // which is what makes each of them a real one-line revert.
    const CARPET = !!(FLOOK && CFG.FOREST_LOOK !== false && CFG.FOREST_CANOPY_CARPET !== false &&
      CBZ.vegetationKit && CFG.SCENERY_VEGETATION !== false &&
      CFG.CONTINENT_FOREST_V2 !== false && CFG.TREES_V2 !== false && CBZ.treeRegisterTree);
    // The relief ceiling this builder can actually produce, MEASURED (a 64x64
    // scan of its own height function), never a typed metre constant — the
    // altitude gradient is expressed as a fraction of it, so terrain work
    // that raises the country thins the wood in the same PLACES rather than
    // at the same height. Deterministic: a fixed grid over fixed bounds.
    /* THE PLACEMENT PLAN IS BAKED TOO (core/bakecache.js, "continent-trees").
       With the plate served from the cache, the 46 m cell pass and the plan
       below were ~2 s of the ~3 s left in this builder on the phone profile:
       every cell's biome dominance, closure and slope, every stem's ground
       gates, river distance and spacing. What they produce is a list of stems
       and shrubs, a pure function of the plate's inputs (its signature, which
       carries the forest look's version and knobs) and the city's bounds. A
       hit refills stemList / scrubList and skips both passes; the planting
       (transforms, colliders, tree audit, chunks) runs as always. The field
       stones' cells ride along (rk: the stone pass reads only their x, z).
       Only the CARPET world is baked. The forest look's audit counters are
       not replayed. */
    const TREE_ROLES = ["stand", "riparian", "hedgerow", "avenue", "specimen"];
    let TREE_SIG = null, TREE_BAKE = null;
    if (CARPET && PLATE_SIG && CBZ.bakeSig && CBZ.bakeGet) {
      try {
        TREE_SIG = CBZ.bakeSig("trees1|" + PLATE_SIG + "|" + CBZ.bakeHash({ city: [city.minX, city.maxX, city.minZ, city.maxZ],
          vk: !!CBZ.vegetationKit, tr: !!CBZ.treeRegisterTree, bd: !!CBZ.biomeBlendDominantAt, h: !!CBZ.hash01 }));
        TREE_BAKE = CBZ.bakeGet("continent-trees", TREE_SIG);
        if (TREE_BAKE && !(TREE_BAKE.st && TREE_BAKE.st.length % 8 === 0 && TREE_BAKE.sc && TREE_BAKE.sc.length % 5 === 0 && TREE_BAKE.m && TREE_BAKE.m.length === 10 &&
          TREE_BAKE.rk && TREE_BAKE.rk.length === TREE_BAKE.m[1] * 2)) TREE_BAKE = null;
      } catch (e) { TREE_SIG = null; TREE_BAKE = null; }
    }
    let reliefTop = TREE_BAKE ? TREE_BAKE.m[2] : 0;
    if (CARPET && !TREE_BAKE) {
      for (let i = 0; i <= 64; i++) {
        for (let j = 0; j <= 64; j++) {
          const y = reliefAt(minX + (maxX - minX) * (i / 64), minZ + (maxZ - minZ) * (j / 64));
          if (Number.isFinite(y) && y > reliefTop) reliefTop = y;
        }
      }
    }
    // The ALTITUDE the ecology reads is against a real treeline, not against
    // whatever the country happens to top out at: this is lowland country
    // (uplands in the 80s), and measuring it against its own summit put a
    // "treeline" on every 45 m hill and left the uplands bare — the reverse
    // of where woods stand.
    const altRef = Math.max(reliefTop, 320);
    const CELL = 46;
    const spots = [];
    for (let gx = minX + CELL / 2; !TREE_BAKE && gx < maxX; gx += CELL) {
      yield;
      for (let gz = minZ + CELL / 2; gz < maxZ; gz += CELL) {
        const h = CBZ.hash01 ? CBZ.hash01(Math.floor(gx), Math.floor(gz), 8803) : 1;
        const coverHit = CBZ.biomeBlendDominantAt ? CBZ.biomeBlendDominantAt(biomeBlends, gx, gz) : null;
        // Land-cover expansion changes ecology as well as colour: forest and
        // alpine transitions thicken with trees, farm verges stay sparse, and
        // the desert opens up. Density fades naturally with the same weight.
        let density = 0.34;
        if (coverHit) {
          if (coverHit.biome === "forest") density += 0.48 * coverHit.weight;
          else if (coverHit.biome === "snow") density += 0.20 * coverHit.weight;
          else if (coverHit.biome === "farmland") density -= 0.11 * coverHit.weight;
          else if (coverHit.biome === "desert") density -= 0.22 * coverHit.weight;
        }
        // `bareOk` keeps the (opt-in) field-stone scatter on its old cells.
        const bareOk = h <= Math.max(0.08, Math.min(0.84, density));
        // CARPET: every cell is judged by the placement plan below (stand
        // edge, treeline, riparian, specimen...), never by a flat accept
        // coin — a coin per cell is exactly the "random scatter" the owner
        // rejected. Legacy path keeps its coin.
        if (!CARPET && h > Math.max(0.08, Math.min(0.84, density))) continue;
        const jx = gx + ((CBZ.hash01 ? CBZ.hash01(gx, gz, 8804) : 0.5) - 0.5) * CELL * 0.8;
        const jz = gz + ((CBZ.hash01 ? CBZ.hash01(gx, gz, 8805) : 0.5) - 0.5) * CELL * 0.8;
        if (insideAnything(jx, jz, 14)) continue;            // never dress a place
        if (frontier && frontier.near(jx, jz, 12)) continue; // road shoulder/lookouts stay physically clear
        // The underlay triangles are cut away beneath every authored world
        // surface, including a few meshes whose footprint is slightly wider
        // than its gameplay region (the mainland floor is the common case).
        // Use that exact carve oracle here too: otherwise a tree can survive
        // over a removed triangle and appear to grow straight out of the sea.
        if (insideAuthoredSurface(jx, jz, 12)) continue;
        if (COAST && shoreField(jx, jz) < 16) continue;      // never dress the water/sand
        // FOREST_V2 ecological rejection (adopted from the reference forest —
        // see tools/adoption-terrain-forest.md): slope limit / treeline fade /
        // clearing mask. All hash01/noise2, so adding these gates shifts NO
        // other placement (nothing rides a sequential rng stream). Steep ground
        // is kept but flagged so the build turns it into scree, not trees.
        let steep = false, closure = 0, storey = "canopy", grad = null, slopeV = 0, curvV = 0;
        if (CFG.CONTINENT_FOREST_V2 !== false) {
          const reliefY = reliefAt(jx, jz);
          const e = 4;                                        // slope: 2-tap finite diff of the SAME height fn the prop sits on
          const sxg = reliefAt(jx + e, jz) - reliefAt(jx - e, jz);
          const szg = reliefAt(jx, jz + e) - reliefAt(jx, jz - e);
          const slope = Math.sqrt(sxg * sxg + szg * szg) / (2 * e);   // rise/run
          steep = slope > 0.85;                               // ridge faces -> rock, not tree
          slopeV = slope;
          if (CARPET) {
            // CURVATURE, at gully scale (18 m) and normalised by the relief
            // ceiling so it means the same thing in flat country and in
            // mountains: negative in a concave draw, positive on a convex
            // ridge. This is the term that sends the wood UP the gullies
            // after the open slope beside it has already given out.
            const q = 18;
            const avg4 = (reliefAt(jx + q, jz) + reliefAt(jx - q, jz) +
              reliefAt(jx, jz + q) + reliefAt(jx, jz - q)) * 0.25;
            const curv = (reliefY - avg4) / Math.max(0.5, 0.05 * reliefTop);
            curvV = curv;
            closure = FLOOK.closure(jx, jz, {
              relief: reliefY, top: altRef, slope: slope, curv: curv,
              cover: coverHit && coverHit.biome, weight: coverHit && coverHit.weight,
              site: "continent",
            });
            storey = FLOOK.storey(jx, jz, closure);
            // "none" is NOT dropped any more: open meadow is where the plan
            // decides on a lone specimen or a hilltop clump (or nothing).
            grad = { gx: sxg / (2 * e), gz: szg / (2 * e), alt: reliefY / altRef };
          } else {
            const treeline = smooth01((22 - reliefY) / 7);    // canopy thins out on the high ridges
            const clearing = noise2(jx, jz, 240, 8815);       // low-freq meadow/clearing field
            const keep = steep ? 0.55 : treeline * smooth01((clearing - 0.30) / 0.22);
            const die = CBZ.hash01 ? CBZ.hash01(jx, jz, 8816) : 0.5;
            if (die > 0.05 + keep * 0.9) continue;            // clearing / treeline reject
          }
        }
        // `bareOk` is what keeps the STONE scatter exactly where it was: the
        // stand mask may only ever add cells, and a cell that exists only
        // because a wood grows there must not also deal a field stone into
        // country that never had one (that is 7k pebbles and ~0.7M triangles
        // of pure noise, and the owner asked for FEWER geometric rocks).
        spots.push({ x: jx, z: jz, h, cover: coverHit, steep: steep, c: closure, storey: storey, grad: grad, bare: bareOk,
          slope: slopeV, curv: curvV });
      }
    }
    if (TREE_BAKE) {
      // the baked plan's field-stone cells, in their order: bare, not a tree
      // spot (h 1, no cover), not scrub (the stone pass reads x and z only)
      const R = TREE_BAKE.rk;
      for (let i = 0; i < R.length; i += 2) spots.push({ x: R[i], z: R[i + 1], h: 1, cover: null, steep: false, c: 0, storey: "rock", grad: null, bare: true, slope: 0, curv: 0 });
    }
    if (spots.length || (TREE_BAKE && TREE_BAKE.m[0] > 0)) {
      const V2 = CFG.CONTINENT_FOREST_V2 !== false;
      const VKIT = CBZ.vegetationKit;
      const SCENERY = !!(V2 && VKIT && CFG.SCENERY_VEGETATION !== false);
      // TREES_V2 (config.js): the blob-canopy tree was physically impossible
      // at the margins — the trunk sank only 0.06 into relief that allows
      // ~40° slopes (the downhill edge floated), and the blob's base pole
      // touched the trunk top at literally ONE POINT (zero embed). V2 seats
      // the trunk below the LOWEST footprint sample and sinks the blob base
      // 0.55·sc into the trunk top, then registers every tree with
      // world/treeaudit.js. Same 3 InstancedMeshes; zero new hash01/rng
      // structure (hash-driven placement is untouched).
      const TREES2 = V2 && !!(CFG.TREES_V2 !== false && CBZ.treeRegisterTree);
      if (TREES2 && CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("continent");
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      function isTreeSpot(s) {
        if (V2 && s.steep) return false;                     // steep ground -> scree, never a tree
        if (s.cover && (s.cover.biome === "forest" || s.cover.biome === "snow")) return true;
        if (s.cover && s.cover.biome === "desert") return false;
        return s.h < (s.cover && s.cover.biome === "farmland" ? 0.14 : 0.24);
      }
      // ONE TREE GRAMMAR (world/treeaudit.js §2). OWNER: "there's a type of
      // tree that's this weird geometric shit with a very thin trunk... and
      // that's the same type of tree that we have on MOST TERRAIN. That type
      // sucks... the type that has two cones looks nice, and that needs to
      // replace the other trees in the game."
      //
      // "Most terrain" IS THIS FILE. The Backcountry underlay is the biggest
      // vegetated region in the world and every tree on it was a squashed
      // icosahedron teardrop on a BOX. The blob is retired; the canopy is now
      // the shared two-whorl cone stack, authored in the blob's own unit
      // envelope (base y=0, tip y=1, max radius 1) so every placement number
      // below — and therefore CBZ.treeAudit()'s trunk/canopy overlap — is
      // untouched. The AO ramp the blob baked into its `color` attribute is
      // carried over by the factory (`ao:true`), so canopyMat keeps
      // vertexColors and the one-draw-call depth read survives the swap.
      // The BOX TRUNK is likewise replaced by the shared tapered bole, which
      // brings the roots with it: 0.34-0.86 m of timber standing out of the
      // ground with nothing holding it there was the "not connected to the
      // ground" half of the same complaint.
      // Deliberately ANDed with V2: CONTINENT_FOREST_V2=false is this file's
      // documented one-line revert to the pre-blob backcountry (a plain cone
      // on a centred box), and a half-applied grammar would leave that path
      // with a base-at-0 bole positioned as if it were still centred — i.e.
      // every trunk half-buried. One flag reverts one world.
      const GRAM = !!(V2 && CFG.TREES_ONE_GRAMMAR !== false && CBZ.treeCrownGeo);
      // Blob canopy (LEGACY, flag-off path): a low-poly squashed icosahedron
      // (20 faces, non-indexed -> flat-shaded chunky facets = voxel look)
      // tapered into a teardrop with a small baked lump, base at y=0. A
      // dark-underside -> bright-crown AO ramp is baked into the vertex
      // `color` attribute; per-instance green rides `instanceColor` (r128:
      // vColor = color(AO) *= instanceColor).
      function blobCanopyGeo() {
        if (CBZ.treeGrammarLegacy) CBZ.treeGrammarLegacy("continent");
        const g = new THREE.IcosahedronGeometry(1, 0);
        const pos = g.attributes.position, N = pos.count;
        const colors = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          const ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);
          const hh = (uy + 1) / 2;                            // 0 base .. 1 crown
          const taper = 1 - 0.60 * hh;
          const lump = 1 + 0.16 * Math.sin(ux * 3.1) * Math.sin(uy * 2.7 + 1.3) * Math.sin(uz * 3.5 + 2.1);
          const r = taper * lump;
          pos.setXYZ(i, ux * r, hh, uz * r);                 // base y=0, crown y~1
          const ao = 0.55 + 0.45 * hh;
          colors[i * 3] = ao; colors[i * 3 + 1] = ao; colors[i * 3 + 2] = ao;
        }
        pos.needsUpdate = true;
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
      }
      // ---- THE PLACEMENT PLAN ----------------------------------------
      // OWNER 2026-09-29: "theres too many trees lol" / "rn they are just
      // random scatter" / "it can be much much thinner but more intentional".
      // What stood here was a CLUSTER PASS: every 46 m cell with any closure
      // carried 1-5 stems dealt at random offsets, and every accepted cell
      // kept at least one — ~48.6k stems in a salt-and-pepper carpet that
      // covered open country and forest alike, with the stems' offsets never
      // re-checked against the road, the lots or the shore.
      //
      // Now every tree has a REASON to stand where it stands:
      //   STAND      coherent woods with an edge: a core, a thinning margin,
      //              a treeline that gully fingers push higher, species in
      //              groups (conifer up high and on steep ground, broadleaf in
      //              valleys and by water) — world/forestlook.js stand().
      //   RIPARIAN   a broken line of broadleaf along the river's banks.
      //   HEDGEROW   windbreak lines along field edges on farm country.
      //   AVENUE     even rows either side of the frontier highway, on some
      //              stretches, set back from the shoulder.
      //   SPECIMEN   a small clump on a hilltop, a lone tree on a rise.
      // Open land between them stays OPEN. Every stem position is gated
      // (roads, places, authored surfaces, shore, river, steep ground) and
      // spaced from its neighbours, so nothing grows out of a road, a lot or
      // the water and no two trunks stack. Everything is a position hash —
      // no sequential stream — so the world is identical on every load.
      // Knobs: CBZ.CONFIG.TREE_DENSITY.{backcountry,riparian,hedgerow,avenue,
      // specimen} and CBZ.CONFIG.TREE_CLUSTER (world/forestlook.js).
      const stemList = [], scrubList = [];
      const planStats = { stand: 0, riparian: 0, hedgerow: 0, avenue: 0, specimen: 0, clump: 0, rejected: 0 };
      if (CARPET && TREE_BAKE) {
        // the baked plan: the same stems and shrubs in the same order
        const S = TREE_BAKE.st, K = TREE_BAKE.sc, M = TREE_BAKE.m;
        for (let i = 0; i < S.length; i += 8) {
          const f = S[i + 7];
          stemList.push({ x: S[i], z: S[i + 1], conifer: (f & 1) === 1, c: S[i + 2], sc: S[i + 3],
            grad: { gx: S[i + 4], gz: S[i + 5], alt: S[i + 6] }, role: TREE_ROLES[f >> 1] });
        }
        for (let i = 0; i < K.length; i += 5) scrubList.push({ x: K[i], z: K[i + 1], grad: K[i + 2] !== K[i + 2] ? null : { gx: K[i + 2], gz: K[i + 3], alt: K[i + 4] } });
        planStats.stand = M[3]; planStats.riparian = M[4]; planStats.hedgerow = M[5]; planStats.avenue = M[6];
        planStats.specimen = M[7]; planStats.clump = M[8]; planStats.rejected = M[9];
      } else if (CARPET) {
        const DEN = FLOOK.density, CK = FLOOK.cluster();
        const H01 = CBZ.hash01 || function () { return 0.5; };
        // ---- spacing: an 8 m bucket grid of planted trunks
        const TB = 8, taken = new Map();
        function roomAt(x, z, r) {
          const bx = Math.floor(x / TB), bz = Math.floor(z / TB), span = Math.ceil(r / TB);
          for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
            const L = taken.get((bx + i) + "|" + (bz + j));
            if (!L) continue;
            for (let k = 0; k < L.length; k += 2) {
              const dx = L[k] - x, dz = L[k + 1] - z;
              if (dx * dx + dz * dz < r * r) return false;
            }
          }
          return true;
        }
        function claimAt(x, z) {
          const key = Math.floor(x / TB) + "|" + Math.floor(z / TB);
          let L = taken.get(key); if (!L) { L = []; taken.set(key, L); }
          L.push(x, z);
        }
        // ---- the river, for riparian lines and moisture
        // EVERY river, not just the harbour's: the Kings River, its outlet to
        // the sea and the Mercy River all carry riparian woods, and every
        // lake gets a broken ring of them (owner: "trees are random scatter"
        // — along water is exactly where a tree has a reason to be).
        const RIVS = waterBodies.filter(function (b) {
          return b && b.kind === "path" && b.pts && b.pts.length > 1;
        }).map(function (b) {
          const hv = Array.isArray(b.half) ? b.half : b.pts.map(function () { return +b.half || 40; });
          // per-segment box + widest half, for the same exact pruning as
          // pathBodyField: a segment whose box is past the best distance so far
          // cannot win the minimum
          const P = b.pts, bx = new Float64Array((P.length - 1) * 5);
          for (let i = 0; i + 1 < P.length; i++) {
            const o = i * 5;
            bx[o] = Math.min(P[i].x, P[i + 1].x); bx[o + 1] = Math.max(P[i].x, P[i + 1].x);
            bx[o + 2] = Math.min(P[i].z, P[i + 1].z); bx[o + 3] = Math.max(P[i].z, P[i + 1].z);
            bx[o + 4] = Math.max(hv[i], hv[i + 1]);
          }
          return { pts: b.pts, half: hv, box: bx };
        });
        const LAKES = waterBodies.filter(function (b) { return b && b.kind === "circle" && b.r > 0; });
        function riverDist(x, z) {
          let best = Infinity;
          for (let r = 0; r < RIVS.length; r++) {
            const d = oneRiverDist(RIVS[r], x, z);
            if (d < best) best = d;
          }
          return best;
        }
        function oneRiverDist(RIV, x, z) {
          const P = RIV.pts, Hf = RIV.half, BX = RIV.box;
          let best = Infinity;
          for (let i = 0; i + 1 < P.length; i++) {
            if (best < Infinity) {
              const o = i * 5;
              const ex = BX[o] - x > 0 ? BX[o] - x : (x - BX[o + 1] > 0 ? x - BX[o + 1] : 0);
              const ez = BX[o + 2] - z > 0 ? BX[o + 2] - z : (z - BX[o + 3] > 0 ? z - BX[o + 3] : 0);
              if (ex - BX[o + 4] >= best || ez - BX[o + 4] >= best || Math.sqrt(ex * ex + ez * ez) - BX[o + 4] >= best) continue;
            }
            const ax = P[i].x, az = P[i].z, vx = P[i + 1].x - ax, vz = P[i + 1].z - az;
            const L2 = vx * vx + vz * vz;
            let t = L2 > 0 ? ((x - ax) * vx + (z - az) * vz) / L2 : 0;
            t = t < 0 ? 0 : (t > 1 ? 1 : t);
            const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t)) - (Hf[i] + (Hf[i + 1] - Hf[i]) * t);
            if (d < best) best = d;
          }
          return best;
        }
        function slopeAt(x, z) {
          const e = 4;
          const sx = reliefAt(x + e, z) - reliefAt(x - e, z), sz = reliefAt(x, z + e) - reliefAt(x, z - e);
          return { gx: sx / (2 * e), gz: sz / (2 * e), s: Math.sqrt(sx * sx + sz * sz) / (2 * e) };
        }
        // EVERY STEM is gated where it actually stands (the old pass gated
        // the cell centre and then threw stems up to 21 m off it).
        function groundOK(x, z) {
          if (x < minX + 20 || x > maxX - 20 || z < minZ + 20 || z > maxZ - 20) return false;
          if (insideAnything(x, z, 10)) return false;             // towns, lots, plazas, biomes, links
          if (frontier && frontier.near(x, z, 8)) return false;   // road + shoulder + lookouts
          if (insideAuthoredSurface(x, z, 8)) return false;       // never over a carved-away triangle
          if (COAST && shoreField(x, z) < 16) return false;       // sand, surf, river banks' water edge
          return true;
        }
        // Plant one stem if the ground and its neighbours allow it.
        function stem(x, z, role, o) {
          o = o || {};
          if (!groundOK(x, z)) { planStats.rejected++; return false; }
          if (!roomAt(x, z, o.sep || 7)) { planStats.rejected++; return false; }
          const sl = slopeAt(x, z);
          if (sl.s > 0.85) { planStats.rejected++; return false; }  // scree, not a tree
          const y = reliefAt(x, z);
          const alt = Math.max(0, y / altRef);
          let conifer = false;
          if (o.conifer != null) conifer = o.conifer;
          else conifer = FLOOK.species(x, z, { alt: alt, slope: sl.s, wet: o.wet || 0, site: "continent" }).conifer;
          claimAt(x, z);
          stemList.push({ x: x, z: z, conifer: conifer, c: o.c == null ? 0.4 : o.c, sc: o.sc || 1,
            grad: { gx: sl.gx, gz: sl.gz, alt: alt }, role: role });
          planStats[role]++;
          return true;
        }

        // ---- 1. STANDS, cell by cell --------------------------------------
        const dStand = DEN("backcountry"), dSpec = DEN("specimen");
        let nth = 0;
        for (const s of spots) {
          if (!(++nth & 127)) yield;
          if (s.steep) continue;
          if (s.cover && s.cover.biome === "desert" && (s.cover.weight || 0) > 0.5) continue;
          const alt = s.grad ? s.grad.alt : 0;
          const rd = RIVS.length ? riverDist(s.x, s.z) : Infinity;
          const wet = Math.max(Math.min(1, Math.max(0, -s.curv * 2)), rd < 200 ? 1 - rd / 200 : 0);
          const inside = FLOOK.stand(s.x, s.z, {
            cover: s.cover && s.cover.biome, weight: s.cover && s.cover.weight,
            alt: alt, slope: s.slope, curv: s.curv, wet: wet, area: "backcountry",
            // woods are the uplands' and the slopes' (and the wet hollows'):
            // open plain is meadow unless the stand field is strong there
            bias: -0.19 + woodBias(s.x, s.z) + 0.09 * smooth01((s.slope - 0.06) / 0.20),
          });
          if (inside > 0) {
            // core: ~2.3 stems a cell (crowns ~25 m across at ~30 m pitch =
            // a near-closed roof with real gaps); margin: 0..0.5 stem,
            // pulled toward the cell centre by TREE_CLUSTER so the edge
            // breaks into groups rather than dissolving into sprinkles.
            const nExp = dStand * (inside < 0.5 ? inside : 0.5 + (inside - 0.5) * 3.6);
            let n = Math.floor(nExp) + (H01(s.x, s.z, 8830) < nExp - Math.floor(nExp) ? 1 : 0);
            if (n > 4) n = 4;
            const spread = CELL * (inside >= 0.5 ? 0.94 : 0.94 - 0.50 * CK);
            for (let k = 0; k < n; k++) {
              const px = s.x + (H01(s.x + k * 97.3, s.z - k * 61.7, 8831) - 0.5) * spread;
              const pz = s.z + (H01(s.x - k * 71.9, s.z + k * 53.1, 8832) - 0.5) * spread;
              stem(px, pz, "stand", { wet: wet, c: Math.max(0.3, inside), sep: 8 });
            }
            continue;
          }
          // OPEN LAND. Krummholz belongs to the treeline band only — a
          // shrub scatter across a lowland meadow was more random filler.
          if (s.storey === "scrub" && alt > 0.40) { scrubList.push(s); continue; }
          if (s.cover && s.cover.biome === "farmland" && (s.cover.weight || 0) > 0.45) continue;  // fields stay fields
          // A HILLTOP CLUMP: convex ground, a few trees standing together.
          if (s.curv > 0.18 && H01(s.x, s.z, 8841) < 0.06 * dSpec) {
            const size = 2 + Math.round(CK * 3);
            const rad = 6 + (1 - CK) * 14;
            const a0 = H01(s.x, s.z, 8842) * Math.PI * 2;
            let got = 0;
            for (let k = 0; k < size; k++) {
              const a = a0 + k * 2.39996, r = k === 0 ? 0 : rad * (0.45 + 0.55 * H01(s.x + k, s.z - k, 8843));
              if (stem(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, "specimen", { sep: 6, c: 0.3 })) got++;
            }
            if (got) planStats.clump++;
            continue;
          }
          // A LONE SPECIMEN on a rise: big, broad, alone.
          if (s.curv > 0.04 && H01(s.x, s.z, 8844) < 0.018 * dSpec) {
            stem(s.x, s.z, "specimen", { sep: 30, sc: 1.15, c: 0.2, conifer: alt > 0.5 });
          }
        }

        // ---- 2. RIPARIAN: belts of wet woodland along the banks --------------
        // This was ONE FILE of equal trees 18-25 m back from the water every
        // 16 m, both banks, the same distance all the way: from the air two
        // dotted lines drawn along the river. A river grows a BELT: willow
        // and alder from the top of the bank back 15-60 m, thick in some
        // reaches, thin in others, broken by open banks where the meadow runs
        // down to the water; trees in it stand in clumps, not in a row.
        const dRip = DEN("riparian");
        for (let rv = 0; rv < RIVS.length && dRip > 0; rv++) {
          const P = RIVS[rv].pts, Hf = RIVS[rv].half;
          const STEP_R = 10 / Math.max(0.25, Math.min(3, dRip));
          for (let i = 0; i + 1 < P.length; i++) {
            const ax = P[i].x, az = P[i].z, vx = P[i + 1].x - ax, vz = P[i + 1].z - az;
            const L = Math.hypot(vx, vz); if (!(L > 1)) continue;
            const tx = vx / L, tz = vz / L, nx = -tz, nz = tx;
            yield;
            for (let u = 0; u < L; u += STEP_R) {
              const cx = ax + tx * u, cz = az + tz * u;
              const half = Hf[i] + (Hf[i + 1] - Hf[i]) * (u / L);
              for (const side of [-1, 1]) {
                // the reach: a belt, a thin fringe, or open bank (a 420 m field)
                const reach = FLOOK.noise(cx + side * 1000, cz, 420, 8850);
                if (reach < 0.3) continue;
                const deep = 18 + 55 * Math.min(1, (reach - 0.3) / 0.4) * (0.35 + 0.65 * FLOOK.noise(cx, cz + side * 700, 160, 8854));
                // clumps: a 45 m field decides where along the reach the trees gather
                const clump = FLOOK.noise(cx - side * 300, cz, 45, 8858);
                const n = clump > 0.5 ? Math.max(2, Math.round(deep / 13)) : (clump > 0.3 ? 1 : 0);
                for (let k = 0; k < n; k++) {
                  const jit = (H01(cx - side, cz + k * 5.3, 8852) - 0.5) * STEP_R * 1.6;
                  const sc = 0.72 + H01(cx + k, cz, 8853) * 0.45;
                  // where the valley side is too steep at the bank, the tree
                  // stands at the top of it: step out until the ground holds one
                  let off = half + 17 + H01(cx + k * 3.1, cz + side, 8851) * deep;
                  for (let tries = 0; tries < 4; tries++, off += 7) {
                    if (stem(cx + nx * off * side + tx * jit, cz + nz * off * side + tz * jit, "riparian",
                      { conifer: false, wet: 1, sep: 6.5, c: 0.6, sc: sc })) break;
                  }
                }
              }
            }
          }
        }

        // ---- 2b. LAKESHORE: a broken ring of wet woodland round each lake ----
        for (let lk = 0; lk < LAKES.length && dRip > 0; lk++) {
          const Lb = LAKES[lk];
          const nA = Math.max(24, Math.round(2 * Math.PI * Lb.r / (15 / Math.max(0.25, Math.min(3, dRip)))));
          for (let a = 0; a < nA; a++) {
            const ang = a / nA * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
            // find the real (lobed) bank along this bearing
            let bank = -1;
            for (let rr = Lb.r * 0.72; rr <= Lb.r + 8; rr += 6) {
              if (inlandWaterField(Lb.cx + ca * rr, Lb.cz + sa * rr) >= 0) { bank = rr; break; }
            }
            if (bank < 0) continue;
            const bx = Lb.cx + ca * bank, bz = Lb.cz + sa * bank;
            if (FLOOK.noise(bx, bz, 220, 8855) < 0.45) continue;     // reaches with and without trees
            const off = 20 + H01(bx, bz, 8856) * 10;
            stem(bx + ca * off, bz + sa * off, "riparian",
              { conifer: false, wet: 1, sep: 11, c: 0.5, sc: 0.85 + H01(bx, bz, 8857) * 0.2 });
          }
        }

        // ---- 2c. SHELTER BELTS round the country estates ----------------------
        // A walled estate in open country is ringed by planted trees: the belt
        // is what makes a lawn a property rather than a square cut out of a
        // field (owner, of the presidential estate: "a square lawn").
        for (let eb = 0; eb < authoredSurfaceBounds.length; eb++) {
          const B = authoredSurfaceBounds[eb];
          if (!/^gov-(execmansion|governor|capitol|finca|cliffhouse|compound|freeport|agency|defence)/.test(B.name || "")) continue;
          const OFF = 18, BSTEP = 16;
          const sides = [
            [B.minX - OFF, B.minZ - OFF, B.maxX + OFF, B.minZ - OFF], [B.minX - OFF, B.maxZ + OFF, B.maxX + OFF, B.maxZ + OFF],
            [B.minX - OFF, B.minZ - OFF, B.minX - OFF, B.maxZ + OFF], [B.maxX + OFF, B.minZ - OFF, B.maxX + OFF, B.maxZ + OFF],
          ];
          for (const sd of sides) {
            const L = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), n = Math.floor(L / BSTEP);
            for (let k = 0; k <= n; k++) {
              const t = k / Math.max(1, n);
              const px = sd[0] + (sd[2] - sd[0]) * t, pz = sd[1] + (sd[3] - sd[1]) * t;
              if (H01(px, pz, 8858) < 0.10) continue;
              const j = (H01(px, pz, 8859) - 0.5) * 4;
              stem(px + (sd[0] === sd[2] ? j : 0), pz + (sd[1] === sd[3] ? j : 0), "hedgerow",
                { conifer: H01(px, pz, 8867) < 0.35, sep: 9, c: 0.4, sc: 0.9 + H01(px, pz, 8868) * 0.2 });
            }
          }
        }

        // ---- 3. HEDGEROWS: on the edges of the fields the ground paints ------
        // They used to stand on a 190 m world grid, every line north-south or
        // east-west, whatever the fields did. Now every farm's own field edges
        // are walked (fieldParcel's farms, strips and fields, above): each
        // edge is planted or not as a whole, so a hedge runs one field side
        // and stops at the corner; it stops where the farm's land ends; the
        // trees in it are uneven in size and spacing, with gaps for a gate.
        const dHedge = DEN("hedgerow");
        if (dHedge > 0) {
          const pickP = Math.min(1, 0.22 * dHedge), F = {}, Sg = {};
          const R = FARM_CELL * 0.95;                    // a farm's land reaches no farther than this from its steading
          const i0 = Math.floor(minX / FARM_CELL) - 1, i1 = Math.floor(maxX / FARM_CELL) + 1;
          const j0 = Math.floor(minZ / FARM_CELL) - 1, j1 = Math.floor(maxZ / FARM_CELL) + 1;
          const planted = function (x, z, inFarm) {
            const fa = farmAt(x, z);
            if (fa.i !== F.i || fa.j !== F.j) return;                     // that is the next farm's land
            if (H01(x, z, 8863) < 0.1) return;                             // the odd gap / dead stem
            stem(x, z, "hedgerow", { conifer: false, sep: 9, c: 0.35, sc: 0.64 + H01(x, z, 8864) * 0.32 });
          };
          const walk = function (u0, v0, u1, v1, key) {
            // one field edge in farm F's frame, (u0,v0) -> (u1,v1)
            const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
            const mx = F.x + mu * F.ca - mv * F.sa, mz = F.z + mu * F.sa + mv * F.ca;
            if (mx < minX + 30 || mx > maxX - 30 || mz < minZ + 30 || mz > maxZ - 30) return;
            const cov = CBZ.biomeBlendDominantAt ? CBZ.biomeBlendDominantAt(biomeBlends, mx, mz) : null;
            const inFarm = cov && cov.biome === "farmland" && (cov.weight || 0) >= 0.45;
            if (H01(key, F.i * 31 + F.j, 8860) > (inFarm ? pickP : pickP * 0.3)) return;
            if (!inFarm && fieldWeightAt(mx, mz) < 0.55) return;
            const L = Math.hypot(u1 - u0, v1 - v0);
            const gate = H01(key, mu, 8865) * L;          // a gap for the field gate
            for (let s = 6 + H01(mu, key, 8866) * 8; s < L - 4; s += 11 + H01(s, key, 8862) * 12) {
              if (Math.abs(s - gate) < 9) continue;
              const t = s / L, jit = (H01(s + key, mu, 8867) - 0.5) * 3.5;
              const pu = u0 + (u1 - u0) * t, pv = v0 + (v1 - v0) * t;
              const nu = -(v1 - v0) / L, nv = (u1 - u0) / L;
              const qu = pu + nu * jit, qv = pv + nv * jit;
              planted(F.x + qu * F.ca - qv * F.sa, F.z + qu * F.sa + qv * F.ca, inFarm);
            }
          };
          for (let fi = i0; fi <= i1; fi++) for (let fj = j0; fj <= j1; fj++) {
            farmOf(fi, fj, F);
            if (F.x < minX - R || F.x > maxX + R || F.z < minZ - R || F.z > maxZ + R) continue;
            if (!(++nth & 7)) yield;
            const r0 = Math.floor(-R / F.B), r1 = Math.ceil(R / F.B);
            for (let row = r0; row <= r1; row++) {
              stripOf(F, row, Sg);
              const v = row * F.B;
              const c0 = Math.floor((-R + Sg.off) / Sg.A), c1 = Math.ceil((R + Sg.off) / Sg.A);
              for (let col = c0; col <= c1; col++) {
                const ua = col * Sg.A - Sg.off, ub = ua + Sg.A;
                walk(ua, v, ub, v, Sg.rk + col * 13.1);                    // the strip's lower side under this field
                walk(ua, v, ua, v + F.B, Sg.rk + col * 13.1 + 0.5);        // the field's end
              }
            }
          }
        }

        // ---- 4. AVENUES along the frontier highway ----------------------------
        // Stretches of 480 m are planted as a unit, both sides, evenly
        // spaced, same age (near-equal size), 14.5 m off the centreline —
        // 8.5 m back from the asphalt edge.
        const dAve = DEN("avenue");
        if (frontier && frontier.defs && dAve > 0) {
          const STRETCH = 480, ASTEP = 24, OFF = 14.5;
          for (const d of frontier.defs) {
            const n = Math.floor(d.len / STRETCH);
            for (let k = 0; k < n; k++) {
              const t0 = -d.len / 2 + k * STRETCH;
              const cx = d.vertical ? d.x : d.x + t0 + STRETCH / 2, cz = d.vertical ? d.z + t0 + STRETCH / 2 : d.z;
              if (H01(cx, cz, 8870) > Math.min(1, 0.28 * dAve)) continue;
              const sz = 0.92 + H01(cx, cz, 8871) * 0.10;
              // planted together, but trees die and are replaced: the pitch
              // wanders 19-29 m, the odd one is gone or young, and no two
              // stand at exactly the same distance from the road
              for (const side of [-1, 1]) {
                for (let u = 30 + H01(cx, cz + side, 8872) * 8; u < STRETCH - 30; u += 19 + H01(cx + u, cz - side, 8873) * 10) {
                  const along = t0 + u, hh = H01(cx + u * side, cz, 8874);
                  if (hh < 0.12) continue;
                  const off = OFF + (H01(cx - u, cz + side * 3, 8875) - 0.5) * 2.4;
                  const px = d.vertical ? d.x + side * off : d.x + along;
                  const pz = d.vertical ? d.z + along : d.z + side * off;
                  stem(px, pz, "avenue", { conifer: false, sep: 10, c: 0.3, sc: sz * (hh < 0.22 ? 0.62 : 0.88 + 0.24 * H01(px, pz, 8876)) });
                }
              }
            }
          }
        }
      }
      const nTree = CARPET ? stemList.length : spots.filter(isTreeSpot).length;
      const nRock = Math.max(1, CARPET
        ? (TREE_BAKE ? TREE_BAKE.m[1] : spots.filter(function (s) { return s.bare && s.storey !== "scrub" && s.storey !== "none" && !isTreeSpot(s); }).length)
        : spots.length - nTree);
      if (TREE_SIG && !TREE_BAKE && CBZ.bakePut) {
        const S = new Float64Array(stemList.length * 8), K = new Float64Array(scrubList.length * 5);
        for (let i = 0; i < stemList.length; i++) {
          const t = stemList[i], g = t.grad, o = i * 8;
          S[o] = t.x; S[o + 1] = t.z; S[o + 2] = t.c; S[o + 3] = t.sc;
          S[o + 4] = g ? g.gx : NaN; S[o + 5] = g ? g.gz : NaN; S[o + 6] = g ? g.alt : NaN;
          S[o + 7] = (t.conifer ? 1 : 0) | (Math.max(0, TREE_ROLES.indexOf(t.role)) << 1);
        }
        for (let i = 0; i < scrubList.length; i++) {
          const s = scrubList[i], g = s.grad, o = i * 5;
          K[o] = s.x; K[o + 1] = s.z; K[o + 2] = g ? g.gx : NaN; K[o + 3] = g ? g.gz : NaN; K[o + 4] = g ? g.alt : NaN;
        }
        const rocks = spots.filter(function (s) { return s.bare && s.storey !== "scrub" && s.storey !== "none" && !isTreeSpot(s); });
        const RK = new Float64Array(rocks.length * 2);
        for (let i = 0; i < rocks.length; i++) { RK[i * 2] = rocks[i].x; RK[i * 2 + 1] = rocks[i].z; }
        CBZ.bakePut("continent-trees", TREE_SIG, { st: S, sc: K, rk: RK, m: new Float64Array([spots.length, rocks.length, reliefTop,
          planStats.stand, planStats.riparian, planStats.hedgerow, planStats.avenue, planStats.specimen, planStats.clump, planStats.rejected]) });
      }
      // Backcountry is the kit's landscape consumer: same metre-authored scale
      // and irregular mass as Redhollow, but the lighter landscape archetypes
      // avoid multiplying close-detail roots/limbs across ~10k far cells.
      const TRUNK_BASED = !!(SCENERY || (GRAM && CBZ.treeTrunkGeo));
      const trunkG = SCENERY ? VKIT.geometry("landscape-wood")
        : (TRUNK_BASED
          ? CBZ.treeTrunkGeo({ rTop: 0.19, rBase: 0.30, h: 1, seg: 5, roots: 4, spread: 2.4, flare: 1.5, site: "continent" })
          : new THREE.BoxGeometry(0.5, 2.6, 0.5));
      const canopyG = SCENERY ? VKIT.geometry("landscape-crown")
        : (GRAM
          ? CBZ.treeCrownGeo({ tiers: 2, r: 1, h: 1, seg: 6, taper: 0.71, ao: true, aoLow: 0.55, site: "continent" })
          : (V2 ? blobCanopyGeo() : new THREE.ConeGeometry(2.0, 4.4, 6)));
      // ---- BACKCOUNTRY BOULDERS: GONE (WILD_ROCK_SCATTER, default false) ---
      // OWNER: "in the wilderness there are little green and little gray rocks
      // — these little geometric things. Get rid of those... You can have
      // small rocks, but not these, like, boulders." A BoxGeometry(1.6,1.1,
      // 1.4) under a scale of 0.8-1.5 is a 1.3-2.4 m grey CUBE, one per
      // non-tree cell across the entire Backcountry — the literal object in
      // the complaint, and the most geometric thing in the wilderness.
      // It becomes a genuinely SMALL fractured stone through
      // world/rockscliffs.js — the ONE rock factory in this game, whose
      // scrape algorithm chips real planar fracture facets instead of
      // presenting six flat sides. SMALL_ROCK is the linear shrink; at 0.30
      // the boulder becomes a 0.4-0.7 m stone standing ~0.35 m proud, which
      // is UNDER physics.js's 0.45 STEP_UP — so it also stops being a thing
      // you have to steer around, and its collider goes with it (see below).
      // Placement is 100% hash01-driven here, so removing/keeping instances
      // cannot re-deal anything: there is no sequential stream to disturb.
      const BIG_ROCKS = CFG.WILD_ROCK_SCATTER === true;
      // Both sizes are opt-in. Empty country is preferable to a repeated field
      // of geometric stones, especially where this underlay crosses the desert.
      const SMALL_ROCK = BIG_ROCKS ? 1 : (CFG.WILD_SMALL_ROCKS === true ? 0.30 : 0);
      const rockG = (SMALL_ROCK && SMALL_ROCK !== 1 && CBZ.makeRock)
        ? CBZ.makeRock(0.8, 0x8CA117, 1, { scrapes: 9, depthMin: 0.06, depthMax: 0.34 })
        : new THREE.BoxGeometry(1.6, 1.1, 1.4);
      const trunkMat = SCENERY ? VKIT.material("landscape-wood")
        : new THREE.MeshLambertMaterial(V2 ? { color: 0xffffff } : { color: 0x6b4a2a });
      const canopyMat = SCENERY ? VKIT.material("landscape-crown") : new THREE.MeshLambertMaterial(V2
        ? { color: 0xffffff, vertexColors: true, flatShading: true }
        : { color: 0x3f7a3f });
      const rockMat = new THREE.MeshLambertMaterial(V2 ? { color: 0xffffff, flatShading: true, vertexColors: !!rockG.attributes.color } : { color: 0x8b8f96 });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(rockMat, 0.10);
      if (trunkG) trunkG._shared = true;
      if (canopyG) canopyG._shared = true;
      const trunks = new THREE.InstancedMesh(trunkG, trunkMat, Math.max(1, CARPET ? 1 : nTree));
      const canopies = new THREE.InstancedMesh(canopyG, canopyMat, Math.max(1, CARPET ? 1 : nTree));
      const rocks = new THREE.InstancedMesh(rockG, rockMat, nRock);
      trunks.name = "backcountry-tree-trunks";
      canopies.name = "backcountry-tree-canopies";
      rocks.name = "backcountry-rocks";
      const tCol = V2 && !CARPET ? new Float32Array(Math.max(1, nTree) * 3) : null;
      const cCol = V2 && !CARPET ? new Float32Array(Math.max(1, nTree) * 3) : null;
      const rCol = V2 ? new Float32Array(nRock * 3) : null;
      const tbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(trunkG) : null;
      const cbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(canopyG) : null;
      const spireG = CARPET && VKIT ? VKIT.geometry("conifer-spire") : null;
      const scrubG = CARPET && VKIT ? VKIT.geometry("krummholz") : null;
      const sbb = spireG && TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(spireG) : null;
      const cTrunkG = CARPET && VKIT && spireG ? VKIT.geometry("conifer-wood") : null;
      if (spireG) spireG._shared = true;
      if (scrubG) scrubG._shared = true;
      if (cTrunkG) cTrunkG._shared = true;
      const cTrunkMat = cTrunkG ? VKIT.material("conifer-wood") : null;
      const ctbb = cTrunkG && TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(cTrunkG) : null;

      /* ---- CHUNKS -------------------------------------------------------
         One InstancedMesh spanning 14.5 x 13 km cannot be frustum-culled by
         r128 (it tests the GEOMETRY's sphere), so the forest is dealt into
         1.6 km CHUNKS: each is one unit of the streamer (its near form) and
         one far set (built at boot). Which form draws is core/sight.js's
         rule, below. Determinism is untouched — chunking only decides WHICH
         mesh an instance lands in, never whether it exists.                */
      const CHUNK = 1600;
      const chunkMap = new Map();
      function chunkAt(x, z) {
        const kx = Math.floor(x / CHUNK), kz = Math.floor(z / CHUNK);
        const key = kx + "|" + kz;
        let c = chunkMap.get(key);
        if (!c) {
          c = { cx: (kx + 0.5) * CHUNK, cz: (kz + 0.5) * CHUNK, stems: [], scrub: [], meshes: [] };
          chunkMap.set(key, c);
        }
        return c;
      }
      let nCone = 0, nBroad = 0;
      if (CARPET) {
        for (let i = 0; i < stemList.length; i++) {
          const st = stemList[i];
          chunkAt(st.x, st.z).stems.push(st);
          if (st.conifer) nCone++; else nBroad++;
        }
        for (let i = 0; i < scrubList.length; i++) chunkAt(scrubList[i].x, scrubList[i].z).scrub.push(scrubList[i]);
      }
      // ---- SOLIDITY: a tree you can DRIVE THROUGH is the worst decoy an open
      // world can ship, and until now every one of these trunks and every one
      // of these boulders was pure silhouette. They stand on ground THIS FILE
      // registers as a real walkable region ("The Backcountry", biome `wilds`),
      // so they are not scenery the way the offshore backdrop range is.
      //
      // WHAT GETS A COLLIDER, AND WHAT DELIBERATELY DOES NOT:
      //   • the TRUNK does — it is the part a body and a bumper actually meet,
      //     and it is what city/props.js's planterTree has always collided.
      //   • the CANOPY does NOT. Its blob is 3.8-7 m across; collide it and the
      //     backcountry becomes a wall instead of a wood. Foliage is brushed
      //     through, timber is not.
      //   • a ROCK does, whole — it is a 1.3-2.4 m boulder and there is nothing
      //     soft about it.
      // PERF: the placement grid is CELL = 46 m, so a tree and its neighbour can
      // never share an 8 m broadphase bucket — every one of these lands in a
      // bucket of its own and the per-frame query cost is unchanged. One AABB
      // per object, never one per part.
      const SOLID_BC = CFG.SOLID_BACKCOUNTRY !== false;
      const COLS = CBZ.colliders;
      // yawed-box world half-extent: the instance is rotated about Y by `rot`,
      // so re-typing the geometry's own half-width as an AABB would understate
      // it by up to 41%. Derive it from the SAME rot the matrix was built with.
      function yawExt(hx, hz, rot, axis) {
        const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
        return axis === 0 ? hx * c + hz * s : hx * s + hz * c;
      }
      function solidAt(x, z, hx, hz, rot, ref, y0, y1) {
        if (!SOLID_BC || !COLS) return;
        const ex = yawExt(hx, hz, rot, 0), ez = yawExt(hx, hz, rot, 1);
        const rec = { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, ref: ref || null, noCam: true };
        if (Number.isFinite(y0)) rec.y0 = y0;
        if (Number.isFinite(y1)) rec.y1 = y1;
        COLS.push(rec);
      }
      let ti = 0, ri = 0, solids = 0;

      /* ---- THE CROWN OF A STEM, as one transform + one colour -----------
         Shared by the near tree (plantStem), its mid copy and its impostor
         (plantMid), so the three forms of one tree can never disagree about
         where its crown is, how big, or what green. Leaves the crown matrix
         in `dummy` and the canopy tint in `col`. Pure position hashes + the
         relief. crownForm is the size law alone: the impostor is baked from
         crownForm(spire, 1, 0.5, 0.5) and every instance is scaled by its
         own crownForm against that. */
      const spireTop = spireG ? (spireG.boundingBox || (spireG.computeBoundingBox(), spireG.boundingBox)).max.y : 23;
      const canopyTop = canopyG ? (canopyG.boundingBox || (canopyG.computeBoundingBox(), canopyG.boundingBox)).max.y : 11.4;
      function crownForm(spire, sc, crownJ, hs, out) {
        out = out || {};
        if (spire) {
          // The spire carries its foliage down the bole and its tip 30-45%
          // above the broadleaf roof — that overshoot IS the reference's
          // skyline, so it is derived from the same sc the roof uses rather
          // than typed as a separate height.
          out.y = 2.6 * sc;
          out.sx = sc * (0.92 + crownJ * 0.34);
          out.sy = sc * (0.86 + crownJ * 0.20);
          out.top = out.y + spireTop * out.sy;
        } else {
          out.y = 6.4 * sc;
          out.sx = sc * (1.14 + crownJ * 0.28);
          out.sy = sc * (0.86 + hs * 0.20);
          out.top = out.y + canopyTop * out.sy;
        }
        return out;
      }
      const _cf = {};
      function stemCrown(st, spires) {
        const px = st.x, pz = st.z, conifer = !!st.conifer;
        const gy = st.gy != null ? st.gy : (st.gy = reliefAt(px, pz));
        const hs = CBZ.hash01 ? CBZ.hash01(px, pz, 8808) : 0.5;
        const rot = (CBZ.hash01 ? CBZ.hash01(px, pz, 8807) : 0.3) * Math.PI * 2;
        const sc = (0.68 + hs * hs * 0.66) * (st.sc || 1);   // st.sc: avenue/hedgerow/specimen sizing
        const crownJ = CBZ.hash01 ? CBZ.hash01(px, pz, 8809) : 0.5;
        const spire = conifer && spires;
        const F = crownForm(spire, sc, crownJ, hs, _cf);
        dummy.position.set(px, gy + F.y, pz);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.set(F.sx, F.sy, F.sx);
        // the ground the crown roofs over: darkest at the bole, faint at the drip line
        const footR = spire ? VKIT.nominal.spireRadius * F.sx * 1.05 : VKIT.nominal.matureCrownRadius * F.sx * 0.5;
        dummy.updateMatrix();
        // COLOUR — the block owns the whole ramp now (see world/forestlook.js).
        const topt = {
          conifer: conifer, alt: st.grad ? st.grad.alt : 0, closure: st.c, site: "continent",
          gx: st.grad ? st.grad.gx : null, gz: st.grad ? st.grad.gz : null,
        };
        FLOOK.tint(col, px, pz, topt);
        return { gy: gy, hs: hs, rot: rot, sc: sc, spire: spire, footR: footR, topt: topt, sx: F.sx, top: F.top };
      }

      /* ---- ONE STEM, PLANTED -------------------------------------------
         The two species share this whole body — seating, collider, audit
         chain, bark — and differ in four numbers: how narrow the bole is,
         which crown mesh it wears, how far down the bole that crown starts
         and how far above the broadleaf roof its tip lands. A spruce is not
         a different object, it is a different SHAPE of the same object, and
         writing it as a second placement loop is how a codebase ends up with
         two forests that disagree about the ground.                       */
      function plantStem(st, C) {
        const px = st.x, pz = st.z, conifer = !!st.conifer;
        // the crown first (it fixes gy/sc/rot for the bole), then the bole
        const K = stemCrown(st, !!C.spires);
        const gy = K.gy, sc = K.sc, rot = K.rot;
        let idx;
        if (K.spire) { C.spires.setMatrixAt(C.ci, dummy.matrix); idx = C.ci; }
        else { C.canopies.setMatrixAt(C.bi, dummy.matrix); idx = C.bi; }
        const dst = K.spire ? C.sCol : C.cCol;
        dst[idx * 3] = col.r; dst[idx * 3 + 1] = col.g; dst[idx * 3 + 2] = col.b;
        const crownM = _crownM.copy(dummy.matrix);
        const narrow = conifer ? 0.74 : 1;              // spruce bole reads thin
        // A COASTAL WOOD IS NOT A SAVANNA. The kit's landscape archetype is
        // a 20 m bole carrying its crown from 13 m up — emergent-rainforest
        // proportions, and from the air that reads as a field of poles with
        // green lids, which is exactly what the reference is not. The bole is
        // shortened to ~72% and the crown dropped to 6.4 m so the canopy
        // starts at a third of the tree's height, the way an alder or a
        // spruce actually carries foliage.
        const BOLE = 0.72;
        const trunkH = VKIT.nominal.matureWoodHeight * sc * BOLE;
        const trunkTop = gy + trunkH - 0.06;
        // SEATED: base below the LOWEST sample under the footprint (the
        // TREES_V2 law) — unchanged, and it is why a cluster on a slope has
        // no floating stems.
        const gu = CBZ.treeGroundUnder(reliefAt, px, pz, Math.max(0.82 * sc * narrow, 0.6));
        const seatRef = Math.min(gy, gu.min);
        const seatY = seatRef - 0.25;
        dummy.position.set(px, seatY, pz);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.set(sc * narrow, sc * BOLE, sc * narrow);
        // A conifer stands on the limbless spruce bole (see coniferWood in
        // world/vegetation.js — the broadleaf limbs were the "sticks").
        const TM = conifer && C.cTrunks ? C.cTrunks : C.trunks;
        const tIdx = conifer && C.cTrunks ? C.cti : C.ti;
        dummy.updateMatrix(); TM.setMatrixAt(tIdx, dummy.matrix);
        const trunkR = 0.76 * sc * narrow;          // both boles have a 0.76 m base
        solidAt(px, pz, trunkR, trunkR, 0, TM, seatY, trunkTop);
        solids++;
        const tb = conifer && C.cTrunks ? ctbb : tbb;
        const bb = K.spire ? (C.sbb || sbb) : (C.cbb || cbb);
        if (tb && bb) {
          const parts = [];
          CBZ.treeAabbPush(parts, dummy.matrix, tb.min.x, tb.min.y, tb.min.z, tb.max.x, tb.max.y, tb.max.z);
          CBZ.treeAabbPush(parts, crownM, bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z);
          CBZ.treeRegisterTree("continent", seatRef, parts);
        }
        FLOOK.bark(col, px, pz, K.topt);
        const TC = conifer && C.cTrunks ? C.ctCol : C.tCol;
        TC[tIdx * 3] = col.r; TC[tIdx * 3 + 1] = col.g; TC[tIdx * 3 + 2] = col.b;
        if (K.spire) C.ci++; else C.bi++;
        if (conifer && C.cTrunks) C.cti++; else C.ti++;
      }
      const _crownM = new THREE.Matrix4();

      // KRUMMHOLZ — the scrub band that turns a treeline into a gradient.
      // Under physics.js's 0.45 STEP_UP is not the point here (it is waist
      // high); it gets no collider because a shrub is something you push
      // through, and a wall of AABBs on an alpine slope is a snag field.
      // (transform + tint only: the near and the far scrub share it)
      function scrubXform(s) {
        const gy = s.gy != null ? s.gy : (s.gy = reliefAt(s.x, s.z));
        const hs = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8838) : 0.5;
        const rot = (CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8839) : 0.5) * Math.PI * 2;
        const ks = 0.65 + hs * 1.05;
        dummy.position.set(s.x, gy - 0.15, s.z);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.set(ks, ks * (0.7 + hs * 0.5), ks);
        dummy.updateMatrix();
        FLOOK.tint(col, s.x, s.z, {
          conifer: hs < 0.55, alt: s.grad ? s.grad.alt : 1, closure: 0.1, site: "continent",
          gx: s.grad ? s.grad.gx : null, gz: s.grad ? s.grad.gz : null,
        });
      }
      function plantScrub(s, i, C) {
        scrubXform(s);
        C.scrubs.setMatrixAt(i, dummy.matrix);
        C.kCol[i * 3] = col.r; C.kCol[i * 3 + 1] = col.g; C.kCol[i * 3 + 2] = col.b;
      }

      /* ---- ONE TREE AT EVERY DISTANCE (owner 2026-10-11, 10-12) ---------
         2026-10-11: "If you're in a helicopter, the forest spawns in view ...
         you can see the bare ground, and then the trees spawn in." Fixed by
         making every tree in the country exist from boot (core/sight.js's
         rule), and THAT part stays. 2026-10-12: the form it existed in, a
         trunkless half-leaf crown, is not the tree. Now (world/treelod.js):
           NEAR      plantStem below, the streamed part: bole, collider,
                     audit chain. Drawn 0..MID from the eye.
           MID       plantMid: the SAME trees from the SAME formulas (crownForm,
                     the chunk's variant, FLOOK's tint and bark), crown cut
                     from the near crown (vegetationKit.midGeometry), bole with
                     fewer sides. Built at boot for every chunk. Drawn MID..IMP,
                     or 0..IMP ("solo") while a chunk's near form is not
                     planted, so a lagging streamer shows the simplified copy,
                     never bare ground.
           IMPOSTOR  past IMP: each (archetype, variant) is baked once at load
                     from its NEAR geometry into an octahedral atlas, and every
                     tree of it in the country is one quad in ONE instanced
                     draw, sized by its own crownForm, tinted with its own
                     crown and bark colours, lit by the scene's sun.
         Every hand-over is a dithered crossfade per tree (the shader), and
         whole cells outside a form's band are never submitted (treelod's
         band cull over core/farcull.js's cells). The contact layer (tree
         feet) belongs to the boot set: it is the same at every distance. */
      const TL = CBZ.treeLod;
      const LODK = !!(SCENERY && VKIT && VKIT.midGeometry && TL);
      const nearCrownMat = LODK ? TL.fade(canopyMat, "near") : canopyMat;
      const nearTrunkMat = LODK ? TL.fade(trunkMat, "near") : trunkMat;
      const nearCTrunkMat = LODK && cTrunkMat ? TL.fade(cTrunkMat, "near") : cTrunkMat;
      function chunkVariant(ch, kind) {
        if (!SCENERY || !VKIT || !VKIT.variantAt) return 0;
        return VKIT.variantAt(ch.cx, ch.cz, kind);
      }
      function finishPool(m, colors, layer, nameTag) {
        // The colour buffer travels WITH its mesh. Reading it out of a fixed
        // five-slot array is how a chunk with no broadleaf hands the conifer
        // buffer to the spires and the world build dies.
        m.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
        m.instanceMatrix.needsUpdate = true;
        // Never frustum-culled by r128 (it tests the prototype's sphere):
        // core/farcull.js deals the pool into cells, core/instcull.js culls them.
        m.frustumCulled = false;
        m.userData.terrain = true;
        m.userData.sceneryScale = true;
        m.userData.vegetationLayer = layer;
        if (nameTag) m.name = nameTag;
        city.root.add(m);
        forestMeshes++;
      }

      /* ---- the impostor sets: one per (archetype, variant), country-wide */
      const impSets = new Map();
      const _im4 = new THREE.Matrix4(), _iq = new THREE.Quaternion(), _ip = new THREE.Vector3(), _is = new THREE.Vector3();
      const _iY = new THREE.Vector3(0, 1, 0), _bark = new THREE.Color();
      const CF0 = { broad: crownForm(false, 1, 0.5, 0.5), spire: crownForm(true, 1, 0.5, 0.5) };
      function impNote(kind, v, m4, a, b) {
        const key = kind + "#" + v;
        let set = impSets.get(key);
        if (!set) { set = { kind: kind, v: v, n: 0, m: new Float32Array(16 * 256), c: new Float32Array(6 * 256) }; impSets.set(key, set); }
        if ((set.n + 1) * 16 > set.m.length) {           // typed, doubling: tens of thousands of trees
          const m2 = new Float32Array(set.m.length * 2); m2.set(set.m); set.m = m2;
          const c2 = new Float32Array(set.c.length * 2); c2.set(set.c); set.c = c2;
        }
        set.m.set(m4.elements, set.n * 16);
        const c = set.c, o = set.n * 6;
        c[o] = a.r; c[o + 1] = a.g; c[o + 2] = a.b;
        c[o + 3] = b ? b.r : 1; c[o + 4] = b ? b.g : 1; c[o + 5] = b ? b.b : 1;
        set.n++;
      }

      let impostorsBuilt = false;
      // the mid set of one chunk (+ its impostor entries and the contact
      // layer), at boot (or streamed on mobile for distant chunks >1400 m)
      function plantMid(ch) {
        if (ch.mid) return;
        const nT = ch.stems.length, spires = !!spireG;
        let cone = 0;
        if (spires) for (let i = 0; i < nT; i++) if (ch.stems[i].conifer) cone++;
        const broad = nT - cone;
        const splitBole = !!(cone && spireG && cTrunkG);
        const nBroadBole = splitBole ? broad : nT;
        const vB = chunkVariant(ch, "landscape-crown"), vS = chunkVariant(ch, "conifer-spire"), vK = chunkVariant(ch, "krummholz");
        const M = ch.mid = { meshes: [], feet: [] };
        // (solo until a near form is drawn: the band tick below hands over)
        const initBand = "solo";
        ch.midBand = initBand;
        const solo = function (base) { return TL.fade(base, initBand); };
        const pool = function (geo, base, n) {
          const m = new THREE.InstancedMesh(geo, solo(base), n);
          m.userData.cbzLodBase = base;
          return m;
        };
        const bM = broad ? pool(VKIT.midGeometry("landscape-crown", vB), canopyMat, broad) : null;
        const sM = cone ? pool(VKIT.midGeometry("conifer-spire", vS), canopyMat, cone) : null;
        const tM = nBroadBole ? pool(VKIT.midGeometry("landscape-wood"), trunkMat, nBroadBole) : null;
        const ctM = splitBole ? pool(VKIT.midGeometry("conifer-wood"), cTrunkMat, cone) : null;
        const bC = bM ? new Float32Array(broad * 3) : null, sC = sM ? new Float32Array(cone * 3) : null;
        const tC = tM ? new Float32Array(nBroadBole * 3) : null, ctC = ctM ? new Float32Array(cone * 3) : null;
        let bI = 0, sI = 0, tI = 0, ctI = 0;
        const feet = CBZ.treeFoot ? [] : null;
        const BOLE = 0.72;
        for (let i = 0; i < nT; i++) {
          const st = ch.stems[i];
          const K = stemCrown(st, spires);
          if (K.spire) { sM.setMatrixAt(sI, dummy.matrix); sC[sI * 3] = col.r; sC[sI * 3 + 1] = col.g; sC[sI * 3 + 2] = col.b; sI++; }
          else { bM.setMatrixAt(bI, dummy.matrix); bC[bI * 3] = col.r; bC[bI * 3 + 1] = col.g; bC[bI * 3 + 2] = col.b; bI++; }
          // the bole, seated like plantStem's (the slope-seat sampling is
          // the near form's: at the mid range half a metre is sub-pixel)
          const narrow = st.conifer ? 0.74 : 1;
          dummy.position.set(st.x, K.gy - 0.45, st.z);
          dummy.rotation.set(0, K.rot, 0);
          dummy.scale.set(K.sc * narrow, K.sc * BOLE, K.sc * narrow);
          dummy.updateMatrix();
          FLOOK.bark(_bark, st.x, st.z, K.topt);
          if (st.conifer && ctM) { ctM.setMatrixAt(ctI, dummy.matrix); ctC[ctI * 3] = _bark.r; ctC[ctI * 3 + 1] = _bark.g; ctC[ctI * 3 + 2] = _bark.b; ctI++; }
          else { tM.setMatrixAt(tI, dummy.matrix); tC[tI * 3] = _bark.r; tC[tI * 3 + 1] = _bark.g; tC[tI * 3 + 2] = _bark.b; tI++; }
          // the impostor: ground point, yaw, and this tree's size against
          // the baked one (width from the crown, height from the crown's top)
          if (!impostorsBuilt) {
            const F0 = K.spire ? CF0.spire : CF0.broad;
            const w = K.sx / F0.sx;
            _ip.set(st.x, K.gy, st.z); _iq.setFromAxisAngle(_iY, K.rot); _is.set(w, K.top / F0.top, w);
            _im4.compose(_ip, _iq, _is);
            impNote(K.spire ? "spire" : "broad", K.spire ? vS : vB, _im4, col, _bark);
          }
          if (feet) feet.push(st.x, K.gy, st.z, K.footR, 0);
        }
        if (bM) { finishPool(bM, bC, "landscape-crown-mid", "backcountry-mid-canopies"); M.meshes.push(bM); }
        if (sM) { finishPool(sM, sC, "conifer-spire-mid", "backcountry-mid-spires"); M.meshes.push(sM); }
        if (tM) { finishPool(tM, tC, "landscape-wood-mid", "backcountry-mid-trunks"); M.meshes.push(tM); }
        if (ctM) { finishPool(ctM, ctC, "conifer-wood-mid", "backcountry-mid-conifer-trunks"); M.meshes.push(ctM); }
        if (ch.scrub.length && scrubG) {
          const kM = pool(VKIT.midGeometry("krummholz", vK), canopyMat, ch.scrub.length);
          const kC = new Float32Array(ch.scrub.length * 3);
          for (let i = 0; i < ch.scrub.length; i++) {
            scrubXform(ch.scrub[i]);
            kM.setMatrixAt(i, dummy.matrix);
            kC[i * 3] = col.r; kC[i * 3 + 1] = col.g; kC[i * 3 + 2] = col.b;
            if (!impostorsBuilt) impNote("scrub", vK, dummy.matrix, col, null);
          }
          finishPool(kM, kC, "krummholz-mid", "backcountry-mid-krummholz");
          M.meshes.push(kM);
        }
        for (let i = 0; i < M.meshes.length; i++) TL.track(M.meshes[i], initBand);
        if (feet && feet.length) for (const m of CBZ.treeFoot.add(city.root, feet, { name: "backcountry-" + ch.cx + "," + ch.cz, heightAt: reliefAt, fogScale: 0.08 })) {
          m.userData.terrain = true; M.feet.push(m);
        }
      }

      // the impostor pools: bake each (archetype, variant) from its NEAR
      // tree, in the same proportions crownForm gives a mid-sized stem
      function buildImpostors() {
        const wood = VKIT.geometry("landscape-wood");
        const cWood = cTrunkG || wood;
        const seat = function (sx, sy) { return new THREE.Matrix4().compose(new THREE.Vector3(0, -0.45, 0), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sx)); };
        const crownAt = function (F) { return new THREE.Matrix4().compose(new THREE.Vector3(0, F.y, 0), new THREE.Quaternion(), new THREE.Vector3(F.sx, F.sy, F.sx)); };
        impSets.forEach(function (set, key) {
          let parts;
          if (set.kind === "broad") {
            parts = [
              { geometry: wood, material: trunkMat, matrix: seat(1, 0.72), slot: 1 },
              { geometry: VKIT.geometry("landscape-crown", set.v), material: canopyMat, matrix: crownAt(CF0.broad), slot: 0 },
            ];
          } else if (set.kind === "spire") {
            parts = [
              { geometry: cWood, material: cTrunkMat || trunkMat, matrix: seat(0.74, 0.72), slot: 1 },
              { geometry: VKIT.geometry("conifer-spire", set.v), material: canopyMat, matrix: crownAt(CF0.spire), slot: 0 },
            ];
          } else {
            parts = [{ geometry: VKIT.geometry("krummholz", set.v), material: canopyMat, matrix: new THREE.Matrix4(), slot: 0 }];
          }
          const rec = TL.bake("continent:" + key, parts, { size: set.kind === "scrub" ? 256 : 512 });
          if (!rec) return;
          const P = TL.impostors(rec, set.n, "backcountry-impostors-" + key);
          const a = new THREE.Color(), b = new THREE.Color();
          for (let i = 0; i < set.n; i++) {
            _im4.fromArray(set.m, i * 16);
            a.setRGB(set.c[i * 6], set.c[i * 6 + 1], set.c[i * 6 + 2]);
            b.setRGB(set.c[i * 6 + 3], set.c[i * 6 + 4], set.c[i * 6 + 5]);
            P.set(i, _im4, a, b);
          }
          set.m = set.c = null;
          const mesh = P.finish(city.root);
          if (mesh) { TL.track(mesh, "imp"); forestMeshes++; }
        });
        impSets.clear();
      }

      // ---- build one chunk's worth of forest ---------------------------
      const forestChunks = [];
      let forestMeshes = 0;
      const _spawnX = CBZ.slice ? CBZ.slice.x : 0, _spawnZ = CBZ.slice ? CBZ.slice.z : -700;
      if (CARPET) {
        for (const ch of chunkMap.values()) {
          const nT = ch.stems.length;
          if (!nT && !ch.scrub.length) continue;
          yield;
          let cone = 0;
          for (let i = 0; i < nT; i++) if (ch.stems[i].conifer) cone++;
          const broad = nT - cone;
          forestChunks.push(ch);
          ch.planted = false;
          const h = CHUNK / 2 + 40;          // crowns overhang the chunk edge
          if (LODK) {
            // On mobile, do NOT plant mid-trees for every 1.6 km chunk across the
            // entire 14.5x13 km continent at boot; defer distant (>1400 m) chunks
            // into CBZ.sliceAt() so they stream in smoothly as the player travels.
            if (CBZ.isMobileDevice && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt && Math.hypot(ch.cx - _spawnX, ch.cz - _spawnZ) > 1400) {
              const mJob = CBZ.sliceAt({ minX: ch.cx - h, maxX: ch.cx + h, minZ: ch.cz - h, maxZ: ch.cz + h }, function () { plantMid(ch); },
                { name: "backcountry mid " + ch.cx + "," + ch.cz });
              if (mJob) mJob.noFree = true;
            } else {
              plantMid(ch);
            }
          }
          // CITY SLICES: a chunk's NEAR form is the unit of the stream. Its
          // stems are already decided (the plan above is position-hash only);
          // planting the boles, colliders and audit chain is what waits.
          const plant = function () {
          ch.meshes.length = 0;
          const C = { ti: 0, bi: 0, ci: 0, cti: 0 };
          /* ---- A COUNTRY THAT IS NOT ONE TREE ---------------------------
             world/vegetation.js grows K structurally different crowns per
             archetype. Out here the forest is one mesh set per 1.6 km CHUNK,
             so the variant is chosen per chunk (a POSITION hash on the chunk
             centre: no draw on any sequential stream). The mid set and the
             impostors use the same pick, so a tree keeps its crown across
             every hand-over. */
          function chunkGeo(kind, base) {
            if (!SCENERY || !VKIT || !VKIT.variantAt) return base;
            const v = chunkVariant(ch, kind);
            // Variant 0 is noted too — the audit's question is "how many
            // variants did this site actually draw".
            if (VKIT.noteUse) VKIT.noteUse("continent", kind, v, 1);
            if (!v) return base;
            const out = VKIT.geometry(kind, v) || base;
            if (out) out._shared = true;
            return out;
          }
          const splitBole = !!(cone && spireG && cTrunkG);
          const nBroadBole = splitBole ? broad : nT;
          if (nBroadBole) {
            C.trunks = new THREE.InstancedMesh(trunkG, nearTrunkMat, nBroadBole);
            C.tCol = new Float32Array(nBroadBole * 3);
            C.trunks.name = "backcountry-tree-trunks";
            C.trunks.userData.forestColors = C.tCol;
            ch.meshes.push(C.trunks);
          }
          if (splitBole) {
            C.cTrunks = new THREE.InstancedMesh(cTrunkG, nearCTrunkMat, cone);
            C.ctCol = new Float32Array(cone * 3);
            C.cTrunks.name = "backcountry-conifer-trunks";
            C.cTrunks.userData.forestColors = C.ctCol;
            ch.meshes.push(C.cTrunks);
          }
          const spires = cone && spireG;
          const nBroadCrown = spires ? broad : nT;
          if (nBroadCrown) {
            const g = chunkGeo("landscape-crown", canopyG);
            C.canopies = new THREE.InstancedMesh(g, nearCrownMat, nBroadCrown);
            // every variant shares variant 0's bounding box by construction,
            // but the audit chain is proved from the geometry that actually
            // draws — never from a stand-in.
            C.cbb = g === canopyG ? cbb : (TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(g) : null);
            C.cCol = new Float32Array(nBroadCrown * 3);
            C.canopies.name = "backcountry-tree-canopies";
            C.canopies.userData.forestColors = C.cCol;
            ch.meshes.push(C.canopies);
          }
          if (spires) {
            const g = chunkGeo("conifer-spire", spireG);
            C.spires = new THREE.InstancedMesh(g, nearCrownMat, cone);
            C.sbb = g === spireG ? sbb : (TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(g) : null);
            C.sCol = new Float32Array(cone * 3);
            C.spires.name = "backcountry-conifer-spires";
            C.spires.userData.forestColors = C.sCol;
            ch.meshes.push(C.spires);
          }
          if (ch.scrub.length && scrubG) {
            C.scrubs = new THREE.InstancedMesh(chunkGeo("krummholz", scrubG), nearCrownMat, ch.scrub.length);
            C.kCol = new Float32Array(ch.scrub.length * 3);
            C.scrubs.name = "backcountry-krummholz";
            C.scrubs.userData.forestColors = C.kCol;
            ch.meshes.push(C.scrubs);
          }
          for (let i = 0; i < nT; i++) plantStem(ch.stems[i], C);
          if (C.scrubs) for (let i = 0; i < ch.scrub.length; i++) plantScrub(ch.scrub[i], i, C);
          for (let i = 0; i < ch.meshes.length; i++) {
            const m = ch.meshes[i];
            finishPool(m, m.userData.forestColors,
              m === C.trunks ? "landscape-wood" : m === C.cTrunks ? "conifer-wood"
                : (m === C.canopies ? "landscape-crown" : (m === C.spires ? "conifer-spire" : "krummholz")));
          }
          // without the mid set (kit off) the near form carries its own feet
          if (!LODK && CBZ.treeFoot) {
            const feet = [];
            for (let i = 0; i < nT; i++) { const K = stemCrown(ch.stems[i], !!C.spires); feet.push(ch.stems[i].x, K.gy, ch.stems[i].z, K.footR, 0); }
            if (feet.length) for (const m of CBZ.treeFoot.add(city.root, feet, { name: "backcountry-" + ch.cx + "," + ch.cz, heightAt: reliefAt, fogScale: 0.08 })) {
              m.userData.terrain = true; ch.meshes.push(m);
            }
          }
          ti += C.ti + C.cti;
          // the near form is in: it carries 0..MID once it is drawn, and the
          // mid set hands over then (the band tick below, nearShown)
          ch.planted = true;
          if (LODK) for (let i = 0; i < ch.meshes.length; i++) if (ch.meshes[i].isInstancedMesh) TL.track(ch.meshes[i], "near");
          };
          if (CBZ.slice && CBZ.sliceAt) {
            const job = CBZ.sliceAt({ minX: ch.cx - h, maxX: ch.cx + h, minZ: ch.cz - h, maxZ: ch.cz + h }, plant,
              { name: "backcountry forest " + ch.cx + "," + ch.cz });
            ch.job = job;
          } else plant();
        }
        yield;
        if (LODK) { buildImpostors(); impostorsBuilt = true; }
        /* ---- WHICH MID BAND (the near form is planted or not) ------------
           The streamer can plant, park or free a chunk's near form on any
           tick: its mid set covers 0..IMP while the near form is missing and
           MID..IMP once it is in. Which CELLS draw is world/treelod.js's
           band cull, from the eye; which pixel of a tree draws is its shader.
           The contact layer (tree feet) fades by itself and stops at its
           own end. */
        const HALF_DIAG = CHUNK * 0.7072 + 40;
        const FOOT_END = (CBZ.treeFoot && CBZ.treeFoot.FADE_END) || 1300;
        const chunkList = forestChunks;
        let lastX = 1e9, lastZ = 1e9;
        /* THE MID SET STEPS BACK ONLY FOR A NEAR FORM THAT IS DRAWN. It
           handed 0..MID to the near form the moment that was PLANTED. The
           streamer settles a chunk's near form into a group of its own
           (core/citystream.js settle), and core/farcull.js measured that
           group by its pools' prototypes at the world origin and hid it a
           fog's length from downtown (fixed there: a pool in a group is
           measured by its instances). So every streamed chunk drew a 200 m
           disc round the eye with no tree in it, only the trees' dark feet:
           the Redhollow's bare banks. The hand-over now also asks that a
           near pool of the chunk hangs in the scene, shown, on the camera's
           layer (or its cells do, once core/farcull.js has dealt it into
           cells): whatever hides a near form, the mid copies stay. */
        function nearShown(ch) {
          for (let k = 0; k < ch.meshes.length; k++) {
            const m = ch.meshes[k];
            if (!m.isInstancedMesh) continue;
            let o = m;
            while (o && o.visible !== false && o !== CBZ.scene) o = o.parent;
            if (o !== CBZ.scene) continue;
            if (m.layers.mask & 1) return true;
            const cells = m.userData.cells;
            if (cells) for (let c = 0; c < cells.length; c++) if (cells[c].visible !== false && (cells[c].layers.mask & 1)) return true;
          }
          return false;
        }
        CBZ.onAlways(97.4, function () {
          if (CBZ.game && CBZ.game.mode !== "city") return;
          if (!CBZ.camera && !(CBZ.player && CBZ.player.pos)) return;
          let changed = false;
          for (let i = 0; i < chunkList.length; i++) {
            const ch = chunkList[i];
            const planted = !!(ch.planted && (!ch.job || ch.job.state === "built"));
            if (planted !== !!ch.wasPlanted) {
              ch.wasPlanted = planted; changed = true;
              // a near form the streamer handed back (unparked, not re-planted)
              if (LODK && planted) for (let k = 0; k < ch.meshes.length; k++) if (ch.meshes[k].isInstancedMesh) TL.track(ch.meshes[k], "near");
            }
            if (LODK && ch.mid) {
              const band = planted && nearShown(ch) ? "mid" : "solo";
              if (band !== ch.midBand) {
                ch.midBand = band;
                for (let k = 0; k < ch.mid.meshes.length; k++) TL.setBand(ch.mid.meshes[k], band);
              }
            }
          }
          const SG = CBZ.sight();
          if (!changed && Math.abs(SG.x - lastX) < 60 && Math.abs(SG.z - lastZ) < 60) return;
          lastX = SG.x; lastZ = SG.z;
          for (let i = 0; i < chunkList.length; i++) {
            const ch = chunkList[i];
            if (!ch.mid) continue;
            const feetOn = Math.hypot(ch.cx - SG.x, ch.cz - SG.z) - HALF_DIAG < FOOT_END;
            for (let k = 0; k < ch.mid.feet.length; k++) ch.mid.feet[k].visible = feetOn;
          }
        });
      }

      for (const s of spots) {
        if (CARPET && (isTreeSpot(s) || s.storey === "scrub" || s.storey === "none" || !s.bare)) continue;   // planted above
        const scale = 0.8 + (CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8806) : 0.5) * 0.7;
        const rot = (CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8807) : 0.3) * Math.PI * 2;
        if (isTreeSpot(s)) {
          const gy = reliefAt(s.x, s.z);
          if (V2) {
            const hs = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8808) : 0.5;
            const sc = SCENERY ? 0.75 + hs * hs * 0.78 : 0.75 + hs * hs * 1.15;
            const trunkH = SCENERY ? VKIT.nominal.matureWoodHeight * sc : 2.6 * sc;
            const trunkTop = gy + trunkH - 0.06;
            let seatRef = gy - 0.06, parts = null;
            if (TREES2) {
              // SEATED: base below the lowest footprint sample on the slope
              const gu = CBZ.treeGroundUnder(reliefAt, s.x, s.z, Math.max((SCENERY ? 0.82 : 0.32) * sc, 0.6));
              seatRef = Math.min(gy, gu.min);
              const seatY = seatRef - 0.25;
              const span = trunkTop - seatY;
              // BASE-AT-0 bole vs CENTRED box — see TRUNK_BASED above. Both
              // land the top at trunkTop, which is what the canopy and the
              // audit chain are keyed to.
              dummy.position.set(s.x, TRUNK_BASED ? seatY : (seatY + trunkTop) / 2, s.z);
              dummy.rotation.set(0, rot, 0);
              if (SCENERY) dummy.scale.setScalar(sc);
              else dummy.scale.set(sc * 0.9, TRUNK_BASED ? span : span / 2.6, sc * 0.9);
            } else {
              dummy.position.set(s.x, TRUNK_BASED ? gy - 0.06 : gy + trunkH * 0.5 - 0.06, s.z);
              dummy.rotation.set(0, rot, 0);
              if (SCENERY) dummy.scale.setScalar(sc);
              else dummy.scale.set(sc * 0.9, TRUNK_BASED ? trunkH : sc, sc * 0.9);
            }
            dummy.updateMatrix(); trunks.setMatrixAt(ti, dummy.matrix);
            // Height-gated timber, not the former infinite vertical column.
            const trunkR = SCENERY ? 0.76 * sc : (TRUNK_BASED ? 0.30 * sc * 0.9 : 0.25 * sc * 0.9);
            solidAt(s.x, s.z, trunkR, trunkR, TRUNK_BASED ? 0 : rot, trunks,
              TREES2 ? seatRef - 0.25 : gy - 0.06, trunkTop);
            solids++;
            if (TREES2 && tbb) {
              parts = [];
              CBZ.treeAabbPush(parts, dummy.matrix, tbb.min.x, tbb.min.y, tbb.min.z, tbb.max.x, tbb.max.y, tbb.max.z);
            }
            const crownJ = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8809) : 0.5;
            const cr = SCENERY ? sc * (0.88 + crownJ * 0.22) : (1.9 + hs * 1.1) * (0.85 + crownJ * 0.3);
            const ch = SCENERY ? sc * (0.90 + hs * 0.16) : 3.6 + hs * 2.0;
            // blob base: V2-legacy sat ON the trunk top (a one-point touch);
            // the law sinks it 0.55·sc INTO the trunk so the top is embedded.
            dummy.position.set(s.x, SCENERY ? gy + VKIT.nominal.matureCrownBase * sc : (TREES2 ? trunkTop - 0.55 * sc : gy + trunkH - 0.06), s.z);
            dummy.rotation.set(0, rot, 0);
            dummy.scale.set(cr, ch, cr);
            dummy.updateMatrix(); canopies.setMatrixAt(ti, dummy.matrix);
            if (parts && cbb) {
              CBZ.treeAabbPush(parts, dummy.matrix, cbb.min.x, cbb.min.y, cbb.min.z, cbb.max.x, cbb.max.y, cbb.max.z);
              CBZ.treeRegisterTree("continent", seatRef, parts);
            }
            // per-instance colour: low-freq regional green drift + hash jitter
            const drift = noise2(s.x, s.z, 520, 8817);
            const gr = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8818) : 0.5;
            let baseG = 0.46 + drift * 0.14;
            if (s.cover && s.cover.biome === "snow") baseG -= 0.10; // darker, cooler up high
            col.setRGB(0.16 + gr * 0.10, baseG + (gr - 0.5) * 0.10, 0.13 + gr * 0.06);
            cCol[ti * 3] = col.r; cCol[ti * 3 + 1] = col.g; cCol[ti * 3 + 2] = col.b;
            const bk = 0.30 + gr * 0.16;
            col.setRGB(bk, bk * 0.62, bk * 0.38);
            tCol[ti * 3] = col.r; tCol[ti * 3 + 1] = col.g; tCol[ti * 3 + 2] = col.b;
          } else {
            dummy.position.set(s.x, gy + 1.3 * scale - 0.06, s.z); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(scale);
            dummy.updateMatrix(); trunks.setMatrixAt(ti, dummy.matrix);
            solidAt(s.x, s.z, 0.25 * scale, 0.25 * scale, rot, trunks, gy - 0.06, gy + 2.6 * scale - 0.06);
            solids++;
            dummy.position.y = (2.6 + 2.15) * scale - 0.06;
            dummy.updateMatrix(); canopies.setMatrixAt(ti, dummy.matrix);
          }
          ti++;
        } else {
          if (!SMALL_ROCK) continue;
          if (SMALL_ROCK && SMALL_ROCK !== 1) {
            // SMALL FRACTURED FIELD STONE — 0.4-0.7 m across, squashed,
            // sitting partly IN the soil, standing at most ~0.35 m proud.
            // That ceiling is not taste: physics.js's STEP_UP is 0.45, so a
            // stone under it is something you walk over. NO COLLIDER for
            // exactly that reason — an AABB on a thing you step over is a
            // snag, not a landmark. (`solids` therefore falls by one per
            // stone; CBZ.solidityAudit() reports it and the drop is the
            // boulders leaving, not the world going soft.)
            const rs = scale * SMALL_ROCK;               // geo radius 0.8 -> 0.19..0.36 m
            const halfY = 0.8 * rs * 0.62;
            dummy.position.set(s.x, reliefAt(s.x, s.z) + halfY * 0.55, s.z);
            dummy.rotation.set((CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8821) : 0.5) * 0.7 - 0.35, rot, 0);
            dummy.scale.set(rs, rs * 0.62, rs);
            dummy.updateMatrix(); rocks.setMatrixAt(ri, dummy.matrix);
          } else {
            dummy.position.set(s.x, reliefAt(s.x, s.z) + 0.45 * scale - 0.06, s.z); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(scale);
            dummy.updateMatrix(); rocks.setMatrixAt(ri, dummy.matrix);
            // the whole rock: a 1.6 x 1.4 box under `scale` (0.8-1.5), so 1.3-2.4 m
            // of boulder standing 1.2-1.65 m proud — well over physics.js's 0.45
            // STEP_UP, i.e. a thing you go around, not over.
            const rockY = reliefAt(s.x, s.z) - 0.06;
            solidAt(s.x, s.z, 0.8 * scale, 0.7 * scale, rot, rocks, rockY, rockY + 1.1 * scale);
            solids++;
          }
          if (V2) {
            const hs = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 8819) : 0.5;
            const g = 0.42 + hs * 0.22;                      // grey with a warm-brown hint
            col.setRGB(g, g * (0.94 + hs * 0.08), g * 0.9);
            rCol[ri * 3] = col.r; rCol[ri * 3 + 1] = col.g; rCol[ri * 3 + 2] = col.b;
          }
          ri++;
        }
      }
      rocks.count = ri;
      if (V2) rocks.instanceColor = new THREE.InstancedBufferAttribute(rCol, 3);
      rocks.instanceMatrix.needsUpdate = true;
      rocks.frustumCulled = false;
      rocks.userData.terrain = true;
      rocks.userData.sceneryScale = true;
      city.root.add(rocks);
      if (!CARPET) {
        trunks.count = canopies.count = ti;
        if (V2) {
          trunks.instanceColor = new THREE.InstancedBufferAttribute(tCol, 3);
          canopies.instanceColor = new THREE.InstancedBufferAttribute(cCol, 3);
        }
        trunks.instanceMatrix.needsUpdate = canopies.instanceMatrix.needsUpdate = true;
        trunks.frustumCulled = canopies.frustumCulled = false;
        trunks.userData.terrain = canopies.userData.terrain = true;
        trunks.userData.vegetationLayer = SCENERY ? "landscape-wood" : "backcountry-trunk";
        canopies.userData.vegetationLayer = SCENERY ? "landscape-crown" : "backcountry-crown";
        trunks.userData.sceneryScale = canopies.userData.sceneryScale = SCENERY;
        city.root.add(trunks, canopies);
      }
      // published for CBZ.solidityAudit() (city/props.js) — the ONE number that
      // says the backcountry is timber and stone rather than a painted backdrop.
      CBZ.backcountrySolids = {
        trees: ti, rocks: ri, solids: solids, on: SOLID_BC, sceneryScale: SCENERY,
        conifers: nCone, broadleaf: nBroad, scrub: scrubList.length,
        carpet: CARPET, reliefTop: reliefTop, chunks: forestChunks.length, meshes: forestMeshes,
        plan: planStats,                  // trees per reason: stand / riparian / hedgerow / avenue / specimen
      };
    }

    // ---- the walkable underlay region(s) (registered LAST on purpose:
    //      every specific place wins point-in-region queries; these only
    //      catch the country between them) --------------------------------
    // COAST shrinks the underlay 44u in from the plate rect so nobody can
    // walk onto carved water (max coast inset is 42u). HARBOR additionally
    // punches the city bay ring OUT of the underlay: 4 country bands + one
    // city-surround rect that ends exactly at the QUAY/BAY0 waterline, so
    // swim.js reads the ring as real water again.
    function reg(x0, x1, z0, z1) {
      if (!(x1 > x0 && z1 > z0)) return;
      CBZ.registerCityRegion(city, {
        name: "The Backcountry", subtitle: "", biome: "wilds", kind: "rect",
        minX: x0, maxX: x1, minZ: z0, maxZ: z1, pad: 0, underlay: true,
      });
    }
    if (HARBOR && hasCity) {
      reg(city.minX - BAY0, city.maxX + BAY0, city.minZ - BAY0, city.maxZ + BAY0); // city + quay apron
      reg(minX + WALK_IN, city.minX - BAY1, minZ + WALK_IN, maxZ - WALK_IN);                      // west country
      reg(city.maxX + BAY1, maxX - WALK_IN, minZ + WALK_IN, maxZ - WALK_IN);                      // east country
      reg(city.minX - BAY1, city.maxX + BAY1, city.maxZ + BAY1, maxZ - WALK_IN);                  // north band
      reg(city.minX - BAY1, city.maxX + BAY1, minZ + WALK_IN, city.minZ - BAY1);                  // south band
    } else {
      reg(minX + WALK_IN, maxX - WALK_IN, minZ + WALK_IN, maxZ - WALK_IN);
    }
  }), 97);   // after every island/biome/mini-city/country builder
})();
