/* ============================================================
   world/disaster_arena.js — the SURVIVAL island: builder.

   A disaster island built FAR from the prison (z≈600) so both worlds
   can coexist with zero refactor: an escape match never sees it, a
   survival match teleports here. Everything lives in one group
   (arena.root) so escape mode just hides it.

   THE ISLAND IS A PLACE (2026-10-14). It was a 120 m disc with the volcano
   dead centre, a 5 x 5 street lattice painted over it and ~30 buildings
   dropped at random angles, every front door on -z. It is now 240 m (twice
   across, four times the land), laid out by world/island_plan.js as a small
   volcanic harbour town: a coastal plain climbing from the beach, the
   volcano to the north-west with its breach facing the town, a dry ghaut
   from the breach to the beach crossed by bridges, reclaimed quays with a
   breakwater, a lighthouse, marina jetties and moored boats, a downtown
   grid behind the waterfront with a handful of towers and a helipad hotel,
   residential streets west and north, villas on the estates, the Works on
   the east, a ring road, farm fields, beaches. This file BUILDS what the
   plan says; the plan is data (and tools/island-check.mjs audits it in
   node: no lot overlaps, no footprint past its lot line, every car on a
   road, in a bay or on a drive).

   The buildings are ENTERABLE — a front door on the street, windows, a
   switchback stair to every floor and the roof (or a lift in a tower),
   walkable slabs — registered as CBZ.platforms and height-gated
   CBZ.colliders, so you go inside and up. None of them are safe: the quake
   topples each as one piece; there is no safe building, only the right
   KIND of shelter for each hazard, high ground, and luck.

   COST, for a phone: a building's opaque shell draws as ONE mesh (bakeShell),
   every tree as an instance (world/instance_proxy.js), the streets in 7
   draws, the dressing in 8, the harbour in 4. The parked cars are real
   vehicles (world/island_vehicles.js) drawn past 35 m by the vehicle
   system's own pools (city/carinstances.js, far tier city/carlod.js).

   CBZ.buildDisasterArena() builds once and returns the arena descriptor;
   CBZ.island is the same island as data for the disasters (see publish()).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  /* TWO NAMES FOR TWO THINGS. `home` is the disaster island (what
     CBZ.buildDisasterArena builds, once). `arena` is the island the shared
     queries below answer for RIGHT NOW: home in Disaster Survival and Shark
     Sim, whichever island you are on in the archipelago (world/archipelago.js
     hands it over through CBZ.islandActivate). One island package, any number
     of copies; one set of sea/ground answers, for the island in force. */
  let home = null;
  let arena = null;
  // the archipelago's ground between and across its islands (null: the
  // active island's own field answers everywhere, as it always did)
  let groundOverride = null;
  function groundQ(x, z) { return groundOverride ? groundOverride(x, z) : arena.groundHeightAt(x, z); }
  // Live roughness of the arena sea, mirrored from whatever a disaster is
  // driving into the shader so the CPU height query matches the displacement.
  const arenaWave = { amp: 0.86, chop: 0.72, foam: 0.34, opacity: 1 };
  let arena_meanY = function () { return -0.8; };
  // SURV_BEACH_V2's live wet-line rig ({attr, base, h, th, wet, n}) + the
  // static shore numbers the before/after tool reads (CBZ.survShoreAudit).
  let shoreRig = null, shoreFacts = null;
  // The kelp field's sway rig ({attr, base, lean, ph, n}) — see the seabed
  // dressing in buildDisasterArena. Only ever touched while the eye is under
  // water, which is the only place kelp is visible from.
  let kelpRig = null;

  // SURV_SEABED — the island's coastal shelf (see groundHeightAt below). ON →
  // the ground falls away past the beach, so the open ocean is real water and
  // city/swim.js's swimmer runs on this island. OFF (or ?cfg_SURV_SEABED=0) →
  // the flat y=0 floor out to infinity, and you walk on the sea.
  if (CBZ.CONFIG.SURV_SEABED == null) CBZ.CONFIG.SURV_SEABED = true;

  // SURV_FACADES — dress the island's town with the facade kit's registered
  // grammars, one per building, so every style can be walked around in the
  // mode that loads in seconds. ON by default: this island is the kit's
  // showroom. ?cfg_SURV_FACADES=0 gives the plain island back.
  if (CBZ.CONFIG.SURV_FACADES == null) CBZ.CONFIG.SURV_FACADES = true;

  /* ---- THE SURVIVAL WATER QUERIES ---------------------------------------
     One surface, three questions, all answered off world/water_spec.js's
     canonical swell table — the same one the shader displaces by. These are
     what let city/swim.js (the real swimmer: sink-unless-you-swim, the 28 s
     breath meter, the drown through the kill bus) work on this island without
     knowing an island exists. Never build a second water height model.       */
  CBZ.survSeaMeanY = function () { return arena_meanY(); };
  CBZ.survSeaWave = function () { return arenaWave; };
  // metres the water at (x,z) still sits below the flood because a tsunami
  // front has not reached it (water_spec.js uDwAhead / waterFrontDropAt)
  function frontDrop(x, z) { return CBZ.waterFrontDropAt ? CBZ.waterFrontDropAt(x, z) : 0; }
  CBZ.survSeaHeightAt = function (x, z) {
    const mean = arena_meanY() - frontDrop(x, z);
    return CBZ.waterDisasterSurfaceY
      ? CBZ.waterDisasterSurfaceY(x, z, mean, arenaWave.amp, arenaWave.chop)
      : mean;
  };
  /* Metres of water standing over the ground at (x,z) — the survival twin of
     CBZ.cityFloodDepthAt. Negative/zero means dry land.

     THE OLD SCOPE NOTE SAID this answered FLOOD water and not open ocean,
     because the arena's walkable floor was a flat 0 everywhere outside the
     four hills — including out to sea — "which is why you have always been
     able to walk off this island onto nothing". That was not a scope, it was
     the bug, and it was measured (survival, seed 90210, 300 m offshore):

         playerPos [300, 0, 600]  grounded true   seaY -0.762
         feetAboveSea 0.762       _swim false     submergence 0  breath 1.0
         ground = 0 at 400 m, 1000 m, 5000 m out.

     The player stood 0.76 m ABOVE the sea, grounded, for as far as the map
     goes, and city/swim.js was never entered — because the swimmer is gated on
     survWaterAt, and survWaterAt is this function. The whole shared-swim wiring
     (SURV_SHARED_SWIM) was live and unreachable: no stroke pose, no buoyancy,
     no breath drain, on an island whose headline event is a tsunami.

     SURV_SEABED (below) gives the arena the missing bathymetry, so this
     function now answers for the open ocean as well and the sentence above
     stops being true. */
  CBZ.survFloodDepthAt = function (x, z) {
    if (!arena) return 0;
    return CBZ.survSeaHeightAt(x, z) - groundQ(x, z);
  };
  /* THE SAME WATER COLUMN, MEASURED AGAINST MEAN SEA LEVEL INSTEAD OF THE LIVE
     CREST — and the swimmer's entry test must use THIS one.

     WHY THERE ARE TWO. The city's bed depth (city/swim.js's cityBedDepthAt) is
     built from waterfield's SHORE DISTANCE, which is a static field: a wave
     rolling past does not change how deep the water is. Here the depth was
     being read off the live wavy surface, so during a tsunami — waveAmp 1.38 /
     chopAmp 1.72 in the flood phase, 1.55 / 2.15 in the sweep — the "depth" at
     a fixed point swung by metres at wave frequency. swim.js enters the swim at
     1.35 m and leaves it at 1.05 m, so everywhere near that band the swimmer
     entered and exited several times a second, and every one of those
     transitions fires a splash, an sfx, a camera shake and a velocity reset.
     The whole town crosses that band twice per event: once as the surge arrives
     and once as it drains from 8.3-14.3 m back to zero.

     So: the SURFACE question stays wavy (that is the crest you can see and ride)
     and the BED question goes flat. One water, two honest readings of it. */
  CBZ.survFloodDepthMeanAt = function (x, z) {
    if (!arena) return 0;
    return arena_meanY() - frontDrop(x, z) - groundQ(x, z);
  };
  // "is this point in the water" — the survival twin of CBZ.cityWaterAt. Reads
  // the MEAN column for the same reason: a swell crest lapping over a kerb does
  // not make the street a swimmable body of water, and letting it flicker here
  // flickers every consumer downstream (the swimmer, the camera, the FX).
  CBZ.survWaterAt = function (x, z) { return CBZ.survFloodDepthMeanAt(x, z) > 0.3; };
  // World Y of the seabed — what a renderer and a camera boom actually want.
  // The survival twin of CBZ.citySeaBedYAt.
  CBZ.survSeaBedYAt = function (x, z) {
    return arena ? groundQ(x, z) : 0;
  };
  // The shore's static facts (band width, dry sand, wade band, live wet line)
  // — what tools/visual-presets/beach-shores.mjs prints as its measurements.
  CBZ.survShoreAudit = function () { return shoreFacts; };

  /* ---- THE WATERLINE MOVES (SURV_BEACH_V2) --------------------------------
     Same law the city beach's swash apron enforces: the dark wet line and the
     sea's edge must be ONE thing. Every vertex of the shore ring below the
     LIVE mean sea (plus a small alongshore swash so the line breathes instead
     of ruling a circle) wets INSTANTLY; dry-out is slow (0.10/s ≈ 10 s), so a
     tsunami drawdown strands a great ring of wet sand and a flood's retreat
     leaves its own high-water mark. ~2k vertices, one colour write per frame,
     survival mode only. 47.95: right after the ocean mesh itself has taken
     this frame's surge at 47.9 — sand and sea read the same number. */
  const WET_DRY_RATE = 0.10;
  let _wetT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(47.95, function (dt) {
    const S = shoreRig;
    if (!S || !arena || !CBZ.game || !CBZ.islandModeOn(CBZ.game.mode)) return;
    _wetT += dt || 0;
    const t = CBZ.waterClock ? CBZ.waterClock() : _wetT;
    const sea = arena_meanY();
    const dry = Math.min(1, Math.max(0, dt) * WET_DRY_RATE);
    const cols = S.attr.array, base = S.base;
    let dirty = false;
    for (let i = 0; i < S.n; i++) {
      // ±0.3 m of breathing swash, phased along the shore (θ·43 ≈ 21 m waves)
      const swash = 0.19 * Math.sin(t * 0.9 + S.th[i] * 43.0) + 0.11 * Math.sin(t * 0.53 - S.th[i] * 23.0);
      const lip = S.h[i] - (sea - (S.x ? frontDrop(S.x[i], S.z[i]) : 0) + swash);   // m above the breathing waterline
      const target = lip <= 0 ? 1 : (lip >= 0.5 ? 0 : 1 - (lip / 0.5) * (lip / 0.5) * (3 - 2 * (lip / 0.5)));
      let w = S.wet[i];
      if (target > w) w = target;                  // soaks instantly
      else w += (target - w) * dry;                // dries slowly behind the sea
      if (Math.abs(w - S.wet[i]) < 0.004) continue;
      S.wet[i] = w;
      const q = i * 3, dk = 1 - 0.45 * w;          // wet sand: darker, same hue
      cols[q] = base[q] * dk; cols[q + 1] = base[q + 1] * dk; cols[q + 2] = base[q + 2] * dk;
      dirty = true;
    }
    if (dirty) S.attr.needsUpdate = true;
  });

  /* ---- THE KELP MOVES, BUT ONLY WHEN ANYONE CAN SEE IT --------------------
     A static weed field reads as plastic, and a per-frame vertex rewrite of a
     few hundred verts is not the sort of thing this game has spare. Both are
     avoided by the one gate that is actually true: kelp lives 3-13 m down and
     is only ever LOOKED at from under the water, so the sway runs when — and
     only when — world/water_underwater.js says the eye is submerged. On every
     other frame in every other mode this costs one boolean.
     ~650 vertices, no allocation, throttled to 15 Hz. */
  let _kelpT = 0, _kelpNext = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(47.96, function (dt) {
    const K = kelpRig;
    if (!K || !arena || !CBZ.game || !CBZ.islandModeOn(CBZ.game.mode)) return;
    if (!CBZ.cityCameraSubmerged || !CBZ.cityCameraSubmerged()) return;
    _kelpT += dt || 0;
    if (_kelpT < _kelpNext) return;
    _kelpNext = _kelpT + 0.066;
    const a = K.attr.array, b = K.base, ln = K.lean, ph = K.ph, t = _kelpT;
    for (let i = 0; i < K.n; i++) {
      const w = ln[i];
      if (w < 0.02) continue;                 // the holdfast never moves
      const p = ph[i];
      const sx = Math.sin(t * 0.72 + p) * 0.5 + Math.sin(t * 1.63 + p * 2.1) * 0.18;
      const sz = Math.cos(t * 0.61 + p * 1.4) * 0.46;
      const q = i * 3;
      a[q] = b[q] + sx * w;
      a[q + 2] = b[q + 2] + sz * w;
    }
    K.attr.needsUpdate = true;
  });

  // deterministic-ish RNG so the map is the same each match (learnable)
  let _s = 1337;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  /* THE SLICE CLOCK. A streamed island is built a slice at a time
     (CBZ.islandBuild's job.step: every gen.next() is one slice), and a slice
     used to end only where the code had a `yield`, so a slice was as long as
     whatever ran between two of them: one wall's window cut, one farm's
     fence, a row of the land grid (16-76 ms in a node dry run, which is a
     phone's speed). Now the heavy loops ask the clock instead: sliceLate()
     is true once the running slice has had SLICE_Q ms, and they yield there.
     A slice is then ~1 ms whatever the work is. CBZ.sliceBegin() starts a
     slice (job.step does; so does every other stepped piece of streaming
     work: the venue fit-outs, the archipelago's chores). Yields never change
     what is built, only when: the disaster island, built in one go, is the
     same island to the byte. */
  const SLICE_Q = 1.0;
  let sliceT0 = -1e9, syncN = 0;
  CBZ.sliceBegin = function () { sliceT0 = performance.now(); };
  CBZ.sliceLate = function () { return syncN === 0 && performance.now() - sliceT0 > SLICE_Q; };
  /* CBZ.sliceSync(fn): fn runs stepped work to the end in one go (a boot's
     spawn island, a fit-out registered while islands stand): the clock never
     calls for a yield inside it, so nothing pays a step's bookkeeping (the
     venue census) per yield for a run that never hands the frame back. */
  CBZ.sliceSync = function (fn) { syncN++; try { return fn(); } finally { syncN--; } };
  /* CBZ.sliceLater(gen, o): A ROOM THAT IS MADE WHILE YOU WALK UP TO IT. A phone fits out a
     flat, an office floor, a hotel's rooms when you come near, and each did it whole in
     the one step in which you did. `gen` (a generator that yields on the slice clock) is
     run three milliseconds a step instead, one after the other. o.alive() false: it is
     left where it is (the house came down). o.took({cols, plats, beds, seats}): what the
     world's lists got from it in one step (others file theirs in between). o.over(): it
     is through. -> { over, now() }: now() has the rest at once, for who stands at the door. */
  const laters = [];
  CBZ.sliceLater = function (gen, o) {
    const L = { over: false, now: function () { while (!L.over) laterStep(L); } };
    L.it = gen; L.o = o || {}; laters.push(L);
    return L;
  };
  const LISTS = [["cols", "colliders"], ["plats", "platforms"], ["beds", "propBeds"], ["seats", "propSeats"]];
  function laterStep(L) {
    const o = L.o; let over = true;
    if (!o.alive || o.alive()) {
      const was = LISTS.map(function (l) { return CBZ[l[1]] ? CBZ[l[1]].length : 0; });
      CBZ.sliceBegin();
      try { over = !!L.it.next().done; } catch (e) { console.error("[slice later]", e); }
      let got = null;
      for (let i = 0; i < 4; i++) { const A = CBZ[LISTS[i][1]]; if (A && A.length > was[i]) (got || (got = {}))[LISTS[i][0]] = A.slice(was[i]); }
      if (got && o.took) o.took(got);
      if (over && o.over) { try { o.over(); } catch (e) { console.error("[slice later]", e); } }
    }
    if (over) { L.over = true; const i = laters.indexOf(L); if (i >= 0) laters.splice(i, 1); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(47.955, function () {
    if (!laters.length) return;
    const t0 = performance.now();
    do laterStep(laters[0]); while (laters.length && performance.now() - t0 < 3);
  });
  const late = CBZ.sliceLate;
  function noop() {}
  const MAP_MEAN = new WeakMap();      // a surface map -> its mean linear colour (islandSteps mapMean)

  /* MERGED BOXES, WRITTEN STRAIGHT INTO THEIR ARRAYS. What
     BufferGeometryUtils.mergeBufferGeometries(boxes.map(b => BoxGeometry(w, h, d)
     less its uv, translated to (x, y, z))) returns, without the boxes: a
     facade's trim is thousands of boxes a building, and making a BoxGeometry
     each (six buildPlane calls into JS arrays, three typed copies, a
     translate through Vector3 and a normal-matrix inverse) and then copying
     them all again into the merge was most of a building's build. Same
     arithmetic as three r128 (buildPlane's expressions, float32 storage,
     Vector3.applyMatrix4's translation on the stored values, the normals of a
     real translated BoxGeometry, the index type rule), so the geometry is the
     same to the bit; city/buildings.js mergedBoxGeometry is the city's lazy,
     uv-carrying twin of the same thing. A generator: it yields on the slice
     clock. flat: [x, y, z, w, h, d, ...], n boxes. */
  const _bxNrm = new Map();
  let _bxIdx = null, _bxUv = null;
  function boxNormals(bw, bh, bd) {
    const key = (bw > 0 ? 1 : 0) | (bh > 0 ? 2 : 0) | (bd > 0 ? 4 : 0) | (-bw > 0 ? 8 : 0) | (-bh > 0 ? 16 : 0) | (-bd > 0 ? 32 : 0);
    let n = _bxNrm.get(key);
    if (!n) {
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(1.5, -2.25, 3.125);
      const srcN = g.attributes.normal.array;
      n = new Int8Array(srcN.length);
      for (let i = 0; i < srcN.length; i++) n[i] = Math.round((srcN[i] < -1 ? -1 : srcN[i] > 1 ? 1 : srcN[i]) * 127);
      if (!_bxIdx) { _bxIdx = Array.from(g.index.array); _bxUv = new Float32Array(g.attributes.uv.array); }
      _bxNrm.set(key, n);
      g.dispose();
    }
    return n;
  }
  const _bxp = new Float64Array(3);
  function boxPlane(P, o, u, v, w, udir, vdir, width, height, depth) {
    const segmentWidth = width / 1, segmentHeight = height / 1;
    const widthHalf = width / 2, heightHalf = height / 2, depthHalf = depth / 2;
    for (let iy = 0; iy < 2; iy++) {
      const y = iy * segmentHeight - heightHalf;
      for (let ix = 0; ix < 2; ix++) {
        const x = ix * segmentWidth - widthHalf;
        _bxp[u] = x * udir; _bxp[v] = y * vdir; _bxp[w] = depthHalf;
        P[o] = _bxp[0]; P[o + 1] = _bxp[1]; P[o + 2] = _bxp[2];
        o += 3;
      }
    }
    return o;
  }
  function* boxMergeSteps(flat, n, withUv) {
    const nv = n * 24;
    const P = new Float32Array(n * 72), N = new Int8Array(n * 72), U = withUv ? new Float32Array(n * 48) : null;
    const I = nv - 1 > 65535 ? new Uint32Array(n * 36) : new Uint16Array(n * 36);
    boxNormals(flat[3], flat[4], flat[5]);
    const ti = _bxIdx;
    for (let b = 0; b < n; b++) {
      if ((b & 63) === 63 && late()) yield 0;
      const k = b * 6, lx = flat[k], ly = flat[k + 1], lz = flat[k + 2];
      const bw = flat[k + 3], bh = flat[k + 4], bd = flat[k + 5];
      const o0 = b * 72;
      let o = o0;
      o = boxPlane(P, o, 2, 1, 0, -1, -1, bd, bh, bw);     // px
      o = boxPlane(P, o, 2, 1, 0, 1, -1, bd, bh, -bw);     // nx
      o = boxPlane(P, o, 0, 2, 1, 1, 1, bw, bd, bh);       // py
      o = boxPlane(P, o, 0, 2, 1, 1, -1, bw, bd, -bh);     // ny
      o = boxPlane(P, o, 0, 1, 2, 1, -1, bw, bh, bd);      // pz
      o = boxPlane(P, o, 0, 1, 2, -1, -1, bw, bh, -bd);    // nz
      for (let i = o0; i < o; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        const w = 1 / (0 * x + 0 * y + 0 * z + 1);
        P[i] = (1 * x + 0 * y + 0 * z + lx) * w;
        P[i + 1] = (0 * x + 1 * y + 0 * z + ly) * w;
        P[i + 2] = (0 * x + 0 * y + 1 * z + lz) * w;
      }
      N.set(boxNormals(bw, bh, bd), o0);
      if (U) U.set(_bxUv, b * 48);
      const io = b * 36, vo = b * 24;
      for (let j = 0; j < 36; j++) I[io + j] = ti[j] + vo;
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
    if (U) g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    return g;
  }
  // one box as it always was (a colour with a single box is not merged)
  function oneBox(flat) {
    const g = new THREE.BoxGeometry(flat[3], flat[4], flat[5]);
    g.deleteAttribute("uv");
    g.translate(flat[0], flat[1], flat[2]);
    return g;
  }

  /* geometry.computeBoundingSphere(), on the slice clock: three r128's own
     two passes (the box of the positions, its centre, the farthest vertex),
     the same sphere. CBZ.sphereSteps(geo) for the island venue and dressing
     files. (No morph targets on anything an island builds.) */
  function* sphereSteps(geo, withBox) {
    const P = geo.attributes.position;
    if (!P || P.isGLBufferAttribute || P.isInterleavedBufferAttribute || P.itemSize !== 3 || (geo.morphAttributes && geo.morphAttributes.position)) { geo.computeBoundingSphere(); if (withBox) geo.computeBoundingBox(); return; }
    if (geo.boundingSphere === null) geo.boundingSphere = new THREE.Sphere();
    const a = P.array, n = P.count;
    const ns = (P.normalized && !(a instanceof Float32Array))
      ? (a instanceof Int16Array ? 1 / 32767 : a instanceof Uint16Array ? 1 / 65535 : a instanceof Int8Array ? 1 / 127 : a instanceof Uint8Array ? 1 / 255 : 1)
      : 1;
    let minX = +Infinity, minY = +Infinity, minZ = +Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      if ((i & 8191) === 8191 && late()) yield 0;
      const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
    }
    // (withBox: computeBoundingBox's box too, the same min and max)
    if (withBox) { if (geo.boundingBox === null) geo.boundingBox = new THREE.Box3(); geo.boundingBox.min.set(minX * ns, minY * ns, minZ * ns); geo.boundingBox.max.set(maxX * ns, maxY * ns, maxZ * ns); }
    const C = geo.boundingSphere.center;
    let cx = 0, cy = 0, cz = 0;
    if (maxX >= minX && maxY >= minY && maxZ >= minZ) {
      cx = (minX + maxX) * 0.5; cy = (minY + maxY) * 0.5; cz = (minZ + maxZ) * 0.5;
    }
    C.set(cx * ns, cy * ns, cz * ns);
    let maxR = 0;
    for (let i = 0; i < n; i++) {
      if ((i & 8191) === 8191 && late()) yield 0;
      const dx = cx - a[i * 3], dy = cy - a[i * 3 + 1], dz = cz - a[i * 3 + 2];
      maxR = Math.max(maxR, dx * dx + dy * dy + dz * dz);
    }
    geo.boundingSphere.radius = Math.sqrt(maxR) * ns;
  }
  CBZ.sphereSteps = sphereSteps;
  // a JS array into a Float32Array (or any typed array), on the slice clock
  function* typedSteps(arr, Ctor) {
    const out = new (Ctor || Float32Array)(arr.length);
    for (let i = 0; i < arr.length; ) {
      const e = Math.min(arr.length, i + 16384);
      for (let j = i; j < e; j++) out[j] = arr[j];
      i = e;
      if (i < arr.length && late()) yield 0;
    }
    return out;
  }
  CBZ.typedSteps = typedSteps;
  // a JS index array as setIndex(array) makes it (Uint16 unless an entry
  // passes 65535), on the slice clock
  function* indexSteps(arr) {
    let max = arr.length ? arr[0] : -Infinity;
    for (let i = 1; i < arr.length; i++) { if (arr[i] > max) max = arr[i]; if ((i & 32767) === 32767 && late()) yield 0; }
    return new THREE.BufferAttribute(yield* typedSteps(arr, max > 65535 ? Uint32Array : Uint16Array), 1);
  }
  // pack unit normals into Int8Array normalized (3 B/vert vs 12 B/vert) and
  // 0..1 vertex colors into Uint8Array normalized (3 B/vert vs 12 B/vert,
  // preserving HDR >1.001 light-pool colors as Float32)
  function* i8NormSteps(arr) {
    const out = new Int8Array(arr.length);
    for (let i = 0; i < arr.length; ) {
      const e = Math.min(arr.length, i + 16384);
      for (let j = i; j < e; j++) {
        const v = arr[j];
        out[j] = Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127);
      }
      i = e;
      if (i < arr.length && late()) yield 0;
    }
    return out;
  }
  function* u8ColSteps(arr) {
    let hi = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > hi) hi = arr[i];
      if ((i & 32767) === 32767 && late()) yield 0;
    }
    if (hi > 1.001) return new THREE.BufferAttribute(yield* typedSteps(arr, Float32Array), 3);
    const out = new Uint8Array(arr.length);
    for (let i = 0; i < arr.length; ) {
      const e = Math.min(arr.length, i + 16384);
      for (let j = i; j < e; j++) {
        const v = arr[j];
        out[j] = Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 255);
      }
      i = e;
      if (i < arr.length && late()) yield 0;
    }
    return new THREE.BufferAttribute(out, 3, true);
  }
  function* packNormColSteps(geo, skipColor) {
    if (!geo || !geo.attributes) return geo;
    const na = geo.attributes.normal;
    if (na && !na.isInterleavedBufferAttribute && na.itemSize === 3 && na.array instanceof Float32Array) {
      geo.setAttribute("normal", new THREE.BufferAttribute(yield* i8NormSteps(na.array), 3, true));
    }
    if (!skipColor) {
      const ca = geo.attributes.color;
      if (ca && !ca.isInterleavedBufferAttribute && ca.itemSize === 3 && ca.array instanceof Float32Array) {
        geo.setAttribute("color", yield* u8ColSteps(ca.array));
      }
    }
    return geo;
  }

  /* BufferGeometryUtils.mergeBufferGeometries(geos, false), on the slice
     clock: the same attributes in the same order, the index offset the same
     way and typed by the same rule (Uint16 unless an entry passes 65535).
     Anything unusual (morph targets, interleaved or mismatched attributes)
     goes to three's own merge. (Its mergedUserData, a list of every part's
     empty userData that nothing reads, is not kept.) */
  function* mergeSteps(geos) {
    const BGU = THREE.BufferGeometryUtils;
    if (!geos.length) return null;
    const g0 = geos[0], indexed = g0.index !== null, names = Object.keys(g0.attributes);
    let odd = false;
    for (const g of geos) {
      if ((g.index !== null) !== indexed || (g.morphAttributes && Object.keys(g.morphAttributes).length)) { odd = true; break; }
      if (Object.keys(g.attributes).length !== names.length) { odd = true; break; }
      for (const k of names) {
        const a = g.attributes[k], a0 = g0.attributes[k];
        if (!a || a.isInterleavedBufferAttribute || a0.isInterleavedBufferAttribute || a.itemSize !== a0.itemSize || a.normalized !== a0.normalized || a.array.constructor !== a0.array.constructor) { odd = true; break; }
      }
      if (odd) break;
    }
    if (odd) return BGU.mergeBufferGeometries(geos, false);
    const out = new THREE.BufferGeometry();
    if (indexed) {
      let n = 0;
      for (const g of geos) n += g.index.count;
      const tmp = new Uint32Array(n);
      let k = 0, off = 0, max = -Infinity;
      for (const g of geos) {
        const I = g.index;
        for (let j = 0; j < I.count; j++) { const v = I.getX(j) + off; tmp[k++] = v; if (v > max) max = v; }
        off += g.attributes.position.count;
        if (late()) yield 0;
      }
      out.setIndex(new THREE.BufferAttribute(max > 65535 ? tmp : new Uint16Array(tmp), 1));
    }
    for (const k of names) {
      const a0 = g0.attributes[k];
      let len = 0;
      for (const g of geos) len += g.attributes[k].array.length;
      const arr = new a0.array.constructor(len);
      let o = 0;
      for (const g of geos) { const src = g.attributes[k].array; arr.set(src, o); o += src.length; if (late()) yield 0; }
      out.setAttribute(k, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized));
    }
    return out;
  }

  /* geometry.computeVertexNormals(), on the slice clock: three r128's own
     loop (float32 accumulation in the normal attribute, cb x ab per face,
     then normalizeNormals), the same numbers. Indexed geometry only (the
     non-indexed case falls back to three's). */
  function* vertexNormalsSteps(geo) {
    const P = geo.attributes.position, I = geo.index;
    if (!P) return;
    if (!I) { geo.computeVertexNormals(); return; }
    let Nattr = geo.attributes.normal;
    if (Nattr === undefined) { Nattr = new THREE.BufferAttribute(new Float32Array(P.count * 3), 3); geo.setAttribute("normal", Nattr); }
    else for (let i = 0, il = Nattr.count; i < il; i++) Nattr.setXYZ(i, 0, 0, 0);
    const pa = P.array, na = Nattr.array, ia = I.array, ic = I.count;
    if (P.itemSize !== 3 || P.isInterleavedBufferAttribute || Nattr.itemSize !== 3 || na.length < P.count * 3) { geo.computeVertexNormals(); return; }
    let w = 0;
    for (let i = 0; i < ic; i += 3) {
      if (++w === 2048) { w = 0; if (late()) yield 0; }
      const a = ia[i] * 3, b = ia[i + 1] * 3, c = ia[i + 2] * 3;
      const bx = pa[b], by = pa[b + 1], bz = pa[b + 2];
      const cbx = pa[c] - bx, cby = pa[c + 1] - by, cbz = pa[c + 2] - bz;
      const abx = pa[a] - bx, aby = pa[a + 1] - by, abz = pa[a + 2] - bz;
      const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
      na[a] = na[a] + nx; na[a + 1] = na[a + 1] + ny; na[a + 2] = na[a + 2] + nz;
      na[b] = na[b] + nx; na[b + 1] = na[b + 1] + ny; na[b + 2] = na[b + 2] + nz;
      na[c] = na[c] + nx; na[c + 1] = na[c + 1] + ny; na[c + 2] = na[c + 2] + nz;
    }
    for (let i = 0, il = Nattr.count; i < il; i++) {
      if ((i & 4095) === 4095 && late()) yield 0;
      const q = i * 3, x = na[q], y = na[q + 1], z = na[q + 2];
      const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      na[q] = x * s; na[q + 1] = y * s; na[q + 2] = z * s;
    }
    Nattr.needsUpdate = true;
  }
  CBZ.normalsSteps = vertexNormalsSteps;

  // THE BUILDING'S NUMBERS AND ITS PLAN (world/island_building.js): floor
  // height, wall, the stair strip down the -x wall, the street door; the
  // stairs, landings, slabs, guards and roof every makeBuilding lays
  const IB = CBZ.islandBuilding;
  const FH = IB.FH;       // floor-to-floor height
  const WT = IB.WT;       // wall thickness
  const SW = IB.SW;       // the stair strip (two lanes along the -x interior wall)
  const DOORW = IB.DOORW; // front doorway width


  /* ============================================================
     THE FACADE KIT ON THE ISLAND (city/facade_kit.js + city/facades/*.js)
     ============================================================
     The kit's contract is a ctx of the host's REAL numbers plus a handful of
     emitters — it never touches THREE, the scene graph or the collider arrays
     itself. buildings.js hands it that ctx for a city lot; this hands it the
     same ctx for an island building, so all 31 registered grammars can be
     walked around in the mode that loads in seconds instead of booting the
     whole city.

     Two things this has to get right or it would be a performance trap:

       1. MERGE. A facade emits hundreds to a few thousand boxes. One mesh
          each would be 30 000 draw calls on a 27-building island. So dbox
          collects a BoxGeometry per call, keyed by colour, and the whole
          bucket is merged into ONE mesh per colour at the end — exactly what
          buildings.js's flushDeco does, for exactly the same reason.
       2. THE GROUP. Everything lands in the building's own group, so the
          earthquake still topples a dressed building as a single piece and
          the arena's teardown still frees it.

     Deco is collision-free by construction: colliders and platforms come from
     the arena's own lbox/tbox walls, and a facade may only add a walk surface
     through ctx.plat (a porch deck or a flight of steps), never a wall.
  ============================================================ */
  const shadeHex = IB.shadeHex;

  /* ============================================================
     THE FINISH: what turns the island's boxes into buildings
     ============================================================
     OWNER: "all of the building facades kind of flicker and they're kind of
     weird", and of the same facades, "is that real art?".

     THE FLICKER was z-fighting, measured, not guessed: render one frame, then
     the same frame with only the camera's near plane nudged 0.3% (geometry
     projects to the same pixels, only the depth mapping moves), and 1.2% of
     the street view changed colour, every changed pixel on facade ornament.
     Those are EXACT depth ties: the grammars lay a band and a pier with the
     same projection, a sill on a panel with the same face plane, and each
     colour is its own merged mesh, so which one wins a pixel is decided by
     rounding and changes with every step the camera takes. No amount of
     depth precision fixes an exact tie, and a depth bias (the polygonOffset
     rank per colour this file used to settle them with) only hides it under
     a second layer. What fixes it is that there is no tie: the faces are
     moved apart in GEOMETRY, the box laid last keeps the plane and every
     earlier one steps back 10 mm behind it (city/facade_openings.js
     resolveCoplanar, the same pass every city building runs).

     THE ART had three faults, each one a sentence:
       * the shell was painted from a party palette (sky blue, pink, mint) and
         every grammar that leaves the host wall showing showed THAT, so a
         gothic chapel had canary yellow walls and a brick loft had baby blue
         "windows" that were really the shell's paint behind its openings;
       * the host's glass was BURIED: panes at wall-face minus 10 cm, inside a
         30 cm wall, so no grammar ever had glass behind its openings (they
         were all written against buildings.js's glass band, which the island
         never provided). The towers had the opposite fault, one floating pane
         per face per storey, light cyan, half transparent;
       * every surface was one flat Lambert colour with no age on it.
     So: real wall materials, a real glazing pass (below), and a weathering
     term in the wall shader (streaks, mottle, a darker splash-back at the
     foot of the wall) that costs no draw calls and no textures.

     THE GLAZING PASS reads the facade instead of guessing at it. After the
     grammar has built, the host's glass band (the one the city host has:
     storey floor + 0.55 m to ceiling - 0.45 m) is SAMPLED along each face
     against every box the grammar laid on the wall. Whatever stays uncovered
     is an opening the grammar meant to show glass through, and each opening
     gets exactly one window: a pane of glass set back behind a thin frame,
     mullions if it is wide, a transom if it is tall, and ONE interior state
     (reflecting the sky, curtains drawn, blinds half down, a dark room, a lit
     room) so no two windows in a row read as the same tile. Glass behind
     cladding is never built at all. All the panes of a building are merged
     into three meshes (reflective / room / lit) and a shattered pane is
     collapsed in place, so a 22-storey tower's glazing went from ~80 draw
     calls to 3 while every pane still bursts on its own. */
  const GR_VHEAD = "#include <common>\nvarying vec3 vGrP;\nvarying vec3 vGrN;";
  const GR_VBODY = "#include <project_vertex>\nvGrP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGrN = normalize(mat3(modelMatrix) * objectNormal);";
  const GR_FHEAD = "#include <common>\nvarying vec3 vGrP;\nvarying vec3 vGrN;\nuniform float uGrBase;\n" +
    "float grH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }\n" +
    "float grN(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);\n" +
    "  return mix(mix(grH(i), grH(i + vec2(1.0, 0.0)), f.x), mix(grH(i + vec2(0.0, 1.0)), grH(i + vec2(1.0, 1.0)), f.x), f.y); }";
  // mottle everywhere; on walls, rain streaks running down and the darker
  // splash-back band at the foot where rain and dirt hit it
  const GR_FBODY = "#include <color_fragment>\n{\n" +
    "  vec3 gn = abs(vGrN);\n" +
    "  float gh = vGrP.y - uGrBase;\n" +
    "  vec2 fp = gn.y > 0.6 ? vGrP.xz : (gn.x > gn.z ? vGrP.zy : vGrP.xy);\n" +
    "  float mt = grN(fp * 0.9) * 0.55 + grN(fp * 3.1) * 0.3 + grN(fp * 11.0) * 0.15;\n" +
    "  float gk = 0.85 + 0.25 * mt;\n" +
    "  if (gn.y < 0.6) {\n" +
    "    float st = grN(vec2(fp.x * 1.9, fp.y * 0.11 + mt * 0.5));\n" +
    "    gk *= 1.0 - 0.24 * smoothstep(0.5, 0.95, st);\n" +
    "    gk *= mix(0.56, 1.0, smoothstep(0.05, 1.5, gh + 0.5 * (mt - 0.5)));\n" +
    "  }\n" +
    "  diffuseColor.rgb *= gk;\n" +
    "}";
  function grimeCompile(base) {
    return function (sh) {
      sh.uniforms.uGrBase = base;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", GR_VHEAD).replace("#include <project_vertex>", GR_VBODY);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", GR_FHEAD).replace("#include <color_fragment>", GR_FBODY);
    };
  }
  function grimeKey() { return "cbz-island-grime"; }

  // One material per (colour, foot height), shared island-wide. Every face
  // draws at its true depth: coplanar ties are moved apart in geometry
  // (facadeOpenings.resolveCoplanar), never biased in the depth buffer.
  const finMats = new Map();
  function finishMat(col, baseY) {
    const key = col + "|" + Math.round(baseY * 5);
    let m = finMats.get(key);
    if (m) return m;
    m = new THREE.MeshLambertMaterial({ color: col });
    m.onBeforeCompile = grimeCompile({ value: Math.round(baseY * 5) / 5 });
    m.customProgramCacheKey = grimeKey;
    if (CBZ.weatherCoat) CBZ.weatherCoat(m);          // rain, snow and ash lie on roofs and sills too
    m._shared = true;
    finMats.set(key, m);
    return m;
  }
  const bakedMats = new Map();
  function bakedMat(gy) {
    const key = Math.round(gy * 5);
    let m = bakedMats.get(key);
    if (m) return m;
    m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    m.onBeforeCompile = grimeCompile({ value: key / 5 });
    m.customProgramCacheKey = grimeKey;
    m.name = "island-shell";
    if (CBZ.weatherCoat) CBZ.weatherCoat(m);
    m._shared = true;
    bakedMats.set(key, m);
    return m;
  }
  /* GLASS YOU CAN SEE THROUGH.
     OWNER: "You can't see out of any of the facades ... you can't really see
     space and see what the hell is going on." In a disaster game the window
     is how you watch the wave or the funnel coming, and every window on the
     island was a painted card: an opaque quad 2 cm proud of a SOLID 30 cm
     wall, with a fake room (dark, lit, curtained) painted on it. There was
     nothing behind the glass, from either side.

     Now the glazing pass cuts a real hole through the shell wall (and through
     any cladding the grammar laid flush over it) for every window it finds,
     and hangs real glass in the reveal: clear, faintly tinted, and a Fresnel
     term so it mirrors the sky at a glancing angle the way glass does and
     goes nearly clear when you look straight through it. From inside you see
     the island; from outside you see the stairs, the tables and the people.
     Curtains and blinds are now real cloth INSIDE the room, drawn part way,
     never over the whole pane. Still merged per building: one glass mesh,
     one cloth mesh, one lit-blind mesh. */
  const GLASS_FRAG_OUT = "gl_FragColor = vec4( outgoingLight, diffuseColor.a );";
  const GLASS_FRAG_NEW =
    "float cbzFr = 1.0 - abs(dot(normalize(vViewPosition), normal));\n" +
    "cbzFr = cbzFr * cbzFr * cbzFr;\n" +
    "gl_FragColor = vec4( outgoingLight, clamp(diffuseColor.a + 0.62 * cbzFr, 0.0, 0.86) );";
  let glassMats = null;
  function islandGlassMats() {
    if (glassMats) return glassMats;
    const glass = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, metalness: 0.15, roughness: 0.05,
      envMap: CBZ.ENV || null, envMapIntensity: 1.25,
      transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide,
    });
    glass.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace(GLASS_FRAG_OUT, GLASS_FRAG_NEW);
    };
    glass.customProgramCacheKey = function () { return "cbz-island-glass-fresnel"; };
    const room = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    const lit = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide,
      emissive: 0xffb866, emissiveIntensity: 0.34 });
    glass._shared = room._shared = lit._shared = true;
    glassMats = { glass: glass, room: room, lit: lit };
    envWanting.push(glass); hookEnv();
    return glassMats;
  }
  // The environment map can arrive after the island is built (carfx makes it
  // late on some boots); a mirror-metal pane without it renders black, so
  // every glass material is re-pointed at it the first frame it exists.
  const envWanting = [];
  let envHooked = false;
  function hookEnv() {
    if (envHooked || !CBZ.onUpdate) return;
    envHooked = true;
    let done = false;
    CBZ.onUpdate(48.1, function () {
      if (done || !CBZ.ENV) return;
      done = true;
      for (const m of envWanting) if (m.envMap !== CBZ.ENV) { m.envMap = CBZ.ENV; m.needsUpdate = true; }
    });
  }
  // a grammar's own dark glass box, as glass: its colour becomes the tint
  const glassBoxMats = new Map();
  function glassBoxMat(col) {
    const key = col;
    let m = glassBoxMats.get(key);
    if (m) return m;
    const c = new THREE.Color(col).lerp(new THREE.Color(0x6d7c89), 0.55);
    m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.9, roughness: 0.16,
      envMap: CBZ.ENV || null, envMapIntensity: 1.1 });
    m._shared = true;
    envWanting.push(m); hookEnv();
    glassBoxMats.set(key, m);
    return m;
  }
  // Is this deco colour a grammar's own "glass" box (dark, cool)? Those get
  // the reflective glass material instead of a flat dark Lambert.
  function isGlassHex(c) {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const l = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    return l < 0.14 && b >= r && b >= g * 0.9;
  }

  function makePaneHide(rec, meshes) {
    return function () {
      for (const pt of rec.parts) {
        const mm = meshes[pt.K]; if (!mm) continue;
        const pa = mm.mesh.geometry.attributes.position, arr = pa.array, v = pt.v * 3;
        if (!mm.orig) mm.orig = new Float32Array(arr);
        for (let q = 1; q < 4; q++) { arr[v + q * 3] = arr[v]; arr[v + q * 3 + 1] = arr[v + 1]; arr[v + q * 3 + 2] = arr[v + 2]; }
        pa.needsUpdate = true;
      }
    };
  }
  function makePaneShow(rec, meshes) {
    return function () {
      for (const pt of rec.parts) {
        const mm = meshes[pt.K]; if (!mm || !mm.orig) continue;
        const pa = mm.mesh.geometry.attributes.position, v = pt.v * 3;
        for (let q = 0; q < 12; q++) pa.array[v + q] = mm.orig[v + q];
        pa.needsUpdate = true;
      }
    };
  }

  /* THE WINDOWS. o: { group, ox, oz, gy, w, d, storeys, fh, wt, doorHalf,
     list, recs (the facade's deco boxes, local [x,y,z,w,h,d,col], CUT in
     place), walls (the shell's wall meshes, see cutWall), dbox (deco
     emitter), frameCol, sillCol, sillStain, tower, stated (the windows, when
     the grammar said them outright: no scan) }. */
  function* glazeBuilding(o) {
    const THREE_ = window.THREE;
    const G = islandGlassMats();
    const h01 = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(o.ox + a, o.oz + b, s) : 0.5; };
    const kinds = { glass: { p: [], n: [], c: [], i: [] }, room: { p: [], n: [], c: [], i: [] }, lit: { p: [], n: [], c: [], i: [] } };
    const panes = [];
    const holes = [];                     // {s, a0, a1, y0, y1}: a is local x (faces 0/1) or z (2/3)
    const WT_ = o.wt || 0.3;
    const GIN = 0.07;                     // glass set back into the reveal
    const FW = 0.055, FP = 0.05;          // frame bar width / projection
    const frames = [];                    // frame boxes, laid AFTER the cut

    function quad(K, off, f, u0, u1, v0, v1, cBot, cTop, rec) {
      const k = kinds[K], base = k.p.length / 3;
      const nx = f.horiz ? 0 : f.out, nz = f.horiz ? f.out : 0;
      const cxx = f.horiz ? 0 : f.out * off, czz = f.horiz ? f.out * off : 0;
      const pts = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      for (let q = 0; q < 4; q++) {
        const u = pts[q][0], v = pts[q][1];
        k.p.push(cxx + f.tx * u, v, czz + f.tz * u);
        k.n.push(nx, 0, nz);
        const c = v === v0 ? cBot : cTop;
        k.c.push(c[0], c[1], c[2]);
      }
      k.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      rec.parts.push({ K: K, v: base });
    }
    const lin = function (hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; };
    const mul = function (c, f) { return [c[0] * f, c[1] * f, c[2] * f]; };
    const faces = [
      { s: 0, horiz: true, out: -1, tx: -1, tz: 0, span: o.w, halfN: o.d / 2 },
      { s: 1, horiz: true, out: 1, tx: 1, tz: 0, span: o.w, halfN: o.d / 2 },
      { s: 2, horiz: false, out: -1, tx: 0, tz: 1, span: o.d, halfN: o.w / 2 },
      { s: 3, horiz: false, out: 1, tx: 0, tz: -1, span: o.d, halfN: o.w / 2 },
    ];
    // one window: the glass in the reveal, and at most one piece of cloth
    // hung inside the room (never over the whole pane: a window is for
    // looking through)
    function glass(f, u0, u1, v0, v1, salt, rec, shop) {
      let r = h01(u0 * 3.1 + f.s, v0 * 1.7, salt);
      if (shop) r = r < 0.8 ? 0.1 : 0.95;
      const tint = [[0.8, 0.88, 0.92], [0.74, 0.84, 0.82], [0.86, 0.88, 0.9]][(h01(f.s, v0, salt + 7) * 3) | 0];
      quad("glass", f.halfN - GIN, f, u0, u1, v0, v1, mul(tint, 0.9), tint, rec);
      const inner = f.halfN - WT_ - 0.035;       // the room side of the wall
      const hw = u1 - u0;
      if (r < 0.55) return;                       // clear glass
      if (r < 0.72) {
        // curtains gathered at the sides
        const cloth = lin([0xd8cbb0, 0xb9a88a, 0x8c3b34, 0x5b6a7c, 0xe6e0d2][(h01(f.s, v1, salt + 3) * 5) | 0]);
        const side = Math.min(hw * 0.24, 0.12 + h01(u1, v0, salt + 5) * hw * 0.14);
        quad("room", inner, f, u0 - 0.06, u0 + side, v0 - 0.05, v1 + 0.08, mul(cloth, 0.6), mul(cloth, 0.5), rec);
        quad("room", inner, f, u1 - side, u1 + 0.06, v0 - 0.05, v1 + 0.08, mul(cloth, 0.6), mul(cloth, 0.5), rec);
      } else if (r < 0.88) {
        // a blind part way down
        const vb = v1 - (v1 - v0) * (0.18 + h01(u0, v1, salt + 9) * 0.27);
        const bl = lin([0xe9e4d6, 0xcfc6b0, 0xa9a39a][(h01(u1, v1, salt + 11) * 3) | 0]);
        quad("room", inner, f, u0, u1, vb, v1 + 0.04, mul(bl, 0.62), mul(bl, 0.55), rec);
      } else {
        // somebody left the light on: a lit blind glowing over the top third
        const vb = v1 - (v1 - v0) * (0.28 + h01(u0, v1, salt + 13) * 0.12);
        quad("lit", inner, f, u0, u1, vb, v1 + 0.04, [0.66, 0.54, 0.36], [0.8, 0.7, 0.52], rec);
      }
    }

    /* WHERE THE WINDOWS GO is decided by city/facade_openings.js's ONE scan
       (the same that places every Gang City and town window): where the
       grammar left the wall open, its own painted glass marking the window;
       a storey it clad solid gets windows on a rhythm, cut through the skin
       laid against the wall but never behind a column, porch or eave. The
       scan works in the shell's local axes (t = local x on faces 0/1, z on
       2/3); this file's faces run u = t * tx (or tz). */
    const FOP = CBZ.facadeOpenings;
    const scanO = { w: o.w, d: o.d, storeys: o.storeys, fh: o.fh, doorSide: 0,
      doorHalf: o.doorHalf, tower: !!o.tower, isGlass: o.isGlass || isGlassHex, skip: o.skip || null, shut: o.shut || null };
    const found = o.stated ? o.stated : !FOP ? [] : FOP.scanSteps ? yield* FOP.scanSteps(o.recs, scanO, late) : FOP.scan(o.recs, scanO);
    for (const op of found) {
      if (late()) yield 0;
      const f = faces[op.s];
      const sg = f.horiz ? f.tx : f.tz;
      const ua = op.t0 * sg, ub = op.t1 * sg;
      placeWindow(f, op.k, !o.tower && f.s === 0 && op.k === 0, Math.min(ua, ub), Math.max(ua, ub), op.y0, op.y1, !!op.forced, op.bare !== false, op.reach || 0);
    }
    function placeWindow(f, k, shop, u0, u1, v0, v1, forced, bare, reach) {
          const tm = (u0 + u1) / 2;
          const nMod = Math.max(1, Math.round((u1 - u0) / 1.45));
          const mw = (u1 - u0) / nMod;
          const tall = (v1 - v0) > 1.75;
          const vT = tall ? v1 - Math.min(0.55, (v1 - v0) * 0.26) : v1;
          const nOut = f.out * (f.halfN - GIN);
          const rec = { parts: [], shattered: false, mesh: null,
            x: o.ox + (f.horiz ? tm * f.tx : nOut), y: o.gy + (v0 + v1) / 2,
            z: o.oz + (f.horiz ? nOut : tm * f.tz), span: (u1 - u0) / 2,
            hh: (v1 - v0) / 2, horiz: !!f.horiz, mat: null };
          for (let m = 0; m < nMod; m++) {
            const a = u0 + m * mw, bb = a + mw;
            glass(f, a, bb, v0, vT, 0x51 + m + k * 7, rec, shop);
            if (tall) glass(f, a, bb, vT, v1, 0x91 + m + k * 7, rec, shop);
          }
          panes.push(rec);
          if (o.list) o.list.push(rec);
          // the hole, in the wall's own axis (local x on faces 0/1, z on 2/3)
          const ta = u0 * (f.horiz ? f.tx : f.tz), tb = u1 * (f.horiz ? f.tx : f.tz);
          holes.push({ s: f.s, a0: Math.min(ta, tb), a1: Math.max(ta, tb), y0: v0, y1: v1, forced: !!forced, reach: reach || 0 });
          // ---- the frame, laid through the deco merge after the cut ------
          const fb = function (t, y, len, hh, proj, col) {
            const n = f.halfN + proj / 2;
            if (f.horiz) frames.push([t * f.tx, y, f.out * n, len, hh, proj, col]);
            else frames.push([f.out * n, y, t * f.tz, proj, hh, len, col]);
          };
          const isPhone = CBZ.deviceClass === "phone";
          const fc = shop && !o.stated ? 0x2a2a2c : o.frameCol;
          fb(tm, v1 - FW / 2, u1 - u0, FW, FP, fc);
          fb(tm, v0 + FW / 2, u1 - u0, FW, FP, fc);
          fb(u0 + FW / 2, (v0 + v1) / 2, FW, v1 - v0, FP, fc);
          fb(u1 - FW / 2, (v0 + v1) / 2, FW, v1 - v0, FP, fc);
          if (!(isPhone && o.tower && k >= 1)) {
            for (let m = 1; m < nMod; m++) fb(u0 + m * mw, (v0 + v1) / 2, FW * 1.2, v1 - v0, FP, fc);
            if (tall) fb(tm, vT, u1 - u0, FW, FP, fc);
          }
          if (shop && bare) {
            fb(tm, v0 / 2, (u1 - u0) + 0.1, v0, 0.07, 0x3b3a38);
          } else if (bare) {
            fb(tm, v0 - 0.045, (u1 - u0) + 0.16, 0.09, 0.13, o.sillCol);
            if (!isPhone) fb(tm, v0 - 0.12, (u1 - u0) + 0.04, 0.06, 0.035, o.sillStain);
          }
    }

    // ---- THE CUT: every opening goes through the cladding and the wall ----
    // (city/facade_openings.js cutRecs: the grammar's glass box out of the
    // opening through its whole depth, the skin laid against the wall out of
    // it where it lies in the wall's plane, forced openings through every
    // layer laid against the wall)
    if (holes.length && FOP) {
      const cutH = holes.map(function (h) { return { s: h.s, t0: h.a0, t1: h.a1, y0: h.y0, y1: h.y1, forced: h.forced, reach: h.reach }; });
      const cutO = { w: o.w, d: o.d, wt: WT_, isGlass: o.isGlass || isGlassHex };
      if (FOP.cutRecsSteps) yield* FOP.cutRecsSteps(o.recs, cutH, cutO, late); else FOP.cutRecs(o.recs, cutH, cutO);
      if (late()) yield 0;
      if (o.walls) for (const wl of o.walls) { yield* cutWall(wl, holes.filter(function (h) { return h.s === wl.face; })); if (late()) yield 0; }
    }
    for (let i = 0; i < frames.length; i++) { const fr = frames[i]; o.dbox(fr[0], fr[1], fr[2], fr[3], fr[4], fr[5], fr[6]); if ((i & 127) === 127 && late()) yield 0; }
    frames.length = 0;

    // ---- merge each kind into one mesh ----------------------------------
    const meshes = {};
    for (const K in kinds) {
      yield 0;
      const k = kinds[K];
      if (!k.i.length) continue;
      const g2 = new THREE_.BufferGeometry();
      g2.setAttribute("position", new THREE_.BufferAttribute(yield* typedSteps(k.p), 3));
      g2.setAttribute("normal", new THREE_.BufferAttribute(yield* i8NormSteps(k.n), 3, true));
      g2.setAttribute("color", yield* u8ColSteps(k.c));
      g2.setIndex(yield* indexSteps(k.i));
      k.p.length = k.n.length = k.c.length = k.i.length = 0;
      yield* sphereSteps(g2);
      if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g2, ["normal", "color"]);
      const m = new THREE_.Mesh(g2, G[K]);
      m.castShadow = false; m.receiveShadow = K === "room";
      if (K === "glass") m.renderOrder = 2;
      m.name = "island-glass-" + K;
      o.group.add(m);
      // orig position snapshot deferred until first shattered pane (saves a full Float32 copy per building)
      meshes[K] = { mesh: m, orig: null };
    }
    for (const rec of panes) {
      if (late()) yield 0;
      // the pane's own glass material: what its shards are made of
      rec.mat = meshes.glass ? meshes.glass.mesh.material : null;
      rec.hide = makePaneHide(rec, meshes);
      rec.show = makePaneShow(rec, meshes);
    }
    // the openings themselves, for the interior finish (the plaster skin on
    // the room side is cut by exactly the holes the wall was cut by)
    panes.holes = holes;
    return panes;
  }

  // THE SOLID PART OF A RECTANGLE WITH HOLES IN IT: city/facade_openings.js
  function solidRects(a0, a1, y0, y1, hs) { return CBZ.facadeOpenings.solidRects(a0, a1, y0, y1, hs); }

  /* CUT A WALL. wl: { mesh, face (0:-z 1:+z 2:-x 3:+x), lx, ly, lz, bw, bh,
     bd } — a shell wall box in its building's local frame. Its geometry is
     rebuilt as the wall MINUS the openings (a grid over the hole edges, solid
     cells merged into runs, then runs merged down the rows), so the reveals
     are real faces and the sun comes in through them. The collider is left
     whole on purpose: glass is not a doorway. geometry.parameters is kept as
     the original box's, because the tsunami picks walls to tear off by it. */
  function* cutWall(wl, hs) {
    if (!hs.length || !wl.mesh) return;
    const horiz = wl.face < 2;
    const a0 = horiz ? wl.lx - wl.bw / 2 : wl.lz - wl.bd / 2, a1 = horiz ? wl.lx + wl.bw / 2 : wl.lz + wl.bd / 2;
    const y0 = wl.ly - wl.bh / 2, y1 = wl.ly + wl.bh / 2;
    if (!hs.some(function (h) { return h.a1 > a0 + 0.01 && h.a0 < a1 - 0.01 && h.y1 > y0 + 0.01 && h.y0 < y1 - 0.01; })) return;
    const rects = solidRects(a0, a1, y0, y1, hs);
    // the wall as it now stands, for the dressing's no-shared-plane pass
    wl.pieces = rects.map(function (r) {
      return horiz ? [r[0], r[1], r[2], r[3], wl.lz - wl.bd / 2, wl.lz + wl.bd / 2]
                   : [wl.lx - wl.bw / 2, wl.lx + wl.bw / 2, r[2], r[3], r[0], r[1]];
    });
    const flat = [];
    const th = horiz ? wl.bd : wl.bw;
    for (const r of rects) {
      const ra0 = r[0], ra1 = r[1], ry0 = r[2], ry1 = r[3];
      const ca = (ra0 + ra1) / 2 - (horiz ? wl.lx : wl.lz), cy = (ry0 + ry1) / 2 - wl.ly;
      if (horiz) flat.push(ca, cy, 0, ra1 - ra0, ry1 - ry0, th);
      else flat.push(0, cy, ca, th, ry1 - ry0, ra1 - ra0);
    }
    if (!flat.length) return;
    if (late()) yield 0;
    // (a BoxGeometry has a uv; the merge kept it)
    const merged = yield* boxMergeSteps(flat, flat.length / 6, true);
    merged.parameters = { width: wl.bw, height: wl.bh, depth: wl.bd };
    wl.mesh.geometry.dispose();
    wl.mesh.geometry = merged;
  }

  // o: { group, ox, oz, gy, w, d, storeys, fh, wt, rTop, pp, doorSide, color,
  //      style, plats, shell (buckets from the shell builder), glass list,
  //      doorHalf, walls (shell wall meshes the glazing cuts windows through),
  //      liftShaft (a tower's shaft rect: see THE LIFT TOP) }
  // Returns { def, lift }: lift is CBZ.facadeLiftTop's answer, or null.
  // (a generator: world/archipelago.js streams an island a few ms a frame,
  // and this is most of a building's cost; see the seams below)
  function* dressIslandFacade(o) {
    const THREE = window.THREE;
    const mat = CBZ.mat;
    // every deco box as a RECORD, local [x,y,z,w,h,d,col], so the glazing pass
    // can cut window openings through the cladding before anything is built;
    // the list keeps the order the boxes were laid (the coplanar pass gives
    // a shared plane to the box laid last)
    const recs = [];
    const colOrder = [];
    const seenCol = new Set();
    const group = o.group, ox = o.ox, oz = o.oz, gy = o.gy;
    const dressed = !!(CBZ.dressFacade && o.style && !(CBZ.CONFIG && CBZ.CONFIG.SURV_FACADES === false));

    /* THE LOT LINE. A grammar's entrance is real architecture and it is
       deep (a terrace and a flight of steps 4 m off the wall, a stylobate
       6 m, a tower's granite plaza 16 m: city/facade_kit.js facadeReach).
       A building stands on its own lot (world/island_plan.js), so o.fence —
       the lot in the building's own frame — clips every piece the grammar
       lays: a box is cut at the lot line, a round piece past it is dropped.
       Nothing the facade builds lands on the sidewalk or the neighbour. */
    const F = o.fence || null;
    function fenceClip(x0, x1, z0, z1) {
      if (!F) return [x0, x1, z0, z1];
      if (x0 < F.x0) x0 = F.x0; if (x1 > F.x1) x1 = F.x1;
      if (z0 < F.z0) z0 = F.z0; if (z1 > F.z1) z1 = F.z1;
      return (x1 - x0 < 0.005 || z1 - z0 < 0.005) ? null : [x0, x1, z0, z1];
    }
    function inFence(x0, x1, z0, z1) { return !F || (x0 >= F.x0 - 1e-3 && x1 <= F.x1 + 1e-3 && z0 >= F.z0 - 1e-3 && z1 <= F.z1 + 1e-3); }
    const isPhone = CBZ.deviceClass === "phone";
    const isMob = !!CBZ.isMobileDevice;
    let inFacadeGrammar = true;
    function dbox(lx, ly, lz, bw, bh, bd, col) {
      if (!(bw > 0) || !(bh > 0) || !(bd > 0)) return;
      if (!Number.isFinite(lx + ly + lz + bw + bh + bd)) return;
      if (isPhone && inFacadeGrammar) {
        const hi = bw > bh ? (bw > bd ? bw : bd) : (bh > bd ? bh : bd);
        if (hi <= 0.28) {
          const lo = bw < bh ? (bw < bd ? bw : bd) : (bh < bd ? bh : bd);
          const mid = bw + bh + bd - hi - lo;
          if (mid <= 0.12) return;
        }
      }
      if (F) {
        const c = fenceClip(lx - bw / 2, lx + bw / 2, lz - bd / 2, lz + bd / 2);
        if (!c) return;
        lx = (c[0] + c[1]) / 2; bw = c[1] - c[0]; lz = (c[2] + c[3]) / 2; bd = c[3] - c[2];
      }
      const key = col >>> 0;
      if (!seenCol.has(key)) { seenCol.add(key); colOrder.push(key); }
      recs.push([lx, ly, lz, bw, bh, bd, key]);
    }
    // the shell's own merge-able pieces (treads, slabs, landings) join the
    // deco merge, so they cost one draw call per colour
    // (marked taken now: flushLateShell lays only the pieces queued after this)
    const shellNow = o.shellMerge ? o.shellMerge.length : 0;
    for (let i = 0; i < shellNow; i++) o.shellMerge[i].push(null);
    function addMesh(geo, col, lx, ly, lz, emissive) {
      const m = new THREE.Mesh(geo, emissive ? mat(col, { emissive: col, ei: 0.8 }) : finishMat(col, gy));
      m.position.set(lx, ly, lz);
      m.castShadow = !emissive; m.receiveShadow = true;
      group.add(m);
      return m;
    }

    /* A GRAMMAR THAT BUILDS ITS OWN SKIN (city/facades/estate_kit.js): it
       states its windows, and draws itself as one mesh once they are settled.
       The lot line holds for it too: what stands past it is pressed onto it. */
    const fine = {
      openings: [], roofed: false, finish: null, clad: function () {}, pane: null,
      add: function (m) {
        if (F) {
          const pa = m.geometry.attributes.position, a = pa.array;
          for (let i = 0; i < a.length; i += 3) { a[i] = Math.min(F.x1, Math.max(F.x0, a[i])); a[i + 2] = Math.min(F.z1, Math.max(F.z0, a[i + 2])); }
          m.geometry.computeBoundingSphere();
        }
        group.add(m); return m;
      },
    };
    // the host's numbers (world/island_building.js: the SAME ctx the shell
    // plan probed the crown with before the stairs were laid), plus emitters
    const ctx = Object.assign(IB.facadeCtx(o), {
      fine: o.tower ? null : fine, doorW: DOORW, doorH: o.fh - 0.7,
      dbox: dbox,
      // A facade never needs a collider on this island — the arena's own walls
      // already carry them — so lbox is deliberately the deco path too.
      lbox: function (lx, ly, lz, bw, bh, bd, col) { dbox(lx, ly, lz, bw, bh, bd, col); },
      plat: function (lx0, lx1, lz0, lz1, top, ramp) {
        if (F) { const c = fenceClip(lx0, lx1, lz0, lz1); if (!c) return; lx0 = c[0]; lx1 = c[1]; lz0 = c[2]; lz1 = c[3]; }
        const p = { minX: ox + lx0, maxX: ox + lx1, minZ: oz + lz0, maxZ: oz + lz1, top: gy + top };
        if (ramp) {
          p.ramp = { z0: oz + ramp.z0, z1: oz + ramp.z1, y0: gy + ramp.y0, y1: gy + ramp.y1 };
        }
        CBZ.platforms.push(p); if (o.plats) o.plats.push(p);
      },
      ball: function (lx, ly, lz, r, col) { if (inFence(lx - r, lx + r, lz - r, lz + r)) addMesh(new THREE.SphereGeometry(r, isMob ? 8 : 10, isMob ? 6 : 7), col, lx, ly, lz); },
      column: function (lx, ly, lz, r, h, col, seg) {
        if (inFence(lx - r, lx + r, lz - r, lz + r)) addMesh(new THREE.CylinderGeometry(r, r, h, isMob ? Math.min(seg || 10, 10) : (seg || 12)), col, lx, ly + h / 2, lz);
      },
      cone: function (lx, ly, lz, r, h, col) { if (inFence(lx - r, lx + r, lz - r, lz + r)) addMesh(new THREE.ConeGeometry(r, h, isMob ? 10 : 14), col, lx, ly + h / 2, lz); },
      dome: function (lx, ly, lz, r, col) {
        if (inFence(lx - r, lx + r, lz - r, lz + r)) addMesh(new THREE.SphereGeometry(r, isMob ? 14 : 20, isMob ? 7 : 10, 0, Math.PI * 2, 0, Math.PI / 2), col, lx, ly, lz);
      },
      lamp: function (lx, ly, lz, r, col) { if (inFence(lx - r, lx + r, lz - r, lz + r)) addMesh(new THREE.SphereGeometry(r, 8, 6), col, lx, ly, lz, true); },
      fix: function (kind, lx, ly, lz, nx, nz, q) { const r = q && q.out || 0.25; if (CBZ.wallFix && inFence(lx + nx * r, lx + nx * r, lz + nz * r, lz + nz * r)) CBZ.wallFix.fit(group, kind, ox + lx, gy + ly, oz + lz, nx, nz, q); },
      disc: function () {},                 // clock faces: civic only, not here
      plaque: function () {}, seal: function () {},
    });

    /* THE LIFT TOP. A tower's lift shaft is handed to the kit BEFORE the
       grammar runs: the kit dry-runs the grammar, finds the top of the crown's
       mass over the shaft, and says which volume the real build must leave
       hollow so the car can get there (city/facade_kit.js, KEEP-CLEAR COLUMNS). */
    let lift = null;
    // a roof kept clear (the helipad tower's) is clear for the lift probe too:
    // with no crown over the shaft the lift's top stop is the roof itself
    if (dressed && o.keepClear) ctx.keepClear = o.keepClear.slice();
    // (both asked as generators when the kit has them: the dry run, the lift
    // samplers and the grammar's replay are slices, not one call)
    if (dressed && o.liftShaft && !o.openRoof && CBZ.facadeLiftTop) {
      try {
        lift = CBZ.facadeLiftTopSteps ? yield* CBZ.facadeLiftTopSteps(ctx, o.liftShaft, { ring: 1.2 }) : CBZ.facadeLiftTop(ctx, o.liftShaft, { ring: 1.2 });
        ctx.keepClear = lift.keepClear;
      } catch (e) { lift = null; }
      if (late()) yield 0;
    }
    if (dressed && o.keepClear) ctx.keepClear = (ctx.keepClear || []).concat(o.keepClear);
    const def = dressed ? (CBZ.dressFacadeSteps ? yield* CBZ.dressFacadeSteps(ctx) : CBZ.dressFacade(ctx)) : null;
    inFacadeGrammar = false;
    if (!def) lift = null;
    const drawn = !!(def && fine.finish);
    const stated = drawn ? fine.openings.filter(function (q) { return !(o.winSkip && o.winSkip({ s: q.s }, q.k)); }).map(function (q) { return Object.assign({ bare: false }, q); }) : null;
    yield 0;

    // ---- the windows, read off what the grammar left open ------------------
    const fh = (CBZ.hash01 ? CBZ.hash01(ox, oz, 0xf4a3) : 0.3);
    // the grammar's own frame colour (facade_kit F.windowFrame) when it named one
    const frameCol = o.frameCol != null ? o.frameCol : ctx.__winFrame != null ? ctx.__winFrame
      : [0xe6e1d6, 0x34312d, 0x6b6f73, 0xe6e1d6, 0x2c3a33][(fh * 5) | 0];
    const panes = yield* glazeBuilding({
      group: group, ox: ox, oz: oz, gy: gy, w: o.w, d: o.d, storeys: o.storeys,
      fh: o.fh, wt: o.wt, doorHalf: o.doorHalf || 1.3, list: o.glassList, recs: recs, walls: o.walls,
      tower: !!o.tower, dbox: dbox, frameCol: frameCol, skip: o.winSkip || null, stated: stated,
      // the grammar's declared glass (F.glass), or a dark cool panel
      shut: ctx.__shut || null,
      isGlass: function (c) { return (ctx.__glass && ctx.__glass.has(c >>> 0)) || isGlassHex(c); },
      sillCol: shadeHex(0xd6cfbf, 0.94 + fh * 0.1),
      sillStain: shadeHex(o.color, 0.72),
    });
    if (drawn) { fine.finish(stated, { front: { s: 0, t0: -DOORW / 2, t1: DOORW / 2, y1: o.fh - 0.7 }, back: null }); }
    yield 0;

    // ---- flush: one mesh per colour (flat [x,y,z,w,h,d,...] boxes) ----
    // Chunked at <= 2700 boxes (64,800 verts) so every mesh stays Uint16-indexed.
    const MAX_FLUSH_BOXES = 2700;
    function* flushBoxes(flat, m2, cast) {
      const n = flat.length / 6;
      if (!n) return null;
      if (n <= MAX_FLUSH_BOXES) {
        const g2 = n === 1 ? oneBox(flat) : yield* boxMergeSteps(flat, n);
        const m = new THREE.Mesh(g2, m2);
        m.castShadow = !!cast; m.receiveShadow = true;
        group.add(m);
        return m;
      }
      let first = null;
      for (let off = 0; off < n; off += MAX_FLUSH_BOXES) {
        const cnt = Math.min(MAX_FLUSH_BOXES, n - off);
        const sub = flat.slice(off * 6, (off + cnt) * 6);
        const g2 = cnt === 1 ? oneBox(sub) : yield* boxMergeSteps(sub, cnt);
        const m = new THREE.Mesh(g2, m2);
        m.castShadow = !!cast; m.receiveShadow = true;
        group.add(m);
        if (!first) first = m;
      }
      return first;
    }
    /* NO TWO SURFACES IN ONE PLANE (city/facade_openings.js). The island used
       to settle every tie between two colours' coplanar faces with a
       polygonOffset rank per colour: a depth bias, i.e. the flicker hidden
       under a second layer. Now the faces are moved apart instead (the last
       box laid wins; a face lying in a wall's face is lifted out of it), and
       every material draws at its true depth. */
    if (CBZ.facadeOpenings) {
      const fixed = [];
      if (o.walls) for (const wl of o.walls) {
        if (wl.pieces) for (const pc of wl.pieces) fixed.push(pc);
        else fixed.push([wl.lx - wl.bw / 2, wl.lx + wl.bw / 2, wl.ly - wl.bh / 2, wl.ly + wl.bh / 2, wl.lz - wl.bd / 2, wl.lz + wl.bd / 2]);
      }
      if (CBZ.facadeOpenings.resolveCoplanarSteps) yield* CBZ.facadeOpenings.resolveCoplanarSteps(recs, fixed, undefined, late);
      else CBZ.facadeOpenings.resolveCoplanar(recs, fixed);
      yield 0;
    }
    // (no uv: the finish shader works in world space; no map ever reads these)
    const byColour = new Map();
    for (let i = 0; i < recs.length; i++) {
      if ((i & 255) === 255 && late()) yield 0;
      const r = recs[i];
      let list = byColour.get(r[6]);
      if (!list) { list = []; byColour.set(r[6], list); }
      list.push(r[0], r[1], r[2], r[3], r[4], r[5]);
    }
    recs.length = 0;

    for (const col of colOrder) {
      const L = byColour.get(col);
      if (L) { yield* flushBoxes(L, isGlassHex(col) ? glassBoxMat(col) : finishMat(col, gy), false); yield 0; }
    }
    if (shellNow) {
      const byCol = new Map();
      for (let i = 0; i < shellNow; i++) {
        const it = o.shellMerge[i];
        if (drawn && fine.roofed && o.edge && o.edge.has(it)) continue;      // its own roof comes down over the walls: no parapet through the eaves
        const k = it[6] + (it[7] ? "|los" : "");
        let b = byCol.get(k);
        if (!b) { b = { col: it[6], los: it[7], flat: [] }; byCol.set(k, b); }
        b.flat.push(it[0], it[1], it[2], it[3], it[4], it[5]);
      }
      for (const b of byCol.values()) {
        const m = yield* flushBoxes(b.flat, finishMat(b.col, gy), b.los);
        if (m && b.los) CBZ.losBlockers.push(m);
        if (late()) yield 0;
      }
    }
    // holes: every window opening cut through the shell (building-local,
    // {s, a0, a1, y0, y1}); crown: every box the grammar stood on the roof
    // ([x0,x1,y0,y1,z0,z1]), so the host keeps its roof plant out of it
    return { def: def, lift: lift, holes: (panes && panes.holes) || [],
      crown: (ctx.crown && ctx.crown.boxes) || [], crownsRoof: !!(def && def.crownsRoof) };
  }

  /* SHELL PIECES QUEUED AFTER THE FACADE FLUSH (a tower's crown deck, a
     house's roof bulkhead): one more merged mesh per colour, same finish. */
  function* flushLateShell(group, shellMerge, gy) {
    const byKey = new Map();
    for (const it of shellMerge) {
      if (it.length !== 8) continue;              // already flushed with the facade
      const k = it[6] + (it[7] ? "|los" : "");
      let bk = byKey.get(k);
      if (!bk) { bk = { col: it[6], los: it[7], flat: [] }; byKey.set(k, bk); }
      bk.flat.push(it[0], it[1], it[2], it[3], it[4], it[5]);
      it.push(null);                               // flushed: never twice
    }
    for (const bk of byKey.values()) {
      const n = bk.flat.length / 6;
      const geo = n === 1 ? oneBox(bk.flat) : yield* boxMergeSteps(bk.flat, n);
      const m = new THREE.Mesh(geo, finishMat(bk.col, gy));
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      if (bk.los) CBZ.losBlockers.push(m);
      if (late()) yield 0;
    }
  }

  /* THE BUILD IS ONE SYNCHRONOUS BLOCK, SO IT REPORTS ON ITSELF.

     systems/bootprogress.js draws the loading percentage on a WORKER thread
     precisely so it keeps counting while the main thread is stuck inside a
     build like this one — but every CBZ.bootStep() checkpoint in the repo was
     written for the CITY (city/world.js, city/worldmap.js, city/mode.js). The
     island had none, so pressing PLAY on the disaster game froze behind a bar
     with one segment and no idea how far along it was. On a desktop that is
     three seconds of vagueness. On the phone this build is FOR, it is the
     first thing the player ever sees.

     Six checkpoints at the boundaries that actually cost time. The meter
     weights each one by how long it took last time ON THIS DEVICE, so the
     second launch on the player's phone is accurate about the player's phone
     rather than about the machine this was written on. */
  /* ONE ISLAND, ANY NUMBER OF COPIES (2026-10-22). The builder below is a
     generator: every `yield` is a seam where a streamed build may hand the
     frame back (world/archipelago.js runs it a few milliseconds a frame), and
     CBZ.buildDisasterArena runs it to the end in one go, which is the build it
     always was. ISL (all optional; none = the disaster island, byte for byte):
       cx, cz, R     where the island stands and how big it is
       seed, style   island_plan.js's placement salt and district style
       airstrip      true: the reclaimed runway off the east coast
       sea           an ocean Mesh this island SHARES (the archipelago's one
                     sea): no own ocean, no far coast, no islets, a shelf that
                     falls to the abyssal plain on every side
       id            a name for tools
       land          its own geography: which mountain (world/island_landforms.js),
                     hills, coast, lagoon, shelf, sand, rock, turf and paint
     The FIRST yield hands out the island as pure data before any mesh exists
     ({phase: "terrain", ground function, plan, colours}) — what the
     archipelago's far silhouettes are drawn from without building anything. */
  function* islandSteps(ISL) {
    ISL = ISL || {};
    let __dn = 0;      // the seam counter (a yield every few loop turns)
    const S = CBZ.SURV.arena;
    const cx = ISL.cx != null ? ISL.cx : S.cx, cz = ISL.cz != null ? ISL.cz : S.cz, R = ISL.R || S.radius;
    const SHARED = !!ISL.sea;
    // this island's own geography (world/archipelago_map.js `land`: its
    // mountain, sand, rock, turf, shelf, lagoon, paint). None = as always.
    const LAND = ISL.land || {};
    // the game mode this copy belongs to (its lift verbs and camera lids ask it)
    const WORLD = ISL.world || "survival";
    _s = (ISL.seed | 0) ? (20240531 ^ Math.imul(ISL.seed | 0, 0x9e3779b1)) & 0x7fffffff : 20240531;
    // this island's own descriptor and live rigs (CBZ.islandActivate publishes
    // them to the module-level names the shared queries and ticks read)
    let arena = null;
    let shoreRig = null, shoreFacts = null, kelpRig = null;
    let arena_meanY = function () { return -0.8; };

    const root = new THREE.Group();
    // a streamed copy builds out of sight: its owner shows it when it is whole
    if (ISL.hidden) root.visible = false;
    const mat = CBZ.mat;

    /* ---- THE PLAN (world/island_plan.js) --------------------------------
       The island is laid out as a town before a single mesh is made: the
       plain, the ghaut, the harbour, the streets, every lot and what stands
       on it, every parked car, every moored boat. This file builds what the
       plan says. The facade registry is read first because the plan decides
       which grammar each lot wears (by district and storey range). */
    const facadeIds = CBZ.facadeList
      ? CBZ.facadeList().map(function (f) { return f.id; }).sort() : [];
    const facTall = {}, facLow = {};
    for (const id of facadeIds) {
      const def = CBZ.facadeDef && CBZ.facadeDef(id);
      if (!def) continue;
      if (def.minStoreys > 0) facTall[id] = def.minStoreys;
      if (def.maxStoreys && def.maxStoreys !== Infinity) facLow[id] = def.maxStoreys;
    }
    // (a streamed copy lays its plan out in steps too)
    const planCfg = { cx: cx, cz: cz, R: R, facades: facadeIds, tall: facTall, low: facLow,
      seed: ISL.seed, style: ISL.style, airstrip: !!ISL.airstrip, id: ISL.id || null, land: ISL.land || null,
      // an archipelago island's lots each have a use (the plan's assignUses);
      // the disaster island's plan stays exactly as it was
      venues: WORLD === "archipelago" };
    const PLAN = !CBZ.islandPlan ? null
      : (CBZ.islandPlan.makeSteps ? yield* CBZ.islandPlan.makeSteps(planCfg) : CBZ.islandPlan.make(planCfg));

    // pull addBox results into the arena group (keeps world transform; root @ origin)
    function box(x, y, z, w, h, d, color, opts) {
      const m = CBZ.addBox(x, y, z, w, h, d, color, opts);
      root.add(m);
      return m;
    }

    /* ---- THE ISLAND'S SKIN: one shared detail-texture law -------------------
       The ground was flat hexes — 0x53a84e grass, 0xe6d49a sand, 0x33363d
       asphalt — and because this pipeline treats a hex as LINEAR and grades
       it bright, the grass photographed near-white mint and the beach cream.
       Now every ground surface is (a) a VERTEX COLOUR that is the real linear
       albedo of the thing, varied across the island by low-frequency noise
       (lush, olive and sun-dried grass; dry, damp and wet sand), times (b)
       one of world/textures_surface.js's tiling colour maps, NORMALISED to
       average 1.0 (material.color = 1 / the map's mean linear colour), so the
       map adds grain — blades, sand ripples, aggregate — without moving the
       colour the vertex authored. UVs are world metres / tile, so a tile is
       the same size on the grass, the hills and the volcano. With textures
       off (tier 0), surfaceMaps answers null, the colour stays white and the
       vertex colours alone are still the right island. */
    const h01g = CBZ.hash01 || function () { return 0.5; };
    /* (a direct-mapped memo of lattice CELLS: neighbouring vertices of the
       land grid, the beach ring and the volcano ask the same cell's four
       corners over and over, twelve squirrel rounds each time. A slot keeps
       the last cell it saw and its corners: the same values, asked once.
       Per build, so a changed world seed can never answer from it.) */
    const VN = 8192, vnIx = new Int32Array(VN), vnIz = new Int32Array(VN), vnS = new Int32Array(VN), vnOk = new Uint8Array(VN);
    const vnC = new Float64Array(VN * 4);
    function vnoise(x, z, cell, salt) {
      const gx = x / cell, gz = z / cell, ix = Math.floor(gx), iz = Math.floor(gz);
      const fx = gx - ix, fz = gz - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
      let a, b, c, d;
      const ok = ix === (ix | 0) && iz === (iz | 0);
      const slot = ok ? (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(salt | 0, 83492791)) & (VN - 1) : 0;
      if (ok && vnOk[slot] && vnIx[slot] === ix && vnIz[slot] === iz && vnS[slot] === (salt | 0)) {
        const q = slot * 4; a = vnC[q]; b = vnC[q + 1]; c = vnC[q + 2]; d = vnC[q + 3];
      } else {
        a = h01g(ix, iz, salt); b = h01g(ix + 1, iz, salt); c = h01g(ix, iz + 1, salt); d = h01g(ix + 1, iz + 1, salt);
        if (ok && salt === (salt | 0)) { vnOk[slot] = 1; vnIx[slot] = ix; vnIz[slot] = iz; vnS[slot] = salt; const q = slot * 4; vnC[q] = a; vnC[q + 1] = b; vnC[q + 2] = c; vnC[q + 3] = d; }
      }
      return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    }
    function fbm2(x, z, cell, salt) {
      return vnoise(x, z, cell, salt) * 0.6 + vnoise(x, z, cell * 0.43, salt + 7) * 0.28 + vnoise(x, z, cell * 0.17, salt + 13) * 0.12;
    }
    // (the session's: every island skins with the same shared maps, and a
    // map's mean is a read of its whole canvas)
    const _mapMean = MAP_MEAN;
    function mapMean(tex) {
      if (_mapMean.has(tex)) return _mapMean.get(tex);
      let out = [1, 1, 1];
      try {
        const img = tex.image, N = img.width;
        const d = img.getContext("2d").getImageData(0, 0, N, N).data;
        const s2l = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4 * 7) { r += s2l(d[i]); g += s2l(d[i + 1]); b += s2l(d[i + 2]); n++; }
        out = [r / n, g / n, b / n];
      } catch (e) { /* headless: no canvas pixels — leave the map un-normalised */ }
      // (a canvas already handed to the GPU and let go is 1x1: not its colour)
      if (!(tex.image && tex.image.width <= 1)) _mapMean.set(tex, out);
      return out;
    }
    // a Lambert that wears `surface`'s colour map, normalised to mean 1
    function skinMat(surface, extra) {
      const m = new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff, vertexColors: true }, extra || {}));
      const maps = CBZ.surfaceMaps ? CBZ.surfaceMaps(surface, { repeat: 1 }) : null;
      if (maps && maps.map) {
        m.map = maps.map;
        const mean = mapMean(maps.map);
        m.color.setRGB(1 / Math.max(0.02, mean[0]), 1 / Math.max(0.02, mean[1]), 1 / Math.max(0.02, mean[2]));
      }
      return m;
    }
    // world-metre planar UVs for a geometry already in world XZ (+ offset)
    function worldUV(g, tile, ox, oz, toWorld) {
      const p = g.attributes.position, uv = new Float32Array(p.count * 2);
      const w = { x: 0, z: 0 };
      for (let i = 0; i < p.count; i++) {
        toWorld(p, i, w);
        uv[i * 2] = (w.x + ox) / tile; uv[i * 2 + 1] = (w.z + oz) / tile;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    function* worldUVSteps(g, tile, ox, oz, toWorld) {
      const p = g.attributes.position, uv = new Float32Array(p.count * 2);
      const w = { x: 0, z: 0 };
      for (let i = 0; i < p.count; i++) {
        if ((i & 4095) === 4095 && late()) yield 0;
        toWorld(p, i, w);
        uv[i * 2] = (w.x + ox) / tile; uv[i * 2 + 1] = (w.z + oz) / tile;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    /* THE GRASS, as a linear albedo at a world point. Tropical turf: a deep
       lush green, olive patches, and a few sun-dried straw patches, over a
       fine mottle. Shared by the plain, the hills and the volcano's skirt, so
       the three never disagree at a seam. `edge` 0..1 blends toward the sandy
       fringe where the grass gives out onto the beach. */
    const TURF = LAND.turf || {}, SAND_C = LAND.sand || [0.40, 0.325, 0.205];
    const GR_LUSH = TURF.lush || [0.040, 0.085, 0.020], GR_OLIVE = TURF.olive || [0.062, 0.085, 0.024], GR_DRY = TURF.dry || [0.120, 0.108, 0.045];
    // (the fringe is the turf and this island's own sand)
    const GR_SANDY = LAND.sand ? [0.03 + SAND_C[0] * 0.42, 0.05 + SAND_C[1] * 0.42, 0.012 + SAND_C[2] * 0.42] : [0.150, 0.125, 0.070];
    const WCUT = PLAN && PLAN.waterCut || null;      // a lagoon's bed (island_plan.js), or null
    function grassColorAt(x, z, out) {
      const olive = fbm2(x, z, 38, 0x6a01);
      const dry = Math.max(0, Math.min(1, (fbm2(x + 71, z - 13, 29, 0x6a02) - 0.58) * 4.2));
      const mott = 0.84 + 0.32 * vnoise(x, z, 2.3, 0x6a03);
      const o = Math.max(0, Math.min(1, (olive - 0.35) * 2.2));
      for (let k = 0; k < 3; k++) {
        let v = GR_LUSH[k] + (GR_OLIVE[k] - GR_LUSH[k]) * o;
        v += (GR_DRY[k] - v) * dry * 0.85;
        out[k] = v * mott;
      }
      const dist = CD(x, z);
      const e = Math.max(0, Math.min(1, (dist - (R - 7)) / 7));
      if (e > 0) { const s = e * e * (3 - 2 * e); for (let k = 0; k < 3; k++) out[k] += (GR_SANDY[k] * mott - out[k]) * s * 0.85; }
      if (WCUT) {
        // the lagoon's beach: turf gives out over a metre of rise, then sand
        const w = WCUT(x, z);
        if (w < 1.6) {
          const q = Math.max(0, Math.min(1, (1.6 - w) / 1.0)), s = q * q * (3 - 2 * q), wet = w < OCEAN_Y + 0.25 ? 0.72 : 1;
          for (let k = 0; k < 3; k++) out[k] += (SAND_C[k] * wet * (0.92 + 0.16 * mott - 0.08) - out[k]) * s;
        }
      }
      return out;
    }
    const GRASS_TILE = 3.2;
    /* THE TILE WAS A CHECKERBOARD (one 3.2 m repeat of a clumpy map is a grid
       you can count from a boat). The fix that lived here, a second rotated
       read of the same map, is now the shared ground material
       (world/textures_surface.js CBZ.groundSkin), which the Gang Life
       backcountry wears too: grass / soil / sand / stone detail by what the
       vertex colour is, anti-tiled, normalised to mean 1. The island keeps
       its full map chroma and a half-strength patch mottle over its own. */
    const grassMat = CBZ.groundSkin
      ? CBZ.groundSkin({ name: "survival-grass", tile: { grass: GRASS_TILE }, chroma: 1, mottle: 0.5, far: 300, sandY: [-0.4, -0.05] })
      : skinMat("grass");
    grassMat.name = "survival-grass";

    // ---- hills / mountain (the high-ground height field) ----
    // hills[0] is the volcano; the plan puts it north-west of the town with
    // its breach facing the harbour (the old island stood it dead centre)
    const hills = PLAN
      ? PLAN.hills.map(function (h) { const o = { x: h.x, z: h.z, r: h.r, peak: h.peak }; if (h.form) o.form = h.form; return o; })
      : [
        { x: cx, z: cz, r: 36, peak: 30 },
        { x: cx - 52, z: cz - 30, r: 20, peak: 9 },
        { x: cx + 48, z: cz + 40, r: 22, peak: 11 },
        { x: cx + 40, z: cz - 48, r: 16, peak: 7 },
      ];
    /* ---- THE VOLCANO IS THE MOUNTAIN, NOT A CONE WITH LAVA ON IT --------
       hills[0] is the island's refuge AND the thing that erupts. ONE function,
       volcanoHeightAt, is read by BOTH the mesh below and CBZ.floorAt (via
       groundHeightAt), so the walkable field is the drawn surface to the
       millimetre — crater, breach and barrancos included.

       2026-09-27, OWNER: "when a volcano looks dumb". Photographed from the
       town the old field was a smooth brown BELL: peak * t^1.3 is so close to
       a straight cone that the flanks read as one slope, the rim was a perfect
       circle at one height (a pudding lip), and +-1.15 m of sine corrugation
       on a 64-sector grid under Gouraud shading was invisible past 40 m. What
       makes a stratovolcano read from 150 m, in the order the eye takes it:

         THE PROFILE. Concave, and markedly so: peak * t^1.65 — about 58 deg
         just under the rim, 30 deg at mid flank, a long ~10 deg apron into the
         island plate. Mayon, Fuji and Agua are all this curve (the log
         profile of a pile of ejecta that steepens toward its source). The
         summit is 30 m now (was 26): the mountain is the island's landmark
         and it stood shorter than the town's mid-rise towers.

         THE RIM. Not one height. Three slow harmonics give it a skyline
         (+-1 m), and a BREACH — one sector where the crater wall failed —
         drops it ~2.2 m and carries on down the flank as the biggest valley
         on the mountain. That notch is the single strongest "crater" cue in a
         silhouette. The notch floor stays above the crater floor, so the
         crater is still a bowl (and still far above any tsunami surge).

         THE BARRANCOS. Radial valleys are V-shaped and narrow, ridges between
         them broad and rounded. So the corrugation is ASYMMETRIC: the negative
         lobe is raised to a power (deep, tight valleys), the positive lobe is
         flattened (broad interfluves), +-2.3 m at their deepest, born right
         under the rim and fading to nothing at the base — the island plate
         still meets the skirt flush and nothing outside r = 36 moves. A finer
         31st harmonic cuts rills into the steep upper cone. lavaFlow's fall
         line hunts the lowest probe, so the flows now come down IN these.

       Deterministic: the only randomness is CBZ.hash01 off the mountain's
       own fixed centre, so the island stays byte-identical per seed. */
    const VOL = hills[0];
    VOL.volcano = true;
    // (hills[0] is the island's mountain. On an island whose map row says so
    // it is another kind of mountain altogether: world/island_landforms.js)
    const FORMS = CBZ.islandForms || null;
    const MF = FORMS && VOL.form && VOL.form !== "volcano" ? VOL.form : null;
    if (MF) VOL.face = PLAN.volcano.breachA;
    /* THE COAST IS NOT A CIRCLE (world/island_plan.js coastR / coastDist):
       every radial law below (the beach, the shelf, the grass edge) reads
       CD, the distance as the coast sees it, and a ring drawn in those units
       is placed with COUT. With no plan they are the plain distance. */
    const CD = PLAN && PLAN.coastDist ? PLAN.coastDist : function (x, z) { return Math.hypot(x - cx, z - cz); };
    const CR = PLAN && PLAN.coastR ? PLAN.coastR : function () { return R; };
    const COUT = PLAN && PLAN.coastOut ? PLAN.coastOut : function (e) { return e; };
    /* THE OUTLYING HILLS were linear cones on a round footprint (a crease
       ring where each one came out of the plain, a disc of different light
       round it). Now a hill stands ON the plain: a rounded crown, flanks
       that ease out into the plain with no crease, a footprint that is not
       a circle (inside the plan's circle, which keeps lots off it) and a
       few spurs down its sides. hillRise(hl, x, z) is metres over the
       plain; the walked ground and the drawn mesh both read it. */
    for (const hl of hills) {
      if (hl.volcano) continue;
      if (hl.form && FORMS) { const own = hl; hl.reach = function (a) { return FORMS.reach(own, a); }; continue; }
      const s1 = h01g(hl.x, hl.z, 0x4a11) * 6.28, s2 = h01g(hl.z, hl.x, 0x4a12) * 6.28, s3 = h01g(hl.x + 3, hl.z, 0x4a13) * 6.28;
      hl.reach = function (a) {
        const m = 0.5 + 0.5 * (0.62 * Math.sin(2 * a + s1) + 0.38 * Math.sin(3 * a + s2));
        return hl.r * (0.7 + 0.3 * m);
      };
      hl.spur = function (a) { return 1 + 0.08 * Math.sin(5 * a + s3) + 0.05 * Math.sin(8 * a + s1); };
    }
    function hillRise(hl, x, z) {
      const dx = x - hl.x, dz = z - hl.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d >= hl.r) return 0;
      if (hl.form && FORMS) return FORMS.height(hl, d, Math.atan2(dz, dx));
      const a = Math.atan2(dz, dx), rr = hl.reach(a);
      if (d >= rr) return 0;
      const u = 1 - d / rr, s = u * u * (3 - 2 * u);
      return hl.peak * Math.pow(s, 1.1) * (1 + (hl.spur(a) - 1) * u);
    }
    /* Every crater and gully number below was authored on the r 36 / 30 m
       cone; the cone is r 82 / 62 m on the twice-size island, so they scale
       with it (VK) and the mountain keeps its proportions. */
    const VK = VOL.r / 36;
    const VOL_RIM = 6.2 * VK;               // crater rim radius (m)
    const VOL_BOWL = 3.6 * VK;              // crater floor, metres below the nominal rim
    const VOL_FLANK = VOL.r - VOL_RIM;      // horizontal run, rim -> base
    const VOL_GULLY = 2.3 * VK;             // barranco depth at its deepest (m)
    const VOL_POW = 1.65;                   // profile concavity
    const VOL_BREACH_D = 2.2 * VK;          // how far the breached sector drops
    const _vh = CBZ.hash01 || function (a, b, s) { return ((s * 0.618034) % 1 + 1) % 1; };
    const VOL_P1 = _vh(VOL.x, VOL.z, 0x5601) * 6.2831853;
    const VOL_P2 = _vh(VOL.x, VOL.z, 0x5602) * 6.2831853;
    const VOL_P3 = _vh(VOL.x, VOL.z, 0x5603) * 6.2831853;
    const VOL_P4 = _vh(VOL.x, VOL.z, 0x5608) * 6.2831853;
    // the breach faces the town side the island is usually seen from
    // (-x / +z, away from the sun), wobbled per seed so it is not ruled
    const VOL_BREACH_A = (PLAN ? PLAN.volcano.breachA : 2.45) + (_vh(VOL.x, VOL.z, 0x5609) - 0.5) * 0.3;
    VOL.rim = VOL_RIM; VOL.bowl = VOL_BOWL; VOL.breach = VOL_BREACH_A;
    function angDiff(a, b) {
      let d = (a - b) % 6.2831853;
      if (d > 3.14159265) d -= 6.2831853; else if (d < -3.14159265) d += 6.2831853;
      return d;
    }
    // the rim's own skyline, in metres about VOL.peak (the notch included)
    function volcanoRimAt(ang) {
      const db = angDiff(ang, VOL_BREACH_A) / 0.34;
      return (0.55 * Math.sin(2 * ang + VOL_P3) + 0.32 * Math.sin(3 * ang + VOL_P4)
        + 0.16 * Math.sin(7 * ang + VOL_P1)) * VK
        - VOL_BREACH_D * Math.exp(-db * db);
    }
    // the gully ENVELOPE: nil at the rim and the base, deepest a third down
    function volcanoGully(d) {
      if (d <= VOL_RIM || d >= VOL.r) return 0;
      const u = (d - VOL_RIM) / VOL_FLANK;      // 0 at the rim, 1 at the base
      return Math.sin(3.14159265 * Math.pow(u, 0.62));
    }
    // the SIGNED corrugation, -1 (valley floor) .. ~+0.45 (ridge crown)
    function volcanoLobe(d, ang) {
      const drift = 0.32 * Math.sin(d * 0.085 / VK);
      const c = 0.62 * Math.sin(12 * ang + VOL_P1 + drift)
              + 0.38 * Math.sin(7 * ang + VOL_P2 - drift * 1.7);
      return c < 0 ? -Math.pow(-c, 1.9) : 0.45 * Math.pow(c, 0.75);
    }
    function volcanoHeightAt(d, ang) {
      if (d >= VOL.r) return 0;
      const rimY = VOL.peak + volcanoRimAt(ang);
      if (d <= VOL_RIM) {
        // the crater: flat-ish floor, steep inner wall up to the ragged rim
        const u = d / VOL_RIM;
        const floorY = VOL.peak - VOL_BOWL;
        return floorY + (rimY - floorY) * Math.pow(u, 2.4);
      }
      const t = (VOL.r - d) / VOL_FLANK;        // 1 at the rim, 0 at the base
      const env = volcanoGully(d);
      // fine rills on the steep upper cone only
      const rill = 0.35 * VK * Math.sin(31 * ang + VOL_P2 * 3 + d * 0.2 / VK) * env * t;
      const h = rimY * Math.pow(t, VOL_POW)
        + env * (VOL_GULLY * volcanoLobe(d, ang) + rill);
      return h > 0 ? h : 0;
    }
    // the island's mountain, whichever it is: walked and drawn
    function massifHeightAt(d, ang) { return MF ? FORMS.height(VOL, d, ang) : volcanoHeightAt(d, ang); }
    /* ---- SURV_SEABED — THE ISLAND GETS A BOTTOM ---------------------------
       This function used to `return h` — 0 everywhere outside the four cones,
       out to infinity — and CBZ.floorAt (modes/survival.js) is wired straight
       to it. Mean sea is -0.8, so the walkable floor sat 0.8 m ABOVE the sea
       and you walked out onto the ocean and kept going. Worse, everything that
       asks "is there water here" is defined off this height, so the answer
       offshore was NO and city/swim.js — un-gated for survival, fully wired,
       measured idle at `sinkRate 0.85, breathSec 28, swimming false` — could
       never once be entered. The island's headline event is a tsunami and the
       island had no water to swim in.

       THE MODEL IS THE CITY'S, NOT A NEW ONE. city/swim.js's cityBedDepthAt
       synthesises the coastal shelf analytically: signed distance to the shore
       times a slope, capped at a depth. There is no submerged geometry in this
       engine and none is wanted here either. The city's shore field comes from
       waterfield.js because a continent's coast is an arbitrary curve; this
       island's coast is a CIRCLE, so its signed shore distance is one
       Math.hypot and the same shelf falls out for free.

       THE SLOPE IS DELIBERATELY GENTLER THAN THE CITY'S. city/swim.js uses
       1.10 m of depth per metre out and says why: its shore field describes a
       vertical harbour seawall as well as a beach, so a wide synthetic shelf
       would let you "stand" in open water beside a quay. This island has no
       seawalls — it is beach the whole way round — so that constraint does not
       apply and honouring it would give a 1.2 m wade band, i.e. a cliff edge
       with sand painted on it. 0.34 (about 1:3, a real fringing-reef profile)
       puts the swim threshold ~4 m past the waterline: you walk in, the water
       climbs you, and then it has you. DEEP caps the column where the
       underwater treatment has long since faded to black anyway.

       `?cfg_SURV_SEABED=0` restores the flat floor — and the walk-on-water. */
    const OCEAN_Y = -0.8;              // mean sea (the ocean section below explains the sheet)
    // the building palettes (used by the town below and by the terrain phase's
    // lotColor, so a far silhouette wears the colour the real shell will)
    const PALETTE = [0xb3a48e, 0x8a5a4c, 0xd2cabb, 0x8e8a80, 0xb89c7c, 0x7e897d, 0x9e7462, 0xc9bea9];
    const TOWER_PALETTE = [0x5b6b82, 0x6f7e96, 0x8a98ac, 0x49566b, 0x7a6f8c, 0x5e7d86];
    const HOUSE_PALETTE = [0xd8cdb8, 0xc9bea9, 0xb3a48e, 0xe0d6c4, 0x9eb0a2, 0xc8b08c, 0xb7c0c6, 0xd2b49a, 0xa8b89a];
    const VILLA_PALETTE = [0xe4dccb, 0xd8cdb8, 0xcbb89a, 0xe8e2d4, 0xd9c9a8];
    const WORKS_PALETTE = [0x8e8a80, 0x7d7a72, 0x9a948a, 0x6f746f, 0x8a6e5a];
    const KIND_PAL = Object.assign({ house: HOUSE_PALETTE, villa: VILLA_PALETTE, shop: PALETTE, civic: VILLA_PALETTE, hotel: PALETTE,
      works: WORKS_PALETTE, shed: WORKS_PALETTE, market: PALETTE, office: PALETTE, tower: TOWER_PALETTE }, LAND.paint || null);
    const SHELF_SLOPE = 0.34;          // m of depth per m past the shore band
    /* SURV_BEACH_V2 — THE BEACH BECOMES A SHORE, NOT A STRIPE (2026-08-16).
       The old coast was an 8 m flat sand annulus at y=-0.02 whose outer rim
       simply stopped where the shelf began: a ring with sand painted on it.
       V2 widens the band to 26 m and gives it the one thing a beach IS — a
       PROFILE: the flat grass edge, a low wave-built berm at the top of the
       swash, then a foreshore that walks you down THROUGH the waterline and
       keeps falling until the shelf takes over. groundHeightAt and the drawn
       ring read the SAME function, so the bottom you see is the bottom you
       stand on (the doctrine two comments below already enforces for the
       seabed). Sand below the waterline is real wadable foreshore — the
       water climbs you for ~14 m before city/swim.js takes over — a
       fringing beach, not a cliff edge with sand painted on it.
       ?cfg_SURV_BEACH_V2=0 → the old 8 m stripe and shelf, byte for byte. */
    if (CBZ.CONFIG.SURV_BEACH_V2 == null) CBZ.CONFIG.SURV_BEACH_V2 = true;
    const BEACH2 = CBZ.CONFIG.SURV_BEACH_V2 !== false && CBZ.CONFIG.SURV_SEABED !== false;
    const BEACH_W = BEACH2 ? 26 : 8;   // grass edge → shelf handoff
    const SHORE_R = R + BEACH_W;       // where the shelf takes over from the beach
    const FORE_DROP = BEACH2 ? 1.9 : 0; // depth the foreshore has reached by SHORE_R
    /* ---- THE SHELF WAS A SANDBAR ------------------------------------------
       The old profile was ONE straight 0.34 slope capped at 34 m, which meant
       the whole ring a shark-sim player actually swims in — 20 to 60 m off the
       beach — sat under three to twelve metres of water. world/water_
       underwater.js grades the colour of the medium off exactly that number
       (its `basin` term is smoothstep(2, 40, bedDepth)), so the entire game
       was played at basin ~= 0.05: flat pale turquoise, everywhere, at every
       depth. The grade was not broken; it was being fed a sandbar.

       A real fringing shelf does not fall at a constant rate. It has a gentle
       surf-zone ramp, then a distinct break where the slope steepens, then a
       long uniform fall to the shelf edge. So: the first SHELF_KNEE metres past
       the beach keep the ORIGINAL 0.34 exactly (r <= 150 — the near-shore
       profile the shark's shore-blocking is calibrated against is byte-for-byte
       untouched), the slope then eases up to SHELF_DEEP over SHELF_RAMP metres,
       and holds until DEEP.

       Measured off the function below: 30 m offshore = 9.1 m of water (was
       3.7), 60 m = 22 m (was 9.6), and the outer ring bottoms out at 62 m
       around r 241 instead of 34 m — the same cap the city's own shelf uses,
       so `medium()` sees the same range of water column in both worlds. */
    const DEEP = 62;                   // m — the shelf stops falling here (r ~241)
    const SHELF_KNEE = 4;              // m past SHORE_R the original slope holds (r <= 150)
    const SHELF_RAMP = 9;              // m over which the slope eases to its deep value
    const SHELF_DEEP = 0.66;           // m of depth per m out, past the break
    /* ---- THE FAR COAST: THE SEA ENDS IN SAND, NOT IN A FENCE --------------
       OWNER: "the pen should be land and beach like there is on the island,
       real fucking pen." The sea used to end in an invisible navigator wall
       (water_survival.js) — first at radius+150, then pushed to ~3 km, but
       still a wall: the shark stopped in 62 m of open water for no reason a
       player could see. Now the reason is VISIBLE and PHYSICAL: at FAR_WL the
       bed climbs back out of the abyssal plain through the same foreshore
       profile as the island's own beach (1.9 m over 26 m — the exact surf
       slope every species clearance and the ride's grounding law were tuned
       against), crosses a real waterline, and rises into low dunes. A shark
       that swims out far enough runs aground on sand it can see, exactly as
       it does at the island; a big enough surge floods the far beach and
       opens it, exactly as it does the island's.

       Everything below reads this through the ONE height function, so the
       far coast is simultaneously drawn (the bed mesh), walked (ground
       oracle), and navigated (survFloodDepthMeanAt goes to zero there, which
       is what the island mover's shore law runs on) — no second fence to
       keep in step. */
    // (a shared sea has no far coast: the shelf falls to the abyssal plain on
    // every side and the next island is the next coast)
    const FAR_WL = SHARED ? 1e7 : R + 2400;   // the far coast's waterline radius — THE SIZE OF THE SEA
    const FAR_FORE = 26;               // its foreshore width — the island's own
    const FAR_RISE = 0.66;             // underwater climb toward it, mirror of SHELF_DEEP
    const FAR_TOUCH = FAR_FORE + (DEEP - FORE_DROP) / FAR_RISE;  // ~117 m out: where the climb leaves the plain
    const DUNE_H = 7;                  // dune crest height above mean sea
    const DUNE_W = 150;                // m of dry sand from waterline to crest
    // Height at `e` metres SEAWARD of the far waterline (negative e = up the
    // far beach). Slope is continuous through the waterline (0.073 both
    // sides), so the shore reads as one surface, not a crease.
    function farCoastAt(e) {
      if (e > FAR_FORE) return -Math.min(DEEP, FORE_DROP + (e - FAR_FORE) * FAR_RISE);
      if (e >= 0) return -e * (FORE_DROP / FAR_FORE);
      const b = -e;                    // metres inland of the far waterline
      if (b <= FAR_FORE) return b * (FORE_DROP / FAR_FORE);
      const s = Math.min(1, (b - FAR_FORE) / (DUNE_W - FAR_FORE));
      return FORE_DROP + (DUNE_H - FORE_DROP) * (s * s * (3 - 2 * s));
    }
    // Metres of water over the bed `d` metres past SHORE_R. The ramp is the
    // integral of a smoothstep between the two slopes, so the profile is C1 —
    // no visible crease in the drawn bed where the break happens.
    function shelfDepth(d) {
      const flat = FORE_DROP + d * SHELF_SLOPE;
      const u = d - SHELF_KNEE;
      if (u <= 0) return Math.min(flat, DEEP);
      const s = u / SHELF_RAMP;
      const add = s >= 1 ? SHELF_RAMP * 0.5 + (u - SHELF_RAMP)
        : SHELF_RAMP * (s * s * s - s * s * s * s * 0.5);
      return Math.min(flat + (SHELF_DEEP - SHELF_SLOPE) * add, DEEP);
    }
    /* A CORAL ISLAND'S SHELF (LAND.shelf {flat, depth, crest}): a sand flat
       a couple of metres down, `flat` metres wide, then the reef crest where
       the swell breaks, then the drop. Dredged away off the harbour (south)
       so a ship still comes in. Metres of water `d` past SHORE_R, bearing a. */
    const REEF = LAND.shelf || null;
    function reefWeight(a) {
      let g = Math.abs(a - Math.PI / 2) % (Math.PI * 2); if (g > Math.PI) g = Math.PI * 2 - g;
      const t = Math.max(0, Math.min(1, (g - 0.62) / 0.5));
      return t * t * (3 - 2 * t);
    }
    function reefDepth(d, x, z) {
      const F0 = REEF.flat * (1 + 0.16 * Math.sin(3 * Math.atan2(z - cz, x - cx) + 1.1));
      const floor = REEF.depth + 0.5 * (vnoise(x, z, 34, 0x6d01) - 0.5);
      if (d < 12) { const t = d / 12; return FORE_DROP + (floor - FORE_DROP) * t; }
      if (d < F0 - 14) return floor;
      const crest = REEF.crest + 0.7 * vnoise(x, z, 11, 0x6d02);
      if (d < F0) { const t = (d - F0 + 14) / 14; return floor + (crest - floor) * t * t * (3 - 2 * t); }
      if (d < F0 + 9) return crest;
      return Math.min(DEEP, crest + (d - F0 - 9) * 0.85);
    }
    // the whole coast as one function of distance-from-centre: 0 on the grass,
    // berm + foreshore across the beach band, then the linear shelf. Every
    // consumer — physics, the drawn shore ring, the drawn seabed ring — reads
    // THIS, which is what keeps drawn and walked from ever being two surfaces.
    function coastHeightAt(dist) {
      // past the abyssal plain the FAR coast owns the height — including
      // every radius beyond it, so the world's edge is land, never water
      const e = FAR_WL - dist;
      if (e < FAR_TOUCH) return farCoastAt(e);
      const d = dist - SHORE_R;
      if (d > 0) return -shelfDepth(d);
      if (!BEACH2) return 0;
      const b = dist - R;              // metres past the grass edge
      if (b <= 0) return 0;
      const t = b / BEACH_W, s = t * t * (3 - 2 * t);
      // the berm: the low ridge waves build at the top of their own swash —
      // a read on every natural beach, not a wall (0.30 peak, gone mid-beach)
      const k = (b - 4.6) / 2.4;
      return 0.30 * Math.exp(-k * k) - FORE_DROP * s;
    }
    function baseSeabedAt(x, z) {
      const dist = CD(x, z);
      let h = coastHeightAt(dist);
      if (REEF && dist > SHORE_R) {
        const w = reefWeight(Math.atan2(z - cz, x - cx));
        if (w > 0) { const rf = -reefDepth(dist - SHORE_R, x, z); if (rf > h) h += (rf - h) * w; }
      }
      if (WCUT && dist < R + 220) { const c = WCUT(x, z); if (c < h) h = c; }
      /* Dune relief on the far coast's DRY sand only — a perfect circle of
         beach reads as a compass rose. Analytic, deterministic, and ZERO at
         and below the waterline band, so every radial water law stays exact
         (survNavRing measures along +X alone and stays honest). Frequencies
         are low on purpose: at r 2400 the bed mesh samples ~118 m arcs, and
         anything faster than these periods would alias into grid moiré. */
      if (h > 0.4 && dist > FAR_WL - FAR_FORE) {
        const a = Math.atan2(z - cz, x - cx);
        const w = Math.sin(a * 5 + 1.7) * 0.55 + Math.sin(a * 13 + 4.2) * 0.30 +
                  Math.sin(a * 29 + 0.6) * 0.15;
        h += w * Math.min(2.4, (h - 0.4) * 0.6);
      }
      return h;
    }
    /* ---- THE ARCHIPELAGO ---------------------------------------------------
       OWNER: "why even make it a pen and not just make there be more islands
       like main island that just spawn past horizon." The verdict on infinite
       vs finite: FINITE — a match is a seeded 10-minute run and every law in
       this sea (the radial nav envelope, the determinism gate, the disaster
       director, the tools) assumes one measurable world; infinity buys a
       session-based mode nothing and costs a streaming rewrite. But the
       FEELING of islands past the horizon is exactly buyable inside a finite
       sea, because island fog is 380 m: islets scattered across 2.3 km of
       open water genuinely emerge from the fog one after another as you swim,
       which IS the fantasy, endlessly cheaper.

       Eleven islets on their OWN rng stream (the island layout stays
       byte-identical), placed by rejection: 520-1980 m out (the first one
       horizon past the fog, the last with its foot well inside the far
       coast's climb), 290 m clear of each other, and 16 degrees clear of the
       +X ray so survNavRing's envelope line never crosses one. Two grow big
       enough for greenery and palms; the rest are sandbar cays. Each wears
       the SAME 1.9 m / 26 m foreshore as every other beach in this sea, so
       the grounding and beaching laws hold on all of them unchanged. */
    const islets = [];
    (function placeIslets() {
      if (SHARED) return;              // the archipelago's islands ARE the islets
      let s3 = 771177;
      const r3 = () => { s3 = (s3 * 1103515245 + 12345) & 0x7fffffff; return s3 / 0x7fffffff; };
      for (let tries = 0; tries < 700 && islets.length < 11; tries++) {
        const ang = r3() * Math.PI * 2;
        // 520 m in — one horizon past the fog (380 m), so the first cay
        // appears just as the island disappears, and there is a next one
        // in reach the whole way out
        const rr = 520 + r3() * 1460;
        const wantBig = islets.filter((i) => i.big).length < 2 && r3() < 0.3;
        const rw = wantBig ? 85 + r3() * 40 : 26 + r3() * 38;
        if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < 0.28) continue;
        const x = cx + Math.cos(ang) * rr, z = cz + Math.sin(ang) * rr;
        let ok = true;
        for (const o of islets) if (Math.hypot(o.x - x, o.z - z) < o.rw + rw + 290) { ok = false; break; }
        if (!ok) continue;
        islets.push({ x, z, rw, big: wantBig, peak: wantBig ? 5.5 + r3() * 2 : 1.5 + r3() * 1.1 });
      }
    })();
    // an islet's height at `di` metres from its centre: interior dome down
    // through the standard foreshore, then a 0.6 fall to the abyssal plain
    function isletHeightAt(it, di) {
      const b = it.rw - di;              // + inside its waterline
      if (b < 0) {
        const s = -b;
        return s <= FAR_FORE ? -s * (FORE_DROP / FAR_FORE)
                             : -(FORE_DROP + (s - FAR_FORE) * 0.6);
      }
      const fore = Math.min(FAR_FORE, it.rw * 0.45);
      if (b <= fore) return b * (FORE_DROP / FAR_FORE);
      const t = Math.min(1, (b - fore) / Math.max(1, it.rw - fore));
      const lip = fore * (FORE_DROP / FAR_FORE);
      return lip + (it.peak - lip) * (t * t * (3 - 2 * t));
    }
    function isletFieldAt(x, z) {
      let h = -1e9;
      for (let i = 0; i < islets.length; i++) {
        const it = islets[i];
        const dx = x - it.x, dz = z - it.z, reach = it.rw + 132;
        if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
        const v = isletHeightAt(it, Math.hypot(dx, dz));
        if (v > h) h = v;
      }
      return h;
    }
    /* ONE height field, still: physics, the nav depth oracle and the islet
       meshes all read this max. The BIG bed mesh alone draws baseSeabedAt —
       its mid-sea rings run ~50 m and would render a 30 m cay as a four-
       vertex lump, so each islet gets its own fine mesh whose rim tucks
       under the plain (see isletMeshes below). */
    function seabedAt(x, z) {
      const b = baseSeabedAt(x, z);
      const i = isletFieldAt(x, z);
      return i > b ? i : b;
    }
    function groundHeightAt(x, z) {
      let h = 0, rise = 0;
      for (let i = 0; i < hills.length; i++) {
        const hl = hills[i];
        const dx = x - hl.x, dz = z - hl.z;
        const d = Math.hypot(dx, dz);
        if (d >= hl.r) continue;
        // the volcano is a profile with a crater and gullies (its own
        // height); the outlying hills rise over the plain
        if (hl.volcano) { const hh = massifHeightAt(d, Math.atan2(dz, dx)); if (hh > h) h = hh; }
        else { const hr = hillRise(hl, x, z); if (hr > rise) rise = hr; }
      }
      /* THE LAND: inside the grass edge, the plan's plain (climbing ~4 m
         inland, the ghaut cut into it, every lot graded to its pad); past
         it the beach, the shelf and the sea floor. Then whatever was MADE
         over it: the quay, the cargo pier, the breakwater. */
      const inside = CD(x, z) < R;
      if (CBZ.CONFIG.SURV_SEABED === false) {
        if (inside && PLAN) { const l = PLAN.landAt(x, z) + rise; if (l > h) h = l; }
      } else {
        const b = (inside ? (PLAN ? PLAN.landAt(x, z) : 0) : seabedAt(x, z)) + rise;
        h = h > 0 ? Math.max(h, b) : b;
      }
      if (PLAN) { const m = PLAN.madeAt(x, z); if (m > h) h = m; }
      return h;
    }

    // a hill's own colour at d m from its centre on bearing a, y m up it (the
    // forms are painted by their file; the old cones by height, as drawn)
    const _hx = [0, 0], _hk = { noise: vnoise, grass: grassColorAt, rock: LAND.rock || null };
    function hillPaintAt(hl, d, a, y, out) {
      const wx = hl.x + Math.cos(a) * d, wz = hl.z + Math.sin(a) * d;
      if (hl.form && hl.form !== "volcano" && FORMS) return FORMS.paint(hl, d, a, y, wx, wz, _hk, out, _hx);
      grassColorAt(wx, wz, out);
      const T = hl.volcano ? ASH_C : (LAND.rock || HILL_C);
      const u = y / Math.max(1, hl.peak), k = hl.volcano ? Math.max(0, Math.min(1, (u - 0.12) / 0.2)) : Math.max(0, Math.min(1, (u - 0.5) * 2)) * 0.8;
      for (let q = 0; q < 3; q++) out[q] += (T[q] - out[q]) * k;
      if (hl.volcano && u > 0.86) { const r = Math.min(1, (u - 0.86) / 0.1); for (let q = 0; q < 3; q++) out[q] += (RUST_C[q] - out[q]) * r; }
      return out;
    }
    const ASH_C = [0.050, 0.045, 0.040], RUST_C = [0.062, 0.030, 0.020], HILL_C = [0.085, 0.070, 0.050];

    // THE ISLAND AS DATA (see islandSteps): the ground function, the plan and
    // the colours the build paints with, before a single mesh is made
    yield {
      phase: "terrain", id: ISL.id || null, cx: cx, cz: cz, R: R, plan: PLAN, hills: hills,
      groundAt: groundHeightAt, grassColorAt: function (x, z, out) { return grassColorAt(x, z, out || [0, 0, 0]); },
      // what the far form is painted and shaped by (world/archipelago.js)
      sand: SAND_C, rock: LAND.rock || null, hillPaint: function (hl, d, a, y, out) { return hillPaintAt(hl, d, a, y, out); },
      hillY: function (hl, d, a) { return hl.volcano ? massifHeightAt(d, a) : (PLAN ? PLAN.landAt(hl.x + Math.cos(a) * d, hl.z + Math.sin(a) * d) : 0) + hillRise(hl, hl.x + Math.cos(a) * d, hl.z + Math.sin(a) * d); },
      lotColor: function (l) { const pal = KIND_PAL[l.kind] || PALETTE; return pal[(h01g(l.x, l.z, 0x7a1) * pal.length) | 0]; },
      FH: FH, oceanY: OCEAN_Y, root: root,
    };
    CBZ.scene.add(root);
    if (CBZ.bootStep) CBZ.bootStep("island:ground");
    // ---- island ground + ocean ----
    // big ocean plane. Exposed on the descriptor (arena.ocean / arena.oceanY)
    // so the tsunami can pull the whole sea OUT during its warning and surge
    // it back in as the flood — reset() always parks it back at OCEAN_Y.
    /* The displaced sheet is 2 km on a side and FOLLOWS THE CAMERA (see the
       47.9 update below) — the sea runs to a real far coast ~2.4 km out
       (FAR_WL / arena.seaR), so a tile parked on the island's centre would
       run out of water long before the sand does. 2048 covers the longest
       fog draw any island weather asks for (volcano dusk, fogFar 2400: the
       rim sits half-fogged over a drawn seabed, not over void). Where the
       far coast rises above the sea, the land simply occludes the sheet —
       the same way the island always has. */
    const OCEAN_SPAN = 2048;
    const sharedWater = !!(CBZ.waterBuildDisasterGeometry && CBZ.makeDisasterWaterMaterial);
    // a SHARED sea is the archipelago's (world/archipelago.js makes it with
    // CBZ.islandMakeSea, the same sheet as below): this island only reads it
    const oceanGeo = SHARED ? ISL.sea.geometry : (sharedWater ? CBZ.waterBuildDisasterGeometry(OCEAN_SPAN)
      : new THREE.PlaneGeometry(OCEAN_SPAN, OCEAN_SPAN));
    const oceanMat = SHARED ? ISL.sea.material : makeSeaMaterial(sharedWater);
    const ocean = SHARED ? ISL.sea : new THREE.Mesh(oceanGeo, oceanMat);
    const oceanRadial = !!(oceanGeo.userData && oceanGeo.userData.waterDisasterGrid && oceanGeo.userData.waterDisasterGrid.radial);
    if (!SHARED) { dressSea(ocean, sharedWater, oceanRadial, cx, cz, OCEAN_Y); root.add(ocean); }

    /* ---- THE ARENA'S SEA *IS* THE GAME'S SEA (SURV_SHARED_WATER) ----------
       CBZ.waterSurgeSet(m) (world/water_spec.js) is the ONE way water rises in
       this game, and until now the survival island was the one place that did
       not obey it: the tsunami and the flash flood each wrote ocean.position.y
       by hand and then built a SECOND private flood plane on top, so the
       island had two water surfaces and neither of them was the sea.

       Now the ocean plane simply tracks mean sea level plus the live surge,
       every frame, and a disaster's whole job is to move that one number. The
       consequences fall out for free: raising it floods the island (no flood
       sheet to build), CBZ.survSeaHeightAt below answers with the SAME swell
       table the shader displaces by, and city/swim.js can therefore own the
       swimmer here exactly as it does in the city.
       `waveAmp/chopAmp` are mirrored onto the descriptor so the CPU query and
       the GPU displacement can never disagree about how rough the sea is. */
    arenaWave.amp = 0.86; arenaWave.chop = 0.72;
    arena_meanY = function () { return OCEAN_Y + (CBZ.waterSurge ? CBZ.waterSurge() : 0); };
    // 47.9: AFTER the disaster director (28) has set this frame's surge and
    // after swim.js's main pass (45.8) has resolved the swimmer against it,
    // but before the camera (50). Following the surge at 27.85 would have
    // rendered the sea one frame behind the level everything else used — and
    // would have left the mesh a frame high on the tick a tsunami ends.
    /* THE SEA FOLLOWS THE CAMERA. The waves are computed in WORLD space
       (makeDisasterWaterMaterial's vertex stage runs the swell table on
       modelMatrix * position), so translating the mesh never moves a crest —
       but the vertices do slide through the wave field, so the tile snaps to
       its own vertex pitch and the sampling lattice stays put in the world.
       This is what lets a 2 km sheet carry a ~3 km swimmable sea: wherever
       the camera goes, the water under it is real displaced ocean, and the
       rim stays a fog-width away. Reads LAST frame's camera (this runs at
       47.9, the camera moves at 50) — the tile is a kilometre deep on every
       side, so a frame of camera travel is nothing. */
    const oceanGrid = oceanGeo.userData && oceanGeo.userData.waterDisasterGrid;
    const oceanPitch = oceanGrid ? oceanGrid.span / oceanGrid.segments : 16;
    /* THE DRY DISC (water_spec.js uDwDryDisc): the swell under the island
       rose through the plain and the upper beach as flickering stripes. Sink
       the sheet inside the radius where the beach comes down to 0.35 m over
       calm sea, and only while the sea is calm: a flood (surge over half a
       metre) turns it off, because then the water on the island is real. */
    let dryR = R;
    // (measured down the west side when the east coast carries an airstrip:
    // its fill would stretch the disc over open water everywhere else)
    const dryDir = PLAN && PLAN.airstrip ? -1 : 1;
    for (let r = R * 0.6; r < R + 60; r += 0.5) { if (groundHeightAt(cx + dryDir * r, cz) < OCEAN_Y + 0.35) { dryR = r; break; } }
    // (an island with a lagoon has sea inside its coast: no dry disc)
    if (PLAN && PLAN.lagoon) dryR = 0.001;
    const dryU = oceanMat.uniforms && oceanMat.uniforms.uDwDryDisc;
    /* THE SHORE FIELD (WATER V3). The island sea had no idea where the land
       was: no surf line, no turquoise over the sand, no caustics in the
       shallows, and the swell striped up the beach until the dry disc was
       invented to sink it. The same four-channel field the city bakes from
       its coastline is baked here from the island's own ground (depth, not
       distance), a slice per frame while the sea is driven, so it never lands
       on the load path. Covers the island and its shelf; past that the sea is
       open water, which is what it is. */
    if (!SHARED && sharedWater && CBZ.waterBakeField && CBZ.waterSetField) {
      CBZ.waterSetField(ocean, CBZ.waterBakeField({
        cx: cx, cz: cz, half: R + 700, size: 512, seaY: OCEAN_Y,
        groundAt: function (x, z) { return groundHeightAt(x, z); },
      }));
    }
    // (a shared sea is driven by its owner, for whichever island is in force)
    if (!SHARED && CBZ.onUpdate) CBZ.onUpdate(47.9, function () {
      if (!arena || !CBZ.game || !CBZ.islandModeOn(CBZ.game.mode)) return;
      ocean.position.y = arena_meanY();
      if (dryU) {
        const sg = CBZ.waterSurge ? CBZ.waterSurge() : 0;
        dryU.value.set(cx, cz, dryR, 3 * Math.max(0, Math.min(1, 1 - Math.max(0, sg) / 0.5)));
      }
      const cam = CBZ.camera;
      if (cam && !oceanRadial) {
        ocean.position.x = cx + Math.round((cam.position.x - cx) / oceanPitch) * oceanPitch;
        ocean.position.z = cz + Math.round((cam.position.z - cz) / oceanPitch) * oceanPitch;
      }
      if (sharedWater) CBZ.waterDriveDisasterSurface(ocean, arenaWave);
    });

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    // the SEABED shelf under the sea: invisible in normal play (the opaque
    // ocean covers it), revealed as a shocking ring of wet sand when the
    // tsunami recedes the ocean below it — the classic dread beat. Its own
    // rng stream so the island layout stays byte-identical.
    let _s2 = 424243;
    const rng2 = () => { _s2 = (_s2 * 1103515245 + 12345) & 0x7fffffff; return _s2 / 0x7fffffff; };
    /* THE BOTTOM YOU SEE IS THE BOTTOM YOU STOP AT. This was a flat disc at a
       fixed y=-1.35 while groundHeightAt now falls to -34 m, so drawn and
       walked would have been two different surfaces 30 m apart — exactly the
       split city/swim.js's note warns about, and the reason the city publishes
       CBZ.citySeaBedYAt for world/terrain_overhaul.js to draw FROM. Same
       discipline here: a ring with real radial subdivision, every vertex
       displaced to the one height field. RingGeometry (not CircleGeometry,
       which has a single ring of rim vertices and nothing to shape).

       CircleGeometry/RingGeometry are authored in XY and rotated -PI/2 about X,
       which maps local (x, y, z) -> world (x, z, -y). So the vertex's LOCAL Z
       is its world height, and its world XZ comes from local (x, -y). */
    /* ---- THE SEA HAD A FLOOR THE COLOUR OF A BEACH TOWEL ------------------
       What was here: RingGeometry(145 → 290) draped on the height field and
       painted ONE flat MeshLambert 0xcdbb8f, plus fourteen separate circle
       meshes for wet patches. Three faults, all visible in the shipped frames:

         1. It stopped at r = 290 under a 1400 m ocean plane, so every surface
            view out to sea showed water with nothing under it.
         2. A single pale-tan albedo under a sun nothing ever dimmed clipped
            toward WHITE at every depth. The owner's frame of a hammerhead over
            it is a teal shark on a sheet of paper.
         3. Fourteen circles = fourteen draw calls for mottling that a vertex
            colour does for free.

       Now: one mesh, out to R + 500, radially graded on a squared ring
       distribution (fine where a swimmer can reach it, coarse at the horizon),
       with the CITY's own bed ramp ported onto vertex colours — sand → silt →
       shelf teal → abyssal sediment BY WATER COLUMN, which is exactly what
       world/terrain_overhaul.js grades the continent's seabed by. The old wet
       patches survive as low-frequency tone blotches in the same attribute.
       Still one draw call, and thirteen fewer than before. */
    const BED_R0 = SHORE_R - 1;        // shares the shore ring's outer rim exactly
    /* The mesh ends 260 m up the far beach — behind the dune crest, so the
       world's visible edge is dry sand you cannot see past, not a rim of
       floating water. The size of the OCEAN itself is FAR_WL above; this is
       just how much of its far shore gets drawn. */
    const BED_R1 = SHARED ? SHORE_R + 420 : FAR_WL + 260;
    /* RING RADII ARE A LIST, NOT A FORMULA. The old squared distribution was
       right for a bed that only ever got flatter with distance — fine rings
       at the island beach, ~50 m at the horizon. But the far coast puts a
       second beach AT the horizon, and a 26 m foreshore sampled by 50 m
       rings is a shoreline drawn one triangle wide (the drawn waterline
       wandering tens of metres off the walked one — exactly the split the
       header above forbids). So: the squared run covers island beach →
       abyssal plain, then explicit rings pin every breakpoint of the far
       profile — climb start, foreshore, THE WATERLINE ITSELF, beach, dune
       shoulder, crest. */
    const bedRadii = [];
    (function () {
      // (a shared sea: the shelf alone, out to where it has long reached the
      // plain; the archipelago's abyssal floor carries on from there)
      const powEnd = SHARED ? BED_R1 : FAR_WL - FAR_TOUCH - 60;    // where the plain hands over
      const POW_RINGS = SHARED ? 40 : 74;
      for (let i = 0; i <= POW_RINGS; i++)
        bedRadii.push(BED_R0 + (powEnd - BED_R0) * Math.pow(i / POW_RINGS, 1.7));
      if (!SHARED) for (const o of [-117, -84, -55, -34, -26, -18, -10, -4, 0, 5, 12, 20, 26, 42, 66, 96, 132, 180, 260])
        bedRadii.push(FAR_WL + o);
      // (a reef's crest is 9 m wide and its rings 10 m apart: pin it)
      if (REEF) {
        for (let d = 8; d < REEF.flat * 1.16 + 60; d += d < REEF.flat * 0.75 ? 12 : 4) bedRadii.push(SHORE_R + d);
        bedRadii.sort(function (a, b) { return a - b; });
      }
    })();
    const BED_RINGS = bedRadii.length - 1, BED_SECT = 128;
    function bss(e0, e1, x2) { let t = (x2 - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
    yield* (function* seaFloor() {
      const flat = CBZ.CONFIG.SURV_SEABED === false;
      const nv = (BED_RINGS + 1) * (BED_SECT + 1);
      const pos = new Float32Array(nv * 3);
      const col = new Float32Array(nv * 3);
      const idx = [];
      // ref values ported from world/terrain_overhaul.js's C3 bed ramp
      // ...but DARKER than the city's, and deliberately. terrain_overhaul's
      // own note records that its tiles are lit ~1.2x harder than the albedo
      // reads and that a cream value therefore clipped to white; the island's
      // rig is harsher still (survival.js writes sun 1.08 AND hemi 0.98, so a
      // flat bed sees ~2.0x before this wave's dimmer and ~1.25x after). A
      // 0.79-luma sand under that is white however good the ramp is.
      const bedSand = new THREE.Color(0x5d5038), bedSilt = new THREE.Color(0x413a2b);
      if (LAND.sand) {
        // (this island's own sand, held under the luma the rig would clip)
        bedSand.setRGB(SAND_C[0] * 0.27, SAND_C[1] * 0.28, SAND_C[2] * 0.30);
        bedSilt.setRGB(0.02 + SAND_C[0] * 0.09, 0.02 + SAND_C[1] * 0.10, 0.014 + SAND_C[2] * 0.11);
      }
      const bedShelf = new THREE.Color(0x1c303a), bedDeep = new THREE.Color(0x060d15);
      // the far coast's DRY sand, above the waterline: sun-bleached against
      // the submerged ramp, but held under the luma the rig's ~2x lighting
      // would clip (the 0.79-luma lesson above)
      const drySand = new THREE.Color(0x8a7a58);
      const c = new THREE.Color();
      let v = 0;
      for (let i = 0; i <= BED_RINGS; i++) {
        if ((++__dn & 3) === 0) yield 0;
        const rr = bedRadii[i];
        for (let j = 0; j <= BED_SECT; j++) {
          const a = (j / BED_SECT) * Math.PI * 2;
          const ra = COUT(rr, -a);           // (the ring's angle a is -bearing: world z = cz - ly)
          const lx = Math.cos(a) * ra, ly = Math.sin(a) * ra;
          const wx = cx + lx, wz = cz - ly;
          // baseSeabedAt: the far dunes' angular relief must be IN the drawn
          // surface (or drawn and walked split on the far beach) but the
          // islets must NOT be — this grid samples ~50 m mid-sea and would
          // draw them as lumps; they get their own fine meshes below
          const y = flat ? -1.35 : baseSeabedAt(wx, wz);
          pos[v * 3] = lx; pos[v * 3 + 1] = ly; pos[v * 3 + 2] = y;
          // metres of water standing over this vertex — the ONE thing the bed's
          // colour depends on (world/terrain_overhaul.js, refs 3 and 5)
          const column = OCEAN_Y - y;
          c.copy(bedSand).lerp(bedSilt, bss(5, 24, column));
          c.lerp(drySand, bss(0.15, 2.2, -column) * 0.85);   // out of the water → beach
          // a sloping bed should read as a slope: one multiplicative tone
          // fall-off with the column, applied BEFORE the deep lerps so both
          // deep endpoints stay exact
          c.multiplyScalar(1 - bss(1, 20, column) * 0.46);
          c.lerp(bedShelf, bss(10, 30, column));
          c.lerp(bedDeep, bss(20, 50, column));
          // Sand banding + patchiness. Deliberately LOW frequency, from
          // analytic sums rather than a hash: the ring spacing runs 1 m at the
          // beach to 30 m at the horizon, so anything with a period under ~60 m
          // is sampled below Nyquist out there and comes out as a moiré of the
          // grid instead of as sand. (CBZ.hash01 quantises to 0.1 of its input,
          // which at any usable scale here is per-vertex white noise — it looks
          // like static on a 1 m ring and like nothing at all on a 30 m one.)
          // The blotches are what the fourteen deleted "wet patch" circle
          // meshes used to be; the band is a broad sand ripple, faded out past
          // the shelf break where the bed is uniform sediment anyway.
          const blot = (Math.sin(wx * 0.037 + wz * 0.021) * 0.5 + 0.5) * 0.6 +
                       (Math.sin(wx * -0.017 + wz * 0.049 + 1.7) * 0.5 + 0.5) * 0.4;
          const band = 0.05 * Math.sin(rr * 0.11 + a * 3.0) * (1 - bss(14, 34, column));
          const tone = (1 + (blot - 0.5) * 0.26 + band) * (1 - 0.20 * bss(0.66, 0.96, blot));
          let coral = 0;
          if (REEF && column > 0.6 && column < 9) {
            // coral heads: dark brown and olive on the pale flat, solid on the crest
            const n = vnoise(wx, wz, 9, 0x6d03) * 0.6 + vnoise(wx, wz, 3.7, 0x6d04) * 0.4;
            coral = bss(0.56, 0.68, n + (column < 1.8 && rr > SHORE_R + 30 ? 0.25 : 0)) * 0.8;
          }
          col[v * 3] = c.r * tone * (1 - coral) + 0.050 * coral; col[v * 3 + 1] = c.g * tone * (1 - coral) + 0.044 * coral; col[v * 3 + 2] = c.b * tone * (1 - coral) + 0.026 * coral;
          v++;
        }
      }
      const stride = BED_SECT + 1;
      for (let i = 0; i < BED_RINGS; i++) {
        if ((++__dn & 3) === 0) yield 0;
        for (let j = 0; j < BED_SECT; j++) {
          const a = i * stride + j, b = a + 1, d = a + stride, e = d + 1;
          idx.push(a, b, d, b, e, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      yield* vertexNormalsSteps(geo);
      yield* packNormColSteps(geo);
      yield* sphereSteps(geo);
      const bedMat = new THREE.MeshLambertMaterial({
        color: 0xffffff, vertexColors: true, side: THREE.DoubleSide,
      });
      bedMat.name = "survival-seabed";   // never water/ocean/sea (test contract)
      const seabed = new THREE.Mesh(geo, bedMat);
      seabed.rotation.x = -Math.PI / 2; seabed.position.set(cx, 0, cz);
      seabed.receiveShadow = true;
      seabed.userData.terrain = true;    // batch.js / farcull.js keep their hands off
      // sunlight caustics on the sand under the shallows (world/water_spec.js)
      if (CBZ.waterCausticsApply) CBZ.waterCausticsApply(seabed);
      root.add(seabed);
    })();

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    /* ---- THE ARCHIPELAGO'S MESHES: one fine radial patch per islet, all
       merged into ONE draw call. Built straight in world-space XZ (no
       rotated-ring gymnastics), every vertex on isletHeightAt — the same
       function physics maxes in — with explicit rings pinning the foreshore
       and waterline exactly as the far coast's are. The outermost rim is
       forced 0.6 m UNDER the plain the big bed draws, a terrain skirt that
       hides the seam instead of z-fighting it. Underwater the slopes read
       through the translucent sea as pale shallows — which is how you spot
       a cay from a distance, exactly as it should be. */
    (function isletMeshes() {
      if (CBZ.CONFIG.SURV_SEABED === false || !islets.length) return;
      const pos = [], col = [], idx = [];
      const sandWet = new THREE.Color(0x6a5b40), sandDry = new THREE.Color(0x8a7a58);
      const grass = new THREE.Color(0x4f7a33);
      const shelfC = new THREE.Color(0x1c303a), deepC = new THREE.Color(0x060d15);
      const c = new THREE.Color();
      const SECT = 40;
      for (const it of islets) {
        const ringR = [0, it.rw * 0.35, it.rw * 0.62, it.rw * 0.82];
        for (const o of [-8, -3, 0, 4, 10, 17, 26, 45, 75, 132]) {
          const rr = it.rw + o;
          if (rr > ringR[ringR.length - 1] + 1) ringR.push(rr);  // guard keeps small cays monotonic
        }
        const base0 = pos.length / 3;
        for (let i = 0; i < ringR.length; i++) {
          const rim = i === ringR.length - 1;
          for (let j = 0; j <= SECT; j++) {
            const a = (j / SECT) * Math.PI * 2;
            const wx = it.x + Math.cos(a) * ringR[i], wz = it.z + Math.sin(a) * ringR[i];
            let y = isletHeightAt(it, ringR[i]);
            if (rim) y = Math.min(y, baseSeabedAt(wx, wz) - 0.6);
            pos.push(wx - cx, y, wz - cz);
            const column = OCEAN_Y - y;
            c.copy(sandWet).lerp(sandDry, bss(0.15, 1.6, -column));
            if (it.big) c.lerp(grass, bss(1.6, 3.4, y));
            c.multiplyScalar(1 - bss(1, 20, column) * 0.46);
            c.lerp(shelfC, bss(10, 30, column));
            c.lerp(deepC, bss(20, 50, column));
            col.push(c.r, c.g, c.b);
          }
        }
        for (let i = 0; i < ringR.length - 1; i++) {
          for (let j = 0; j < SECT; j++) {
            const a = base0 + i * (SECT + 1) + j, b = a + 1, d = a + SECT + 1, e = d + 1;
            idx.push(a, b, d, b, e, d);
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      {
        const na = geo.attributes.normal.array, ni = new Int8Array(na.length);
        for (let i = 0; i < na.length; i++) ni[i] = Math.round((na[i] < -1 ? -1 : na[i] > 1 ? 1 : na[i]) * 127);
        geo.setAttribute("normal", new THREE.BufferAttribute(ni, 3, true));
        const ca = geo.attributes.color.array, cu = new Uint8Array(ca.length);
        for (let i = 0; i < ca.length; i++) cu[i] = Math.round((ca[i] < 0 ? 0 : ca[i] > 1 ? 1 : ca[i]) * 255);
        geo.setAttribute("color", new THREE.BufferAttribute(cu, 3, true));
      }
      geo.computeBoundingSphere();
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
      mat.name = "survival-islets";      // never water/ocean/sea (test contract)
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      mesh.userData.terrain = true;
      if (CBZ.waterCausticsApply) CBZ.waterCausticsApply(mesh);
      root.add(mesh);
    })();

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    /* ---- DRESSING: THIS IS A SEA FLOOR, NOT A GRADIENT --------------------
       Two draw calls total, both built once, both deterministic (CBZ.hash01 and
       the private rng2 stream, so the island's seeded layout is untouched).

       ROCKS: one InstancedMesh of a flat-shaded icosahedron, squashed and
       rotated per instance, sunk a third of its height into the bed. r128's
       fragment shader only applies vColor under USE_COLOR, so the per-instance
       colour needs BOTH instanceColor and a (white) vertex-colour attribute —
       instanceColor alone compiles and then does nothing.
       KELP: one merged mesh of tapered double-sided ribbons in the 3-13 m band,
       which is exactly the water a shark-sim player swims in. It sways, but
       only while the camera is actually under water — see the tick below. */
    yield* (function* seaDressing() {
      if (CBZ.CONFIG.SURV_SEABED === false) return;
      const bedY = (x, z) => groundHeightAt(x, z);

      // ---- rocks ----------------------------------------------------------
      // SIZED BY THE QUALITY KNOB, not by a magic constant (the house rule).
      // The density matters more than it looks: the medium's view distance
      // down here is ~21 m, so a 21 m disc of floor is all a swimmer ever
      // sees at once — about 1,400 m2. The first pass scattered 120 rocks
      // over the whole 210,000 m2 shelf, which is 0.8 rocks in view. One
      // rock is indistinguishable from none.
      const ROCKS = Math.round(CBZ.qScale ? CBZ.qScale(190, 560) : 460);
      const rockGeo = new THREE.IcosahedronGeometry(1, 0);
      const rc = new Float32Array(rockGeo.attributes.position.count * 3).fill(1);
      rockGeo.setAttribute("color", new THREE.BufferAttribute(rc, 3));
      // no flatShading: r128's Lambert is Gouraud and warns about the property.
      // IcosahedronGeometry is non-indexed with per-face normals already, so
      // the facets are there for free.
      const rockMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
      rockMat.name = "survival-seabed-rock";
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
      const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion();
      const ee = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
      // DARK, and much darker than the number looks. The renderer is linear with
      // an ACES curve and an sRGB encode on the way out, and that pair lifts a
      // linear 0.34 to roughly 200/255 on screen — so an albedo that reads
      // "dark grey" in a hex picker photographs as pale concrete. Measured: a
      // 0x565045 boulder came out (197,185,170) against a sand bed it is
      // supposed to be darker than.
      const rockHi = new THREE.Color(0x2b2823), rockLo = new THREE.Color(0x080d12);
      const rcol = new THREE.Color();
      for (let i = 0; i < ROCKS; i++) {
        if ((++__dn & 3) === 0) yield 0;
        const a = rng2() * Math.PI * 2;
        // biased inward: most rocks where the player can actually see them
        const t = rng2();
        const rr = COUT(SHORE_R + 6 + t * t * 150, a);
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        const y = bedY(x, z);
        const s = 0.34 + rng2() * rng2() * 1.7;
        sc.set(s * (0.8 + rng2() * 0.6), s * (0.42 + rng2() * 0.45), s * (0.8 + rng2() * 0.6));
        ee.set(rng2() * 3.1, rng2() * 6.28, rng2() * 3.1);
        qq.setFromEuler(ee);
        if (y > OCEAN_Y - 0.4) sc.set(0, 0, 0);          // (a rock of the sea bed: the quay and the piers are ground too, and seven stood on the quay)
        pv.set(x, y + sc.y * 0.24, z);
        m4.compose(pv, qq, sc);
        rocks.setMatrixAt(i, m4);
        const column = OCEAN_Y - y;
        rcol.copy(rockHi).lerp(rockLo, bss(4, 40, column))
          .multiplyScalar(0.82 + rng2() * 0.34);
        rocks.setColorAt(i, rcol);
      }
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.castShadow = false; rocks.receiveShadow = false;
      rocks.userData.terrain = true;
      root.add(rocks);

      // ---- kelp -----------------------------------------------------------
      // A CLUMP, NOT A STRAP. One blade per holdfast came out as a single
      // half-metre rubber band standing in open water; kelp reads as kelp
      // because several narrow blades rise from one point and fan apart. So:
      // CLUMPS holdfasts, BLADES narrow ribbons each, every ribbon SEGS+1 rows
      // of 2 vertices, tapering and bowing. Merged by hand into flat arrays —
      // no BufferGeometryUtils round trip for a shape this regular, and the
      // flat arrays are what the sway below writes into.
      const CLUMPS = Math.round(CBZ.qScale ? CBZ.qScale(60, 165) : 140), BLADES = 3, SEGS = 5;
      const STRANDS = CLUMPS * BLADES;
      const rows = SEGS + 1, vpS = rows * 2;
      const nv = STRANDS * vpS;
      const kp = new Float32Array(nv * 3);
      const kc = new Float32Array(nv * 3);
      const kbase = new Float32Array(nv * 3);
      const klean = new Float32Array(nv);      // 0 at the holdfast, 1 at the tip
      const kph = new Float32Array(nv);        // per-strand phase
      const kidx = [];
      const kelpLit = new THREE.Color(0x25331a), kelpDim = new THREE.Color(0x0e170f);   // same encode note as the rocks
      const kcol = new THREE.Color();
      let kv = 0, placed = 0;
      for (let s = 0; s < CLUMPS * 8 && placed < CLUMPS; s++) {
        if ((++__dn & 3) === 0) yield 0;
        const a = rng2() * Math.PI * 2;
        const rr = COUT(SHORE_R + 2 + rng2() * 34, a);
        const hx = cx + Math.cos(a) * rr, hz = cz + Math.sin(a) * rr;
        const hy = bedY(hx, hz);
        const column = OCEAN_Y - hy;
        if (column < 2.2 || column > 16) continue;   // kelp is a shallow-shelf plant
        placed++;
        const phase = rng2() * 6.28;
        for (let bl = 0; bl < BLADES; bl++) {
          // each blade starts a few centimetres off the holdfast and leans its
          // own way, so the clump fans instead of stacking on one line
          const sp = rng2() * 6.28, spr = rng2() * 0.45;
          const x = hx + Math.cos(sp) * spr, z = hz + Math.sin(sp) * spr;
          const y = bedY(x, z);
          // never taller than the water it stands in, or a blade pokes through
          // the surface and reads as a stick floating in the sea
          const H = Math.min(column * 0.86, 2.4 + rng2() * 4.6);
          const w0 = 0.09 + rng2() * 0.10;
          const lean = rng2() * 6.28, leanR = 0.24 + rng2() * 0.42;
          const twist = a + rng2() * 3.1;
          const cs = Math.cos(twist), sn = Math.sin(twist);
          const base0 = kv;
          for (let r2 = 0; r2 < rows; r2++) {
            const f = r2 / SEGS;
            const w = w0 * (1 - f * 0.62);
            const ly = y + H * f;
            // the blade bows away from vertical as it rises
            const bx = Math.cos(lean) * leanR * H * f * f;
            const bz = Math.sin(lean) * leanR * H * f * f;
            for (let e = 0; e < 2; e++) {
              const o = (e ? w : -w);
              const px = x + bx + cs * o, pz = z + bz + sn * o;
              kp[kv * 3] = px; kp[kv * 3 + 1] = ly; kp[kv * 3 + 2] = pz;
              kbase[kv * 3] = px; kbase[kv * 3 + 1] = ly; kbase[kv * 3 + 2] = pz;
              klean[kv] = f * f; kph[kv] = phase + bl * 0.7;
              kcol.copy(kelpDim).lerp(kelpLit, f * 0.55 + 0.25)
                .multiplyScalar(0.7 + rng2() * 0.5);
              kc[kv * 3] = kcol.r; kc[kv * 3 + 1] = kcol.g; kc[kv * 3 + 2] = kcol.b;
              kv++;
            }
          }
          for (let r2 = 0; r2 < SEGS; r2++) {
            const q = base0 + r2 * 2;
            kidx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
          }
        }
      }
      if (placed) {
        const kgeo = new THREE.BufferGeometry();
        kgeo.setAttribute("position", new THREE.BufferAttribute(kp.subarray(0, kv * 3), 3));
        kgeo.setAttribute("color", new THREE.BufferAttribute(kc.subarray(0, kv * 3), 3));
        kgeo.setIndex(kidx);
        yield* vertexNormalsSteps(kgeo);
        yield* sphereSteps(kgeo);
        const kmat = new THREE.MeshLambertMaterial({
          color: 0xffffff, vertexColors: true, side: THREE.DoubleSide,
        });
        kmat.name = "survival-seabed-kelp";
        const kelp = new THREE.Mesh(kgeo, kmat);
        kelp.frustumCulled = true;
        kelp.userData.dynamic = true;      // never batch-merge a mesh we rewrite
        root.add(kelp);
        kelpRig = {
          attr: kgeo.getAttribute("position"), base: kbase, lean: klean, ph: kph, n: kv,
        };
      }
    })();

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    // the island disc (grass) with a sandy beach ring. Flag off: the old flat
    // 8 m stripe. Flag on: the ring is DRAPED over coastHeightAt — the berm,
    // the foreshore, the walk into the water — with vertex colours that carry
    // the read (mottled dry sand, a damp band, dark wet sand) and a LIVE
    // waterline: the tick at 47.95 below wets every vertex the sea currently
    // reaches and dries it slowly after, so a tsunami drawdown strands a huge
    // ring of visibly WET sand — the dread beat, on the beach itself.
    if (!BEACH2) {
      const beach = new THREE.Mesh(new THREE.CircleGeometry(SHORE_R, 64),
        new THREE.MeshLambertMaterial({ color: 0xe6d49a }));
      beach.rotation.x = -Math.PI / 2; beach.position.set(cx, -0.02, cz);
      beach.receiveShadow = true; root.add(beach);
    } else yield* (function* shoreRing() {
      /* R-3 (tucked 3 m under the grass disc, 3 cm down so the grass wins the
         overlap) out to SHORE_R-1, which is exactly the seabed ring's inner
         rim — SAME 96 theta segments, so the two meshes share their boundary
         vertices and the handoff has no seam and no overlap.
         CircleGeometry/RingGeometry local→world after rotateX(-PI/2):
         (x, y, z) → (x, z, -y), so local z IS world height (mesh sits at y 0)
         and world radius is hypot(local x, local y). */
      const shoreGeo = new THREE.RingGeometry(R - 3, SHORE_R - 1, Math.max(96, Math.round(R * 1.1)), 20);
      const sp = shoreGeo.attributes.position, sa = sp.array, vn = sp.count;
      const cols = new Float32Array(vn * 3);   // live colour (base × wetness)
      const base = new Float32Array(vn * 3);   // authored colour, never mutated
      const vh = new Float32Array(vn);         // vertex height (the profile)
      const vth = new Float32Array(vn);        // vertex theta (alongshore phase)
      const vwx = new Float32Array(vn), vwz = new Float32Array(vn);
      // DRY is the sand's real linear albedo (the normalised sand map adds
      // ripples and grain on top); BED stays the seabed mesh's own tone so
      // the shared outer rim is seamless in colour.
      const DRY = new THREE.Color().setRGB(SAND_C[0], SAND_C[1], SAND_C[2]), BED = new THREE.Color(0xcdbb8f);
      if (LAND.sand) BED.setRGB(SAND_C[0] * 0.95, SAND_C[1] * 0.98, SAND_C[2]);
      const c = new THREE.Color();
      for (let i = 0; i < vn; i++) {
        if ((i & 15) === 15 && late()) yield 0;
        let lx = sa[i * 3], ly = sa[i * 3 + 1];
        const dist = Math.hypot(lx, ly);
        let h = dist <= R ? -0.03 : coastHeightAt(dist);
        // (the ring is authored in coast units: out to the coast's own radius)
        { const out = COUT(dist, Math.atan2(-ly, lx)) / Math.max(1e-6, dist); lx *= out; ly *= out; sa[i * 3] = lx; sa[i * 3 + 1] = ly; }
        if (WCUT) h = Math.min(h, WCUT(cx + lx, cz - ly) - (dist <= R ? 0.03 : 0));     // the lagoon's channel
        sa[i * 3 + 2] = h;
        vh[i] = h; vth[i] = Math.atan2(ly, lx);
        vwx[i] = cx + lx; vwz[i] = cz - ly;     // world XZ (ring authored in XY, rotated -PI/2 about X)
        // dry sand, mottled: per-vertex grain (position hash — no rng draw,
        // the island build stream stays byte-identical) over a broad warm/cool
        // drift, blending into the seabed's own tone at the outer rim so the
        // shared edge is invisible in colour as well as in position.
        const wx = cx + lx, wz = cz - ly;
        const grain = 1 + ((CBZ.hash01 ? CBZ.hash01(wx * 1.7, wz * 1.7, 0xb31c) : 0.5) - 0.5) * 0.11;
        const drift = 1 + 0.05 * Math.sin(vth[i] * 7 + dist * 0.31) + (fbm2(wx, wz, 14, 0xb31d) - 0.5) * 0.22;
        // the damp band: sand the swash reached recently stays darker for a
        // metre above the live waterline (the live tick darkens the rest)
        const damp = 1 - 0.25 * (1 - ss(OCEAN_Y + 0.1, OCEAN_Y + 0.6, h));
        c.copy(DRY).multiplyScalar(damp).lerp(BED, ss(SHORE_R - 5, SHORE_R - 1, dist)).multiplyScalar(grain * drift);
        base[i * 3] = c.r; base[i * 3 + 1] = c.g; base[i * 3 + 2] = c.b;
      }
      function ss(e0, e1, x2) { let t = (x2 - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
      sp.needsUpdate = true;
      shoreGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      yield* vertexNormalsSteps(shoreGeo);
      yield* sphereSteps(shoreGeo);
      yield* worldUVSteps(shoreGeo, 2.6, cx, cz, function (pp, i, w) { w.x = pp.getX(i); w.z = -pp.getY(i); });
      const shoreMat = CBZ.groundSkin
        ? CBZ.groundSkin({ name: "survival-beach-shore", tile: { sand: 2.6 }, chroma: 1, mottle: 0.5, far: 300, sandY: [1.2, 2.4] })
        : skinMat("sand");
      shoreMat.name = "survival-beach-shore";     // no water/ocean/sea in the name (test contract)
      const shore = new THREE.Mesh(shoreGeo, shoreMat);
      shore.rotation.x = -Math.PI / 2; shore.position.set(cx, 0, cz);
      shore.receiveShadow = true;
      shore.userData.coat = true;                 // it is the ground; blizzards coat it
      shore.userData.dynamic = true;              // never batch-merge a mesh we repaint
      root.add(shore);
      shoreRig = { attr: shoreGeo.getAttribute("color"), base, h: vh, th: vth, x: vwx, z: vwz, wet: new Float32Array(vn), n: vn };
      // start honest: everything the sea covers right now is wet
      for (let i = 0; i < vn; i++) {
        const w = vh[i] < OCEAN_Y + 0.12 ? 1 : 0;
        shoreRig.wet[i] = w;
        const q = i * 3, dk = 1 - 0.45 * w;
        cols[q] = base[q] * dk; cols[q + 1] = base[q + 1] * dk; cols[q + 2] = base[q + 2] * dk;
      }
      shoreRig.attr.needsUpdate = true;
    })();
    // the shore numbers the before/after tool reads — measured off the SAME
    // functions the physics uses, at rest sea level, so they cannot lie
    (function facts() {
      let water = -1, swim = -1;
      for (let b = 0; b <= 80; b += 0.25) {     // no hill reaches past R, so the coast IS the ground here
        const gh = coastHeightAt(R + b);
        if (water < 0 && gh <= OCEAN_Y) water = b;
        if (swim < 0 && OCEAN_Y - gh >= 1.35) { swim = b; break; }
      }
      shoreFacts = {
        beachBandM: +(BEACH_W).toFixed(2),
        drySandM: +(water < 0 ? BEACH_W : water).toFixed(2),
        wadeM: +((swim > 0 && water >= 0) ? swim - water : 0).toFixed(2),
        wetLive: shoreRig ? 1 : 0,
      };
    })();
    yield 0;   // (a seam: a streamed build may hand the frame back here)
    /* THE LAND. It was a flat polar disc at y 0; the island now has a plain
       that climbs ~4 m inland, a ghaut cut through it and every lot graded
       to its pad, so the land is a 2.5 m grid draped on the SAME function
       physics stands on (groundHeightAt's land term, the plan's landAt):
       drawn and walked are one surface. Grid vertices outside the grass edge
       are pulled onto it at height 0 (the beach ring tucks under there), so
       the rim is a circle, not a staircase. Grass by grassColorAt; the
       ghaut's bed and banks are bare scree and boulder gravel, graded in by
       how deep the cut is. The hills and the volcano are their own meshes
       standing on it. */
    // (a generator: the 2.5 m grid is ~37k vertices, laid 24 rows a step)
    const islandGeo = yield* (function* () {
      // (out to the furthest headland: the coast is R plus its headland term)
      let RM = R;
      for (let k = 0; k < 360; k++) RM = Math.max(RM, CR(k / 360 * Math.PI * 2));
      RM = Math.ceil(RM + 3);
      const STEP = 2.5, N = Math.ceil(2 * RM / STEP);
      const nv = (N + 1) * (N + 1);
      const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), inR = new Uint8Array(nv);
      const c3 = [0, 0, 0];
      const BED = [0.085, 0.074, 0.060], STONE = [0.120, 0.112, 0.100];
      for (let j = 0; j <= N; j++) { for (let i = 0; i <= N; i++) {
        if ((i & 15) === 15 && late()) yield 0;
        const k = j * (N + 1) + i;
        let x = cx - RM + i * STEP, z = cz - RM + j * STEP;
        const dx = x - cx, dz = z - cz, d = Math.sqrt(dx * dx + dz * dz);
        let y = 0;
        const inLand = CD(x, z) < R;
        if (!inLand) { const cr = d > 1e-6 ? CR(Math.atan2(dz, dx)) / d : 0; x = cx + dx * cr; z = cz + dz * cr; if (WCUT) y = Math.min(0, WCUT(x, z)); }
        else { inR[k] = 1; y = PLAN ? PLAN.landAt(x, z) : 0; }
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        grassColorAt(x, z, c3);
        if (PLAN && inLand) {
          const cut = PLAN.plainBaseAt(x, z) - PLAN.plainAt(x, z);
          if (cut > 0.05) {
            const g = Math.max(0, Math.min(1, cut / 1.4));
            const st = vnoise(x, z, 1.7, 0x6c01), base = st > 0.62 ? STONE : BED;
            const m = 0.85 + 0.3 * vnoise(x, z, 0.9, 0x6c02);
            for (let q = 0; q < 3; q++) c3[q] += (base[q] * m - c3[q]) * g;
          }
        }
        col[k * 3] = c3[0]; col[k * 3 + 1] = c3[1]; col[k * 3 + 2] = c3[2];
      } }
      const idx = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (i === 0 && late()) yield 0;
        const a = j * (N + 1) + i, b2 = a + 1, c = a + N + 1, e = c + 1;
        if (!(inR[a] || inR[b2] || inR[c] || inR[e])) continue;
        idx.push(a, c, b2, b2, c, e);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setIndex(yield* indexSteps(idx));
      yield* vertexNormalsSteps(g);
      yield* packNormColSteps(g);
      yield* sphereSteps(g);
      yield* worldUVSteps(g, GRASS_TILE, 0, 0, function (pp, i, w) { w.x = pp.getX(i); w.z = pp.getZ(i); });
      return g;
    })();
    const island = new THREE.Mesh(islandGeo, grassMat);
    island.name = "survival-land";
    island.receiveShadow = true; root.add(island);

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    if (CBZ.bootStep) CBZ.bootStep("island:mountains");
    // ---- mountains as cones sitting on the floor ----
    /* EVERY ONE OF THESE IS TERRAIN, SO EVERY ONE OF THEM TAKES SNOW.
       systems/weather.js's coat scan qualifies a surface by BOUNDING RADIUS
       (COAT_MIN_R = 34 m), which is the right instinct in a city full of small
       props and the wrong answer here: the three outlying hills are r 16-22
       with peaks of 7-11, so their bounding spheres come out at 16-23 m and
       every one of them failed the bar. Measured during a blizzard: the island
       plate went white, the central refuge cone (r 36 → 38 m) went white, and
       three green hills sat in the middle of it. `userData.coat` is that file's
       author opt-in — the twin of its `noCoat` opt-out — and it says the one
       thing a size test cannot work out on its own: this is the ground. */
    /* THE THREE OUTLYING HILLS. They were 6-sided ConeGeometry — hexagonal
       party hats, and not even the surface you walked on: groundHeightAt
       says these are ROUND linear cones, peak * (1 - d/r). This mesh is that
       function drawn (48 sectors, 14 rings, a skirt ring buried just under
       the plain), in the plain's own grass so the hill grows out of the
       island, with the crown worn thin to bare soil and rock where the turf
       would really give out. */
    const HILL_ROCK = LAND.rock || HILL_C;
    for (const hl of hills) {
      if (hl.volcano) continue;   // the mountain builds itself, below
      const FR = hl.form && FORMS ? FORMS.rings(hl) : null;
      const SEC = FR ? FORMS.sectors(hl) : 48, RINGS = FR ? FR.length : 14;
      const VC = 1 + (RINGS + 1) * SEC;
      const pos = new Float32Array(VC * 3), col = new Float32Array(VC * 3), c3 = [0, 0, 0];
      function put(o, lx, ly, lz) {
        const wx = hl.x + lx, wz = hl.z + lz;
        const base = PLAN ? PLAN.landAt(wx, wz) : 0;
        pos[o] = lx; pos[o + 1] = base + ly; pos[o + 2] = lz;
        if (FR) { hillPaintAt(hl, Math.hypot(lx, lz), Math.atan2(lz, lx), ly, c3); col[o] = c3[0]; col[o + 1] = c3[1]; col[o + 2] = c3[2]; return; }
        grassColorAt(wx, wz, c3);
        const u = ly / hl.peak;                           // 0 foot .. 1 crown
        const bare = Math.max(0, Math.min(1, (u - 0.55 + (vnoise(wx, wz, 3.1, 0x6b01) - 0.5) * 0.35) * 2.4));
        for (let k = 0; k < 3; k++) col[o + k] = c3[k] + (HILL_ROCK[k] * (0.8 + 0.4 * vnoise(wx, wz, 1.3, 0x6b02)) - c3[k]) * bare * 0.8;
      }
      put(0, 0, hillRise(hl, hl.x, hl.z), 0);
      for (let k = 1; k <= RINGS + 1; k++) {
        yield 0;
        const skirt = k === RINGS + 1;
        for (let s = 0; s < SEC; s++) {
          const ang = (s / SEC) * Math.PI * 2;
          // (rings follow the footprint: k/RINGS of the way to its own edge)
          const rr = hl.reach(ang), d = skirt ? rr + 0.6 : FR ? rr * FR[k - 1] : rr * (k / RINGS) * (k === RINGS ? 0.999 : 1);
          const lx = Math.cos(ang) * d, lz = Math.sin(ang) * d;
          const y = skirt ? -0.3 : hillRise(hl, hl.x + lx, hl.z + lz);
          put((1 + (k - 1) * SEC + s) * 3, lx, y, lz);
        }
      }
      const idx = [];
      const vi = function (k, s) { return 1 + (k - 1) * SEC + (s % SEC); };
      for (let s = 0; s < SEC; s++) idx.push(0, vi(1, s + 1), vi(1, s));
      for (let k = 1; k <= RINGS; k++) for (let s = 0; s < SEC; s++) {
        const a = vi(k, s), b = vi(k, s + 1), c = vi(k + 1, s + 1), e = vi(k + 1, s);
        idx.push(a, c, e, a, b, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      yield* vertexNormalsSteps(geo);
      yield* packNormColSteps(geo);
      yield* worldUVSteps(geo, GRASS_TILE, hl.x, hl.z, function (pp, i, w) { w.x = pp.getX(i); w.z = pp.getZ(i); });
      const cone = new THREE.Mesh(geo, grassMat);
      cone.position.set(hl.x, 0, hl.z);
      cone.castShadow = true; cone.receiveShadow = true;
      cone.userData.coat = true;
      root.add(cone);
      yield 0;
    }

    /* ---- THE VOLCANO MESH — the height field, drawn --------------------
       One polar grid, 128 sectors by 36 rings, and EVERY vertex is placed by
       volcanoHeightAt. There is no second opinion about where the mountain
       is: what you see is the surface you walk on, crater, breach and
       barrancos included. 128 sectors (was 64) because a V-shaped barranco
       is a third of a 30-degree period, and two vertices across a valley is
       a crease, not a valley. Rings pack toward the rim, where the profile
       bends hardest.

       THE SKIN IS PER PIXEL. It was Lambert (lit per VERTEX in r128) with
       the dirt map: a smooth brown gradient that Gouraud shading ironed flat,
       so the gullies and the texture vanished past forty metres and the cone
       read as a bell. Now it is a MeshStandardMaterial whose vertex colour is
       the geology (oxidised red scoria at the rim, black-grey tephra on the
       cone, fresh dark deposits in the valley floors and paler weathered
       ridges, the island's own turf climbing the lower flank up a ragged line)
       and whose fragment shader adds, in world space around the vent:
         - RADIAL STREAKS: ash and scree run straight down a cone, so the
           albedo and the relief are stretched along the fall line (the one
           texture cue that says "this pile came out of that hole");
         - SCORIA GRAIN: two octaves of clinker at 0.2-0.6 m;
         - a RELIEF NORMAL from both, so the streaks catch the sun;
         - hollow occlusion on the valley floors (sky light only);
         - the plain's own grass map where the turf is, so the skirt and the
           island plate are the same lawn.
       Every detail term fades with distance so the far cone does not fizz.
       Colours are LINEAR albedos (see the linear-hex trap): basalt really is
       this dark. The last ring is pushed out past the footprint and DOWN
       below y=0, buried under the island plate so the base has no seam. */
    yield 0;   // (a seam: a streamed build may hand the frame back here)
    const VOL_FUMAROLES = [];
    yield* (function* buildVolcano() {
      // (another kind of mountain has its own rings, as fractions of its
      // footprint at each bearing: island_landforms.js)
      const MR = MF ? FORMS.rings(VOL) : null;
      const SEC = MR ? FORMS.sectors(VOL) : 128, CR = 8, FR = 27;
      const RINGS = MR ? MR.length + 1 : CR + FR + 1;                 // last one is the buried skirt
      const ringR = new Float32Array(RINGS + 1);
      if (!MR) {
        for (let k = 1; k <= CR; k++) ringR[k] = VOL_RIM * Math.pow(k / CR, 0.8);
        for (let k = 1; k <= FR; k++) ringR[CR + k] = VOL_RIM + VOL_FLANK * Math.pow(k / FR, 1.18);
        ringR[RINGS] = VOL.r + 0.9;
      }

      const VC = 1 + RINGS * SEC;
      const pos = new Float32Array(VC * 3);
      const col = new Float32Array(VC * 3);
      const aux = new Float32Array(VC * 2);      // x turf weight, y hollow

      // linear albedos down the cone: u 0 = rim, 1 = base
      const RAMP = [
        [0.00, [0.050, 0.024, 0.016]],           // oxidised scoria on the lip
        [0.10, [0.034, 0.030, 0.028]],           // black-grey tephra
        [0.40, [0.052, 0.047, 0.041]],
        [0.70, [0.078, 0.066, 0.049]],           // weathered, browning
        [1.00, [0.090, 0.080, 0.050]],
      ];
      const CRATER_C = [0.020, 0.017, 0.015];
      const SULPHUR = [0.200, 0.160, 0.030];
      const h01 = CBZ.hash01 || function () { return 0.5; };
      function cl01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
      function smooth(e0, e1, v) { const t = cl01((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }
      const _g3 = [0, 0, 0];

      /* THE FUMAROLES: two steaming vents, one on the inner crater wall and
         one just outside the rim. Their ground wears a sulphur stain, and
         world/volcanofx.js's V.fumarole breathes a wisp off each at rest. */
      if (!MF) for (let k = 0; k < 2; k++) {
        if ((++__dn & 3) === 0) yield 0;
        const a = VOL_BREACH_A + 2.2 + k * 1.9 + (h01(VOL.x, VOL.z, 0x560a + k) - 0.5) * 0.6;
        const d = k === 0 ? VOL_RIM * 0.72 : VOL_RIM + 1.6;
        const fx = VOL.x + Math.cos(a) * d, fz = VOL.z + Math.sin(a) * d;
        VOL_FUMAROLES.push({ x: fx, z: fz, y: volcanoHeightAt(d, a), a: a, d: d });
      }
      VOL.fumaroles = VOL_FUMAROLES;

      function paint(d, ang, y, o, ax) {
        const wx = VOL.x + Math.cos(ang) * d, wz = VOL.z + Math.sin(ang) * d;
        if (MF) { FORMS.paint(VOL, d, ang, y, wx, wz, _hk, o, ax); return; }
        let sul = 0;
        for (let f = 0; f < VOL_FUMAROLES.length; f++) {
          const F = VOL_FUMAROLES[f];
          const q = Math.hypot(wx - F.x, wz - F.z) / 2.4;
          sul = Math.max(sul, Math.exp(-q * q) * (0.7 + 0.3 * vnoise(wx, wz, 0.9, 0x560c)));
        }
        ax[0] = 0; ax[1] = 0;
        if (d <= VOL_RIM) {
          // the crater: dark all the way, darkest at the floor
          const f = cl01(d / VOL_RIM);
          for (let k = 0; k < 3; k++) o[k] = CRATER_C[k] + (RAMP[0][1][k] - CRATER_C[k]) * f * f;
          ax[1] = 0.6 * (1 - f);
        } else {
          const u = cl01((d - VOL_RIM) / VOL_FLANK);
          let i = 0;
          while (i < RAMP.length - 2 && u > RAMP[i + 1][0]) i++;
          const f = cl01((u - RAMP[i][0]) / (RAMP[i + 1][0] - RAMP[i][0]));
          const env = volcanoGully(d);
          const lobe = volcanoLobe(d, ang);              // -1 valley .. +0.45 ridge
          const valley = env * Math.max(0, -lobe);
          const ridge = env * Math.max(0, lobe) / 0.45;
          // valleys carry the freshest, darkest deposits; ridges weather pale
          const k2 = (1 - 0.34 * valley + 0.2 * ridge)
            * (1 + (h01(wx, wz, 0x5604) - 0.5) * 0.14 + (vnoise(wx, wz, 4.5, 0x5606) - 0.5) * 0.26);
          for (let k = 0; k < 3; k++) o[k] = (RAMP[i][1][k] + (RAMP[i + 1][1][k] - RAMP[i][1][k]) * f) * Math.max(0.5, k2);
          ax[1] = valley;
          // the turf line: higher up the old ridges, low in the live valleys
          const line = 0.66 - 0.16 * ridge + 0.14 * valley + (fbm2(wx, wz, 9, 0x5607) - 0.5) * 0.26;
          const g = smooth(line, line + 0.13, u);
          if (g > 0) {
            grassColorAt(wx, wz, _g3);
            for (let k = 0; k < 3; k++) o[k] += (_g3[k] - o[k]) * g;
            ax[0] = g;
          }
        }
        if (sul > 0.02) for (let k = 0; k < 3; k++) o[k] += (SULPHUR[k] - o[k]) * sul * (1 - ax[0]);
      }

      const _a = [0, 0, 0], _x = [0, 0];
      pos[1] = massifHeightAt(0, 0);
      paint(0, 0, pos[1], _a, _x);
      col[0] = _a[0]; col[1] = _a[1]; col[2] = _a[2]; aux[0] = _x[0]; aux[1] = _x[1];
      for (let k = 1; k <= RINGS; k++) {
        if ((++__dn & 3) === 0) yield 0;
        const skirt = k === RINGS;
        for (let s = 0; s < SEC; s++) {
          if ((s & 7) === 7 && late()) yield 0;
          const ang = (s / SEC) * Math.PI * 2;
          const vi0 = 1 + (k - 1) * SEC + s, o = vi0 * 3;
          const d = MR ? FORMS.reach(VOL, ang) * (skirt ? 1 : MR[k - 1]) + (skirt ? 0.9 : 0) : ringR[k];
          const y = skirt ? -0.55 : massifHeightAt(d, ang);
          pos[o] = Math.cos(ang) * d; pos[o + 1] = y; pos[o + 2] = Math.sin(ang) * d;
          paint(skirt ? (MR ? d - 1 : VOL.r) : d, ang, y, _a, _x);
          col[o] = _a[0]; col[o + 1] = _a[1]; col[o + 2] = _a[2];
          aux[vi0 * 2] = _x[0]; aux[vi0 * 2 + 1] = _x[1];
        }
      }

      const idx = new Uint16Array((SEC + (RINGS - 1) * SEC * 2) * 3);
      let n = 0;
      const vi = function (k, s) { return 1 + (k - 1) * SEC + (s % SEC); };
      for (let s = 0; s < SEC; s++) {           // the fan over the crater floor
        idx[n++] = 0; idx[n++] = vi(1, s + 1); idx[n++] = vi(1, s);
      }
      for (let k = 1; k < RINGS; k++) {
        if ((++__dn & 3) === 0) yield 0;
        for (let s = 0; s < SEC; s++) {
          const a = vi(k, s), b = vi(k, s + 1), c = vi(k + 1, s + 1), e = vi(k + 1, s);
          idx[n++] = a; idx[n++] = c; idx[n++] = e;
          idx[n++] = a; idx[n++] = b; idx[n++] = c;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setAttribute("aVol", new THREE.BufferAttribute(aux, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      yield* vertexNormalsSteps(geo);
      yield* packNormColSteps(geo);

      const volMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: 0.94, metalness: 0,
        envMapIntensity: 0.3,
      });
      volMat.name = "survival-volcano";
      const gm = CBZ.surfaceMaps ? CBZ.surfaceMaps("grass", { repeat: 1 }) : null;
      const grassTex = gm && gm.map ? gm.map : null;
      const gMean = grassTex ? mapMean(grassTex) : [1, 1, 1];
      const uGrass = { value: grassTex };
      const uGrassK = { value: new THREE.Vector3(1 / Math.max(0.02, gMean[0]), 1 / Math.max(0.02, gMean[1]), 1 / Math.max(0.02, gMean[2])) };
      const uVolC = { value: new THREE.Vector2(VOL.x, VOL.z) };
      volMat.onBeforeCompile = function (sh) {
        const vs = sh.vertexShader, fs0 = sh.fragmentShader;
        if (vs.indexOf("#include <project_vertex>") < 0 || fs0.indexOf("#include <color_fragment>") < 0 ||
            fs0.indexOf("#include <normal_fragment_maps>") < 0) return;
        sh.uniforms.uVolC = uVolC;
        sh.uniforms.uVolGrass = uGrass;
        sh.uniforms.uVolGrassK = uGrassK;
        sh.vertexShader = vs
          .replace("#include <common>", "#include <common>\nattribute vec2 aVol;\nvarying vec2 vVol;\nvarying vec3 vVolW;\nvarying vec3 vVolN;")
          .replace("#include <project_vertex>", "#include <project_vertex>\n" +
            "vVol = aVol;\nvVolW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvVolN = normalize(mat3(modelMatrix) * objectNormal);");
        let fs = fs0.replace("#include <common>", "#include <common>\n" +
          "varying vec2 vVol;\nvarying vec3 vVolW;\nvarying vec3 vVolN;\n" +
          "uniform vec2 uVolC;\nuniform sampler2D uVolGrass;\nuniform vec3 uVolGrassK;\n" +
          "float volH(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }\n" +
          "float volN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n" +
          "  return mix(mix(volH(i), volH(i + vec2(1.0, 0.0)), f.x), mix(volH(i + vec2(0.0, 1.0)), volH(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
          // relief: radial streaks (long down the fall line, tight across it)
          // plus isotropic clinker grain; `fine` fades the grain with distance
          "float volRelief(vec2 xz, float fine){\n" +
          "  vec2 q = xz - uVolC; float r = length(q); float a = atan(q.y, q.x);\n" +
          "  float st = volN(vec2(a * 26.0, r * 0.16)) * 0.62 + volN(vec2(a * 71.0, r * 0.42)) * 0.38;\n" +
          "  float gr = volN(xz * 1.9) * 0.6 + volN(xz * 5.1 + 7.3) * 0.4;\n" +
          "  return st * 0.75 + gr * 0.45 * fine; }\n" +
          "float volFine = 1.0; float volMid = 1.0; vec2 volG = vec2(0.0);");
        fs = fs.replace("#include <color_fragment>", "#include <color_fragment>\n{\n" +
          "  float dd = length(vViewPosition);\n" +
          "  volFine = 1.0 - smoothstep(25.0, 90.0, dd);\n" +
          "  volMid = 1.0 - smoothstep(120.0, 420.0, dd);\n" +
          "  float veg = clamp(vVol.x, 0.0, 1.0);\n" +
          "  float e = max(0.12, dd * 0.0022);\n" +
          "  float h0 = volRelief(vVolW.xz, volFine);\n" +
          "  volG = vec2(volRelief(vVolW.xz + vec2(e, 0.0), volFine) - h0, volRelief(vVolW.xz + vec2(0.0, e), volFine) - h0) / e;\n" +
          "  float rockMod = mix(1.0, 0.62 + 0.62 * h0, volMid);\n" +
          "  vec3 gT = texture2D(uVolGrass, vVolW.xz / " + GRASS_TILE.toFixed(3) + ").rgb;\n" +
          "  gT = gT * uVolGrassK;\n" +   // the grass map is sRGB-tagged: three r187 decodes it in the GPU
          "  vec3 vegMod = " + (grassTex ? "gT" : "vec3(1.0)") + ";\n" +
          "  diffuseColor.rgb *= mix(vec3(rockMod), vegMod, veg);\n" +
          "}");
        fs = fs.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{\n" +
          "  float amp = 0.55 * volMid * (1.0 - 0.7 * clamp(vVol.x, 0.0, 1.0));\n" +
          "  vec3 nP = normalize(vVolN + vec3(-volG.x, 0.0, -volG.y) * amp);\n" +
          "  normal = normalize(normal + mat3(viewMatrix) * (nP - vVolN));\n" +
          "}");
        if (fs.indexOf("#include <aomap_fragment>") >= 0) {
          fs = fs.replace("#include <aomap_fragment>", "#include <aomap_fragment>\n" +
            "reflectedLight.indirectDiffuse *= 1.0 - 0.45 * clamp(vVol.y, 0.0, 1.0);");
        }
        sh.fragmentShader = fs;
      };
      volMat.customProgramCacheKey = function () { return "cbzVolcanoSkin1|" + (grassTex ? 1 : 0); };
      if (CBZ.gfxRegisterPbr) CBZ.gfxRegisterPbr(volMat);
      const mtn = new THREE.Mesh(geo, volMat);
      mtn.name = "survival-volcano";
      mtn.position.set(VOL.x, 0, VOL.z);
      mtn.castShadow = true; mtn.receiveShadow = true;
      mtn.userData.coat = true;       // blizzards and ash still lay on the ground
      root.add(mtn);
    })();

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    /* AT REST THE MOUNTAIN BREATHES. A faint steam wisp off each fumarole —
       world/volcanofx.js's V.fumarole, one instanced draw — built lazily on
       the first island frame (volcanofx loads after this file) and ticked
       here, so no disaster has to own it. It fades itself out while an
       eruption column is standing and back in after. */
    let volSteam = null;
    CBZ.onUpdate(29.5, function (dt) {
      if (!root.visible || !CBZ.islandModeOn || !CBZ.islandModeOn(CBZ.game.mode)) return;
      if (!VOL_FUMAROLES.length) return;
      if (!volSteam) {
        const VF = CBZ.volcanoFx;
        if (!VF || !VF.fumarole) return;
        volSteam = VF.fumarole({ vents: VOL_FUMAROLES, parent: root, salt: 0x5611 });
      }
      volSteam.update(dt);
    });

    // ============================================================
    // ENTERABLE BUILDINGS
    // Each is one bgroup (positioned at the building, so collapse can
    // pivot/sink the whole thing). Pieces are placed in LOCAL coords; the
    // matching world-space collider/platform records are pushed globally
    // and tracked on the descriptor so collapse can yank them (and reset
    // can restore them). Walls are height-gated colliders; floors, stair
    // treads and the roof are walkable platforms.
    // ============================================================
    const fragile = [];
    const cars = [];
    const elevators = [];   // moving tower lifts (animated each frame)
    // Real wall materials: limestone render, red brick, lime-washed render,
    // grey stone, ochre plaster, sage paint, terracotta, cream. (The old list
    // was sky blue, pink, mint and canary, and every grammar that lets the
    // host wall show wore it.) Still eight, so the rng stream and the town
    // plan are exactly what they were.
    // (PALETTE is declared with the other palettes, above the terrain phase)

    // ---- SHATTERABLE GLASS -------------------------------------------------
    // Every window pane is registered here so a quake/blast can burst it: the
    // pane hides and a few glass shards rain down. One shared translucent
    // material (cool tinted reflectiony look) keeps it cheap. allGlass holds
    // {mesh,x,y,z,span,shattered}; a building also keeps its own list so its
    // collapse blows out exactly its windows.
    const allGlass = [];
    /* The loose panes (the showroom's display glass) are the same glass as
       the facades': clear, a faint tint, a Fresnel mirror at a glancing angle.
       They were a half-opaque cyan Lambert with a 0.55 cyan EMISSIVE, so a
       car dealership's windows glowed like a fish tank at midnight. */
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdbe8ec, metalness: 0.15, roughness: 0.05,
      envMap: CBZ.ENV || null, envMapIntensity: 1.25,
      transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
    });
    glassMat.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace(GLASS_FRAG_OUT, GLASS_FRAG_NEW);
    };
    glassMat.customProgramCacheKey = function () { return "cbz-island-pane-fresnel"; };
    glassMat._shared = true;
    envWanting.push(glassMat); hookEnv();
    // add a glass pane into `group` at LOCAL (lx,ly,lz); (ox,oz,gy) maps it to
    // world space for proximity tests. For root-level structures pass 0,0,0 and
    // give world coords as the local position.
    function addGlass(group, lx, ly, lz, pw, ph, pd, ox, oz, gy, list) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), glassMat);
      m.position.set(lx, ly, lz); m.castShadow = false; m.receiveShadow = false;
      m.renderOrder = 1;
      group.add(m);
      const rec = { mesh: m, x: ox + lx, y: gy + ly, z: oz + lz, span: Math.max(pw, pd) * 0.5, shattered: false };
      allGlass.push(rec); if (list) list.push(rec);
      return m;
    }
    /* A pane bursts into ITS OWN GLASS: the pane solid (the real mesh, or
       for the merged facade glass a pane-thin slab of the facade's glass
       material exactly where the window was) is fractured by CBZ.debris into
       radial shards that fall and settle as glass on the pavement. `full`
       false (the far panes of a mass blow-out) throws glass grit only, so a
       collapsing tower does not fracture sixty windows in one frame. */
    function burstPane(gp, full) {
      if (gp.shattered) return;
      gp.shattered = true;
      const D = CBZ.debris;
      const at = { x: gp.x, y: gp.y, z: gp.z };
      if (gp.mesh && !gp.hide) {
        if (D && full !== false) D.shatter(gp.mesh, { kind: "glass", at, power: 1, maxPieces: 14, owner: "fx" });
        else if (D) D.chips(at.x, at.y, at.z, { kind: "glass", count: 8, power: 0.85, spread: gp.span || 0.5 });
        gp.mesh.visible = false;
        return;
      }
      if (gp.hide) gp.hide(); else if (gp.mesh) gp.mesh.visible = false;
      if (!D) return;
      if (full === false || !gp.mat) { D.chips(at.x, at.y, at.z, { kind: "glass", count: 8, power: 0.85, spread: gp.span || 0.5 }); return; }
      const hs = gp.span || 0.6, hh = gp.hh || 0.7, th = 0.016;
      const box = gp.horiz
        ? { minX: gp.x - hs, maxX: gp.x + hs, minY: gp.y - hh, maxY: gp.y + hh, minZ: gp.z - th, maxZ: gp.z + th }
        : { minX: gp.x - th, maxX: gp.x + th, minY: gp.y - hh, maxY: gp.y + hh, minZ: gp.z - hs, maxZ: gp.z + hs };
      D.shatterBox(box, gp.mat, { kind: "glass", at, power: 1, maxPieces: 14, owner: "fx" });
    }
    // shatter every intact pane within `r` of (x,z) — called by the quake (on
    // collapse) and by every explosion (CBZ.fx.blast). Caps work per call.
    CBZ.shatterGlass = function (x, z, r) {
      const r2 = r * r; let n = 0;
      for (let i = 0; i < allGlass.length; i++) {
        const gp = allGlass[i]; if (gp.shattered) continue;
        const dx = gp.x - x, dz = gp.z - z;
        if (dx * dx + dz * dz <= r2) { burstPane(gp, n < 8); if (++n > 60) break; }
      }
      return n;
    };

    /* ============================================================
       THE INSIDE OF A BUILDING
       ============================================================
       Every room on the island was the outside of a box seen from within:
       a flat grey foundation for a floor (0x6c7178), the same grey slab
       overhead with no ceiling, the inside of each wall wearing the street
       paint, stair treads floating 12 cm apart over an invisible ramp, and
       whatever the quake kit dropped in the middle. None of it read as a
       room anybody lived or worked in.

       Now each building gets a real interior, built once with the shell and
       merged by material into a handful of meshes (one per surface kind,
       never one per piece): oak, ceramic tile, terrazzo or carpet-tile
       floors at their real world scale, painted plaster walls cut round the
       same window holes as the shell, skirting, door linings and window
       stools, painted ceilings with their fixtures (flush domes and pendants
       in houses, 600x1200 troffers in the towers, all emissive, never a
       THREE light), closed stairs with stringers, a soffit and a rail, and
       furniture arranged the way people arrange it (against walls, round a
       focal point, with room to walk). The textures are city/fitout.js's
       canvases (CBZ.fitoutTex), not a second library; the light pools under
       each fixture are baked into the floor's vertex colours.

       Coplanar faces are designed out, not polygon-offset away: the
       structural slab's visual stops 15 mm under the finished floor and
       12 mm over the ceiling board, and the plaster skin stands 6 mm off the
       wall it lines. The walkable records (platforms, ramps, colliders) are
       exactly the numbers they always were. */
    const IN_TEX_SCALE = { wood: 1.6, tile: 1.2, terrazzo: 2.0, carpet: 2.0, plaster: 2.5, ceiling: 2.4, concrete: 3.0 };
    // the same canvas at another size: the showroom's 600 mm polished tiles
    const IN_ALIAS = { tile60: { tex: "tile", scale: 2.4 } };
    const inMats = Object.create(null);
    function inMat(key) {
      let m = inMats[key];
      if (m) return m;
      if (key === "glow") {
        m = new THREE.MeshBasicMaterial({ vertexColors: true });
      } else {
        const tk = IN_ALIAS[key] ? IN_ALIAS[key].tex : key;
        const tex = (key === "flat" || !CBZ.fitoutTex) ? null : CBZ.fitoutTex(tk);
        if (tex) {
          // On phones, cap 1024px interior fitout canvases (wood) to 512px before first GPU upload
          const c = tex.image;
          if (CBZ.deviceClass === "phone" && c && typeof c.getContext === "function" && c.width > 512 && !tex._cbzFreed && !tex._cbzPhoneCap) {
            const R = CBZ.renderer, pr = R && R.properties ? R.properties.get(tex) : null;
            if (!pr || !pr.__webglInit) {
              try {
                const tmp = document.createElement("canvas");
                tmp.width = 512; tmp.height = 512;
                const g2 = tmp.getContext("2d");
                if (g2) {
                  g2.drawImage(c, 0, 0, c.width, c.height, 0, 0, 512, 512);
                  c.width = 512; c.height = 512;
                  const c2 = c.getContext("2d");
                  if (c2) c2.drawImage(tmp, 0, 0);
                  tmp.width = 1; tmp.height = 1;
                  tex._cbzPhoneCap = true;
                  tex.needsUpdate = true;
                }
              } catch (e) {}
            }
          }
          tex._cbzFreeSmall = true;
          if (CBZ.freeCanvasAfterUpload && !tex._cbzLazy && !tex._cbzFreeHooked) {
            tex._cbzFreeHooked = true;
            CBZ.freeCanvasAfterUpload(tex);
          }
        }
        m = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex || null });
      }
      m.name = "island-interior:" + key;
      m._shared = true;
      // the top slab's upper face lies in the roof's own plane: the shell wins
      // the tie, so the roof is roof (tar, rain, snow), not bare room concrete
      if (!m.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; }
      // the rooms' own light after dark (world/island_night.js): the isles'
      // interiors are lit by their fixtures, never by the night outside
      if (CBZ.islandRoomLight) CBZ.islandRoomLight(m, key === "glow");
      inMats[key] = m;
      return m;
    }
    function inScale(key) {
      if (IN_ALIAS[key]) return IN_ALIAS[key].scale;
      const S = CBZ.FITOUT_TEX_SCALE;
      return (S && S[key]) || IN_TEX_SCALE[key] || 2;
    }
    function hexRGB(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }

    /* The per-building kit: buckets of quads by material key, in the
       building's LOCAL frame; (wx, wz) is its world origin, for world-scaled
       UVs. Faces are wound from their normal, so a caller never has to. */
    function inKit(wx, wz) {
      const bk = Object.create(null);
      const lights = [];
      function B(key) {
        return bk[key] || (bk[key] = { p: [], n: [], c: [], u: [], i: [], tex: key !== "flat" && key !== "glow" });
      }
      function quad(key, a, b, c, d, n, col, lit) {
        const k = B(key), base = k.p.length / 3, s = k.tex ? inScale(key) : 1;
        const C = typeof col === "number" ? hexRGB(col) : col;
        // wind counter-clockwise seen from the normal side
        const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
        const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
        const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
        const P = (cx * n[0] + cy * n[1] + cz * n[2]) < 0 ? [a, d, c, b] : [a, b, c, d];
        const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
        for (let q = 0; q < 4; q++) {
          const v = P[q];
          k.p.push(v[0], v[1], v[2]); k.n.push(n[0], n[1], n[2]);
          const f = lit ? lit(v[0], v[1], v[2]) : 1;
          k.c.push(C[0] * f, C[1] * f, C[2] * f);
          if (k.tex) {
            const X = v[0] + wx, Z = v[2] + wz;
            if (ay >= ax && ay >= az) k.u.push(X / s, -Z / s);
            else if (ax >= az) k.u.push(Z / s, v[1] / s);
            else k.u.push(X / s, v[1] / s);
          }
        }
        k.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      // an axis-aligned box; mask bits +x 1, -x 2, +y 4, -y 8, +z 16, -z 32
      function box(key, cx, cy, cz, w, h, d, col, mask, lit) {
        if (!(w > 0.001 && h > 0.001 && d > 0.001)) return;
        const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
        const m = mask == null ? 63 : mask;
        if (m & 1) quad(key, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], col, lit);
        if (m & 2) quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, lit);
        if (m & 4) quad(key, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], col, lit);
        if (m & 8) quad(key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, lit);
        if (m & 16) quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, lit);
        if (m & 32) quad(key, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], col, lit);
      }
      // a convex eight-corner solid: v[0..3] one ring, v[4..7] the ring
      // opposite (v[4] over v[0]); flat normals pointing away from its middle
      function hexa(key, v, col) {
        let mx = 0, my = 0, mz = 0;
        for (let i = 0; i < 8; i++) { mx += v[i][0] / 8; my += v[i][1] / 8; mz += v[i][2] / 8; }
        const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
        for (let f = 0; f < 6; f++) {
          const q = F[f], a = v[q[0]], b = v[q[1]], c = v[q[2]], d = v[q[3]];
          const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
          let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const L = Math.hypot(n[0], n[1], n[2]);
          if (L < 1e-9) continue;
          n = [n[0] / L, n[1] / L, n[2] / L];
          const fx = (a[0] + b[0] + c[0] + d[0]) / 4 - mx, fy = (a[1] + b[1] + c[1] + d[1]) / 4 - my, fz = (a[2] + b[2] + c[2] + d[2]) / 4 - mz;
          if (n[0] * fx + n[1] * fy + n[2] * fz < 0) n = [-n[0], -n[1], -n[2]];
          quad(key, a, b, c, d, n, col);
        }
      }
      /* THE SHARED PARTS OF A ROOM (city/furniture.js, city/fitout_parts.js) in this kit. forms(key): the bucket as
         city/forms.js fills one. piece(): what those parts ask of a builder's box: one that may stand at any angle (o.yaw,
         o.turn), a turned leg or a bar on its side (o.shape), a rounded or shaped body (o.furnShape). All of it is plain
         paint here, or light: a grain or a weave each would be a draw a house. */
      function forms(key) { const k = B(key === "glow" ? "glow" : "flat"); return k.forms || (k.forms = { pos: k.p, nor: k.n, col: k.c, uv: k.u, idx: k.i, tex: k.tex }); }
      const TURN = [[1, 2, 16, 32], [32, 16, 1, 2], [2, 1, 32, 16], [16, 32, 2, 1]];      // where +x -x +z -z look after a quarter turn
      function piece(x, y, z, w, h, d, col, o, mask) {
        const FK = CBZ.forms, yaw = o.yaw || o.turn || 0, key = o.glow || o.emissive != null ? "glow" : "flat", s = o.furnShape;
        const plain = CBZ.deviceClass === "phone" && (s && s.round > 0 && s.round < 0.03 || Math.max(w, h, d) < 0.05), tp = o.taper > 0 ? o.taper : 1;
        const G = !FK || plain ? null : s ? FK.shape(s, w, h, d) : o.shape === "cyl" ? FK.shape({ cyl: 1 / tp, seg: o.seg || 12 }, w * Math.max(1, tp), h, d * Math.max(1, tp))
          : o.shape === "hcyl" ? FK.pose(FK.shape({ cyl: 1, seg: o.seg || 12 }, h, w, d), 0, 0, Math.PI / 2) : null;
        if (G) { FK.emit(forms(key), G, x, y, z, yaw, hexRGB(col), 1, o); return; }
        const q = Math.round(yaw / (Math.PI / 2)), m = mask == null ? 63 : mask;
        if (Math.abs(yaw - q * Math.PI / 2) < 0.01) {
          const T = TURN[(q % 4 + 4) % 4], odd = q & 1;
          box(key, x, y, z, odd ? d : w, h, odd ? w : d, col, (m & 12) | (m & 1 ? T[0] : 0) | (m & 2 ? T[1] : 0) | (m & 16 ? T[2] : 0) | (m & 32 ? T[3] : 0));
          return;
        }
        const c = Math.cos(yaw), n = Math.sin(yaw), at = function (a, b, e) { const lx = a * w / 2, lz = b * d / 2; return [x + lx * c + lz * n, y + e * h / 2, z - lx * n + lz * c]; };
        hexa(key, [at(-1, -1, -1), at(1, -1, -1), at(1, 1, -1), at(-1, 1, -1), at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], col);
      }
      // a flat regular polygon (a dome light's diffuser, a fan grille)
      function disc(key, cx, cy, cz, r, seg, down, col) {
        const k = B(key), base = k.p.length / 3, C = hexRGB(col), s = k.tex ? inScale(key) : 1;
        const ny = down ? -1 : 1;
        k.p.push(cx, cy, cz); k.n.push(0, ny, 0); k.c.push(C[0], C[1], C[2]);
        if (k.tex) k.u.push((cx + wx) / s, -(cz + wz) / s);
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2, px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
          k.p.push(px, cy, pz); k.n.push(0, ny, 0); k.c.push(C[0], C[1], C[2]);
          if (k.tex) k.u.push((px + wx) / s, -(pz + wz) / s);
        }
        for (let i = 0; i < seg; i++) {
          const a = base + 1 + i, b = base + 1 + ((i + 1) % seg);
          if (down) k.i.push(base, a, b); else k.i.push(base, b, a);
        }
      }
      // a horizontal plane subdivided so the baked light can pool on it;
      // cells inside any `holes` rect are left out
      function plane(key, x0, z0, x1, z1, y, col, down, lit, holes, cell) {
        const cs = cell || 1.1;
        const nx = Math.max(1, Math.ceil((x1 - x0) / cs)), nz = Math.max(1, Math.ceil((z1 - z0) / cs));
        const dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
        const n = down ? [0, -1, 0] : [0, 1, 0];
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const ax = x0 + i * dx, az = z0 + j * dz, bx = ax + dx, bz = az + dz;
          if (holes && holes.some(function (h) { return bx > h.x0 + 1e-4 && ax < h.x1 - 1e-4 && bz > h.z0 + 1e-4 && az < h.z1 - 1e-4; })) continue;
          quad(key, [ax, y, az], [ax, y, bz], [bx, y, bz], [bx, y, az], n, col, lit);
        }
      }
      // a fixture's pool of light on the floor below it (and a faint halo on
      // the ceiling round it), baked per vertex: no THREE light, no shader
      function light(x, y, z, r, i) { lights.push({ x: x, y: y, z: z, r: r, i: i }); }
      function floorLit(yFloor) {
        const ls = lights.filter(function (l) { return l.y > yFloor && l.y - yFloor < 3.8; });
        if (!ls.length) return null;
        return function (x, y, z) {
          let f = 1;
          for (let q = 0; q < ls.length; q++) {
            const l = ls[q], d = Math.hypot(x - l.x, z - l.z);
            if (d < l.r) { const t = 1 - d / l.r; f += l.i * t * t; }
          }
          return Math.min(1.4, f);
        };
      }
      function ceilLit(yCeil) {
        const ls = lights.filter(function (l) { return Math.abs(l.y - yCeil) < 0.9; });
        if (!ls.length) return null;
        return function (x, y, z) {
          let f = 0.93;                               // a ceiling is the dimmest surface in a room
          for (let q = 0; q < ls.length; q++) {
            const l = ls[q], d = Math.hypot(x - l.x, z - l.z);
            if (d < 1.6) { const t = 1 - d / 1.6; f += 0.22 * l.i * t * t; }
          }
          return Math.min(1.15, f);
        };
      }
      function flush(group, cast) {
        const it = flushSteps(group, cast);
        let r = it.next();
        while (!r.done) r = it.next();
        return r.value;
      }
      // one material's merge a step (a streamed island's interiors)
      function* flushSteps(group, cast) {
        const out = [];
        for (const key in bk) {
          yield 0;
          const k = bk[key];
          if (!k.i.length) continue;
          const g2 = new THREE.BufferGeometry();
          g2.setAttribute("position", new THREE.BufferAttribute(yield* typedSteps(k.p), 3));
          g2.setAttribute("normal", new THREE.BufferAttribute(yield* i8NormSteps(k.n), 3, true));
          g2.setAttribute("color", yield* u8ColSteps(k.c));
          if (k.tex) g2.setAttribute("uv", new THREE.BufferAttribute(yield* typedSteps(k.u), 2));
          g2.setIndex(yield* indexSteps(k.i));
          yield* sphereSteps(g2);
          const m = new THREE.Mesh(g2, inMat(key));
          m.castShadow = !!cast && key === "flat";
          m.receiveShadow = key !== "glow";
          m.name = "island-interior-" + key;
          // a merged interior spans the whole building, so a bounding-box
          // "is it inside?" test cannot tell it from the shell: say so
          m.userData.cbzInterior = true;
          if (group.userData && group.userData.roomsOn !== true) m.visible = false;
          group.add(m);
          out.push(m);
          delete bk[key];
        }
        return out;
      }
      // how many index entries each bucket holds now: a floor's furniture is
      // the run between two marks (world/island_venue.js clear() folds it away)
      function mark() { const o = {}; for (const key in bk) o[key] = bk[key].i.length; return o; }
      return { quad: quad, box: box, piece: piece, forms: forms, hexa: hexa, disc: disc, plane: plane, light: light,
        floorLit: floorLit, ceilLit: ceilLit, flush: flush, flushSteps: flushSteps, lights: lights, mark: mark };
    }

    /* THE ROOM-SIDE SKIN OF ONE WALL FACE, one storey tall: painted plaster
       cut round the same openings as the wall (holes in building-local
       {s, a0, a1, y0, y1}), a skirting board broken where an opening reaches
       the floor, and each window's reveal lined and sat on a stool. f: { s,
       n (the wall's room-side plane, local), inward (+1/-1 along the normal
       axis), a0, a1 (span along the wall), y0, y1 (floor top .. ceiling),
       skirt: [[a0, a1], ...] runs that get skirting (default the whole span),
       glassN (the glass plane, for the reveal linings; null = no linings) } */
    function skinFace(K, f, holes, paint, trim) {
      const horiz = f.s < 2;                    // faces 0/1 run along x
      const pn = f.n + f.inward * 0.006;        // 6 mm off the wall
      const N = horiz ? [0, 0, f.inward] : [f.inward, 0, 0];
      const P = function (a, y, nn) { return horiz ? [a, y, nn] : [nn, y, a]; };
      const mine = holes.filter(function (h) { return h.s === f.s && h.y1 > f.y0 + 0.01 && h.y0 < f.y1 - 0.01 && h.a1 > f.a0 && h.a0 < f.a1; });
      for (const r of solidRects(f.a0, f.a1, f.y0, f.y1, mine)) {
        K.quad("plaster", P(r[0], r[2], pn), P(r[1], r[2], pn), P(r[1], r[3], pn), P(r[0], r[3], pn), N, paint);
      }
      // skirting: 10 cm tall, 15 mm proud of the skin, stopped at an opening
      // (on the finished floor, which is not always the skin's foot: an upper
      // storey's skin starts down in the slab so the stairwell has no seam)
      const fl = f.floor != null ? f.floor : f.y0;
      const runs = f.skirt || [[f.a0, f.a1]];
      const doors = mine.filter(function (h) { return h.y0 < fl + 0.12; });
      const skN = pn + f.inward * 0.008;
      for (const run of runs) {
        let segs = [[Math.max(f.a0, run[0]), Math.min(f.a1, run[1])]];
        for (const h of doors) {
          const next = [];
          for (const sg of segs) {
            if (h.a1 <= sg[0] || h.a0 >= sg[1]) { next.push(sg); continue; }
            if (h.a0 > sg[0]) next.push([sg[0], h.a0 - 0.07]);
            if (h.a1 < sg[1]) next.push([h.a1 + 0.07, sg[1]]);
          }
          segs = next;
        }
        for (const sg of segs) {
          if (sg[1] - sg[0] < 0.05) continue;
          const cA = (sg[0] + sg[1]) / 2, len = sg[1] - sg[0];
          if (horiz) K.box("flat", cA, fl + 0.05, skN, len, 0.1, 0.016, trim, f.inward > 0 ? 16 | 4 | 1 | 2 : 32 | 4 | 1 | 2);
          else K.box("flat", skN, fl + 0.05, cA, 0.016, 0.1, len, trim, f.inward > 0 ? 1 | 4 | 16 | 32 : 2 | 4 | 16 | 32);
        }
      }
      if (f.glassN == null) return;
      // windows: plaster linings on the reveal's head and jambs (from the room
      // face to just inside the glass) and a painted stool along the bottom
      const gn = f.glassN + f.inward * 0.012;   // just room-side of the glass
      for (const h of mine) {
        if (h.y0 < fl + 0.12) continue;         // a doorway is lined by its own casing
        const ya = Math.max(h.y0, f.y0), yb = Math.min(h.y1, f.y1);
        const nA = Math.min(pn, gn), nB = Math.max(pn, gn), nC = (nA + nB) / 2, nD = nB - nA;
        if (nD < 0.02) continue;
        // jambs face into the opening; head faces down
        if (horiz) {
          K.box("plaster", h.a0 + 0.004, (ya + yb) / 2, nC, 0.008, yb - ya, nD, paint, 1);
          K.box("plaster", h.a1 - 0.004, (ya + yb) / 2, nC, 0.008, yb - ya, nD, paint, 2);
          K.box("plaster", (h.a0 + h.a1) / 2, yb - 0.004, nC, h.a1 - h.a0, 0.008, nD, paint, 8);
          K.box("flat", (h.a0 + h.a1) / 2, ya + 0.012, nC + f.inward * 0.014, h.a1 - h.a0 + 0.1, 0.028, nD + 0.028, trim);
        } else {
          K.box("plaster", nC, (ya + yb) / 2, h.a0 + 0.004, nD, yb - ya, 0.008, paint, 16);
          K.box("plaster", nC, (ya + yb) / 2, h.a1 - 0.004, nD, yb - ya, 0.008, paint, 32);
          K.box("plaster", nC, yb - 0.004, (h.a0 + h.a1) / 2, nD, 0.008, h.a1 - h.a0, paint, 8);
          K.box("flat", nC + f.inward * 0.014, ya + 0.012, (h.a0 + h.a1) / 2, nD + 0.028, 0.028, h.a1 - h.a0 + 0.1, trim);
        }
      }
    }

    /* A DOORWAY'S TRIM: a lining over the reveal (both jambs and the head,
       5 mm clear of the cut faces) and an architrave round it on the room
       side, plus a stone threshold across the wall's thickness. Face 0 (-z)
       only: every island door is on -z. zOut/zIn: the wall's outer and room
       faces; top: the head's height; y0: the finished floor. */
    function doorTrim(K, halfW, zOut, zIn, y0, top, casing, sill) {
      const zc = (zOut + zIn) / 2, zd = zIn - zOut;
      K.box("flat", -halfW + 0.012, (y0 + top) / 2, zc, 0.024, top - y0, zd, casing, 1);
      K.box("flat", halfW - 0.012, (y0 + top) / 2, zc, 0.024, top - y0, zd, casing, 2);
      K.box("flat", 0, top - 0.012, zc, 2 * halfW, 0.024, zd, casing, 8);
      // architrave, room side: 7 cm wide, 2 cm proud
      const za = zIn + 0.016;
      K.box("flat", -halfW - 0.035, (y0 + top + 0.07) / 2, za, 0.07, top + 0.07 - y0, 0.02, casing);
      K.box("flat", halfW + 0.035, (y0 + top + 0.07) / 2, za, 0.07, top + 0.07 - y0, 0.02, casing);
      K.box("flat", 0, top + 0.035, za, 2 * halfW + 0.14, 0.07, 0.02, casing);
      K.box("flat", 0, y0 - 0.006, zc, 2 * halfW, 0.028, zd + 0.04, sill, 4 | 16 | 32);
    }

    /* FURNITURE INTO THE KIT. city/furniture.js draws every piece through a
       host box callback; this one lands the boxes in the building's merged
       "flat" bucket (an emissive box, a lamp shade or a screen, in "glow"),
       with an optional colour remap so a storage rack can be a walnut
       bookcase, and its colliders in the building's own list so the quake
       and the reset handle them like the walls. */
    function furnHost(K, ox, oz, gy, cols, floorY, remap, outCols) {
      const host = function (x, y, z, w, h, d, color, o) {
        const col = remap && remap[color] != null ? remap[color] : color;
        const onFloor = y - h / 2 <= floorY + 0.01;
        K.piece(x, y, z, w, h, d, col, o || {}, onFloor ? 63 & ~8 : 63);
        if (o && o.solid) {
          const T = o.turn || 0, tc = Math.abs(Math.cos(T)), ts = Math.abs(Math.sin(T)), rx = (w * tc + d * ts) / 2, rz = (w * ts + d * tc) / 2;
          const c = { minX: ox + x - rx, maxX: ox + x + rx, minZ: oz + z - rz, maxZ: oz + z + rz,
            ref: null, y0: gy + (o.y0 != null ? o.y0 : y - h / 2), y1: gy + (o.y1 != null ? o.y1 : y + h / 2) };
          if (o.noStep) c.noStep = true;
          if (outCols) outCols.push(c);
          else { CBZ.colliders.push(c); cols.push(c); }
        }
        return true;
      };
      host.turns = true;                        // (a chair may stand at any angle)
      // (a tree in a pot, city/furniture.js form: faces about a point, each seen from the side it is wound to)
      host.faces = function (list, hex, X, Y, Z) {
        for (const q of list) {
          const a = [X + q[0], Y + q[1], Z + q[2]], b = [X + q[3], Y + q[4], Z + q[5]], c = [X + q[6], Y + q[7], Z + q[8]], d = [X + q[9], Y + q[10], Z + q[11]];
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
          K.quad("flat", a, b, c, d, [nx / l, ny / l, nz / l], hex);
        }
      };
      return host;
    }
    /* One CBZ.furnish call with the city's seat registry closed: an island's
       chairs are not the city's anchors (see systems/quake.js's old note).
       The registrars are STUBS, not null: with them null, furniture.js falls
       through to world/roombuild.js's load-order queue, which kept every
       island seat and bed at its BUILDING-LOCAL coordinates and filed them on
       the next flush, as phantom furniture round the world origin.
       A BED IS KEPT (islandBeds, in its building's frame): once the building
       has turned to face its street, placeBeds() puts it in the world, and
       the isles register it when the island joins the world (job.attachSteps;
       every bed on the isles can be climbed into and slept in). */
    const islandBeds = [];
    function bedKeep(x, y, z, hx, hz, len, top, kind) {
      islandBeds.push({ lx: x, ly: y || 0, lz: z, hx: hx || 0, hz: hz || 0, len: len || 2, ltop: top, kind: kind || "bed", b: null });
      return null;
    }
    function seatSkip() { return null; }
    // the beds kept since `from`, into the world through the building's turn
    function placeBeds(from, b) {
      if (!b) { islandBeds.length = from; return; }
      const yaw = b.rotY || 0, co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
      for (let i = from; i < islandBeds.length; i++) {
        const r = islandBeds[i];
        r.x = b.ox + r.lx * co + r.lz * si; r.z = b.oz - r.lx * si + r.lz * co;
        const hx = r.hx * co + r.hz * si, hz = -r.hx * si + r.hz * co;
        r.hx = hx; r.hz = hz;
        r.y = b.gy + r.ly; r.top = b.gy + r.ltop;
        r.b = b;
      }
    }
    function furnish(name, host, x, y, z, yaw, o) {
      const F = CBZ.furnish;
      if (!F || typeof F[name] !== "function") return null;
      const sSeat = CBZ.propRegisterSeat, sBed = CBZ.propRegisterBed;
      CBZ.propRegisterSeat = seatSkip; CBZ.propRegisterBed = bedKeep;
      const opts = { box: host, ox: 0, oz: 0, solid: true };
      if (o) for (const k in o) opts[k] = o[k];
      try { return name === "lamp" ? F.lamp(x, y, z, opts) : F[name](x, y, z, yaw || 0, opts); }
      catch (e) { return null; }
      finally { CBZ.propRegisterSeat = sSeat; CBZ.propRegisterBed = sBed; }
    }

    /* ONE FLOOR'S FURNITURE, remembered: the index runs it took in each
       merged interior mesh, the colliders and the covers it added. An
       island venue (world/island_venue.js clear) takes a floor's furniture
       out again so a shop fit-out replaces the living room. */
    function furnBegin(K, cols, covers) { return { m: K.mark(), c: cols.length, v: covers.length }; }
    function furnEnd(out, L, s0, K, cols, covers) {
      if (!out) return;
      const m1 = K.mark(), runs = {};
      for (const key in m1) { const a = s0.m[key] || 0; if (m1[key] > a) runs[key] = [a, m1[key]]; }
      out.push({ L: L, runs: runs, cols: cols.slice(s0.c), covers: covers.slice(s0.v) });
    }

    /* A ROOM PLANNER, the size of the problem: a rectangle, the rectangles
       that must stay clear (stairs, door, walks, what is already placed),
       and the edges of the room that are real walls. A piece against a wall
       is slid along it from the preferred end until its footprint AND the
       floor in front of it (where you stand to use it) are clear. */
    function rectHit(r, list) {
      for (let i = 0; i < list.length; i++) {
        const k = list[i];
        if (r.x1 > k.x0 + 1e-4 && r.x0 < k.x1 - 1e-4 && r.z1 > k.z0 + 1e-4 && r.z0 < k.z1 - 1e-4) return true;
      }
      return false;
    }
    // edge: "x0" | "x1" | "z0" | "z1" (the wall the piece's back is on).
    // W along the wall, D deep, front clearance, t (0..1) where along the
    // wall to start looking. Returns {x, z, yaw (facing into the room),
    // rect (the piece), use (piece + front)} or null.
    function againstWall(R, blocks, edge, W, D, front, t, gap) {
      gap = gap == null ? 0.03 : gap;
      const alongX = edge === "z0" || edge === "z1";
      const lo = alongX ? R.x0 + W / 2 : R.z0 + W / 2, hi = alongX ? R.x1 - W / 2 : R.z1 - W / 2;
      if (hi < lo - 1e-6) return null;
      const start = lo + (hi - lo) * (t == null ? 0.5 : t);
      const cands = [start];
      for (let s = 0.15; s <= hi - lo + 0.15; s += 0.15) { cands.push(start + s, start - s); }
      for (const c of cands) {
        if (c < lo - 1e-6 || c > hi + 1e-6) continue;
        let rect, use, x, z, yaw;
        if (edge === "x1") { x = R.x1 - gap - D / 2; z = c; yaw = -Math.PI / 2;
          rect = { x0: R.x1 - gap - D, x1: R.x1, z0: c - W / 2, z1: c + W / 2 };
          use = { x0: rect.x0 - front, x1: R.x1, z0: rect.z0, z1: rect.z1 }; }
        else if (edge === "x0") { x = R.x0 + gap + D / 2; z = c; yaw = Math.PI / 2;
          rect = { x0: R.x0, x1: R.x0 + gap + D, z0: c - W / 2, z1: c + W / 2 };
          use = { x0: R.x0, x1: rect.x1 + front, z0: rect.z0, z1: rect.z1 }; }
        else if (edge === "z1") { z = R.z1 - gap - D / 2; x = c; yaw = Math.PI;
          rect = { x0: c - W / 2, x1: c + W / 2, z0: R.z1 - gap - D, z1: R.z1 };
          use = { x0: rect.x0, x1: rect.x1, z0: rect.z0 - front, z1: R.z1 }; }
        else { z = R.z0 + gap + D / 2; x = c; yaw = 0;
          rect = { x0: c - W / 2, x1: c + W / 2, z0: R.z0, z1: R.z0 + gap + D };
          use = { x0: rect.x0, x1: rect.x1, z0: R.z0, z1: rect.z1 + front }; }
        if (use.x0 < R.x0 - 1e-6 || use.x1 > R.x1 + 1e-6 || use.z0 < R.z0 - 1e-6 || use.z1 > R.z1 + 1e-6) continue;
        if (rectHit(use, blocks)) continue;
        return { x: x, z: z, yaw: yaw, rect: rect, use: use, edge: edge };
      }
      return null;
    }
    // Is the plan-view point (a along the wall of face s) inside a window?
    function windowOn(holes, s, a0, a1, yLo, yHi) {
      return holes.some(function (h) { return h.s === s && h.a1 > a0 && h.a0 < a1 && h.y1 > yLo && h.y0 < yHi; });
    }
    const EDGE_FACE = { x0: 2, x1: 3, z0: 0, z1: 1 };
    // Put a piece against the first wall (in `edges` order) where it fits;
    // a TALL piece never stands in front of a window.
    function placeOnWalls(R, blocks, edges, W, D, front, holes, tallY, t) {
      for (const e of edges) {
        const tries = [t == null ? 0.5 : t, 0.1, 0.9, 0.5];
        for (const tt of tries) {
          const p = againstWall(R, blocks, e, W, D, front, tt);
          if (!p) continue;
          if (tallY) {
            const s = EDGE_FACE[e], alongX = e === "z0" || e === "z1";
            const a0 = alongX ? p.rect.x0 : p.rect.z0, a1 = alongX ? p.rect.x1 : p.rect.z1;
            if (windowOn(holes, s, a0 - 0.05, a1 + 0.05, tallY[0], tallY[1])) {
              // slide on along this wall for a stretch with no window
              let ok = null;
              for (let s2 = 0; s2 <= 1.0001 && !ok; s2 += 0.1) {
                const q = againstWall(R, blocks, e, W, D, front, s2);
                if (!q) continue;
                const b0 = alongX ? q.rect.x0 : q.rect.z0, b1 = alongX ? q.rect.x1 : q.rect.z1;
                if (!windowOn(holes, s, b0 - 0.05, b1 + 0.05, tallY[0], tallY[1])) ok = q;
              }
              if (ok) return ok;
              continue;
            }
          }
          return p;
        }
      }
      return null;
    }

    // sample the terrain across a footprint so we only drop buildings on flat
    // ground (and learn the high point to sit the foundation on)
    function footprintTerrain(ox, oz, w, d) {
      let mx = -1e9, mn = 1e9;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const h = groundHeightAt(ox + i * w * 0.5, oz + j * d * 0.5);
        if (h > mx) mx = h; if (h < mn) mn = h;
      }
      return { max: mx, min: mn };
    }

    // colours, all authored as the linear hexes this pipeline treats them as
    const IN_PAINTS = [0xe4ded2, 0xdad6cc, 0xd2d8cc, 0xe2d6c0, 0xd2d9de, 0xe6dbcf];
    const IN_CEIL = 0xefede6, IN_TRIM = 0xf1eee6, IN_STRUCT = 0x8e8a82;
    const IN_RUGS = [0x7a4a3a, 0x3f5566, 0x8a7d62, 0x5b6b4a, 0x6b3f4f, 0x9a8b74];
    const IN_BOOKS = [0x7b2f2a, 0x2f4a6b, 0x3d5a3a, 0xc9b98f, 0x5b3a5e, 0x2a2a2e, 0xa8672f, 0xd9d2c0];
    const WALNUT = 0x5a3e2a;

    /* A DOME LIGHT: a painted base plate and the diffuser under it, flush on
       the ceiling at (x, yc, z); registers its pool on the floor below. */
    function domeLight(K, x, yc, z, r, i) {
      K.box("flat", x, yc - 0.012, z, 0.3, 0.024, 0.3, IN_TRIM, 63 & ~4);
      K.disc("glow", x, yc - 0.032, z, 0.13, 10, true, 0xf6f0e0);
      K.light(x, yc, z, r || 3.0, i == null ? 0.26 : i);
    }
    // a pendant: cord, a dark shade, the glowing mouth of the shade
    function pendant(K, x, yc, z, drop) {
      const dy = drop || 0.75, sy = yc - dy;
      K.box("flat", x, yc - dy / 2, z, 0.012, dy, 0.012, 0x1c1c1c, 1 | 2 | 16 | 32);
      K.box("flat", x, yc - 0.02, z, 0.12, 0.04, 0.12, 0x2a2a2a, 63 & ~4);
      K.hexa("flat", [[x - 0.24, sy - 0.2, z - 0.24], [x + 0.24, sy - 0.2, z - 0.24], [x + 0.24, sy - 0.2, z + 0.24], [x - 0.24, sy - 0.2, z + 0.24],
        [x - 0.08, sy, z - 0.08], [x + 0.08, sy, z - 0.08], [x + 0.08, sy, z + 0.08], [x - 0.08, sy, z + 0.08]], 0x2d3a34);
      K.disc("glow", x, sy - 0.205, z, 0.2, 10, true, 0xfbe7bf);
      K.light(x, sy, z, 2.6, 0.36);
    }
    // a bookcase's stock: a row of books standing on each board (local to
    // the piece: lat across, up from the floor, fwd out of the front)
    function books(K, x, y, z, yaw, L, D, levels, salt) {
      const s = Math.sin(yaw), c = Math.cos(yaw), swap = (Math.round(yaw / (Math.PI / 2)) & 1) === 1;
      for (let li = 0; li < levels.length; li++) {
        let lat = -L / 2 + 0.09;
        let n = 0;
        while (lat < L / 2 - 0.12 && n < 14) {
          const hh = h01g(x + lat * 7.1, z + li * 3.3, salt + n);
          const bw = 0.028 + hh * 0.04, bh = 0.17 + h01g(x + n, z + lat, salt + 7) * 0.1, bd = Math.min(D - 0.08, 0.2 + hh * 0.06);
          if (h01g(lat * 13.7 + x, li + z, salt + 31) < 0.12) { lat += 0.09; n++; continue; }   // a gap on the shelf
          const col = IN_BOOKS[(h01g(x + lat * 3.1, z - li, salt + 17) * IN_BOOKS.length) | 0];
          const la = lat + bw / 2, fw = -D / 2 + 0.04 + bd / 2;
          const wx = x + la * c + fw * s, wz = z - la * s + fw * c;
          const w = swap ? bd : bw, dd = swap ? bw : bd;
          K.box("flat", wx, y + levels[li] + bh / 2, wz, w, bh, dd, col, 63 & ~8);
          lat += bw + 0.004;
          n++;
        }
      }
    }

    /* THE HOUSE INTERIOR. H: the shell's numbers (see makeBuilding). Draws
       into its own kit, flushes into the building group, and returns the
       sturdy pieces the quake's drop-cover-hold-on can use:
       [{x, y, z, r}] in world space. */
    function* houseInterior(H) {
      const ox = H.ox, oz = H.oz, gy = H.gy, w = H.w, d = H.d, storeys = H.storeys;
      const ixMin = H.ixMin, ixMax = H.ixMax, izMin = H.izMin, izMax = H.izMax;
      const PL = H.plan, sEdge = PL.sEdge, laneW = SW / 2, rTop = storeys * FH;
      const hasStair = PL.flights.length > 0, roofUp = PL.roof.access;
      const dry = !!H.dry;
      const skipFloors = H.skipFloors || null;
      const hh = function (s) { return h01g(ox, oz, s); };
      const K = dry ? null : inKit(ox, oz);
      const cols = H.cols, outCols = H.lazyCols || null, fCols = outCols || cols, covers = [];
      const addCol = function (c) { if (outCols) outCols.push(c); else { CBZ.colliders.push(c); cols.push(c); } };
      const holes = H.holes.slice();
      // the front door is a hole in the skin like any window
      holes.push({ s: 0, a0: -DOORW / 2, a1: DOORW / 2, y0: 0, y1: FH - 0.7 });

      const paint0 = IN_PAINTS[(hh(0x1a01) * IN_PAINTS.length) | 0];
      if (H.meta) H.meta.paint = paint0;     // the ground floor's wall colour (a venue's stairwell wall matches it)
      const paintUp = IN_PAINTS[(hh(0x1a02) * IN_PAINTS.length) | 0];
      const groundKey = hh(0x1a03) < 0.55 ? "wood" : "tile";
      const groundTint = groundKey === "wood"
        ? [0xffffff, 0xdcc6ad, 0xf1e5d6][(hh(0x1a04) * 3) | 0]
        : [0xffffff, 0xe3b596, 0xdcd6c8][(hh(0x1a05) * 3) | 0];
      const upTint = [0xffffff, 0xcdb096, 0xefe1cf][(hh(0x1a06) * 3) | 0];
      // one household's taste: upholstery, bed linen, the wood of the table
      const tone = {
        cloth: [0x6b7d8a, 0x8a5a2b, 0x5d6b4f, 0x9a8f80, 0x7a3b36, 0x4d5563][(hh(0x1a07) * 6) | 0],
        linen: [0xd9d4c8, 0x9fb0c0, 0xc9b79a, 0xb7c2b0][(hh(0x1a08) * 4) | 0],
        wood: [0x6b4a2a, 0x3a2b1e, 0x8a6a48][(hh(0x1a09) * 3) | 0],
        frame: [0x4a4036, 0x2e2620, 0x6f5139][(hh(0x1a0a) * 3) | 0],
      };
      const fyOf = function (L) { return L === 0 ? 0.08 : L * FH; };
      const ceilOf = function (L) { return (L + 1) * FH - 0.2; };
      const landingAt = function (L) { for (const l of H.landings) if (l.L === L) return l; return null; };

      /* ---- THE ROOMS (world/island_rooms.js): each storey planned as what
         the building is (a home, a shop with flats over it, offices, the
         church, the school, a warehouse), its partitions with their doors
         and every room furnished as the room it is. Furniture first: the
         fixtures hang over it, the floors pool the fixtures' light. ------ */
      const fixtures = [];      // {kind, x, z, L}
      const IR = CBZ.islandRooms;
      const storeysPlan = IR ? IR.plan({
        ixMin: ixMin, ixMax: ixMax, izMin: izMin, izMax: izMax, sEdge: sEdge, hasStair: hasStair, storeys: storeys, FH: FH,
        landings: H.landings.filter(function (l) { return l.L % 1 === 0; }).map(function (l) { return { L: l.L, z0: l.z0, z1: l.z1 }; }),
        holes: holes, doorHalf: DOORW / 2, use: H.use || null, kind: H.kind || null, name: H.name || null,
      }) : [];
      const FP = CBZ.fitoutProps || null;
      if (H.meta) H.meta.storeys = storeysPlan;
      // a shop's sales floor, published (world/island_people.js puts its
      // customers there, never in the stockroom)
      if (H.meta && storeysPlan[0] && storeysPlan[0].prog === "shop") {
        const sr = storeysPlan[0].rooms.find(function (r) { return r.kind === "sales"; });
        if (sr) H.meta.sales = { x0: sr.x0, x1: sr.x1, z0: sr.z0, z1: sr.z1 };
      }
      const walnutRemap = { 0x49505b: WALNUT, 0x8a939c: 0x6f5139 };
      for (const S of storeysPlan) {
        yield 0;
        const L = S.L, fy = S.fy;
        if (!dry && skipFloors && skipFloors.has(L)) {
          fixtures.push({ kind: "dome", x: (sEdge + ixMax) / 2, z: (izMin + izMax) / 2, L: L });
          continue;
        }
        const f0 = dry ? null : furnBegin(K, fCols, covers);
        const host = dry ? null : furnHost(K, ox, oz, gy, cols, fy, null, outCols);
        const wHost = dry ? null : furnHost(K, ox, oz, gy, cols, fy, walnutRemap, outCols);
        const noop = function () {};
        const ctx = {
          dry: dry, fy: fy, FP: FP, tone: tone, salt: (hh(0x1a40 + L) * 997) | 0,
          paint: L === 0 ? paint0 : paintUp, trim: IN_TRIM, leaf: tone.frame,
          box: dry ? noop : function (key, x, y, z, w2, h2, d2, col, mask) { K.box(key, x, y, z, w2, h2, d2, col, mask == null ? 63 : mask); },
          piece: dry ? noop : K.piece, forms: dry ? null : K.forms,
          light: dry ? noop : function (x, y, z, r, i) { K.light(x, y, z, r, i); },
          furn: dry ? noop : function (name, x, z, yaw, o) {
            const y = o && o.atY != null ? o.atY : fy;
            return furnish(name, o && o.walnut ? wHost : host, x, y, z, yaw, o);
          },
          col: dry ? noop : function (x0, x1, z0, z1, y0, y1) {
            addCol({ minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + y0, y1: gy + y1 });
          },
          // a tall piece keeps off the windows of an outside wall; a
          // partition has none
          place: function (R, blocks, edges, W2, D2, front, tallY, t) {
            for (const e of edges) {
              const ext = (e === "x1" && R.x1 > ixMax - 0.35) || (e === "x0" && R.x0 < ixMin + 0.35) ||
                (e === "z1" && R.z1 > izMax - 0.35) || (e === "z0" && R.z0 < izMin + 0.35);
              const pp = placeOnWalls(R, blocks, [e], W2, D2, front, holes, ext ? tallY : null, t);
              if (pp) return pp;
            }
            return null;
          },
          cover: function (x, z, r) { covers.push({ x: ox + x, y: gy + fy, z: oz + z, r: r }); },
          fixture: dry ? noop : function (kind, x, z) { fixtures.push({ kind: kind, x: x, z: z, L: L }); },
          books: dry ? noop : function (x, z, yaw, len, dp, levels, salt) { books(K, x, fy, z, yaw, len, dp, levels, 0x5b00 + (salt | 0)); },
        };
        IR.dress(ctx, S);
        if (!dry) furnEnd(H.furn, L, f0, K, fCols, covers);
        yield 0;
      }
      if (dry) return covers;
      // lay the ceiling fixtures (and their light) before the floors are laid
      const domes = [];
      for (const fx of fixtures) {
        yield 0;
        // two domes closer than 1.4 m are one
        if (fx.kind === "dome" && domes.some(function (o) { return o.L === fx.L && Math.hypot(o.x - fx.x, o.z - fx.z) < 1.4; })) continue;
        if (fx.kind === "dome") domes.push(fx);
        const yc = ceilOf(fx.L);
        const x = Math.max((hasStair ? sEdge : ixMin) + 0.3, Math.min(ixMax - 0.3, fx.x)), z = Math.max(izMin + 0.3, Math.min(izMax - 0.3, fx.z));
        // a pendant hangs over the table it lights: it is that floor's
        // furniture (island_venue clear() takes it out with the table)
        if (fx.kind === "pendant") { const fp = furnBegin(K, fCols, covers); pendant(K, x, yc, z, 1.15); furnEnd(H.furn, fx.L, fp, K, fCols, covers); }
        else domeLight(K, x, yc, z);
      }
      // a light under every landing, for the flight below it
      for (const lg of H.landings) domeLight(K, (lg.x0 + lg.x1) / 2, lg.y - 0.2, (lg.z0 + lg.z1) / 2, 2.6, 0.2);

      yield 0;
      /* ---- FLOORS AND CEILINGS ----------------------------------------- */
      K.plane(groundKey, ixMin, izMin, ixMax, izMax, 0.08, groundTint, false, K.floorLit(0.08));
      for (let L = 1; L <= storeys; L++) {
        yield 0;
        const roof = L === storeys, y = L * FH;
        const lg = landingAt(L);
        // a roof nobody climbs to is closed over the stair strip: one slab
        const closed = roof && !roofUp;
        const x0 = closed ? ixMin : sEdge;
        const key = roof ? "concrete" : "wood", tint = roof ? 0x9a978f : upTint;
        const lit = roof ? null : K.floorLit(y);
        K.plane(key, x0, izMin, ixMax, izMax, y, tint, false, lit);
        if (lg && !closed) K.plane(key, lg.x0, lg.z0, lg.x1, lg.z1, y, tint, false, lit);
        // the ceiling of the storey below, under the slab and the landing
        const yc = y - 0.2, cl = K.ceilLit(yc);
        K.plane("plaster", x0, izMin, ixMax, izMax, yc, IN_CEIL, true, cl);
        if (lg && !closed) K.plane("plaster", lg.x0, lg.z0, lg.x1, lg.z1, yc, IN_CEIL, true, cl);
        // the slab's edge where it meets the stairwell, painted (the 20 cm
        // of concrete you see from the stair), and the landing's inner edge
        if (!closed) {
          const segs = lg ? (lg.z0 <= izMin + 0.01 ? [[lg.z1, izMax]] : [[izMin, lg.z0]]) : [[izMin, izMax]];
          for (const sg of segs) if (sg[1] - sg[0] > 0.02)
            K.quad("plaster", [sEdge - 0.004, yc, sg[0]], [sEdge - 0.004, yc, sg[1]], [sEdge - 0.004, y, sg[1]], [sEdge - 0.004, y, sg[0]], [-1, 0, 0], paintUp);
        }
        if (lg && !closed) {
          const zi = lg.z0 <= izMin + 0.01 ? lg.z1 : lg.z0, sgn = lg.z0 <= izMin + 0.01 ? 1 : -1;
          K.quad("plaster", [lg.x0, yc, zi + sgn * 0.004], [lg.x1, yc, zi + sgn * 0.004], [lg.x1, y, zi + sgn * 0.004], [lg.x0, y, zi + sgn * 0.004], [0, 0, sgn], paintUp);
        }
        if (roof) {
          // the membrane turns up the inside of the parapets
          K.box("concrete", (x0 + ixMax) / 2, y + 0.075, izMax - 0.01, ixMax - x0, 0.15, 0.02, 0x8a877f, 4 | 32);
          K.box("concrete", (x0 + ixMax) / 2, y + 0.075, izMin + 0.01, ixMax - x0, 0.15, 0.02, 0x8a877f, 4 | 16);
          K.box("concrete", ixMax - 0.01, y + 0.075, (izMin + izMax) / 2, 0.02, 0.15, izMax - izMin - 0.04, 0x8a877f, 4 | 2);
          if (closed) K.box("concrete", ixMin + 0.01, y + 0.075, (izMin + izMax) / 2, 0.02, 0.15, izMax - izMin - 0.04, 0x8a877f, 4 | 1);
        }
      }
      // a dog-leg's half landings: floor, ceiling and their two edges
      for (const lg of H.landings) {
        yield 0;
        if (lg.L % 1 === 0) continue;
        const y = lg.y, yc = y - 0.2;
        K.plane("wood", lg.x0, lg.z0, lg.x1, lg.z1, y, upTint, false, K.floorLit(y));
        K.plane("plaster", lg.x0, lg.z0, lg.x1, lg.z1, yc, IN_CEIL, true, K.ceilLit(yc));
        const zi = lg.z0 <= izMin + 0.01 ? lg.z1 : lg.z0, sgn = lg.z0 <= izMin + 0.01 ? 1 : -1;
        K.quad("plaster", [lg.x0, yc, zi + sgn * 0.004], [lg.x1, yc, zi + sgn * 0.004], [lg.x1, y, zi + sgn * 0.004], [lg.x0, y, zi + sgn * 0.004], [0, 0, sgn], paintUp);
        K.quad("plaster", [lg.x1 + 0.004, yc, lg.z0], [lg.x1 + 0.004, yc, lg.z1], [lg.x1 + 0.004, y, lg.z1], [lg.x1 + 0.004, y, lg.z0], [1, 0, 0], paintUp);
      }
      /* ---- WALLS: plaster skin, skirting, window reveals, the door ------ */
      const faces = [
        { s: 0, n: -d / 2 + WT, inward: 1, a0: ixMin, a1: ixMax, glassN: -(d / 2 - 0.07) },
        { s: 1, n: d / 2 - WT, inward: -1, a0: ixMin, a1: ixMax, glassN: d / 2 - 0.07 },
        { s: 2, n: -w / 2 + WT, inward: 1, a0: izMin, a1: izMax, glassN: -(w / 2 - 0.07) },
        { s: 3, n: w / 2 - WT, inward: -1, a0: izMin, a1: izMax, glassN: w / 2 - 0.07 },
      ];
      for (let L = 0; L < storeys; L++) {
        yield 0;
        yield 0;
        const lg = L > 0 ? landingAt(L) : null;
        const y0 = L === 0 ? 0.08 : L * FH - 0.2;
        const y1 = L === storeys - 1 ? rTop : ceilOf(L);
        const paint = L === 0 ? paint0 : paintUp;
        for (const f of faces) {
          yield 0;
          let skirt = null;
          if (L > 0) {
            if (f.s === 2) skirt = lg ? [[lg.z0, lg.z1]] : [];
            else if (f.s === 3) skirt = null;
            else {
              skirt = [[sEdge, ixMax]];
              if (lg && ((f.s === 0 && lg.z0 <= izMin + 0.01) || (f.s === 1 && lg.z1 >= izMax - 0.01))) skirt.push([ixMin, sEdge]);
            }
          }
          yield 0;
          skinFace(K, { s: f.s, n: f.n, inward: f.inward, a0: f.a0, a1: f.a1, y0: y0, y1: y1, skirt: skirt,
            glassN: f.glassN, floor: L === 0 ? 0.08 : L * FH }, holes, paint, IN_TRIM);
        }
      }
      doorTrim(K, DOORW / 2, -d / 2, -d / 2 + WT, 0.08, FH - 0.7, IN_TRIM, 0x8f8a80);

      /* ---- THE STAIR ------------------------------------------------------
         Each flight is a closed stair: oak treads with a nosing over painted
         risers on a solid body whose underside is the sloped soffit, between
         two stringers, with a rail on every open side. Drawn from the plan's
         flight record (world/island_building.js), over the SAME treads its
         walk surface is: riser i at zb + i·going, tread i's top yb + i·rise,
         the last riser onto the landing at zt. */
      const railAlong = function (F, xr, pitch) {
        // newels at both ends, balusters, a sloped oak handrail 0.9 m over
        // the pitch line
        const zr0 = F.zb + F.dir * 0.15, zr1 = F.zt - F.dir * 0.1;
        const RH = 0.9;
        const hr0 = pitch(zr0) + RH, hr1 = pitch(zr1) + RH;
        K.hexa("flat", [[xr - 0.03, hr0 - 0.05, zr0], [xr + 0.03, hr0 - 0.05, zr0], [xr + 0.03, hr1 - 0.05, zr1], [xr - 0.03, hr1 - 0.05, zr1],
          [xr - 0.03, hr0, zr0], [xr + 0.03, hr0, zr0], [xr + 0.03, hr1, zr1], [xr - 0.03, hr1, zr1]], 0x5c3d26);
        for (const zn of [zr0, zr1]) {
          const yb = pitch(zn) + 0.02, yt = pitch(zn) + RH + 0.08;
          K.box("flat", xr, (yb + yt) / 2, zn, 0.08, yt - yb, 0.08, 0x5c3d26);
        }
        const nb = Math.max(2, Math.floor(Math.abs(zr1 - zr0) / 0.36));
        for (let j = 1; j < nb; j++) {
          const zn = zr0 + (zr1 - zr0) * j / nb;
          const yb = pitch(zn) + 0.04, yt = pitch(zn) + RH - 0.05;
          K.box("flat", xr, (yb + yt) / 2, zn, 0.025, yt - yb, 0.025, IN_TRIM, 1 | 2 | 16 | 32);
        }
      };
      yield 0;
      for (const F of H.flights) {
        yield 0;
        const dir = F.dir, g = F.going, rise = F.rise, n = F.risers;
        const xa = F.x0 + 0.04, xb = F.x1 - 0.04;
        // the pitch line, through every nosing (riser i's top edge)
        const pitch = function (z) { return F.yb + rise + (z - F.zb) * dir / g * rise; };
        const floorClamp = F.L0 === 0 ? 0.08 : F.yb - 0.2;
        const ySoff = function (z) { return Math.max(floorClamp, pitch(z) - 0.32); };
        for (let i = 1; i < n; i++) {
          yield 0;
          const z0 = F.zb + dir * (i - 1) * g, z1 = F.zb + dir * i * g;
          const top = F.yb + i * rise;
          // the body under this tread: flat top, sloped bottom (the soffit)
          const za = Math.min(z0, z1), zb2 = Math.max(z0, z1);
          const ya = ySoff(za), yb = ySoff(zb2), yt = top - 0.035;
          K.hexa("plaster", [[xa, ya, za], [xb, ya, za], [xb, yb, zb2], [xa, yb, zb2],
            [xa, yt, za], [xb, yt, za], [xb, yt, zb2], [xa, yt, zb2]], IN_TRIM);
          // the tread, 35 mm oak, its nosing 25 mm over the riser below
          const zn = z0 - dir * 0.025;
          K.box("wood", (xa + xb) / 2, top - 0.0175, (zn + z1) / 2, xb - xa, 0.035, Math.abs(z1 - zn), upTint);
        }
        // (the last riser is the landing slab's own edge at zt)
        // stringers both sides: a sloped board from the soffit to over the nosings
        const zS = F.zb, zE = F.zt;
        for (let sd = 0; sd < 2; sd++) {
          yield 0;
          const x0 = sd ? xb : F.x0 + 0.005, x1 = sd ? F.x1 - 0.005 : xa;
          const b0 = ySoff(zS) - 0.02, b1 = ySoff(zE) - 0.02, t0 = pitch(zS) + 0.07, t1 = pitch(zE) + 0.07;
          K.hexa("flat", [[x0, b0, zS], [x1, b0, zS], [x1, b1, zE], [x0, b1, zE],
            [x0, t0, zS], [x1, t0, zS], [x1, t1, zE], [x0, t1, zE]], IN_TRIM);
        }
        // a rail on every open side (the plan's guards are its colliders)
        for (const xo of F.open || []) railAlong(F, xo === F.x1 ? F.x1 - 0.03 : F.x0 + 0.03, pitch);
      }
      // THE STAIRWELL EDGES: a painted knee wall under an oak cap along each
      // upper floor's slab edge (open only where the landing meets the
      // floor), along a half landing's room side, and across the top
      // landing's edge over the well. The plan's guards; makeBuilding laid
      // their colliders.
      for (const gd of PL.guards) {
        yield 0;
        if (gd.kind === "rail") continue;
        const yb = gd.y0, h = gd.y1 - gd.y0 - 0.04;
        const along = gd.z1 - gd.z0 > gd.x1 - gd.x0;
        const cx = (gd.x0 + gd.x1) / 2, cz = (gd.z0 + gd.z1) / 2;
        const lx = gd.x1 - gd.x0, lz = gd.z1 - gd.z0;
        K.box("plaster", cx, yb + h / 2, cz, lx, h, lz, gd.L >= storeys ? 0xd8d4ca : paintUp, 63 & ~8);
        K.box("flat", cx, yb + h + 0.02, cz, along ? 0.14 : lx + 0.02, 0.04, along ? lz + 0.02 : 0.14, 0x5c3d26);
      }

      /* ---- THE ROOF ------------------------------------------------------
         The stair arrives in a BULKHEAD: the building's own walls carried up
         a storey round the stair, roofed, with a doorway onto the roof where
         the top landing is. Only on a roof the plan says is a place (no crown
         in the stairwell or over the roof, a clear apron at the door); every
         other roof is closed over the strip and has no way up. */
      const BH = IB.BH, bx1 = sEdge + IB.BXT;
      const crownIn = function (x0, x1, z0, z1, y0, y1) {
        for (const c of H.crown) if (c[1] > x0 && c[0] < x1 && c[5] > z0 && c[4] < z1 && c[3] > y0 && c[2] < y1) return true;
        return false;
      };
      const late = H.late;             // shell boxes laid after the facade flush
      const wallBox = function (x0, x1, z0, z1, y0, y1, solid) {
        late.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, H.color, true]);
        if (solid) {
          const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + y0, y1: gy + y1 };
          CBZ.colliders.push(c); cols.push(c);
        }
      };
      const BK = PL.roof.bulkhead;
      if (BK) {
        const yA = BK.y0, yB = BK.y1, DH = BK.doorH;
        const dz0 = PL.roof.door.z0, dz1 = PL.roof.door.z1;
        if (!H.bulkheadDone) {
          for (const wl of BK.walls) wallBox(wl.x0, wl.x1, wl.z0, wl.z1, wl.y0, wl.y1, wl.solid);
          // its roof: a slab, and over it the roofing, lapped 4 cm over every
          // edge as a drip; a ceiling under it
          late.push([(-w / 2 + bx1) / 2, yB + 0.0825, 0, bx1 + w / 2, 0.165, d, IN_STRUCT, true]);
          K.box("flat", (-w / 2 + bx1) / 2, yB + 0.195, 0, bx1 + w / 2 + 0.08, 0.06, d + 0.08, 0x8d8a83, 63 & ~8);
        }
        // inside: plaster on the three walls and the door wall's back, a light
        const P2 = 0xd8d4ca;
        K.quad("plaster", [-w / 2 + WT + 0.006, rTop - 0.2, izMin], [-w / 2 + WT + 0.006, rTop - 0.2, izMax], [-w / 2 + WT + 0.006, yB, izMax], [-w / 2 + WT + 0.006, yB, izMin], [1, 0, 0], P2);
        K.quad("plaster", [ixMin, rTop - 0.2, izMin + 0.006], [sEdge, rTop - 0.2, izMin + 0.006], [sEdge, yB, izMin + 0.006], [ixMin, yB, izMin + 0.006], [0, 0, 1], P2);
        K.quad("plaster", [ixMin, rTop - 0.2, izMax - 0.006], [sEdge, rTop - 0.2, izMax - 0.006], [sEdge, yB, izMax - 0.006], [ixMin, yB, izMax - 0.006], [0, 0, -1], P2);
        for (const r of solidRects(izMin, izMax, yA, yB, [{ a0: dz0, a1: dz1, y0: yA - 1, y1: yA + DH }]))
          K.quad("plaster", [sEdge - 0.006, r[2], r[0]], [sEdge - 0.006, r[2], r[1]], [sEdge - 0.006, r[3], r[1]], [sEdge - 0.006, r[3], r[0]], [-1, 0, 0], P2);
        K.plane("plaster", ixMin, izMin, sEdge, izMax, yB - 0.002, IN_CEIL, true, null);
        // the doorway's lining (the 12 cm reveal) and a threshold
        K.box("flat", sEdge + 0.06, yA + DH - 0.01, (dz0 + dz1) / 2, 0.12, 0.02, dz1 - dz0, IN_TRIM, 8);
        K.box("flat", sEdge + 0.06, yA + DH / 2, dz0 + 0.008, 0.12, DH, 0.016, IN_TRIM, 16);
        K.box("flat", sEdge + 0.06, yA + DH / 2, dz1 - 0.008, 0.12, DH, 0.016, IN_TRIM, 32);
        domeLight(K, ixMin + SW / 2, yB - 0.002, (izMin + izMax) / 2, 2.4, 0.2);
      }
      // the roof plant stays off the apron outside the bulkhead door
      const apronX1 = BK ? bx1 + IB.APRON + 0.2 : -Infinity;
      const onApron = function (x0, x1, z0, z1) {
        return BK && x0 < apronX1 && z1 > PL.roof.door.z0 - 0.2 && z0 < PL.roof.door.z1 + 0.2;
      };
      // ROOF PLANT: a condenser on a curb at the back of the roof (the thing
      // a flat roof actually carries), and two vent stacks, clear of the
      // stair, the parapet and any crown the facade stood there
      const hvacAt = function (x, z) {
        const hx = 0.5, hz = 0.5;
        if (x - hx < sEdge + 0.9 || x + hx > ixMax - 0.25 || z - hz < izMin + 0.25 || z + hz > izMax - 0.25) return false;
        if (crownIn(x - hx, x + hx, z - hz, z + hz, rTop, rTop + 1.1) || onApron(x - hx, x + hx, z - hz, z + hz)) return false;
        const y = rTop;
        K.box("flat", x, y + 0.05, z, 1.0, 0.1, 1.0, 0x55585c, 63 & ~8);
        K.box("flat", x, y + 0.46, z, 0.9, 0.72, 0.9, 0xb4b6b3, 63 & ~8);
        for (let j = 0; j < 5; j++) {
          const yy = y + 0.2 + j * 0.11;
          K.box("flat", x, yy, z - 0.452, 0.8, 0.018, 0.006, 0x3a3d40, 32);
          K.box("flat", x, yy, z + 0.452, 0.8, 0.018, 0.006, 0x3a3d40, 16);
          K.box("flat", x - 0.452, yy, z, 0.006, 0.018, 0.8, 0x3a3d40, 2);
          K.box("flat", x + 0.452, yy, z, 0.006, 0.018, 0.8, 0x3a3d40, 1);
        }
        K.disc("flat", x, y + 0.823, z, 0.34, 16, false, 0x2a2c2f);
        K.disc("flat", x, y + 0.826, z, 0.08, 8, false, 0x6d7073);
        const c = { minX: ox + x - hx, maxX: ox + x + hx, minZ: oz + z - hz, maxZ: oz + z + hz, ref: null, y0: gy + y, y1: gy + y + 0.84 };
        addCol(c);
        return true;
      };
      if (!H.crownsRoof && !hvacAt(ixMax - 0.95, izMax - 0.95)) hvacAt(ixMax - 0.95, izMin + 0.95);
      if (!H.crownsRoof) for (let j = 0; j < 2; j++) {
        const vx = sEdge + 1.2 + j * 0.9, vz = izMax - 0.35;
        if (vx > ixMax - 1.6 || crownIn(vx - 0.1, vx + 0.1, vz - 0.1, vz + 0.1, rTop, rTop + 0.6) || onApron(vx - 0.1, vx + 0.1, vz - 0.1, vz + 0.1)) continue;
        K.box("flat", vx, rTop + 0.28, vz, 0.11, 0.56, 0.11, 0x5f6164, 63 & ~8);
        K.box("flat", vx, rTop + 0.58, vz, 0.16, 0.04, 0.16, 0x4a4c4f);
        const c = { minX: ox + vx - 0.08, maxX: ox + vx + 0.08, minZ: oz + vz - 0.08, maxZ: oz + vz + 0.08, ref: null, y0: gy + rTop, y1: gy + rTop + 0.6 };
        addCol(c);
      }

      yield 0;
      const outM = yield* K.flushSteps(H.group, false);
      if (H.outMeshes) for (let i = 0; i < outM.length; i++) H.outMeshes.push(outM[i]);
      return covers;
    }

    /* ---- A BUILDING THAT FACES ITS STREET ---------------------------------
       makeBuilding lays every record (colliders, walk platforms, stair ramps
       and their AI links, glass panes, cover anchors) in world space as if
       the door were on -z, which it always was. A lot on the far side of a
       street needs its door on +z, -x or +x: the group turns (rotation.y =
       yaw, a quarter turn at a time) and every record the build appended is
       turned with it about the building's origin, so physics, AI and glass
       agree with what is drawn. A quarter turn keeps every AABB an AABB. */
    /* ---- ONE DRAW FOR A BUILDING'S SHELL -----------------------------------
       A house came out of the builder as ~40 meshes: thirteen wall boxes
       (each a collider's ref and a line-of-sight blocker), one merged mesh
       per facade colour (a dozen and more), the roof bulkhead, the door
       leaves. Every piece wears finishMat(colour, foot) — the same grime
       shader, a different colour. So the colour moves into the vertices and
       the whole opaque shell draws as ONE mesh in one white vertex-coloured
       grime material per foot height: the same lit pixel (lambert = light x
       colour x vertex colour either way), a twentieth of the draw calls.
       The originals a collider or the line-of-sight list points at stay in
       the group, hidden (r128's raycaster does not skip invisible meshes, and
       collision reads the rects), so physics, AI sight and collider.ref keep
       working; everything else is disposed. Glass (it shatters pane by
       pane), the interior (its own textures), lamps and anything moving stay
       their own meshes. The building group is untouched as a whole, so a
       quake still topples it as one piece and city/collapse.js still reads
       its solids (the baked shell carries its vertex colours into the
       fall). */
    const _finSet = new Set();
    const _bm = new THREE.Matrix4(), _bn = new THREE.Matrix3(), _bv = new THREE.Vector3();
    let _bakedProxyBox = null;
    function bakedProxyBox() {
      if (!_bakedProxyBox) {
        _bakedProxyBox = new THREE.BoxGeometry(1, 1, 1);
        _bakedProxyBox._shared = true;
      }
      return _bakedProxyBox;
    }
    function makeRestoreBox(o) {
      return function () {
        if (o.geometry === _bakedProxyBox && o.userData.bakedBox) {
          const sp = o.userData.bakedBox;
          o.geometry = new THREE.BoxGeometry(sp.w, sp.h, sp.d);
          o.scale.set(sp.sx, sp.sy, sp.sz);
          if (sp.mat) o.material = sp.mat;
          o.matrixAutoUpdate = true;
          o.updateMatrix();
        }
      };
    }
    function makeShellCut(restoreBox, mesh, start, count) {
      return function () { if (restoreBox) restoreBox(); shellCut(mesh, start, count); };
    }
    let bakeStats = { buildings: 0, meshesIn: 0, meshesOut: 0, hidden: 0 };
    function* bakeShell(group, gy) {
      _finSet.clear();
      finMats.forEach(function (m) { _finSet.add(m); });
      group.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
      const keep = new Set();
      const CL = CBZ.colliders;
      for (let i = 0; i < CL.length; i++) { const c = CL[i]; if (c.ref && c.ref.isMesh) keep.add(c.ref); if ((i & 2047) === 2047 && late()) yield 0; }
      const losSet = new Set(CBZ.losBlockers || []);
      const take = [];
      let total = 0;
      if (group.userData.roomsOn == null) group.userData.roomsOn = false;
      const rooms = group.userData.rooms || (group.userData.rooms = []);
      const roomsHide = group.userData.roomsOn !== true;
      // (group.traverse's own order, depth first, on the slice clock)
      const stack = [group];
      let seen = 0;
      while (stack.length) {
        const o = stack.pop();
        for (let c = o.children.length - 1; c >= 0; c--) stack.push(o.children[c]);
        if ((++seen & 63) === 63 && late()) yield 0;
        if (!o.isMesh) continue;
        total++;
        // the interior's own meshes (floors, plaster, furniture, fixtures):
        // nobody sees them from 60 m, so the LOD tick sleeps them out there
        if (o.name && o.name.indexOf("island-interior") === 0) {
          rooms.push(o);
          if (roomsHide) o.visible = false;
        }
        if (o.isInstancedMesh || !_finSet.has(o.material)) continue;
        let skip = false;
        for (let a = o; a && a !== group; a = a.parent) if (a.userData && a.userData.noBake) { skip = true; break; }
        if (skip) continue;
        const g = o.geometry;
        if (!g || !g.attributes.position || !g.attributes.normal) continue;
        take.push(o);
      }
      if (roomsHide) for (let ri = 0; ri < rooms.length; ri++) rooms[ri].visible = false;
      if (take.length < 2) return;
      yield 0;
      // Partition into chunks <= 65535 verts so every chunk uses Uint16Array
      // indices (2 B/idx vs 4 B/idx) and tight Int16 normalized positions.
      const chunks = [];
      let cur = [], curNv = 0, curNi = 0;
      for (const o of take) {
        const g = o.geometry, vc = g.attributes.position.count, ic = g.index ? g.index.count : vc;
        if (cur.length && curNv + vc > 65535) {
          chunks.push({ list: cur, nv: curNv, ni: curNi });
          cur = []; curNv = 0; curNi = 0;
        }
        cur.push(o); curNv += vc; curNi += ic;
      }
      if (cur.length) chunks.push({ list: cur, nv: curNv, ni: curNi });

      const ranges = new Map();          // original -> { mesh, start, count } in its merged chunk
      const matBaked = bakedMat(gy);
      let since = 0;
      for (let ci = 0; ci < chunks.length; ci++) {
        const ch = chunks[ci], nv = ch.nv, ni = ch.ni;
        const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3);
        const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        let v = 0, k = 0;
        const chunkRecs = [];
        for (const o of ch.list) {
          if (since > 600) { since = 0; if (late()) yield 0; }
          const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, c = o.material.color;
          const cr = Math.round((c.r < 0 ? 0 : c.r > 1 ? 1 : c.r) * 255);
          const cg = Math.round((c.g < 0 ? 0 : c.g > 1 ? 1 : c.g) * 255);
          const cb = Math.round((c.b < 0 ? 0 : c.b > 1 ? 1 : c.b) * 255);
          since += P.count;
          const cnt = g.index ? g.index.count : P.count;
          chunkRecs.push([o, k, cnt]);
          _bm.multiplyMatrices(inv, o.matrixWorld);
          _bn.getNormalMatrix(_bm);
          for (let i = 0; i < P.count; i++) {
            if ((i & 1023) === 1023 && late()) yield 0;
            _bv.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(_bm);
            const px = _bv.x, py = _bv.y, pz = _bv.z;
            if (px < minX) minX = px; if (px > maxX) maxX = px;
            if (py < minY) minY = py; if (py > maxY) maxY = py;
            if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
            const q3 = (v + i) * 3;
            pos[q3] = px; pos[q3 + 1] = py; pos[q3 + 2] = pz;
            _bv.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_bn).normalize();
            nor[q3] = Math.round((_bv.x < -1 ? -1 : _bv.x > 1 ? 1 : _bv.x) * 127);
            nor[q3 + 1] = Math.round((_bv.y < -1 ? -1 : _bv.y > 1 ? 1 : _bv.y) * 127);
            nor[q3 + 2] = Math.round((_bv.z < -1 ? -1 : _bv.z > 1 ? 1 : _bv.z) * 127);
            col[q3] = cr; col[q3 + 1] = cg; col[q3 + 2] = cb;
          }
          if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) { idx[k++] = I[i] + v; if ((i & 8191) === 8191 && late()) yield 0; } }
          else for (let i = 0; i < P.count; i++) idx[k++] = v + i;
          v += P.count;
        }
        const geo = new THREE.BufferGeometry();
        const hx = (maxX - minX) * 0.5, hy = (maxY - minY) * 0.5, hz = (maxZ - minZ) * 0.5;
        const maxHalf = Math.max(hx, hy, hz);
        let qCx = 0, qCy = 0, qCz = 0, qScale = 0;
        if (isFinite(maxHalf) && maxHalf <= 128) {
          qCx = (minX + maxX) * 0.5; qCy = (minY + maxY) * 0.5; qCz = (minZ + maxZ) * 0.5;
          qScale = Math.max(maxHalf, 1);
          const invS = 32767 / qScale;
          const qpos = new Int16Array(nv * 3);
          for (let j = 0, len = nv * 3; j < len; j += 3) {
            if ((j & 24575) === 0 && j > 0 && late()) yield 0;
            let qx = Math.round((pos[j] - qCx) * invS);
            let qy = Math.round((pos[j + 1] - qCy) * invS);
            let qz = Math.round((pos[j + 2] - qCz) * invS);
            qpos[j] = qx < -32767 ? -32767 : qx > 32767 ? 32767 : qx;
            qpos[j + 1] = qy < -32767 ? -32767 : qy > 32767 ? 32767 : qy;
            qpos[j + 2] = qz < -32767 ? -32767 : qz > 32767 ? 32767 : qz;
          }
          geo.setAttribute("position", new THREE.BufferAttribute(qpos, 3, true));
        } else {
          geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        }
        geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
        geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        yield* sphereSteps(geo);
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
        const mesh = new THREE.Mesh(geo, matBaked);
        if (qScale > 0) {
          mesh.position.set(qCx, qCy, qCz);
          mesh.scale.setScalar(qScale);
        }
        mesh.name = "island-shell";
        mesh.castShadow = true; mesh.receiveShadow = true;
        group.add(mesh);
        for (let ri = 0; ri < chunkRecs.length; ri++) {
          const rec = chunkRecs[ri];
          ranges.set(rec[0], { mesh: mesh, start: rec[1], count: rec[2] });
        }
      }
      let hidden = 0;
      const hid = group.userData.bakedHidden || (group.userData.bakedHidden = []);
      for (let ti = 0; ti < take.length; ti++) {
        const o = take[ti];
        if ((ti & 31) === 31 && late()) yield 0;
        if (keep.has(o) || losSet.has(o)) {
          o.visible = false; hidden++; hid.push(o);
          /* ITS TRIANGLES CAN LEAVE THE MERGED COPY. A disaster that takes this
             original away (a wall torn off into the flood, a panel the wind
             fells: systems/debris.js calls this when it hands the part to the
             body sim) folds its range of the merged index to nothing, so the
             building stops drawing a part that is now somewhere else. The
             island's reset puts every cut shell back (shellRestore). */
          const r = ranges.get(o);
          // On mobile, dispose hidden duplicate BoxGeometries after baking into island-shell,
          // replacing with one shared unit BoxGeometry scaled to match (preserves LOS raycasts)
          // and keeping a lightweight spec to reconstruct the box on tear/blast.
          let restoreBox = null;
          const g0 = o.geometry;
          if (CBZ.isMobileDevice && g0 && !g0._shared && o.children.length === 0 &&
              g0.parameters && g0.parameters.width != null && g0.parameters.height != null && g0.parameters.depth != null) {
            const gp = g0.parameters;
            const spec = { w: gp.width, h: gp.height, d: gp.depth, sx: o.scale.x, sy: o.scale.y, sz: o.scale.z, mat: o.material };
            o.userData.bakedBox = spec;
            g0.dispose();
            o.geometry = bakedProxyBox();
            o.scale.set(spec.sx * spec.w, spec.sy * spec.h, spec.sz * spec.d);
            o.updateMatrix();
            restoreBox = makeRestoreBox(o);
            o.userData.restoreBakedBox = restoreBox;
          }
          if (r) o.userData.shellCut = makeShellCut(restoreBox, r.mesh, r.start, r.count);
          // where it belongs, so the reset can put a taken original back
          o.userData.bakedHome = { parent: o.parent, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() };
          continue;
        }
        if (o.parent) o.parent.remove(o);
        if (o.geometry && !o.geometry._shared) o.geometry.dispose();
      }
      bakeStats.buildings++; bakeStats.meshesIn += total; bakeStats.meshesOut += total - take.length + chunks.length; bakeStats.hidden += hidden;
      take.length = 0; chunks.length = 0; ranges.clear(); keep.clear(); losSet.clear();
    }

    const cutShells = new Set();
    function shellCut(mesh, i0, n) {
      const g = mesh.geometry, I = g.index;
      if (!I || !(n > 0)) return;
      if (!mesh.userData.pristineIndex) mesh.userData.pristineIndex = I.array.slice();
      const A = I.array;
      for (let i = i0; i + 2 < i0 + n && i + 2 < A.length; i += 3) { A[i + 1] = A[i]; A[i + 2] = A[i]; }
      I.needsUpdate = true;
      cutShells.add(mesh);
    }
    function shellRestore() {
      cutShells.forEach(function (mesh) {
        const P = mesh.userData.pristineIndex, I = mesh.geometry && mesh.geometry.index;
        if (P && I) { I.array.set(P); I.needsUpdate = true; }
      });
      cutShells.clear();
    }

    function recSnap() {
      const L = CBZ.stairs && CBZ.stairs.links ? CBZ.stairs.links() : null;
      return { c: CBZ.colliders.length, p: CBZ.platforms.length, l: L ? L.length : 0, lid: CBZ.stairs && CBZ.stairs.nextId ? CBZ.stairs.nextId() : 0, g: allGlass.length };
    }
    function* orientRecords(snap, ox, oz, yaw, extra) {
      const co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
      if (co === 1 && si === 0) return;
      // three.js rotation.y: local (dx, dz) -> (dx cos + dz sin, -dx sin + dz cos)
      const T = function (X, Z, out) { const dx = X - ox, dz = Z - oz; out.x = ox + dx * co + dz * si; out.z = oz - dx * si + dz * co; return out; };
      const D = function (ux, uz, out) { out.x = ux * co + uz * si; out.z = -ux * si + uz * co; return out; };
      const a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
      const box = function (r) {
        T(r.minX, r.minZ, a); T(r.maxX, r.maxZ, b);
        r.minX = Math.min(a.x, b.x); r.maxX = Math.max(a.x, b.x); r.minZ = Math.min(a.z, b.z); r.maxZ = Math.max(a.z, b.z);
      };
      const done = new Set();
      const C = CBZ.colliders;
      for (let i = snap.c; i < C.length; i++) {
        if ((i & 255) === 255 && late()) yield 0;
        const c = C[i]; if (done.has(c)) continue; done.add(c);
        box(c);
        if (c.cx != null && c.yaw != null) { T(c.cx, c.cz, a); c.cx = a.x; c.cz = a.z; c.yaw += yaw; }
      }
      const P = CBZ.platforms;
      for (let i = snap.p; i < P.length; i++) {
        if ((i & 255) === 255 && late()) yield 0;
        const p = P[i]; if (done.has(p)) continue; done.add(p);
        const xc = (p.minX + p.maxX) / 2, zc = (p.minZ + p.maxZ) / 2;
        box(p);
        const r = p.ramp;
        if (r && r.dir) {
          T(r.ox, r.oz, a); r.ox = a.x; r.oz = a.z; D(r.dx, r.dz, a); r.dx = a.x; r.dz = a.z;
        } else if (r) {
          // an axis ramp: its two ends on the footprint's centre line
          const p0 = r.axis === "x" ? T(r.x0, zc, { x: 0, z: 0 }) : T(xc, r.z0, { x: 0, z: 0 });
          const p1 = r.axis === "x" ? T(r.x1, zc, { x: 0, z: 0 }) : T(xc, r.z1, { x: 0, z: 0 });
          delete r.axis; delete r.x0; delete r.x1; delete r.z0; delete r.z1;
          if (Math.abs(p1.x - p0.x) > Math.abs(p1.z - p0.z)) { r.axis = "x"; r.x0 = p0.x; r.x1 = p1.x; }
          else { r.z0 = p0.z; r.z1 = p1.z; }
        }
        if (p.obb) { T(p.obb.cx, p.obb.cz, a); p.obb.cx = a.x; p.obb.cz = a.z; D(p.obb.ux, p.obb.uz, a); p.obb.ux = a.x; p.obb.uz = a.z; }
      }
      const L = CBZ.stairs && CBZ.stairs.links ? CBZ.stairs.links() : null;
      // (this building's links by id, not by where the list stood: an island
      // dropped behind you while this one builds takes ITS links out of the
      // list, and every index after them moves down)
      let l0 = Math.min(snap.l, L ? L.length : 0);
      if (L && snap.lid) { while (l0 > 0 && L[l0 - 1].id >= snap.lid) l0--; while (l0 < L.length && L[l0].id < snap.lid) l0++; }
      if (L) for (let i = l0; i < L.length; i++) {
        for (const pt of L[i].path) { if (done.has(pt)) continue; done.add(pt); T(pt.x, pt.z, a); pt.x = a.x; pt.z = a.z; }
      }
      const quarter = si !== 0;
      for (let i = snap.g; i < allGlass.length; i++) {
        const gp = allGlass[i]; if (done.has(gp)) continue; done.add(gp);
        T(gp.x, gp.z, a); gp.x = a.x; gp.z = a.z;
        if (quarter && gp.horiz != null) gp.horiz = !gp.horiz;
      }
      if (extra) for (const pt of extra) { if (done.has(pt)) continue; done.add(pt); T(pt.x, pt.z, a); pt.x = a.x; pt.z = a.z; }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }

    // a world rect (a lot) in a building's own frame (the inverse of its turn)
    function localFence(r, ox, oz, yaw) {
      if (!r) return null;
      const co = Math.round(Math.cos(yaw || 0)), si = Math.round(Math.sin(yaw || 0));
      const L = function (X, Z) { const wx = X - ox, wz = Z - oz; return [wx * co - wz * si, wx * si + wz * co]; };
      const a = L(r.x0, r.z0), b = L(r.x1, r.z1);
      return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
    }

    /* ============================================================
       THE STREET DOOR. Every building's entrance used to be a bare hole: the
       "doors" were two flat brown planks folded back flat against the inside
       walls, so from the street you saw them edge-on or not at all, and a
       bank, a cottage and a town hall all had the same one. This builds a
       real door set in the opening, by what the building is:

         home    a pair of panelled entry doors in a painted colour (raised
                 panels below, a glazed light with glazing bars above on
                 some), a knob and a letter plate
         shop    glazed shop doors: stiles and rails round full glass, a push
                 bar, a kick plate, a dark or a timber frame
         civic   tall panelled doors, three panels a leaf, long brass pulls

       Each has a frame in the opening, a head, a glazed transom over the
       doors and a metal threshold. The leaves stand AJAR into the room (the
       street door of a building people run into when the wave comes is never
       shut, and never in the way: they are not colliders), which is also
       what shows them: an open door seen from the street is a door.
       One merged mesh a building, plus one for its glass. */
    let _doorMat = null, _doorGlassMat = null;
    function doorMats() {
      if (!_doorMat) {
        _doorMat = new THREE.MeshLambertMaterial({ vertexColors: true });
        _doorMat.name = "island-door";
        _doorGlassMat = new THREE.MeshLambertMaterial({ color: 0x3f6470, transparent: true, opacity: 0.38, depthWrite: false });
        _doorGlassMat.name = "island-door-glass";
      }
      return _doorMat;
    }
    // (one list for both games: city/facade_openings.js FO.DOOR_PAINTS)
    const DOOR_PAINTS = (CBZ.facadeOpenings && CBZ.facadeOpenings.DOOR_PAINTS) || [0x24503a, 0x1c3460, 0x8a2420, 0x1c1c1c, 0x6e4526, 0xe6e0d2, 0x35606e, 0x9a7222];
    const DOOR_SHOPS = [0x1c1c1e, 0x2a2622, 0x5a3d24, 0x1f3a2c, 0x33383d, 0x6b4a2a];
    const DOOR_CIVIC = [0x4a2f1a, 0x3a2a1c, 0x24352c, 0x2a2622];
    function doorKindOf(kind) {
      if (kind === "house" || kind === "villa") return "home";
      if (kind === "civic") return "civic";
      return "shop";
    }
    /* THE DOORS SWING, AND STAY WHERE THEY ARE LEFT. They start shut. Run into
       one (you or anybody else) and it is shoved open AWAY from you, the way
       you are going, and it stays open: nothing closes a door but a person.
       Stand at one and press E to shut it, or to open it without walking
       through. A leaf is never a collider: it is already swinging when you
       reach it. */
    const DOORS = CBZ._islandDoors || (CBZ._islandDoors = []);   // one list, one stepper, however many islands are built
    function doorSet(bgroup, o) {
      // o: { w (opening), h (opening top), z0 (wall outer face), wt, kind, seed, floorY }
      doorMats();
      const rgb = function (hex, k) {
        // authored as you see them: this renderer treats material colour as LINEAR and lifts it on screen
        const lin = function (v) { return Math.pow(v / 255, 2.2); };
        k = k == null ? 1 : k; return [lin((hex >> 16) & 255) * k, lin((hex >> 8) & 255) * k, lin(hex & 255) * k];
      };
      const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      const CORN = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      const newBuf = function () { return { P: [], N: [], C: [], GP: [], GN: [] }; };
      const box = function (B, cx, cy, cz, sx, sy, sz, hex, glass, shade) {
        const c = glass ? null : rgb(hex, shade), hx = sx / 2, hy = sy / 2, hz = sz / 2;
        for (const f of FACES) {
          // two axes across the face, ordered so the triangle winds outward
          const u = f[0] ? [0, 1, 0] : f[1] ? [0, 0, 1] : [1, 0, 0];
          const v = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
          for (const q of CORN) {
            (glass ? B.GP : B.P).push(cx + f[0] * hx + u[0] * q[0] * hx + v[0] * q[1] * hx,
              cy + f[1] * hy + u[1] * q[0] * hy + v[1] * q[1] * hy, cz + f[2] * hz + u[2] * q[0] * hz + v[2] * q[1] * hz);
            (glass ? B.GN : B.N).push(f[0], f[1], f[2]);
            if (!glass) B.C.push(c[0], c[1], c[2]);
          }
        }
      };
      const meshOf = function (B, parent) {
        const geo = new THREE.BufferGeometry();
        const ni = new Int8Array(B.N.length);
        for (let i = 0; i < B.N.length; i++) ni[i] = Math.round((B.N[i] < -1 ? -1 : B.N[i] > 1 ? 1 : B.N[i]) * 127);
        const cu = new Uint8Array(B.C.length);
        for (let i = 0; i < B.C.length; i++) cu[i] = Math.round((B.C[i] < 0 ? 0 : B.C[i] > 1 ? 1 : B.C[i]) * 255);
        geo.setAttribute("position", new THREE.Float32BufferAttribute(B.P, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(ni, 3, true));
        geo.setAttribute("color", new THREE.BufferAttribute(cu, 3, true));
        const m = new THREE.Mesh(geo, _doorMat);
        m.name = "island-door"; m.castShadow = false; m.receiveShadow = true;
        parent.add(m);
        if (B.GP.length) {
          const gg = new THREE.BufferGeometry();
          const gni = new Int8Array(B.GN.length);
          for (let i = 0; i < B.GN.length; i++) gni[i] = Math.round((B.GN[i] < -1 ? -1 : B.GN[i] > 1 ? 1 : B.GN[i]) * 127);
          gg.setAttribute("position", new THREE.Float32BufferAttribute(B.GP, 3));
          gg.setAttribute("normal", new THREE.BufferAttribute(gni, 3, true));
          const gm = new THREE.Mesh(gg, _doorGlassMat);
          gm.name = "island-door-glass"; gm.castShadow = false; gm.renderOrder = 2;
          m.add(gm);
        }
        return m;
      };
      const h01 = function (k) { const v = Math.sin((o.seed + k * 7.13) * 127.1) * 43758.5453; return v - Math.floor(v); };
      const kind = o.kind, W = o.w, fy = o.floorY || 0.06;
      const zc = o.z0 + o.wt * 0.5;                      // the frame sits mid-wall
      const leafTop = Math.min(o.h - 0.42, kind === "civic" ? 2.55 : 2.14);
      const FR = 0.07;                                   // frame section
      const frameHex = kind === "shop" ? DOOR_SHOPS[(h01(1) * DOOR_SHOPS.length) | 0] : kind === "civic" ? 0x3a2a1c : 0xf0ece2;
      const brass = 0xc79a3e, steel = 0xa9aeb2;
      // ---- the frame: jambs, head, the transom bar and the glass over it
      const FB = newBuf();
      box(FB, -W / 2 + FR / 2, (fy + o.h) / 2, zc, FR, o.h - fy, 0.14, frameHex);
      box(FB, W / 2 - FR / 2, (fy + o.h) / 2, zc, FR, o.h - fy, 0.14, frameHex);
      box(FB, 0, o.h - FR / 2, zc, W, FR, 0.14, frameHex);
      box(FB, 0, leafTop + FR / 2, zc, W - FR * 2, FR, 0.14, frameHex);
      if (o.h - FR - (leafTop + FR) > 0.12) {
        box(FB, 0, (leafTop + FR + o.h - FR) / 2, zc, W - FR * 2, o.h - FR - (leafTop + FR), 0.012, 0, true);
        if (kind !== "shop") box(FB, 0, (leafTop + FR + o.h - FR) / 2, zc, 0.03, o.h - FR - (leafTop + FR), 0.03, frameHex);
      }
      box(FB, 0, fy + 0.012, zc, W - FR * 2, 0.024, o.wt + 0.06, steel, false, 0.8);   // threshold
      const frame = meshOf(FB, bgroup);
      // ---- the leaves, each its own mesh on its hinge
      const lw = (W - FR * 2) / 2 - 0.006, lh = leafTop - fy - 0.02, T = 0.046;
      const paint = kind === "home" ? DOOR_PAINTS[(h01(2) * DOOR_PAINTS.length) | 0]
        : kind === "civic" ? DOOR_CIVIC[(h01(2) * DOOR_CIVIC.length) | 0] : frameHex;
      const lite = kind === "home" && h01(3) < 0.55;     // a glazed light in the upper part
      const rec = { g: bgroup, frame: frame, w: W, zc: zc, leaves: [], t: 0, hold: 0, shove: false, pd: 9, ps: 1, pAt: -1 };
      for (const sg of [-1, 1]) {
        const B = newBuf();
        const cx = -sg * lw / 2, cy = fy + 0.02 + lh / 2;   // hinge-local: the leaf runs from the hinge to the middle
        const L = function (x, y, sx, sy, sz, hex, glass, shade) { box(B, cx + x * -sg, cy + y, 0, sx, sy, sz, hex, glass, shade); };
        if (kind === "shop") {
          const ST = 0.085, TOP = 0.10, BOT = 0.24;
          L(-lw / 2 + ST / 2, 0, ST, lh, T, paint); L(lw / 2 - ST / 2, 0, ST, lh, T, paint);
          L(0, lh / 2 - TOP / 2, lw - ST * 2, TOP, T, paint); L(0, -lh / 2 + BOT / 2, lw - ST * 2, BOT, T, paint);
          L(0, (BOT - TOP) / 2, lw - ST * 2, lh - TOP - BOT, 0.012, 0, true);
          L(0, -lh / 2 + BOT / 2, lw - ST * 2 - 0.04, BOT - 0.06, T + 0.012, steel, false, 0.75);      // kick plate
          L(0, 1.05 - lh / 2, lw - 0.1, 0.035, T + 0.11, steel);                                       // push bar
          L(-lw / 2 + ST / 2, 1.05 - lh / 2, 0.03, 0.035, T + 0.11, steel); L(lw / 2 - ST / 2, 1.05 - lh / 2, 0.03, 0.035, T + 0.11, steel);
        } else {
          L(0, 0, lw, lh, T, paint);
          const pw = lw - 0.26, R = T + 0.022;
          const rows = kind === "civic" ? [[0.16, 0.62], [0.86, 0.92], [1.86, 0.5]] : lite ? [[0.16, 0.78]] : [[0.16, 0.78], [1.06, 0.92]];
          for (const r of rows) {
            if (r[0] + r[1] > lh - 0.1) continue;
            L(0, r[0] + r[1] / 2 - lh / 2, pw, r[1], R, paint, false, 0.8);                        // the field of the panel
            L(0, r[0] + r[1] / 2 - lh / 2, pw - 0.1, r[1] - 0.1, R + 0.014, paint, false, 1.12);   // its raised centre
          }
          if (lite) {
            const y0 = 1.08, hh = Math.min(0.86, lh - y0 - 0.14);
            L(0, y0 + hh / 2 - lh / 2, pw, hh, 0.012, 0, true);
            L(0, y0 + hh / 2 - lh / 2, pw + 0.05, 0.03, R, paint, false, 1.1);
            L(0, y0 + hh / 2 - lh / 2, 0.03, hh + 0.05, R, paint, false, 1.1);
            L(0, y0 - 0.02 - lh / 2, pw + 0.06, 0.04, R + 0.01, paint, false, 1.1);
            L(0, y0 + hh + 0.02 - lh / 2, pw + 0.06, 0.04, R + 0.01, paint, false, 1.1);
          }
          if (kind === "civic") L(lw / 2 - 0.09, 1.15 - lh / 2, 0.028, 0.5, T + 0.075, brass);
          else {
            L(lw / 2 - 0.075, 1.02 - lh / 2, 0.05, 0.16, T + 0.02, brass, false, 0.9);       // back plate
            L(lw / 2 - 0.075, 1.04 - lh / 2, 0.055, 0.055, T + 0.13, brass);                 // the knob
            if (sg > 0) L(-0.02, 0.98 - lh / 2, 0.24, 0.05, T + 0.014, brass, false, 0.95);  // letter plate
          }
        }
        const m = meshOf(B, bgroup);
        m.position.set(sg * (W / 2 - FR), 0, zc);
        m.userData.mover = true;
        rec.leaves.push({ m: m, sg: sg, a: 0, k: 0.85 + 0.3 * h01(6 + sg) });
      }
      DOORS.push(rec);
      hookDoors();
      return rec;
    }
    /* THE SHUT DOORS ARE DRAWN AS ONE. Every frame, leaf and pane in a street was
       a draw call of its own (48 of the 209 a phone made for the island), and
       nearly all of them stand shut all match. So two dozen doors at a time are
       also one mesh, and their glass another, and whatever is in those is left out of
       the picture while the picture is taken. NOTHING ELSE CHANGES: every door
       is still its own mesh, visible, where it was, for everything that asks
       (the hand that opens it, the ray of a tap, a house coming down). Asked
       again for every picture: a leaf that has swung, a door or a house that
       has moved, gone, been hidden or been given another material draws itself
       from that picture on, and comes back when it is as it was. */
    const SHUT = CBZ._islandShut || (CBZ._islandShut = { sets: [], away: [], hooked: null });
    function doorPieces(D) {
      const L = [{ m: D.frame, D: D, leaf: null }];
      for (const lf of D.leaves) L.push({ m: lf.m, D: D, leaf: lf });
      return L;
    }
    // (its numbers are given up once the GPU has them: world/archipelago.js ONE COPY)
    function readable(m) {
      if (!m.geometry) return false;
      for (const k in m.geometry.attributes) if (m.geometry.attributes[k]._cbzGone) return false;
      return true;
    }
    function under(o, top) { for (; o; o = o.parent) if (o === top) return true; else if (o.visible === false) return false; return false; }
    // (a lot of doors at a time and a lot a picture: a whole island's at once was
    // a picture that came late)
    const LOT = 24;
    function joinDoors(root) {
      let lot = 0;
      const pieces = [], M = new THREE.Matrix4(), inv = new THREE.Matrix4();
      for (const D of DOORS) {
        if (D.asked || D.g.parent !== root) continue;
        if (++lot > LOT) break;
        D.asked = true;
        const L = doorPieces(D);
        if (L.every(function (q) { return q.m && q.m.parent === D.g && readable(q.m) && (!q.m.children[0] || readable(q.m.children[0])); })) for (const q of L) pieces.push(q);
      }
      if (!pieces.length) return;
      root.updateWorldMatrix(true, false); inv.copy(root.matrixWorld).invert();
      const build = function (glass) {
        const src = pieces.map(function (q) { return glass ? q.m.children[0] || null : q.m; });
        let n = 0; for (const m of src) if (m) n += m.geometry.attributes.position.count;
        if (!n) return null;
        const P = new Float32Array(n * 3), R = new Float32Array(n * 3), C = glass ? null : new Uint8Array(n * 3), I = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
        let at = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
        for (let i = 0; i < src.length; i++) {
          const m = src[i]; if (!m) continue;
          const q = pieces[i], A = m.geometry.attributes, c = A.position.count, a0 = q.leaf ? q.leaf.m.rotation.y : 0;
          // (where it stands shut, whatever way it is swinging as this is made)
          if (a0) q.leaf.m.rotation.y = 0;
          m.updateWorldMatrix(true, false); M.multiplyMatrices(inv, m.matrixWorld);
          if (a0) { q.leaf.m.rotation.y = a0; m.updateWorldMatrix(true, false); }
          // (fifty thousand corners in the first picture of an island: straight
          // off the numbers. A house is turned, never stretched, so its normals
          // turn as its corners do)
          const e = M.elements, p = A.position.array, r = A.normal.array, f = A.normal.normalized ? 1 / 127 : 1;
          for (let k = 0, o = at * 3; k < c * 3; k += 3, o += 3) {
            const x = p[k], y = p[k + 1], z = p[k + 2], u = r[k] * f, w = r[k + 1] * f, t = r[k + 2] * f;
            const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
            P[o] = X; P[o + 1] = Y; P[o + 2] = Z;
            if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
            R[o] = e[0] * u + e[4] * w + e[8] * t; R[o + 1] = e[1] * u + e[5] * w + e[9] * t; R[o + 2] = e[2] * u + e[6] * w + e[10] * t;
          }
          for (let k = 0; k < c; k++) I[at + k] = at + k;
          if (C) C.set(A.color.array, at * 3);
          q[glass ? "g0" : "p0"] = at; q[glass ? "gn" : "pn"] = c;
          at += c;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(P, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(R, 3));
        if (C) g.setAttribute("color", new THREE.BufferAttribute(C, 3, true));
        g.setIndex(new THREE.BufferAttribute(I, 1)); g.index.setUsage(THREE.DynamicDrawUsage);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
        const first = src.find(Boolean), one = new THREE.Mesh(g, first.material);
        one.name = glass ? "island-doors-shut-glass" : "island-doors-shut";
        one.castShadow = false; one.receiveShadow = first.receiveShadow; one.renderOrder = first.renderOrder;
        one.matrixAutoUpdate = false; one.raycast = function () {};      // (a ray finds the door itself)
        root.add(one);
        return one;
      };
      const set = { root: root, mesh: build(false), glass: build(true), pieces: pieces };
      for (const q of pieces) {
        const g = q.D.g;
        q.in = true; q.mat = q.m.material; q.pane = q.m.children[0] || null; q.gmat = q.pane && q.pane.material; q.x = q.m.position.x; q.y = q.m.position.y; q.z = q.m.position.z;
        q.gp = g.position.clone(); q.gq = g.quaternion.clone(); q.gs = g.scale.clone();
      }
      SHUT.sets.push(set);
    }
    function asJoined(q, root) {
      const m = q.m, g = q.D.g, p = m.position, r = m.rotation;
      return g.parent === root && m.parent === g && g.visible !== false && m.visible !== false && m.material === q.mat &&
        r.y === 0 && r.x === 0 && r.z === 0 && p.x === q.x && p.y === q.y && p.z === q.z && m.scale.x === 1 &&
        (!q.pane || (q.pane.parent === m && q.pane.visible !== false && q.pane.material === q.gmat)) &&
        g.position.equals(q.gp) && g.quaternion.equals(q.gq) && g.scale.equals(q.gs);
    }
    function range(one, at, n, on) {
      const ix = one.geometry.index, a = ix.array;
      for (let i = 0; i < n; i++) a[at + i] = on ? at + i : at;            // (out: triangles with no area)
      ix.addUpdateRange(at, n); ix.needsUpdate = true;
    }
    function beforeDoors() {
      afterDoors();
      const S = CBZ.scene;
      for (let i = 0; i < DOORS.length; i++) if (!DOORS[i].asked && DOORS[i].g.parent && under(DOORS[i].g, S)) { joinDoors(DOORS[i].g.parent); break; }
      for (let i = SHUT.sets.length - 1; i >= 0; i--) {
        const B = SHUT.sets[i];
        // (an island taken down takes its doors with it; nothing here may hold on to it)
        if (!B.mesh || B.mesh.parent !== B.root || !B.root.parent) { SHUT.sets.splice(i, 1); continue; }
        B.mesh.matrixWorld.copy(B.root.matrixWorld); if (B.glass) B.glass.matrixWorld.copy(B.root.matrixWorld);
        for (let k = 0; k < B.pieces.length; k++) {
          const q = B.pieces[k], ok = asJoined(q, B.root);
          if (ok !== q.in) { q.in = ok; range(B.mesh, q.p0, q.pn, ok); if (q.pane && B.glass) range(B.glass, q.g0, q.gn, ok); }
          if (ok) { q.m.visible = false; SHUT.away.push(q.m); }
        }
      }
    }
    function afterDoors() { const A = SHUT.away; for (let i = 0; i < A.length; i++) A[i].visible = true; A.length = 0; }
    function hookDoors() {
      const S = CBZ.scene;
      if (!S || SHUT.hooked === S) return;
      SHUT.hooked = S;
      const before = S.onBeforeRender, after = S.onAfterRender;
      S.onBeforeRender = function () { if (before) before.apply(this, arguments); beforeDoors(); };
      S.onAfterRender = function () { afterDoors(); if (after) after.apply(this, arguments); };
    }
    function doorAttached(g) {
      if (!g || !g.parent) return false;
      let p = g;
      while (p.parent) p = p.parent;
      return !CBZ.scene || p === CBZ.scene;
    }
    /* one pass a frame over the doors near the lens: who is at each doorway,
       which way they are going, and the leaves following */
    const _doorActors = [];
    function stepDoors(dt) {
      if (!DOORS.length || !(dt > 0)) return;
      hookDoors(); afterDoors();                         // (a draw that threw half way)
      if (CBZ.now != null) { if (CBZ.now === CBZ._islandDoorAt) return; CBZ._islandDoorAt = CBZ.now; }   // once a tick, whoever calls
      const cam = CBZ.camera ? CBZ.camera.position : null;
      const A = _doorActors; A.length = 0;
      const pl = CBZ.player;
      if (pl && pl.pos && !pl.dead) A.push(pl.pos);
      const bots = CBZ.bots || [];
      for (let i = 0; i < bots.length; i++) { const b = bots[i]; if (b && b.pos && !b.dead) A.push(b.pos); }
      for (let i = DOORS.length - 1; i >= 0; i--) {
        const D = DOORS[i], g = D.g;
        if (!doorAttached(g)) { DOORS.splice(i, 1); continue; }
        const gx = g.position.x, gy = g.position.y, gz = g.position.z;
        if (cam && (cam.x - gx) * (cam.x - gx) + (cam.z - gz) * (cam.z - gz) > 140 * 140) continue;
        const co = Math.cos(g.rotation.y), si = Math.sin(g.rotation.y);
        if (D.hold > 0) D.hold -= dt;
        let near = 9, nside = 0, mine = false;
        for (let k = 0; k < A.length; k++) {
          const p = A[k], wx = p.x - gx, wz = p.z - gz;
          if (wx * wx + wz * wz > 900 || Math.abs(p.y - gy) > 2.6) continue;
          const lx = wx * co - wz * si, lz = wx * si + wz * co - D.zc;    // the doorway's own frame
          if (Math.abs(lx) > D.w / 2 + 0.2) continue;
          const d = Math.abs(lz);
          if (k === 0 && pl && p === pl.pos && d < 2.4) { D.pd = d; D.ps = lz < 0 ? 1 : -1; D.pAt = CBZ.now; }
          if (d < near) { near = d; nside = lz < 0 ? 1 : -1; mine = !!pl && p === pl.pos; }           // outside shoves it in, inside shoves it out
        }
        // somebody is ON the door: it goes the way they are going, never back at them
        if (near < 1.0 && !(D.hold > 0)) {
          const push = nside * 1.5;
          if (nside < 0 && D.jam > 0) {                                  // snow banked on the step (systems/blizzard.js): it gives a hand's width, and has to be worked
            if (!mine) D.jam -= dt;
            D.t = -0.10 - 0.16 * (1 - D.jam / (D.jam0 || 1));
          } else D.t = nside > 0 ? Math.max(D.t || 0, push) : Math.min(D.t || 0, push);
        }
        const target = D.t || 0;
        let moving = false;
        for (const lf of D.leaves) {
          const t = target * lf.k, da = t - lf.a;
          if (Math.abs(da) < 0.0005) continue;
          const rate = (D.shove ? 3.2 : 11) * dt;                        // a shove is fast, a hand on the door is not
          lf.a += Math.max(-rate, Math.min(rate, da));
          lf.m.rotation.y = lf.sg * lf.a;
          moving = true;
        }
        if (!moving) D.shove = false;
        D.moving = moving;
      }
    }
    CBZ._islandDoorTick = stepDoors;
    // which side of a doorway a point is on (+1 outside, -1 in the room), and how far from its plane
    function doorSide(D, pos, out) {
      const g = D.g, co = Math.cos(g.rotation.y), si = Math.sin(g.rotation.y);
      const wx = pos.x - g.position.x, wz = pos.z - g.position.z;
      const lz = wx * si + wz * co - D.zc;
      out.lx = wx * co - wz * si; out.d = Math.abs(lz); out.side = lz < 0 ? 1 : -1;
      return out;
    }
    const _ds = {};
    function doorToggle(D) {
      const pl = CBZ.player;
      const open = Math.abs(D.leaves[0].a) > 0.15;
      const sd = pl && pl.pos ? doorSide(D, pl.pos, _ds).side : 1;
      D.t = open ? 0 : sd * 1.45;                        // shut it, or open it away from you
      D.hold = 0.9; D.shove = true;
      return true;
    }
    // E at a door: shut it if it is open, open it if it is shut
    CBZ._islandDoorUse = function () {
      const pl = CBZ.player;
      if (!pl || !pl.pos || pl.dead) return false;
      let best = null, bd = 2.2;
      for (const D of DOORS) {
        if (!doorAttached(D.g) || Math.abs(pl.pos.y - D.g.position.y) > 2.6) continue;
        doorSide(D, pl.pos, _ds);
        if (Math.abs(_ds.lx) > D.w / 2 + 0.6 || !(_ds.d < bd)) continue;
        bd = _ds.d; best = D;
      }
      return best ? doorToggle(best) : false;
    };
    /* ON A TOUCH SCREEN THERE IS NO E: you tap the door. A tap (a finger down
       and up in the same place, not a drag to look round) is cast into the
       scene, and if it lands on a door within arm's reach of you, anywhere
       on either leaf, that door does what E would do. */
    CBZ._islandDoorTap = function (cx, cy) {
      const pl = CBZ.player, cam = CBZ.camera, cv = CBZ.renderer && CBZ.renderer.domElement;
      if (!pl || !pl.pos || pl.dead || !cam || !cv) return false;
      const r = cv.getBoundingClientRect();
      if (!(r.width > 0) || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return false;
      const ray = CBZ._islandDoorRay || (CBZ._islandDoorRay = new THREE.Raycaster());
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), cam);
      let best = null, bd = 1e9;
      for (const D of DOORS) {
        if (!doorAttached(D.g)) continue;
        const dx = pl.pos.x - D.g.position.x, dz = pl.pos.z - D.g.position.z;
        if (dx * dx + dz * dz > 30 * 30 || Math.abs(pl.pos.y - D.g.position.y) > 2.6) continue;
        doorSide(D, pl.pos, _ds);
        if (_ds.d > 3.2 || Math.abs(_ds.lx) > D.w / 2 + 2.2) continue;   // arm's reach of the doorway
        for (const lf of D.leaves) {
          const hit = ray.intersectObject(lf.m, true);
          if (hit.length && hit[0].distance < bd) { bd = hit[0].distance; best = D; }
        }
        // the doorway itself is the door too: an open leaf has swung away from where it was
        {
          const g = D.g, co = Math.cos(g.rotation.y), si = Math.sin(g.rotation.y), O = ray.ray.origin, V = ray.ray.direction;
          const ox = O.x - g.position.x, oz = O.z - g.position.z;
          const lz0 = ox * si + oz * co, vz = V.x * si + V.z * co;
          if (Math.abs(vz) > 1e-4) {
            const t = (D.zc - lz0) / vz;
            if (t > 0 && t < bd) {
              const lx = (ox + V.x * t) * co - (oz + V.z * t) * si, ly = O.y + V.y * t - g.position.y;
              if (Math.abs(lx) < D.w / 2 && ly > 0 && ly < 2.3) { bd = t; best = D; }
            }
          }
        }
      }
      return best ? doorToggle(best) : false;
    };
    if (typeof window !== "undefined" && !CBZ._islandDoorKey) {
      CBZ._islandDoorKey = true;
      window.addEventListener("keydown", function (e) {
        if (e.repeat || (e.key !== "e" && e.key !== "E")) return;
        const g = CBZ.game;
        if (!g || g.state !== "playing" || !(CBZ.islandModeOn ? CBZ.islandModeOn(g.mode) : g.mode === "survival")) return;
        CBZ._islandDoorUse();
      });
      let tp = null;
      window.addEventListener("pointerdown", function (e) {
        tp = e.pointerType === "touch" || e.pointerType === "pen" ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
      }, true);
      window.addEventListener("pointerup", function (e) {
        const p = tp; tp = null;
        if (!p || p.id !== e.pointerId) return;
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 14 || performance.now() - p.t > 400) return;   // a drag or a hold is not a tap
        const g = CBZ.game;
        if (!g || g.state !== "playing" || !(CBZ.islandModeOn ? CBZ.islandModeOn(g.mode) : g.mode === "survival")) return;
        CBZ._islandDoorTap(e.clientX, e.clientY);
      }, true);
    }
    if (CBZ.onUpdate && !CBZ._islandDoorStep) { CBZ._islandDoorStep = true; CBZ.onUpdate(41.7, function (dt) { CBZ._islandDoorTick(dt); }); }

    /* ---- THE FIRE STATION -------------------------------------------------
       OWNER'S BOOK: "The fire station has no engine-bay doors." It was the
       plan's lot (world/island_plan.js: use "firestation", a works shed or a
       low wide shop) built as any other building: a glazed door in the
       middle, windows either side, the engine parked out at the kerb. A fire
       station's street front IS its engine bay, so the lot is split along
       the street (fireSplit):
         the crew wing   an island building like every other (makeBuilding:
                         its grammar, its stair, its rooms), two storeys at
                         least: the watch room, the pole and the turnout gear
                         below, the station office above, its own personnel door
                         on the street, a crew door and the watch window
                         through its side wall into the bay
         the engine bay  a hall the height of two storeys beside it
                         (fireHall): an opening 4 m wide and 4.3 m high for
                         each appliance (two where the frontage takes them)
                         in a steel frame under a steel header, sectional
                         doors with panels and a row of windows (the
                         engine's rolled up under the roof on its tracks, the
                         spare bay's down), a sealed concrete floor,
                         clerestory windows, the station's name over the
                         doors, a concrete apron to the street with bollards
                         at the jambs and the kerb dropped in front of it
       The engine stands in its bay nose to the door (world/island_emergency.js)
       and drives straight out of it on a call (city/traffic.js). */
    const FIRE = { DW: 4.0, DH: 4.3, PIER: 1.0, J: 0.8, CREW: 7.2 };
    function fireSplit(l) {
      if (!l || !(l.w > 0) || !(l.d >= 10)) return null;
      const hallW = function (n) { return 2 * FIRE.J + n * FIRE.DW + (n - 1) * FIRE.PIER; };
      const nb = l.w - hallW(2) >= FIRE.CREW ? 2 : l.w - hallW(1) >= FIRE.CREW ? 1 : 0;
      if (!nb) return null;
      const hw = hallW(nb), cw = l.w - hw, d = l.d;
      const yaw = l.yaw || 0, co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
      // the lot's own frame (door on -z) to world: rotation.y = yaw
      const W = function (lx, lz) { return { x: l.x + lx * co + lz * si, z: l.z - lx * si + lz * co }; };
      const c = W(-hw / 2, 0);                             // the crew wing's centre: the -x side of the lot
      // the street's centre line in that frame (the door faces it)
      const st = l.street, RK = (CBZ.islandRoadKit && CBZ.islandRoadKit.C) || { HW: 3.5, WALK: 5.5 };
      const Dc = st ? Math.abs(st.vertical ? l.x - st.at : l.z - st.at) : d / 2 + 2 + RK.WALK;
      const bays = [];
      for (let i = 0; i < nb; i++) {
        // the crew wing's frame: the hall starts at its +x face
        const x0 = cw / 2 + FIRE.J + i * (FIRE.DW + FIRE.PIER);
        bays.push({ x0: x0, x1: x0 + FIRE.DW, open: i === 0 });
      }
      // the footway in front of the bays drops to a crossing (a world AABB)
      const a = W(l.w / 2 - hw + FIRE.J - 0.6, -Dc + RK.HW), e = W(l.w / 2 - FIRE.J + 0.6, -Dc + RK.WALK);
      // the bay's floor and its apron are the ground a vehicle stands on there
      const p0 = W(l.w / 2 - hw, Math.min(-d / 2, -Dc + RK.WALK)), p1 = W(l.w / 2, d / 2);
      const gy0 = l.gy != null ? l.gy : (l.gyHint || 0);
      return {
        pad: { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z), top: gy0 + 0.08 },
        ox: c.x, oz: c.z, w: cw, storeys: Math.max(2, l.storeys | 0), nb: nb,
        hall: { x0: cw / 2, x1: cw / 2 + hw }, bays: bays, HH: 2 * FH, DH: FIRE.DH,
        // (the crew wing shares the lot's z): the lot line, the street's centre line
        apronZ: Math.min(-d / 2, -Dc + RK.WALK), roadZ: -Dc,
        crewDoor: { z0: -d / 2 + 4.85, z1: -d / 2 + 5.85, h: 2.2 },
        watch: { z0: -d / 2 + 1.75, z1: -d / 2 + 3.75, y0: 1.0, y1: 2.2 },
        midLat: hw / 2,
        cut: { x0: Math.min(a.x, e.x), x1: Math.max(a.x, e.x), z0: Math.min(a.z, e.z), z1: Math.max(a.z, e.z) },
      };
    }
    /* THE ENGINE BAY, built in the crew wing's own frame (its bgroup, before
       it is turned to its street, so its records turn with the wing's).
       F: fireSplit's; o: { lbox (the wing's), bgroup, ox, oz, gy, d, color,
       cols, plats, shellMerge, glassList }. */
    function* fireHall(F, o) {
      const lbox = o.lbox, d = o.d, gy = o.gy, ox = o.ox, oz = o.oz, color = o.color, G = o.bgroup;
      const x0 = F.hall.x0, x1 = F.hall.x1, hw = x1 - x0, HH = F.HH, DH = F.DH;
      const zf = -d / 2, zb = d / 2, cx = (x0 + x1) / 2;
      const WS = { solid: true, los: true };
      const STEEL = 0x3b4046, DOOR = 0xa3241c, DOORD = 0x5e140f, PANEL = 0xb02b22, CONC = 0x99958c, YEL = 0xd8b02a, ROOF = 0x8e8a82;
      const col = function (bx0, bx1, bz0, bz1, y0, y1) {
        const c = { minX: ox + bx0, maxX: ox + bx1, minZ: oz + bz0, maxZ: oz + bz1, ref: null, y0: gy + y0, y1: gy + y1 };
        CBZ.colliders.push(c); o.cols.push(c);
        return c;
      };
      const plat = function (bx0, bx1, bz0, bz1, top) {
        const p = { minX: ox + bx0, maxX: ox + bx1, minZ: oz + bz0, maxZ: oz + bz1, top: gy + top };
        CBZ.platforms.push(p); o.plats.push(p);
      };
      // a box laid by its extent (x0..x1, y0..y1, z0..z1), into the merged shell
      const deco = function (bx0, bx1, y0, y1, bz0, bz1, c, los) {
        if (bx1 - bx0 < 0.004 || y1 - y0 < 0.004 || bz1 - bz0 < 0.004) return;
        o.shellMerge.push([(bx0 + bx1) / 2, (y0 + y1) / 2, (bz0 + bz1) / 2, bx1 - bx0, y1 - y0, bz1 - bz0, c, !!los]);
      };
      const wallBox = function (bx0, bx1, y0, y1, bz0, bz1) {
        if (bx1 - bx0 < 0.01 || y1 - y0 < 0.01 || bz1 - bz0 < 0.01) return;
        lbox((bx0 + bx1) / 2, (y0 + y1) / 2, (bz0 + bz1) / 2, bx1 - bx0, y1 - y0, bz1 - bz0, color, WS);
      };

      // ---- THE FLOOR: the foundation the wing stands on, sealed concrete over it
      plat(x0, x1, zf, zb, 0.08);
      deco(x0, x1, -0.62, 0.065, zf + 0.02, zb, 0x77736b);
      deco(x0 + 0.01, x1 - WT, 0.065, 0.08, zf + 0.01, zb - WT, 0x8b8882);
      // the apron to the street: concrete, flush with the bay floor, in slabs
      const ax0 = F.bays[0].x0 - 0.7, ax1 = F.bays[F.bays.length - 1].x1 + 0.7;
      if (F.apronZ < zf - 0.2) {
        deco(ax0, ax1, -0.3, 0.075, F.apronZ, zf + 0.03, CONC);
        plat(ax0, ax1, F.apronZ, zf + 0.03, 0.075);
        for (let z = zf - 2.5; z > F.apronZ + 0.5; z -= 2.5) deco(ax0, ax1, 0.075, 0.079, z - 0.012, z + 0.012, 0x6f6c66);
        for (const b of F.bays) deco(b.x1 + 0.49, b.x1 + 0.51, 0.075, 0.079, F.apronZ, zf, 0x6f6c66);
      }

      // ---- THE WALLS: the far side (a clerestory band up high), the back, the front
      const clr = { a0: zf + 1.4, a1: zb - 1.4, y0: 4.7, y1: 5.7 };
      for (const r of solidRects(zf, zb, 0, HH, [clr])) wallBox(x1 - WT, x1, r[2], r[3], r[0], r[1]);
      addGlass(G, x1 - WT / 2, (clr.y0 + clr.y1) / 2, (clr.a0 + clr.a1) / 2, 0.03, clr.y1 - clr.y0, clr.a1 - clr.a0, ox, oz, gy, o.glassList);
      deco(x1 - 0.02, x1 + 0.04, clr.y0 - 0.06, clr.y0, clr.a0 - 0.06, clr.a1 + 0.06, STEEL);
      deco(x1 - 0.02, x1 + 0.04, clr.y1, clr.y1 + 0.06, clr.a0 - 0.06, clr.a1 + 0.06, STEEL);
      const nm = Math.max(2, Math.round((clr.a1 - clr.a0) / 1.6));
      for (let i = 0; i <= nm; i++) { const z = clr.a0 + (clr.a1 - clr.a0) * i / nm; deco(x1 - 0.02, x1 + 0.04, clr.y0, clr.y1, z - 0.03, z + 0.03, STEEL); }
      wallBox(x0, x1 - WT, 0, HH, zb - WT, zb);
      // the front: a pier at each jamb and between the bays, solid over the doors
      let px = x0;
      for (const b of F.bays) { wallBox(px, b.x0, 0, DH, zf, zf + WT); px = b.x1; }
      wallBox(px, x1, 0, DH, zf, zf + WT);
      wallBox(x0, x1, DH, HH, zf, zf + WT);
      // a plinth in a darker shade along the front and the far side
      const PLN = IB.shadeHex(color, 0.78);
      px = x0;
      for (const b of F.bays) { deco(px + 0.02, b.x0, 0, 0.45, zf - 0.03, zf, PLN); px = b.x1; }
      deco(px, x1 + 0.03, 0, 0.45, zf - 0.03, zf, PLN);
      deco(x1, x1 + 0.03, 0, 0.45, zf, zb, PLN);
      // ---- THE ROOF: the slab inside the walls, a parapet on the three open sides
      deco(x0, x1 - WT, HH - 0.3, HH, zf + WT, zb - WT, ROOF, true);
      col(x0, x1, zf, zb, HH - 0.3, HH);
      plat(x0, x1 - WT, zf + WT, zb - WT, HH);
      const PP = IB.PPH, cap = 0xc9c2b4;
      deco(x0, x1, HH, HH + PP, zf, zf + WT, color, true);
      deco(x0, x1, HH, HH + PP, zb - WT, zb, color, true);
      deco(x1 - WT, x1, HH, HH + PP, zf + WT, zb - WT, color, true);
      deco(x0, x1 + 0.04, HH + PP, HH + PP + 0.06, zf - 0.04, zf + WT + 0.04, cap);
      deco(x0, x1 + 0.04, HH + PP, HH + PP + 0.06, zb - WT - 0.04, zb + 0.04, cap);
      deco(x1 - WT - 0.04, x1 + 0.04, HH + PP, HH + PP + 0.06, zf + WT + 0.04, zb - WT - 0.04, cap);
      col(x0, x1, zf, zf + WT, HH, HH + PP + 0.06);
      col(x0, x1, zb - WT, zb, HH, HH + PP + 0.06);
      col(x1 - WT, x1, zf + WT, zb - WT, HH, HH + PP + 0.06);
      if (late()) yield 0;

      // ---- THE BAYS: a steel frame and header round each opening, the doors
      const zi = zf + WT;                                  // the wall's inner face
      for (const b of F.bays) {
        const bc = (b.x0 + b.x1) / 2, bw = b.x1 - b.x0;
        // the frame: the jambs' steel guides, the header proud over the opening
        deco(b.x0, b.x0 + 0.06, 0, DH, zf - 0.02, zi + 0.12, STEEL);
        deco(b.x1 - 0.06, b.x1, 0, DH, zf - 0.02, zi + 0.12, STEEL);
        deco(b.x0 - 0.25, b.x1 + 0.25, DH, DH + 0.36, zf - 0.08, zf, STEEL, true);
        // the tracks the door runs in: up the jambs, then back under the roof
        const tz1 = zi + DH + 0.3;
        for (const sx of [b.x0 + 0.09, b.x1 - 0.09]) {
          deco(sx - 0.03, sx + 0.03, 0.1, DH + 0.3, zi + 0.02, zi + 0.1, STEEL);
          deco(sx - 0.03, sx + 0.03, DH + 0.3, DH + 0.36, zi + 0.02, tz1, STEEL);
          deco(sx - 0.015, sx + 0.015, DH + 0.36, HH - 0.3, tz1 - 0.2, tz1 - 0.17, STEEL);
        }
        // the opener: its motor hung from the roof, its rail back from the header
        deco(bc - 0.03, bc + 0.03, DH + 0.42, DH + 0.48, zi, tz1 + 0.3, STEEL);
        deco(bc - 0.2, bc + 0.2, DH + 0.3, DH + 0.55, tz1 + 0.3, tz1 + 0.8, 0x2f3338);
        deco(bc - 0.015, bc + 0.015, DH + 0.55, HH - 0.3, tz1 + 0.54, tz1 + 0.57, STEEL);
        const NS = 5, sh = DH / NS;
        if (b.open) {
          // rolled up: the five sections lie on their tracks under the roof;
          // from the street its bottom rail shows behind the header
          for (let i = 0; i < NS; i++) {
            const z0 = zi + 0.12 + i * sh;
            deco(b.x0 + 0.1, b.x1 - 0.1, DH + 0.36, DH + 0.41, z0, z0 + sh - 0.02, DOOR);
          }
          deco(b.x0 + 0.1, b.x1 - 0.1, DH + 0.2, DH + 0.41, zi + 0.08, zi + 0.12, DOORD);
        } else {
          // down: five sections, raised panels, a row of windows in the fourth
          const zl = zi + 0.03, lz0 = zl, lz1 = zl + 0.05;
          const WIN = 3, nw = 4, ww = (bw - 0.12) / nw;
          const hs = [];
          for (let k = 0; k < nw; k++) hs.push({ a0: b.x0 + 0.06 + k * ww + 0.14, a1: b.x0 + 0.06 + (k + 1) * ww - 0.14, y0: WIN * sh + 0.172, y1: (WIN + 1) * sh - 0.172 });
          // (the dark joints between the sections: the leaf's back, cut at the windows)
          for (const r of solidRects(b.x0 + 0.06, b.x1 - 0.06, 0.02, DH, hs)) deco(r[0], r[1], r[2], r[3], lz0 + 0.01, lz1 - 0.01, DOORD);
          for (let i = 0; i < NS; i++) {
            const y0 = i * sh + 0.012, y1 = (i + 1) * sh - 0.012;
            if (i === WIN) {
              for (const r of solidRects(b.x0 + 0.06, b.x1 - 0.06, y0, y1, hs)) deco(r[0], r[1], r[2], r[3], lz0 - 0.012, lz1, DOOR);
              // one pane in the section behind its row of windows
              addGlass(G, (b.x0 + b.x1) / 2, (hs[0].y0 + hs[0].y1) / 2, (lz0 + lz1) / 2, bw - 0.4, hs[0].y1 - hs[0].y0 + 0.04, 0.02, ox, oz, gy, o.glassList);
              for (const h of hs) {
                deco(h.a0 - 0.03, h.a1 + 0.03, h.y0 - 0.03, h.y0, lz0 - 0.02, lz1, 0x2a2d31);
                deco(h.a0 - 0.03, h.a1 + 0.03, h.y1, h.y1 + 0.03, lz0 - 0.02, lz1, 0x2a2d31);
              }
            } else {
              deco(b.x0 + 0.06, b.x1 - 0.06, y0, y1, lz0 - 0.012, lz1, DOOR);
              // four raised panels on the street face of the section
              for (let k = 0; k < nw; k++) deco(b.x0 + 0.06 + k * ww + 0.12, b.x0 + 0.06 + (k + 1) * ww - 0.12, y0 + 0.14, y1 - 0.14, lz0 - 0.03, lz0 - 0.012, PANEL);
            }
          }
          // the bottom rail's rubber seal, the lift handle
          deco(b.x0 + 0.06, b.x1 - 0.06, 0, 0.03, lz0 - 0.02, lz1, 0x1d1f22);
          deco(bc - 0.25, bc + 0.25, 0.5, 0.56, lz0 - 0.07, lz0 - 0.03, 0xb8bcc0);
          // (solid from the facade to the leaf: nothing walks or drives into the recess)
          col(b.x0, b.x1, zf, lz1 + 0.02, 0, DH);
        }
        // the bollards that guard each jamb, out on the apron
        if (F.apronZ < zf - 0.7) for (const bx of [b.x0 - 0.32, b.x1 + 0.32]) {
          for (const pc of [[0.1, 1.1, 0.55, YEL], [0.104, 0.1, 0.87, 0x1d1f22]]) {
            const bm = new THREE.Mesh(new THREE.CylinderGeometry(pc[0], pc[0], pc[1], 10), finishMat(pc[3], gy));
            bm.position.set(bx, pc[2] + 0.075, zf - 0.38);
            bm.castShadow = true; bm.receiveShadow = true;
            G.add(bm);
          }
          col(bx - 0.1, bx + 0.1, zf - 0.48, zf - 0.28, 0, 1.2);
        }
      }
      if (late()) yield 0;

      // ---- THE NAME over the doors, on a board
      const FITK = CBZ.islandFit;
      const nmW = Math.min(hw - 1.4, 8.6), nmY = DH + 0.36 + Math.min(1.3, (HH - DH - 0.36) / 2);
      deco(cx - nmW / 2 - 0.08, cx + nmW / 2 + 0.08, nmY - 0.5, nmY + 0.5, zf - 0.05, zf, DOORD);
      const tex = FITK && FITK.text ? FITK.text([String(F.name || "Fire Station").toUpperCase()], { bg: "#7a1a16", fg: "#f3efe4", w: 1024, h: 112, border: false }) : null;
      if (tex) {
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(nmW, 0.86), new THREE.MeshLambertMaterial({ map: tex }));
        sm.position.set(cx, nmY, zf - 0.056);
        sm.rotation.y = Math.PI;
        sm.name = "island-firestation-name";
        G.add(sm);
      }

      // ---- THE CREW DOOR from the wing, standing open against the bay wall;
      // the watch window over the bay
      const cd = F.crewDoor, wn = F.watch, wx = x0 - WT / 2;
      deco(x0 + 0.01, x0 + 0.05, 0.08, 2.18, cd.z1 + 0.02, cd.z1 + 0.96, 0x5d6670);
      deco(x0, x0 + 0.03, 0.08, cd.h + 0.07, cd.z0 - 0.07, cd.z0, 0xd9d5cc);
      deco(x0, x0 + 0.03, 0.08, cd.h + 0.07, cd.z1, cd.z1 + 0.07, 0xd9d5cc);
      deco(x0, x0 + 0.03, cd.h, cd.h + 0.07, cd.z0, cd.z1, 0xd9d5cc);
      addGlass(G, wx, (wn.y0 + wn.y1) / 2, (wn.z0 + wn.z1) / 2, 0.03, wn.y1 - wn.y0, wn.z1 - wn.z0, ox, oz, gy, o.glassList);
      deco(x0, x0 + 0.05, wn.y0 - 0.06, wn.y0, wn.z0 - 0.06, wn.z1 + 0.06, STEEL);
      deco(x0, x0 + 0.05, wn.y1, wn.y1 + 0.06, wn.z0 - 0.06, wn.z1 + 0.06, STEEL);
      deco(x0, x0 + 0.05, wn.y0, wn.y1, wn.z0 - 0.06, wn.z0, STEEL);
      deco(x0, x0 + 0.05, wn.y0, wn.y1, wn.z1, wn.z1 + 0.06, STEEL);
    }

    function* makeBuilding(ox, oz, w, d, storeys, color, gy, style, yaw, bo) {
      yaw = yaw || 0; bo = bo || {};
      const snap = recSnap();
      const bgroup = new THREE.Group();
      bgroup.userData.roomsOn = false;
      bgroup.userData.mover = true;
      bgroup.position.set(ox, gy, oz);
      root.add(bgroup);

      const cols = [], plats = [], glassList = [], shellMerge = [];
      const ixMin = -w / 2 + WT, ixMax = w / 2 - WT;   // interior x span
      const izMin = -d / 2 + WT, izMax = d / 2 - WT;   // interior z span

      // local box; opts.solid → height-gated collider, opts.plat → walkable top,
      // opts.los → camera/vision blocker. Coords are local to bgroup; the
      // collider/platform records carry the world-space rectangle.
      // opts.merge → no mesh of its own: it joins the building's merged shell
      // (slabs, treads, parapets: nothing that is a collider's ref or a wall
      // the tsunami tears off)
      // opts.noVis → the record only (collider / platform); the interior
      // pass draws that surface itself, as structure + finish + ceiling
      function lbox(lx, ly, lz, bw, bh, bd, col, opts) {
        opts = opts || {};
        let m = null;
        if (opts.noVis && !opts.solid) {
          // nothing drawn here
        } else if (opts.merge && !opts.solid) {
          shellMerge.push([lx, ly, lz, bw, bh, bd, col, !!opts.los]);
        } else {
          m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), opts.emissive ? mat(col, { emissive: opts.emissive, ei: 0.5 }) : finishMat(col, gy));
          m.position.set(lx, ly, lz);
          m.castShadow = opts.cast !== false; m.receiveShadow = true;
          bgroup.add(m);
        }
        if (opts.solid) {
          const c = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, ref: m, y0: gy + ly - bh / 2, y1: gy + ly + bh / 2 };
          CBZ.colliders.push(c); cols.push(c);
        }
        if (opts.plat) {
          const p = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, top: gy + ly + bh / 2 };
          CBZ.platforms.push(p); plats.push(p);
        }
        if (opts.los && m) CBZ.losBlockers.push(m);
        return m;
      }

      /* GROUND-FLOOR FOUNDATION: a solid walkable slab at the floor reference
         (gy = the footprint's high point), extending down to bury any gap on
         the low side. This gives a flat indoor ground floor to walk and the
         base the stairs climb from, instead of bumpy terrain poking through.

         Its top used to sit at EXACTLY gy, which is the height the lot was
         levelled to — so on a flat lot the slab and the island's grass were
         coplanar across the whole room and z-fought, and you stood in a room
         with a grass floor. It is lifted 8 cm clear (a step far under physics
         STEP_UP, so you still walk straight in) and squared out to the full
         footprint, so no sliver of terrain shows along the wall line either.
         The record is unchanged; what you SEE is a concrete footing 15 mm
         under the finished floor the interior pass lays on it. */
      lbox(0, -0.27, 0, w, 0.7, d, 0x6c7178, { plat: true, noVis: true });
      shellMerge.push([0, (-0.62 + 0.065) / 2, 0, w, 0.685, d, 0x77736b, false]);

      const wallOpt = { solid: true, los: true };
      // every shell wall is remembered with the face it stands on, so the
      // glazing pass can cut the real window openings through it
      const walls = [];
      function wall(face, lx, ly, lz, bw, bh, bd) {
        const m = lbox(lx, ly, lz, bw, bh, bd, color, wallOpt);
        walls.push({ mesh: m, face: face, lx: lx, ly: ly, lz: lz, bw: bw, bh: bh, bd: bd });
      }
      for (let k = 0; k < storeys; k++) {
        const ly = k * FH + FH / 2;            // wall centre height (local)
        wall(1, 0, ly, d / 2 - WT / 2, w, FH, WT);             // +z back
        wall(2, -w / 2 + WT / 2, ly, 0, WT, FH, d);            // -x left
        if (k === 0 && bo.fire) {
          // a fire station's crew wing: its +x wall is the engine bay's side,
          // the crew door and the watch window through it (fireHall)
          const cd = bo.fire.crewDoor, wn = bo.fire.watch;
          for (const r of solidRects(-d / 2, d / 2, 0, FH, [{ a0: cd.z0, a1: cd.z1, y0: 0, y1: cd.h }, { a0: wn.z0, a1: wn.z1, y0: wn.y0, y1: wn.y1 }]))
            wall(3, w / 2 - WT / 2, (r[2] + r[3]) / 2, (r[0] + r[1]) / 2, WT, r[3] - r[2], r[1] - r[0]);
        } else wall(3, w / 2 - WT / 2, ly, 0, WT, FH, d);      // +x right
        // front (-z) wall: ground floor has the doorway
        if (k === 0) {
          const side = (w - DOORW) / 2;
          wall(0, -(DOORW / 2 + side / 2), ly, -d / 2 + WT / 2, side, FH, WT);
          wall(0, DOORW / 2 + side / 2, ly, -d / 2 + WT / 2, side, FH, WT);
          // door lintel above the opening (so the facade reads as a doorway)
          lbox(0, FH - 0.35, -d / 2 + WT / 2, DOORW, 0.7, WT, color, { los: true, merge: true });
          // the doors themselves (doorSet above)
          doorSet(bgroup, { w: DOORW, h: FH - 0.7, z0: -d / 2, wt: WT, kind: doorKindOf(bo.kind), seed: ox * 0.37 + oz * 0.91 });
        } else {
          wall(0, 0, ly, -d / 2 + WT / 2, w, FH, WT);
        }
      }

      /* THE PLAN (world/island_building.js). The facade's crown is probed
         FIRST (the kit's dry run, the same ctx the dressing gets), because
         it decides whether this roof is a place: a stair goes up only to a
         roof you can stand on. Then every slab, landing, flight, guard,
         parapet and roof collider below is laid from the plan, the plan
         tools/island-stairs-check.mjs audits in node. */
      yield 0;   // (a seam inside the building: see islandSteps)
      const rTop = storeys * FH;
      const dressing = !!(style && CBZ.facadeCrownProbe && !(CBZ.CONFIG && CBZ.CONFIG.SURV_FACADES === false));
      let crown0 = [];
      if (dressing) {
        try {
          crown0 = CBZ.facadeCrownProbe(IB.facadeCtx({ ox: ox, oz: oz, w: w, d: d, storeys: storeys, fh: FH, wt: WT,
            rTop: rTop, pp: 0.7, doorSide: 0, color: color, style: style }));
        } catch (e) { crown0 = []; }
      }
      const PL = IB.plan({ w: w, d: d, storeys: storeys, crown: crown0 });
      const sEdge = PL.sEdge;

      // THE SLABS: every upper floor and the roof (the room minus the stair
      // strip; a roof nobody climbs to closes over the strip as well). The
      // walk surface is the platform record; the VISIBLE slab is the
      // structure between the finished floor (15 mm oak or tile, laid by the
      // interior pass) and the ceiling board (12 mm).
      for (const s of PL.slabs) {
        const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, sw = s.x1 - s.x0, sd = s.z1 - s.z0;
        lbox(cx, s.y - 0.1, cz, sw, 0.2, sd, 0xb9bec6, { plat: true, noVis: true });
        shellMerge.push([cx, s.y - 0.1015, cz, sw, 0.173, sd, 0x8e8a82, true]);
      }
      // THE ROOF EDGE: a parapet in the wall's own finish under a stone
      // coping, solid, on every edge the plan says (over the slab; round the
      // strip too where no bulkhead stands there)
      const PPH = IB.PPH, roofEdge = new Set();
      const parapet = function (x0, x1, z0, z1) {
        const cxp = (x0 + x1) / 2, czp = (z0 + z1) / 2, pw = x1 - x0, pd = z1 - z0;
        if (pw < 0.05 || pd < 0.05) return;
        shellMerge.push([cxp, rTop + PPH / 2, czp, pw, PPH, pd, color, true]);
        shellMerge.push([cxp, rTop + PPH + 0.03, czp, pw + (pw > pd ? 0 : 0.08), 0.06, pd + (pw > pd ? 0.08 : 0), 0xc9c2b4, false]);
        roofEdge.add(shellMerge[shellMerge.length - 1]).add(shellMerge[shellMerge.length - 2]);
        const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + rTop, y1: gy + rTop + PPH + 0.06 };
        CBZ.colliders.push(c); cols.push(c);
      };
      for (const p of PL.roof.parapets) parapet(p.x0, p.x1, p.z0, p.z1);

      /* THE STAIR. Each flight is one walk surface (systems/stairs.js): the
         treads themselves (`steps`: over the i-th going the surface is the
         i-th tread, the last going flush with the landing it arrives on), a
         stepped soffit under it (nobody walks into the back of a flight),
         and an AI link, so a survivor can be sent upstairs. The flights
         alternate lanes, so the only flights stacked over a point are two
         storeys apart and groundAt is never ambiguous going down. The flight
         you SEE is drawn by the interior pass from the same record. */
      const laneW = IB.LANE;
      for (const F of PL.flights) {
        const xc = (F.x0 + F.x1) / 2;
        CBZ.stairs.flight({
          bottom: { x: ox + xc, y: gy + F.yb, z: oz + F.zb },
          top: { x: ox + xc, y: gy + F.yt, z: oz + F.zt + F.dir * F.going },
          width: laneW - 0.08, overlap: 0.3, steps: F.risers, underside: true, plats: plats, cols: cols, owner: bgroup,
        });
      }
      // THE LANDINGS: across both lanes at each end the flights meet, at
      // least a lane deep, out to the end wall
      for (const lg of PL.landings) {
        const cx = (lg.x0 + lg.x1) / 2, cz = (lg.z0 + lg.z1) / 2;
        lbox(cx, lg.y - 0.1, cz, lg.x1 - lg.x0, 0.2, lg.z1 - lg.z0, 0xb4b9c1, { plat: true, noVis: true });
        shellMerge.push([cx, lg.y - 0.1015, cz, lg.x1 - lg.x0, 0.173, lg.z1 - lg.z0, 0x8e8a82, true]);
      }
      // THE GUARDS: the stairwell's knee walls, the rails on every flight's
      // open side, the edge of the top landing over the well (all drawn by
      // the interior pass; these are their height-gated colliders)
      for (const g of PL.guards) {
        const c = { minX: ox + g.x0, maxX: ox + g.x1, minZ: oz + g.z0, maxZ: oz + g.z1, ref: null, y0: gy + g.y0, y1: gy + g.y1 };
        CBZ.colliders.push(c); cols.push(c);
      }
      // THE ROOF'S CROWN, SOLID: every piece the grammar stood in head height
      // over a roof the stair reaches (a cupola, a finial, a chimney stack)
      for (const s of PL.roof.solids) {
        const c = { minX: ox + s.x0, maxX: ox + s.x1, minZ: oz + s.z0, maxZ: oz + s.z1, ref: null, y0: gy + s.y0, y1: gy + s.y1 };
        CBZ.colliders.push(c); cols.push(c);
      }

      // THE FACADE. Emitted last so it dresses the finished shell, and into
      // this building's own group so the quake still topples it as one piece.
      yield 0;   // (a seam inside the building: see islandSteps)
      // (a fire station's crew wing: the grammar leaves its +x face bare and
      // windowless where the engine bay stands against it)
      const fireBay = bo.fire ? { x0: w / 2 - 0.05, x1: w / 2 + 4, z0: -d / 2 - 4, z1: d / 2 + 4, y0: -1, y1: bo.fire.HH + IB.PPH + 0.1 } : null;
      const dressed = yield* dressIslandFacade({
        group: bgroup, ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys,
        fh: FH, wt: WT, rTop: rTop, pp: 0.7, doorSide: 0,   // the door is on -z
        color: color, style: style, plats: plats,
        shellMerge: shellMerge, edge: roofEdge, glassList: glassList, doorHalf: DOORW / 2 + 0.35, walls: walls,
        fence: localFence(bo.lot, ox, oz, yaw),
        keepClear: fireBay ? [fireBay] : null,
        winSkip: fireBay ? function (f, k) { return f.s === 3 && k * FH < fireBay.y1 - 1.0; } : null,
      });
      if (bo.fire) {
        // the crew door and the watch window: the room's plaster is cut round them too
        const cd = bo.fire.crewDoor, wn = bo.fire.watch;
        dressed.holes.push({ s: 3, a0: cd.z0, a1: cd.z1, y0: 0, y1: cd.h }, { s: 3, a0: wn.z0, a1: wn.z1, y0: wn.y0, y1: wn.y1 });
      }
      for (const gp of glassList) allGlass.push(gp);

      // Hoist roof bulkhead exterior walls & roof slab out of houseInterior so
      // the exterior shell & roof colliders exist even when interiors are lazy
      const BK0 = PL.roof.bulkhead;
      if (BK0) {
        const bx1 = sEdge + IB.BXT, yB = BK0.y1;
        for (const wl of BK0.walls) {
          shellMerge.push([(wl.x0 + wl.x1) / 2, (wl.y0 + wl.y1) / 2, (wl.z0 + wl.z1) / 2,
            wl.x1 - wl.x0, wl.y1 - wl.y0, wl.z1 - wl.z0, color, true]);
          if (wl.solid) {
            const c = { minX: ox + wl.x0, maxX: ox + wl.x1, minZ: oz + wl.z0, maxZ: oz + wl.z1,
              ref: null, y0: gy + wl.y0, y1: gy + wl.y1 };
            CBZ.colliders.push(c); cols.push(c);
          }
        }
        shellMerge.push([(-w / 2 + bx1) / 2, yB + 0.0825, 0, bx1 + w / 2, 0.165, d, IN_STRUCT, true]);
        shellMerge.push([(-w / 2 + bx1) / 2, yB + 0.195, 0, bx1 + w / 2 + 0.08, 0.06, d + 0.08, 0x8d8a83, false]);
      }

      // THE INSIDE (see THE INSIDE OF A BUILDING), then the shell pieces it
      // laid on the roof after the facade flushed. On mobile, defer building
      // the hidden interior geometry until the player comes within 26 m, while
      // still computing quake cover positions + paint metadata up front.
      yield 0;   // (a seam inside the building: see islandSteps)
      const furn = [], inMeta = {};
      const lazyMobile = !!CBZ.isMobileDevice;
      let lazyHouseDesc = null;
      let covers;
      if (lazyMobile) {
        lazyHouseDesc = {
          ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys, color: color,
          ixMin: ixMin, ixMax: ixMax, izMin: izMin, izMax: izMax,
          plan: PL, flights: PL.flights, landings: PL.landings,
          use: bo.use || null, kind: bo.kind || null, name: bo.name || null,
          holes: dressed.holes ? dressed.holes.slice() : [],
          crown: dressed.crownsRoof ? [] : (dressed.crown ? dressed.crown.slice() : []),
          crownsRoof: !!dressed.crownsRoof,
          bulkheadDone: true,
        };
        covers = yield* houseInterior(Object.assign({ meta: inMeta, dry: true }, lazyHouseDesc));
        for (let L = 0; L < storeys; L++) furn.push({ L: L, runs: {}, cols: [], covers: [], cleared: false });
      } else {
        covers = yield* houseInterior({
          group: bgroup, ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys, color: color, furn: furn, meta: inMeta,
          ixMin: ixMin, ixMax: ixMax, izMin: izMin, izMax: izMax,
          plan: PL, flights: PL.flights, landings: PL.landings, cols: cols, late: shellMerge,
          use: bo.use || null, kind: bo.kind || null, name: bo.name || null,
          holes: dressed.holes, crown: dressed.crown, crownsRoof: dressed.crownsRoof, bulkheadDone: true,
        });
      }
      // a fire station's engine bay, against this crew wing (see THE FIRE STATION)
      if (bo.fire) yield* fireHall(bo.fire, { lbox: lbox, bgroup: bgroup, ox: ox, oz: oz, gy: gy, d: d, color: color,
        cols: cols, plats: plats, shellMerge: shellMerge, glassList: glassList });
      yield* flushLateShell(bgroup, shellMerge, gy);

      /* THE ROOF, as data: the slab you can stand on (everything but the
         stair strip, which carries the bulkhead), when the stair reaches it.
         A roof the facade crowned (a hipped roof, an attic, a dome) has no
         way up: roofAccess false, roof.access null. */
      const rTopL = storeys * FH;
      const roofPt = { x: ox + (sEdge + ixMax) / 2, y: gy + rTopL, z: oz };

      // turn it to face its street (records and all), then draw its static
      // shell in one call (see bakeShell)
      bgroup.rotation.y = yaw;
      yield* orientRecords(snap, ox, oz, yaw, covers.concat([roofPt]));
      const quarter = Math.abs(Math.round(Math.sin(yaw))) === 1;
      const roofHalf = function (lx0, lx1, lz0, lz1) {
        const p0 = { x: 0, z: 0 }, p1 = { x: 0, z: 0 };
        const co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
        p0.x = ox + lx0 * co + lz0 * si; p0.z = oz - lx0 * si + lz0 * co;
        p1.x = ox + lx1 * co + lz1 * si; p1.z = oz - lx1 * si + lz1 * co;
        return { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) };
      };

      const b = {
        group: bgroup, ox, oz, gy, x: ox, z: oz, w: quarter ? d : w, d: quarter ? w : d, h: storeys * FH, storeys,
        // the building's own frame: lw x ld with the door on its local -z,
        // turned rotY (a quarter turn at a time) to face its street
        lw: w, ld: d, rotY: yaw,
        roofY: gy + rTopL, roofHex: color, roofAccess: PL.roof.access,
        roof: Object.assign(roofHalf(sEdge + 0.1, ixMax, izMin, izMax), { y: gy + rTopL, access: PL.roof.access ? "stairs" : null, x: roofPt.x, z: roofPt.z }),
        stairs: { mode: PL.mode, flights: PL.flights.length, levels: PL.levels, roof: PL.roof.access, why: PL.roof.why },
        helipadCandidate: false, helipad: null,
        facadeStyle: style || null,        // so a tool can photograph "the pagoda one"
        color: color,                      // the shell's real wall colour — city/collapse.js
                                           // builds its proxy out of it, so the frame where
                                           // the real building is swapped for the falling one
                                           // is a frame nobody can see
        floorTop: gy + 0.08,               // the walkable ground-floor surface, published
                                           // so a probe can assert nothing grows through it
        colliders: cols, platforms: plats, glass: glassList, fallen: false,
        // THE GROUND-FLOOR PLAN, building-local: the room inside the walls and
        // the strips that must stay walkable. The stair strip runs the whole
        // depth of the -x side (when the building has a stair at all); the
        // door is on -z, and the walk from the door to the foot of the stairs
        // (the approach landing at the -z end of lane one) runs along the
        // front wall, so that whole front band stays clear too. The
        // interior pass furnished it round these; `covers` are the sturdy
        // tables and desks it put in (WORLD {x, y, z, r}), which
        // systems/quake.js registers for drop-cover-hold-on.
        interior: {
          kind: "house", yaw: yaw,
          x0: ixMin, x1: ixMax, z0: izMin, z1: izMax,
          keepOut: (PL.flights.length ? [{ x0: ixMin, x1: sEdge + 0.35, z0: izMin, z1: izMax, why: "stairs" }] : []).concat([
            { x0: -DOORW / 2 - 0.7, x1: DOORW / 2 + 0.7, z0: izMin, z1: izMin + 2.4, why: "door" },
            { x0: ixMin, x1: ixMax, z0: izMin, z1: izMin + 1.3, why: "front walk" },
          ]),
          covers: covers,
          // each floor's furniture (see furnEnd): what island_venue clear() takes out
          furn: furn, fyOf: [0.08, FH],
          // the stair strip's facts (island_venue's stairwell walls it off
          // from a shop floor): its room-side edge, the mode, the ceiling
          paint: inMeta.paint != null ? inMeta.paint : null,
          sales: inMeta.sales || null,
          storeys: inMeta.storeys || [],        // each storey's rooms: { L, fy, ceil, rooms: [{ kind, x0, x1, z0, z1 }] }, from this building's middle
          stair: PL.flights.length ? { sEdge: sEdge, mode: PL.mode, ixMin: ixMin, izMin: izMin, izMax: izMax, lane: IB.LANE,
            approach: PL.approach ? { z0: PL.approach.z0, z1: PL.approach.z1 } : null, ceil: FH - 0.2 } : null,
        },
      };
      b._wallMat = finishMat(color, gy);   // what its rubble is made of (disasters.js wallMatOf)
      if (bo.fire) {
        /* THE STATION, as data (world/island_emergency.js reads it): the hall
           and its bays in this wing's own frame; in world terms where the
           engine stands in its bay nose to the door, the door it rolls out
           of (nx/nz INWARD, Gang City's way) and the point on the street's
           near lane straight out of it */
        const Fh = bo.fire, co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
        const Wd = function (lx, lz) { return { x: ox + lx * co + lz * si, z: oz - lx * si + lz * co }; };
        const b0 = Fh.bays[0], bx = (b0.x0 + b0.x1) / 2;
        const eng = Wd(bx, -d / 2 + WT + 0.5 + 4.5), door = Wd(bx, -d / 2), exit = Wd(bx, Fh.roadZ + 1.75);
        const h0 = Wd(Fh.hall.x0, -d / 2), h1 = Wd(Fh.hall.x1, d / 2);
        b.station = {
          midLat: Fh.midLat, hall: { x0: Fh.hall.x0, x1: Fh.hall.x1, z0: -d / 2, z1: d / 2, h: Fh.HH, wt: WT },
          bays: Fh.bays.map(function (q) { return { x0: q.x0, x1: q.x1, open: q.open }; }), doorH: Fh.DH,
          crewDoor: Fh.crewDoor, watch: Fh.watch, apronZ: Fh.apronZ, name: Fh.name || null,
          engine: { x: eng.x, z: eng.z, heading: yaw + Math.PI }, door: { x: door.x, z: door.z, nx: Math.sin(yaw), nz: Math.cos(yaw) },
          exit: { x: exit.x, z: exit.z },
        };
        // its far form (world/archipelago.js realBlocks): the hall beside the wing
        b.far = [{ x0: Math.min(h0.x, h1.x), x1: Math.max(h0.x, h1.x), z0: Math.min(h0.z, h1.z), z1: Math.max(h0.z, h1.z), y1: gy + Fh.HH + IB.PPH }];
      }
      if (lazyHouseDesc) { b._lazyHouseInt = lazyHouseDesc; b._houseIntBuilt = false; }
      yield* bakeShell(bgroup, gy);
      fragile.push(b);
      return b;
    }

    if (CBZ.bootStep) CBZ.bootStep("island:towers");
    // ---- SKYSCRAPERS: enterable hollow towers with floor landings and a
    // working ELEVATOR up the central shaft. Walk in the ground-floor door,
    // call the lift, ride it up, stop it at any floor or the roof
    // (high ground for the tsunami). Still one group so the quake topples the
    // whole thing; its walls/floors register as height-gated colliders +
    // walkable platforms (collapse yanks them all). ----
    /* THE TOWER INTERIOR. T: the tower's numbers (see makeTower). An office
       tower: a terrazzo lobby, carpet-tile floors, a 600-grid acoustic
       ceiling with 600x1200 troffers on every storey (from the street at
       night the tower is lit floor by floor, as towers are), plaster on the
       shell and on a real lift SHAFT: the car used to ride an open hole in
       every floor, with nothing between the landing and the drop but air.
       Now the shaft is walled, with a steel-framed opening facing the front
       door on every floor. Furnished at the lobby and the first two floors;
       the floors above are fitted out and empty, to let. */
    function* towerInterior(T) {
      const ox = T.ox, oz = T.oz, gy = T.gy, w = T.w, d = T.d, storeys = T.storeys;
      const iw = T.iw, id = T.id, s = T.s, TW = T.TW, realH = storeys * FH, lobbyTop = T.lobbyTop;
      const dry = !!T.dry;
      const skipFloors = T.skipFloors || null;
      const hh = function (sl) { return h01g(ox, oz, sl); };
      const K = dry ? null : inKit(ox, oz);
      const cols = T.cols, outCols = T.lazyCols || null, fCols = outCols || cols, covers = [];
      const addCol = function (c) { if (outCols) outCols.push(c); else { CBZ.colliders.push(c); cols.push(c); } };
      const holes = T.holes.slice();
      holes.push({ s: 0, a0: -T.DW / 2, a1: T.DW / 2, y0: 0, y1: T.DOORH });
      const paint = [0xe2e0da, 0xd8d9d9, 0xdfdbd1][(hh(0x2a01) * 3) | 0];
      const carpet = [0xffffff, 0xaeb6bf, 0xc4b9a8, 0x9ba49f][(hh(0x2a02) * 4) | 0];
      const fyOf = function (k) { return k === 0 ? lobbyTop : k * FH + 0.1; };
      const ceilOf = function (k) { return (k + 1) * FH - 0.1; };
      const SWT = 0.15;                                // the shaft wall
      const so = s + SWT;                              // the shaft's outer half-size
      const scx = T.scx || 0, scz = T.scz || 0;
      const sx0 = scx - s, sx1 = scx + s, sz0 = scz - s, sz1 = scz + s;
      const ring = [
        { x0: -iw, x1: iw, z0: -id, z1: sz0 }, { x0: -iw, x1: iw, z0: sz1, z1: id },
        { x0: -iw, x1: sx0, z0: sz0, z1: sz1 }, { x0: sx1, x1: iw, z0: sz0, z1: sz1 },
      ].filter(function (r) { return r.x1 - r.x0 > 0.05 && r.z1 - r.z0 > 0.05; });
      const dw = Math.min(2 * s - 0.5, 1.6), DH = 2.2;  // the lift's door opening
      const R = { x0: -iw, x1: iw, z0: -id, z1: id };
      // what stays clear: a walk round the shaft, the apron in front of its
      // one door (the shaft only opens to -z now), and in the lobby the walk
      // from the street door to it
      const liftZone = { x0: scx - so - 0.9, x1: scx + so + 0.9, z0: scz - so - 0.9, z1: scz + so + 0.9 };
      const apron = { x0: scx - dw / 2 - 0.7, x1: scx + dw / 2 + 0.7, z0: scz - so - 1.6, z1: scz - so };
      const doorWalk = { x0: -T.DW / 2 - 0.6, x1: T.DW / 2 + 0.6, z0: -id, z1: scz - so };

      /* ---- FURNITURE: the lobby's waiting area, desks on floors 1-2 ---- */
      const tone = { cloth: [0x4d5563, 0x6b7d8a, 0x3f4a44][(hh(0x2a03) * 3) | 0], wood: 0x3a2b1e, frame: 0x2e2620 };
      if (dry || !(skipFloors && skipFloors.has(0))) {
        const fy = fyOf(0);
        const f0 = dry ? null : furnBegin(K, fCols, covers);
        const host = dry ? null : furnHost(K, ox, oz, gy, cols, fy, null, outCols);
        const blocks = [liftZone, apron, doorWalk];
        const TIERS = [{ len: 1.2, deep: 0.8, seats: 2, gap: 0.3 }, { len: 0.9, deep: 0.7, seats: 0, gap: 0.3 },
          { len: 0.8, deep: 0.6, seats: 0, gap: 0.12 }];
        let done = false;
        for (const T2 of TIERS) {
          yield 0;
          if (done) break;
          for (let yi = 0; yi < 2 && !done; yi++) {
            yield 0;
            const hx0 = T2.len / 2 + 0.05, hz0 = T2.deep / 2 + (T2.seats ? 0.7 : 0.05);
            const hx = (yi ? hz0 : hx0) + T2.gap, hz = (yi ? hx0 : hz0) + T2.gap;
            let best = null;
            for (let x = R.x0 + hx + 0.1; x <= R.x1 - hx - 0.1 + 1e-6; x += 0.2) {
              yield 0;
              for (let z = R.z0 + hz + 0.1; z <= R.z1 - hz - 0.1 + 1e-6; z += 0.2) {
                const r = { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
                if (rectHit(r, blocks)) continue;
                const sc = Math.abs(x) * 0.2 - z * 0.1;      // off to a side, towards the back
                if (!best || sc < best.sc) best = { x: x, z: z, r: r, sc: sc, yaw: yi ? Math.PI / 2 : 0 };
              }
            }
            if (best) {
              if (!dry) {
                yield 0;
                furnish("table", host, best.x, fy, best.z, best.yaw, { seats: T2.seats, len: T2.len, deep: T2.deep, tone: tone });
                blocks.push(best.r);
              }
              covers.push({ x: ox + best.x, y: gy + fy, z: oz + best.z, r: T2.seats ? 1.0 : 0.75 });
              done = true;
            }
          }
        }
        if (!done) covers.push({ x: ox + scx, y: gy + fy, z: oz + scz - so - 0.3, r: 0.6, kind: "doorframe" });
        if (!dry) {
          /* THE LOBBY'S DESK. A tower lobby was a lift in an empty box with
             one table: nobody to ask, nowhere to wait. Now the reception
             counter stands to one side of the walk in from the door, the
             guard's chair behind it, a waiting sofa and armchairs across
             the walk, the building's directory on the lift core, palms. */
          const rc = placeOnWalls(R, blocks, ["x1", "x0"], 2.4, 1.9, 1.1, holes, null, 0.22);
          if (rc) {
            const fx = Math.sin(rc.yaw), fz = Math.cos(rc.yaw);
            furnish("counter", host, rc.x + fx * 0.55, fy, rc.z + fz * 0.55, rc.yaw, { len: 2.4, deep: 0.7 });
            furnish("taskChair", host, rc.x - fx * 0.45, fy, rc.z - fz * 0.45, rc.yaw, {});
            blocks.push(rc.use);
          }
          const sofa = placeOnWalls(R, blocks, ["x0", "x1", "z1"], 1.8, 0.87, 0.8, holes, null, 0.3);
          if (sofa) {
            furnish("sofa", host, sofa.x, fy, sofa.z, sofa.yaw, { len: 1.8, tone: tone }); blocks.push(sofa.use);
            const fx = Math.sin(sofa.yaw), fz = Math.cos(sofa.yaw), along = Math.abs(fx) < 0.5;
            K.box("flat", sofa.x + fx * 1.1, fy + 0.006, sofa.z + fz * 1.1, along ? 2.4 : 1.9, 0.012, along ? 1.9 : 2.4, 0x3f4a55, 63 & ~8);
            furnish("coffee", host, sofa.x + fx * 1.15, fy + 0.012, sofa.z + fz * 1.15, sofa.yaw, { len: 1.0, deep: 0.55, tone: tone });
            for (const sd of [-1, 1]) {
              const ax = sofa.x + fx * 1.15 + (along ? sd * 1.35 : 0), az = sofa.z + fz * 1.15 + (along ? 0 : sd * 1.35);
              const ar = { x0: ax - 0.5, x1: ax + 0.5, z0: az - 0.5, z1: az + 0.5 };
              if (ar.x0 < R.x0 || ar.x1 > R.x1 || ar.z0 < R.z0 || ar.z1 > R.z1 || rectHit(ar, blocks)) continue;
              // (turned in to the table between them)
              furnish("armchair", host, ax, fy, az, along ? -sd * Math.PI / 2 : (sd > 0 ? Math.PI : 0), { tone: tone });
              blocks.push(ar);
            }
          }
          // the directory board on the lift core's face, beside its door
          const dxDir = scx + (dw / 2 + so) / 2, bwDir = Math.min(0.7, Math.max(0.36, so - dw / 2 - 0.14));
          K.box("flat", dxDir, fy + 1.6, scz - so - 0.02, bwDir, 0.95, 0.03, 0x2a2e33);
          for (let r2 = 0; r2 < 6; r2++) K.box("flat", dxDir, fy + 1.92 - r2 * 0.13, scz - so - 0.04, bwDir - 0.12, 0.05, 0.006, 0xd8d4c6);
          for (const c of [[R.x0 + 0.45, R.z0 + 0.45], [R.x1 - 0.45, R.z0 + 0.45]]) {
            const pr = { x0: c[0] - 0.35, x1: c[0] + 0.35, z0: c[1] - 0.35, z1: c[1] + 0.35 };
            if (!rectHit(pr, blocks)) { furnish("planter", host, c[0], fy, c[1], 0, { kind: "tree", s: 1.1 }); blocks.push(pr); }
          }
          furnEnd(T.furn, 0, f0, K, fCols, covers);
        }
      }
      yield 0;
      for (let k = 1; k <= Math.min(2, storeys - 1); k++) {
        yield 0;
        if (!dry && skipFloors && skipFloors.has(k)) continue;
        const fy = fyOf(k);
        const fk = dry ? null : furnBegin(K, fCols, covers);
        const host = dry ? null : furnHost(K, ox, oz, gy, cols, fy, null, outCols);
        const blocks = [liftZone, apron];
        for (let n = 0; n < 3; n++) {
          yield 0;
          const dk = placeOnWalls(R, blocks, ["x1", "x0", "z1", "z0"], 1.4, 0.7, 1.0, holes, null, n * 0.35 + 0.15);
          if (!dk) break;
          if (!dry) {
            yield 0;
            furnish("desk", host, dk.x, fy, dk.z, dk.yaw + Math.PI, { len: 1.4, deep: 0.7 });
          }
          blocks.push(dk.use);
          covers.push({ x: ox + dk.x, y: gy + fy, z: oz + dk.z, r: 0.75 });
        }
        if (!dry) furnEnd(T.furn, k, fk, K, fCols, covers);
      }
      if (dry) return covers;

      /* ---- CEILING FIXTURES: troffers on a 2.4 m grid, clear of the shaft */
      yield 0;
      const trof = [];
      const nX = Math.max(1, Math.floor((2 * iw - 1.2) / 2.4)), nZ = Math.max(1, Math.floor((2 * id - 1.2) / 2.4));
      for (let i = 0; i <= nX; i++) for (let j = 0; j <= nZ; j++) {
        yield 0;
        const x = -nX * 1.2 + i * 2.4, z = -nZ * 1.2 + j * 2.4;
        if (Math.abs(x) > iw - 0.7 || Math.abs(z) > id - 0.5) continue;
        if (Math.abs(x - scx) < so + 0.75 && Math.abs(z - scz) < so + 0.45) continue;
        trof.push([x, z]);
      }
      for (let k = 0; k < storeys; k++) {
        yield 0;
        const yc = ceilOf(k);
        for (const t of trof) {
          yield 0;
          K.box("flat", t[0], yc - 0.015, t[1], 1.26, 0.03, 0.66, 0xd6d8d6, 63 & ~4);
          K.quad("glow", [t[0] - 0.6, yc - 0.037, t[1] - 0.3], [t[0] + 0.6, yc - 0.037, t[1] - 0.3], [t[0] + 0.6, yc - 0.037, t[1] + 0.3], [t[0] - 0.6, yc - 0.037, t[1] + 0.3], [0, -1, 0], 0xf1f3f0);
          K.light(t[0], yc, t[1], 3.0, 0.16);
        }
      }

      /* ---- FLOORS AND CEILINGS ------------------------------------------ */
      for (let k = 0; k <= storeys; k++) {
        yield 0;
        const roof = k === storeys, y = roof ? realH + 0.1 : fyOf(k);
        const key = k === 0 ? "terrazzo" : roof ? "concrete" : "carpet";
        const tint = k === 0 ? 0xffffff : roof ? 0x9a978f : carpet;
        const lit = roof ? null : K.floorLit(y);
        for (const r of ring) K.plane(key, r.x0, r.z0, r.x1, r.z1, y, tint, false, lit, null, 2.4);
        if (k > 0) {
          const yc = k * FH - 0.1, cl = K.ceilLit(yc);
          for (const r of ring) K.plane("ceiling", r.x0, r.z0, r.x1, r.z1, yc, 0xffffff, true, cl, null, 2.4);
        }
      }
      // the lobby's threshold across the doorway (its walk record is makeTower's)
      K.box("flat", 0, lobbyTop - 0.02, -d / 2 + TW / 2, T.DW, 0.04, TW + 0.02, 0x8f8a80, 4 | 16 | 32);

      /* ---- WALLS -------------------------------------------------------- */
      const faces = [
        { s: 0, n: -d / 2 + TW, inward: 1, a0: -iw, a1: iw },
        { s: 1, n: d / 2 - TW, inward: -1, a0: -iw, a1: iw },
        { s: 2, n: -w / 2 + TW, inward: 1, a0: -id, a1: id },
        { s: 3, n: w / 2 - TW, inward: -1, a0: -id, a1: id },
      ];
      for (let k = 0; k < storeys; k++) {
        yield 0;
        const y0 = k === 0 ? lobbyTop : k * FH - 0.1, y1 = ceilOf(k);
        for (const f of faces)
          skinFace(K, { s: f.s, n: f.n, inward: f.inward, a0: f.a0, a1: f.a1, y0: y0, y1: y1, floor: fyOf(k), glassN: null }, holes, paint, 0x6e6a64);
      }
      doorTrim(K, T.DW / 2, -d / 2, -d / 2 + TW, lobbyTop, T.DOORH, 0x6e6a64, 0x8f8a80);

      /* ---- THE LIFT SHAFT ----------------------------------------------- */
      const sy0 = lobbyTop, sy1 = realH - 0.1, syc = (sy0 + sy1) / 2, syh = sy1 - sy0;
      const shaftCol = function (x0, x1, z0, z1) {
        if (T.shaftColsDone) return;
        const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + sy0, y1: gy + sy1 };
        addCol(c);
      };
      K.box("plaster", scx + s + SWT / 2, syc, scz, SWT, syh, 2 * so, paint, 1 | 2 | 16 | 32);
      K.box("plaster", scx - s - SWT / 2, syc, scz, SWT, syh, 2 * so, paint, 1 | 2 | 16 | 32);
      K.box("plaster", scx, syc, scz + s + SWT / 2, 2 * s, syh, SWT, paint, 16 | 32);
      shaftCol(scx + s, scx + so, scz - so, scz + so); shaftCol(scx - so, scx - s, scz - so, scz + so); shaftCol(scx - s, scx + s, scz + s, scz + so);
      // the front: full-height piers either side of the openings, a head over each
      const px = (s + dw / 2) / 2, pw = s - dw / 2;
      K.box("plaster", scx - px, syc, scz - s - SWT / 2, pw, syh, SWT, paint, 1 | 2 | 16 | 32);
      K.box("plaster", scx + px, syc, scz - s - SWT / 2, pw, syh, SWT, paint, 1 | 2 | 16 | 32);
      shaftCol(scx - s, scx - dw / 2, scz - so, scz - s); shaftCol(scx + dw / 2, scx + s, scz - so, scz - s);
      for (let k = 0; k < storeys; k++) {
        yield 0;
        const fy = fyOf(k), top = Math.min(fy + DH, k + 1 < storeys ? fyOf(k + 1) - 0.2 : sy1);
        const hy1 = k + 1 < storeys ? fyOf(k + 1) : sy1;
        K.box("plaster", scx, (top + hy1) / 2, scz - s - SWT / 2, dw, hy1 - top, SWT, paint, 8 | 16 | 32);
        // a brushed-steel frame and sill round the opening, and the call button
        const zf = scz - so - 0.012;
        K.box("flat", scx - dw / 2 - 0.04, (fy + top + 0.06) / 2, zf, 0.08, top + 0.06 - fy, 0.024, 0x9ea3a8, 63 & ~16);
        K.box("flat", scx + dw / 2 + 0.04, (fy + top + 0.06) / 2, zf, 0.08, top + 0.06 - fy, 0.024, 0x9ea3a8, 63 & ~16);
        K.box("flat", scx, top + 0.03, zf, dw + 0.16, 0.06, 0.024, 0x9ea3a8, 63 & ~16);
        K.box("flat", scx, fy + 0.003, scz - s - SWT / 2, dw, 0.006, SWT + 0.02, 0x8b9095, 4 | 16 | 32);
        K.box("flat", scx - dw / 2 - 0.26, fy + 1.1, scz - so - 0.008, 0.08, 0.16, 0.016, 0x7c8186, 63 & ~16);
        K.box("glow", scx - dw / 2 - 0.26, fy + 1.12, scz - so - 0.019, 0.03, 0.03, 0.006, 0xf4f1e6, 63 & ~16);
      }

      /* ---- THE ROOF: plant clear of the shaft and of any crown ---------- */
      if (T.plant) {
        const P = T.plant, y = realH + 0.1;
        K.box("flat", P.x, y + 0.05, P.z, P.w + 0.1, 0.1, P.d + 0.1, 0x55585c, 63 & ~8);
        K.box("flat", P.x, y + 0.66, P.z, P.w, 1.12, P.d, 0xb4b6b3, 63 & ~8);
        for (let j = 0; j < 7; j++) {
          yield 0;
          const yy = y + 0.25 + j * 0.12;
          K.box("flat", P.x, yy, P.z - P.d / 2 - 0.003, P.w - 0.1, 0.02, 0.006, 0x3a3d40, 32);
          K.box("flat", P.x, yy, P.z + P.d / 2 + 0.003, P.w - 0.1, 0.02, 0.006, 0x3a3d40, 16);
        }
        const nf = Math.max(1, Math.floor(P.w / 1.1));
        for (let i = 0; i < nf; i++) {
          yield 0;
          const fx = P.x - P.w / 2 + (i + 0.5) * P.w / nf;
          K.disc("flat", fx, y + 1.223, P.z, Math.min(0.42, P.d * 0.38), 16, false, 0x2a2c2f);
          K.disc("flat", fx, y + 1.226, P.z, 0.09, 8, false, 0x6d7073);
        }
        if (!T.shaftColsDone) {
          const c = { minX: ox + P.x - P.w / 2, maxX: ox + P.x + P.w / 2, minZ: oz + P.z - P.d / 2, maxZ: oz + P.z + P.d / 2, ref: null, y0: gy + y, y1: gy + y + 1.22 };
          addCol(c);
        }
      }
      yield 0;
      const outM = yield* K.flushSteps(T.group, false);
      if (T.outMeshes) for (let i = 0; i < outM.length; i++) T.outMeshes.push(outM[i]);
      return covers;
    }

    /* THE LIFT CAR. It was a dark slab with four posts: a thing you stood on
       to be carried up an open hole. Now it is a car: a floor with a steel
       sill, brushed-steel walls on three sides in panels, a handrail, a dark
       ceiling with a lit panel in it, open on the side that faces the shaft's
       door openings. Its origin is the old slab's (the deck at +0.1). Kept
       under the headhouse roof: the car stands 2.24 m over its origin, and
       the crown's hollow is 2.6 m over the top stop. */
    function liftCar(s) {
      const g2 = new THREE.Group();
      const K = inKit(0, 0);
      const cs = s - 0.05, CH = 2.2;
      K.box("flat", 0, 0, 0, 2 * cs, 0.2, 2 * cs, 0x3b3f44);
      K.box("flat", 0, 0.103, -cs + 0.06, 2 * cs - 0.1, 0.006, 0.1, 0xa8adb2, 4 | 32);
      for (let sd = -1; sd <= 1; sd += 2) {
        // side walls in three panels, alternating a touch in tone
        for (let p = 0; p < 3; p++) {
          const z0 = -cs + p * (2 * cs / 3), z1 = z0 + 2 * cs / 3;
          K.box("flat", sd * (cs - 0.015), 0.1 + CH / 2, (z0 + z1) / 2, 0.03, CH, 2 * cs / 3 - 0.006, p === 1 ? 0xa5a9ad : 0xaeb2b6);
        }
        K.box("flat", sd * (cs - 0.075), 1.0, 0, 0.04, 0.045, 2 * cs - 0.4, 0xc9ccce);
        for (const bz of [-cs + 0.35, cs - 0.35]) K.box("flat", sd * (cs - 0.05), 1.0, bz, 0.05, 0.03, 0.03, 0xc9ccce);
      }
      for (let p = 0; p < 3; p++) {
        const x0 = -cs + p * (2 * cs / 3), x1 = x0 + 2 * cs / 3;
        K.box("flat", (x0 + x1) / 2, 0.1 + CH / 2, cs - 0.015, 2 * cs / 3 - 0.006, CH, 0.03, p === 1 ? 0xa5a9ad : 0xaeb2b6);
      }
      K.box("flat", 0, 1.0, cs - 0.075, 2 * cs - 0.4, 0.045, 0.04, 0xc9ccce);
      K.box("flat", 0, 0.1 + CH + 0.02, 0, 2 * cs, 0.04, 2 * cs, 0x2e3136);
      K.quad("glow", [-cs + 0.35, 0.1 + CH - 0.002, -cs + 0.35], [cs - 0.35, 0.1 + CH - 0.002, -cs + 0.35],
        [cs - 0.35, 0.1 + CH - 0.002, cs - 0.35], [-cs + 0.35, 0.1 + CH - 0.002, cs - 0.35], [0, -1, 0], 0xeef1f3);
      // the front fascia over the opening
      K.box("flat", 0, 0.1 + CH - 0.06, -cs + 0.015, 2 * cs, 0.12, 0.03, 0x9ea3a8);
      K.flush(g2, false);
      g2.name = "island-lift-car";
      g2.userData.noBake = true;          // it rides the shaft: never baked into the shell
      return g2;
    }

    function* makeTower(ox, oz, w, d, h, color, style, lot, to) {
      to = to || {};
      const gy = groundHeightAt(ox, oz);
      const g = new THREE.Group();
      g.userData.roomsOn = false;
      g.userData.mover = true;
      g.position.set(ox, gy, oz);
      root.add(g);

      const cols = [], plats = [], glassT = [], shellMerge = [];
      const TW = 0.4;                                   // wall thickness
      const storeys = Math.max(4, Math.round(h / FH));
      const realH = storeys * FH;
      const DOORH = 3.0, DW = 2.4;                      // ground doorway
      const iw = w / 2 - TW, id = d / 2 - TW;           // interior half-extents
      const SWT = 0.15;                                 // shaft wall thickness
      // Helipad hotels get a compact rear-set elevator core facing -z so the
      // open sunlit roof ahead of the elevator penthouse holds the helideck
      // directly on the actual roof (no dark 3 m stilt ceiling over the lift).
      const s = to.helipad ? Math.min(1.65, Math.min(iw, id) * 0.42) : Math.min(iw, id) * 0.42;
      const so = s + SWT;
      const scx = 0, scz = to.helipad ? Math.max(0, id - so) : 0;
      const sx0 = scx - s, sx1 = scx + s, sz0 = scz - s, sz1 = scz + s;
      const dw = Math.min(2 * s - 0.5, 1.6), LDH = 2.2;

      // local box → mesh on the group; world-space collider/platform records.
      // opts.merge → joins the tower's merged shell instead of being a mesh
      // opts.noVis → the record only; the interior pass draws that surface
      function tbox(lx, ly, lz, bw, bh, bd, col, opts) {
        opts = opts || {};
        let m = null;
        if (opts.noVis && !opts.solid) {
          // nothing drawn here
        } else if (opts.merge && !opts.solid) {
          shellMerge.push([lx, ly, lz, bw, bh, bd, col, !!opts.los]);
        } else {
          m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), opts.emissive ? mat(col, { emissive: opts.emissive, ei: opts.ei || 0.4 }) : finishMat(col, gy));
          m.position.set(lx, ly, lz); m.castShadow = opts.cast !== false; m.receiveShadow = true;
          g.add(m);
        }
        if (opts.solid) {
          const c = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, ref: m, y0: gy + ly - bh / 2, y1: gy + ly + bh / 2 };
          CBZ.colliders.push(c); cols.push(c);
        }
        if (opts.plat) {
          const p = { minX: ox + lx - bw / 2, maxX: ox + lx + bw / 2, minZ: oz + lz - bd / 2, maxZ: oz + lz + bd / 2, top: gy + ly + bh / 2 };
          CBZ.platforms.push(p); plats.push(p);
        }
        if (opts.los && m) CBZ.losBlockers.push(m);
        return m;
      }

      // ---- exterior walls (full-height, height-gated colliders + LOS) ----
      // Each is remembered with its face so the glazing pass cuts the real
      // window openings through it (see GLASS YOU CAN SEE THROUGH).
      const walls = [];
      const wallT = function (face, lx, ly, lz, bw, bh, bd) {
        const m = tbox(lx, ly, lz, bw, bh, bd, color, { solid: true, los: true });
        walls.push({ mesh: m, face: face, lx: lx, ly: ly, lz: lz, bw: bw, bh: bh, bd: bd });
      };
      wallT(1, 0, realH / 2, d / 2 - TW / 2, w, realH, TW);      // back (+z)
      wallT(2, -w / 2 + TW / 2, realH / 2, 0, TW, realH, d);     // left
      wallT(3, w / 2 - TW / 2, realH / 2, 0, TW, realH, d);      // right
      // front (-z) wall: two pillars + a lintel, leaving a ground-floor doorway
      const fz = -d / 2 + TW / 2;
      const pw = (w - DW) / 2;                          // pillar width either side of the door
      wallT(0, -(DW + pw) / 2, realH / 2, fz, pw, realH, TW);
      wallT(0, (DW + pw) / 2, realH / 2, fz, pw, realH, TW);
      wallT(0, 0, (DOORH + realH) / 2, fz, DW, realH - DOORH, TW);   // lintel above the doorway
      // the lobby doors: glazed, a pair, standing open (doorSet)
      doorSet(g, { w: DW, h: DOORH, z0: -d / 2, wt: TW, kind: "shop", seed: ox * 0.37 + oz * 0.91, floorY: 0.18 });

      // ---- per-floor landings + roof: a slab frame around the shaft ----
      // (the walk records exactly as before; the visible slab is structure
      // between the carpet over it and the ceiling under it, see
      // towerInterior)
      const ringRects = [];
      if (sz0 - (-id) > 0.05) ringRects.push([0, (-id + sz0) / 2, 2 * iw, sz0 - (-id)]);
      if (id - sz1 > 0.05) ringRects.push([0, (sz1 + id) / 2, 2 * iw, id - sz1]);
      if (sx0 - (-iw) > 0.05) ringRects.push([(-iw + sx0) / 2, (sz0 + sz1) / 2, sx0 - (-iw), sz1 - sz0]);
      if (iw - sx1 > 0.05) ringRects.push([(sx1 + iw) / 2, (sz0 + sz1) / 2, iw - sx1, sz1 - sz0]);
      function landing(ly) {
        for (const r of ringRects) {
          tbox(r[0], ly, r[1], r[2], 0.2, r[3], 0xb4b9c1, { plat: true, noVis: true });
          shellMerge.push([r[0], ly - 0.0015, r[1], r[2], 0.173, r[3], IN_STRUCT, true]);
        }
      }
      for (let k = 1; k < storeys; k++) landing(k * FH);
      landing(realH);                                   // roof (with the same shaft opening)
      /* THE LOBBY FLOOR. The ground floor of every tower was the island's
         grass: no slab at all, the lobby carpeted in turf, and on a lot that
         rises across the footprint the grass came up through the room. Now a
         slab like a house's foundation, round the shaft, its top clear of the
         highest ground under the footprint, and a sill across the doorway. */
      const terT = footprintTerrain(ox, oz, w, d);
      const lobbyTop = Math.max(0.08, +(terT.max - gy + 0.05).toFixed(3));
      for (const r of ringRects) {
        tbox(r[0], (lobbyTop - 0.6) / 2, r[1], r[2], lobbyTop + 0.6, r[3], 0x77736b, { plat: true, noVis: true });
        shellMerge.push([r[0], (lobbyTop - 0.015 - 0.6) / 2, r[1], r[2], lobbyTop - 0.015 + 0.6, r[3], 0x77736b, false]);
      }
      tbox(0, (lobbyTop - 0.3) / 2, -d / 2 + TW / 2, DW, lobbyTop + 0.3, TW, 0x8f8a80, { plat: true, noVis: true });

      // THE FACADE: the tower grammars (bundled tube, braced tube, setback
      // ziggurat, radiator crown ...) declare minStoreys in the range these
      // island towers actually reach, so they get the skyline half of the kit.
      // The lift shaft goes in with it: the kit keeps the shaft hollow through
      // the crown and says where the top of the crown is (THE LIFT TOP).
      yield 0;   // (a seam inside the building: see islandSteps)
      const dressedT = yield* dressIslandFacade({
        group: g, ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys,
        fh: FH, wt: TW, rTop: realH, pp: 0.6, doorSide: 0,
        color: color, style: style, plats: plats,
        shellMerge: shellMerge, glassList: glassT, doorHalf: DW / 2 + 0.35, tower: true,
        openRoof: true,
        walls: walls, liftShaft: { x0: sx0, x1: sx1, z0: sz0, z1: sz1 },
        fence: localFence(lot, ox, oz, 0),
        keepClear: to.helipad ? [{ x0: -w / 2 - 1, x1: w / 2 + 1, z0: -d / 2 - 1, z1: d / 2 + 1, y0: realH - 0.3, y1: realH + 120 }] : null,
      });
      const lift = dressedT && dressedT.lift;
      for (const gp of glassT) allGlass.push(gp);

      /* ---- THE TOP OF THE BUILDING, REACHED ------------------------------
         OWNER: "the elevator isn't getting me to the top of the building ...
         because of the facade." It ran to realH, the shell's roof, and every
         skyline grammar but one stands 5-45 m of crown on that roof, most of
         it straight over the shaft: you rode up INTO the crown and stopped
         there. Now the top stop is the top of the crown's mass over the shaft
         (lift.y), the shaft is carved hollow up to it, and there is a real
         deck to step out onto: a slab round the shaft as wide as the crown
         leaves headroom for, with a rail, and a small open headhouse over the
         car when the grammar stands a spire on top of the shaft. */
      const topY = lift && lift.raised ? lift.y : realH;
      if (lift && lift.raised) {
        const D = lift.deck, dt = topY + 0.1;         // deck walk surface (car deck arrives level with it)
        const strips = [
          [D.x0, D.x1, D.z0, -s], [D.x0, D.x1, s, D.z1],
          [D.x0, -s, -s, s], [s, D.x1, -s, s],
        ];
        for (const st of strips) {
          const sw = st[1] - st[0], sd = st[3] - st[2];
          if (sw < 0.05 || sd < 0.05) continue;
          tbox((st[0] + st[1]) / 2, topY, (st[2] + st[3]) / 2, sw, 0.2, sd, 0x9fa6ad, { plat: true, los: true, cast: true, merge: true });
        }
        // the rail round the deck edge: posts, a top rail and a mid rail
        // (merged), and one height-gated collider per side
        const RH = 1.05;
        const railSide = function (ax, x0, x1, z0, z1) {
          const len = ax === "x" ? x1 - x0 : z1 - z0;
          if (len < 0.3) return;
          const cx2 = (x0 + x1) / 2, cz2 = (z0 + z1) / 2;
          const bw = ax === "x" ? len : 0.06, bd = ax === "x" ? 0.06 : len;
          tbox(cx2, dt + RH, cz2, bw, 0.06, bd, 0x3a3f46, { merge: true });
          tbox(cx2, dt + RH * 0.5, cz2, bw * (ax === "x" ? 1 : 0.8), 0.04, bd * (ax === "x" ? 0.8 : 1), 0x3a3f46, { merge: true });
          const n = Math.max(2, Math.round(len / 1.2) + 1);
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            const px = ax === "x" ? x0 + t * len : cx2, pz = ax === "x" ? cz2 : z0 + t * len;
            tbox(px, dt + RH / 2, pz, 0.05, RH, 0.05, 0x3a3f46, { merge: true });
          }
          const c = { minX: ox + cx2 - Math.max(bw, 0.12) / 2, maxX: ox + cx2 + Math.max(bw, 0.12) / 2,
            minZ: oz + cz2 - Math.max(bd, 0.12) / 2, maxZ: oz + cz2 + Math.max(bd, 0.12) / 2,
            ref: null, y0: gy + dt, y1: gy + dt + RH + 0.05 };
          CBZ.colliders.push(c); cols.push(c);
        };
        railSide("x", D.x0, D.x1, D.z0 + 0.03, D.z0 + 0.03);
        railSide("x", D.x0, D.x1, D.z1 - 0.03, D.z1 - 0.03);
        railSide("z", D.x0 + 0.03, D.x0 + 0.03, D.z0, D.z1);
        railSide("z", D.x1 - 0.03, D.x1 - 0.03, D.z0, D.z1);
      }
      if (lift && lift.headhouse) {
        // the headhouse: four posts and a roof over the car's top stop, open
        // on every side so the ride still ends in daylight, with the spire
        // the grammar stood over the shaft standing on its roof
        const hy = topY + lift.head;
        tbox(0, hy - 0.14, 0, 2 * s + 0.3, 0.28, 2 * s + 0.3, 0x8b9097, { los: true, cast: true, merge: true });
        for (let cz2 = -1; cz2 <= 1; cz2 += 2) for (let cx2 = -1; cx2 <= 1; cx2 += 2)
          tbox(cx2 * (s + 0.08), topY + 0.1 + (lift.head - 0.38) / 2, cz2 * (s + 0.08), 0.16, lift.head - 0.38, 0.16, 0x5a626d, { merge: true });
      }
      /* THE ROOF STOP'S EDGE AND CROWN (world/island_building.js towerRoof).
         The walls stopped AT the roof and the grammar's parapet is deco, so a
         roof the lift stops on was a step off into the street. A parapet in
         the shell's finish now stands on the wall line all round, solid, and
         every crown piece in head height over the walk ring is a collider
         (you walk round a crown's mass, not through it). */
      const TR = IB.towerRoof({ w: w, d: d, tw: TW, realH: realH, s: s, scx: scx, scz: scz, crown: (dressedT && dressedT.crown) || [],
        roofStop: !(lift && lift.roofBuried) });
      for (const p of TR.parapets) {
        const pw = p.x1 - p.x0, pd = p.z1 - p.z0, ph = p.y1 - p.y0 - 0.06;
        tbox((p.x0 + p.x1) / 2, p.y0 + ph / 2, (p.z0 + p.z1) / 2, pw, ph, pd, color, { los: true, merge: true });
        tbox((p.x0 + p.x1) / 2, p.y0 + ph + 0.03, (p.z0 + p.z1) / 2, pw + (pw > pd ? 0 : 0.08), 0.06, pd + (pw > pd ? 0.08 : 0), 0xc9c2b4, { merge: true });
        const c = { minX: ox + p.x0, maxX: ox + p.x1, minZ: oz + p.z0, maxZ: oz + p.z1, ref: null, y0: gy + p.y0, y1: gy + p.y1 };
        CBZ.colliders.push(c); cols.push(c);
      }
      for (const sd of TR.solids) {
        const c = { minX: ox + sd.x0, maxX: ox + sd.x1, minZ: oz + sd.z0, maxZ: oz + sd.z1, ref: null, y0: gy + sd.y0, y1: gy + sd.y1 };
        CBZ.colliders.push(c); cols.push(c);
      }
      /* ---- ROOFTOP ELEVATOR PENTHOUSE ROOM -------------------------------
         Every island tower's roof stop has a real enclosed masonry elevator
         penthouse room standing right on the actual roof slab at realH + 0.1:
         solid walls, stone-coped machine-room roof, brushed-steel door frame,
         weatherproof doorway canopy, call button, louver vents, and real
         sliding landing doors facing -z straight out onto the open roof. */
      if (TR.access) {
        const roofY = realH + 0.1;
        const PH_H = 3.15;
        const phY0 = realH - 0.1, phY1 = roofY + PH_H;
        const phWallH = phY1 - phY0, phWallCy = (phY0 + phY1) / 2;
        const phCol = function (x0, x1, z0, z1, y0, y1) {
          const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + y0, y1: gy + y1 };
          CBZ.colliders.push(c); cols.push(c);
        };
        // Side walls (-x, +x) & back wall (+z)
        tbox(scx - s - SWT / 2, phWallCy, scz, SWT, phWallH, 2 * so, color, { los: true, merge: true });
        tbox(scx + s + SWT / 2, phWallCy, scz, SWT, phWallH, 2 * so, color, { los: true, merge: true });
        tbox(scx, phWallCy, scz + s + SWT / 2, 2 * s, phWallH, SWT, color, { los: true, merge: true });
        phCol(scx - so, scx - s, scz - so, scz + so, roofY, phY1);
        phCol(scx + s, scx + so, scz - so, scz + so, roofY, phY1);
        phCol(scx - s, scx + s, scz + s, scz + so, roofY, phY1);
        // Front wall (-z): flanking piers + doorway header above LDH
        const fpx = (s + dw / 2) / 2, fpw = s - dw / 2;
        tbox(scx - fpx, phWallCy, scz - s - SWT / 2, fpw, phWallH, SWT, color, { los: true, merge: true });
        tbox(scx + fpx, phWallCy, scz - s - SWT / 2, fpw, phWallH, SWT, color, { los: true, merge: true });
        phCol(scx - so, scx - dw / 2, scz - so, scz - s, roofY, phY1);
        phCol(scx + dw / 2, scx + so, scz - so, scz - s, roofY, phY1);
        const hdrY0 = roofY + LDH, hdrH = phY1 - hdrY0;
        tbox(scx, (hdrY0 + phY1) / 2, scz - s - SWT / 2, dw, hdrH, SWT, color, { los: true, merge: true });
        phCol(scx - dw / 2, scx + dw / 2, scz - so, scz - s, hdrY0, phY1);
        // Penthouse roof slab + overhanging stone coping cap + camera lid
        tbox(scx, phY1 + 0.10, scz, 2 * so + 0.16, 0.20, 2 * so + 0.16, 0x6b6f75, { plat: true, los: true, merge: true });
        tbox(scx, phY1 + 0.23, scz, 2 * so + 0.24, 0.06, 2 * so + 0.24, 0xc9c2b4, { merge: true });
        (CBZ.camColliders || (CBZ.camColliders = [])).push({
          minX: ox + scx - so - 0.08, maxX: ox + scx + so + 0.08,
          minZ: oz + scz - so - 0.08, maxZ: oz + scz + so + 0.08,
          y0: gy + phY1, y1: gy + phY1 + 0.26, mode: WORLD,
        });
        // Brushed-steel doorway surround, threshold sill, weatherproof canopy, and call button
        const zf = scz - so - 0.016;
        tbox(scx - dw / 2 - 0.045, roofY + (LDH + 0.07) / 2, zf, 0.09, LDH + 0.07, 0.028, 0x9ea3a8, { merge: true });
        tbox(scx + dw / 2 + 0.045, roofY + (LDH + 0.07) / 2, zf, 0.09, LDH + 0.07, 0.028, 0x9ea3a8, { merge: true });
        tbox(scx, roofY + LDH + 0.035, zf, dw + 0.18, 0.07, 0.028, 0x9ea3a8, { merge: true });
        tbox(scx, roofY + 0.004, scz - s - SWT / 2, dw, 0.008, SWT + 0.03, 0x8b9095, { merge: true });
        tbox(scx, roofY + LDH + 0.18, scz - so - 0.28, dw + 0.64, 0.10, 0.56, 0x3b4148, { merge: true });
        tbox(scx - dw / 2 - 0.26, roofY + 1.10, scz - so - 0.012, 0.09, 0.18, 0.02, 0x6f757c, { merge: true });
        tbox(scx - dw / 2 - 0.26, roofY + 1.12, scz - so - 0.024, 0.032, 0.032, 0.008, 0xf4f1e6, { merge: true });
        // Side mechanical louvers on the elevator machine penthouse
        const lvW = Math.min(1.5, 2 * s - 0.6), lvY = roofY + PH_H - 0.50;
        for (const sd of [-1, 1]) {
          const lx = scx + sd * (so + 0.014);
          tbox(lx, lvY, scz, 0.024, 0.44, lvW, 0x363b42, { merge: true });
          for (let li = -1; li <= 1; li++) {
            tbox(lx + sd * 0.012, lvY + li * 0.11, scz, 0.014, 0.035, lvW - 0.12, 0x5c636b, { merge: true });
          }
        }
      }
      // rooftop plant, only on non-helipad open roofs, cleanly behind the elevator penthouse
      let plant = null;
      if (!to.helipad && !(lift && (lift.raised || lift.headhouse))) {
        const pz0 = scz + so + 1.0, pz1 = id - 0.3;
        if (pz1 - pz0 > 0.8) {
          const P = { x: 0, z: (pz0 + pz1) / 2, w: iw * 0.7, d: Math.min(1.6, pz1 - pz0) };
          const hit = (dressedT.crown || []).some(function (c) {
            return c[1] > P.x - P.w / 2 && c[0] < P.x + P.w / 2 && c[5] > P.z - P.d / 2 && c[4] < P.z + P.d / 2 && c[3] > realH + 0.8 && c[2] < realH + 1.4;
          });
          if (!hit) plant = P;
        }
      }
      // Hoist lift shaft & rooftop HVAC colliders so they always exist even when towerInterior is lazy
      {
        const sy0 = lobbyTop, sy1 = realH - 0.1;
        const sc0 = function (x0, x1, z0, z1) {
          const c = { minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + sy0, y1: gy + sy1 };
          CBZ.colliders.push(c); cols.push(c);
        };
        sc0(scx + s, scx + so, scz - so, scz + so); sc0(scx - so, scx - s, scz - so, scz + so); sc0(scx - s, scx + s, scz + s, scz + so);
        sc0(scx - s, scx - dw / 2, scz - so, scz - s); sc0(scx + dw / 2, scx + s, scz - so, scz - s);
        if (plant) {
          const yP = realH + 0.1;
          const cp = { minX: ox + plant.x - plant.w / 2, maxX: ox + plant.x + plant.w / 2, minZ: oz + plant.z - plant.d / 2, maxZ: oz + plant.z + plant.d / 2, ref: null, y0: gy + yP, y1: gy + yP + 1.22 };
          CBZ.colliders.push(cp); cols.push(cp);
        }
      }
      // THE INSIDE (see THE TOWER INTERIOR) — lazy on mobile until player approaches within 26 m
      yield 0;   // (a seam inside the building: see islandSteps)
      const towerFurn = [];
      const lazyTowerMobile = !!CBZ.isMobileDevice;
      let lazyTowerDesc = null;
      let towerCovers;
      if (lazyTowerMobile) {
        lazyTowerDesc = {
          ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys, iw: iw, id: id, s: s, scx: scx, scz: scz, TW: TW,
          DW: DW, DOORH: DOORH, lobbyTop: lobbyTop,
          holes: dressedT.holes ? dressedT.holes.slice() : [],
          plant: plant, shaftColsDone: true,
        };
        towerCovers = yield* towerInterior(Object.assign({ dry: true }, lazyTowerDesc));
        for (let k = 0; k < Math.min(3, storeys); k++) towerFurn.push({ L: k, runs: {}, cols: [], covers: [], cleared: false });
      } else {
        towerCovers = yield* towerInterior({
          group: g, ox: ox, oz: oz, gy: gy, w: w, d: d, storeys: storeys, iw: iw, id: id, s: s, scx: scx, scz: scz, TW: TW, furn: towerFurn,
          DW: DW, DOORH: DOORH, lobbyTop: lobbyTop, cols: cols, holes: dressedT.holes, plant: plant, shaftColsDone: true,
        });
      }
      // the deck, rail and headhouse are shell pieces queued AFTER the facade
      // pass flushed the rest: one more merged mesh per colour for them
      yield* flushLateShell(g, shellMerge, gy);

      // h stays the SHELL's height (the collapse proxy and the ash roofs are
      // built off h / storeys); the lift's top stop is published beside it
      const b = { group: g, ox, oz, gy, x: ox, z: oz, w, d, h: realH, liftTop: topY, storeys,
        lw: w, ld: d, rotY: 0,
        // the roof: the lift's top stop is the way up (its shaft opens in
        // the middle of the slab, so this roof is no helipad)
        roofY: gy + realH, roofHex: color, roofAccess: true,
        roof: { x0: ox - iw, x1: ox + iw, z0: oz - id, z1: oz + id, y: gy + realH, access: "lift", x: ox, z: oz },
        // the flat, crown-free roof a helipad stands on (over the lift's
        // roof stop: the pad deck clears the car)
        helipadCandidate: !!(to.helipad && !(lift && (lift.raised || lift.headhouse))),
        helipad: to.helipad && !(lift && (lift.raised || lift.headhouse)) ? { x: ox, y: gy + realH + 0.1, z: oz - 2.9, r: 5.5 } : null,
        liftShaft: { cx: scx, cz: scz, s: s, so: so, dw: dw },
        facadeStyle: style || null, color: color,   // see makeBuilding: the collapse proxy is built from it
        floorTop: gy + lobbyTop,                    // the lobby's walk surface (see THE LOBBY FLOOR)
        colliders: cols, platforms: plats, glass: glassT, fallen: false,
        // THE GROUND-FLOOR PLAN (see makeBuilding): the lift shaft and the
        // apron you board it from, and the walk from the door to it; covers:
        // the tables and desks the interior pass put in (world {x, y, z, r})
        interior: {
          kind: "tower",
          x0: -iw, x1: iw, z0: -id, z1: id,
          keepOut: [
            { x0: scx - so - 1.1, x1: scx + so + 1.1, z0: scz - so - 1.4, z1: scz + so + 1.1, why: "lift" },
            { x0: -DW / 2 - 0.6, x1: DW / 2 + 0.6, z0: -id, z1: scz - so, why: "door to lift" },
          ],
          covers: towerCovers,
          furn: towerFurn, fyOf: [lobbyTop, FH, 0.1],
        },
      };
      fragile.push(b);

      // ---- the elevator car (see THE LIFT CAR), riding the walled shaft ----
      // Its ground stop sets the deck flush with the lobby floor.
      const stop0 = lobbyTop - 0.1;
      const carMesh = liftCar(s);
      carMesh.userData.dynamic = true;
      carMesh.position.set(scx, stop0, scz); g.add(carMesh);
      // The car's deck is a MOVING PLATFORM (systems/platforms_moving.js): the
      // rig ticks at 9.5, before the player (10), and carries riders properly.
      // `yaw:false`: this is a pure vertical lift. The parent is the FUNCTION
      // form, because carMesh.position is local to the building group.
      let carPlat = null, carRig = null;
      const carSpec = { decks: [{ x: 0, z: 0, w: 2 * s - 0.1, d: 2 * s - 0.1, top: 0.1 }], yaw: false, id: "arena-lift" };
      if (CBZ.movingPlatform) {
        carRig = CBZ.movingPlatform(function (o) {
          o.x = ox + scx; o.y = gy + carMesh.position.y; o.z = oz + scz; o.yaw = 0; return o;
        }, carSpec);
      } else {
        carPlat = { minX: ox + scx - s + 0.05, maxX: ox + scx + s - 0.05, minZ: oz + scz - s + 0.05, maxZ: oz + scz + s - 0.05, top: gy + stop0 + 0.1 };
        CBZ.platforms.push(carPlat); plats.push(carPlat);
      }
      /* THE STOPS: the ground, EVERY floor, and the open shell roof (realH).
         Car mesh y per stop; its deck (slabTop 0.1 above) arrives level with
         each landing's walk surface. */
      const stops = [stop0];
      for (let k = 1; k < storeys; k++) stops.push(k * FH);
      if (!(lift && lift.roofBuried)) stops.push(realH);
      if (topY > realH + 0.3) stops.push(topY);
      rng();                     // was the car's start phase: keeps the island's rng stream (and so its town plan) where it was
      /* THE LANDING DOORS. Every storey AND the rooftop elevator penthouse room
         have two sliding steel leaves over one height-gated collider: shut
         unless the car stands at that landing with its doors open. */
      const nDoors = Math.min(stops.length, storeys + (TR.access ? 1 : 0));
      const leafTrav = Math.min(dw / 2 - 0.01, Math.max(0.3, s - dw / 2 - 0.02));
      const leafMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(dw / 2 - 0.006, LDH, 0.04),
        new THREE.MeshLambertMaterial({ color: 0xa8adb2 }), 2 * nDoors);
      leafMesh.name = "island-lift-doors";
      leafMesh.castShadow = true; leafMesh.receiveShadow = true;
      leafMesh.frustumCulled = false;   // r128 culls an InstancedMesh by ONE leaf's sphere at the origin
      g.add(leafMesh);
      const doors = { mesh: leafMesh, n: nDoors, cx: scx, dw: dw, trav: leafTrav, z: scz - s - SWT / 2, h: LDH,
        fy: [], open: [], target: [], col: [], solid: [] };
      for (let k = 0; k < stops.length; k++) {
        doors.open.push(0); doors.target.push(0); doors.solid.push(true);
        const fy = k === 0 ? lobbyTop : stops[k] + 0.1;
        doors.fy.push(fy);
        if (k >= nDoors) { doors.col.push(null); continue; }
        const c = { minX: ox + scx - dw / 2, maxX: ox + scx + dw / 2, minZ: oz + scz - so - 0.02, maxZ: oz + scz - s + 0.02, ref: null,
          y0: gy + fy, y1: gy + fy + LDH, cy0: gy + fy, cy1: gy + fy + LDH };
        CBZ.colliders.push(c); cols.push(c);
        doors.col.push(c);
      }
      // the call button's LIT face: one small glowing chip moved to the
      // landing that pressed it, shown while the lift answers
      const litBtn = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.008),
        new THREE.MeshBasicMaterial({ color: 0xffc14a }));
      litBtn.visible = false; litBtn.name = "island-lift-lit";
      litBtn.userData.mover = true;
      g.add(litBtn);
      const e = { b, mesh: carMesh, plat: carPlat, rig: carRig, gy, ox, oz, scx, scz, s, so, dw, stops, storeys,
        y: stop0, v: 0, slabTop: 0.1, doors: doors, litBtn: litBtn, litAt: -1, idle: 0,
        m: CBZ.liftCore ? CBZ.liftCore.create(stops.length, 0) : null };
      for (let k = 0; k < nDoors; k++) poseLandingDoors(e, k);
      // THE CAR'S LID, for the camera only (systems/camera.js camColliders):
      // the car is a mesh riding the shaft, so no lens test knew it had a
      // ceiling and the third-person boom flew out over it. Not a physics
      // wall (colliders push sideways; a lid must never shove a jumper out of
      // the car). Ridden with the car below.
      e.camLid = { minX: ox + scx - s, maxX: ox + scx + s, minZ: oz + scz - s, maxZ: oz + scz + s, y0: gy + stop0 + 2.3, y1: gy + stop0 + 2.38, mode: WORLD };
      (CBZ.camColliders || (CBZ.camColliders = [])).push(e.camLid);
      elevators.push(e);

      b._wallMat = finishMat(color, gy);
      if (lazyTowerDesc) { b._lazyTowerInt = lazyTowerDesc; b._houseIntBuilt = false; }
      yield* bakeShell(g, gy);
      return b;
    }

    if (CBZ.bootStep) CBZ.bootStep("island:streets");
    // ---- STREETS: the plan's streets, laid by the island street kit ------
    /* world/island_plan.js decides where every street runs (a downtown grid
       behind the quay, residential grids west and north, the Works on the
       east, the ring road, the farm road, the quay road) and turns the runs
       into pieces and junctions (world/island_roads.js plan()); finishRoads()
       lays them once the stations have reported their driveways: asphalt,
       junction squares, 0.15 m sidewalks with curbs, ramps and corner
       returns, paint, signs and street lights, in 7 draw calls. Every
       surface follows the ground — and where a street crosses the ghaut the
       ground it is given is the BRIDGE DECK (roadGround: the plain's own
       height across the cut), so the road, its sidewalks and the walkable
       floor span the ravine instead of diving into it. surfaceHeightAt is
       the walkable floor (terrain + sidewalks + decks + station pads); the
       arena descriptor hands THAT to physics as groundHeightAt. Build code
       keeps calling the terrain-only groundHeightAt. */
    const roadSegs = [];          // one per road piece, junction squares excluded
    const ROADW = 7;
    // Driveways and raised slabs other builders report before finishRoads():
    //   roadCuts  {x0,x1,z0,z1} world AABB over a sidewalk: the curb there
    //             becomes a ramped apron (road level up to the 0.15 m top)
    //   raisePads {x0,x1,z0,z1,top} absolute walkable top (station forecourt)
    const roadCuts = [], raisePads = [];
    // Is this footprint (w x d, centred) in a street corridor (carriageway +
    // sidewalks)? Kept for the later dressers (quake.js's utility poles).
    function onRoad(x, z, w, d) {
      if (!PLAN) return false;
      return !!PLAN.inStreet({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }, 0);
    }
    const roadPlan = PLAN ? PLAN.roads : null;
    let roadNet = null;
    if (roadPlan) for (const p of roadPlan.pieces) {
      const mid = (p.a + p.b) / 2;
      roadSegs.push({ x: p.vertical ? p.fixed : mid, z: p.vertical ? mid : p.fixed, len: p.b - p.a, vertical: p.vertical, piece: p });
    }
    // the ground the street kit lays on: the terrain, or a bridge deck
    function roadGround(x, z) {
      const g = groundHeightAt(x, z);
      if (PLAN && PLAN.bridges.length) {
        const br = PLAN.bridgeAt(x, z);
        if (br && !br.failed) { const b = PLAN.plainBaseAt(x, z); return b > g ? b : g; }
      }
      return g;
    }
    // the walkable floor: terrain, plus the sidewalk top on a sidewalk, the
    // bridge decks, plus any raised pad; exactly groundHeightAt everywhere
    // else. A bridge the flood took (br.failed) is the ravine floor again.
    function surfaceHeightAt(x, z) {
      if (PLAN && PLAN.bridges.length) { const br = PLAN.bridgeAt(x, z); if (br && br.failed) return groundHeightAt(x, z); }
      if (roadNet) return roadNet.surfaceHeightAt(x, z);
      let y = roadGround(x, z);
      for (let i = 0; i < raisePads.length; i++) {
        const p = raisePads[i];
        if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && p.top > y) y = p.top;
      }
      return y;
    }
    // lay the streets (after the stations have pushed roadCuts / raisePads)
    function* finishRoads() {
      const kit = CBZ.islandRoadKit;
      if (roadNet || !kit || !roadPlan) return;
      const roadCtx = ({
        THREE: THREE, root: root, cx: cx, cz: cz, R: R, plan: roadPlan,
        ground: roadGround, cuts: roadCuts, pads: raisePads,
        // a bridge draws its own deck (so a span that fails takes it along)
        skip: PLAN && PLAN.bridges.length ? function (x, z) { return !!PLAN.bridgeAt(x, z); } : null,
        quality: CBZ.qualityLevel, renderer: CBZ.renderer, colliders: CBZ.colliders,
        onUpdate: CBZ.onUpdate,
        modeOn: function () { return !!(CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode)); },
      });
      roadNet = kit.steps ? yield* kit.steps(roadCtx) : kit.build(roadCtx);
      // pack road/sidewalk/paint/street-furniture normals (Int8) + colors (Uint8) (-41% RAM & VRAM)
      if (roadNet && roadNet.meshes) {
        for (const rk in roadNet.meshes) {
          const rm = roadNet.meshes[rk];
          if (rm && rm.geometry) yield* packNormColSteps(rm.geometry);
        }
      }
      CBZ.survRoadStats = roadNet.stats;
    }

    /* ---- CARS: SPOTS, NOT PROPS ----------------------------------------------
       The island used to draw ~90 parked cars of its own: one merged
       extruded-profile mesh each on a box collider, drawn through an
       instanced proxy, flung about by the disasters and never driven, with a
       few of them swapped for real cars at match start. Owner: "there's some
       real cars, some fake. Get rid of the fakes." So this builder no longer
       makes a car at all. It says where one is parked, facing which way, in
       which paint: `cars` stays EMPTY here and arena.carSpots holds the spots.
       world/island_vehicles.js stands a real Gang City vehicle (city/
       vehicles.js, the same models, enterable, drivable, and billed by
       disasters through CBZ.vehicleDisaster) on every spot, and its record is
       what arena.cars holds from then on.
       Heading: the spot's `yaw` is the plan's (rotation.y sending a body's
       local -z front along the lane); a vehicle's heading points its +z, so a
       real car faces the plan's way at yaw + PI. */
    const CAR_COLORS = [0xe7e7e3, 0xb9bdc2, 0x17191c, 0x5d6268, 0xe7e7e3, 0x9aa0a6, 0x1d3150, 0x7e1616, 0xb5a585, 0x2a3f34];
    const CAR_LIFT = 0.045;       // the asphalt sits 4 cm proud of the plain
    const carSpots = [];
    function makeCar(x, z, yaw, color, facing) {
      if (typeof yaw === "boolean") {
        // legacy: (vertical, facing) -> a heading
        const flip = facing != null ? facing > 0 : h01g(x, z, 0xca8) < 0.5;
        yaw = (yaw ? 0 : Math.PI / 2) + (flip ? Math.PI : 0);
      }
      const spot = { x: x, z: z, y: surfaceHeightAt(x, z) + CAR_LIFT, heading: yaw + Math.PI, color: color, i: carSpots.length };
      carSpots.push(spot);
      return spot;
    }

    /* ---- GAS STATIONS: world/fuel_station.js builds them (the same builder
       the city annex uses). They used to be a grey pad, four posts under a
       white slab, orange boxes for pumps and a yellow card on a stick.
       placeStations() runs BEFORE the town is scattered: a station needs a
       whole block frontage (24 m along the street, 26 m deep), and once the
       houses are down there is never one free. It picks mid-block frontages
       by a position hash (no rng(): the town's random stream is untouched),
       on flat ground, on a street that is actually laid there, and seats the
       lot's front edge on the back of the sidewalk. The station reports its
       driveways (roadCuts: the sidewalk becomes a ramped apron there) and its
       raised slabs (raisePads: the walkable floor follows the forecourt). */
    function* makeGasStation(site) {
      if (!CBZ.buildFuelStation) return null;
      const so = {
        parent: root, x: site.x, z: site.z, y: site.y, rotY: site.rotY,
        deck: 0.15, walkRise: 0.15, apron: 0,
        onGlass: function (mesh, wx, wy, wz, span) { allGlass.push({ mesh: mesh, x: wx, y: wy, z: wz, span: span, shattered: false }); },
        onCut: function (a) { roadCuts.push(a); },
        onPad: function (a, top) { raisePads.push({ x0: a.x0, x1: a.x1, z0: a.z0, z1: a.z1, top: top }); },
      };
      return CBZ.buildFuelStationSteps ? yield* CBZ.buildFuelStationSteps(so, late) : CBZ.buildFuelStation(so);
    }
    // (the plan picked the stations' lots, a block frontage each, front to the
    // street; the town section below stands them, one a step)

    // ---- CAR SHOWROOM (GTA dealership): no normal doors — the whole front is
    // a giant glass showroom with a central roll-up GARAGE-DOOR bay you can
    // drive a car straight into, flanked by full-height display glass, capped
    // by a massive clerestory window and an AUTO SALES sign. Cars on display
    // inside. The glass is shatterable. ----
    /* THE SHOWROOM, REBUILT FROM THE INSIDE. It was: a grass floor with a
       grey plane laid over it by polygon offset (and no walk record: you
       walked the lawn under it), walls and roof in the old party palette
       (sky blue, one fresh Lambert material per box), the side "display
       glass" buried INSIDE the solid side walls where nobody could ever see
       it, no ceiling, no light, and a blank green board on the roof where a
       sign would be. Now: one merged shell in a real cladding with the grime
       finish, a polished-tile slab you walk on, real side windows cut
       through the walls, a plaster lining, an acoustic ceiling with troffers,
       a dark fascia band, the display cars standing on the tiles, a sales
       desk and a sofa. Same footprint, same bay, same glass registration. */
    function makeShowroom(ox, oz) {
      const gy = groundHeightAt(ox, oz);
      const w = 18, d = 13, SH = 6.0, T = 0.35;
      const ter = footprintTerrain(ox, oz, w, d);
      const fy = Math.max(0.06, +(ter.max - gy + 0.04).toFixed(3));   // finished floor, local
      const grp = new THREE.Group();
      grp.position.set(ox, gy, oz);
      root.add(grp);
      const K = inKit(ox, oz);
      const shell = [];                          // [x,y,z,w,h,d,col] local
      const sbox = function (x, y, z, bw, bh, bd, col) { shell.push([x, y, z, bw, bh, bd, col]); };
      const scol = function (x0, x1, z0, z1, y0, y1) {
        CBZ.colliders.push({ minX: ox + x0, maxX: ox + x1, minZ: oz + z0, maxZ: oz + z1, ref: null, y0: gy + y0, y1: gy + y1 });
      };
      const CLAD = 0xb9bdbf, DARK = 0x30353b;
      // the slab: a walk record and a tiled floor
      CBZ.platforms.push({ minX: ox - w / 2 + T, maxX: ox + w / 2 - T, minZ: oz - d / 2, maxZ: oz + d / 2 - T, top: gy + fy });
      sbox(0, (fy - 0.015 - 0.5) / 2, 0, w, fy - 0.015 + 0.5, d, 0x77736b);
      K.plane("tile60", -w / 2 + T, -d / 2, w / 2 - T, d / 2 - T, fy, 0xe8e7e3, false, null, null, 2.4);
      // back wall, and the side walls with a long window cut through each
      sbox(0, SH / 2, d / 2 - T / 2, w, SH, T, CLAD); scol(-w / 2, w / 2, d / 2 - T, d / 2, 0, SH);
      const win = { a0: 1.2 - d * 0.25, a1: 1.2 + d * 0.25, y0: SH * 0.17, y1: SH * 0.87 };
      const holes = [];
      for (let sd = -1; sd <= 1; sd += 2) {
        const xw = sd * (w / 2 - T / 2);
        // (from behind the front corner post to the back wall: no two shell
        // boxes share a face)
        for (const r of solidRects(-d / 2 + T, d / 2 - T, 0, SH, [win]))
          sbox(xw, (r[2] + r[3]) / 2, (r[0] + r[1]) / 2, T, r[3] - r[2], r[1] - r[0], CLAD);
        scol(xw - T / 2, xw + T / 2, -d / 2, d / 2, 0, SH);
        addGlass(root, ox + xw, gy + (win.y0 + win.y1) / 2, oz + (win.a0 + win.a1) / 2, 0.04, win.y1 - win.y0, win.a1 - win.a0, 0, 0, 0, null);
        holes.push({ s: sd < 0 ? 2 : 3, a0: win.a0, a1: win.a1, y0: win.y0, y1: win.y1 });
        // the frame round it, on the outside
        const xo = sd * (w / 2 + 0.02);
        K.box("flat", xo, win.y1 + 0.03, (win.a0 + win.a1) / 2, 0.05, 0.06, win.a1 - win.a0 + 0.12, DARK);
        K.box("flat", xo, win.y0 - 0.03, (win.a0 + win.a1) / 2, 0.05, 0.06, win.a1 - win.a0 + 0.12, DARK);
        K.box("flat", xo, (win.y0 + win.y1) / 2, win.a0 - 0.03, 0.05, win.y1 - win.y0, 0.06, DARK);
        K.box("flat", xo, (win.y0 + win.y1) / 2, win.a1 + 0.03, 0.05, win.y1 - win.y0, 0.06, DARK);
        K.box("flat", xo, (win.y0 + win.y1) / 2, (win.a0 + win.a1) / 2, 0.04, win.y1 - win.y0, 0.05, DARK);
      }
      // the roof, and the fascia band across the front where the board was
      sbox(0, SH + 0.2, 0, w, 0.4, d, 0x8d8a83); scol(-w / 2, w / 2, -d / 2, d / 2, SH, SH + 0.4);
      sbox(0, SH + 0.25, -d / 2 - 0.03, w + 0.06, 0.62, 0.06, DARK);
      // FRONT (-z): posts/mullions, header + rolled-up garage door over the bay
      const fzl = -d / 2 + T / 2, BAYW = 5.2, HEADER = 4.2;
      const post = function (x, pw) { sbox(x, SH / 2, fzl, pw, SH, T, DARK); scol(x - pw / 2, x + pw / 2, -d / 2, -d / 2 + T, 0, SH); };
      post(-w / 2 + 0.35, 0.7); post(w / 2 - 0.35, 0.7); post(-BAYW / 2, 0.4); post(BAYW / 2, 0.4);
      sbox(0, HEADER + 0.3, fzl, BAYW + 0.4, 0.6, T + 0.06, DARK); scol(-BAYW / 2 - 0.2, BAYW / 2 + 0.2, -d / 2 - 0.03, -d / 2 + T + 0.03, HEADER, HEADER + 0.6);
      K.box("flat", 0, HEADER - 0.45, fzl + 0.05, BAYW - 0.5, 0.9, 0.16, 0x8a8f95);         // the door, rolled up
      for (let s2 = 0; s2 < 4; s2++) K.box("flat", 0, HEADER - 0.2 - s2 * 0.2, fzl + 0.14, BAYW - 0.55, 0.05, 0.02, 0x6b7076, 4 | 8 | 16);
      K.box("flat", 0, fy - 0.008, -d / 2 + T / 2, BAYW - 0.4, 0.028, T + 0.04, 0x8f8a80, 4 | 16 | 32);   // the bay's sill
      // full-height display glass flanking the bay, and the clerestory over it
      const a = -w / 2 + 0.7, bb = -BAYW / 2 - 0.2, cxL = (a + bb) / 2, wL = bb - a;
      addGlass(root, ox + cxL, gy + SH * 0.52, oz + fzl, wL * 0.95, SH * 0.82, 0.06, 0, 0, 0, null);
      addGlass(root, ox - cxL, gy + SH * 0.52, oz + fzl, wL * 0.95, SH * 0.82, 0.06, 0, 0, 0, null);
      addGlass(root, ox, gy + (HEADER + SH) / 2 + 0.3, oz + fzl, BAYW + 0.2, SH - HEADER - 0.7, 0.06, 0, 0, 0, null);
      // inside: plaster on the back and side walls (cut round the windows),
      // an acoustic ceiling with troffers on a 2.4 m grid
      const paint = 0xeeeeea, trim = 0x3a3a3a;
      skinFace(K, { s: 1, n: d / 2 - T, inward: -1, a0: -w / 2 + T, a1: w / 2 - T, y0: fy, y1: SH, floor: fy, glassN: null }, holes, paint, trim);
      skinFace(K, { s: 2, n: -w / 2 + T, inward: 1, a0: -d / 2 + T, a1: d / 2 - T, y0: fy, y1: SH, floor: fy, glassN: -(w / 2 - T / 2) }, holes, paint, trim);
      skinFace(K, { s: 3, n: w / 2 - T, inward: -1, a0: -d / 2 + T, a1: d / 2 - T, y0: fy, y1: SH, floor: fy, glassN: w / 2 - T / 2 }, holes, paint, trim);
      for (let x = -w / 2 + 2.2; x <= w / 2 - 2.1; x += 2.4) for (let z = -d / 2 + 2.1; z <= d / 2 - 1.6; z += 2.4) {
        K.box("flat", x, SH - 0.02, z, 1.26, 0.03, 0.66, 0xd6d8d6, 63 & ~4);
        K.quad("glow", [x - 0.6, SH - 0.042, z - 0.3], [x + 0.6, SH - 0.042, z - 0.3], [x + 0.6, SH - 0.042, z + 0.3], [x - 0.6, SH - 0.042, z + 0.3], [0, -1, 0], 0xf1f3f0);
      }
      K.plane("ceiling", -w / 2 + T, -d / 2 + T, w / 2 - T, d / 2 - T, SH - 0.004, 0xffffff, true, null, null, 2.4);
      // display cars (for sale), standing on the tiles, and the sales desk
      // (real cars on the showroom floor: the spot carries the floor's height)
      const onFloor = function (s) { s.y = gy + fy; s.floor = true; };
      onFloor(makeCar(ox - 4.6, oz + 1.6, true, 0xe24b4b));
      onFloor(makeCar(ox + 4.6, oz + 1.6, true, 0x3c6fd6));
      onFloor(makeCar(ox, oz + 4.2, false, 0xf2c43d));
      const cols = [], srFurn = [], srF0 = furnBegin(K, cols, srFurn);
      const host = furnHost(K, ox, oz, gy, cols, fy, null);
      const R = { x0: -w / 2 + T, x1: w / 2 - T, z0: -d / 2 + T, z1: d / 2 - T };
      const blocks = [{ x0: -5.9, x1: -3.3, z0: -0.9, z1: 4.1 }, { x0: 3.3, x1: 5.9, z0: -0.9, z1: 4.1 },
        { x0: -2.5, x1: 2.5, z0: -d / 2, z1: 5.6 }];
      const dk = placeOnWalls(R, blocks, ["z1", "x1"], 1.6, 0.75, 1.3, holes, null, 0.88);
      if (dk) { furnish("desk", host, dk.x, fy, dk.z, dk.yaw + Math.PI, { len: 1.6, deep: 0.75 }); blocks.push(dk.use); }
      const sf = placeOnWalls(R, blocks, ["z1", "x0"], 2.0, 0.87, 0.9, holes, null, 0.1);
      if (sf) furnish("sofa", host, sf.x, fy, sf.z, sf.yaw, { len: 2.0, tone: { cloth: 0x2b2f35 } });
      const srF = []; furnEnd(srF, 0, srF0, K, cols, srFurn);
      // flush: the shell per colour in the island finish, the rest in the kit
      const byCol = new Map();
      for (const r of shell) {
        const g2 = new THREE.BoxGeometry(r[3], r[4], r[5]);
        g2.deleteAttribute("uv");
        g2.translate(r[0], r[1], r[2]);
        let l = byCol.get(r[6]); if (!l) { l = []; byCol.set(r[6], l); } l.push(g2);
      }
      const BGU = THREE.BufferGeometryUtils;
      byCol.forEach(function (geos, col) {
        const geo = geos.length > 1 && BGU ? BGU.mergeBufferGeometries(geos) : geos[0];
        if (geo !== geos[0]) for (const g2 of geos) g2.dispose();
        const m = new THREE.Mesh(geo, finishMat(col, gy));
        m.castShadow = true; m.receiveShadow = true;
        grp.add(m);
        if (col === CLAD || col === DARK) CBZ.losBlockers.push(m);
      });
      K.flush(grp, false);
      // the site as a building record (NOT one of `fragile`: the quake, the
      // far form and the roof audit never knew the showroom and still do
      // not), so an island venue can find its floor (world/island_venue.js)
      return { group: grp, ox: ox, oz: oz, gy: gy, x: ox, z: oz, w: w, d: d, lw: w, ld: d, rotY: 0, h: SH, storeys: 1,
        floorTop: gy + fy, kind: "showroom", colliders: cols, fallen: false,
        interior: { kind: "showroom", x0: -w / 2 + T, x1: w / 2 - T, z0: -d / 2 + T, z1: d / 2 - T, keepOut: blocks.slice(0, 3), covers: [], furn: srF, fyOf: [fy] } };
    }

    /* ---- THE TOWN: every lot the plan laid, built --------------------------
       world/island_plan.js decided each lot's footprint, which way its door
       faces (the street it fronts), its storeys (falling off from the harbour
       core), its district and the facade grammar that fits it (towers
       downtown, shops on the main streets, houses on the residential grids,
       villas on the estates, sheds in the Works and on the quay). This loop
       only builds them: makeBuilding turns to face the street, makeTower's
       door is on -z and the plan only gives towers lots on the + side of a
       cross street. Every lot was graded to a pad (the plan's landAt), so a
       building's floor is the ground under it: nothing floats, nothing is
       sunk. The facade flag (SURV_FACADES) dresses or undresses; it never
       moves a building. */
    const placed = [];
    // venue sites that are not `fragile` buildings (the showroom)
    const sites = [];
    // the stations' forecourts report their driveways first (one a step)
    const stationSites = [];
    if (PLAN) for (const l of PLAN.stations) {
      stationSites.push({ x: l.x, z: l.z, y: l.gy, rotY: l.rotY, lot: l });
      placed.push({ x: l.x, z: l.z, w: l.wx, d: l.wz, lot: l });
    }
    for (const site of stationSites) { yield* makeGasStation(site); yield 0; }
    let dl1 = null, built = 0, fireAt = null;
    if (PLAN) for (const l of PLAN.lots) {
      if (l.kind === "station") continue;                 // placeStations built it
      if (l.driveway) roadCuts.push(l.driveway.cut);     // the sidewalk drops to a crossing there
      if (l.entry) roadCuts.push(l.entry);                // (the motel's car park, the car lot)
      const pal = KIND_PAL[l.kind] || PALETTE;
      const color = pal[(h01g(l.x, l.z, 0x7a1) * pal.length) | 0];
      let b = null;
      const bed0 = islandBeds.length;
      if (l.kind === "showroom") {
        const sr = makeShowroom(l.x, l.z);
        dl1 = { x: l.x, z: l.z };
        if (sr && l.use) { sr.use = l.use; sr.name = l.name || null; sr.district = l.district; sr.street = l.street ? l.street.name : null; sr.planId = l.id; sr.lot = l.lot; sites.push(sr); }
      } else if ((l.kind === "motel" || l.kind === "carlot") && CBZ.islandLots) {
        // the motel and the used car lot (world/island_lots.js): venue sites,
        // not `fragile` (the quake and the far form know buildings only);
        // `b` for the record lines below and the motel's kept beds
        const lo = { root: root, makeCar: makeCar, addGlass: addGlass,
          furnish: function (name, host, x, y, z, yaw, o) { return furnish(name, host, x, y, z, yaw, o); } };
        b = CBZ.islandLots.steps ? yield* CBZ.islandLots.steps(l, lo) : CBZ.islandLots.build(l, lo);
        if (b) sites.push(b);
      } else if (l.kind === "tower" || l.kind === "hotel") {
        b = yield* makeTower(l.x, l.z, l.w, l.d, l.storeys * FH, color, l.style, l.lot, { helipad: !!l.helipad, kind: l.kind });
      } else if (l.use === "firestation" && (fireAt = fireSplit(l))) {
        // the fire station: its crew wing, and its engine bay beside it (see
        // THE FIRE STATION); the footway drops to a crossing at the apron, the
        // sign dressing leaves its name to the board over the doors
        fireAt.name = l.name || null;
        l.fireHall = true; l.fireCut = fireAt.cut;
        roadCuts.push(fireAt.cut);
        raisePads.push(fireAt.pad);
        b = yield* makeBuilding(fireAt.ox, fireAt.oz, fireAt.w, l.d, fireAt.storeys, color, l.gy, l.style, l.yaw, { helipad: false, lot: l.lot, kind: l.kind, use: l.use, name: l.name || null, fire: fireAt });
      } else {
        b = yield* makeBuilding(l.x, l.z, l.w, l.d, l.storeys, color, l.gy, l.style, l.yaw, { helipad: !!l.helipad, lot: l.lot, kind: l.kind, use: l.use || null, name: l.name || null });
      }
      if (b) {
        b.lot = l.lot; b.district = l.district; b.kind = l.kind; b.name = l.name || null; b.planId = l.id;
        // what it is for (archipelago islands only: world/island_plan.js assignUses)
        if (l.use) b.use = l.use;
        b.street = l.street ? l.street.name : null;
        built++;
      }
      placeBeds(bed0, b);
      placed.push({ x: l.x, z: l.z, w: l.wx, d: l.wz, lot: l.lot, b: b });
      if (CBZ.bootStep && built % 12 === 0) CBZ.bootStep("island:town");
      yield 0;   // one building a step
    }
    yield* finishRoads();
    yield 0;

    /* THE PARKED CARS, where the plan stood them: against the kerb on the
       residential and industrial streets (facing the way their lane runs,
       traffic keeps right), nose-in in the car-park bays, and on house
       driveways nose to the street. None in a junction mouth, on a
       crossing, a driveway apron or another car. */
    // (none parked across a fire station's apron: its engine comes out there)
    const fireCuts = PLAN ? PLAN.lots.filter(function (l) { return l.fireCut; }).map(function (l) { return l.fireCut; }) : [];
    if (PLAN) for (const c of PLAN.cars) {
      if (fireCuts.some(function (r) { return c.x > r.x0 - 3.5 && c.x < r.x1 + 3.5 && c.z > r.z0 - 3.5 && c.z < r.z1 + 3.5; })) continue;
      makeCar(c.x, c.z, c.yaw, CAR_COLORS[(h01g(c.x, c.z, 0xca9) * CAR_COLORS.length) | 0]);
    }

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    if (CBZ.bootStep) CBZ.bootStep("island:trees");
    /* ---- THE ISLAND'S TREES: kit trees, not green cubes on sticks ----------
       Every tree here used to be two addBox cuboids — a 0.5 m square post and
       a 2.6 m green cube — the single most fake thing on screen. They are now
       the vegetation kit's (world/vegetation.js): leaf-card broadleaf crowns
       on a barked, root-flared bole inland, and coconut palms (curved barked
       trunk, a ring of pinnate drooping fronds) along the coast and on the
       islets. Same positions, same rng draws, same record shape.

       THE RECORD CONTRACT (systems/wildfire.js + systems/disasters.js read it):
         trunk / foliage   meshes whose .material each tree OWNS — the fire
                           recolours and emissive-lights them per tree, so they
                           are per-tree CLONES of one kit material (same
                           program, same textures: no new shader, one draw
                           each, exactly the two draws the boxes cost).
         foliage origin    the CROWN'S CENTRE: wildfire scales the crown about
                           it when it chars, and reads position.y as canopy
                           height (disasters.js: top = y + 1.3).
         trunk origin      the trunk's BASE: the tsunami pivots a flung tree
                           about trunk.position, so it topples from its foot.
         trunkCol          the thin solid collider the boxes had.
         leafHex/barkHex   what reset() repaints — no more hard-coded box green.
       Deterministic: shape variety comes from CBZ.hash01 of the position, so
       the build's rng stream is consumed exactly as before. */
    const flammable = [];
    const VKIT = CBZ.vegetationKit;
    const TREES2 = !!(CBZ.CONFIG && CBZ.CONFIG.TREES_V2 !== false && CBZ.treeGroundUnder);
    const h01t = CBZ.hash01 || function () { return 0.5; };
    const treeGeo = {};
    function geoOnce(key, fn) { return treeGeo[key] || (treeGeo[key] = fn()); }
    // white-ish vertex colour ramp (dark foot -> full top): the kit materials
    // run vertexColors, and a geometry without a colour attribute draws BLACK
    function rampColor(g, low) {
      g.computeBoundingBox();
      const p = g.attributes.position, y0 = g.boundingBox.min.y, dy = Math.max(0.001, g.boundingBox.max.y - y0);
      const c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const t = Math.max(0, Math.min(1, (p.getY(i) - y0) / dy));
        const v = low + (1 - low) * Math.sqrt(t);
        c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v;
      }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      return g;
    }
    // broadleaf bole: unit height (scaled per tree), roots into the soil
    function broadTrunkGeo() {
      return geoOnce("bt", function () {
        const g = CBZ.treeTrunkGeo
          ? CBZ.treeTrunkGeo({ rTop: 0.12, rBase: 0.22, h: 1, seg: 7, roots: 4, spread: 2.3, flare: 1.5, site: "island", uvRepeat: 1.4 })
          : new THREE.CylinderGeometry(0.12, 0.22, 1, 7).translate(0, 0.5, 0);
        return rampColor(g, 0.55);
      });
    }
    // broadleaf crown, origin at its centre: three leaf-card variants
    function broadCrownGeo(v) {
      return geoOnce("bc" + v, function () {
        const spec = [[2.2, 2.9, 5], [2.5, 2.5, 4], [1.9, 3.2, 3]][v];
        let g = CBZ.treeCrownGeo && VKIT
          ? CBZ.treeCrownGeo({ tiers: 2, r: spec[0], h: spec[1], n: spec[2], cards: 12, site: "island", leaf: true, seed: 11 + v * 7 })
          : new THREE.IcosahedronGeometry(spec[0], 1);
        g = g.clone();
        g.computeBoundingBox();
        const bb = g.boundingBox;
        g.translate(0, -(bb.min.y + bb.max.y) / 2, 0);
        if (!g.attributes.color) rampColor(g, 0.6);
        g.computeBoundingSphere();
        return g;
      });
    }
    /* A COCONUT PALM: the vegetation kit's (world/vegetation.js palmTrunk /
       palmCrown, moved there from this file so every coast shares one
       palm): a leaning barked trunk with leaf-scar collars and 11 pinnate
       drooping fronds merged into one geometry. */
    function palmTrunkGeo(v) { return geoOnce("pt" + v, function () { return VKIT.palmTrunk(v); }); }
    function palmCrownGeo(v) { return geoOnce("pc" + v, function () { return VKIT.palmCrown(v); }); }
    // THE SHARED LOOKS. One material per role; each tree clones it (see the
    // record contract above). Tints multiply bright kit textures, so they are
    // authored DARK (linear albedo — this pipeline brightens on the way out).
    const woodBase = VKIT ? VKIT.material("wood") : new THREE.MeshLambertMaterial({ vertexColors: true });
    const leafBase = VKIT ? VKIT.material("foliage") : new THREE.MeshLambertMaterial({ vertexColors: true });
    const frondBase = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    frondBase.name = "survival-palm-frond";
    const leafDepth = VKIT && VKIT.depthMaterial ? VKIT.depthMaterial("foliage") : null;
    const LEAF_TINTS = [0x2f6a26, 0x3b7a2a, 0x2a5e2a, 0x48802e];
    const FROND_TINTS = [0x1c4410, 0x234c12, 0x2a4c14];
    function ownMat(base, hex) { const m = base.clone(); m.color.setHex(hex); m._shared = false; return m; }
    function trunkCollider(x, z, mesh, half) {
      const c = { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, ref: mesh, noCam: true };
      CBZ.colliders.push(c);
      mesh.userData.collider = c;
      return c;
    }
    function plantBroadleaf(x, z, gy, th) {
      const hv = h01t(x, z, 0x7e1);
      let base = gy;
      if (TREES2) base = Math.min(gy, CBZ.treeGroundUnder(groundHeightAt, x, z, 0.6).min) - 0.25;
      const top = gy + th;
      const barkHex = 0x6e5a48, leafHex = LEAF_TINTS[(hv * LEAF_TINTS.length) | 0];
      const trunk = new THREE.Mesh(broadTrunkGeo(), ownMat(woodBase, barkHex));
      trunk.position.set(x, base, z);
      trunk.scale.set(1.15, top + 0.9 - base, 1.15);            // runs up INTO the crown
      trunk.rotation.y = hv * Math.PI * 2;
      trunk.castShadow = true; trunk.receiveShadow = true;
      root.add(trunk);
      const foliage = new THREE.Mesh(broadCrownGeo((h01t(x, z, 0x7e2) * 3) | 0), ownMat(leafBase, leafHex));
      foliage.position.set(x, top + 1.25, z);
      foliage.rotation.y = h01t(x, z, 0x7e3) * Math.PI * 2;
      foliage.castShadow = true; foliage.receiveShadow = true;
      if (leafDepth) foliage.customDepthMaterial = leafDepth;
      root.add(foliage);
      return { trunk, foliage, trunkCol: trunkCollider(x, z, trunk, 0.25), leafHex, barkHex };
    }
    function plantPalm(x, z, gy, H) {
      const v = (h01t(x, z, 0x7e4) * 3) | 0;
      const yaw = h01t(x, z, 0x7e5) * Math.PI * 2;
      const barkHex = 0x8a7a66, leafHex = FROND_TINTS[(h01t(x, z, 0x7e6) * FROND_TINTS.length) | 0];
      const tg = palmTrunkGeo(v);
      const trunk = new THREE.Mesh(tg, ownMat(woodBase, barkHex));
      const sy = H + 0.3;
      trunk.position.set(x, gy - 0.3, z);
      trunk.scale.set(1, sy, 1);
      trunk.rotation.y = yaw;
      trunk.castShadow = true; trunk.receiveShadow = true;
      root.add(trunk);
      // the hub sits on the trunk's (bent, scaled) top, read off its own curve
      const tp = tg.userData.top, bx = tp.x * sy;
      const foliage = new THREE.Mesh(palmCrownGeo((h01t(x, z, 0x7e7) * 3) | 0), ownMat(frondBase, leafHex));
      foliage.position.set(x + bx * Math.cos(yaw), gy - 0.3 + sy * tp.y - 0.05, z - bx * Math.sin(yaw));
      foliage.rotation.y = h01t(x, z, 0x7e8) * Math.PI * 2;
      foliage.castShadow = true;
      root.add(foliage);
      return { trunk, foliage, trunkCol: trunkCollider(x, z, trunk, 0.22), leafHex, barkHex };
    }
    /* WHERE THE TREES ARE is the plan's: a park of shade trees along both
       banks of the ghaut, street trees on the residential verges and palms
       down the downtown and quay streets, palms along the grass edge where
       the beaches are, bush on the volcano's lower skirt and the hills' feet,
       a few in the countryside, four palms in the square. Nothing on the
       live cone above its turf line, nothing on a lot, a driveway, a car
       park or a street. */
    // every tree DRAWS as an instance (world/instance_proxy.js): ~330 trees
    // were ~660 draw calls; the meshes stay the trees the fire, the wave and
    // the storm act on, and drop out of the instance the moment they do
    const treeProxy = CBZ.instanceProxy ? CBZ.instanceProxy(root, { name: "island-trees", dress: CBZ.weatherLeafCoat || null,
      modeOn: function () { return !!(CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode)); } }) : null;
    function proxyTree(rec, palm) {
      if (!treeProxy) return;
      treeProxy.add(rec.trunk, woodBase);
      treeProxy.add(rec.foliage, palm ? frondBase : leafBase);
    }
    if (PLAN) for (const t of PLAN.trees) {
      const x = t.x, z = t.z;
      if (!MF && Math.hypot(x - VOL.x, z - VOL.z) < VOL.r * 0.82) continue;
      const gy = groundHeightAt(x, z);
      const hv = h01t(x, z, 0x7ea);
      const palm = t.kind === "palm";
      const rec = palm ? plantPalm(x, z, gy, 6.5 + hv * 4.5) : plantBroadleaf(x, z, gy, 2.2 + hv * 1.6);
      proxyTree(rec, palm);
      flammable.push({ x, z, trunk: rec.trunk, foliage: rec.foliage, trunkCol: rec.trunkCol, palm: palm,
        leafHex: rec.leafHex, barkHex: rec.barkHex, burning: 0, burnt: false });
      if (flammable.length % 48 === 0) yield 0;
    }
    // ---- the archipelago's palms, on their OWN rng stream so the main
    // island's layout stays byte-identical. They join `flammable`, so they
    // burn and regrow with everything else.
    (function isletPalms() {
      let s4 = 90911;
      const rng4 = () => { s4 = (s4 * 1103515245 + 12345) & 0x7fffffff; return s4 / 0x7fffffff; };
      for (const it of islets) {
        if (!it.big) continue;
        const n = 3 + ((rng4() * 3) | 0);
        for (let k = 0; k < n; k++) {
          const a = rng4() * Math.PI * 2, d = rng4() * it.rw * 0.55;
          const x = it.x + Math.cos(a) * d, z = it.z + Math.sin(a) * d;
          const gy = groundHeightAt(x, z);
          if (gy < 1.2) continue;                 // stay off the wet sand
          const th = 3.2 + rng4() * 1.6;
          rng4(); rng4();                         // the old crown's two draws
          const rec = plantPalm(x, z, gy, th * 1.6 + 1);
          proxyTree(rec, true);
          flammable.push({ x, z, trunk: rec.trunk, foliage: rec.foliage, trunkCol: rec.trunkCol, palm: true,
            leafHex: rec.leafHex, barkHex: rec.barkHex, burning: 0, burnt: false });
        }
      }
    })();
    if (treeProxy) treeProxy.build();

    yield 0;   // (a seam: a streamed build may hand the frame back here)
    if (CBZ.bootStep) CBZ.bootStep("island:rocks");
    // ---- rocks / cover ----
    /* The boulders were 26 separate meshes (26 draws), each a 12-face
       dodecahedron coloured by writing 0.105 linear into the SHARED cmat
       material of 0x6e675e (so anything else in that colour went black too),
       flat-shaded, sitting on the grass like black lumps, and free to land
       against a front door. This loop now only chooses SITES, spending the
       rng stream exactly as before (a, dist, s, three rotation draws, three
       scale draws) so every draw after it is unchanged; world/
       island_dressing.js turns the sites into real rock in ONE draw:
       noise-displaced and facet-cut (the flat broken faces that make a rock
       read as rock), part-buried, sun-bleached on top, lichen on the up
       faces, soil-stained at the foot, in the rock surface map, with a
       fallen piece or two beside the big one. The SITES are where rock is
       on a volcanic island: boulders the floods rolled down the ghaut's bed,
       talus round the hills' feet and the volcano's skirt, and the rocky
       headlands under the hills. Never in a street, on a lot or a forecourt,
       never within 5 m of a building. */
    const rockSites = [];
    function rockSite(x, z, s, salt) {
      if (onRoad(x, z, 3, 3)) return;
      const gy = groundHeightAt(x, z);
      if (surfaceHeightAt(x, z) > gy + 0.02) return;
      if (PLAN && PLAN.padAt(x, z)) return;
      for (const p of placed) { if (Math.abs(p.x - x) < p.w / 2 + 5 && Math.abs(p.z - z) < p.d / 2 + 5) return; }
      for (const q of rockSites) { if (Math.hypot(q.x - x, q.z - z) < (q.s + s) * 1.1) return; }
      const h = function (k) { return h01g(x, z, salt + k); };
      rockSites.push({ x: x, z: z, s: s, kx: 0.8 + h(1) * 0.4, ky: 0.55 + h(2) * 0.35, kz: 0.8 + h(3) * 0.4,
        yaw: h(4) * Math.PI, tilt: (h(5) - 0.5) * 0.5 });
    }
    if (PLAN) {
      const G = PLAN.ghaut;
      for (let i = 0; i + 1 < G.pts.length; i++) {
        const a = G.pts[i], b = G.pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
        const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
        for (let t = 5; t < len; t += 8) {
          const hh = h01g(a.x + t, a.z, 0x9a1);
          if (hh < 0.35) continue;
          const off = (h01g(a.x, a.z + t, 0x9a2) - 0.5) * G.half * 1.4;
          rockSite(a.x + (b.x - a.x) * t / len + nx * off, a.z + (b.z - a.z) * t / len + nz * off, 0.7 + hh * 1.3, 0x9b0);
        }
      }
      for (const hl of hills) {
        const n = hl.volcano ? 14 : 6;
        for (let k = 0; k < n; k++) {
          const a = h01g(hl.x, k, 0x9a3) * Math.PI * 2, rr = hl.r * (hl.volcano ? 0.88 + 0.16 * h01g(k, hl.z, 0x9a4) : 0.92 + 0.14 * h01g(k, hl.z, 0x9a4));
          const x = hl.x + Math.cos(a) * rr, z = hl.z + Math.sin(a) * rr;
          if (Math.hypot(x - cx, z - cz) > R - 3) continue;
          rockSite(x, z, 1 + h01g(x, z, 0x9a5) * 1.8, 0x9c0);
        }
      }
    }

    /* ---- THE HARBOUR AND THE BRIDGES ---------------------------------------
       What the plan made over the water and across the ghaut, built:
         QUAY        the reclaimed land's deck (it is ground: groundHeightAt
                     answers it, so you walk it and the water stops at its
                     face), a sheet-piled concrete face down into the basin
                     with a granite coping, timber fenders, bollards every 12
                     m and ladders every 30, and the same walls round its
                     ends where it stands proud of the beach
         CARGO PIER  a concrete pier on the quay's line, bollards down its face
         BREAKWATER  a rubble mound: a concrete crest walk on a core, armoured
                     with rough basalt blocks down both slopes, the lighthouse
                     on its head (its lens lights with the dark, like every
                     lamp on the island)
         JETTIES     timber decks on piles for the marina, walk platforms
         BRIDGES     a concrete deck slab under every street that crosses the
                     ghaut (the street kit lays the road and walks ON it), its
                     fascia, a parapet each side (solid) and abutments
       One merged mesh per material (concrete, rock, timber, paint), plus the
       lens. Every piece is placed off the plan's numbers: nothing here is a
       coordinate. */
    yield 0;   // (a seam: a streamed build may hand the frame back here)
    const harbourOut = { boats: [], lens: null, points: [], jetties: [], bridges: [], lamp: { out: false } };
    /* THE BRIDGES. Every street that crosses the ghaut does it on a beam
       bridge at the plain's own level: a concrete deck slab 0.8 m deep with
       its fascia, the carriageway and both sidewalks ON it (the street kit
       leaves the span to the bridge: o.skip), a parapet each side (solid),
       an abutment in each bank. Each bridge is ITS OWN group with its origin
       at the deck's centre, so the flood can take one: its record carries
       the group, its colliders and its deck platform (systems/flashflood.js
       fails a bridge by pulling those and setting record.failed, and the
       walkable floor drops to the ravine's there); arena.reset() puts it
       back. */
    function* buildBridges() {
      if (!PLAN || !PLAN.bridges.length) return;
      const C = CBZ.islandRoadKit && CBZ.islandRoadKit.C ? CBZ.islandRoadKit.C : { HW: 3.5, WALK: 5.5, CURB: 0.15, LIFT: 0.04 };
      const HW = C.HW, WALK = C.WALK, CURB = C.CURB, LIFT = C.LIFT;
      const concM = skinMat("concrete"); concM.name = "island-bridge-concrete";
      const asphM = skinMat("asphalt"); asphM.name = "island-bridge-asphalt";
      const BGU = THREE.BufferGeometryUtils;
      for (const br of PLAN.bridges) {
        yield 0;
        const along = function (t, off) { return br.vertical ? { x: br.at + off, z: t } : { x: t, z: br.at + off }; };
        const mid = along((br.a + br.b) / 2, 0);
        const deckMid = PLAN.plainBaseAt(mid.x, mid.z);
        const grp = new THREE.Group();
        grp.position.set(mid.x, deckMid, mid.z);
        grp.name = "island-bridge";
        root.add(grp);
        const cParts = [], aParts = [];
        const yaw = br.vertical ? 0 : Math.PI / 2;     // local +z runs along the road
        const piece = function (list, t, off, y, w, h, d, rgb) {
          const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
          g.deleteAttribute("uv");
          g.rotateY(yaw);
          const q = along(t, off);
          g.translate(q.x - mid.x, y - deckMid, q.z - mid.z);
          const n = g.attributes.position.count, c = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
          g.setAttribute("color", new THREE.BufferAttribute(c, 3));
          list.push(g);
        };
        const FACE = [0.20, 0.195, 0.185], COPE = [0.40, 0.39, 0.37], WALKC = [0.34, 0.33, 0.31], ASPH = [0.055, 0.055, 0.058];
        let dMin = 1e9, dMax = -1e9;
        for (let t = br.a; t < br.b - 1e-6; t += 2) {
          const t1 = Math.min(br.b, t + 2), tm = (t + t1) / 2, len = t1 - t;
          const c0 = along(tm, 0), deck = PLAN.plainBaseAt(c0.x, c0.z);
          dMin = Math.min(dMin, deck); dMax = Math.max(dMax, deck);
          if (late()) yield 0;
          piece(cParts, tm, 0, deck - 0.42, WALK * 2 + 0.4, 0.8, len, FACE);              // the slab
          piece(aParts, tm, 0, deck + LIFT / 2, HW * 2, LIFT, len, ASPH);                   // the carriageway
          for (const s2 of [-1, 1]) {
            piece(cParts, tm, s2 * (HW + WALK) / 2, deck + CURB / 2, WALK - HW, CURB, len, WALKC);   // a sidewalk
            piece(cParts, tm, s2 * (WALK + 0.05), deck + 0.55, 0.3, 0.9, len, COPE);        // the parapet
          }
        }
        for (const te of [br.a, br.b]) {
          const c0 = along(te, 0), deck = PLAN.plainBaseAt(c0.x, c0.z);
          piece(cParts, te, 0, deck - 2.2, WALK * 2 + 0.8, 4.0, 1.2, FACE);               // an abutment
        }
        const mk = function* (parts, m2, name) {
          if (!parts.length || !BGU) return null;
          const g = yield* mergeSteps(parts);
          parts.forEach(function (p) { p.dispose(); });
          const P2 = g.attributes.position, uv = new Float32Array(P2.count * 2);
          for (let i = 0; i < P2.count; i++) { uv[i * 2] = (P2.getX(i) + mid.x) / 2.4; uv[i * 2 + 1] = (P2.getZ(i) + mid.z + P2.getY(i)) / 2.4; if ((i & 2047) === 2047 && late()) yield 0; }
          g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
          yield* packNormColSteps(g);
          yield* sphereSteps(g);
          const m = new THREE.Mesh(g, m2); m.name = name; m.castShadow = true; m.receiveShadow = true;
          grp.add(m);
          return m;
        };
        yield* mk(cParts, concM, "island-bridge-concrete");
        yield* mk(aParts, asphM, "island-bridge-deck");
        const cols = [];
        for (const s2 of [-1, 1]) {
          const p0 = along(br.a, s2 * (WALK + 0.05)), p1 = along(br.b, s2 * (WALK + 0.05));
          const c = { minX: Math.min(p0.x, p1.x) - 0.16, maxX: Math.max(p0.x, p1.x) + 0.16,
            minZ: Math.min(p0.z, p1.z) - 0.16, maxZ: Math.max(p0.z, p1.z) + 0.16, y0: dMin + 0.05, y1: dMax + 1.0, ref: null };
          CBZ.colliders.push(c); cols.push(c);
        }
        // the deck is walked through the street surface (roadGround); the
        // platform is what a disaster pulls to say "this is no longer here"
        // (it is never higher than the deck you stand on)
        const plat = { minX: br.x0, maxX: br.x1, minZ: br.z0, maxZ: br.z1, top: dMin + LIFT };
        CBZ.platforms.push(plat);
        // the record: the flood's bridge contract (systems/flashflood.js
        // normBridge) and the reset this file owes it
        Object.assign(br, {
          x: mid.x, z: mid.z, minX: br.x0, maxX: br.x1, minZ: br.z0, maxZ: br.z1,
          len: br.b - br.a, width: WALK * 2, ax: br.vertical ? 0 : 1, az: br.vertical ? 1 : 0,
          deckY: deckMid + LIFT, soffitY: deckMid - 0.82, group: grp, colliders: cols, platforms: [plat],
          failed: false, home: null,
        });
        br._home = { x: grp.position.x, y: grp.position.y, z: grp.position.z };
        harbourOut.bridges.push(br);
      }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    function resetBridges() {
      for (const br of harbourOut.bridges) {
        const g = br.group, H = br._home;
        if (g && H) { g.position.set(H.x, H.y, H.z); g.rotation.set(0, 0, 0); g.visible = true; }
        for (const c of br.colliders) if (CBZ.colliders.indexOf(c) === -1) CBZ.colliders.push(c);
        for (const p of br.platforms) if (CBZ.platforms.indexOf(p) === -1) CBZ.platforms.push(p);
        br.failed = false; br.home = null; br.state = undefined; br.dmg = 0;
      }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    const resetHooks = [];
    /* EVERY TREE'S HOME, so the reset can put back one a disaster carried
       off: the tsunami re-parents an uprooted trunk and crown into the flow
       (systems/disasters.js) and nothing ever brought them back: the next
       match had last match's trees lying in its streets, their stumps gone
       and their colliders pulled. */
    for (const t of flammable) {
      const h = {};
      if (t.trunk) h.trunk = { parent: t.trunk.parent, p: t.trunk.position.clone(), q: t.trunk.quaternion.clone(), s: t.trunk.scale.clone(), vis: t.trunk.visible };
      if (t.foliage) h.foliage = { parent: t.foliage.parent, p: t.foliage.position.clone(), q: t.foliage.quaternion.clone(), s: t.foliage.scale.clone(), vis: t.foliage.visible };
      t._home = h;
    }
    function treeHome(t) {
      const H = t._home; if (!H) return;
      for (const k of ["trunk", "foliage"]) {
        const o = t[k], h = H[k];
        if (!o || !h || !h.parent) continue;
        if (o.parent !== h.parent) {
          const was = o.parent;
          h.parent.add(o);
          if (was && was !== h.parent && was.parent && !was.children.length) was.parent.remove(was);
        }
        o.position.copy(h.p); o.quaternion.copy(h.q); o.scale.copy(h.s); o.visible = h.vis;
      }
      if (t.trunkCol && CBZ.colliders.indexOf(t.trunkCol) < 0) CBZ.colliders.push(t.trunkCol);
      t._tsuUproot = 0;
    }
    yield* (function* harbourAndBridges() {
      if (!PLAN) return;
      const BGU = THREE.BufferGeometryUtils;
      if (!BGU || !BGU.mergeBufferGeometries) return;
      const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), V4 = new THREE.Vector3(), S4 = new THREE.Vector3();
      function Acc(tile) { return { parts: [], tile: tile }; }
      function put(A, g, x, y, z, yaw, rgb, sx, sy, sz) {
        g = g.index ? g.toNonIndexed() : g;
        E4.set(0, yaw || 0, 0); Q4.setFromEuler(E4); V4.set(x, y, z); S4.set(sx || 1, sy || 1, sz || 1);
        M4.compose(V4, Q4, S4);
        g.applyMatrix4(M4);
        const n = g.attributes.position.count, c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
        g.setAttribute("color", new THREE.BufferAttribute(c, 3));
        if (g.attributes.uv) g.deleteAttribute("uv");
        A.parts.push(g);
      }
      function box(A, x, y, z, w, h, d, rgb, yaw) { put(A, new THREE.BoxGeometry(w, h, d), x, y, z, yaw, rgb); }
      function cyl(A, x, y0, z, r0, r1, h, seg, rgb) { put(A, new THREE.CylinderGeometry(r1, r0, h, seg || 10), x, y0 + h / 2, z, 0, rgb); }
      // world-planar UVs by each triangle's dominant axis, so a map reads at
      // real scale on every face
      function* planarUV(g, tile) {
        const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
        for (let i = 0; i < n; i += 3) {
          if (i % 768 === 765 && late()) yield 0;
          a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
          e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
          const ax = Math.abs(e1.x), ay = Math.abs(e1.y), az = Math.abs(e1.z);
          for (let k = 0; k < 3; k++) {
            const q = k === 0 ? a : k === 1 ? b : c;
            let u, v;
            if (ay >= ax && ay >= az) { u = q.x; v = q.z; } else if (ax >= az) { u = q.z; v = q.y; } else { u = q.x; v = q.y; }
            uv[(i + k) * 2] = u / tile; uv[(i + k) * 2 + 1] = v / tile;
          }
        }
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      }
      function* flush(A, m2, name, cast) {
        if (!A.parts.length) return null;
        const g = yield* mergeSteps(A.parts);
        A.parts.forEach(function (p) { p.dispose(); });
        yield* planarUV(g, A.tile);
        yield* packNormColSteps(g);
        yield* sphereSteps(g);
        const mesh = new THREE.Mesh(g, m2);
        mesh.name = name; mesh.castShadow = !!cast; mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        root.add(mesh);
        return mesh;
      }
      const conc = Acc(2.4), rock = Acc(2.2), wood = Acc(1.6), paint = Acc(1.2);
      const C_DECK = [0.30, 0.29, 0.27], C_FACE = [0.20, 0.195, 0.185], C_COPE = [0.40, 0.39, 0.37];
      const C_FEND = [0.055, 0.042, 0.03], C_IRON = [0.03, 0.03, 0.034], C_RUST = [0.11, 0.055, 0.03];
      const C_ROCK = [0.075, 0.07, 0.066], C_CORE = [0.10, 0.095, 0.088], C_TIMB = [0.17, 0.12, 0.08];
      const H = PLAN.harbour, Q = H.quay, seaY = OCEAN_Y;
      const FOOT = -7.5;                    // walls and piles run down past the visible water

      // ---- THE QUAY: deck (2 m cells on its own height), face, ends ----
      {
        const nx = Math.ceil((Q.x1 - Q.x0) / 2), nz = Math.ceil((Q.z1 - Q.z0) / 2);
        const pos = [], col = [], idx = [];
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
          yield 0;
          const x = Q.x0 + (Q.x1 - Q.x0) * i / nx, z = Q.z0 + (Q.z1 - Q.z0) * j / nz;
          pos.push(x, PLAN.quayTop(x, z) + 0.004, z);
          const k = 0.92 + 0.12 * h01g(Math.round(x / 2), Math.round(z / 2), 0xa71);
          col.push(C_DECK[0] * k, C_DECK[1] * k, C_DECK[2] * k);
        }
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          yield 0;
          const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
          idx.push(a, c, b, b, c, e);
        }
        let g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        g = g.toNonIndexed();
        conc.parts.push(g);
        // the face and the two ends: wall slabs 2 m long down to the foot
        const top = function (x, z) { return PLAN.quayTop(x, z); };
        for (let x = Q.x0; x < Q.x1 - 1e-6; x += 2) {
          yield 0;
          const x1 = Math.min(Q.x1, x + 2), mx = (x + x1) / 2, t = top(mx, Q.z1);
          box(conc, mx, (t + FOOT) / 2, Q.z1 + 0.3, x1 - x, t - FOOT, 0.6, C_FACE);
          box(conc, mx, t + 0.11, Q.z1 + 0.15, x1 - x, 0.22, 0.9, C_COPE);
          harbourOut.points.push({ x: mx, z: Q.z1 });
        }
        for (const side of [-1, 1]) {
          yield 0;
          const xe = side < 0 ? Q.x0 : Q.x1;
          for (let z = Q.z0; z < Q.z1 - 1e-6; z += 2) {
            yield 0;
            const z1 = Math.min(Q.z1, z + 2), mz = (z + z1) / 2;
            const t = top(xe, mz), g0 = groundHeightAt(xe + side * 1.5, mz);
            if (t - g0 < 0.12) continue;                 // flush with the land there
            box(conc, xe + side * 0.3, (t + FOOT) / 2, mz, 0.6, t - FOOT, z1 - z, C_FACE);
            box(conc, xe + side * 0.15, t + 0.11, mz, 0.9, 0.22, z1 - z, C_COPE);
          }
        }
        // fenders, bollards, ladders along the face
        for (let x = Q.x0 + 3; x < Q.x1 - 2; x += 6) {
          yield 0;
          const t = top(x, Q.z1);
          box(wood, x, t - 0.9, Q.z1 + 0.68, 0.3, 1.8, 0.16, C_FEND);
        }
        for (let x = Q.x0 + 6; x < Q.x1 - 3; x += 12) {
          yield 0;
          const t = top(x, Q.z1 - 0.8);
          cyl(paint, x, t, Q.z1 - 0.7, 0.2, 0.17, 0.55, 10, C_IRON);
          cyl(paint, x, t + 0.55, Q.z1 - 0.7, 0.26, 0.26, 0.07, 10, C_IRON);
          const c = { minX: x - 0.25, maxX: x + 0.25, minZ: Q.z1 - 0.95, maxZ: Q.z1 - 0.45, y0: t, y1: t + 0.62, ref: null, noCam: true };
          CBZ.colliders.push(c);
        }
        for (let x = Q.x0 + 15; x < Q.x1 - 5; x += 30) {
          yield 0;
          const t = top(x, Q.z1);
          for (const s2 of [-0.25, 0.25]) box(paint, x + s2, (t + seaY - 1.5) / 2, Q.z1 + 0.66, 0.05, t - seaY + 1.5, 0.05, C_RUST);
          for (let y = seaY - 1.2; y < t; y += 0.3) box(paint, x, y, Q.z1 + 0.66, 0.5, 0.035, 0.035, C_RUST);
        }
      }

      // ---- THE CARGO PIER and THE JETTIES ----
      for (const p of H.piers) {
        yield 0;
        if ((++__dn & 3) === 0) yield 0;
        if (p.kind === "cargo") {
          box(conc, (p.x0 + p.x1) / 2, (p.deck + FOOT) / 2, (p.z0 + p.z1) / 2 + 0.2, p.x1 - p.x0, p.deck - FOOT, p.z1 - p.z0 - 0.4, C_FACE);
          box(conc, (p.x0 + p.x1) / 2, p.deck + 0.002, (p.z0 + p.z1) / 2, p.x1 - p.x0 - 0.2, 0.01, p.z1 - p.z0, C_DECK);
          for (let z = p.z0 + 4; z < p.z1 - 1; z += 8) for (const xe of [p.x0 + 0.6, p.x1 - 0.6]) {
            yield 0;
            cyl(paint, xe, p.deck, z, 0.2, 0.17, 0.55, 10, C_IRON);
            cyl(paint, xe, p.deck + 0.55, z, 0.26, 0.26, 0.07, 10, C_IRON);
            CBZ.colliders.push({ minX: xe - 0.25, maxX: xe + 0.25, minZ: z - 0.25, maxZ: z + 0.25, y0: p.deck, y1: p.deck + 0.62, ref: null, noCam: true });
          }
          harbourOut.points.push({ x: (p.x0 + p.x1) / 2, z: p.z1 });
        } else {
          const D = p.deck, w = p.x1 - p.x0;
          // planks across, two stringers, piles every 3 m
          for (let z = p.z0 + 0.15; z < p.z1; z += 0.3) {
            yield 0;
            const k = 0.9 + 0.18 * h01g(p.x0, Math.round(z * 10), 0xa72);
            box(wood, (p.x0 + p.x1) / 2, D - 0.03, z, w, 0.06, 0.27, [C_TIMB[0] * k, C_TIMB[1] * k, C_TIMB[2] * k]);
          }
          for (const xe of [p.x0 + 0.2, p.x1 - 0.2]) box(wood, xe, D - 0.2, (p.z0 + p.z1) / 2, 0.2, 0.28, p.z1 - p.z0, C_FEND);
          for (let z = p.z0 + 1.5; z < p.z1; z += 3) for (const xe of [p.x0 + 0.15, p.x1 - 0.15]) {
            yield 0;
            cyl(wood, xe, FOOT, z, 0.16, 0.14, D + 0.45 - FOOT, 8, C_FEND);
            CBZ.colliders.push({ minX: xe - 0.16, maxX: xe + 0.16, minZ: z - 0.16, maxZ: z + 0.16, y0: D, y1: D + 0.45, ref: null, noCam: true });
          }
          const plat = { minX: p.x0, maxX: p.x1, minZ: p.z0 - 0.3, maxZ: p.z1, top: D };
          CBZ.platforms.push(plat);
          harbourOut.jetties.push({ x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1, deck: D, plat: plat });
          harbourOut.points.push({ x: (p.x0 + p.x1) / 2, z: p.z1 });
        }
      }

      // ---- THE BREAKWATER: core, crest walk, armour, the lighthouse ----
      {
        const crest = H.crest, half = H.half, slope = H.slope;
        const lowY = seaY - 4.5;
        const run = half + (crest - lowY) * slope;
        for (const sg of H.breakwater) {
          yield 0;
          const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
          const nx = -uz, nz = ux, yaw = Math.atan2(ux, uz);
          // the core as a trapezoid prism (a cross-section swept down the arm)
          const sh = new THREE.Shape();
          sh.moveTo(-run, lowY); sh.lineTo(-half, crest - 0.25); sh.lineTo(half, crest - 0.25); sh.lineTo(run, lowY); sh.closePath();
          const core = new THREE.ExtrudeGeometry(sh, { depth: L + half * 2, bevelEnabled: false });
          core.translate(0, 0, -half);
          put(rock, core, sg.ax, 0, sg.az, yaw, C_CORE);
          // the crest walk: a concrete cap
          box(conc, (sg.ax + sg.bx) / 2, crest - 0.12, (sg.az + sg.bz) / 2, half * 2, 0.24, L + half * 2, C_COPE, yaw);
          // armour: rough blocks down both slopes, staggered
          for (let t = -half; t < L + half; t += 2.6) for (const s2 of [-1, 1]) for (let row = 0; row < 3; row++) {
            yield 0;
            const e = half + 0.8 + row * 2.4;
            const y = crest - 0.2 - (e - half) / slope;
            const jit = h01g(Math.round(sg.ax + t), row * 7 + s2, 0xa73);
            const tt = t + (row & 1) * 1.3 + (jit - 0.5) * 0.8;
            const x = sg.ax + ux * tt + nx * s2 * e, z = sg.az + uz * tt + nz * s2 * e;
            const sz = 1.25 + jit * 0.7;
            const g = new THREE.DodecahedronGeometry(1, 0);
            put(rock, g, x, y, z, jit * 6.28, [C_ROCK[0] * (0.85 + jit * 0.3), C_ROCK[1] * (0.85 + jit * 0.3), C_ROCK[2] * (0.85 + jit * 0.3)], sz, sz * 0.62, sz * 0.9);
          }
          for (let t = 0; t <= L; t += 10) harbourOut.points.push({ x: sg.ax + ux * t, z: sg.az + uz * t });
        }
        /* THE LIGHTHOUSE on the head. It was a white tube with a red cone on
           it: no door, no window, a ring of twelve posts round nothing and a
           grey drum for a lantern. Now it is built the way a harbour light
           is: a tapered masonry tower in its day-mark bands on a plinth, the
           door at its foot facing the walk out along the breakwater, small
           stair windows up the shaft, a gallery on corbels with a real rail,
           a glazed lantern on its astragals with the lens inside, and the
           domed cap with its ventilator ball and lightning rod. */
        const lh = H.light, g0 = crest;
        const WHITE = [0.72, 0.71, 0.67], RED = [0.42, 0.05, 0.04], DARK = [0.035, 0.04, 0.045];
        const TB = 1.6, TT = 1.12, TH = 8.6, t0 = g0 + 0.8;          // the tower: base and top radius, height
        const rAt = function (y) { return TB + (TT - TB) * Math.max(0, Math.min(1, (y - t0) / TH)); };
        cyl(conc, lh.x, g0 - 0.1, lh.z, 2.25, 2.1, 0.9, 8, C_COPE);                  // the plinth
        cyl(paint, lh.x, t0, lh.z, TB, TT, TH, 24, WHITE);                          // the shaft
        for (const yb of [t0 + 2.4, t0 + 5.6]) {                                    // the day-mark bands
          cyl(paint, lh.x, yb, lh.z, rAt(yb) + 0.012, rAt(yb + 1.2) + 0.012, 1.2, 24, RED);
        }
        // the door faces the walk back to the quay (toward the island)
        const fa = Math.atan2(cz - lh.z, cx - lh.x), fux = Math.cos(fa), fuz = Math.sin(fa), fyaw = Math.atan2(fux, fuz);
        const on = function (r, y, lat) { return [lh.x + fux * r - fuz * lat, y, lh.z + fuz * r + fux * lat]; };
        { const q = on(TB - 0.02, t0 + 1.05, 0); box(paint, q[0], q[1], q[2], 0.92, 2.1, 0.12, DARK, fyaw); }       // the leaf, set in
        for (const lat of [-0.52, 0.52]) { const q = on(TB + 0.04, t0 + 1.12, lat); box(paint, q[0], q[1], q[2], 0.12, 2.24, 0.14, WHITE, fyaw); }
        { const q = on(TB + 0.05, t0 + 2.3, 0); box(paint, q[0], q[1], q[2], 1.22, 0.16, 0.2, WHITE, fyaw); }      // the hood over it
        { const q = on(TB + 0.3, t0 - 0.06, 0); box(conc, q[0], q[1], q[2], 1.2, 0.12, 0.6, C_COPE, fyaw); }       // the step
        // the stair windows, turning up the shaft
        for (let k = 0; k < 3; k++) {
          const y = t0 + 3.0 + k * 2.1, a2 = fa + 2.2 + k * 2.1, ux = Math.cos(a2), uz = Math.sin(a2), wy = Math.atan2(ux, uz), r = rAt(y);
          box(paint, lh.x + ux * (r - 0.02), y, lh.z + uz * (r - 0.02), 0.34, 0.62, 0.1, DARK, wy);
          box(paint, lh.x + ux * (r + 0.03), y - 0.36, lh.z + uz * (r + 0.03), 0.46, 0.07, 0.14, WHITE, wy);
          box(paint, lh.x + ux * (r + 0.03), y + 0.36, lh.z + uz * (r + 0.03), 0.46, 0.06, 0.1, WHITE, wy);
        }
        // the gallery: corbels under a deck, a rail of posts, top and middle rails
        const gy = t0 + TH;
        cyl(paint, lh.x, gy - 0.5, lh.z, TT + 0.02, 1.9, 0.5, 24, WHITE);           // the corbel table
        cyl(paint, lh.x, gy, lh.z, 2.0, 2.0, 0.14, 24, C_IRON);                     // the deck
        const NP = 16;
        for (let k = 0; k < NP; k++) {
          yield 0;
          const a2 = k / NP * Math.PI * 2, ux = Math.cos(a2), uz = Math.sin(a2), a3 = (k + 0.5) / NP * Math.PI * 2;
          box(paint, lh.x + ux * 1.92, gy + 0.6, lh.z + uz * 1.92, 0.05, 1.05, 0.05, C_IRON);
          const seg = 2 * 1.92 * Math.sin(Math.PI / NP) + 0.02, ry = Math.atan2(-Math.sin(a3), Math.cos(a3)) + Math.PI / 2;
          box(paint, lh.x + Math.cos(a3) * 1.88, gy + 1.12, lh.z + Math.sin(a3) * 1.88, seg, 0.05, 0.05, C_IRON, ry);
          box(paint, lh.x + Math.cos(a3) * 1.88, gy + 0.6, lh.z + Math.sin(a3) * 1.88, seg, 0.03, 0.03, C_IRON, ry);
        }
        // the lantern: a low wall, ten astragals, the ring over them, the
        // glazing between (its own see-through mesh), the dome and the ball
        const ly0 = gy + 0.14, LR = 1.0, LH = 1.45;
        cyl(paint, lh.x, ly0, lh.z, LR + 0.05, LR + 0.05, 0.45, 20, WHITE);
        for (let k = 0; k < 10; k++) {
          const a2 = k / 10 * Math.PI * 2;
          box(paint, lh.x + Math.cos(a2) * LR, ly0 + 0.45 + LH / 2, lh.z + Math.sin(a2) * LR, 0.06, LH, 0.06, C_IRON);
        }
        cyl(paint, lh.x, ly0 + 0.45 + LH, lh.z, LR + 0.08, LR + 0.08, 0.12, 20, C_IRON);
        put(paint, new THREE.SphereGeometry(LR + 0.08, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), lh.x, ly0 + 0.57 + LH, lh.z, 0, RED, 1, 0.62, 1);
        put(paint, new THREE.SphereGeometry(0.18, 10, 6), lh.x, ly0 + 0.57 + LH + 0.72, lh.z, 0, C_IRON);
        cyl(paint, lh.x, ly0 + 0.57 + LH + 0.85, lh.z, 0.02, 0.012, 0.9, 5, C_IRON);
        {
          const gm = new THREE.MeshLambertMaterial({ color: 0x9fb7bf, transparent: true, opacity: 0.32, depthWrite: false });
          gm.name = "island-lighthouse-glazing";
          const glz = new THREE.Mesh(new THREE.CylinderGeometry(LR - 0.02, LR - 0.02, LH, 10, 1, true), gm);
          glz.position.set(lh.x, ly0 + 0.45 + LH / 2, lh.z); glz.name = "island-lighthouse-glazing"; glz.renderOrder = 2;
          root.add(glz);
        }
        CBZ.colliders.push({ minX: lh.x - 1.7, maxX: lh.x + 1.7, minZ: lh.z - 1.7, maxZ: lh.z + 1.7, y0: g0 - 0.1, y1: ly0 + 2.4, ref: null });
        const lensMat = new THREE.MeshBasicMaterial({ color: 0x333330 });
        lensMat.name = "island-lighthouse-lens";
        // the lens: a drum of prisms on its pedestal, inside the glazing
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.8, 12), lensMat);
        lens.position.set(lh.x, ly0 + 0.45 + 0.75, lh.z); lens.name = "island-lighthouse-lens";
        root.add(lens);
        cyl(paint, lh.x, ly0 + 0.45, lh.z, 0.22, 0.16, 0.35, 8, C_IRON);
        harbourOut.lens = lens;
        let lastK = -1;
        if (CBZ.onUpdate) CBZ.onUpdate(48.4, function () {
          if (!CBZ.game || !CBZ.islandModeOn || !CBZ.islandModeOn(CBZ.game.mode)) return;
          // (a light nobody has lit stays dark: world/isles_harbor.js, the keeper)
          const n = harbourOut.lamp.out ? 0 : CBZ.lightsOnAmount ? CBZ.lightsOnAmount() : (CBZ.nightAmount || 0);
          // a flash every 6 s once it is dark enough to need one
          const t = (CBZ.now || 0) / 1000;
          // (each of the Isles has a light of its own, world/isles_lights.js: the lens burns when its beam comes round)
          const own = CBZ.isleBeaconAt ? CBZ.isleBeaconAt(lh.x, lh.z) : null;
          const flash = own != null ? own : n > 0.25 ? Math.max(0, 1 - Math.abs(((t % 6) / 6) - 0.5) * 12) : 0;
          const k = Math.min(1, n * 0.6 + flash);
          if (Math.abs(k - lastK) < 0.01) return;
          lastK = k;
          lensMat.color.setRGB(0.2 + 0.85 * k, 0.2 + 0.78 * k, 0.19 + 0.55 * k);
        });
        harbourOut.points.push({ x: lh.x, z: lh.z });
      }

      // ---- THE BRIDGES over the ghaut: each its own group (see below) ----
      yield* buildBridges();

      const concMat = skinMat("concrete"); concMat.name = "island-harbour-concrete";
      const rockMat = skinMat("rock"); rockMat.name = "island-harbour-rock";
      const woodMat = skinMat("wood"); woodMat.name = "island-harbour-timber";
      const paintMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); paintMat.name = "island-harbour-paint";
      yield* flush(conc, concMat, "island-harbour-concrete", true); yield 0;
      yield* flush(rock, rockMat, "island-breakwater", true); yield 0;
      yield* flush(wood, woodMat, "island-harbour-timber", true); yield 0;
      yield* flush(paint, paintMat, "island-harbour-ironwork", true); yield 0;
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();

      // ---- THE BOATS, moored at their berths (world/water_hulls.js hulls) ----
      const MH = CBZ.marineHulls;
      const maxBoats = (WORLD !== "archipelago" && CBZ.deviceClass === "phone") ? 5 : H.berths.length;
      if (MH && MH.build) for (let bi = 0; bi < H.berths.length && harbourOut.boats.length < maxBoats; bi++) {
        const bt = H.berths[bi];
        if ((++__dn & 3) === 0) yield 0;
        let g = null;
        try { g = MH.build(bt.key); } catch (e) { g = null; }
        if (!g) continue;
        const spec = MH.spec ? MH.spec(bt.key) : null;
        const ride = spec && spec.rideAbove != null ? spec.rideAbove : 0.06;
        g.position.set(bt.x, seaY + ride, bt.z);
        g.rotation.set(0, bt.heading, 0);
        g.name = "island-moored-" + bt.key;
        g.userData.dynamic = true;
        /* THE HULL IS ITS TEMPLATE'S. MH.build clones a cached template
           (world/water_hulls.js), and a clone shares its geometry with every
           other boat of its kind on every island. Unmarked, the island going
           away (archipelago.js drop -> CBZ.freeObjectsSteps) disposed those
           geometries while the next island's moored boats still drew them,
           and their arrays had gone GPU-only with the first island
           (oneCopySteps): the next draw re-uploaded from nothing and every
           render threw "Cannot read properties of null (reading
           'byteLength')" from the first island-to-island crossing on. */
        g.traverse(function (o) { if (o.geometry) o.geometry._shared = true; });
        root.add(g);
        harbourOut.boats.push({ group: g, x: bt.x, z: bt.z, yaw: bt.heading, len: bt.loa, beam: bt.beam,
          draft: spec && spec.draft != null ? spec.draft : 0.5, key: bt.key, ride: ride, moored: true });
      }
      // they ride the swell while they are moored and nobody else is moving
      // them (a storm that weathervanes a hull turns it: from then on it is
      // the storm's). Only near the camera; a boat 200 m off does not bob.
      let _bobT = 0;
      if (harbourOut.boats.length && CBZ.onUpdate) CBZ.onUpdate(47.96, function (dt) {
        if (!CBZ.game || !CBZ.islandModeOn || !CBZ.islandModeOn(CBZ.game.mode)) return;
        _bobT += dt || 0;
        const cam = CBZ.camera;
        for (const bt of harbourOut.boats) {
          const g = bt.group;
          if (!bt.moored || Math.abs(g.rotation.y - bt.yaw) > 1e-4 || Math.abs(g.position.x - bt.x) > 0.05 || Math.abs(g.position.z - bt.z) > 0.05) { bt.moored = false; continue; }
          if (cam && Math.abs(cam.position.x - bt.x) + Math.abs(cam.position.z - bt.z) > 260) continue;
          const sy = CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(bt.x, bt.z) : seaY;
          g.position.y = sy + bt.ride;
          g.rotation.z = Math.sin(_bobT * 1.3 + bt.x) * 0.035 / Math.max(1, bt.beam * 0.5);
          g.rotation.x = Math.sin(_bobT * 0.9 + bt.z) * 0.02 / Math.max(1, (bt.len || 6) * 0.12);
        }
      });
    })();

    yield 0;
    // THE AIRSTRIP (island_plan.js cfg.airstrip): its fill is ground already
    // (the plan's madeAt); this draws it
    if (PLAN && PLAN.airstrip) yield* buildAirstrip(PLAN.airstrip, root, OCEAN_Y);
    // what this island has and no other (world/island_landmarks.js)
    const landmarks = PLAN && CBZ.islandLandmarks
      ? yield* CBZ.islandLandmarks.steps({ root: root, plan: PLAN, hills: hills, groundAt: groundHeightAt, oceanY: OCEAN_Y }) : null;
    // the town between the buildings: yards, the square, the car parks, the
    // hydrants, the farm, the rocks (world/island_dressing.js; result also at
    // CBZ.islandDressing.current). It reads the plan for where each goes.
    const dressCtx = { root: root, cx: cx, cz: cz, R: R, plan: PLAN, ROADW: ROADW, groundHeightAt: groundHeightAt, surfaceHeightAt: surfaceHeightAt, onRoad: onRoad, placed: placed, fragile: fragile, roadSegs: roadSegs, h01: h01g, trees: flammable, rocks: rockSites, cars: cars, makeCar: makeCar, showroom: dl1 ? { x: dl1.x, z: dl1.z, w: 18, d: 13 } : null, stations: stationSites, oceanY: OCEAN_Y };
    const islandDress = CBZ.islandDressing
      ? (CBZ.islandDressing.steps ? yield* CBZ.islandDressing.steps(dressCtx) : CBZ.islandDressing.build(dressCtx)) : null;
    yield 0;

    arena = {
      root, center: { x: cx, z: cz }, radius: R,
      ocean, oceanY: OCEAN_Y, landmarks: landmarks,
      // THE PACKAGE'S OWN NUMBERS (world/archipelago.js): its name, the sea it
      // shares (null: its own), its dry disc, the runway, its live rigs (what
      // CBZ.islandActivate publishes), and a shore field baker for a shared sea
      id: ISL.id || null, sharedSea: SHARED, dryR: dryR, airstrip: PLAN ? PLAN.airstrip : null,
      _rigs: { shore: shoreRig, facts: shoreFacts, kelp: kelpRig, meanY: arena_meanY },
      bakeShoreField: function () {
        const fSize = CBZ.deviceClass === "phone" ? 256 : 512;
        return CBZ.waterBakeField ? CBZ.waterBakeField({ cx: cx, cz: cz, half: R + 700, size: fSize, seaY: OCEAN_Y,
          groundAt: function (x, z) { return groundHeightAt(x, z); } }) : null;
      },
      // the far coast's WATERLINE radius — where the sea visibly ends in
      // sand. water_survival.js reads it for its flood backstop (seaR + 150,
      // buried under the far dunes); the actual wall is the beach itself,
      // via the depth field.
      seaR: FAR_WL,
      // the archipelago: {x, z, rw (waterline radius), peak, big} per islet —
      // published for tools and spawners; physics reads them via the height
      // field, never this list
      islets,
      hills, fragile, flammable, elevators, glass: allGlass, groundHeightAt: surfaceHeightAt,
      // THE CARS ARE REAL VEHICLES: `cars` is filled by world/island_vehicles.js
      // with the city/vehicles.js records it stands on `carSpots` (see makeCar)
      cars, carSpots,
      // the street grid's own test and the town between the buildings
      // (world/island_dressing.js: fences, benches, bales, the pier...), so a
      // later dresser (quake.js's utility poles) never stands in a road or a fence
      onRoad: onRoad, dressing: islandDress,
      // the town's plan (world/island_plan.js) and what was built off it:
      // the harbour's boats, its seawall points, the bridges
      plan: PLAN, boats: harbourOut.boats, harbour: harbourOut,
      /* A point to stand on: dry, open ground of the town or the plain,
         `minD`..`maxD` m from the centre — never inside a building, on the
         volcano's cone or a hill, in the ghaut or in the water. (The old
         island had its volcano at the centre, so callers pass the cone's
         radius as minD to mean "not on the mountain"; with the volcano off
         to the side that is asked of the ground directly.) */
      randomPoint(minD, maxD) {
        const lo = minD || 0, hi = Math.min(maxD || R * 0.82, R - 8);
        let a = 0, d = 0, x = cx, z = cz;
        for (let k = 0; k < 40; k++) {
          a = rng() * Math.PI * 2;
          d = lo + rng() * Math.max(0, hi - lo);
          x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d;
          if (!PLAN) break;
          if (PLAN.hillAt(x, z) > 0.2 || PLAN.ghautDist(x, z) < PLAN.ghaut.bank) continue;
          let inB = false;
          for (const b of fragile) { if (Math.abs(b.x - x) < b.w / 2 + 1 && Math.abs(b.z - z) < b.d / 2 + 1) { inB = true; break; } }
          if (inB) continue;
          if (CBZ.survWaterAt && CBZ.survWaterAt(x, z)) continue;
          break;
        }
        return { x: x, z: z };
      },
      // nearest high ground above height `above` (for tsunami fleeing)
      highGround(above) {
        let best = hills[0], bd = -1;
        for (const h of hills) if (h.peak > bd) { bd = h.peak; best = h; }
        return best;
      },
      // restore the island between matches: un-collapse buildings (re-show the
      // group, re-register its walls/floors/roof), regrow trees, clear craters.
      reset() {
        // a match can end mid-tsunami — the sea is ONE number, so putting it
        // back is one call, not a mesh to reposition and a sheet to delete
        if (CBZ.waterSurgeSet) CBZ.waterSurgeSet(0);
        arenaWave.amp = 0.86; arenaWave.chop = 0.72; arenaWave.foam = 0.34; arenaWave.opacity = 1;
        arenaWave.sediment = 0;   // a match abandoned mid-sweep must not stay muddy
        ocean.position.y = OCEAN_Y;
        if (CBZ.waterDriveDisasterSurface) CBZ.waterDriveDisasterSurface(ocean, arenaWave);
        if (CBZ.waterEventClear) CBZ.waterEventClear("survival-tsunami");
        /* A MATCH CAN END MID-COLLAPSE. city/collapse.js holds the proxy
           shells, the debris in flight and the wound dressing on every
           damaged building; dropping its jobs here (rather than letting them
           land on an island that is being rebuilt underneath them) is what
           stops the next match starting with a grey slab falling through a
           restored tower. Jobs that had not yet reached their swap never fire
           it, so their building is left standing and solid — which is exactly
           what the loop below is about to guarantee anyway. */
        /* A SINKHOLE STILL OPENING is stopped first: its running sequence
           used to be torn down only on the frame AFTER the reset (when
           groundshaft.js noticed the emptied hole list), and in between it
           undermined a building of the fresh island into pieces. */
        {
          const GK = CBZ.groundShaftKit;
          if (GK) {
            for (let i = GK.seqs.length - 1; i >= 0; i--) { try { GK.seqs[i].dispose(); } catch (e) {} }
            for (let i = GK.live.length - 1; i >= 0; i--) if (GK.live[i].mode === "survival") { try { GK.disposeShaft(GK.live[i]); } catch (e) {} }
          }
        }
        if (CBZ.collapse && CBZ.collapse.reset) CBZ.collapse.reset();
        // a meteor's bowl (systems/craters.js) is permanent WITHIN a match;
        // the next match starts on the island's own ground, not last round's holes
        if (CBZ.craterClear) CBZ.craterClear();
        for (const b of fragile) {
          // clear the shared structural ledger (systems/disasters.js) so a new
          // match starts on undamaged towers, not on last match's spalling
          b._dmg = 0; b._lean = 0; b._tsuHit = null;
          if (b.fallen) {
            b.group.visible = true;
            b.group.position.set(b.ox, b.gy, b.oz);
            b.group.rotation.set(0, b.rotY || 0, 0);     // a house faces its street
            for (const c of b.colliders) if (CBZ.colliders.indexOf(c) === -1) CBZ.colliders.push(c);
            for (const p of b.platforms) if (CBZ.platforms.indexOf(p) === -1) CBZ.platforms.push(p);
            b.fallen = false;
            if (CBZ.clearBuildingDown) CBZ.clearBuildingDown(null, b);
          }
        }
        for (const t of flammable) {
          if (t._tsuUproot) treeHome(t);
          t.burning = 0; t.burnt = false;
          if (t.foliage && t.foliage.material) t.foliage.material.color.setHex(t.leafHex != null ? t.leafHex : 0x3f9a4f);
          if (t.trunk && t.trunk.material) t.trunk.material.color.setHex(t.barkHex != null ? t.barkHex : 0x6b4a2a);
        }
        // (the cars are real vehicles: world/island_vehicles.js puts every one
        // back on its spot for the new match, rebuilding the ones a disaster
        // or a driver left wrecked)
        // re-glaze every shattered window for the new match
        for (const gp of allGlass) { if (gp.shattered) { gp.shattered = false; if (gp.show) gp.show(); else gp.mesh.visible = true; } }
        // a bridge the flood took stands again; then whatever a disaster
        // registered to put back (CBZ.island.onReset)
        resetBridges();
        for (const fn of resetHooks) { try { fn(arena); } catch (e) {} }
        /* NOTHING OF THE LAST MATCH IS LEFT LYING (OR HANGING) IN THIS ONE.
           Every loose piece of every disaster is a body, a frozen piece or a
           bit in systems/debris.js, so one clear takes all of it (collapse.js
           cleared its own owners above). The tsunami's field lets go of the
           objects it took, every original a disaster pulled out of a merged
           building goes home hidden, and every merged shell it was cut out of
           is whole again. */
        if (CBZ.tsuDebrisReset) { try { CBZ.tsuDebrisReset(); } catch (e) {} }
        if (CBZ.debris && CBZ.debris.clear) { try { CBZ.debris.clear(); } catch (e) {} }
        for (const b of fragile) {
          b._tsuTorn = 0;
          const hid = b.group && b.group.userData.bakedHidden;
          if (hid) for (const o of hid) {
            const home = o.userData.bakedHome;
            if (home && o.parent !== home.parent) { home.parent.add(o); o.position.copy(home.p); o.quaternion.copy(home.q); o.scale.copy(home.s); }
            if (o.userData.bakedBox && home) {
              if (o.geometry && o.geometry !== _bakedProxyBox && !o.geometry._shared) { try { o.geometry.dispose(); } catch (e) {} }
              o.geometry = bakedProxyBox();
              o.scale.copy(home.s);
              o.updateMatrix();
            }
            o.visible = false; o.userData.debrisTaken = false;
          }
        }
        shellRestore();
        for (let i = root.children.length - 1; i >= 0; i--) {
          const c = root.children[i];
          if (c.userData && c.userData.transient) {
            root.remove(c);
            if (c.geometry) c.geometry.dispose();
            if (c.material && c.material.dispose) c.material.dispose();
          }
        }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      },
    };

    /* A WALL TORN OFF A BAKED BUILDING is drawn again. The originals a bake
       hid stay in their building's group as collider / sight records; a
       disaster that takes one (the tsunami tears walls off into the flow:
       Object3D re-parent, world pose kept) takes a mesh nobody can see. Four
       times a second, any hidden original that has left its group shows
       itself. A static island costs one flag check per building. */
    /* THE ROOMS SLEEP FAR AWAY. A building's interior (floors, plaster,
       furniture, fixtures: ~6 draws) is only ever seen through its own
       windows from close by; past 60 m it stops drawing, and it is back the
       moment the camera comes within 50 (the gap stops it flickering at the
       line). Same 4 Hz pass. */
    /* THE ROOF AUDIT (CBZ.debrisAudit's `island` source). A building's
       current roof is where its top is NOW: its roof line moved with its
       group (a quake's settlement), or the top of what still stands of it
       once city/collapse.js has cut it, or its ground once it is down. A
       roof piece is anything loose drawn inside its footprint more than a
       metre over that line with nothing under it: an original a disaster
       took out of the merged shell, or an instance of any instanced pool of
       loose pieces under the island (the old hurricane decking strips and
       flaps were exactly this). Rigid bodies and frozen rubble are counted
       by systems/debris.js itself. */
    const _ra = new THREE.Matrix4(), _rv = new THREE.Vector3();
    function roofNow(b) {
      const C = CBZ.collapse;
      if (C && C.isFractured && C.isFractured(b)) {
        let st = null;
        try { st = C.stats(b); } catch (e) { st = null; }
        const FH = b.h / Math.max(1, b.storeys || 1);
        if (st && st.standingLevels != null) return b.gy + Math.max(0, st.standingLevels - 1) * FH + FH;
      }
      if (b.fallen) return b.gy;
      return (b.roofY != null ? b.roofY : b.gy + b.h) + (b.group ? b.group.position.y - b.gy : 0);
    }
    /* WHAT HOLDS A LOOSE PIECE UP over a roof line (2026-12-06): the floor
       (a platform, a stair), the top of a solid under it (kept rubble's
       fitted colliders, a wall top: what systems/debris.js's own audit
       counts), or water standing up to it (the tree audit's WATER HOLDS UP
       WHAT FLOATS IN IT). This read the floor alone, so whatever lay on the
       rubble pile of the house it came out of "hung over nothing". */
    const _hc = [];
    function heldAt(x, y, z) {
      let fl = -Infinity;
      try { fl = CBZ.floorAt ? CBZ.floorAt(x, z, y + 0.1) : surfaceHeightAt(x, z); } catch (e) {}
      if (fl >= y - 1.0) return true;
      if (CBZ.queryCollidersNear) {
        try {
          const L = CBZ.queryCollidersNear(x, z, 0.5, _hc);
          for (let k = 0; k < L.length; k++) {
            const c = L[k];
            if (c.y1 == null || !isFinite(c.y1) || c.y1 > y + 0.3 || c.y1 < y - 1.0) continue;
            if (x < c.minX - 0.3 || x > c.maxX + 0.3 || z < c.minZ - 0.3 || z > c.maxZ + 0.3) continue;
            return true;
          }
        } catch (e) {}
      }
      let s = -Infinity;
      try { s = CBZ.debris && CBZ.debris.waterTop ? CBZ.debris.waterTop(x, y, z) : -Infinity; } catch (e) {}
      return s >= y - 1.0;
    }
    function roofHoverAt(x, y, z, list, why) {
      for (let i = 0; i < fragile.length; i++) {
        const b = fragile[i];
        if (Math.abs(x - b.x) > b.w / 2 + 1.5 || Math.abs(z - b.z) > b.d / 2 + 1.5) continue;
        const top = roofNow(b);
        if (y < top + 1.0) return 0;
        if (heldAt(x, y, z)) return 0;
        if (list.length < 8) list.push({ x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), roof: +top.toFixed(1), what: why });
        return 1;
      }
      return 0;
    }
    (CBZ.debrisAuditSources || (CBZ.debrisAuditSources = {})).island = function () {
      if (!arena || !CBZ.game || !CBZ.islandModeOn || !CBZ.islandModeOn(CBZ.game.mode)) return null;
      const list = [];
      let hover = 0, scanned = 0;
      const nanAt = function (x, y, z, why) {
        if (isFinite(x) && isFinite(y) && isFinite(z)) return false;
        // a piece with no position is nowhere, which is not resting on
        // anything: counted, by name (it used to land on the first building
        // in the list, every NaN comparison being false)
        hover++;
        if (list.length < 8) list.push({ what: why, nan: true });
        return true;
      };
      for (const b of fragile) {
        const hid = b.group && b.group.userData.bakedHidden;
        if (!hid) continue;
        for (const o of hid) {
          const home = o.userData.bakedHome;
          if (!o.visible || !home || o.parent === home.parent) continue;
          o.getWorldPosition(_rv); scanned++;
          if (nanAt(_rv.x, _rv.y, _rv.z, "torn original")) continue;
          hover += roofHoverAt(_rv.x, _rv.y, _rv.z, list, "torn original");
        }
      }
      root.updateMatrixWorld(true);
      root.traverse(function (m) {
        if (!m.isInstancedMesh || !m.visible || !(m.count > 0)) return;
        /* POOLS OF LOOSE PIECES, and only those: named so (the old hurricane
           decking, sheets and flaps) or tagged so (systems/pushables.js's
           loose furniture). It took every `dynamic` pool, and the crowd is
           one: the survivor bots' stand-in bodies and heads (a man standing
           on the rubble of a fallen house) were roof pieces over nothing. A
           pool a live owner audits itself is that owner's (the tsunami's
           churn: world/tsunami_debris.js, where its water is known). */
        if (!(m.userData.loosePool || /debris|deck|churn|flap|sheet/i.test(m.name || ""))) return;
        if (m.userData.auditedBy && CBZ.debrisAuditSources && CBZ.debrisAuditSources[m.userData.auditedBy]) return;
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, _ra);
          const e = _ra.elements;
          if (e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < 1e-8) continue;    // a parked (zero-scale) slot
          _rv.set(e[12], e[13], e[14]).applyMatrix4(m.matrixWorld);
          if (_rv.y < -1000) continue;
          scanned++;
          if (nanAt(_rv.x, _rv.y, _rv.z, m.name || "instance")) continue;
          hover += roofHoverAt(_rv.x, _rv.y, _rv.z, list, m.name || "instance");
        }
      });
      return { roofHover: hover, scanned: scanned, list: list };
    };

    function isArenaBldDown(b) {
      if (!b) return false;
      if (b.fallen || b._tornDown) return true;
      if (CBZ.isBuildingDown && CBZ.isBuildingDown(null, b)) return true;
      const ud = b.group && b.group.userData;
      if (ud && ud._cbzDown) return true;
      return false;
    }
    function hideBuildingRooms(b) {
      const ud = b && b.group && b.group.userData;
      if (!ud) return;
      ud.roomsOn = false;
      if (ud.rooms && ud.rooms.length) {
        for (let j = 0; j < ud.rooms.length; j++) ud.rooms[j].visible = false;
      }
    }
    if (CBZ.onBuildingDown) {
      CBZ.onBuildingDown(function (_lot, b, realB) {
        if (b) hideBuildingRooms(b);
        if (realB && realB !== b) hideBuildingRooms(realB);
      });
    }
    /* THE INSIDE OF A HOUSE COMES WHILE YOU WALK UP TO IT. A phone furnishes a house when
       you are 26 m off, and it did all of it in that one step, two houses if two were
       near. The makers pause anyway (islandSteps); so one house at a time, three
       milliseconds a step, and he who stands at the door before it is done has the rest
       at once. What was there stays filed until all of the new stands. */
    let lazyNow = null;                       // { b, it, made: [meshes] }
    function lazyBegin(b) {
      if (!b || b._houseIntBuilt || isArenaBldDown(b) || !b.group || (!b._lazyHouseInt && !b._lazyTowerInt)) return false;
      const made = []; lazyNow = { b: b, it: lazySteps(b, made), made: made };
      return true;
    }
    // ms: so long at most; none: to the end. true: nothing is under way any more
    function lazyPump(ms) {
      const t0 = ms == null ? 0 : performance.now();
      while (lazyNow) {
        const L = lazyNow;
        if (isArenaBldDown(L.b) || !L.b.group || !L.b.group.parent) {              // (it came down meanwhile, or the island went)
          for (const m of L.made) { if (m.parent) m.parent.remove(m); if (m.geometry && !m.geometry._shared) m.geometry.dispose(); }
          lazyNow = null; break;
        }
        let done = true; try { done = L.it.next().done; } catch (e) { console.error("[island interior]", e); L.b._houseIntBuilt = true; }
        if (done) { lazyNow = null; break; }
        if (ms != null && performance.now() - t0 >= ms) return false;
      }
      return true;
    }
    function* lazySteps(b, outMeshes) {
      const ud = b.group.userData;
      const skip = b._clearedFloors || (b._clearedFloors = new Set());
      const filed = b.interior && b.interior.furn ? b.interior.furn : [], furnArr = [];
      for (let i = 0; i < filed.length; i++) if (filed[i] && filed[i].cleared) skip.add(filed[i].L);
      const lazyCols = [];
      const bed0 = islandBeds.length;
      let gen = null;
      {
        if (b._lazyHouseInt) {
          const H = Object.assign({
            group: b.group, cols: b.colliders, lazyCols: lazyCols,
            furn: furnArr, skipFloors: skip, outMeshes: outMeshes,
          }, b._lazyHouseInt);
          gen = houseInterior(H);
        } else if (b._lazyTowerInt) {
          const T = Object.assign({
            group: b.group, cols: b.colliders, lazyCols: lazyCols,
            furn: furnArr, skipFloors: skip, outMeshes: outMeshes,
          }, b._lazyTowerInt);
          gen = towerInterior(T);
        }
      }
      for (let over = !gen; !over;) {
        const step = function () { over = gen.next().done; };
        if (CBZ.sliceSync) CBZ.sliceSync(step); else step();
        if (!over) yield;
      }
      // Preserve cleared-floor placeholders so any subsequent IV.clear() stays idempotent
      skip.forEach(function (L) { furnArr.push({ L: L, runs: {}, cols: [], covers: [], cleared: true }); });
      let again = false;                      // (a floor cleared while this was made: made once more without it)
      for (let i = 0; i < filed.length; i++) if (filed[i] && filed[i].cleared && !skip.has(filed[i].L)) { again = true; for (const f of furnArr) if (f.L === filed[i].L) f.cleared = true; }
      filed.length = 0; for (const f of furnArr) filed.push(f);
      // Rotate furniture/HVAC colliders from building-local world axes by b.rotY
      const yaw = b.rotY || 0;
      const co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
      if (lazyCols.length) {
        if (co !== 1 || si !== 0) {
          for (let i = 0; i < lazyCols.length; i++) {
            const c = lazyCols[i];
            const ax = b.ox + (c.minX - b.ox) * co + (c.minZ - b.oz) * si;
            const az = b.oz - (c.minX - b.ox) * si + (c.minZ - b.oz) * co;
            const bx = b.ox + (c.maxX - b.ox) * co + (c.maxZ - b.oz) * si;
            const bz = b.oz - (c.maxX - b.ox) * si + (c.maxZ - b.oz) * co;
            c.minX = Math.min(ax, bx); c.maxX = Math.max(ax, bx);
            c.minZ = Math.min(az, bz); c.maxZ = Math.max(az, bz);
          }
        }
        for (let i = 0; i < lazyCols.length; i++) b.colliders.push(lazyCols[i]);
        if (CBZ.colliderAddMany) CBZ.colliderAddMany(lazyCols);
        else {
          for (let i = 0; i < lazyCols.length; i++) CBZ.colliders.push(lazyCols[i]);
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
      }
      // Register beds created inside lazy house interiors in Archipelago mode
      let regBeds = null;
      if (islandBeds.length > bed0) {
        const added = islandBeds.splice(bed0);
        if (WORLD === "archipelago" && CBZ.propRegisterBed) {
          regBeds = [];
          for (let i = 0; i < added.length; i++) {
            const r = added[i];
            const wx = b.ox + r.lx * co + r.lz * si, wz = b.oz - r.lx * si + r.lz * co;
            const hx = r.hx * co + r.hz * si, hz = -r.hx * si + r.hz * co;
            const rec = CBZ.propRegisterBed(wx, b.gy + r.ly, wz, hx, hz, r.len, b.gy + r.ltop, r.kind, null);
            if (rec) { rec._lotR = true; rec.home = b; regBeds.push(rec); }
          }
        }
      }
      const rooms = ud.rooms || (ud.rooms = []);
      for (let i = 0; i < outMeshes.length; i++) {
        const m = outMeshes[i];
        m.visible = ud.roomsOn !== false;
        rooms.push(m);
        if (CBZ.gpuOnlyAttrs && m.geometry && !m.geometry._shared) {
          CBZ.gpuOnlyAttrs(m.geometry, m.name === "island-interior-glow" ? ["color"] : ["normal", "color"]);
        }
      }
      b._lazyIntMeshes = outMeshes;
      b._lazyIntCols = lazyCols;
      b._lazyIntBeds = regBeds;
      b._houseIntBuilt = true;
      ud.roomsOn = true;
      for (let j = 0; j < rooms.length; j++) rooms[j].visible = true;
      if (again) evictLazyInterior(b);
    }
    function evictLazyInterior(b) {
      if (!b || !b._houseIntBuilt || b.fallen || b._dmg > 0 || (!b._lazyHouseInt && !b._lazyTowerInt)) return false;
      const pl = CBZ.player;
      // Never evict while player is inside or sheltering in/next to this building or lying in a bed in it
      if (pl && pl.pos && Math.abs(pl.pos.x - b.x) < b.w / 2 + 4 && Math.abs(pl.pos.z - b.z) < b.d / 2 + 4) return false;
      if (b._lazyIntBeds && b._lazyIntBeds.length && pl && (pl.inBed || pl.bed)) {
        for (let i = 0; i < b._lazyIntBeds.length; i++) {
          if (pl.bed === b._lazyIntBeds[i] || (b._lazyIntBeds[i] && b._lazyIntBeds[i].occ)) return false;
        }
      }
      const ud = b.group && b.group.userData;
      const skip = b._clearedFloors || (b._clearedFloors = new Set());
      if (b.interior && b.interior.furn) {
        const furnArr = b.interior.furn;
        for (let i = 0; i < furnArr.length; i++) if (furnArr[i] && furnArr[i].cleared) skip.add(furnArr[i].L);
        furnArr.length = 0;
        const maxL = b._lazyTowerInt ? Math.min(3, b.storeys || 1) : (b.storeys || 1);
        for (let L = 0; L < maxL; L++) furnArr.push({ L: L, runs: {}, cols: [], covers: [], cleared: skip.has(L) });
      }
      const meshes = b._lazyIntMeshes;
      if (meshes && meshes.length) {
        const mset = new Set(meshes);
        for (let i = 0; i < meshes.length; i++) {
          const m = meshes[i];
          if (m.parent) m.parent.remove(m);
          if (m.geometry && !m.geometry._shared) { try { m.geometry.dispose(); } catch (e) {} }
        }
        if (ud && ud.rooms && ud.rooms.length) {
          let w = 0;
          for (let i = 0; i < ud.rooms.length; i++) if (!mset.has(ud.rooms[i])) ud.rooms[w++] = ud.rooms[i];
          ud.rooms.length = w;
        }
      }
      const lcols = b._lazyIntCols;
      if (lcols && lcols.length) {
        if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(lcols);
        else if (CBZ.colliders) {
          const cset = new Set(lcols), C = CBZ.colliders;
          let w = 0; for (let i = 0; i < C.length; i++) if (!cset.has(C[i])) C[w++] = C[i]; C.length = w;
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
        if (b.colliders && b.colliders.length) {
          const cset = new Set(lcols), BC = b.colliders;
          let w = 0; for (let i = 0; i < BC.length; i++) if (!cset.has(BC[i])) BC[w++] = BC[i]; BC.length = w;
        }
      }
      if (b._lazyIntBeds && b._lazyIntBeds.length && CBZ.propUnregister) {
        try { CBZ.propUnregister(b._lazyIntBeds); } catch (e) {}
      }
      b._lazyIntMeshes = null;
      b._lazyIntCols = null;
      b._lazyIntBeds = null;
      b._houseIntBuilt = false;
      return true;
    }

    const MOBILE_LOD = !!CBZ.isMobileDevice;
    const ROOM_FAR = MOBILE_LOD ? 38 : 60, ROOM_NEAR = MOBILE_LOD ? 26 : 50;
    const LAZY_BUILD_D = 26, LAZY_EVICT_D = 58;
    let _tornT = 0.25;
    if (CBZ.onUpdate) CBZ.onUpdate(47.97, function (dt) {
      if (!arena || !CBZ.game || !CBZ.islandModeOn(CBZ.game.mode)) return;
      if (lazyNow) lazyPump(3);
      _tornT += dt || 0;
      if (_tornT < 0.25) return;
      _tornT = 0;
      const cam = CBZ.camera;
      const pl = CBZ.player && CBZ.player.pos ? CBZ.player.pos : null;
      const toBuild = MOBILE_LOD ? [] : null;
      for (let i = 0; i < fragile.length; i++) {
        const b = fragile[i];
        const ud = b.group && b.group.userData;
        if (!ud) continue;
        if (b._tsuTorn || b.fallen || b._dmg > 0) {
          const hid = ud.bakedHidden;
          // (and its merged copy is cut: it is drawn where it went, never twice)
          if (hid) for (const o of hid) {
            const home = o.userData.bakedHome;
            if (o.parent !== (home ? home.parent : b.group) && o.visible === false && !o.userData.debrisTaken) {
              if (o.userData.restoreBakedBox) { try { o.userData.restoreBakedBox(); } catch (e) {} }
              o.visible = true;
              if (o.userData.shellCut) { try { o.userData.shellCut(); } catch (e) {} }
            }
          }
        }
        const hasLazy = !!(b._lazyHouseInt || b._lazyTowerInt);
        const rooms = ud.rooms;
        if ((!rooms || !rooms.length) && !hasLazy) continue;
        if (!cam && !pl) continue;
        const rad = Math.max(b.w, b.d) / 2;
        let d = Infinity;
        if (cam) {
          const dx = cam.position.x - b.x, dz = cam.position.z - b.z, dy = cam.position.y - b.gy;
          d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.25) - rad;
        }
        if (pl) {
          const px = pl.x - b.x, pz = pl.z - b.z, py = pl.y - b.gy;
          const dp = Math.sqrt(px * px + pz * pz + py * py * 0.25) - rad;
          if (dp < d) d = dp;
        }
        const bDown = isArenaBldDown(b);
        if (bDown) {
          if (b.fallen && CBZ.markBuildingDown && !(ud && ud._cbzDown)) CBZ.markBuildingDown(null, b);
          hideBuildingRooms(b);
        }
        if (hasLazy) {
          if (!b._houseIntBuilt && !bDown && d < LAZY_BUILD_D) {
            toBuild.push({ b: b, d: d });
          } else if (b._houseIntBuilt && !bDown && d > LAZY_EVICT_D) {
            evictLazyInterior(b);
          }
        }
        if (!bDown && rooms && rooms.length) {
          const want = ud.roomsOn === false ? d < ROOM_NEAR : d < ROOM_FAR;
          if (want !== (ud.roomsOn !== false)) {
            ud.roomsOn = want;
            for (const o of rooms) o.visible = want;
          }
        }
      }
      if (toBuild && toBuild.length) {
        if (toBuild.length > 1) toBuild.sort(function (a, b2) { return a.d - b2.d; });
        for (let i = 0; i < toBuild.length; i++) {
          const it = toBuild[i];
          if (it.d < 6) {                     // (at the door: whole, now; what was under way before it)
            if (lazyNow && lazyNow.b !== it.b) lazyPump();
            if (!lazyNow) lazyBegin(it.b);
            lazyPump();
          } else { if (!lazyNow) lazyBegin(it.b); break; }
        }
      }
    });

    /* ---- ELEVATOR DRIVE -------------------------------------------------
       A lift that serves EVERY floor, and the top of the crown, driven by the
       one lift machine (systems/liftcore.js, shared with the city's walk-in
       cabs). It used to have no button and no doors: standing near the shaft
       summoned it, standing on the car sent it express, and walking on the
       car stopped it at the next floor, which read as a lift that ignored
       you and then did things on its own (owner: "fix the elevator button
       opening the elevator"). Now it is a lift:

         * "Call" pinned over the landing's call button ([E], or tap it): the
           button lights, the car comes to your floor and its doors OPEN.
         * in the car, the lift panel (systems/liftpanel.js, the same one the
           city's cabs use): every floor, the roof and the crown as buttons;
           tap one, type its number, or move the highlight and press it. The
           doors close, the car climbs the shaft to that floor and opens.
           Pressed while it runs, a floor it can still brake for re-targets it.
         * the doors hold while you stand in the doorway or in the car; an
           empty car shuts its doors, and after a while goes home to the lobby.

       Collapsed towers park their lift. PRIORITY 9.4: a platform must move
       BEFORE the character resolves against it (platforms_moving.js ticks at
       9.5, updatePlayer at 10). */
    const LIFT_V = 5.5, LIFT_A = 3.2, LEAF_V = 2.4;
    const LiftCore = CBZ.liftCore;
    function deckY(e, i) { return e.gy + e.stops[i] + e.slabTop; }
    // the leaf pair at landing k, posed from its open amount (0 shut .. 1 open)
    function poseLandingDoors(e, k) {
      const D = e.doors;
      if (!D || k >= D.n) return;
      // (a property, not a const: makeTower poses every landing at build
      // time, before this part of the builder has run)
      const M4 = poseLandingDoors.m || (poseLandingDoors.m = new THREE.Matrix4());
      const o = D.open[k], x0 = D.dw / 4, cx = D.cx || 0;
      for (let sd = 0; sd < 2; sd++) {
        const sg = sd ? 1 : -1;
        M4.makeTranslation(cx + sg * (x0 + D.trav * o), D.fy[k] + D.h / 2, D.z);
        D.mesh.setMatrixAt(2 * k + sd, M4);
      }
      D.mesh.instanceMatrix.needsUpdate = true;
    }
    function inCar(e, P) {
      if (!P || !P.pos) return false;
      const top = e.gy + e.y + e.slabTop;
      const cx = e.ox + (e.scx || 0), cz = e.oz + (e.scz || 0);
      return Math.abs(P.pos.x - cx) < e.s - 0.05 && Math.abs(P.pos.z - cz) < e.s - 0.05 &&
        P.pos.y > top - 0.5 && P.pos.y < top + 1.2;
    }
    function onStop(e, i, P) { const dy = P.pos.y - deckY(e, i); return dy > -0.6 && dy < 1.2; }
    // in the landing's opening, between the car and the landing floor
    function inDoorway(e, i, P) {
      if (!P || !P.pos || !onStop(e, i, P)) return false;
      const dx = P.pos.x - (e.ox + (e.scx || 0)), dz = P.pos.z - (e.oz + (e.scz || 0));
      return Math.abs(dx) < e.dw / 2 + 0.1 && dz > -e.so - 0.5 && dz < -e.s + 0.05;
    }
    // standing at the landing's call panel (in front of the opening), or at a
    // doorless top stop, beside the shaft
    function atLanding(e, i, P) {
      if (!P || !P.pos || !onStop(e, i, P) || inCar(e, P)) return false;
      const dx = P.pos.x - (e.ox + (e.scx || 0)), dz = P.pos.z - (e.oz + (e.scz || 0));
      if (i < e.doors.n) return Math.abs(dx) < e.dw / 2 + 1.4 && dz > -e.so - 2.4 && dz < -e.s + 0.05;
      return Math.abs(dx) < e.so + 2.2 && Math.abs(dz) < e.so + 2.2;
    }
    function nearTower(e, P) { return !!(P && P.pos && Math.abs(P.pos.x - e.ox) < 16 && Math.abs(P.pos.z - e.oz) < 16); }
    function btnAt(e, i) {
      const D = e.doors;
      const cx = e.ox + (e.scx || 0), cz = e.oz + (e.scz || 0);
      if (i < D.n) return { x: cx - e.dw / 2 - 0.26, y: e.gy + D.fy[i] + 1.12, z: cz - e.so - 0.03 };
      return { x: cx, y: deckY(e, i) + 1.4, z: cz - e.so - 0.1 };
    }
    function setDoor(e, i, open, P) {
      const D = e.doors, t = open ? 1 : 0;
      if (D.target[i] === t) return;
      D.target[i] = t;
      if (i >= D.n) { D.open[i] = t; return; }        // a top stop has no doors
      if (CBZ.sfx && P && nearTower(e, P) && onStop(e, i, P)) CBZ.sfx(open ? "door_open" : "door_close");
    }
    function gate(e, i) {
      const D = e.doors, c = D.col[i];
      if (!c) return;
      const solid = D.open[i] < 0.25;
      if (solid === D.solid[i]) return;
      D.solid[i] = solid;
      if (solid) { c.y0 = c.cy0; c.y1 = c.cy1; } else { c.y0 = 1e9; c.y1 = 1e9 + 1; }
    }
    // riding: can the car still stop at stop k? Ahead of it in its
    // direction of travel and past its braking distance (a car at rest can
    // go either way).
    function canBrakeFor(e, k) {
      const S = e.stops, goal = S[e.m.dest];
      if (k < 0 || k >= S.length) return false;
      if (e.v < 0.05) return Math.abs(S[k] - e.y) > 0.01;
      const dir = goal > e.y ? 1 : -1;
      return (S[k] - e.y) * dir >= e.v * e.v / (2 * LIFT_A) + 0.05;
    }
    // trapezoid: accelerate, cruise, brake to land exactly on the stop
    function driveCar(e, dt) {
      const goal = e.stops[e.m.dest], dir = goal > e.y ? 1 : -1, rem = (goal - e.y) * dir;
      const vStop = Math.sqrt(Math.max(0, 2 * LIFT_A * rem));
      e.v = Math.min(LIFT_V, e.v + LIFT_A * dt, vStop);
      const step = e.v * dt;
      if (step >= rem || rem < 0.004) { e.y = goal; e.v = 0; return true; }
      e.y += dir * step;
      return false;
    }
    function ioFor(e, P) {
      return {
        inside: (i) => e.m.at === i && Math.abs(e.y - e.stops[i]) < 0.01 && inCar(e, P),
        doorway: (i) => inDoorway(e, i, P),
        doorOpen: (i) => e.doors.open[i],
        door: (i, open) => setDoor(e, i, open, P),
        seal: (i) => gate(e, i),
        travel: (m, dt) => driveCar(e, dt),
        reach: (m, j) => canBrakeFor(e, j),
        lit: (on) => { e.litOn = on; },
        sfx: (s) => { if (CBZ.sfx && nearTower(e, P)) CBZ.sfx(s); },
      };
    }

    // ---- the controls: "Call" pinned over the landing's button
    //      (systems/interactions.js prisonPrompt, bound to [E]; on touch the
    //      pill is the tap), and in the car the lift panel
    let callArm = null, carArm = null;
    CBZ.islandLiftCall = function () {
      const a = callArm, P = CBZ.player;
      if (!a || !P || P.dead) return false;
      a.e.litAt = a.i;
      return LiftCore.call(a.e.m, a.i, ioFor(a.e, P));
    };
    // the car's floor button j (the panel's pick; also a scripted ride)
    CBZ.islandLiftGoTo = function (j) {
      const e = carArm, P = CBZ.player;
      if (!e || !P || P.dead) return false;
      e.litAt = -1;
      return LiftCore.go(e.m, j, ioFor(e, P));
    };
    (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
      { id: "island-lift-call", act: "@islandLiftCall", was: "no button: standing near the shaft summoned the car", now: "Call, over the call button" }
    );
    // what the panel prints: G (the lobby), each floor's number, R, and the
    // crown above the roof
    function panelStops(e) {
      if (e.panelStops) return e.panelStops;
      const S = e.stops, out = [];
      for (let k = 0; k < S.length; k++) {
        if (k === 0) out.push({ label: "G", name: "Lobby", num: 0, roof: false });
        else if (k < e.storeys) out.push({ label: String(k), name: "", num: k, roof: false });
        else if (k === e.storeys) out.push({ label: "R", name: "", num: k, roof: true });
        else out.push({ label: "C", name: "Crown", num: k, roof: false });
      }
      return (e.panelStops = out);
    }
    // the floor the moving car is passing, for the panel's display
    function passing(e) {
      const S = e.stops;
      let best = 0;
      for (let k = 1; k < S.length; k++) if (Math.abs(S[k] - e.y) < Math.abs(S[best] - e.y)) best = k;
      return best;
    }
    const pickFloor = (j) => CBZ.islandLiftGoTo(j);
    function carPanel(e, q) {
      const m = e.m, riding = m.st === "ride", L = panelStops(e);
      const spec = e.panelSpec || (e.panelSpec = { stops: L, pick: pickFloor, reach: (j) => canBrakeFor(e, j) });
      spec.at = m.at;
      spec.dest = m.dest;
      spec.riding = riding;
      spec.up = riding && m.dest >= 0 && e.stops[m.dest] > e.y;
      spec.display = riding ? L[passing(e)].label : null;
      spec.at3 = { x: e.ox + (e.scx || 0) + e.s - 0.25, y: e.gy + e.y + e.slabTop + 1.3, z: e.oz + (e.scz || 0) - e.s + 0.35 };
      CBZ.liftPanel.show("isle:" + q, spec);
    }
    function armControls(P) {
      callArm = null; carArm = null;
      if (!P || !P.pos || P.dead || P._mountedAnimal || CBZ.game.mode !== WORLD) return;
      for (let q = 0; q < elevators.length; q++) {
        const e = elevators[q], m = e.m;
        if (!m || e.b.fallen || !inCar(e, P)) continue;
        const atStop = Math.abs(e.y - e.stops[m.at]) < 0.01;
        if (CBZ.liftPanel && (m.st === "ride" || ((m.st === "open" || m.st === "idle" || m.st === "close") && atStop))) {
          carArm = e;
          carPanel(e, q);
        }
        return;
      }
      if (!CBZ.prisonPrompt) return;
      let best = null;
      for (let q = 0; q < elevators.length; q++) {
        const e = elevators[q], m = e.m;
        if (!m || e.b.fallen) continue;
        for (let i = 0; i < e.stops.length; i++) {
          if (!atLanding(e, i, P)) continue;
          if (m.st === "ride" || (m.at === i && (m.st === "open" || (m.st === "close" && m.dest >= 0)))) continue;
          const b2 = btnAt(e, i), d2 = (b2.x - P.pos.x) * (b2.x - P.pos.x) + (b2.z - P.pos.z) * (b2.z - P.pos.z);
          if (!best || d2 < best.d2) best = { e: e, i: i, d2: d2, at: b2 };
        }
      }
      if (best) {
        callArm = best;
        CBZ.prisonPrompt("island-lift-call", "@islandLiftCall", "Call", { at: best.at, key: "e", bind: true, d2: Math.min(best.d2, 0.3) });
      }
    }

    CBZ.onUpdate(9.4, function (dt) {
      if (!CBZ.islandModeOn(CBZ.game.mode)) return;
      if (!(dt > 0)) return;
      dt = Math.min(dt, 0.1);
      const P = CBZ.player;
      if (!LiftCore) return;
      for (let q = 0; q < elevators.length; q++) {
        const e = elevators[q], m = e.m, D = e.doors;
        if (e.rig) e.rig.setActive(!e.b.fallen);
        if (e.b.fallen) { if (e.mesh.visible) e.mesh.visible = false; if (D.mesh.visible) D.mesh.visible = false; e.litBtn.visible = false; continue; }
        LiftCore.step(m, dt, ioFor(e, P));
        // an empty car with its doors shut goes home to the lobby after a while
        if (m.st === "idle" && m.at !== 0 && !inCar(e, P)) {
          e.idle += dt;
          if (e.idle > 9) { e.idle = 0; LiftCore.park(m, 0); }
        } else e.idle = 0;
        // the landing doors: only the ones not at rest move
        for (let k = 0; k < e.stops.length; k++) {
          if (D.open[k] === D.target[k]) continue;
          if (k >= D.n) { D.open[k] = D.target[k]; continue; }
          D.open[k] = D.open[k] < D.target[k] ? Math.min(D.target[k], D.open[k] + LEAF_V * dt) : Math.max(D.target[k], D.open[k] - LEAF_V * dt);
          poseLandingDoors(e, k);
          gate(e, k);
        }
        // the lit call button, on the landing that pressed it
        const showLit = !!e.litOn && e.litAt >= 0 && e.litAt < D.n;
        if (showLit) { const b2 = btnAt(e, e.litAt); e.litBtn.position.set(b2.x - e.ox, b2.y - e.gy, b2.z - 0.012 - e.oz); }
        if (e.litBtn.visible !== showLit) e.litBtn.visible = showLit;
        e.mesh.position.y = e.y;
        if (e.camLid) { e.camLid.y0 = e.gy + e.y + 2.3; e.camLid.y1 = e.gy + e.y + 2.38; }
        // the rig reads carMesh.position.y itself at 9.5; only the legacy
        // fallback record still needs poking
        if (e.plat) e.plat.top = e.gy + e.y + e.slabTop;
      }
      armControls(P);
    });

    root.visible = false; // hidden until survival mode activates
    /* ---- CBZ.island — THE ISLAND, AS DATA FOR THE DISASTERS ----------------
       Every disaster used to carry its own idea of where things were (the
       volcano at the centre, the town in a ring, a 120 m disc). This is the
       one answer, read off the plan and the build, so an effect adapts to
       the island instead of typing in coordinates. Everything is world
       metres; lists are the live records (the same objects arena.fragile,
       arena.cars and arena.flammable hold), never copies.

         bounds        {cx, cz, R, x0, x1, z0, z1, seaR}
         coast         [{x, z}] the grass edge (a circle, 128 points), and
                       coastAt(angle) -> radius; beachR / shelfR the bands
         buildings     [{x, z, w, d (world-axis footprint), h, gy, roofY,
                       roofHex, roofAccess, roof {x0..z1, y, access},
                       helipadCandidate, helipad {x,y,z,r}, storeys, kind,
                       district, name, street, style, rotY, lot, group,
                       fallen, colliders, platforms, glass, interior}]
         helipads      the buildings with a clear marked roof pad
         roads         {pieces:[{vertical, fixed, a, b, x0..z1}], junctions,
                       lanes(): [{x0,z0,x1,z1,dir}] traffic lanes (keep right),
                       bridges, inStreet(rect)}
         harbour       {quay, face, basin, breakwater, piers, jetties,
                       lighthouse, points:[{x,z}], berths}
         boats         [{group, x, z, yaw, len, beam, draft, key, moored}]
         volcano       {x, z, r, peak, rim, bowl, breach (angle), crater y}
         hills         arena.hills (volcano first)
         riverbeds     [{kind:"ghaut", pts, half, bank, depth}] the dry ravine
                       the floods and lahars run down
         lowGround     riverbeds + the quay + the beach band, and
                       lowAt(x, z) -> how far (m) the ground there stands
                       over mean sea (what floods first)
         districts     [{id, name, x0,x1,z0,z1, x, z, half}] (half: the
                       square the storm's power grid wants)
         trees / cars / signs / parking / plaza / fields / carSlots
         groundAt(x, z) the walkable surface; terrainAt(x, z) the land only
         randomPoint(minD, maxD) open dry ground
       Kept working: arena.hills[0] is the volcano, arena.radius, center,
       fragile, cars, flammable, randomPoint, onRoad, groundHeightAt. */
    (function publish() {
      const P = PLAN;
      const coast = [];
      for (let k = 0; k < 128; k++) { const a = k / 128 * Math.PI * 2, rc = CR(a); coast.push({ x: cx + Math.cos(a) * rc, z: cz + Math.sin(a) * rc }); }
      const WALK = CBZ.islandRoadKit && CBZ.islandRoadKit.C ? CBZ.islandRoadKit.C.WALK : 5.5;
      const pieces = roadPlan ? roadPlan.pieces.map(function (p) {
        return { vertical: p.vertical, fixed: p.fixed, a: p.a, b: p.b,
          x0: p.vertical ? p.fixed - WALK : p.a, x1: p.vertical ? p.fixed + WALK : p.b,
          z0: p.vertical ? p.a : p.fixed - WALK, z1: p.vertical ? p.b : p.fixed + WALK };
      }) : [];
      let lanesCache = null;
      function lanes() {
        if (lanesCache) return lanesCache;
        lanesCache = [];
        // keep right: on an avenue the +x lane runs toward -z; on a cross
        // street the -z lane runs toward -x (1.75 m off the centre line)
        for (const p of pieces) {
          if (p.vertical) {
            lanesCache.push({ x0: p.fixed + 1.75, z0: p.b, x1: p.fixed + 1.75, z1: p.a, dir: [0, -1] });
            lanesCache.push({ x0: p.fixed - 1.75, z0: p.a, x1: p.fixed - 1.75, z1: p.b, dir: [0, 1] });
          } else {
            lanesCache.push({ x0: p.b, z0: p.fixed - 1.75, x1: p.a, z1: p.fixed - 1.75, dir: [-1, 0] });
            lanesCache.push({ x0: p.a, z0: p.fixed + 1.75, x1: p.b, z1: p.fixed + 1.75, dir: [1, 0] });
          }
        }
        return lanesCache;
      }
      const ghaut = P ? { kind: "ghaut", name: "the Ghaut", pts: P.ghaut.pts.map(function (q) { return { x: q.x, z: q.z }; }),
        half: P.ghaut.half, bank: P.ghaut.bank, depth: P.ghaut.depth, width: P.ghaut.half * 2 + (P.ghaut.bank - P.ghaut.half) } : null;
      const districts = P ? P.districts.map(function (d) {
        return { id: d.id, name: d.name, x0: d.x0, x1: d.x1, z0: Math.max(d.z0, cz - R), z1: Math.min(d.z1, cz + R + 80),
          x: (Math.max(d.x0, cx - R) + Math.min(d.x1, cx + R)) / 2, z: (Math.max(d.z0, cz - R) + Math.min(d.z1, cz + R + 80)) / 2,
          half: Math.max(Math.min(d.x1, cx + R) - Math.max(d.x0, cx - R), Math.min(d.z1, cz + R + 80) - Math.max(d.z0, cz - R)) / 2 };
      }) : [];
      const bz1 = P ? Math.max(cz + R, P.harbour.basin.z1) : cz + R;
      const I = CBZ.island = {
        arena: arena, plan: P,
        cx: cx, cz: cz, center: { x: cx, z: cz }, R: R, radius: R, seaY: OCEAN_Y,
        bounds: { cx: cx, cz: cz, R: R, x0: cx - R, x1: cx + R, z0: cz - R, z1: bz1,
          minX: cx - R - 12, maxX: cx + R + 12, minZ: cz - R - 12, maxZ: bz1 + 12, seaR: FAR_WL },
        coast: coast, beachR: R + BEACH_W * 0.45, shelfR: SHORE_R,
        // the grass edge's radius toward (x, z) (no point: the nominal R)
        coastAt: function (x, z) { return x == null ? R : CR(Math.atan2(z - cz, x - cx)); },
        /* what the wind lifts at (x, z), as linear albedo (systems/tornado.js's
           debris cloud takes its colour from it): the sea gives spray, the
           beach sand, a street concrete and asphalt grit, the grass torn turf
           over soil (a field's debris cloud is brown with an olive cast, never
           green). Returns `out`. */
        dustColorAt: function (x, z, out) {
          out = out || [0, 0, 0];
          const set = function (r, g, b) { out[0] = r; out[1] = g; out[2] = b; return out; };
          if (groundHeightAt(x, z) < OCEAN_Y + 0.05) return set(0.30, 0.32, 0.34);
          if (CD(x, z) > R + 1) return set(0.25, 0.205, 0.125);
          if (onRoad(x, z, 1, 1)) return set(0.075, 0.073, 0.072);
          grassColorAt(x, z, out);
          return set(out[0] * 0.4 + 0.051, out[1] * 0.4 + 0.041, out[2] * 0.4 + 0.030);
        },
        buildings: fragile,
        // venue sites outside `buildings` (the car showroom): world/island_venue.js
        sites: sites,
        helipads: fragile.filter(function (b) { return b.helipadCandidate; }),
        roads: { pieces: pieces, junctions: roadPlan ? roadPlan.junctions.map(function (j) { return { x: j.x, z: j.z, n: j.n, N: j.N, S: j.S, E: j.E, W: j.W }; }) : [],
          lanes: lanes, bridges: harbourOut.bridges, segs: roadSegs,
          inStreet: function (r) { return P ? !!P.inStreet(r, 0) : false; }, onRoad: onRoad,
          /* what the street IS at a point, not just whether one is near:
             >= 0 the footway's height over the ground, -1 the carriageway,
             -2 no street (island_roads.js walkAt). onRoad answers for the
             whole corridor, verge and footways included, so a sinkhole rim
             could not tell asphalt from paving from it. */
          walkAt: function (x, z) { return roadNet && roadNet.walkAt ? roadNet.walkAt(x, z) : -2; },
          // asphalt over the plain (island_roads.js LIFT): the drawn road top
          lift: CBZ.islandRoadKit && CBZ.islandRoadKit.C ? CBZ.islandRoadKit.C.LIFT : 0.04 },
        // the turf's own linear albedo at a point (the same field the grass
        // vertex colours are painted from)
        grassColorAt: function (x, z, out) { return grassColorAt(x, z, out || [0, 0, 0]); },
        // the harbour is a LIST of seawall / pier points (what the storm's surf
        // hits hardest: systems/hurricane.js harbour()) carrying the rest of
        // the harbour as named fields
        harbour: P ? Object.assign(harbourOut.points.slice(), { quay: P.harbour.quay, face: P.harbour.face, basin: P.harbour.basin,
          breakwater: P.harbour.breakwater, piers: P.harbour.piers, jetties: harbourOut.jetties, lighthouse: P.harbour.light,
          berths: P.harbour.berths, points: harbourOut.points, lamp: harbourOut.lamp }) : [],
        boats: harbourOut.boats,
        volcano: { x: VOL.x, z: VOL.z, r: VOL.r, peak: VOL.peak, rim: VOL.rim, bowl: VOL.bowl, breach: VOL.breach,
          craterY: VOL.peak - VOL.bowl },
        hills: hills,
        riverbeds: ghaut ? [ghaut] : [],
        rivers: ghaut ? [ghaut] : [],
        bridges: harbourOut.bridges,
        manholes: roadNet && roadNet.manholes ? roadNet.manholes : [],
        streetLights: roadNet && roadNet.lights ? roadNet.lights.map(function (l) { return { x: l.x, z: l.z }; }) : [],
        // the kerb's sign posts and barricades (island_roads.js posts)
        streetPosts: roadNet && roadNet.posts ? roadNet.posts : [],
        // every bed in a building, in the world: { x, y, z, hx, hz (to the
        // pillow), len, top (mattress), kind, b (its building), rec (the
        // propuse record while the island is in the world, isles only) }
        beds: islandBeds.filter(function (r) { return !!r.b; }),
        // register a function to run when the island is reset between matches
        onReset: function (fn) { if (typeof fn === "function" && resetHooks.indexOf(fn) < 0) resetHooks.push(fn); return fn; },
        lowGround: P ? P.lowGround : [],
        lowAt: function (x, z) { return groundHeightAt(x, z) - OCEAN_Y; },
        districts: districts,
        trees: flammable, cars: cars,
        carSlots: P ? P.cars : [],
        parking: P ? P.parking.map(function (q) { return { rect: q.rect, name: q.name, bays: q.bays, gy: q.gy }; }) : [],
        plaza: P ? P.plaza : null, fields: P ? P.fields : [],
        signs: (islandDress && islandDress.signs) || [],
        // the lamp materials beyond the street kit's (the storm's power grid
        // darkens them by district): the lighthouse lens, the square's lanterns
        powerMaterials: function () {
          const out = [];
          if (harbourOut.lens) out.push(harbourOut.lens.material);
          if (islandDress && islandDress.lensMaterial) out.push(islandDress.lensMaterial);
          return out;
        },
        groundAt: surfaceHeightAt, groundHeightAt: surfaceHeightAt, terrainAt: groundHeightAt,
        glass: allGlass,
        randomPoint: function (a, b) { return arena.randomPoint(a, b); },
        stats: function () {
          // cars: the real vehicles standing (island_vehicles.js), of carSpots spots
          return { radius: R, buildings: fragile.length, cars: cars.length, carSpots: carSpots.length, propCars: 0, trees: flammable.length, boats: harbourOut.boats.length,
            bake: bakeStats, trees_draws: treeProxy ? treeProxy.stats() : null, cars_draws: CBZ.carInstanceAudit ? CBZ.carInstanceAudit() : null };
        },
      };
      arena.island = I;
    })();

    return arena;
  }

  /* ============================================================
     THE SEA SHEET — one law for an island's own ocean and a shared one
     ============================================================ */
  function makeSeaMaterial(sharedWater) {
    return sharedWater ? CBZ.makeDisasterWaterMaterial({
      // a deeper blue offshore (it was one flat pool cyan to the horizon); the
      // turquoise stays in the shallows where the bed shows through
      name: "Survival Ocean Water", color: 0x0f4669, shallowColor: 0x3195a7,
      amp: 0.86, chop: 0.72, foam: 0.34,
    }) : new THREE.MeshLambertMaterial({ color: 0x2f6f9e });
  }
  function dressSea(ocean, sharedWater, radial, cx, cz, y) {
    if (!sharedWater) ocean.rotation.x = -Math.PI / 2;
    // The shared sea is a camera-centred radial disc (world/water_spec.js
    // re-centres it in the vertex program), so the mesh sits at x = z = 0.
    if (radial) ocean.position.set(0, y, 0);
    else ocean.position.set(cx, y, cz);
    ocean.receiveShadow = false;
    ocean.name = "survival-ocean";
    // SEA_TRANSLUCENT: the sea blends now, so it joins the transparent list —
    // pinned first (city/world.js has the same line and the same reason) so it
    // can never be sorted on top of the spray and foam that ride on it.
    ocean.renderOrder = -1;
    ocean.frustumCulled = false;
    ocean.userData.waterSurface = true;
    ocean.userData.surfaceOwner = "survival-water";
    ocean.userData.waterMode = sharedWater ? "shared-disaster-fresnel" : "lambert-fallback";
  }
  /* A SEA FOR MANY ISLANDS (world/archipelago.js): the island's own sheet,
     sized to the haze it has to reach, owned by the caller (it adds it to
     its root and drives it with CBZ.islandDriveSea every frame). Islands
     built with { sea: thisMesh } read it and make none of their own. */
  CBZ.islandMakeSea = function (span) {
    const sharedWater = !!(CBZ.waterBuildDisasterGeometry && CBZ.makeDisasterWaterMaterial);
    const geo = sharedWater ? CBZ.waterBuildDisasterGeometry(span || 2048) : new THREE.PlaneGeometry(span || 2048, span || 2048);
    const sea = new THREE.Mesh(geo, makeSeaMaterial(sharedWater));
    const radial = !!(geo.userData && geo.userData.waterDisasterGrid && geo.userData.waterDisasterGrid.radial);
    dressSea(sea, sharedWater, radial, 0, 0, -0.8);
    sea.userData.sharedWater = sharedWater;
    sea.userData.radial = radial;
    const grid = geo.userData && geo.userData.waterDisasterGrid;
    sea.userData.pitch = grid ? grid.span / grid.segments : 16;
    return sea;
  };
  // one frame of a shared sea for the island in force (A; null between
  // islands): exactly what an island's own 47.9 tick does for its own sheet
  CBZ.islandDriveSea = function (sea, A) {
    if (!sea) return;
    sea.position.y = arena_meanY();
    const dryU = sea.material && sea.material.uniforms && sea.material.uniforms.uDwDryDisc;
    if (dryU) {
      if (A) {
        const sg = CBZ.waterSurge ? CBZ.waterSurge() : 0;
        dryU.value.set(A.center.x, A.center.z, A.dryR || A.radius, 3 * Math.max(0, Math.min(1, 1 - Math.max(0, sg) / 0.5)));
      } else dryU.value.set(0, 0, 0, 0);
    }
    const cam = CBZ.camera, pitch = sea.userData.pitch || 16;
    if (cam && !sea.userData.radial) {
      sea.position.x = Math.round(cam.position.x / pitch) * pitch;
      sea.position.z = Math.round(cam.position.z / pitch) * pitch;
    }
    if (sea.userData.sharedWater && CBZ.waterDriveDisasterSurface) CBZ.waterDriveDisasterSurface(sea, arenaWave);
  };

  /* ============================================================
     THE AIRSTRIP — the reclaimed runway island_plan.js lays (cfg.airstrip).
     Its deck is ground (the plan's madeAt), so this only DRAWS it: the
     rock armour down into the shelf, the concrete apron, the asphalt, the
     paint. One merged mesh, vertex-coloured (linear albedo).
     ============================================================ */
  function* buildAirstrip(A, root, seaY) {
    const parts = [];
    function piece(x0, x1, y0, y1, z0, z1, rgb) {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      g.deleteAttribute("uv");
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      parts.push(g);
    }
    const top = A.deck, hw = A.width / 2, xm = A.x;
    const ARMOUR = [0.085, 0.080, 0.072], APRON = [0.25, 0.24, 0.225], ASPH = [0.042, 0.043, 0.046], PAINT = [0.70, 0.70, 0.68];
    const rz0 = A.z0 + 6, rz1 = A.z1 - 6;
    piece(A.x0 - 2.5, A.x1 + 2.5, seaY - 40, top - 0.4, A.z0 - 2.5, A.z1 + 2.5, ARMOUR);   // the rock mound
    piece(A.x0, A.x1, top - 0.4, top, A.z0, A.z1, APRON);                                  // the apron slab
    piece(xm - hw, xm + hw, top, top + 0.012, rz0, rz1, ASPH);                             // the runway
    const py0 = top + 0.012, py1 = top + 0.02;
    // edge lines, the centreline dashes (30 m on, 20 off), the threshold bars
    piece(xm - hw + 0.6, xm - hw + 1.5, py0, py1, rz0 + 2, rz1 - 2, PAINT);
    piece(xm + hw - 1.5, xm + hw - 0.6, py0, py1, rz0 + 2, rz1 - 2, PAINT);
    for (let z = rz0 + 60; z + 30 < rz1 - 60; z += 50) piece(xm - 0.45, xm + 0.45, py0, py1, z, z + 30, PAINT);
    for (const e of [rz0 + 6, rz1 - 36]) {
      for (let k = 0; k < 8; k++) {
        const x = xm - hw + 3 + k * ((A.width - 8) / 8) + (k >= 4 ? 1.6 : 0);
        piece(x, x + 1.8, py0, py1, e, e + 30, PAINT);
      }
    }
    const BGU = THREE.BufferGeometryUtils;
    if (late()) yield 0;
    const geo = BGU && parts.length > 1 ? yield* mergeSteps(parts) : parts[0];
    if (geo !== parts[0]) for (const g of parts) g.dispose();
    yield* packNormColSteps(geo);
    yield* sphereSteps(geo);
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    m.name = "island-airstrip";
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = "island-airstrip";
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }

  /* ============================================================
     THE ISLAND AS A PACKAGE: build anywhere, in slices, and take it all back
     ============================================================
     CBZ.islandBuild(ISL) -> job
       job.step(ms)    run the build until `ms` of this frame are spent (at
                       least one slice); true once the island is whole
       job.finish()    run it to the end now
       job.terrain     the terrain phase (the island as data, no meshes)
       job.arena       the descriptor once done (null until then)
     CBZ.islandDispose(job)  the island leaves: every collider, platform, LOS
                       blocker, frame hook and registry entry its build added
                       is taken out again, its stairs and lifts unregistered,
                       its root removed and its GPU buffers released
     CBZ.islandActivate(arena, groundFn)  the island the shared sea/ground
                       answers (CBZ.survSeaHeightAt ...) speak for; groundFn
                       (optional) answers the ground everywhere instead
     CBZ.islandTerrain(ISL)  the terrain phase alone (nothing is built)

     WHAT A BUILD LEAVES BEHIND is measured, not listed: every top-level CBZ
     array is marked before each slice and whatever was appended during it
     is the island's (core/citystream.js runCaptured does the same for a
     city job). The few globals a build publishes (the lift verbs, the glass
     burst, CBZ.island) are taken off the page after each slice and kept on
     the job, so an island built in the background never hijacks the one you
     are standing on; activating an island puts its own back. */
  const OWN_GLOBALS = ["shatterGlass", "islandLiftCall", "islandLiftGo0", "islandLiftGo1", "islandLiftGoTo", "islandLiftStop", "survRoadStats", "island"];
  /* WHAT A STEP ADDED TO A SHARED LIST, measured even when the step also
     took things OUT of it. A length mark alone misses that: a shop fit-out
     clears the room's default furniture (CBZ.colliderRemoveMany compacts
     CBZ.colliders) and then stands its counters, so the list ends no longer
     than it began and the counters' colliders were never the island's; they
     outlived every island that built them (tools/probes/isles-leak.mjs:
     ~1,800 colliders a round trip). So the mark keeps the list's last few
     items as anchors. Removal compacts in order and additions append, so
     everything after the latest anchor still standing in the old part of the
     list is new.
       CBZ.listMark(arr) -> mark      CBZ.listGained(mark) -> the new items
       CBZ.listMarks(extra[]) -> a mark for every top-level CBZ array (+ extra) */
  const ANCHORS = 8;
  CBZ.listMark = function (arr) {
    const n = arr.length;
    return { arr: arr, n: n, tail: n ? arr.slice(Math.max(0, n - ANCHORS)) : null };
  };
  /* WHICH CBZ PROPERTIES ARE LISTS, remembered. CBZ carries ~4,000
     properties on a full page; walking them all (for-in plus a read each)
     twice a frame for the census was ~1.5 ms of a phone's 4 ms streaming
     share before any building got built. The list of lists is kept, and each
     census only checks it still holds: every remembered key still names the
     same array, no empty key has become a list, and CBZ has the same number
     of keys (a new key is a new candidate). Any change and it is walked
     again, exactly as before. */
  const CEN = { n: -1, keys: [], vals: [], maybe: [], lists: [] };
  function cbzLists() {
    let ok = CEN.n >= 0;
    if (ok) { const ks = CEN.keys, vs = CEN.vals; for (let i = 0; i < ks.length; i++) if (CBZ[ks[i]] !== vs[i]) { ok = false; break; } }
    if (ok) { const ms = CEN.maybe; for (let i = 0; i < ms.length; i++) if (Array.isArray(CBZ[ms[i]])) { ok = false; break; } }
    if (ok && Object.keys(CBZ).length !== CEN.n) ok = false;
    if (ok) return CEN.lists;
    const keys = [], vals = [], maybe = [], lists = [], seen = new Set();
    let n = 0;
    for (const k in CBZ) {
      n++;
      const v = CBZ[k];
      if (Array.isArray(v)) { keys.push(k); vals.push(v); if (!seen.has(v)) { seen.add(v); lists.push(v); } }
      else if (v == null) maybe.push(k);
    }
    CEN.n = n; CEN.keys = keys; CEN.vals = vals; CEN.maybe = maybe; CEN.lists = lists;
    return lists;
  }
  CBZ.listMarks = function (extra) {
    const marks = [], seen = new Set(), L = cbzLists();
    for (let i = 0; i < L.length; i++) { seen.add(L[i]); marks.push(CBZ.listMark(L[i])); }
    if (extra) for (const v of extra) if (v && !seen.has(v)) { seen.add(v); marks.push(CBZ.listMark(v)); }
    marks.seen = seen;
    return marks;
  };
  // the CBZ lists that are not in `marks` and hold something: lists made
  // since the marks were taken (CBZ.camColliders on a fresh page)
  CBZ.listNew = function (marks) {
    const out = [], L = cbzLists();
    for (let i = 0; i < L.length; i++) { const v = L[i]; if (v.length && !marks.seen.has(v)) { marks.seen.add(v); out.push(v); } }
    return out;
  };
  CBZ.listGained = function (m) {
    const a = m.arr, n = m.n, len = a.length;
    if (!n) return len ? a.slice(0) : null;
    const T = m.tail;
    // the common case: nothing taken out, the old last item is where it was
    if (len >= n && a[n - 1] === T[T.length - 1]) return len > n ? a.slice(n) : null;
    const top = Math.min(len, n) - 1;
    for (let t = T.length - 1; t >= 0; t--) {
      const anchor = T[t];
      for (let j = top; j >= 0; j--) if (a[j] === anchor) return j + 1 < len ? a.slice(j + 1) : null;
    }
    // every anchor gone (a step that emptied the list's tail): the old rule
    return len > n ? a.slice(n) : null;
  };
  function dropItems(arr, items) {
    if (!arr || !items || !items.length) return;
    const drop = new Set(items);
    let w = 0; for (let i = 0; i < arr.length; i++) if (!drop.has(arr[i])) arr[w++] = arr[i];
    arr.length = w;
  }
  CBZ.islandBuild = function (ISL, how) {
    ISL = ISL || {};
    // how.keep: an island that is never disposed (the disaster island) skips
    // the list census: it costs a walk of CBZ per step, for nothing
    const census = !(how && how.keep);
    const gen = islandSteps(ISL);
    const job = { opts: ISL, terrain: null, arena: null, root: null, done: false, failed: null, ms: 0, steps: 0,
      buses: new Map(), globals: {}, disposed: false,
      // A STREAMED ISLAND KEEPS ITS WALLS TO ITSELF until it is shown: while
      // its slices run, CBZ.colliders / platforms / losBlockers / camColliders
      // ARE these lists, so a half-built building (whose records are turned
      // to face their street only when the building is finished) is never in
      // the world's physics, and nothing the world pushes between two slices
      // can land in a building's record range. job.attach() hands them over.
      own: census ? { colliders: [], platforms: [], losBlockers: [], camColliders: [] } : null, attached: false };
    function slice() {
      let r = null;
      sliceT0 = performance.now();
      try { r = gen.next(); }
      catch (e) { job.failed = e; job.done = true; console.error("[island build " + (ISL.id || "disaster") + "]", e); }
      job.steps++;
      if (!r) return;
      if (r.value && r.value.phase === "terrain") { job.terrain = r.value; job.root = r.value.root; }
      if (r.done) { job.done = true; job.arena = r.value || null; }
    }
    // one frame's worth of slices under ONE census: nothing else runs between
    // the slices of a step, so what the lists gained is all this island's
    function run(until) {
      const marks = census ? CBZ.listMarks([envWanting]) : [];
      const g0 = {};
      for (const k of OWN_GLOBALS) g0[k] = CBZ[k];
      const DA = CBZ.debrisAuditSources, da0 = DA ? DA.island : undefined;
      const DR = CBZ.islandDressing, dr0 = DR ? DR.current : undefined;
      const O = job.own, world = O ? {} : null;
      if (O) for (const k in O) { world[k] = CBZ[k]; CBZ[k] = O[k]; }
      /* (and the world's broadphase grids are not this island's business
         while it keeps its own lists: a building turned to face its street
         edits its own records in place and used to mark the WORLD's collider
         and platform grids dirty, a full rebuild of every wall on the sea on
         the next query, once a building, every frame of a stream. They join
         the grids in step at attach, colliderAddMany / platformAddMany.) */
      const mcd = CBZ.markCollidersDirty, mpd = CBZ.markPlatformsDirty;
      if (O) { CBZ.markCollidersDirty = noop; CBZ.markPlatformsDirty = noop; CBZ.islandOwnLists = true; }
      const t0 = performance.now();
      try {
        do { slice(); } while (!job.done && performance.now() < until);
      } finally {
        job.ms += performance.now() - t0;
        if (O) { CBZ.markCollidersDirty = mcd; CBZ.markPlatformsDirty = mpd; CBZ.islandOwnLists = false; }
        if (O) for (const k in O) CBZ[k] = world[k];
        for (const m of marks) {
          const got = CBZ.listGained(m);
          if (!got) continue;
          let L = job.buses.get(m.arr);
          if (!L) job.buses.set(m.arr, (L = []));
          for (let i = 0; i < got.length; i++) L.push(got[i]);
        }
        // a list the build CREATED (CBZ.camColliders on a fresh page): all of it is the island's
        if (census) for (const v of CBZ.listNew(marks)) job.buses.set(v, v.slice());
        for (const k of OWN_GLOBALS) if (CBZ[k] !== g0[k]) { job.globals[k] = CBZ[k]; CBZ[k] = g0[k]; }
        const DA2 = CBZ.debrisAuditSources;
        if (DA2 && DA2.island !== da0) { job.globals["#debris"] = DA2.island; DA2.island = da0; }
        const DR2 = CBZ.islandDressing;
        if (DR2 && DR2.current !== dr0) { job.globals["#dressing"] = DR2.current; DR2.current = dr0; }
        if (job.arena) { job.arena._globals = job.globals; job.arena._job = job; }
      }
    }
    job.step = function (ms) {
      if (!job.done) run(performance.now() + Math.max(0, +ms || 0));
      return job.done;
    };
    job.finish = function () { if (!job.done) run(Infinity); return job.arena; };
    // the island joins the world's physics, sight lines and camera
    job.attach = function () {
      CBZ.sliceSync(function () {
        const it = job.attachSteps();
        for (let r = it.next(); !r.done; r = it.next()) {}
      });
    };
    // (in steps: ten thousand walls into the broadphase is a frame's work)
    job.attachSteps = function* () {
      if (!job.own || job.attached || !job.done) return;
      job.attached = true;
      // (on the slice clock; colliderAddMany / platformAddMany file each
      // record in the grids in place, so nothing is marked dirty after)
      const O = job.own, CH = 200;
      for (let i = 0; i < O.colliders.length; i += CH) {
        const part = O.colliders.slice(i, i + CH);
        if (CBZ.colliderAddMany) CBZ.colliderAddMany(part); else for (const c of part) CBZ.colliders.push(c);
        if (late()) yield 0;
      }
      for (let i = 0; i < O.platforms.length; i += CH) {
        const part = O.platforms.slice(i, i + CH);
        if (CBZ.platformAddMany) CBZ.platformAddMany(part); else for (const p of part) CBZ.platforms.push(p);
        if (late()) yield 0;
      }
      for (const m of O.losBlockers) (CBZ.losBlockers || (CBZ.losBlockers = [])).push(m);
      for (const c of O.camColliders) (CBZ.camColliders || (CBZ.camColliders = [])).push(c);
      if (!CBZ.platformAddMany && CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
      yield 0;
      // an archipelago island's venues fit out now: whole, in the world, and
      // still hidden (world/island_venue.js; disposed with the island)
      if (ISL.world === "archipelago" && CBZ.islandVenue && CBZ.islandVenue.fitSteps) yield* CBZ.islandVenue.fitSteps(job);
      // THE ISLES' BEDS are beds (city/propuse.js: climb in, lie down, sleep).
      // The disaster island's stay furniture: a round does not sleep the night.
      const I = job.arena && job.arena.island;
      if (job.arena && job.arena.landmarks && CBZ.islandLandmarks) CBZ.islandLandmarks.attach(job.arena.landmarks);
      if (ISL.world === "archipelago" && I && I.beds && CBZ.propRegisterBed) {
        for (const r of I.beds) {
          r.rec = CBZ.propRegisterBed(r.x, r.y, r.z, r.hx, r.hz, r.len, r.top, r.kind, null);
          if (r.rec) { r.rec._lotR = true; r.rec.home = r.b; }
          if (late()) yield 0;
        }
      }
    };
    return job;
  };
  CBZ.islandTerrain = function (ISL) {
    const gen = islandSteps(ISL || {});
    let t = null;
    try {
      // (the plan's own seams come first: run to the terrain phase)
      for (let r = gen.next(); !r.done; r = gen.next()) if (r.value && r.value.phase === "terrain") { t = r.value; break; }
    } finally { try { gen.return(); } catch (e) {} }
    return t;
  };
  CBZ.islandActivate = function (A, groundFn) {
    arena = A || null;
    groundOverride = typeof groundFn === "function" ? groundFn : null;
    if (!A) { shoreRig = null; kelpRig = null; return; }
    const r = A._rigs || {};
    shoreRig = r.shore || null; shoreFacts = r.facts || null; kelpRig = r.kelp || null;
    if (r.meanY) arena_meanY = r.meanY;
    const G = A._globals || {};
    for (const k of OWN_GLOBALS) if (Object.prototype.hasOwnProperty.call(G, k)) CBZ[k] = G[k];
    if (Object.prototype.hasOwnProperty.call(G, "#debris")) (CBZ.debrisAuditSources || (CBZ.debrisAuditSources = {})).island = G["#debris"];
    if (Object.prototype.hasOwnProperty.call(G, "#dressing") && CBZ.islandDressing) CBZ.islandDressing.current = G["#dressing"];
  };
  CBZ.islandActive = function () { return arena; };
  /* THE OPEN SEA (world/archipelago.js seaArena): an arena with no island on
     it is in force. The water queries keep answering (they read this module's
     arena and the ground function), and every global an island published
     goes back to unset, so nothing keeps the island you left alive through
     a closure (its meanY, its lifts, its glass, CBZ.island). */
  CBZ.islandActivateSea = function (S0, groundFn) {
    arena = S0 || null;
    groundOverride = typeof groundFn === "function" ? groundFn : null;
    shoreRig = null; kelpRig = null; shoreFacts = null;
    const r = (S0 && S0._rigs) || {};
    if (r.meanY) arena_meanY = r.meanY;
    for (const k of OWN_GLOBALS) CBZ[k] = undefined;
    if (CBZ.debrisAuditSources) CBZ.debrisAuditSources.island = undefined;
    if (CBZ.islandDressing) CBZ.islandDressing.current = null;
  };
  /* NO ISLAND IN FORCE (the archipelago left and no disaster island was ever
     built this session): the globals go back to never having been set, so
     nothing keeps a disposed island alive through a closure. With the
     disaster island built, it takes the stage back instead. */
  CBZ.islandForget = function () {
    if (home) { CBZ.islandActivate(home, null); return; }
    CBZ.islandActivate(null, null);
    for (const k of OWN_GLOBALS) CBZ[k] = undefined;
    if (CBZ.debrisAuditSources) CBZ.debrisAuditSources.island = undefined;
    if (CBZ.islandDressing) CBZ.islandDressing.current = null;
  };
  CBZ.islandDispose = function (job) {
    const it = CBZ.islandDisposeSteps(job);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  };
  // the same, a frame's share at a time (world/archipelago.js): the
  // registries first, then the GPU buffers a few hundred at a time
  CBZ.islandDisposeSteps = function* (job) {
    if (!job || job.disposed) return false;
    if (!job.done) job.finish();             // never left half-registered
    const A = job.arena;
    if (A && A === home) return false;       // the disaster island stays for the session
    job.disposed = true;
    // everything it stood, listed now (the fit-outs below detach their own
    // meshes; their GPU buffers still go back with the island's)
    const root0 = (A && A.root) || job.root;
    const held = [];
    if (root0) {
      // (root0.traverse's order, on the slice clock)
      const stack = [root0];
      let seen = 0;
      while (stack.length) {
        const o = stack.pop();
        if (o.geometry || o.material) held.push(o);
        for (let c = o.children.length - 1; c >= 0; c--) stack.push(o.children[c]);
        if ((++seen & 255) === 255 && late()) yield 0;
      }
    }
    // its venues' fit-outs first (their own disposers; what they pushed onto
    // the shared lists rides job.buses with the rest)
    if (CBZ.islandVenue && CBZ.islandVenue.dropSteps) { try { yield* CBZ.islandVenue.dropSteps(job); } catch (e) { console.error("[island venue drop]", e); } }
    else if (CBZ.islandVenue && CBZ.islandVenue.drop) { try { CBZ.islandVenue.drop(job); } catch (e) { console.error("[island venue drop]", e); } }
    if (A && arena === A) CBZ.islandActivate(null, null);
    if (A && A.landmarks && CBZ.islandLandmarks) CBZ.islandLandmarks.drop(A.landmarks);
    // its beds leave the bed registry with it
    const islBeds = A && A.island && A.island.beds;
    if (islBeds && CBZ.propUnregister) {
      CBZ.propUnregister(islBeds.map(function (r) { return r.rec; }));
      for (const r of islBeds) r.rec = null;
    }
    /* AND EVERY BED AND SEAT ITS FIT-OUTS STOOD. A venue's furniture (a
       flat's bed, a bar's stools: city/furniture.js, world/roombuild.js)
       registers itself as it is placed, outside the plan's list above. The
       fit-out census (world/island_venue.js) does take those records out of
       CBZ.propBeds / propSeats with the island, but only out of the arrays:
       their coordinate keys stayed in city/propuse.js's dedupe sets, so the
       island coming back found every one of its flat beds "already
       registered" and stood none, and a body lying in one was never stood
       up. propUnregister is the registry's own way out (keys, occupants).
       Islands stand kilometres apart: what stands on this one's ground is
       this one's. */
    const O0 = job.opts || {};
    if (O0.world === "archipelago" && CBZ.propUnregister && Number.isFinite(O0.cx) && Number.isFinite(O0.cz)) {
      const reach = (O0.R || 240) + 400, cx0 = O0.cx, cz0 = O0.cz;
      const onIt = function (r) { return !!r && Math.abs(r.x - cx0) < reach && Math.abs(r.z - cz0) < reach; };
      CBZ.propUnregister((CBZ.propBeds || []).filter(onIt).concat((CBZ.propSeats || []).filter(onIt)));
    }
    if (A) {
      for (const e of A.elevators || []) if (e.rig && e.rig.release) { try { e.rig.release(); } catch (err) {} }
      const lazyColsDrop = [];
      for (const b of A.fragile || []) {
        if (b._lazyIntCols && b._lazyIntCols.length) {
          for (let ci = 0; ci < b._lazyIntCols.length; ci++) lazyColsDrop.push(b._lazyIntCols[ci]);
        }
        if (b._lazyIntBeds && b._lazyIntBeds.length && CBZ.propUnregister) {
          try { CBZ.propUnregister(b._lazyIntBeds); } catch (err) {}
        }
        b._lazyHouseInt = null; b._lazyTowerInt = null;
        b._lazyIntCols = null; b._lazyIntMeshes = null; b._lazyIntBeds = null;
        if (CBZ.stairs && CBZ.stairs.removeOwner) { try { CBZ.stairs.removeOwner(b.group); } catch (err) {} yield 0; }
      }
      if (lazyColsDrop.length && CBZ.colliders) {
        if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(lazyColsDrop);
        else dropItems(CBZ.colliders, lazyColsDrop);
      }
    }
    const root = (A && A.root) || job.root;
    if (root && root.parent) root.parent.remove(root);
    const buses = job.buses;
    // the island's own walls, if they had joined the world
    if (job.own && job.attached) {
      const O = job.own;
      buses.set(CBZ.colliders, (buses.get(CBZ.colliders) || []).concat(O.colliders));
      buses.set(CBZ.platforms, (buses.get(CBZ.platforms) || []).concat(O.platforms));
      if (CBZ.losBlockers) buses.set(CBZ.losBlockers, (buses.get(CBZ.losBlockers) || []).concat(O.losBlockers));
      if (CBZ.camColliders) buses.set(CBZ.camColliders, (buses.get(CBZ.camColliders) || []).concat(O.camColliders));
    }
    job.own = null;
    job.buses = new Map(); job.globals = {}; job.terrain = null; job.arena = null; job.root = null;
    // the shared lists (frame hooks included) are edited AFTER this frame's
    // loop has finished iterating them
    Promise.resolve().then(function () {
      buses.forEach(function (items, arr) {
        if (arr === CBZ.colliders && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(items);
        else if (arr === CBZ.platforms && CBZ.platformRemoveMany) CBZ.platformRemoveMany(items);
        else dropItems(arr, items);
      });
      // (the line-of-sight grid holds its own copy of the walls until a cast
      // rebuilds it: let go of the island's now, core/losgrid.js)
      if (CBZ.losBlockers && buses.has(CBZ.losBlockers) && CBZ.losGridRelease) CBZ.losGridRelease();
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    });
    if (!held.length) return true;
    yield 0;
    yield* CBZ.freeObjectsSteps(held);
    return true;
  };
  /* THE GPU SIDE OF A TEARDOWN. Every geometry and texture of these objects
     goes back (InstancedMesh buffers too), except what is marked _shared and
     what still stands in the scene (a gun the player carried off an island's
     shelf is in his hand, not in the island). The venue disposers detach
     their own meshes before the island's root is walked, so the island's
     objects are listed BEFORE anything runs (islandDisposeSteps): the safes,
     the vault doors and the counters a fit-out stood were otherwise never
     released (tools/probes/isles-leak.mjs: ~300 geometries a round trip).
       CBZ.freeObjectsSteps(objs) (a generator, a few hundred a step)
       CBZ.freeTree(root)         the same for a detached subtree, at once */
  function inScene(o) {
    const S = CBZ.scene;
    for (let p = o; p; p = p.parent) if (p === S) return true;
    return false;
  }
  CBZ.freeObjectsSteps = function* (objs) {
    const geos = new Set(), texs = new Set(), mseen = new Set();
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if ((i & 127) === 127 && late()) yield 0;
      if (!o || inScene(o)) continue;
      if (o.isInstancedMesh && o.dispose) { try { o.dispose(); } catch (e) {} }
      const g = o.geometry;
      if (g && g.dispose && !g._shared && !(g.userData && g.userData._shared)) geos.add(g);
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
      if (mats) for (const m of mats) {
        // (each material's maps once: a shared material is on thousands of meshes)
        if (!m || mseen.has(m)) continue;
        mseen.add(m);
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !t._shared) texs.add(t); }
      }
    }
    let n = 0;
    for (const g of geos) { try { g.dispose(); } catch (e) {} if ((++n & 31) === 31 && late()) yield 0; }
    // (the one rule, core/texfree.js CBZ.texDisposable: an island owns the data
    // textures under its root, its splats among them, even once their bytes
    // are packed away; a released canvas could only come back as 1x1)
    const opts = { dataGone: true };
    for (const t of texs) {
      if ((++n & 15) === 15 && late()) yield 0;
      try { if (CBZ.texDisposable(t, opts)) CBZ.texDispose(t); } catch (e) {}
    }
  };
  CBZ.freeTree = function (root) {
    if (!root) return;
    const objs = [];
    root.traverse(function (o) { objs.push(o); });
    const it = CBZ.freeObjectsSteps(objs);
    for (let r = it.next(); !r.done; r = it.next()) {}
  };

  // THE DISASTER ISLAND: the package at its defaults, built once, in one go
  CBZ.buildDisasterArena = function () {
    if (home) { if (arena !== home || groundOverride) CBZ.islandActivate(home, null); return home; }
    const job = CBZ.islandBuild({}, { keep: true });
    job.finish();
    if (job.failed) throw job.failed;
    home = job.arena;
    CBZ.islandActivate(home, null);
    return home;
  };
  CBZ.disasterArenaBuilt = function () { return home; };
})();

