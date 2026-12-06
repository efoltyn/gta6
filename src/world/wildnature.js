/* ============================================================
   world/wildnature.js — WILD NATURE SCATTER (the lush backdrop).

   WHY this exists: the playable world is flat (terrainHeight ≈ 0 across
   the city / biomes / islands) but the FAR BACKDROP ring rises into hills
   and mountain foothills (see world/terrain.js). Those hills were bare.
   This module FORESTS them — thousands of stylized low-poly trees, rocks
   and grass tufts blanketing the relief so the horizon reads as a lush,
   forested land instead of an empty grey shell. Pure backdrop: it only
   ever scatters where the ground has RISEN (groundY > 0.5), so it never
   touches anything playable and adds zero gameplay risk.

   DRAW-CALL DISCIPLINE (owner rule #4 — the game is ~1000-NPC draw-call
   bound): EVERYTHING here is THREE.InstancedMesh. Thousands of trees cost
   ~6-7 draw calls total, not thousands of meshes:
     • conifer   = 1 rooted-trunk IM + 1 three-whorl cone crown IM
     • broadleaf = 1 rooted-trunk IM + 1 wide two-whorl cone crown IM
     • birch     = 1 rooted-trunk IM + 1 narrow two-whorl cone crown IM
     • snag      = 1 rooted bare-trunk IM (NO crown — a dead/burned tree
                   silhouette, the 4th species; cheaper than the others)
     • rocks     = REMOVED (WILD_ROCK_SCATTER, default false — see the block
                   above the geometry; the rng draws are kept)
     • grass     = 1 cross-billboard IM   (capped count)
   Every crown and every trunk comes out of world/treeaudit.js §2's ONE tree
   grammar, so a species here differs from a species anywhere else in the
   game by taper / tier count / colour — never by belonging to a different
   family of solid.
   Per-instance scale + colour variation via instanceColor on a white-based
   MeshLambertMaterial (one material per mesh — colour never costs a draw
   call). frustumCulled=false on every InstancedMesh (r128's per-object
   bounding-sphere cull throws away instanced meshes whose origin is off
   screen — without this, whole tree fields vanish at the map edge).

   SIMPLE DISTANCE LOD: a throttled onUpdate checks ONE distance (camera/
   player to the wild-nature field's centre) and toggles castShadow off
   across every species' InstancedMeshes when nobody is near enough to see
   the shadows resolve (shadow-casting thousands of instanced trees at
   backdrop range is pure wasted shadow-map fill-rate). O(species count)
   per check, not O(instance count) — cheap regardless of how many trees.

   NO per-instance colliders: this is distant visual-only backdrop you can't
   reach (it lives on the un-walkable backdrop hills). Matches biome_forest,
   which only colliders a handful of landmarks, not its thousands of trunks.

   Gated behind CBZ.WILD_NATURE !== false (default ON). Deterministic from a
   local seeded rng (owner rule #5 — same forest every run, never Math.random).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // ---- terrain contract (world/terrain.js builds the relief; loaded before
  //      us at runtime). Tolerant fallbacks so we stay headless / parse-safe
  //      and so a missing terrain just yields a flat decorative belt. --------
  function groundY(x, z) { return (CBZ.terrainHeight ? CBZ.terrainHeight(x, z) : 0); }
  function groundN(x, z) { return (CBZ.terrainNormal ? CBZ.terrainNormal(x, z) : new THREE.Vector3(0, 1, 0)); }

  // ---- a tiny local seeded RNG (mulberry32) — deterministic backdrop -------
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // shared white-based materials (tinted per-instance via instanceColor). One
  // material per InstancedMesh keeps every species at a single draw call. They
  // are flagged _shared so a mode swap / dispose pass never frees them.
  function whiteMat(flat) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: false, flatShading: !!flat });
    m._shared = true;
    return m;
  }

  let _built = false;

  // ============================================================
  //  THE BUILDER — fans the whole backdrop forest in one pass.
  //  Exposed as CBZ.buildWildNature() and also registered as a landmass so
  //  world.js's cityWorldGeo runs it automatically (after terrain exists).
  // ============================================================
  CBZ.buildWildNature = function (city) {
    // This scatter is only valid when its matching procedural terrain mesh is
    // actually rendered.  Testing for the sampler function is insufficient:
    // the function remains defined when PROC_TERRAIN is disabled, which used
    // to leave trees floating over ocean where the deleted backdrop had been.
    if (CBZ.WILD_NATURE === false || CBZ.PROC_TERRAIN === false) return null;
    if (_built) return null;                          // build exactly once per world
    city = city || (CBZ.city && CBZ.city.arena);
    if (!city || !city.root) return null;
    _built = true;

    const root = city.root;
    const rng = CBZ.seedStream ? CBZ.seedStream("wildnature") : makeRng(0x5C3E77);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // ---- where does the playable, FLAT world end? Build a generous AABB over
    //      every region (mainland + annex island + all biomes) so we can prove
    //      a scatter point is OUTSIDE the playable footprint. We mostly rely on
    //      groundY>0.5 (only the backdrop relief rises), but a few biomes sit
    //      on a slightly raised floor — the AABB is a belt-and-braces keep-out.
    let pMinX = city.minX, pMaxX = city.maxX, pMinZ = city.minZ, pMaxZ = city.maxZ;
    const regs = city.regions || [];
    for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (r.minX < pMinX) pMinX = r.minX;
      if (r.maxX > pMaxX) pMaxX = r.maxX;
      if (r.minZ < pMinZ) pMinZ = r.minZ;
      if (r.maxZ > pMaxZ) pMaxZ = r.maxZ;
    }
    if (city.annex) {
      const a = city.annex, R = a.radius || 120;
      if (a.cx - R < pMinX) pMinX = a.cx - R;
      if (a.cx + R > pMaxX) pMaxX = a.cx + R;
      if (a.cz - R < pMinZ) pMinZ = a.cz - R;
      if (a.cz + R > pMaxZ) pMaxZ = a.cz + R;
    }
    // small inset so trees may grow right up to (but not inside) the playfield
    const PAD = 14;
    function insidePlayfield(x, z) {
      return x > pMinX - PAD && x < pMaxX + PAD && z > pMinZ - PAD && z < pMaxZ + PAD;
    }

    // TERRAIN EROSION V3 ecology: when the offshore relief pipeline is live
    // (world/terrain_overhaul.js exports terrainTreeInfo), the scatter reads
    // ITS moisture/treeline/snowline fields — density follows the river
    // valleys and moist lowlands, thins to nothing at the treeline, never
    // crosses the snowline, and trees stunt near the top of their band. The
    // legacy uniform-density rules below stay byte-identical when V3 is off.
    const V3 = !!(CBZ.CONFIG && CBZ.CONFIG.TERRAIN_EROSION_V3 !== false &&
      typeof CBZ.terrainTreeInfo === "function");

    // overall scatter window: the playfield AABB grown by a wide wilderness
    // ring (this is where the backdrop relief lives). V3's relief band sits
    // farther offshore and is wider, so the ring grows and the grid coarsens
    // (same ~cap-sized forest, spread over the larger band — no west-side
    // cap-exhaustion bunching).
    const RING = V3 ? 1500 : 900;
    const wMinX = pMinX - RING, wMaxX = pMaxX + RING;
    const wMinZ = pMinZ - RING, wMaxZ = pMaxZ + RING;

    const haveTerrain = !!CBZ.terrainHeight;

    // TREES_V2 — the tree connection law (config.js + world/treeaudit.js).
    // The old builder set every trunk base at the CENTRE terrain sample with
    // zero sink, so on relief slopes (normal.y down to 0.6 ≈ 53°) the
    // DOWNHILL edge of the trunk hovered in the air. V2 seats each trunk
    // below the LOWEST sample under its footprint (position drops, the
    // trunk's Y-scale grows by the same amount — everything above ground is
    // byte-identical) and registers every planted part so CBZ.treeAudit()
    // proves the whole backdrop forest obeys the law. No new rng draws —
    // seat depth is a pure function of terrain (determinism intact).
    const TREES2 = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeRegisterTree);
    const SEAT = 0.35;                               // embed margin below the downhill sample
    if (TREES2 && CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("wildnature");

    // ============================================================
    //  GEOMETRY — unit-sized, base at y=0 so per-instance Y-scale grows
    //  upward (exactly the biome_forest pattern). Low radial segment counts
    //  keep the instanced geo cheap.
    //
    //  ONE TREE GRAMMAR (world/treeaudit.js §2). OWNER: "there's a type of
    //  tree that's this weird geometric shit with a very thin trunk... that
    //  type sucks. Then we have the type that has two cones... that needs to
    //  replace the other trees in the game."
    //
    //  THIS FILE SHIPPED BOTH TYPES AT ONCE, which is why the wilderness read
    //  as two unrelated forests overlaid. The conifer was already a layered
    //  cone stack (the good one); the BROADLEAF and the BIRCH shared a single
    //  squashed IcosahedronGeometry — 20 flat facets on a stick, and in the
    //  birch's case a stick tapering 0.16 -> 0.11 which, under a per-instance
    //  trunk scale of 0.6-1.1, is a 19-35 cm bole holding up a 13 m tree:
    //  the "very thin trunk" verbatim. Both crowns are now cone stacks out of
    //  the shared factory, distinguished by TAPER and TIER COUNT rather than
    //  by belonging to a different geometry family, and the birch bole goes
    //  to 0.26/0.17 (31-57 cm) — still the slender species, no longer a wire.
    //  The crowns are authored INSIDE THE OLD UNIT
    //  ENVELOPE (y[0.13,0.97], radius 0.51) so not one line of the placement
    //  loop moves and CBZ.treeAudit()'s chain sees the same overlaps.
    // ============================================================
    const GRAM = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_ONE_GRAMMAR !== false && CBZ.treeCrownGeo);
    // THE REAL TREE: leaf-card crowns and barked boles from world/vegetation.js
    const VKIT = CBZ.vegetationKit;
    const LEAF = !!(GRAM && VKIT && VKIT.customCrown);
    function trunkOf(rTop, rBase, roots, spread) {
      if (CBZ.treeTrunkGeo) {
        return CBZ.treeTrunkGeo({ rTop: rTop, rBase: rBase, h: 1, seg: 5,
          roots: roots, rootSeg: 3, spread: spread, site: "wildnature" });
      }
      const g = new THREE.CylinderGeometry(rTop, rBase, 1, 5);
      g.translate(0, 0.5, 0);
      return g;
    }

    // conifer: tapered trunk + a STACK of 3 cones baked into one crown geo
    // (so a layered fir is still a single instanced draw call).
    const trunkConGeo = trunkOf(0.16, 0.34, 3, 2.3);
    const coniferCrownGeo = (function () {
      // The factory's tier ladder reproduces the hand-authored stack that used
      // to live here (0.62/0.48/0.30 radii over 0.55/0.48/0.40 heights) to
      // within a rounding step at taper 0.73 — same envelope, same 3 whorls,
      // one fewer copy of the layer table in the codebase.
      if (GRAM) return CBZ.treeCrownGeo({ tiers: 3, r: 0.62, h: 1.18, seg: 6, taper: 0.73, site: "wildnature", leaf: LEAF });
      const parts = [];
      // three stacked cones, widest at the bottom — a fir silhouette in unit space
      const layers = [
        { y: 0.00, r: 0.62, h: 0.55 },
        { y: 0.42, r: 0.48, h: 0.48 },
        { y: 0.78, r: 0.30, h: 0.40 },
      ];
      for (const L of layers) {
        const c = new THREE.ConeGeometry(L.r, L.h, 6);
        c.translate(0, L.y + L.h / 2, 0);
        parts.push(c);
      }
      const BGU = THREE.BufferGeometryUtils;
      const merge = BGU && BGU.mergeBufferGeometries && BGU.mergeBufferGeometries.bind(BGU);
      if (merge) { const g = merge(parts, false); if (g) return g; }
      // fallback (BufferGeometryUtils absent): single tall cone
      const f = new THREE.ConeGeometry(0.6, 1.2, 6); f.translate(0, 0.6, 0); return f;
    })();

    // broadleaf: tapered trunk + a FULL two-whorl crown (fat taper 0.72 — a
    // broad warm canopy, the widest thing on the hillside).
    const trunkBroadGeo = trunkOf(0.22, 0.40, 4, 2.4);
    // birch: a pale bole (no longer spaghetti) under a NARROW, airy two-whorl
    // crown (taper 0.58, a smaller radius) — the accent tree stays the accent
    // tree, it just stops being a different species of geometry.
    const trunkBirchGeo = trunkOf(0.17, 0.26, 3, 2.2);
    const LEGACY_CROWN = (function () {
      const g = new THREE.IcosahedronGeometry(0.6, 0);
      g.scale(1, 0.82, 1);
      g.translate(0, 0.55, 0);
      if (CBZ.treeGrammarLegacy) { CBZ.treeGrammarLegacy("wildnature"); CBZ.treeGrammarLegacy("wildnature"); }
      return g;
    });
    // authored in the blob's exact unit envelope: y0 0.13, height 0.84, max
    // radius 0.51 == IcosahedronGeometry(0.6).scale(1,0.82,1)+0.55
    const broadCrownGeo = GRAM
      ? CBZ.treeCrownGeo({ tiers: 2, r: 0.51, h: 0.84, y0: 0.13, seg: 7, taper: 0.72, site: "wildnature", leaf: LEAF, seed: 1 })
      : LEGACY_CROWN();
    const birchCrownGeo = GRAM
      ? CBZ.treeCrownGeo({ tiers: 2, r: 0.44, h: 0.86, y0: 0.13, seg: 6, taper: 0.58, site: "wildnature", leaf: LEAF, seed: 2, n: 3, cards: 5 })
      : broadCrownGeo;

    // SNAG (4th species) — a bare, gnarled dead/burned trunk with a couple of
    // stub branches baked into ONE geo (still a single instanced draw call,
    // no crown mesh at all — genuinely distinct silhouette: gaunt and leafless
    // instead of another conical/round canopy). Adds visual variety to the
    // backdrop without adding cost (it's cheaper than every other species).
    // A snag keeps its ROOTS: a dead tree is the one that most obviously has
    // to still be gripping the hillside, and it is the silhouette you read
    // against the sky.
    const snagGeo = (function () {
      const trunk = trunkOf(0.07, 0.20, 3, 2.4);
      // (the factory bakes a bark colour; this file's white material draws
      // none, and the bare limbs merged with it below carry none)
      if (trunk.attributes.color) trunk.deleteAttribute("color");
      const parts = [trunk];
      // THE DEAD SPRUCE'S SILHOUETTE: a whorl ladder of bare, broken
      // branches — near level, longest low down, snapped short higher up —
      // and a split, broken leader. Authored in METRES on the AVERAGE snag
      // (9.5 m tall drawn at tr 0.7) and then divided into the unit space
      // the instance scale (tr, h, tr) expects, so a branch is a branch on a
      // typical snag rather than a vertical plank stretched by h.
      const H0 = 9.5, T0 = 0.7;
      let sa = 0.4;
      const UPV = new THREE.Vector3(0, 1, 0);
      const limb = function (y, az, len, rise, r0) {
        const dir = new THREE.Vector3(Math.cos(az), rise, Math.sin(az)).normalize();
        const b = new THREE.CylinderGeometry(r0 * 0.3, r0, len, 4, 1, true);
        b.translate(0, len / 2, 0);
        b.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, dir)));
        b.translate(0, y, 0);
        b.scale(1 / T0, 1 / H0, 1 / T0);
        parts.push(b);
        return dir;
      };
      for (let i = 0; i < 9; i++) {
        sa += 2.399;
        const y = 2.6 + i * 0.68;
        const len = (2.3 - i * 0.2) * (0.55 + 0.45 * Math.abs(Math.sin(i * 3.7)));   // some snapped short
        const d = limb(y, sa, len, -0.05 + 0.25 * Math.sin(i * 1.9), 0.065 - i * 0.004);
        // a surviving side twig on the longer ones
        if (len > 1.2) {
          const ox = d.x * len * 0.55, oy = y + d.y * len * 0.55, oz = d.z * len * 0.55;
          const t = new THREE.CylinderGeometry(0.008, 0.02, len * 0.4, 3, 1, true);
          const td = new THREE.Vector3(Math.cos(sa + 0.7), 0.35, Math.sin(sa + 0.7)).normalize();
          t.translate(0, len * 0.2, 0);
          t.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, td)));
          t.translate(ox, oy, oz);
          t.scale(1 / T0, 1 / H0, 1 / T0);
          parts.push(t);
        }
      }
      // the broken, forked leader
      limb(H0 * 0.86, 0.5, 1.5, 4.0, 0.05);
      limb(H0 * 0.90, 3.4, 1.1, 2.2, 0.035);
      const merge = THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries;
      if (merge) { const g = merge(parts, false); if (g) return g; }
      return trunk;   // fallback (BufferGeometryUtils absent): plain bare trunk
    })();

    // ---- WILDERNESS BOULDERS: GONE (WILD_ROCK_SCATTER, default false) -----
    // OWNER: "in the wilderness, there are little green and little gray rocks
    // — these little geometric things. Get rid of those. Those are stupid
    // too. You can have small rocks, but not these, like, boulders."
    // This was 2100 unit icosahedra scaled 0.5-2.9 m and tinted grey — the
    // exact object described, and the same class of clutter DESERT_ROCK_SCATTER
    // already deleted from the basin. THE RNG DRAWS STAY (the dead-draw
    // pattern): every candidate is still drawn and every accepted rock still
    // consumes its four transform draws, because this is a SHARED seeded
    // stream — dropping the loop would re-deal every tree, grass tuft and
    // bird home in the whole backdrop for a reason unrelated to the ask.
    // What goes is the geometry. Flip the flag true and the field returns.
    // NO SMALL-ROCK REPLACEMENT HERE ON PURPOSE: this scatter only ever lands
    // on the un-walkable backdrop relief (groundY > 0.5), so a boot-sized
    // stone out there is a triangle nobody can ever stand next to. The small
    // stones go where the player actually walks — city/biome_forest.js and
    // the backcountry in city/continent.js.
    const ROCKS = !!(CBZ.CONFIG && CBZ.CONFIG.WILD_ROCK_SCATTER === true);
    const rockGeo = ROCKS ? new THREE.IcosahedronGeometry(1, 0) : null;

    // grass/shrub tuft: a 3-quad cross-billboard (cheap, reads as a tuft from
    // any angle). Built by hand so it is one small merged geometry; each quad
    // has its base at y=0 (so per-instance Y-scale grows the blade upward).
    const grassGeo = (function () {
      const BGU = THREE.BufferGeometryUtils;
      const merge = BGU && BGU.mergeBufferGeometries && BGU.mergeBufferGeometries.bind(BGU);
      if (merge) {
        const quads = [];
        for (let i = 0; i < 3; i++) {
          const q = new THREE.PlaneGeometry(1, 1);
          q.translate(0, 0.5, 0);                      // base on the ground
          q.rotateY((i / 3) * Math.PI);                // fan three blades into a cross/star
          quads.push(q);
        }
        const g = merge(quads, false);
        if (g) return g;
      }
      // fallback (BufferGeometryUtils absent): a single upright quad
      const f = new THREE.PlaneGeometry(1, 1);
      f.translate(0, 0.5, 0);
      return f;
    })();

    // ============================================================
    //  SCATTER — grid-jitter over the wilderness window. For each candidate:
    //  reject if inside the playfield AABB, reject water (groundY<0.3), reject
    //  flat playable ground (groundY<0.5 — only the backdrop relief qualifies),
    //  reject steep cliffs (normal.y<0.6). Survivors are sorted into species.
    // ============================================================
    const conifers = [], broadleaves = [], birches = [], snags = [], rockList = [], grasses = [];
    const STEP = V3 ? 48 : 26;                        // grid pitch (jittered)
    const J = STEP * 0.62;                            // jitter amplitude
    // Scatter caps are FIXED at the full-fat values now. They used to read
    // CBZ.qScale at build time, which (a) meant the slider couldn't touch a
    // world after it was built and (b) broke build determinism: the caps gate
    // how many rng() draws the tree branch consumes, so two clients on
    // different tiers generated DIFFERENT forests (an MP desync). Every
    // client now builds the identical full forest; the LIVE quality tier
    // thins what's RENDERED via InstancedMesh.count (see the lodIMs listener
    // below) — placements are hash-shuffled so a truncated count is a
    // uniform thinning, not a map-corner wipe.
    const CAP_TREES = 7500;
    const CAP_ROCKS = 2100;
    const CAP_GRASS = 4800;

    function classify(x, z) {
      // playable keep-out + the flat-ground / water / cliff rules
      if (insidePlayfield(x, z)) return null;
      const gy = groundY(x, z);
      if (gy < 0.5) return null;                       // flat playfield apron or sea floor
      if (gy < 0.3) return null;                       // water (redundant w/ above, kept explicit)
      const ny = groundN(x, z).y;
      if (ny < 0.6) return null;                       // steep cliff face — nothing roots here
      if (V3) {
        // ecology from the relief field: moisture-driven density, treeline
        // fade, snowline flag, altitude stunting. (Scratch object — copy.)
        const ti = CBZ.terrainTreeInfo(x, z);
        if (!ti) return { gy, ny, dens: 0.3, stunt: 0, alt: 0, snow: false };
        return { gy, ny, dens: ti.dens, stunt: ti.stunt, alt: ti.alt, snow: ti.snow };
      }
      return { gy, ny };
    }

    for (let gx = wMinX; gx <= wMaxX; gx += STEP) {
      for (let gz = wMinZ; gz <= wMaxZ; gz += STEP) {
        const x = gx + (rng() - 0.5) * J;
        const z = gz + (rng() - 0.5) * J;
        const hit = classify(x, z);
        if (!hit) continue;
        const y = hit.gy;

        // higher / steeper-but-still-rootable ground favours conifers; gentler
        // lower foothills get more broadleaf + birch. Legacy: density rises
        // with height. V3: density follows the MOISTURE field instead (river
        // valleys and damp lowlands cluster dense, dry shoulders open up,
        // the treeline fades to nothing, the snowline is absolute).
        const r = rng();

        // GRASS / SHRUB tuft (its own scatter density — many, but capped).
        // Legacy: below y=14 only. V3: the lower half of the vegetation band,
        // denser where the tree density is (meadows share the moisture).
        const grassOK = V3 ? (hit.alt < 0.5 && rng() < 0.30 + hit.dens * 0.40)
          : (y < 14 && rng() < 0.55);
        if (grassOK && grasses.length < CAP_GRASS) {
          grasses.push({ x, z, y, s: 0.6 + rng() * 1.3, rot: rng() * 6.28 });
        }
        // ROCKS — sparse, more on steeper ground; V3 adds altitude scree
        // (rockfields climb PAST the treeline where trees no longer root).
        const rockP = V3 ? (0.045 + hit.alt * 0.10 + (hit.ny < 0.78 ? 0.05 : 0))
          : (hit.ny < 0.78 ? 0.10 : 0.045);
        if (rng() < rockP && rockList.length < CAP_ROCKS) {
          rockList.push({ x, z, y, s: 0.5 + rng() * 2.4, rot: rng() * 6.28, tilt: (rng() - 0.5) * 0.5 });
        }

        // TREES — legacy: keep probability rises with elevation. V3: the
        // moisture/clearing density field decides (0 above the treeline).
        if (V3 && hit.snow) continue;                    // absolute snowline
        const treeP = V3 ? (hit.dens <= 0.03 ? 0 : 0.08 + 0.74 * hit.dens)
          : (0.34 + Math.min(0.5, (y - 0.5) * 0.012));
        if (r > treeP) continue;
        if (conifers.length + broadleaves.length + birches.length + snags.length >= CAP_TREES) continue;

        const pick = rng();
        const rot = rng() * 6.28;
        const lean = (rng() - 0.5) * 0.06;
        // species mix: V3 shifts composition with altitude — valley floors
        // mix broadleaf/birch, the subalpine band goes conifer + snag.
        let cP = 0.56, bP = 0.80, biP = 0.93;
        if (V3) {
          const a2 = hit.alt;
          cP = 0.40 + 0.30 * a2;
          bP = cP + (0.34 - 0.26 * a2);
          biP = bP + (0.16 - 0.08 * a2);
        }
        // altitude stunting: trees shrink toward the treeline (krummholz)
        const shrink = V3 ? (1 - 0.42 * hit.stunt) : 1;
        if (pick < cP) {
          // CONIFER — taller, narrower; dominant on the high ground.
          // CROWN WIDTH IS A FRACTION OF HEIGHT, NOT A CONSTANT. It used to
          // be a flat 0.7-1.2 regardless of the tree, so a 20 m fir wore a
          // crown 1.5 m across — a green needle, which is a large part of why
          // the backdrop forest read as spikes rather than trees. A real fir
          // is 20-25% as wide as it is tall; this lands at 16-25% (the crown
          // geo's own radius is 0.62, so world radius = 0.62*cR). SAME SINGLE
          // rng() DRAW in the same position — the stream is untouched.
          const h = (7 + rng() * 13) * shrink;
          conifers.push({ x, z, y, h, tr: 0.55 + rng() * 0.5, rot, lean,
            cR: h * (0.13 + rng() * 0.075), cH: h * (0.9 + rng() * 0.25) });
        } else if (pick < bP) {
          // BROADLEAF — squat, round canopy
          const h = (5 + rng() * 8) * shrink;
          broadleaves.push({ x, z, y, h, tr: 0.7 + rng() * 0.6, rot, lean,
            cR: h * (0.42 + rng() * 0.16), cH: h * (0.5 + rng() * 0.2),
            cY: h * (0.7 + rng() * 0.1) });
        } else if (pick < biP) {
          // BIRCH — thin, pale, airy
          const h = (6 + rng() * 7) * shrink;
          birches.push({ x, z, y, h, tr: 0.6 + rng() * 0.5, rot, lean,
            cR: h * (0.26 + rng() * 0.12), cH: h * (0.34 + rng() * 0.16),
            cY: h * (0.74 + rng() * 0.08) });
        } else {
          // SNAG — sparse dead/bare trees (4th species), a bit shorter on
          // average so a few gaunt silhouettes punctuate the canopy rather
          // than dominate it. (V3: their share RISES near the treeline —
          // dead standing timber is the natural top-of-forest signature.)
          const h = (5 + rng() * 9) * shrink;
          snags.push({ x, z, y, h, tr: 0.5 + rng() * 0.4, rot, lean });
        }
      }
    }

    // ---- TERRAIN-ABSENT FALLBACK: no relief to forest, so plant a modest
    //      decorative tree BELT just outside the playfield on flat ground,
    //      still fully instanced. Keeps the horizon from being naked even
    //      before world/terrain.js exists. -----------------------------------
    if (!haveTerrain && conifers.length + broadleaves.length + birches.length === 0) {
      const cX = (pMinX + pMaxX) / 2, cZ = (pMinZ + pMaxZ) / 2;
      const beltR = Math.max(pMaxX - pMinX, pMaxZ - pMinZ) / 2 + 90;   // just past the edge
      const BELT_N = 1400;
      for (let i = 0; i < BELT_N; i++) {
        const a = rng() * Math.PI * 2;
        const rr = beltR + rng() * 220;                                // a band, not a ring
        const x = cX + Math.cos(a) * rr, z = cZ + Math.sin(a) * rr;
        if (insidePlayfield(x, z)) continue;
        const rot = rng() * 6.28, lean = (rng() - 0.5) * 0.05;
        const pick = rng();
        if (pick < 0.62) {
          const h = 7 + rng() * 11;
          conifers.push({ x, z, y: 0, h, tr: 0.55 + rng() * 0.5, rot, lean,
            cR: h * (0.13 + rng() * 0.075), cH: h * (0.9 + rng() * 0.25) });   // crown width follows height (see the main scatter)
        } else if (pick < 0.88) {
          const h = 5 + rng() * 7;
          broadleaves.push({ x, z, y: 0, h, tr: 0.7 + rng() * 0.6, rot, lean,
            cR: h * (0.42 + rng() * 0.16), cH: h * (0.5 + rng() * 0.2), cY: h * (0.72) });
        } else {
          const h = 6 + rng() * 6;
          birches.push({ x, z, y: 0, h, tr: 0.6 + rng() * 0.4, rot, lean,
            cR: h * (0.26 + rng() * 0.1), cH: h * (0.34 + rng() * 0.14), cY: h * (0.74) });
        }
        if (rng() < 0.5) grasses.push({ x, z, y: 0, s: 0.6 + rng() * 1.2, rot: rng() * 6.28 });
      }
    }

    // ---- deterministic shuffle so live count-thinning is spatially uniform.
    // Instance i of each IM is placement i of its list; the render loop draws
    // instances [0, im.count). Shuffling by position hash means "the first K"
    // is a uniform random K-subset of the map — cheap density LOD with zero
    // per-frame work. Position-hash (not Math.random) keeps it byte-identical
    // per seed across clients.
    function lodShuffle(list, salt) {
      const h = CBZ.hash01
        ? function (p) { return CBZ.hash01(p.x, p.z, salt); }
        : function (p) { const s = Math.sin(p.x * 12.9898 + p.z * 78.233 + salt) * 43758.5453; return s - Math.floor(s); };
      list.sort(function (a, b) { return h(a) - h(b); });
    }
    lodShuffle(conifers, 101); lodShuffle(broadleaves, 102); lodShuffle(birches, 103);
    lodShuffle(snags, 104); lodShuffle(rockList, 105); lodShuffle(grasses, 106);

    // ============================================================
    //  BUILD the InstancedMeshes. Helper builds one species (trunk + crown)
    //  with per-instance matrix + instanceColor in a single pass.
    // ============================================================
    const lodIMs = [];       // [{im, full}] — every scatter IM, for live count-thinning
    const speciesIMs = [];   // every trunk/crown InstancedMesh built below (for the distance LOD pass)
    function buildSpecies(list, trunkGeo, crownGeo, opts) {
      const N = list.length;
      if (!N) return;
      const trunkMat = LEAF ? VKIT.material("wood") : whiteMat(false);
      const crownMat = LEAF && crownGeo.userData.leafCards ? VKIT.material("foliage") : whiteMat(false);
      const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
      const crownIM = new THREE.InstancedMesh(crownGeo, crownMat, N);
      trunkIM.castShadow = crownIM.castShadow = true;
      if (LEAF && crownGeo.userData.leafCards) crownIM.customDepthMaterial = VKIT.depthMaterial("foliage");
      trunkIM.receiveShadow = crownIM.receiveShadow = true;
      trunkIM.frustumCulled = false; crownIM.frustumCulled = false;   // r128 instanced cull bug
      const tCol = new Float32Array(N * 3), cCol = new Float32Array(N * 3);
      const tbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(trunkGeo) : null;
      const cbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(crownGeo) : null;

      for (let i = 0; i < N; i++) {
        const t = list[i];
        // TRUNK — unit cylinder scaled to (radius, height, radius), base on
        // ground. V2: base drops to (lowest footprint sample − SEAT); the top
        // stays at t.y + t.h so every crown reads exactly as before.
        let ty = t.y, th = t.h, seatRef = t.y;
        if (TREES2) {
          const fr = Math.max((tbb ? tbb.max.x : 0.4) * t.tr, 0.6);
          const gu = CBZ.treeGroundUnder(groundY, t.x, t.z, fr);
          seatRef = Math.min(t.y, gu.min);             // the DOWNHILL surface
          ty = seatRef - SEAT;
          th = (t.y + t.h) - ty;
        }
        dummy.position.set(t.x, ty, t.z);
        dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
        dummy.scale.set(t.tr, th, t.tr);
        dummy.updateMatrix();
        trunkIM.setMatrixAt(i, dummy.matrix);
        let parts = null;
        if (TREES2 && tbb) {
          parts = [];
          CBZ.treeAabbPush(parts, dummy.matrix, tbb.min.x, tbb.min.y, tbb.min.z, tbb.max.x, tbb.max.y, tbb.max.z);
        }

        // CROWN — sits atop the trunk. opts.crownAtTop controls how the unit
        // crown geo maps onto the tree (conifer crown sits from ~55% up the
        // trunk; broadleaf/birch crowns are a ball centred at cY).
        let cy, cs;
        if (opts.kind === "conifer") {
          cy = t.y + t.h * 0.5;                 // crown starts halfway up
          cs = Math.max(t.cR, 0.4);
          dummy.position.set(t.x, cy, t.z);
          dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
          dummy.scale.set(cs, t.cH, cs);        // crown geo is unit-height; cH scales the stack
        } else {
          cy = t.y + t.cY;
          dummy.position.set(t.x, cy, t.z);
          dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
          dummy.scale.set(t.cR, t.cH, t.cR);
        }
        dummy.updateMatrix();
        crownIM.setMatrixAt(i, dummy.matrix);
        if (parts && cbb) {
          CBZ.treeAabbPush(parts, dummy.matrix, cbb.min.x, cbb.min.y, cbb.min.z, cbb.max.x, cbb.max.y, cbb.max.z);
          CBZ.treeRegisterTree("wildnature", seatRef, parts);
        }

        // ---- per-instance COLOUR (instanceColor — still one draw call) ----
        opts.tint(col, rng, t);                 // sets `col` for the crown
        cCol[i * 3] = col.r; cCol[i * 3 + 1] = col.g; cCol[i * 3 + 2] = col.b;
        opts.bark(col, rng, t);                 // sets `col` for the trunk
        tCol[i * 3] = col.r; tCol[i * 3 + 1] = col.g; tCol[i * 3 + 2] = col.b;
      }
      trunkIM.instanceColor = new THREE.InstancedBufferAttribute(tCol, 3);
      crownIM.instanceColor = new THREE.InstancedBufferAttribute(cCol, 3);
      trunkIM.instanceMatrix.needsUpdate = true;
      crownIM.instanceMatrix.needsUpdate = true;
      trunkIM.userData.sceneryScale = crownIM.userData.sceneryScale = true;   // horizon scenery (core/sight.js)
      root.add(trunkIM); root.add(crownIM);
      speciesIMs.push(trunkIM, crownIM);
      // contact: each crown's footprint in shade, laid on the relief's own slope
      if (CBZ.treeFoot) {
        const feet = [];
        for (let i = 0; i < N; i++) { const t = list[i]; feet.push(t.x, t.y, t.z, Math.max(1.2, t.cR * 0.9), 0); }
        CBZ.treeFoot.add(root, feet, { name: "wildnature-" + (opts.kind || "trees"), heightAt: groundY, fogScale: true });
      }
      lodIMs.push({ im: trunkIM, full: N }, { im: crownIM, full: N });
      adoptLod([{ im: trunkIM, slot: 1 }, { im: crownIM, slot: 0 }], "wildnature-" + opts.kind, crownGeo.uuid, N);
    }
    // ONE TREE AT EVERY DISTANCE (world/treelod.js): the pools above are the
    // near form; a mid cut of the same crown and an impostor baked from this
    // species carry it to the fog. The quality slider thins all three alike.
    function adoptLod(parts, name, key, N) {
      if (!CBZ.treeLod) return;
      const L = CBZ.treeLod.adopt({ parts: parts, name: name, key: "wildnature-" + key, root: root, size: 256 });
      if (!L) return;
      for (let i = 0; i < L.mid.length; i++) lodIMs.push({ im: L.mid[i], full: N });
      if (L.imp) lodIMs.push({ im: L.imp, full: N });
    }

    // CONIFER — dark blue-green needles, brown bark
    buildSpecies(conifers, trunkConGeo, coniferCrownGeo, {
      kind: "conifer",
      tint: function (c, r) { c.setRGB(0.08 + r() * 0.07, 0.26 + r() * 0.16, 0.12 + r() * 0.08); },
      bark: function (c, r) { const s = 0.30 + r() * 0.14; c.setRGB(s, s * 0.66, s * 0.40); },
    });
    // BROADLEAF — brighter leafy green, warm brown bark
    buildSpecies(broadleaves, trunkBroadGeo, broadCrownGeo, {
      kind: "broad",
      tint: function (c, r) { c.setRGB(0.26 + r() * 0.18, 0.44 + r() * 0.18, 0.16 + r() * 0.10); },
      bark: function (c, r) { const s = 0.34 + r() * 0.16; c.setRGB(s, s * 0.62, s * 0.36); },
    });
    // BIRCH — pale yellow-green crown, near-white bark (the airy accent tree).
    // Its OWN narrow two-whorl crown now (it used to share the broadleaf's
    // blob, which is how two "different species" ended up the same object at
    // two scales). Separate geometry costs nothing: they were already two
    // InstancedMeshes, so sharing the geo never saved a draw call.
    buildSpecies(birches, trunkBirchGeo, birchCrownGeo, {
      kind: "broad",
      tint: function (c, r) { c.setRGB(0.42 + r() * 0.16, 0.56 + r() * 0.14, 0.22 + r() * 0.10); },
      bark: function (c, r) { const s = 0.78 + r() * 0.14; c.setRGB(s, s, s * 0.94); },
    });

    // SNAG (4th species) — a single-mesh species (bare trunk + stub branches
    // baked into ONE geo, no separate crown IM needed — cheaper than the
    // other three species, not more). Grey-brown, weathered/burned bark tint.
    const snagIMs = [];
    if (snags.length) {
      const N = snags.length;
      const snagMat = whiteMat(false);
      const snagIM = new THREE.InstancedMesh(snagGeo, snagMat, N);
      snagIM.castShadow = true; snagIM.receiveShadow = true;
      snagIM.frustumCulled = false;
      const sCol = new Float32Array(N * 3);
      const sbb = TREES2 && CBZ.treeGeoBounds ? CBZ.treeGeoBounds(snagGeo) : null;
      for (let i = 0; i < N; i++) {
        const t = snags[i];
        // V2 seat (same law as buildSpecies): base below the downhill sample.
        let ty = t.y, th = t.h, seatRef = t.y;
        if (TREES2) {
          const fr = Math.max(0.48 * t.tr, 0.6);   // the ROOT flare's reach, not the branches' (they are in the air)
          const gu = CBZ.treeGroundUnder(groundY, t.x, t.z, fr);
          seatRef = Math.min(t.y, gu.min);
          ty = seatRef - SEAT;
          th = (t.y + t.h) - ty;
        }
        dummy.position.set(t.x, ty, t.z);
        dummy.rotation.set(t.lean, t.rot, t.lean * 0.5);
        dummy.scale.set(t.tr, th, t.tr);
        dummy.updateMatrix();
        snagIM.setMatrixAt(i, dummy.matrix);
        if (TREES2 && sbb) {
          const parts = [];
          CBZ.treeAabbPush(parts, dummy.matrix, sbb.min.x, sbb.min.y, sbb.min.z, sbb.max.x, sbb.max.y, sbb.max.z);
          CBZ.treeRegisterTree("wildnature", seatRef, parts);
        }
        const g = 0.30 + rng() * 0.14;               // grey-brown weathered wood
        col.setRGB(g, g * 0.86, g * 0.72);
        sCol[i * 3] = col.r; sCol[i * 3 + 1] = col.g; sCol[i * 3 + 2] = col.b;
      }
      snagIM.instanceColor = new THREE.InstancedBufferAttribute(sCol, 3);
      snagIM.instanceMatrix.needsUpdate = true;
      snagIM.userData.sceneryScale = true;
      root.add(snagIM);
      snagIMs.push(snagIM);
      lodIMs.push({ im: snagIM, full: N });
      adoptLod([{ im: snagIM, slot: 0 }], "wildnature-snag", snagGeo.uuid, N);
    }

    // ============================================================
    //  ROCKS — one instanced icosahedron, grey/brown per-instance, flatShaded.
    //  DEAD-DRAWN when WILD_ROCK_SCATTER is false (the default): the loop
    //  still runs and still burns its two colour draws per rock, because the
    //  GRASS block below reads the very same seeded stream and would
    //  otherwise be re-tinted by a flag that has nothing to do with grass.
    //  Only the InstancedMesh is withheld. This is the DESERT_ROCK_SCATTER
    //  pattern, verbatim.
    // ============================================================
    if (rockList.length) {
      const NR = rockList.length;
      const rockMat = ROCKS ? whiteMat(true) : null;   // flatShading on for crisp facets
      const rockIM = ROCKS ? new THREE.InstancedMesh(rockGeo, rockMat, NR) : null;
      if (rockIM) { rockIM.castShadow = rockIM.receiveShadow = true; rockIM.frustumCulled = false; }
      const rCol = new Float32Array(NR * 3);
      for (let i = 0; i < NR; i++) {
        const k = rockList[i];
        if (rockIM) {
          dummy.position.set(k.x, k.y + k.s * 0.35, k.z);
          dummy.rotation.set(k.tilt, k.rot, k.tilt * 0.7);
          dummy.scale.set(k.s, k.s * (0.7 + ((k.s * 13) % 1) * 0.4), k.s);
          dummy.updateMatrix();
          rockIM.setMatrixAt(i, dummy.matrix);
        }
        // grey with a hint of warm brown variance
        const g = 0.38 + rng() * 0.22;
        col.setRGB(g, g * (0.93 + rng() * 0.1), g * 0.9);
        rCol[i * 3] = col.r; rCol[i * 3 + 1] = col.g; rCol[i * 3 + 2] = col.b;
      }
      if (rockIM) {
        rockIM.instanceColor = new THREE.InstancedBufferAttribute(rCol, 3);
        rockIM.instanceMatrix.needsUpdate = true;
        rockIM.userData.sceneryScale = true;
        root.add(rockIM);
        lodIMs.push({ im: rockIM, full: NR });
      }
    }

    // ============================================================
    //  GRASS / SHRUB TUFTS — one instanced cross-billboard, capped count.
    //  DoubleSide so the cross reads from any camera angle; the tuft sits on
    //  the ground (base at y=0 in geo space) and is scaled small.
    // ============================================================
    if (grasses.length) {
      const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      grassMat._shared = true;
      const NG = grasses.length;
      const grassIM = new THREE.InstancedMesh(grassGeo, grassMat, NG);
      grassIM.castShadow = false;                      // tufts don't need to cast (perf)
      grassIM.receiveShadow = true;
      grassIM.frustumCulled = false;
      const gCol = new Float32Array(NG * 3);
      for (let i = 0; i < NG; i++) {
        const t = grasses[i];
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s * 1.3, t.s * 1.6, t.s * 1.3);
        dummy.updateMatrix();
        grassIM.setMatrixAt(i, dummy.matrix);
        col.setRGB(0.22 + rng() * 0.16, 0.40 + rng() * 0.18, 0.14 + rng() * 0.08);
        gCol[i * 3] = col.r; gCol[i * 3 + 1] = col.g; gCol[i * 3 + 2] = col.b;
      }
      grassIM.instanceColor = new THREE.InstancedBufferAttribute(gCol, 3);
      grassIM.instanceMatrix.needsUpdate = true;
      grassIM.userData.sceneryScale = true;
      root.add(grassIM);
      lodIMs.push({ im: grassIM, full: NG });
    }

    // ---- LIVE density LOD: the perf/quality slider thins the scatter -------
    // instantly by shrinking each InstancedMesh's draw count (tier 0 renders
    // ~35% of the forest, Best renders 100% = the full build — byte-identical
    // to before). The shuffle above makes any prefix a uniform subset. The
    // build itself never changes, so MP world determinism is untouched.
    function applyScatterLOD() {
      const frac = CBZ.qScale ? CBZ.qScale(0.35, 1) : 1;
      for (let i = 0; i < lodIMs.length; i++) {
        const e = lodIMs[i];
        e.im.count = Math.max(1, Math.round(e.full * frac));
      }
    }
    if (CBZ.onQualityChange) CBZ.onQualityChange(applyScatterLOD);
    else applyScatterLOD();

    // ============================================================
    //  SIMPLE DISTANCE LOD — thousands of tree instances render full detail
    //  at every distance today. A throttled onUpdate checks ONE distance
    //  (camera/player to the wilderness field's centre, the playfield AABB
    //  midpoint) and toggles castShadow off across every tree species'
    //  InstancedMeshes once nobody is close enough for the shadows to
    //  resolve into anything visible — backdrop trees on distant hills are
    //  never close to the camera, so this is close to a permanent win, but
    //  it stays a real distance check (not a hardcoded off) so a flycam /
    //  future traversal upgrade still gets shadows up close. Hysteresis band
    //  avoids flicker at the boundary. O(species count), not O(instance
    //  count) — cheap no matter how many trees CAP_TREES allows.
    // ============================================================
    (function distanceLOD() {
      const allTreeIMs = speciesIMs.concat(snagIMs);
      if (!CBZ.onUpdate || !allTreeIMs.length) return;
      const lodCX = (pMinX + pMaxX) / 2, lodCZ = (pMinZ + pMaxZ) / 2;
      const fieldR = Math.max(pMaxX - pMinX, pMaxZ - pMinZ) / 2;
      const LOD_NEAR = fieldR + RING * 0.45, LOD_FAR = fieldR + RING * 0.65;   // hysteresis band
      let detailed = true;
      CBZ.onUpdate(99.2, function () {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        const P = CBZ.player;
        if (!P || !P.pos) return;
        const d = Math.hypot(P.pos.x - lodCX, P.pos.z - lodCZ);
        if (detailed && d > LOD_FAR) {
          detailed = false;
          for (let i = 0; i < allTreeIMs.length; i++) allTreeIMs[i].castShadow = false;
        } else if (!detailed && d < LOD_NEAR) {
          detailed = true;
          for (let i = 0; i < allTreeIMs.length; i++) allTreeIMs[i].castShadow = true;
        }
      });
    })();

    // ============================================================
    //  CROWS — loose flocks of American crows over the country, drawn by the
    //  bird kit (world/birdkit.js): real size (0.45 m, 0.92 m across), black
    //  with a blue-violet gloss, five fingered primaries, ~4 wingbeats a
    //  second with short glides; a near and a far InstancedMesh, two draws
    //  for every crow.
    //
    //  IN THE AIR: classic boids inside each flock (separation, alignment,
    //  cohesion, a pull toward the flock's wandering home) at a crow's speed,
    //  7-12 m/s cruising, up to 17 m/s when a shot scatters them. The
    //  steering is amortised (one flock per tick); the flight is integrated
    //  and drawn every frame. Each crow banks into its turn (tan bank = v x
    //  turn rate / g), noses up into a climb, beats when it climbs or is slow
    //  and glides when it can.
    //
    //  ON THE GROUND, as crows live: every so often a flock comes down in a
    //  loose group on open ground (a road, along a wall, a hedge or the
    //  trees, grass), each bird gliding in on a line it has checked is clear
    //  of everything solid and flaring onto its own spot. They walk, peck and
    //  look about; one keeps watch, from a post or a wall top near the group
    //  when there is one, else standing tall at its edge. Someone on foot or a
    //  vehicle under way coming close flushes them (sooner with the lookout
    //  posted): they burst up away from it and come down again further on. A
    //  shot scatters them a long way. After a while on one patch they move on.
    //
    //  Placement is deterministic on this file's seeded stream; the ground
    //  life runs on each flock's own stream.
    // ============================================================
    (function flockingBirds() {
      const BK = CBZ.birdKit;
      if (!CBZ.onUpdate || !BK || !BK.flock || !CBZ.loftKit || !CBZ.loftKit.sweep) return;
      const TAU = Math.PI * 2;

      const FLOCK_COUNT = 3;                 // "a few flocks"
      const BIRDS_PER_FLOCK_MIN = 8, BIRDS_PER_FLOCK_MAX = 15;
      const fieldCX = (pMinX + pMaxX) / 2, fieldCZ = (pMinZ + pMaxZ) / 2;
      const fieldR = Math.max(pMaxX - pMinX, pMaxZ - pMinZ) / 2;
      const totalCap = FLOCK_COUNT * BIRDS_PER_FLOCK_MAX;
      const kit = BK.flock("crow", totalCap, { name: "wild-crows" });
      root.add(kit.mesh); root.add(kit.far);

      // the same seeded draws as ever, in the same order (the stream is shared)
      const flocks = [];
      for (let f = 0; f < FLOCK_COUNT; f++) {
        const n = BIRDS_PER_FLOCK_MIN + Math.floor(rng() * (BIRDS_PER_FLOCK_MAX - BIRDS_PER_FLOCK_MIN + 1));
        const a = rng() * Math.PI * 2, rr = rng() * fieldR * 0.9;
        const homeX = fieldCX + Math.cos(a) * rr, homeZ = fieldCZ + Math.sin(a) * rr;
        // height over the ground under the flock: tree-top work to open sky
        const alt = 22 + rng() * 26;
        const wanderR = 60 + rng() * 60;      // how far the flock's centre roams from home
        rng(); rng(); rng();                  // (three draws that coloured the old silhouettes)
        const birds = [];
        for (let i = 0; i < n; i++) {
          const bx = homeX + (rng() - 0.5) * 12, bz = homeZ + (rng() - 0.5) * 12, by = (rng() - 0.5) * 6;
          const heading = rng() * Math.PI * 2;
          const k1 = rng(), k2 = rng();
          birds.push({
            x: bx, y: by, z: bz, dy: by,
            vx: Math.cos(heading) * 9, vz: Math.sin(heading) * 9, vy: 0, ax: 0, ay: 0, az: 0,
            clk: {}, P: {}, sc: 0.92 + k2 * 0.16, rs: 1 + Math.floor(k1 * 2147483000),
            yaw: Math.atan2(-Math.sin(heading), Math.cos(heading)), yawRate: 0, roll: 0, pitch: 0,
            // fly | approach | ground | lookout | takeoff
            mode: "fly", spot: null, ap: null, delay: 0, lookout: false, gst: {}, T: 0,
          });
        }
        flocks.push({
          birds, homeX, homeZ, alt, wanderR, gy: groundY(homeX, homeZ) || 0,
          // slow independent drift so each flock's centre wanders
          driftAngle: rng() * Math.PI * 2, driftT: 4 + rng() * 6,
          // the ground life: air -> landing -> ground -> air (its own stream)
          mode: "air", airT: 0, patch: null, groundT: 0, landT: 0, checkT: 0, heading: 0,
          hop: false, goX: null, goZ: null, awayX: null, awayZ: null, hopMin: 35, hopMax: 140,
          rs: 7919 * (f + 1) + 13,
        });
      }
      for (let f = 0; f < flocks.length; f++) for (const b of flocks[f].birds) b.y = flocks[f].gy + flocks[f].alt + b.dy;
      function rndOf(b) {
        return b.rnd || (b.rnd = function () { b.rs = (b.rs * 16807) % 2147483647; return (b.rs - 1) / 2147483646; });
      }
      // each flock's first landing a little while after the world comes up
      for (let f = 0; f < flocks.length; f++) flocks[f].airT = 8 + rndOf(flocks[f])() * 30;

      // ============================================================
      //  LIVE BIRDS — every crow carries a lightweight record on the shared
      //  CBZ.cityWildlife registry (external: wildlife.js never drives it;
      //  onShot routes cityWildlifeHit damage back here), so each one is a
      //  real hitscan target: shoot one and it falls out of the sky while its
      //  flock bursts apart; any nearby gunshot scatters them too (a wrap on
      //  CBZ.cityAlarm, markers carried forward). Records add no draws on
      //  this file's seeded stream; panic and respawn are runtime only.
      // ============================================================
      const CTL = !(CBZ.CONFIG && CBZ.CONFIG.ANIMALS_ALL_CONTROLLABLE === false);
      const BIRD_SPECIES = {
        id: "crow", name: "American Crow", rarity: "common", biome: "wilderness",
        hp: 4, spd: 10, danger: 0, scale: 0.35, respawn: false,   // never in the breeding pass
      };
      function scatterFlocks(x, z, r) {
        for (let f = 0; f < flocks.length; f++) {
          const fl = flocks[f];
          let near = false;
          for (let i = 0; i < fl.birds.length && !near; i++) {
            const b = fl.birds[i];
            if (b.parked || b.falling) continue;
            const dx = b.x - x, dz = b.z - z;
            if (dx * dx + dz * dz < r * r) near = true;
          }
          if (near) { fl.panicT = Math.max(fl.panicT || 0, 4); fl.panicX = x; fl.panicZ = z; }
        }
      }
      function birdShot(b, hit, w) {
        const rec = b.rec;
        if (!rec || rec.dead) return { head: false, down: false, dmg: 0 };
        const dmg = Math.max(1, Math.round((w && w.damage) || 20));
        rec.hp -= dmg;
        scatterFlocks(b.x, b.z, 70);                     // the hit panics the sky
        if (rec.hp <= 0) {
          rec.dead = true; rec.state = "dead";
          b.falling = true; b.vy = Math.min(b.vy || 0, -1);
          b.spin = (Math.random() - 0.5) * 9;
          b.mode = "fly"; b.spot = null; b.ap = null; b.lookout = false;
          if (CBZ.cityKillFeed) { try { CBZ.cityKillFeed("You", "American Crow", "hunted"); } catch (e) {} }
          return { head: !!(hit && hit.head), down: true, dmg: dmg };
        }
        return { head: !!(hit && hit.head), down: false, dmg: dmg };
      }
      if (CTL && CBZ.cityWildlife) {
        for (let f = 0; f < flocks.length; f++) {
          const fl = flocks[f];
          for (let i = 0; i < fl.birds.length; i++) {
            const b = fl.birds[i];
            // proxy "group": a real (never rendered, never scene-added)
            // THREE.Group — fpsmode's sphere scan reads .position/.visible,
            // and systems/markers.js adds an overhead marker into every
            // wildlife record's group. The torso sphere sits at group.y + 1.0,
            // so the proxy rides 1.0 below the bird's body to land the sphere on it.
            const gproxy = new THREE.Group();
            gproxy.position.set(b.x, b.y - 1.0, b.z);
            const rec = {
              animal: true, external: true, bird: true, kind: "bird",
              species: BIRD_SPECIES, dead: false, hp: BIRD_SPECIES.hp, maxHp: BIRD_SPECIES.hp,
              ko: 0, escaped: false, state: "fly", alarm: 0,
              pos: { x: b.x, y: b.y, z: b.z },
              group: gproxy,
            };
            rec.onShot = (function (bb) { return function (hit, w) { return birdShot(bb, hit, w); }; })(b);
            b.rec = rec;
            CBZ.cityWildlife.push(rec);
          }
        }
      }
      function setBirdRecsVisible(v) {
        for (let f = 0; f < flocks.length; f++) {
          const birds = flocks[f].birds;
          for (let i = 0; i < birds.length; i++) if (birds[i].rec) birds[i].rec.group.visible = v;
        }
      }
      // gunshot panic hook — retried from the tick until CBZ.cityAlarm exists.
      let birdAlarmOk = !CTL;
      function installBirdAlarm() {
        if (birdAlarmOk) return;
        const alarm = CBZ.cityAlarm;
        if (typeof alarm !== "function") return;
        if (alarm._birdScatterWrapped) { birdAlarmOk = true; return; }
        const wrap = function (x, z) {
          try { scatterFlocks(x, z, 95); } catch (e) {}
          return alarm.apply(this, arguments);
        };
        for (const k in alarm) wrap[k] = alarm[k];       // carry other wrappers' markers forward
        wrap._birdScatterWrapped = true;
        CBZ.cityAlarm = wrap;
        birdAlarmOk = true;
      }
      installBirdAlarm();

      // ============================================================
      //  WHERE A CROW CAN BE — the world's own queries: the ground a walking
      //  body reads, the colliders (walls, fences, cars, trunks, posts), the
      //  roofs and decks over a point, the water, the roads
      // ============================================================
      const _colQ = [], _roads = [], _ray = { hit: false }, _cover = { g: 0 };
      // what a crow stands on: the ground a walking body reads, near the terrain
      function landY(x, z) {
        const g = groundY(x, z);
        if (CBZ.walkGroundAt) { const y = CBZ.walkGroundAt(x, z, g + 0.6); if (isFinite(y)) return y; }
        if (CBZ.floorAt) { const y = CBZ.floorAt(x, z); if (isFinite(y)) return y; }
        return g;
      }
      // a collider's ground-plan distance from a point (0 inside)
      function colliderDist(c, x, z) {
        let lx = x, lz = z, x0 = c.minX, x1 = c.maxX, z0 = c.minZ, z1 = c.maxZ;
        if (c.yaw && c.hw != null) {
          const co = Math.cos(c.yaw), si = Math.sin(c.yaw), rx = x - c.cx, rz = z - c.cz;
          lx = rx * co - rz * si; lz = rx * si + rz * co; x0 = -c.hw; x1 = c.hw; z0 = -c.hd; z1 = c.hd;
        }
        const dx = lx < x0 ? x0 - lx : (lx > x1 ? lx - x1 : 0), dz = lz < z0 ? z0 - lz : (lz > z1 ? lz - z1 : 0);
        return Math.hypot(dx, dz);
      }
      function wet(x, z) {
        if (!CBZ.cityWaterAt) return false;
        try { return !!CBZ.cityWaterAt(x, z); } catch (e) { return false; }
      }
      // open ground: dry, level, nothing over it, nothing standing within r
      // that a crow could not walk over (a kerb or a slab is fine)
      function openGround(x, z, r) {
        if (wet(x, z)) return false;
        const y = landY(x, z);
        if (!isFinite(y)) return false;
        if (CBZ.surfaceTopAt && CBZ.surfaceTopAt(x, z, 1e6, 0.2) > y + 0.25) return false;
        if (CBZ.queryCollidersInto) {
          const n = CBZ.queryCollidersInto(x, z, r + 0.5, _colQ);
          let hit = false;
          for (let i = 0; i < n && !hit; i++) {
            const c = _colQ[i];
            if (c.minX == null || (c.y1 != null && c.y1 < y + 0.15) || (c.y0 != null && c.y0 > y + 2.5)) continue;
            if (colliderDist(c, x, z) < r) hit = true;
          }
          _colQ.length = 0;
          if (hit) return false;
        }
        const nn = groundN(x, z);
        return !nn || nn.y > 0.9;
      }
      // the places crows choose: a road, the edge of something (a wall, a
      // hedge, a fence, the trees), grass
      function onRoad(x, z) {
        if (!CBZ.roadsNear) return false;
        const L = CBZ.roadsNear(x, z, 1, _roads);
        let on = false;
        for (let i = 0; i < L.length && !on; i++) {
          const r = L[i];
          if (!r || r.elevated || !isFinite(r.x)) continue;
          const w = (r.w != null ? r.w : (r.width != null ? r.width : 18)) / 2 - 0.5, l = (r.len || 0) / 2;
          if (Math.abs(x - r.x) < (r.vertical ? w : l) && Math.abs(z - r.z) < (r.vertical ? l : w)) on = true;
        }
        _roads.length = 0;
        return on;
      }
      function edgeNear(x, z, y, r0, r1) {
        if (!CBZ.queryCollidersInto) return false;
        const n = CBZ.queryCollidersInto(x, z, r1, _colQ);
        let e = false;
        for (let i = 0; i < n && !e; i++) {
          const c = _colQ[i];
          if (c.minX == null || (c.y1 != null && c.y1 < y + 0.7)) continue;
          const d = colliderDist(c, x, z);
          if (d > r0 && d < r1) e = true;
        }
        _colQ.length = 0;
        return e;
      }
      function grassAt(x, z) {
        if (!CBZ.continentCoverAt) return false;
        _cover.g = 0;
        try { return !!CBZ.continentCoverAt(x, z, _cover) && _cover.g > 0.4; } catch (e) { return false; }
      }
      // a straight flight line clear of every collider (bands honoured)
      function airClear(ax, ay, az, bx, by, bz) {
        if (!CBZ.rayColliders) return true;
        return !CBZ.rayColliders(ax, ay, az, bx - ax, by - ay, bz - az, 1, _ray, { any: true });
      }
      // a planned flight line, flown by a bird with wings: the line itself and
      // four more 0.35 m to either side, over and under it
      function lineClear(ax, ay, az, bx, by, bz) {
        if (!airClear(ax, ay, az, bx, by, bz)) return false;
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
        const sx = l > 1e-3 ? -dz / l * 0.35 : 0.35, sz = l > 1e-3 ? dx / l * 0.35 : 0;
        return airClear(ax + sx, ay, az + sz, bx + sx, by, bz + sz) && airClear(ax - sx, ay, az - sz, bx - sx, by, bz - sz) &&
          airClear(ax, ay + 0.3, az, bx, by + 0.3, bz) && airClear(ax, ay - 0.25, az, bx, by - 0.25, bz);
      }
      // nothing over this point of the air (a roof, a deck, a canopy)
      function openAbove(x, y, z) {
        return !CBZ.surfaceTopAt || CBZ.surfaceTopAt(x, z, 1e6, 0.3) < y - 0.5;
      }
      // a walk across the ground clear of anything it can't step over
      function walkClear(ax, az, bx, bz, y) {
        if (wet(bx, bz)) return false;
        if (!CBZ.segmentHitsCollider || !CBZ.colliderRayT2) return true;
        return !CBZ.segmentHitsCollider(ax, az, bx, bz, 0.12, function (c) {
          if ((c.y1 != null && c.y1 < y + 0.12) || (c.y0 != null && c.y0 > y + 0.45)) return false;
          return CBZ.colliderRayT2(c, ax, az, bx - ax, bz - az, 0.12, 1) >= 0;
        });
      }
      // who flushes crows: anyone on foot within rp (closer if they creep, further
      // if they run), a vehicle under way within rv; a parked car is furniture
      let plX = null, plZ = null, plSpeed = 0;
      function threatNear(x, z, rp, rv) {
        let best = null, bd = 1e18;
        const Pl = CBZ.player;
        if (Pl && Pl.pos && !Pl.dead) {
          const car = !!(Pl.inCar || Pl.driving || Pl.vehicle);
          const r = car ? rv : rp * (Pl.crouch || Pl.prone ? 0.7 : 1) * (plSpeed > 4.5 ? 1.3 : 1);
          const dx = Pl.pos.x - x, dz = Pl.pos.z - z, d2 = dx * dx + dz * dz;
          if (d2 < r * r && (!car || plSpeed > 2.5)) { bd = d2; best = Pl.pos; }
        }
        const peds = CBZ.cityPeds;
        if (peds) for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (!p || p.dead || p.inCar || !p.pos) continue;
          const dx = p.pos.x - x, dz = p.pos.z - z;
          if (dx > rp || dx < -rp || dz > rp || dz < -rp) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < rp * rp && d2 < bd) { bd = d2; best = p.pos; }
        }
        const cars = CBZ.cityCars;
        if (cars) for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          if (!c || c.dead || !c.pos) continue;
          const dx = c.pos.x - x, dz = c.pos.z - z;
          if (dx > rv || dx < -rv || dz > rv || dz < -rv) continue;
          if (Math.max(Math.abs(c.v || 0), Math.hypot(c.vx || 0, c.vz || 0)) < 2.5) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < rv * rv && d2 < bd) { bd = d2; best = c.pos; }
        }
        return best;
      }

      // ============================================================
      //  COMING DOWN — a patch, the lookout's post, each bird's spot and its
      //  way in
      // ============================================================
      function flockCentre(fl, out) {
        let x = 0, z = 0, n = 0;
        for (const b of fl.birds) if (!b.falling && !b.parked) { x += b.x; z += b.z; n++; }
        out.x = n ? x / n : fl.homeX; out.z = n ? z / n : fl.homeZ;
        return out;
      }
      const _fc = { x: 0, z: 0 };
      // a loose group's patch: ahead of the flock (or away from what put it
      // up), inside the world people walk, clear, dry and quiet
      function pickPatch(fl) {
        const r = rndOf(fl), c = flockCentre(fl, _fc);
        let live = 0;
        for (const b of fl.birds) if (!b.falling && !b.parked) live++;
        const R = 2.2 + 0.3 * live;                // ~1.5 m between birds
        const away = fl.awayX != null;
        let best = null, bs = -1e9;
        for (let k = 0; k < 18; k++) {
          const a = (away ? Math.atan2(c.z - fl.awayZ, c.x - fl.awayX) : fl.heading) + (r() - 0.5) * (away ? 2.0 : 3.2);
          const d = fl.hopMin + r() * (fl.hopMax - fl.hopMin);
          // inside the world people walk (a point past its edge comes back in)
          const x = Math.max(pMinX + 15, Math.min(pMaxX - 15, c.x + Math.cos(a) * d));
          const z = Math.max(pMinZ + 15, Math.min(pMaxZ - 15, c.z + Math.sin(a) * d));
          if (fl.fromX != null && (x - fl.fromX) * (x - fl.fromX) + (z - fl.fromZ) * (z - fl.fromZ) < 40 * 40) continue;
          if (!openGround(x, z, 2.5)) continue;
          let ok = 0;
          for (let j = 0; j < 6; j++) { const b = j / 6 * TAU + r(); if (openGround(x + Math.cos(b) * R, z + Math.sin(b) * R, 0.5)) ok++; }
          if (ok < 4) continue;
          if (threatNear(x, z, 32, 22)) continue;
          const y = landY(x, z);
          let s = r() * 0.8 - Math.abs(d - (fl.hopMin + fl.hopMax) / 2) / fl.hopMax;
          if (grassAt(x, z)) s += 1.3;
          if (onRoad(x, z)) s += 0.8;
          if (edgeNear(x, z, y, R + 1, R + 12)) s += 0.6;
          if (s > bs) { bs = s; best = { x: x, z: z, y: y, r: R, perch: null, look: null }; }
        }
        return best;
      }
      // the lookout's post: the top of something 1-6 m tall near the group
      // (a post, a fence, a wall, a shelter) with nothing over it
      function findPerch(Pt) {
        if (!CBZ.queryCollidersInto) return null;
        const r = Math.random;
        const n = CBZ.queryCollidersInto(Pt.x, Pt.z, Pt.r + 12, _colQ);
        let best = null, bs = -1e9;
        for (let i = 0; i < n; i++) {
          const c = _colQ[i];
          if (c.y1 == null || c.minX == null) continue;
          const h = c.y1 - Pt.y;
          if (h < 0.9 || h > 6) continue;
          // the point of its top nearest the group, a hand in from the edge
          let px, pz;
          if (c.yaw && c.hw != null) {
            if (c.hw < 0.06 || c.hd < 0.06) continue;
            const co = Math.cos(c.yaw), si = Math.sin(c.yaw), rx = Pt.x - c.cx, rz = Pt.z - c.cz;
            const lx = Math.max(-c.hw + 0.05, Math.min(c.hw - 0.05, rx * co - rz * si));
            const lz = Math.max(-c.hd + 0.05, Math.min(c.hd - 0.05, rx * si + rz * co));
            px = c.cx + lx * co + lz * si; pz = c.cz - lx * si + lz * co;
          } else {
            if (c.maxX - c.minX < 0.12 || c.maxZ - c.minZ < 0.12) continue;
            px = Math.max(c.minX + 0.05, Math.min(c.maxX - 0.05, Pt.x));
            pz = Math.max(c.minZ + 0.05, Math.min(c.maxZ - 0.05, Pt.z));
          }
          const d = Math.hypot(px - Pt.x, pz - Pt.z);
          if (d < Pt.r * 0.6 || d > Pt.r + 12) continue;
          const s = -Math.abs(h - 2.5) * 0.4 - d * 0.08 + r() * 0.3;
          if (s > bs) { bs = s; best = { x: px, y: c.y1, z: pz }; }
        }
        _colQ.length = 0;
        // nothing over the post, and it really is the top there
        if (best && CBZ.surfaceTopAt && Math.abs(CBZ.surfaceTopAt(best.x, best.z, 1e6, 0) - best.y) > 0.06) best = null;
        return best;
      }
      // a bird's own spot in the patch, a crow's length or more from the others
      function placeSpot(fl, b) {
        const Pt = fl.patch, r = rndOf(b);
        if (b.lookout && Pt.perch) { b.spot = { x: Pt.perch.x, y: Pt.perch.y, z: Pt.perch.z }; return; }
        let sx = Pt.x, sz = Pt.z;
        for (let t = 0; t < 10; t++) {
          const a = r() * TAU, d = b.lookout ? Pt.r + 1 : Math.sqrt(r()) * Pt.r;
          const x = Pt.x + Math.cos(a) * d, z = Pt.z + Math.sin(a) * d;
          let ok = true;
          for (const o of fl.birds) {
            const s = o !== b && o.spot;
            if (s && (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z) < 1.1 * 1.1) { ok = false; break; }
          }
          if (ok && openGround(x, z, 0.45)) { sx = x; sz = z; break; }
        }
        b.spot = { x: sx, y: landY(sx, sz), z: sz };
      }
      const _hp = { x: 0, y: 0, z: 0 };
      function herm(L, s, o) {
        const s2 = s * s, s3 = s2 * s;
        const a0 = 2 * s3 - 3 * s2 + 1, b0 = s3 - 2 * s2 + s, a1 = -2 * s3 + 3 * s2, b1 = s3 - s2;
        o.x = a0 * L.x0 + b0 * L.mx0 + a1 * L.x1 + b1 * L.mx1;
        o.y = a0 * L.y0 + b0 * L.my0 + a1 * L.y1 + b1 * L.my1;
        o.z = a0 * L.z0 + b0 * L.mz0 + a1 * L.z1 + b1 * L.mz1;
        return o;
      }
      // its way in: a curve from its flight onto a glide line that ends on the
      // spot; the glide and the curve are tested against every collider and
      // the line is swung round the compass until one is clear
      const APPROACH_SWING = [0, 0.55, -0.55, 1.1, -1.1, 1.7, -1.7, 2.6];
      function assignApproach(fl, b) {
        const S = b.spot, r = rndOf(b);
        const base = fl.apDir != null ? fl.apDir : Math.atan2(S.z - b.z, S.x - b.x);
        for (let k = 0; k < APPROACH_SWING.length; k++) {
          const a = base + APPROACH_SWING[k], ux = Math.cos(a), uz = Math.sin(a);
          const D = 8 + r() * 4, H = 3 + r() * 2;
          const ex = S.x - ux * D, ez = S.z - uz * D, ey = S.y + H;
          // (the glide's last half metre comes down onto the spot: tested thin)
          const gl = Math.max(0, 1 - 0.5 / Math.hypot(D, H));
          if (!openAbove(ex, ey, ez) || !lineClear(ex, ey, ez, S.x - ux * D * (1 - gl), S.y + 0.12 + H * (1 - gl), S.z - uz * D * (1 - gl)) ||
            !airClear(ex, ey, ez, S.x, S.y + 0.12, S.z)) continue;
          const Lg = Math.hypot(D, H), dist = Math.hypot(ex - b.x, ey - b.y, ez - b.z);
          const T = Math.max(1.5, Math.min(12, dist / 8.5));
          const L = { x0: b.x, y0: b.y, z0: b.z, mx0: b.vx * T, my0: b.vy * T, mz0: b.vz * T,
            x1: ex, y1: ey, z1: ez, mx1: ux * D / Lg * 7 * T, my1: -H / Lg * 7 * T, mz1: uz * D / Lg * 7 * T, t: 0, T: T };
          let clear = true, px = L.x0, py = L.y0, pz = L.z0;
          for (let i = 1; i <= 8 && clear; i++) {
            herm(L, i / 8, _hp);
            clear = lineClear(px, py, pz, _hp.x, _hp.y, _hp.z);
            px = _hp.x; py = _hp.y; pz = _hp.z;
          }
          if (!clear) continue;
          if (fl.apDir == null) fl.apDir = a;          // the rest of the flock comes in the same way
          b.ap = { L: L, ex: ex, ey: ey, ez: ez, u: 0, phase: 0 };
          b.mode = "approach";
          return true;
        }
        return false;
      }
      function startLanding(fl, Pt) {
        fl.mode = "landing"; fl.patch = Pt; fl.patch0 = Pt; fl.landT = 0; fl.apDir = null; fl.goX = null; fl.goZ = null;
        fl.hopMin = 35; fl.hopMax = 140; fl.fromX = fl.fromZ = null;
        Pt.perch = findPerch(Pt);
        const r = rndOf(fl), live = [];
        for (const b of fl.birds) { b.spot = null; b.lookout = false; if (!b.falling && !b.parked) live.push(b); }
        if (!live.length) { fl.mode = "air"; fl.patch = null; return; }
        const L = live[(r() * live.length) | 0];
        L.lookout = true; Pt.look = L;
        // a flock comes down in a trickle, the lookout among the first
        for (const b of live) b.delay = b.lookout ? r() * 0.6 : 0.3 + r() * 2.6;
      }
      function takeOff(b, tx, tz, delay, panic) {
        const r = rndOf(b);
        let a = tx != null ? Math.atan2(b.z - tz, b.x - tx) + (r() - 0.5) * 1.1 : -b.yaw + (r() - 0.5) * 1.4;
        // a clear way up: away from the threat if it can, else round to one,
        // else straight up first
        let up = false;
        const kk = panic ? 1.25 : 1;
        for (let k = 0; k < 6; k++) {
          const aa = a + APPROACH_SWING[k] * 1.2, ca = Math.cos(aa), sa = Math.sin(aa);
          let px = b.x, py = b.y + 0.12, pz = b.z, ok = true;
          for (let j = 1; j <= 4 && ok; j++) {
            // the first 1.6 s of the climb-out, as stepTakeoff flies it
            const T = j * 0.4, d = Math.min(T + 3 * kk * T * T, 9 * kk * T), h = 3.4 * kk * T - 0.6 * T * T;
            const qx = b.x + ca * d, qy = b.y + 0.12 + h, qz = b.z + sa * d;
            ok = j === 1 ? airClear(px, py, pz, qx, qy, qz) : lineClear(px, py, pz, qx, qy, qz);
            px = qx; py = qy; pz = qz;
          }
          if (ok) { a = aa; break; }
          if (k === 5) up = true;
        }
        b.mode = "takeoff"; b.T = -(delay || 0); b.panicK = panic ? 1.25 : 1; b.up = up;
        b.tdx = Math.cos(a); b.tdz = Math.sin(a);
        b.spot = null; b.ap = null; b.lookout = false; b.delay = 0;
        b.clk.phase = 0; b.clk.flapping = true; b.clk.flap = 1; b.clk.boutT = 1.5;
      }
      // put up: everyone bursts away from it; they come down again further on
      function flush(fl, tx, tz, panic) {
        const r = rndOf(fl), c = flockCentre(fl, _fc);
        for (const b of fl.birds) {
          if (b.falling || b.parked) continue;
          if (b.mode === "ground" || b.mode === "lookout" || b.mode === "approach") {
            takeOff(b, tx, tz, b.mode === "lookout" ? 0 : (panic ? r() * 0.25 : 0.12 + r() * 0.55), panic);
          } else if (b.mode === "fly") { b.spot = null; b.lookout = false; }
        }
        fl.mode = "air"; fl.patch = null; fl.apDir = null;
        fl.awayX = tx; fl.awayZ = tz;
        const P0 = fl.patch0; fl.fromX = P0 ? P0.x : c.x; fl.fromZ = P0 ? P0.z : c.z;
        fl.hopMin = panic ? 90 : 30; fl.hopMax = panic ? 220 : 100;
        fl.airT = panic ? 18 + r() * 20 : 4 + r() * 5;
        fl.hop = !panic;                                  // a low hop, not back up to the cruise
        const a = Math.atan2(c.z - tz, c.x - tx);
        fl.goX = c.x + Math.cos(a) * 90; fl.goZ = c.z + Math.sin(a) * 90;
      }
      // done with this patch: up and away of their own accord
      function leave(fl) {
        const r = rndOf(fl);
        for (const b of fl.birds) {
          if (b.falling || b.parked) continue;
          if (b.mode === "ground" || b.mode === "lookout" || b.mode === "approach") takeOff(b, null, null, r() * 1.4, false);
          else { b.spot = null; b.lookout = false; }
        }
        fl.mode = "air"; fl.patch = null; fl.apDir = null; fl.goX = null; fl.goZ = null;
        fl.awayX = null; fl.hop = false; fl.hopMin = 35; fl.hopMax = 140;
        if (fl.patch0) { fl.fromX = fl.patch0.x; fl.fromZ = fl.patch0.z; }
        fl.airT = 25 + r() * 55;
      }

      // ---- each flock's mind: when to come down, what to watch, when to go
      function flockBrain(fl, dt) {
        if (fl.mode === "air") {
          fl.airT -= dt;
          if (fl.airT <= 0 && !((fl.panicT || 0) > 0)) {
            const Pt = pickPatch(fl);
            if (Pt) startLanding(fl, Pt);
            else { fl.airT = 6 + rndOf(fl)() * 8; fl.hopMax = Math.min(260, fl.hopMax * 1.4); }
            fl.awayX = fl.awayZ = null;
          }
          return;
        }
        if ((fl.panicT || 0) > 0) { flush(fl, fl.panicX, fl.panicZ, true); return; }
        const Pt = fl.patch;
        fl.checkT -= dt;
        if (fl.checkT <= 0) {
          fl.checkT = 0.25;
          // the lookout posted sees them coming sooner
          const watch = Pt.look && Pt.look.mode === "lookout" && !Pt.look.falling && !Pt.look.parked;
          const t = threatNear(Pt.x, Pt.z, Pt.r + (watch ? 24 : 15), Pt.r + (watch ? 16 : 10));
          if (t) { flush(fl, t.x, t.z, false); return; }
        }
        // birds still in the air: each takes its spot and its way in
        let up = 0;
        for (const b of fl.birds) {
          if (b.falling || b.parked) continue;
          if (b.mode === "approach") { up++; continue; }
          if (b.mode !== "fly") continue;
          up++;
          b.delay -= dt;
          if (b.delay > 0) continue;
          if (!b.spot) placeSpot(fl, b);
          if (!assignApproach(fl, b)) { b.spot = null; b.delay = 1.5 + rndOf(b)() * 2; }
        }
        if (fl.mode === "landing") {
          fl.landT += dt;
          if (!up || fl.landT > 25) { fl.mode = "ground"; fl.groundT = 40 + rndOf(fl)() * 110; }
        } else {
          fl.groundT -= dt;
          if (fl.groundT <= 0) leave(fl);
        }
      }

      // the highest solid top under a point of the sky: roofs and decks, the
      // tops of walls, posts and trees within `pad`
      function skyFloor(x, z, pad) {
        if (!CBZ.surfaceTopAt) return groundY(x, z);
        const y = CBZ.surfaceTopAt(x, z, 1e6, pad);
        return isFinite(y) ? y : groundY(x, z);
      }
      // the frame's step of a body (its middle, a hand over its feet) clear of
      // everything solid
      function stepClear(b, x, y, z) { return airClear(b.x, b.y + 0.12, b.z, x, y + 0.12, z); }
      // a step that would go into something solid slides along it and climbs
      // instead (the hit's face normal is in _ray)
      function slideUp(b, dt) {
        const vn = b.vx * _ray.nx + b.vz * _ray.nz;
        if (vn < 0) { b.vx -= _ray.nx * vn * 1.6; b.vz -= _ray.nz * vn * 1.6; }
        // stands off the face by a wing's length and turns away from it
        const so = 0.35;
        if (_ray.hit && stepClear(b, b.x + _ray.nx * so, b.y, b.z + _ray.nz * so)) { b.x += _ray.nx * so; b.z += _ray.nz * so; }
        if (_ray.nx || _ray.nz) { b.avX = _ray.nx; b.avZ = _ray.nz; b.avK = 1; }
        b.vy = Math.max(b.vy, 3);
        if (stepClear(b, b.x, b.y + b.vy * dt, b.z)) b.y += b.vy * dt;
      }

      // ---- BOIDS (the classic recipe, at a crow's scale and speed) ----------
      const NEIGHBOR_R = 16, NEIGHBOR_R2 = NEIGHBOR_R * NEIGHBOR_R;
      const SEPARATE_R = 3.5, SEPARATE_R2 = SEPARATE_R * SEPARATE_R;
      const W_SEPARATE = 6, W_ALIGN = 0.6, W_COHERE = 0.12, W_HOME = 0.5;
      const MAX_SPEED = 12, MIN_SPEED = 7, PANIC_SPEED = 17;
      let detailed = true;    // shares the tree LOD's near/far read: far away, the crows stop
      let started = false;
      let nextFlock = 0;

      // the steering: one flock per tick, held until its turn comes again
      function steerFlock(fl, dt) {
        const birds = fl.birds, n = birds.length;
        const panicked = (fl.panicT || 0) > 0;
        if (panicked) fl.panicT -= dt;
        fl.driftT -= dt;
        if (fl.driftT <= 0) {
          fl.driftAngle += (rng() - 0.5) * 2.4;
          fl.driftT = 3 + rng() * 5;
        }
        // where the flying birds head: circling over the patch they are coming
        // down on, away from what put them up, else the wandering home
        let targetX = fl.homeX + Math.cos(fl.driftAngle) * fl.wanderR;
        let targetZ = fl.homeZ + Math.sin(fl.driftAngle) * fl.wanderR;
        if (fl.patch) { targetX = fl.patch.x; targetZ = fl.patch.z; }
        else if (fl.goX != null) { targetX = fl.goX; targetZ = fl.goZ; }
        // the ground under the flock sets its height
        let cx = 0, cz = 0, cn = 0, hx = 0, hz = 0;
        for (let i = 0; i < n; i++) { const b = birds[i]; if (!b.falling && !b.parked && b.mode === "fly") { cx += b.x; cz += b.z; hx += b.vx; hz += b.vz; cn++; } }
        if (cn) { const g = groundY(cx / cn, cz / cn); if (isFinite(g)) fl.gy += (g - fl.gy) * Math.min(1, dt * 0.5); }
        if (hx || hz) fl.heading = Math.atan2(hz, hx);
        const homeY = fl.patch ? fl.patch.y + 14 : fl.gy + (fl.hop ? 18 : fl.alt);
        fl.tick = (fl.tick || 0) + 1;
        for (let i = 0; i < n; i++) {
          const bi = birds[i];
          if (bi.falling || bi.parked || bi.mode !== "fly") continue;
          let sepX = 0, sepY = 0, sepZ = 0;
          let aliX = 0, aliY = 0, aliZ = 0, aliN = 0;
          let cohX = 0, cohY = 0, cohZ = 0, cohN = 0;
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const bj = birds[j];
            if (bj.falling || bj.parked || bj.mode !== "fly") continue;
            const dx = bj.x - bi.x, dy = bj.y - bi.y, dz = bj.z - bi.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > NEIGHBOR_R2) continue;
            aliX += bj.vx; aliY += bj.vy; aliZ += bj.vz; aliN++;
            cohX += bj.x; cohY += bj.y; cohZ += bj.z; cohN++;
            if (d2 < SEPARATE_R2 && d2 > 0.0001) {
              const inv = 1 / d2;             // closer birds push harder
              sepX -= dx * inv; sepY -= dy * inv; sepZ -= dz * inv;
            }
          }
          let ax = sepX * W_SEPARATE, ay = sepY * W_SEPARATE, az = sepZ * W_SEPARATE;
          if (aliN > 0) {
            ax += (aliX / aliN - bi.vx) * W_ALIGN; ay += (aliY / aliN - bi.vy) * W_ALIGN; az += (aliZ / aliN - bi.vz) * W_ALIGN;
          }
          if (cohN > 0) {
            ax += (cohX / cohN - bi.x) * W_COHERE; ay += (cohY / cohN - bi.y) * W_COHERE; az += (cohZ / cohN - bi.z) * W_COHERE;
          }
          ax += (targetX - bi.x) * W_HOME * 0.01;
          az += (targetZ - bi.z) * W_HOME * 0.01;
          ay += (homeY - bi.y) * W_HOME * 0.04 - bi.vy * 0.3;
          // over the town, not through it: every fourth tick a bird reads the
          // tops of things under it and half a second and two seconds ahead;
          // it climbs to clear what is coming, and never sinks below what is
          // under it now
          if (((i + fl.tick) & 3) === 0 || bi.floorY == null) {
            bi.floorY = Math.max(skyFloor(bi.x, bi.z, 0), skyFloor(bi.x + bi.vx * 0.5, bi.z + bi.vz * 0.5, 0));
            bi.aheadY = Math.max(bi.floorY, skyFloor(bi.x + bi.vx * 2, bi.z + bi.vz * 2, 1));
            // the tallest thing within the reach of its next few frames
            bi.nearY = Math.max(bi.aheadY, skyFloor(bi.x, bi.z, 7));
            // a wall a second and a half ahead turns it away
            if (bi.y < bi.aheadY + 3 && !airClear(bi.x, bi.y + 0.12, bi.z, bi.x + bi.vx * 1.5, bi.y + bi.vy * 1.5 + 0.12, bi.z + bi.vz * 1.5)) {
              bi.avX = _ray.nx; bi.avZ = _ray.nz; bi.avK = 1;
            } else bi.avK = (bi.avK || 0) * 0.5;
          }
          if (bi.y < bi.aheadY + 7) ay += (bi.aheadY + 7 - bi.y) * 1.4 - Math.min(0, bi.vy) * 1.5;
          // just off the ground (a take-off, a broken-off approach) it climbs out
          if (bi.y < fl.gy + 12) ay += (fl.gy + 12 - bi.y) * 0.8;
          if (bi.avK > 0.05) { ax += bi.avX * 30 * bi.avK; az += bi.avZ * 30 * bi.avK; ay += 6 * bi.avK; }
          // a shot: a hard burst up and away; the boids keep it a flock bursting
          if (panicked) {
            const pdx = bi.x - fl.panicX, pdz = bi.z - fl.panicZ;
            const pd = Math.hypot(pdx, pdz) || 1;
            ax += (pdx / pd) * 14; az += (pdz / pd) * 14; ay += 5;
          }
          bi.ax = ax; bi.ay = ay; bi.az = az; bi.panic = panicked;
        }
      }

      // ---- one bird's life, every frame --------------------------------------
      function turnTo(b, yaw, dt, rate) {
        let d = yaw - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        const m = rate * dt, k = d > m ? m : (d < -m ? -m : d);
        b.yaw += k;
      }
      // a flying move: the velocity from the step, the nose along it, banked
      // into the turn
      function flyTo(b, x, y, z, dt) {
        if (dt > 1e-4) { b.vx = (x - b.x) / dt; b.vy = (y - b.y) / dt; b.vz = (z - b.z) / dt; }
        b.x = x; b.y = y; b.z = z;
        const hs = Math.hypot(b.vx, b.vz);
        let k = 0;
        if (hs > 0.3) {
          let d = Math.atan2(-b.vz, b.vx) - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
          const m = 5 * dt; k = d > m ? m : (d < -m ? -m : d);
          b.yaw += k;
        }
        b.yawRate += ((dt > 0 ? k / dt : 0) - b.yawRate) * Math.min(1, dt * 4);
        b.roll += (Math.max(-0.9, Math.min(0.9, -Math.atan(hs * b.yawRate / 9.81))) - b.roll) * Math.min(1, dt * 4);
        return hs;
      }
      function stepApproach(fl, b, dt) {
        const A = b.ap, P = b.P;
        if (A.phase === 0) {
          // the run-in: the curve from its flight onto the glide line
          A.L.t += dt;
          const s = Math.min(1, A.L.t / A.L.T);
          herm(A.L, s, _hp);
          if (!stepClear(b, _hp.x, _hp.y, _hp.z)) { b.mode = "fly"; b.ap = null; b.spot = null; b.delay = 1.5; slideUp(b, dt); return; }
          const hs = flyTo(b, _hp.x, _hp.y, _hp.z, dt);
          b.pitch += (Math.atan2(b.vy, Math.max(1, hs)) * 0.7 - b.pitch) * Math.min(1, dt * 4);
          BK.clock("crow", b.clk, dt, { climb: b.vy / Math.max(1, hs), slow: hs < 7, rnd: rndOf(b) });
          BK.params("crow", "flap", b.clk.phase, P); P.flap = b.clk.flap;
          if (s >= 1) { A.phase = 1; A.u = 0; }
          return;
        }
        // the glide down the checked line, slowing into the flare
        const S = b.spot, gx = S.x - A.ex, gy = S.y - A.ey, gz = S.z - A.ez, Lg = Math.hypot(gx, gy, gz) || 1;
        const u1 = Math.min(1, A.u + (7 - 5.8 * A.u) * dt / Lg);
        if (!stepClear(b, A.ex + gx * u1, A.ey + gy * u1, A.ez + gz * u1)) { b.mode = "fly"; b.ap = null; b.spot = null; b.delay = 1.5; slideUp(b, dt); return; }
        A.u = u1;
        const hs = flyTo(b, A.ex + gx * A.u, A.ey + gy * A.u, A.ez + gz * A.u, dt);
        if ((1 - A.u) * Lg < 2.2) {
          // the flare: wings up and forward, tail fanned and down, legs out, braking beats
          b.clk.phase += dt * 4.6;
          BK.params("crow", "land", b.clk.phase, P);
          b.pitch += (0.55 - b.pitch) * Math.min(1, dt * 6);
        } else {
          BK.params("crow", "glide", 0, P);
          b.pitch += (Math.atan2(b.vy, Math.max(1, hs)) * 0.6 + 0.1 - b.pitch) * Math.min(1, dt * 4);
        }
        if (A.u >= 1) {
          b.mode = b.lookout ? "lookout" : "ground";
          b.x = S.x; b.y = S.y; b.z = S.z; b.vx = b.vy = b.vz = 0;
          b.pitch = 0; b.roll = 0; b.yawRate = 0; b.ap = null;
          b.settle = 0.35;                                  // the wings fold over a third of a second
          b.tx = b.x; b.tz = b.z; b.wait = 0.4 + rndOf(b)() * 1.5; b.gsx = b.x; b.gsz = b.z;
        }
      }
      const _gpo = { graze: false, flee: false, alert: false, atk: 0, rnd: null };
      function stepGround(fl, b, dt) {
        const P = b.P, Pt = fl.patch, r = rndOf(b);
        b.roll = 0; b.pitch = 0;
        let d = 0;
        if (b.mode === "lookout") {
          // on watch: facing out from the group
          if (Pt) turnTo(b, Math.atan2(-(b.z - Pt.z), b.x - Pt.x), dt, 3);
        } else {
          const dx = b.tx - b.x, dz = b.tz - b.z, dd = Math.hypot(dx, dz);
          if (b.walking && dd < 0.08) { b.walking = false; b.wait = 1 + r() * 4; }
          if (b.wait > 0 || dd < 0.08) {
            // foraging where it stands: pecks and looks
            b.wait -= dt;
            if (b.wait <= 0 && Pt) {
              b.wait = 0.8 + r() * 2.5;                     // (kept if nowhere to go)
              for (let k = 0; k < 4; k++) {
                const a = r() * TAU, dist = 0.4 + r() * 1.6;
                let tx = b.x + Math.cos(a) * dist, tz = b.z + Math.sin(a) * dist;
                const ox = tx - Pt.x, oz = tz - Pt.z, od = Math.hypot(ox, oz);
                if (od > Pt.r) { tx = Pt.x + ox / od * Pt.r * 0.9; tz = Pt.z + oz / od * Pt.r * 0.9; }
                if (walkClear(b.x, b.z, tx, tz, b.y)) { b.tx = tx; b.tz = tz; b.wait = 0; b.walking = true; break; }
              }
            }
          } else {
            turnTo(b, Math.atan2(-dz, dx), dt, 5);
            const fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw);
            const v = 0.55 * Math.max(0, (fx * dx + fz * dz) / dd);
            d = Math.min(dd, v * dt);
            b.x += fx * d; b.z += fz * d;
            // the ground under it, sampled as it goes
            if (Math.abs(b.x - b.gsx) + Math.abs(b.z - b.gsz) > 0.3) { b.y = landY(b.x, b.z); b.gsx = b.x; b.gsz = b.z; }
          }
        }
        BK.params("crow", "perch", 0, P);
        _gpo.graze = b.mode === "ground"; _gpo.alert = b.mode === "lookout"; _gpo.rnd = r;
        BK.groundPose("crow", b.gst, d / b.sc, dt, _gpo, P);
        if (b.settle > 0) { b.settle -= dt; P.fold = Math.min(P.fold, 1 - Math.max(0, b.settle) / 0.35); }
      }
      function stepTakeoff(fl, b, dt) {
        const P = b.P;
        b.T += dt;
        if (b.T < 0) {
          // the instant before: head up
          BK.params("crow", "perch", 0, P); P.pitch = -0.2;
          return;
        }
        const k = b.panicK || 1;
        const sp = b.up && b.T < 0.7 ? 0.4 : Math.min(9 * k, 1 + 6 * b.T * k), vy = Math.max(1.2, 3.4 * k - 1.2 * b.T);
        const nx = b.x + b.tdx * sp * dt, ny = b.y + vy * dt, nz = b.z + b.tdz * sp * dt;
        if (stepClear(b, nx, ny, nz)) flyTo(b, nx, ny, nz, dt);
        else { b.vx = b.tdx * sp; b.vz = b.tdz * sp; b.vy = vy; slideUp(b, dt); const h = Math.hypot(b.vx, b.vz); if (h > 0.2) { b.tdx = b.vx / h; b.tdz = b.vz / h; } }
        b.clk.phase += dt * 5 * k;
        BK.params("crow", "flap", b.clk.phase, P); P.flap = 1;
        P.legs = Math.max(0, 1 - b.T / 0.5);                 // the legs trail, then tuck
        b.pitch += (0.35 - b.pitch) * Math.min(1, dt * 5);
        if (b.T > 1.6) { b.mode = "fly"; b.clk.boutT = 0.6; }
      }
      // the flight, every frame
      function flyFlock(fl, dt, cam) {
        const birds = fl.birds;
        for (let i = 0; i < birds.length; i++) {
          const bi = birds[i];
          if (bi.parked) {
            // lying where it fell; after a while another crow is back in the flock
            bi.respawnT = (bi.respawnT || 40) - dt;
            if (bi.respawnT <= 0 && bi.rec) {
              bi.parked = false; bi.falling = false;
              bi.rec.dead = false; bi.rec.hp = bi.rec.maxHp; bi.rec.state = "fly";
              bi.x = fl.homeX + (Math.random() - 0.5) * 10;
              bi.z = fl.homeZ + (Math.random() - 0.5) * 10;
              bi.y = fl.gy + fl.alt + (Math.random() - 0.5) * 4;
              const h2 = Math.random() * Math.PI * 2;
              bi.vx = Math.cos(h2) * 9; bi.vz = Math.sin(h2) * 9; bi.vy = 0; bi.ax = bi.ay = bi.az = 0;
              bi.roll = 0; bi.pitch = 0;
              bi.mode = "fly"; bi.spot = null; bi.ap = null; bi.delay = 0; bi.lookout = false;
            }
          } else if (bi.falling) {
            // shot: it falls against the air (terminal ~11 m/s), tumbling, the
            // wings half open; its momentum bleeds off
            bi.vy += (-9.81 - 0.08 * bi.vy * Math.abs(bi.vy)) * dt;
            bi.vx *= Math.max(0, 1 - dt * 0.6); bi.vz *= Math.max(0, 1 - dt * 0.6);
            bi.x += bi.vx * dt; bi.y += bi.vy * dt; bi.z += bi.vz * dt;
            bi.roll += (bi.spin || 7) * dt; bi.pitch += (bi.spin || 7) * 0.6 * dt;
            const gy = landY(bi.x, bi.z);
            if (bi.y <= gy + 0.03) {
              bi.y = gy; bi.falling = false; bi.parked = true;
              bi.roll = bi.spin > 0 ? 1.45 : -1.45; bi.pitch = 0;
              bi.respawnT = 40 + Math.random() * 40;
            }
          } else if (bi.mode === "approach") stepApproach(fl, bi, dt);
          else if (bi.mode === "ground" || bi.mode === "lookout") stepGround(fl, bi, dt);
          else if (bi.mode === "takeoff") stepTakeoff(fl, bi, dt);
          else {
            bi.vx += bi.ax * dt; bi.vy += bi.ay * dt; bi.vz += bi.az * dt;
            const maxSp = bi.panic ? PANIC_SPEED : MAX_SPEED;
            const sp = Math.hypot(bi.vx, bi.vy, bi.vz) || 0.0001;
            const k = (sp > maxSp ? maxSp : (sp < MIN_SPEED ? MIN_SPEED : sp)) / sp;
            bi.vx *= k; bi.vy *= k; bi.vz *= k;
            const nx = bi.x + bi.vx * dt, ny = bi.y + bi.vy * dt, nz = bi.z + bi.vz * dt;
            // low among things, each step is checked: a wall is slid along, never crossed
            if ((bi.nearY == null || bi.y < bi.nearY + 2 || bi.y < fl.gy + 12) && !stepClear(bi, nx, ny, nz)) slideUp(bi, dt);
            else { bi.x = nx; bi.y = ny; bi.z = nz; }
            if (bi.floorY != null && bi.y < bi.floorY + 1.5) { bi.y = bi.floorY + 1.5; if (bi.vy < 0) bi.vy = 0; }
            // nose along the flight; bank into the turn, pitch into the climb
            const hs = Math.hypot(bi.vx, bi.vz) || 0.0001;
            let d = Math.atan2(-bi.vz, bi.vx) - bi.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
            bi.yaw += d; bi.yawRate += ((dt > 0 ? d / dt : 0) - bi.yawRate) * Math.min(1, dt * 4);
            // (a right turn lowers yaw; a right bank is a positive roll)
            bi.roll += (Math.max(-1, Math.min(1, -Math.atan(hs * bi.yawRate / 9.81))) - bi.roll) * Math.min(1, dt * 5);
            bi.pitch += (Math.atan2(bi.vy, hs) * 0.8 - bi.pitch) * Math.min(1, dt * 5);
            BK.clock("crow", bi.clk, dt, { climb: bi.vy / hs, slow: hs < 8, panic: bi.panic, rnd: rndOf(bi) });
            BK.params("crow", "flap", bi.clk.phase, bi.P); bi.P.flap = bi.clk.flap;
          }
          const onGround = !bi.falling && (bi.parked || bi.mode === "ground" || bi.mode === "lookout");
          if (bi.rec) {                                   // keep the hit target on the bird's body
            bi.rec.pos.x = bi.x; bi.rec.pos.y = bi.y; bi.rec.pos.z = bi.z;
            const rp = bi.rec.group.position;
            rp.x = bi.x; rp.y = bi.y + (onGround ? 0.12 : 0) - 1.0; rp.z = bi.z;
            if (!bi.rec.dead) bi.rec.state = onGround ? "graze" : (bi.mode === "takeoff" ? "flee" : "fly");
          }
          // the pose: flying, coming down, on the ground (written above), or dead
          const P = bi.P;
          if (bi.falling || bi.parked) {
            BK.params("crow", "glide", 0, P);
            P.fold = bi.parked ? 0.55 : 0.3; P.legs = 1; P.pitch = 0.4; P.head = bi.parked ? 0.9 : 0.4;
          }
          _ce.set(bi.roll, bi.yaw, bi.pitch, "YZX"); _cq.setFromEuler(_ce);
          _cs.setScalar(bi.sc);
          _cm.compose(_cp.set(bi.x, bi.parked ? bi.y + 0.045 - 0.15 * Math.cos(bi.roll) * bi.sc : bi.y, bi.z), _cq, _cs);
          const far = !cam || (cam.x - bi.x) * (cam.x - bi.x) + (cam.y - bi.y) * (cam.y - bi.y) + (cam.z - bi.z) * (cam.z - bi.z) > 35 * 35;
          kit.add(_cm, P, far);
        }
      }
      const _cq = new THREE.Quaternion(), _ce = new THREE.Euler(0, 0, 0, "YZX"), _cm = new THREE.Matrix4(), _cs = new THREE.Vector3(), _cp = new THREE.Vector3();

      CBZ.onUpdate(99.25, function (dt) {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        if (!dt || dt > 0.5) dt = 0.05;        // clamp pauses / first frame
        if (!birdAlarmOk) installBirdAlarm();  // retry until the combat hook exists
        // the trees' LOD read: far from the wilderness the crows stop (and
        // cannot be shot)
        const P = CBZ.player;
        if (P && P.pos) {
          const d = Math.hypot(P.pos.x - fieldCX, P.pos.z - fieldCZ);
          const LOD_FAR = fieldR + RING * 0.65, LOD_NEAR = fieldR + RING * 0.45;
          if (detailed && d > LOD_FAR) { detailed = false; setBirdRecsVisible(false); kit.begin(); kit.end(); }
          else if (!detailed && d < LOD_NEAR) { detailed = true; setBirdRecsVisible(true); }
          // the player's pace (a runner puts crows up sooner); a jump of more
          // than 5 m in a frame is a teleport, not a run
          if (plX != null) {
            const m = Math.hypot(P.pos.x - plX, P.pos.z - plZ);
            if (m < 5) plSpeed += (m / dt - plSpeed) * Math.min(1, dt * 4);
          }
          plX = P.pos.x; plZ = P.pos.z;
        }
        if (!detailed) return;
        if (!started) { started = true; for (let f = 0; f < flocks.length; f++) steerFlock(flocks[f], dt); }
        steerFlock(flocks[nextFlock], dt * flocks.length);
        nextFlock = (nextFlock + 1) % flocks.length;
        for (let f = 0; f < flocks.length; f++) flockBrain(flocks[f], dt);
        const cam = CBZ.camera && CBZ.camera.position;
        kit.begin();
        for (let f = 0; f < flocks.length; f++) flyFlock(flocks[f], dt, cam);
        kit.end();
      });
      // for tools and tests: the flocks and their minds
      CBZ.wildCrows = { flocks: flocks, pickPatch: pickPatch, startLanding: startLanding, flush: flush, leave: leave };
    })();

    return {
      conifers: conifers.length, broadleaves: broadleaves.length,
      birches: birches.length, snags: snags.length,
      rocks: rockList.length, grass: grasses.length,
      usedTerrain: haveTerrain,
    };
  };

  // ---- AUTO-WIRE: register as a landmass so world.js's cityWorldGeo runs us
  //      automatically, AFTER terrain + islands/biomes exist (high order). The
  //      builder no-ops on a second call (and if terrain is missing it plants
  //      the flat decorative belt instead). -----------------------------------
  if (CBZ.addLandmass) {
    CBZ.addLandmass(function (city) { CBZ.buildWildNature(city); }, 99);
  }
})();
